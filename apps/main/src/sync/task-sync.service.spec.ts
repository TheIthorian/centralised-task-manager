import { Test, type TestingModule } from '@nestjs/testing';
import { MongooseModule, getModelToken } from '@nestjs/mongoose';
import { Types, type Model } from 'mongoose';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    TaskConnectorName,
    TaskField,
    type ExternalTaskSource,
    type OAuthTokens,
    type RemoteTask,
    type UpdateTaskParams,
} from '@ctm/connectors';
import {
    ConflictWinner,
    ConnectorConfig,
    ConnectorConfigSchema,
    SyncMode,
    SyncWrite,
    SyncWriteKind,
    SyncWriteSchema,
    SyncWriteStatus,
    Task,
    TaskSchema,
    type ConnectorConfigDocument,
    type SyncWriteDocument,
    type TaskDocument,
} from '@ctm/db';
import { LocalChanges, TasksService, TaskSyncService } from '@ctm/domain';
import { ExternalServiceError } from '@ctm/errors';

const MAX_TASKS = 5;
const tokens: OAuthTokens = { accessToken: 'a', refreshToken: 'r', expiresAt: new Date() };

describe('TaskSyncService', () => {
    let module: TestingModule;
    let taskModel: Model<TaskDocument>;
    let connectionModel: Model<ConnectorConfigDocument>;
    let syncWriteModel: Model<SyncWriteDocument>;
    let tasks: TasksService;
    let taskSync: TaskSyncService;
    let connection: ConnectorConfigDocument;
    let userId: string;

    const updateTask = vi.fn<(params: UpdateTaskParams) => Promise<TaskField[]>>();
    const deleteTask = vi.fn<ExternalTaskSource['deleteTask']>();
    const source: ExternalTaskSource = {
        name: TaskConnectorName.Todoist,
        writableFields: new Set(Object.values(TaskField)),
        toSourceFields: (fields) => fields,
        fetchChanges: vi.fn(),
        createTask: vi.fn(),
        updateTask,
        deleteTask,
    };

    beforeAll(async () => {
        module = await Test.createTestingModule({
            imports: [
                MongooseModule.forRoot(process.env['MONGODB_URI']!),
                MongooseModule.forFeature([
                    { name: Task.name, schema: TaskSchema },
                    { name: ConnectorConfig.name, schema: ConnectorConfigSchema },
                    { name: SyncWrite.name, schema: SyncWriteSchema },
                ]),
            ],
        }).compile();

        taskModel = module.get(getModelToken(Task.name));
        connectionModel = module.get(getModelToken(ConnectorConfig.name));
        syncWriteModel = module.get(getModelToken(SyncWrite.name));

        const localChanges = new LocalChanges({ connectionModel, syncWriteModel });

        tasks = new TasksService({ taskModel, localChanges, maxTasksPerUser: MAX_TASKS });
        taskSync = new TaskSyncService({ taskModel, syncWriteModel, tasks, localChanges });
    });

    afterAll(async () => {
        await module.close();
    });

    beforeEach(async () => {
        vi.clearAllMocks();
        updateTask.mockImplementation(async ({ changes }) => Object.keys(changes) as TaskField[]);
        deleteTask.mockResolvedValue(undefined);

        userId = new Types.ObjectId().toString();
        connection = await connect({ syncMode: SyncMode.TwoWay });
    });

    describe('applyRemote', () => {
        it('adds new tasks and links children to parents in the same batch', async () => {
            await pull([remote({ sourceId: 'child', parentSourceId: 'parent' }), remote({ sourceId: 'parent' })]);

            const parent = await stored('parent');
            const child = await stored('child');

            expect(String(child.relations[0]?.targetTaskId)).toBe(String(parent._id));
            expect(child.hasUnsyncedEdits).toBe(false);
        });

        it('keeps accounts apart', async () => {
            const other = await connect({ syncMode: SyncMode.TwoWay });

            await pull([remote()]);
            await pull([remote()], { connection: other });

            expect(await taskModel.countDocuments({ userId: connection.userId, sourceId: 'r1' })).toBe(2);
        });

        it('updates a task without moving its edit time', async () => {
            await pull([remote()]);
            const before = await stored();

            await pull([remote({ title: 'After' })]);
            const after = await stored();

            expect(after.title).toBe('After');
            expect(after.updatedAt).toEqual(before.updatedAt);
        });

        it('stops adding at the cap but still updates', async () => {
            const batch = Array.from({ length: MAX_TASKS + 2 }, (_unused, i) => remote({ sourceId: `q${i}` }));

            expect(await pull(batch)).toMatchObject({ synced: MAX_TASKS, droppedOverQuota: 2 });
            expect(await pull([remote({ sourceId: 'q0', title: 'Renamed' })])).toMatchObject({
                synced: 1,
                droppedOverQuota: 0,
            });
        });

        it('archives a task deleted at the source, and brings it back if it returns', async () => {
            await pull([remote()]);
            await pull([], { deletedSourceIds: ['r1'] });
            expect((await stored()).status).toBe('archived');

            await pull([remote({ status: 'done' })]);
            expect((await stored()).status).toBe('done');
        });

        it('keeps the newer edit and records the one that lost', async () => {
            const task = await pullOne();
            await edit(task, { title: 'Mine' });

            await pull([remote({ title: 'Theirs', updatedAt: new Date(Date.now() - 60_000) })]);

            expect(await stored()).toMatchObject({ title: 'Mine', hasUnsyncedEdits: true });
            expect(await ledger()).toMatchObject([
                { kind: SyncWriteKind.Conflict, changes: [{ field: 'title', before: 'Theirs', after: 'Mine' }] },
            ]);
        });

        it('replaces a fuzzy deadline when the source sets a date', async () => {
            const task = await pullOne();
            await taskModel.updateOne(
                { _id: task._id },
                { fuzzyDeadline: { rawText: 'soon', deadlineStart: new Date(), deadlineEnd: new Date() } },
            );

            await pull([remote({ due: { date: new Date(), timezone: null, recurrence: null } })]);

            expect((await stored()).fuzzyDeadline).toBeNull();
        });

        it('neither adds nor archives when mirroring out', async () => {
            await pull([remote()]);
            await setMode(SyncMode.MirrorOut);
            await pull([remote({ sourceId: 'new' })], { deletedSourceIds: ['r1'] });

            expect((await stored()).status).toBe('open');
            expect(await taskModel.exists({ userId: connection.userId, sourceId: 'new' })).toBeNull();
        });

        it('does not bring back a task whose deletion is still to be sent', async () => {
            const task = await pullOne();
            await tasks.remove({ taskId: String(task._id), userId });

            await pull([remote()]);

            expect(await taskModel.exists({ userId: connection.userId, sourceId: 'r1' })).toBeNull();
        });
    });

    describe('push', () => {
        it('sends an edit once and records it', async () => {
            const task = await pullOne();
            await edit(task, { title: 'Mine' });

            expect(await push()).toEqual({ pushed: 1, pushFailed: 0 });
            expect(await push()).toEqual({ pushed: 0, pushFailed: 0 });
            expect(updateTask).toHaveBeenCalledTimes(1);
            expect(updateTask.mock.calls[0]?.[0]).toMatchObject({ sourceId: 'r1', changes: { title: 'Mine' } });
            expect(await stored()).toMatchObject({ hasUnsyncedEdits: false, syncBase: { title: 'Mine' } });
            expect(await ledger()).toMatchObject([
                { status: SyncWriteStatus.Applied, changes: [{ field: 'title', before: 'Task', after: 'Mine' }] },
            ]);
        });

        it('asks for an early sync when a task is edited', async () => {
            await edit(await pullOne(), { title: 'Mine' });

            expect((await connectionModel.findById(connection._id))?.syncRequestedAt).toBeInstanceOf(Date);
        });

        it('sends only completion when ticking off', async () => {
            await setMode(SyncMode.TickOff);
            const task = await pullOne();
            await edit(task, { title: 'Mine' });
            await tasks.setStatus({ taskId: String(task._id), userId, status: 'done' });

            await push();

            expect(updateTask.mock.calls[0]?.[0].changes).toEqual({ status: 'done' });
            expect((await stored()).hasUnsyncedEdits).toBe(true);
        });

        it('sends nothing when read only', async () => {
            await setMode(SyncMode.ReadOnly);
            const task = await pullOne();
            await edit(task, { title: 'Mine' });
            await tasks.remove({ taskId: String(task._id), userId });

            expect(await push()).toEqual({ pushed: 0, pushFailed: 0 });
            expect(updateTask).not.toHaveBeenCalled();
            expect(deleteTask).not.toHaveBeenCalled();
        });

        it('keeps an edit made while the last one was being sent', async () => {
            const task = await pullOne();
            await edit(task, { title: 'First' });
            updateTask.mockImplementationOnce(async () => {
                await edit(task, { title: 'Second' });

                return [TaskField.Title];
            });

            await push();
            await push();

            expect(updateTask.mock.calls.map(([params]) => params.changes.title)).toEqual(['First', 'Second']);
        });

        it('retries a rejected task under one ledger entry', async () => {
            await edit(await pullOne(), { title: 'Mine' });
            updateTask.mockRejectedValue(new ExternalServiceError('todoist', 'Bad title', 400));

            expect(await push()).toEqual({ pushed: 0, pushFailed: 1 });
            await push();
            expect(await ledger()).toMatchObject([{ status: SyncWriteStatus.Failed, error: 'todoist: Bad title' }]);

            updateTask.mockResolvedValue([TaskField.Title]);
            await push();
            expect(await ledger()).toMatchObject([{ status: SyncWriteStatus.Applied }]);
        });

        it('stops retrying a task the source no longer has', async () => {
            await edit(await pullOne(), { title: 'Mine' });
            updateTask.mockRejectedValueOnce(new ExternalServiceError('todoist', 'Not found', 404));

            await push();
            await push();

            expect(updateTask).toHaveBeenCalledTimes(1);
            expect((await stored()).title).toBe('Mine');
        });

        it('stops the sync when access is lost', async () => {
            await edit(await pullOne(), { title: 'Mine' });
            updateTask.mockRejectedValueOnce(new ExternalServiceError('todoist', 'Unauthorized', 401));

            await expect(push()).rejects.toThrow('Unauthorized');
            expect((await stored()).hasUnsyncedEdits).toBe(true);
        });

        it('sends a deletion once', async () => {
            const task = await pullOne();
            await tasks.remove({ taskId: String(task._id), userId });

            expect(await push()).toEqual({ pushed: 1, pushFailed: 0 });
            await push();

            expect(deleteTask).toHaveBeenCalledTimes(1);
            expect(deleteTask.mock.calls[0]?.[1]).toBe('r1');
        });
    });

    describe('preview', () => {
        it('lists what a mode would send without sending it', async () => {
            await setMode(SyncMode.ReadOnly);
            await edit(await pullOne(), { title: 'Mine' });

            const preview = await taskSync.preview({ connection, source, mode: SyncMode.TwoWay });

            expect(preview).toMatchObject({
                total: 1,
                items: [{ title: 'Mine', changes: [{ field: 'title', before: 'Task', after: 'Mine' }] }],
            });
            expect((await taskSync.preview({ connection, source, mode: SyncMode.TickOff })).total).toBe(0);
            expect(updateTask).not.toHaveBeenCalled();
        });
    });

    describe('undo', () => {
        it('puts a sent change back and sends the reversal', async () => {
            await edit(await pullOne(), { title: 'Mine' });
            await push();

            await undoLatest();
            await push();

            expect((await stored()).title).toBe('Task');
            expect(updateTask.mock.calls[1]?.[0].changes).toEqual({ title: 'Task' });
        });

        it('cannot be done twice', async () => {
            await edit(await pullOne(), { title: 'Mine' });
            await push();
            const writeId = await undoLatest();

            await expect(undo(writeId)).rejects.toThrow('not found');
        });

        it("cannot reach another user's changes", async () => {
            await edit(await pullOne(), { title: 'Mine' });
            await push();
            const [entry] = await ledger();
            const params = { connectionId: String(connection._id), writeId: String(entry?._id) };

            await expect(taskSync.undo({ ...params, userId: new Types.ObjectId().toString() })).rejects.toThrow(
                'not found',
            );
        });

        it('cancels a deletion that has not been sent', async () => {
            const task = await pullOne();
            await tasks.remove({ taskId: String(task._id), userId });

            await undoLatest();
            await push();

            expect(String((await stored())._id)).toBe(String(task._id));
            expect(deleteTask).not.toHaveBeenCalled();
        });

        it("restores a task deleted at its source as one of Central's own", async () => {
            const task = await pullOne();
            await tasks.remove({ taskId: String(task._id), userId });
            await push();

            await undoLatest();

            expect(await taskModel.findById(task._id)).toMatchObject({
                title: 'Task',
                source: 'local',
                externalAccountId: null,
            });
        });
    });

    async function connect(overrides: Partial<ConnectorConfigDocument>): Promise<ConnectorConfigDocument> {
        return connectionModel.create({
            userId: new Types.ObjectId(userId),
            source: TaskConnectorName.Todoist,
            externalAccountId: new Types.ObjectId().toString(),
            accessToken: 'a',
            refreshToken: 'r',
            tokenExpiresAt: new Date(),
            conflictWinner: ConflictWinner.Newest,
            // Keeps the row out of the scheduler's reach in suites sharing this database.
            nextSyncAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
            ...overrides,
        });
    }

    async function setMode(syncMode: SyncMode): Promise<void> {
        connection.syncMode = syncMode;
        await connection.save();
    }

    async function pull(
        remoteTasks: RemoteTask[],
        options: { connection?: ConnectorConfigDocument; deletedSourceIds?: string[] } = {},
    ): ReturnType<TaskSyncService['applyRemote']> {
        return taskSync.applyRemote({
            connection: options.connection ?? connection,
            source,
            changes: { tasks: remoteTasks, deletedSourceIds: options.deletedSourceIds ?? [], cursor: 'c' },
        });
    }

    async function pullOne(): Promise<TaskDocument> {
        await pull([remote()]);

        return stored();
    }

    async function push(): ReturnType<TaskSyncService['push']> {
        return taskSync.push({ connection, source, tokens });
    }

    async function edit(task: TaskDocument, patch: { title: string }): Promise<void> {
        await tasks.update({ taskId: String(task._id), userId, input: patch });
    }

    async function stored(sourceId = 'r1'): Promise<TaskDocument> {
        return taskModel
            .findOne({ userId: connection.userId, externalAccountId: connection.externalAccountId, sourceId })
            .orFail();
    }

    async function ledger(): Promise<SyncWriteDocument[]> {
        return taskSync.listWrites({ connectionId: connection._id, limit: 10 });
    }

    async function undo(writeId: string): Promise<void> {
        await taskSync.undo({ userId, connectionId: String(connection._id), writeId });
    }

    async function undoLatest(): Promise<string> {
        const [entry] = await ledger();
        const writeId = String(entry?._id);

        await undo(writeId);

        return writeId;
    }
});

function remote(overrides: Partial<RemoteTask> = {}): RemoteTask {
    return {
        sourceId: 'r1',
        title: 'Task',
        description: null,
        status: 'open',
        priority: null,
        due: null,
        deadline: null,
        duration: null,
        parentSourceId: null,
        tags: [],
        updatedAt: new Date(),
        ...overrides,
    };
}
