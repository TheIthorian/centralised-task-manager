import {
    FULL_WRITE_MODES,
    SyncMode,
    SyncWriteKind,
    SyncWriteStatus,
    type ConnectorConfigDocument,
    type SyncWriteDocument,
    type TaskDocument,
} from '@ctm/db';
import type { ClientSession, Model } from 'mongoose';
import { ledgerExpiry } from './ledger.js';

const SYNCED_PATHS = ['title', 'description', 'status', 'priority', 'tags', 'due', 'deadlineDate', 'duration'];

/** Notes what users change in Central, so that the next sync can send it to the task's source. */
export class LocalChanges {
    private readonly connectionModel: Model<ConnectorConfigDocument>;
    private readonly syncWriteModel: Model<SyncWriteDocument>;

    constructor({
        connectionModel,
        syncWriteModel,
    }: {
        connectionModel: Model<ConnectorConfigDocument>;
        syncWriteModel: Model<SyncWriteDocument>;
    }) {
        this.connectionModel = connectionModel;
        this.syncWriteModel = syncWriteModel;
    }

    /** Save an edited task, marking it for the next sync when a field its source holds has changed. */
    async save({ task, session }: { task: TaskDocument; session?: ClientSession }): Promise<void> {
        const changed = isFromSource(task) && SYNCED_PATHS.some((path) => task.isModified(path));

        if (changed) {
            task.set({ localEditedAt: new Date(), hasUnsyncedEdits: true });
        }

        await task.save({ session, validateModifiedOnly: true });

        if (changed) await this.requestSync({ task, modes: SENDING_MODES, session });
    }

    /** Queue a deleted task for deletion at its source, when its account sends deletions. */
    async recordDelete({ task, session }: { task: TaskDocument; session?: ClientSession }): Promise<void> {
        if (!isFromSource(task)) return;

        const connection = await this.requestSync({ task, modes: FULL_WRITE_MODES, session });

        if (!connection) return;

        await this.syncWriteModel.create(
            [
                {
                    userId: task.userId,
                    connectionId: connection._id,
                    taskId: task._id,
                    sourceId: task.sourceId,
                    title: task.title,
                    kind: SyncWriteKind.Delete,
                    status: SyncWriteStatus.Pending,
                    deletedTask: { ...task.toObject() },
                    expiresAt: ledgerExpiry(),
                },
            ],
            { session },
        );
    }

    /** Ask for a task's account to sync soon. Returns null when no account in one of `modes` holds it. */
    private async requestSync({
        task,
        modes,
        session,
    }: {
        task: TaskDocument;
        modes: readonly SyncMode[];
        session?: ClientSession;
    }): Promise<ConnectorConfigDocument | null> {
        return this.connectionModel.findOneAndUpdate(
            {
                userId: task.userId,
                source: task.source as ConnectorConfigDocument['source'],
                externalAccountId: task.externalAccountId,
                enabled: true,
                syncMode: { $in: modes },
            },
            { syncRequestedAt: new Date() },
            { returnDocument: 'after', session },
        );
    }
}

const SENDING_MODES: readonly SyncMode[] = [SyncMode.TickOff, ...FULL_WRITE_MODES];

/** Tasks made in Central have no account, and neither do imported copies. */
function isFromSource(task: TaskDocument): boolean {
    return task.externalAccountId !== null;
}
