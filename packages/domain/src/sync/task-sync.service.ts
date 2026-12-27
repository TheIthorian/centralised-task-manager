import { ExternalServiceError, NotFoundError, ValidationError } from '@ctm/errors';
import {
    ConflictWinner,
    FULL_WRITE_MODES,
    SyncMode,
    SyncWriteKind,
    SyncWriteStatus,
    type RelationType,
    type SyncWriteChange,
    type SyncWriteDocument,
    type TaskDocument,
} from '@ctm/db';
import type { RemoteTask, TaskField, TaskFields } from '@ctm/connectors';
import { Types, type Model } from 'mongoose';
import type { TaskId } from '../tasks/ids.js';
import type { TasksService } from '../tasks/tasks.service.js';
import {
    mergeRemote,
    planPush,
    readFields,
    remoteFields,
    toStored,
    unsyncedFields,
    type SourceRules,
} from './field-sync.js';
import { ledgerExpiry } from './ledger.js';
import type { LocalChanges } from './local-changes.js';
import type {
    ApplyRemoteParams,
    ApplyRemoteResult,
    PushParams,
    PushResult,
    SyncPreview,
    SyncTarget,
} from './task-sync.types.js';

const MAX_PREVIEW_ITEMS = 100;
const MAX_ERROR_LENGTH = 2000;

type BulkOps = Parameters<Model<TaskDocument>['bulkWrite']>[0];
type BulkOptions = Parameters<Model<TaskDocument>['bulkWrite']>[1];

/** Moves task changes between Central and one connected account, in both directions. */
export class TaskSyncService {
    private readonly taskModel: Model<TaskDocument>;
    private readonly syncWriteModel: Model<SyncWriteDocument>;
    private readonly tasks: TasksService;
    private readonly localChanges: LocalChanges;

    constructor({
        taskModel,
        syncWriteModel,
        tasks,
        localChanges,
    }: {
        taskModel: Model<TaskDocument>;
        syncWriteModel: Model<SyncWriteDocument>;
        tasks: TasksService;
        localChanges: LocalChanges;
    }) {
        this.taskModel = taskModel;
        this.syncWriteModel = syncWriteModel;
        this.tasks = tasks;
        this.localChanges = localChanges;
    }

    /**
     * Store what changed at the source. Tasks new to Central are added up to the account's cap, and
     * tasks deleted at the source are archived.
     */
    async applyRemote({ connection, source, changes }: ApplyRemoteParams): Promise<ApplyRemoteResult> {
        const account = accountFilter(connection);
        const mirrorsOut = connection.syncMode === SyncMode.MirrorOut;
        const now = new Date();
        const existing = await this.taskModel.find({
            ...account,
            sourceId: { $in: changes.tasks.map((r) => r.sourceId) },
        });
        const existingBySourceId = new Map(existing.map((t) => [t.sourceId, t]));
        const newTasks = mirrorsOut ? [] : await this.selectNewTasks({ connection, changes, existingBySourceId });
        const capacity =
            newTasks.length > 0 ? await this.tasks.remainingTaskCapacity({ userId: String(connection.userId) }) : 0;
        const added = newTasks.slice(0, capacity);

        // Ids are chosen before inserting so that a child can point at a parent from the same batch.
        const idBySourceId = new Map<string, TaskId>([
            ...existing.map((t): [string, TaskId] => [t.sourceId, t._id as TaskId]),
            ...added.map((r): [string, TaskId] => [r.sourceId, new Types.ObjectId()]),
        ]);

        const inserts: BulkOps = added.map((remote) => ({
            insertOne: {
                document: {
                    ...account,
                    ...toStored(remoteFields(remote)),
                    _id: idBySourceId.get(remote.sourceId)!,
                    sourceId: remote.sourceId,
                    relations: parentRelation({ remote, idBySourceId }),
                    syncBase: remoteFields(remote),
                    localEditedAt: null,
                    hasUnsyncedEdits: false,
                    createdAt: now,
                    updatedAt: now,
                    syncedAt: now,
                } as object as TaskDocument,
            },
        }));

        const updates: BulkOps = [];
        const conflicts: { task: TaskDocument; changes: SyncWriteChange[] }[] = [];
        let skipped = 0;

        for (const remote of changes.tasks) {
            const task = existingBySourceId.get(remote.sourceId);

            if (!task) continue;

            const base = remoteFields(remote);
            const merged = mergeRemote({
                base: task.syncBase,
                local: readFields(task),
                remote: base,
                rules: source,
                winner: connection.conflictWinner ?? ConflictWinner.Newest,
                mode: connection.syncMode,
                localEditedAt: lastLocalEdit(task),
                remoteUpdatedAt: remote.updatedAt,
            });

            if (merged.keptLocal) skipped++;
            if (merged.conflicts.length > 0) conflicts.push({ task, changes: merged.conflicts });

            updates.push({
                updateOne: {
                    // Leaves the task alone if the user edited it since it was read.
                    filter: { _id: task._id, localEditedAt: task.localEditedAt ?? null },
                    update: {
                        $set: {
                            ...toStored(merged.fields),
                            // An exact date replaces a fuzzy one.
                            ...(merged.fields.due && { fuzzyDeadline: null }),
                            syncBase: base,
                            hasUnsyncedEdits: unsyncedFields({ base, local: merged.fields, rules: source }).length > 0,
                            syncedAt: now,
                        },
                    },
                },
            });
        }

        const matched = await this.bulkWrite([...inserts, ...updates]);

        await this.recordConflicts({ connection, conflicts });

        if (!mirrorsOut && changes.deletedSourceIds.length > 0) {
            await this.taskModel.updateMany(
                { ...account, sourceId: { $in: changes.deletedSourceIds } },
                { $set: { status: 'archived', syncBase: null, hasUnsyncedEdits: false, syncedAt: now } },
                { timestamps: false },
            );
        }

        return {
            synced: added.length + updates.length - skipped,
            skipped,
            droppedOverQuota: newTasks.length - added.length,
            interrupted: matched < updates.length,
        };
    }

    /**
     * Send Central's changes to the source, as far as the account's mode allows. A task the source
     * rejects is recorded and retried next time; losing access to the account stops the push.
     */
    async push({ connection, source, tokens }: PushParams): Promise<PushResult> {
        const result: PushResult = { pushed: 0, pushFailed: 0 };

        if (connection.syncMode === SyncMode.ReadOnly) return result;

        const count = async (write: () => Promise<boolean>): Promise<void> => {
            try {
                if (await write()) result.pushed++;
            } catch (err) {
                if (!isTaskFailure(err)) throw err;

                result.pushFailed++;
            }
        };

        for (const task of await this.findUnsynced(connection)) {
            await count(() => this.pushTask({ connection, source, tokens, task }));
        }

        const deletes = await this.syncWriteModel.find({
            connectionId: connection._id,
            kind: SyncWriteKind.Delete,
            status: { $in: [SyncWriteStatus.Pending, SyncWriteStatus.Failed] },
        });

        for (const entry of deletes) {
            await count(() => this.pushDelete({ connection, source, tokens, entry }));
        }

        return result;
    }

    /** List what switching an account to `mode` would send, without sending it. */
    async preview({ connection, source, mode }: SyncTarget & { mode: SyncMode }): Promise<SyncPreview> {
        const items = (await this.findUnsynced(connection))
            .map((task) => {
                const local = readFields(task);
                const { changes, heldBack } = planPush({ base: task.syncBase!, local, rules: source, mode });

                return {
                    taskId: String(task._id),
                    title: task.title,
                    changes: describeChanges({ base: task.syncBase!, changes }),
                    heldBack,
                };
            })
            .filter(({ changes, heldBack }) => changes.length > 0 || heldBack.length > 0);

        return { mode, total: items.length, items: items.slice(0, MAX_PREVIEW_ITEMS) };
    }

    /** Forget an account's ledger, including deletions it has yet to send. */
    async forgetAccount({ connectionId }: { connectionId: string }): Promise<void> {
        await this.syncWriteModel.deleteMany({ connectionId: new Types.ObjectId(connectionId) });
    }

    /** An account's ledger, newest first. */
    async listWrites({
        connectionId,
        limit,
    }: {
        connectionId: Types.ObjectId;
        limit: number;
    }): Promise<SyncWriteDocument[]> {
        return this.syncWriteModel.find({ connectionId }).sort({ createdAt: -1 }).limit(limit);
    }

    /**
     * Reverse a ledger entry. Reversed fields are ordinary edits, so the next sync sends them on. A
     * task already deleted at its source comes back as one of Central's own.
     */
    async undo({
        userId,
        connectionId,
        writeId,
    }: {
        userId: string;
        connectionId: string;
        writeId: string;
    }): Promise<SyncWriteDocument> {
        // Claimed before anything is reversed, so that a repeated request cannot reverse it twice.
        const entry = await this.syncWriteModel.findOneAndUpdate(
            {
                _id: writeId,
                userId: new Types.ObjectId(userId),
                connectionId: new Types.ObjectId(connectionId),
                status: { $ne: SyncWriteStatus.Undone },
            },
            { status: SyncWriteStatus.Undone },
        );

        if (!entry) throw new NotFoundError('Sync change');

        try {
            if (entry.kind === SyncWriteKind.Delete) {
                await this.restoreDeleted(entry);
            } else {
                await this.restoreFields({ userId, entry });
            }
        } catch (err) {
            await this.syncWriteModel.updateOne({ _id: entry._id }, { status: entry.status });

            throw err;
        }

        entry.status = SyncWriteStatus.Undone;

        return entry;
    }

    /** Tasks new to Central, parents first, leaving out any the user has just deleted here. */
    private async selectNewTasks({
        connection,
        changes,
        existingBySourceId,
    }: {
        connection: SyncTarget['connection'];
        changes: ApplyRemoteParams['changes'];
        existingBySourceId: Map<string, TaskDocument>;
    }): Promise<RemoteTask[]> {
        const unknown = changes.tasks.filter((r) => !existingBySourceId.has(r.sourceId));

        if (unknown.length === 0) return [];

        const deleting = await this.syncWriteModel.distinct('sourceId', {
            connectionId: connection._id,
            kind: SyncWriteKind.Delete,
            status: { $in: [SyncWriteStatus.Pending, SyncWriteStatus.Failed] },
        });
        const fresh = unknown.filter((r) => !deleting.includes(r.sourceId));

        return [...fresh.filter((r) => !r.parentSourceId), ...fresh.filter((r) => r.parentSourceId)];
    }

    private async bulkWrite(ops: BulkOps): Promise<number> {
        if (ops.length === 0) return 0;

        // `timestamps` works here but is missing from Mongoose's types. A sync is not a user's edit,
        // so it must not move `updatedAt`.
        const result = await this.taskModel.bulkWrite(ops, { timestamps: false } as BulkOptions);

        return result.matchedCount;
    }

    private async recordConflicts({
        connection,
        conflicts,
    }: {
        connection: SyncTarget['connection'];
        conflicts: { task: TaskDocument; changes: SyncWriteChange[] }[];
    }): Promise<void> {
        if (conflicts.length === 0) return;

        await this.syncWriteModel.insertMany(
            conflicts.map(({ task, changes }) => ({
                ...ledgerEntry({ connection, task }),
                kind: SyncWriteKind.Conflict,
                status: SyncWriteStatus.Applied,
                changes,
            })),
        );
    }

    private async findUnsynced(connection: SyncTarget['connection']): Promise<TaskDocument[]> {
        return this.taskModel.find({
            ...accountFilter(connection),
            hasUnsyncedEdits: true,
            syncBase: { $ne: null },
            status: { $ne: 'archived' },
        });
    }

    /** Send one task's changes. Returns false when there was nothing the account's mode sends. */
    private async pushTask({
        connection,
        source,
        tokens,
        task,
    }: PushParams & { task: TaskDocument }): Promise<boolean> {
        const base = task.syncBase!;
        const local = readFields(task);
        const { changes } = planPush({ base, local, rules: source, mode: connection.syncMode });

        if (Object.keys(changes).length === 0) {
            await this.settle({ task, base, local, rules: source });

            return false;
        }

        const failure = { taskId: task._id, kind: SyncWriteKind.Update, status: SyncWriteStatus.Failed };
        let written: TaskField[];

        try {
            written = await source.updateTask({
                tokens,
                sourceId: task.sourceId,
                changes,
                connectionDetails: connection.settings,
            });
        } catch (err) {
            if (isTaskFailure(err)) {
                // One entry per task however often it is retried.
                await this.syncWriteModel.updateOne(
                    failure,
                    {
                        ...ledgerEntry({ connection, task }),
                        changes: describeChanges({ base, changes }),
                        error: errorMessage(err),
                    },
                    { upsert: true },
                );

                if (isGone(err)) await this.detach(task);
            }

            throw err;
        }

        if (written.length === 0) return false;

        const sent = Object.fromEntries(written.map((field) => [field, changes[field]])) as Partial<TaskFields>;
        const newBase = { ...base, ...pick({ fields: source.toSourceFields(local), names: written }) };

        await this.syncWriteModel.deleteMany(failure);
        await this.syncWriteModel.create({
            ...ledgerEntry({ connection, task }),
            kind: SyncWriteKind.Update,
            status: SyncWriteStatus.Applied,
            changes: describeChanges({ base, changes: sent }),
        });
        await this.taskModel.updateOne({ _id: task._id }, { $set: { syncBase: newBase } }, { timestamps: false });
        await this.settle({ task, base: newBase, local, rules: source });

        return true;
    }

    /** Clear a task's unsynced mark once it matches its source, unless it was edited again meanwhile. */
    private async settle({
        task,
        base,
        local,
        rules,
    }: {
        task: TaskDocument;
        base: TaskFields;
        local: TaskFields;
        rules: SourceRules;
    }): Promise<void> {
        if (unsyncedFields({ base, local, rules }).length > 0) return;

        await this.taskModel.updateOne(
            { _id: task._id, localEditedAt: task.localEditedAt ?? null },
            { $set: { hasUnsyncedEdits: false } },
            { timestamps: false },
        );
    }

    private async pushDelete({
        connection,
        source,
        tokens,
        entry,
    }: PushParams & { entry: SyncWriteDocument }): Promise<boolean> {
        if (!FULL_WRITE_MODES.includes(connection.syncMode)) return false;

        // The user may have undone it while earlier changes were being sent.
        const wanted = await this.syncWriteModel.exists({ _id: entry._id, status: { $ne: SyncWriteStatus.Undone } });

        if (!wanted) return false;

        try {
            await source.deleteTask(tokens, entry.sourceId, connection.settings);
        } catch (err) {
            if (!isGone(err)) {
                await this.syncWriteModel.updateOne(
                    { _id: entry._id, status: { $ne: SyncWriteStatus.Undone } },
                    { status: SyncWriteStatus.Failed, error: errorMessage(err) },
                );

                throw err;
            }
        }

        await this.syncWriteModel.updateOne({ _id: entry._id }, { status: SyncWriteStatus.Applied, error: null });

        return true;
    }

    /** Stop syncing a task its source no longer has, leaving Central's copy as it is. */
    private async detach(task: TaskDocument): Promise<void> {
        await this.taskModel.updateOne(
            { _id: task._id },
            { $set: { syncBase: null, hasUnsyncedEdits: false } },
            { timestamps: false },
        );
    }

    private async restoreFields({ userId, entry }: { userId: string; entry: SyncWriteDocument }): Promise<void> {
        const task = await this.tasks.findOne({ taskId: String(entry.taskId), userId });
        const before = Object.fromEntries(entry.changes.map((change) => [change.field, change.before]));

        task.set({
            ...toStored(before as Partial<TaskFields>),
            // An exact date replaces a fuzzy one.
            ...(before['due'] ? { fuzzyDeadline: null } : {}),
        });

        await this.localChanges.save({ task });
    }

    private async restoreDeleted(entry: SyncWriteDocument): Promise<void> {
        if (!entry.deletedTask) throw new ValidationError('This task can no longer be restored');

        if ((await this.tasks.remainingTaskCapacity({ userId: String(entry.userId) })) === 0) {
            throw new ValidationError('Your account is full. Delete some tasks, then try again.');
        }

        const stillAtSource = entry.status !== SyncWriteStatus.Applied;
        const asOwnTask = {
            source: 'local',
            sourceId: new Types.ObjectId().toHexString(),
            externalAccountId: null,
            syncBase: null,
            hasUnsyncedEdits: false,
        };

        await this.taskModel.create({
            ...entry.deletedTask,
            // The other half of each relation went with the delete.
            relations: [],
            ...(!stillAtSource && asOwnTask),
        });
    }
}

function accountFilter({ userId, source, externalAccountId }: SyncTarget['connection']): {
    userId: Types.ObjectId;
    source: string;
    externalAccountId: string;
} {
    return { userId, source, externalAccountId: externalAccountId ?? '' };
}

function parentRelation({
    remote,
    idBySourceId,
}: {
    remote: RemoteTask;
    idBySourceId: Map<string, TaskId>;
}): { type: RelationType; targetTaskId: TaskId }[] {
    const parentId = remote.parentSourceId && idBySourceId.get(remote.parentSourceId);

    return parentId ? [{ type: 'parent', targetTaskId: parentId }] : [];
}

/**
 * When a task was last edited in Central. Tasks synced before edits were timed fall back to
 * `updatedAt`, which is later than `createdAt` only if something changed.
 */
function lastLocalEdit(task: TaskDocument): Date | null {
    // Archived when its source deleted it, so nothing here competes with the copy that came back.
    if (task.status === 'archived') return null;
    if (task.localEditedAt || task.syncBase) return task.localEditedAt;

    const { createdAt, updatedAt } = task;

    return createdAt && updatedAt && updatedAt > createdAt ? updatedAt : null;
}

function ledgerEntry({ connection, task }: { connection: SyncTarget['connection']; task: TaskDocument }): {
    userId: Types.ObjectId;
    connectionId: Types.ObjectId;
    taskId: TaskId;
    sourceId: string;
    title: string;
    expiresAt: Date;
} {
    return {
        userId: connection.userId,
        connectionId: connection._id,
        taskId: task._id as TaskId,
        sourceId: task.sourceId,
        title: task.title,
        expiresAt: ledgerExpiry(),
    };
}

function describeChanges({ base, changes }: { base: TaskFields; changes: Partial<TaskFields> }): SyncWriteChange[] {
    return (Object.keys(changes) as TaskField[]).map((field) => ({
        field,
        before: base[field],
        after: changes[field],
    }));
}

function pick({ fields, names }: { fields: TaskFields; names: TaskField[] }): Partial<TaskFields> {
    return Object.fromEntries(names.map((name) => [name, fields[name]])) as Partial<TaskFields>;
}

function isGone(err: unknown): boolean {
    return err instanceof ExternalServiceError && err.upstreamStatus === 404;
}

/** Whether a failure concerns one task, rather than the account or the provider as a whole. */
function isTaskFailure(err: unknown): boolean {
    if (err instanceof ValidationError) return true;

    return err instanceof ExternalServiceError && [400, 404, 409, 422].includes(err.upstreamStatus ?? 0);
}

function errorMessage(err: unknown): string {
    return (err instanceof Error ? err.message : 'Unknown error').slice(0, MAX_ERROR_LENGTH);
}
