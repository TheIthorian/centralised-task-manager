import { Test } from '@nestjs/testing';
import { ConfigModule } from '@nestjs/config';
import { MongooseModule, getModelToken } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { ExternalTaskSourceRegistry, type RemoteTask, type TaskFields } from '@ctm/connectors';
import { ConflictError, ExternalServiceError } from '@ctm/errors';
import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest';
import {
    Job,
    JobSchema,
    SyncMode,
    SyncWrite,
    SyncWriteSchema,
    type SyncWriteDocument,
    Task,
    TASK_SYNC_JOB_MODEL,
    type TaskDocument,
    TaskSchema,
    type TaskSyncJobDocument,
    TaskSyncJobSchema,
} from '@ctm/db';
import { ConnectorsService, type ClaimedConnection } from '../connectors/connectors.service.js';
import { TasksService, TaskSyncService, type LocalChanges } from '@ctm/domain';
import { SyncGateway } from './sync.gateway.js';
import { SyncService } from './sync.service.js';

describe('SyncService per connection', () => {
    let service: SyncService;
    let taskSync: TaskSyncService;
    let taskModel: Model<TaskDocument>;
    let jobModel: Model<TaskSyncJobDocument>;
    const userId = new Types.ObjectId().toString();
    const connectionId = new Types.ObjectId().toString();
    const otherConnectionId = new Types.ObjectId().toString();
    const externalAccountId = `acct-A-${Date.now()}`;

    const claim = {
        connection: {
            _id: connectionId,
            userId: new Types.ObjectId(userId),
            source: 'google_tasks',
            externalAccountId,
            settings: {},
            syncCursor: 'cursor-1',
            syncBaseReady: true,
            syncMode: SyncMode.TwoWay,
            syncFailures: 0,
        },
        lockedUntil: new Date(Date.now() + 60_000),
    } as unknown as ClaimedConnection;

    const connectorsStub = {
        claimConnection: vi.fn().mockResolvedValue(claim),
        getConnectionForSync: vi.fn().mockResolvedValue(claim.connection),
        ensureFreshTokens: vi.fn().mockResolvedValue({
            accessToken: 'a',
            refreshToken: 'r',
            expiresAt: new Date(Date.now() + 3600_000),
        }),
        completeSync: vi.fn().mockResolvedValue(undefined),
        failSync: vi.fn().mockResolvedValue(undefined),
        abandonSync: vi.fn().mockResolvedValue(undefined),
    };

    const fetchChanges = vi.fn();
    const registryStub = {
        get: vi.fn().mockReturnValue({
            fetchChanges,
            writableFields: new Set(),
            toSourceFields: (fields: TaskFields): TaskFields => fields,
        }),
    };

    beforeEach(() => {
        vi.clearAllMocks();
        fetchChanges.mockResolvedValue({ tasks: [remoteTask()], deletedSourceIds: [], cursor: 'cursor-2' });
    });

    beforeAll(async () => {
        const moduleRef = await Test.createTestingModule({
            imports: [
                ConfigModule.forRoot({ isGlobal: true }),
                MongooseModule.forRoot(process.env['MONGODB_URI']!),
                MongooseModule.forFeature([
                    {
                        name: Job.name,
                        schema: JobSchema,
                        discriminators: [{ name: TASK_SYNC_JOB_MODEL, schema: TaskSyncJobSchema }],
                    },
                    { name: Task.name, schema: TaskSchema },
                    { name: SyncWrite.name, schema: SyncWriteSchema },
                ]),
            ],
            providers: [
                SyncService,
                {
                    provide: TaskSyncService,
                    inject: [getModelToken(Task.name), getModelToken(SyncWrite.name)],
                    useFactory: (
                        taskModel: Model<TaskDocument>,
                        syncWriteModel: Model<SyncWriteDocument>,
                    ): TaskSyncService =>
                        new TaskSyncService({
                            taskModel,
                            syncWriteModel,
                            tasks: new TasksService({ taskModel }),
                            localChanges: {} as LocalChanges,
                        }),
                },
                { provide: ConnectorsService, useValue: connectorsStub },
                { provide: ExternalTaskSourceRegistry, useValue: registryStub },
                { provide: SyncGateway, useValue: { emitProgress: vi.fn() } },
            ],
        }).compile();

        service = moduleRef.get(SyncService);
        taskSync = moduleRef.get(TaskSyncService);
        taskModel = moduleRef.get<Model<TaskDocument>>(getModelToken(Task.name));
        jobModel = moduleRef.get<Model<TaskSyncJobDocument>>(getModelToken(TASK_SYNC_JOB_MODEL));
    });

    it('closes a job a restart cut off when the connection is next synced', async () => {
        const cutOff = await jobModel.create({
            userId: new Types.ObjectId(userId),
            connectionId,
            source: 'google_tasks',
            status: 'running',
        });
        const elsewhere = await jobModel.create({
            userId: new Types.ObjectId(userId),
            connectionId: otherConnectionId,
            source: 'google_tasks',
            status: 'running',
        });

        await service.runScheduled(claim);

        expect((await jobModel.findById(cutOff._id))?.status).toBe('failed');
        expect((await jobModel.findById(elsewhere._id))?.status).toBe('running');
    });

    it('createJob + runSync syncs a single connection and stamps its account', async () => {
        const job = await service.createJob({ userId, connectionId });

        expect(job.connectionId).toBe(connectionId);
        expect(job.source).toBe('google_tasks');

        let status = job.status as string;

        for (let i = 0; i < 50 && status !== 'done' && status !== 'failed'; i++) {
            await new Promise((resolve) => setTimeout(resolve, 100));

            const fresh = await service.getJob({ userId, jobId: String(job._id), connectionId });

            status = fresh.status;
        }

        expect(status).toBe('done');

        const tasks = await taskModel.find({ userId: new Types.ObjectId(userId), externalAccountId });

        expect(tasks).toHaveLength(1);
        expect(connectorsStub.ensureFreshTokens).toHaveBeenCalledWith({ userId, connectionId });
        expect(fetchChanges).toHaveBeenCalledWith(expect.objectContaining({ cursor: 'cursor-1' }));
        expect(connectorsStub.completeSync).toHaveBeenCalledWith({ claim, cursor: 'cursor-2' });
    });

    it('returns the running job instead of starting a second sync', async () => {
        const running = await seedJob({ status: 'running', connectionId: otherConnectionId });
        connectorsStub.claimConnection.mockResolvedValueOnce(null);

        const job = await service.createJob({ userId, connectionId: otherConnectionId });

        expect(String(job._id)).toBe(running);
        expect(fetchChanges).not.toHaveBeenCalled();
    });

    it('refuses a new sync while a cancelled one is still stopping', async () => {
        connectorsStub.claimConnection.mockResolvedValueOnce(null);

        await expect(
            service.createJob({ userId, connectionId: new Types.ObjectId().toString() }),
        ).rejects.toBeInstanceOf(ConflictError);
    });

    it('records a failure and leaves the cursor alone', async () => {
        fetchChanges.mockRejectedValueOnce(new ExternalServiceError('google', 'HTTP 500'));

        await service.runScheduled(claim);

        expect(connectorsStub.failSync).toHaveBeenCalledWith({ claim, error: 'google: HTTP 500' });
        expect(connectorsStub.completeSync).not.toHaveBeenCalled();
    });

    it.each([
        { reason: 'the account is too full to import everything', droppedOverQuota: 1, interrupted: false },
        { reason: 'a task was edited while being stored', droppedOverQuota: 0, interrupted: true },
    ])('keeps the old cursor when $reason', async ({ droppedOverQuota, interrupted }) => {
        vi.spyOn(taskSync, 'applyRemote').mockResolvedValueOnce({
            synced: 0,
            skipped: 0,
            droppedOverQuota,
            interrupted,
        });

        await service.runScheduled(claim);

        expect(connectorsStub.completeSync).toHaveBeenCalledWith({ claim, cursor: null });
    });

    it('fetches everything until the connection has recorded what its source holds', async () => {
        const connection = { ...claim.connection, syncBaseReady: false } as ClaimedConnection['connection'];

        await service.runScheduled({ ...claim, connection });

        expect(fetchChanges).toHaveBeenCalledWith(expect.objectContaining({ cursor: null }));
    });

    it('pushes with the settings in force once the pull is done', async () => {
        const push = vi.spyOn(taskSync, 'push').mockResolvedValueOnce({ pushed: 2, pushFailed: 1 });
        const connection = { ...claim.connection, syncMode: SyncMode.ReadOnly };
        connectorsStub.getConnectionForSync.mockResolvedValueOnce(connection);

        await service.runScheduled(claim);

        expect(push).toHaveBeenCalledWith(expect.objectContaining({ connection }));
        expect(await jobModel.findOne({ connectionId }).sort({ createdAt: -1 })).toMatchObject({
            status: 'done',
            pushed: 2,
            pushFailed: 1,
        });
    });

    it('releases the connection when cancelled mid-fetch', async () => {
        fetchChanges.mockImplementationOnce(async () => {
            await jobModel.updateMany({ connectionId, status: 'running' }, { status: 'cancelled' });

            return { tasks: [remoteTask()], deletedSourceIds: [], cursor: 'cursor-2' };
        });

        await service.runScheduled(claim);

        expect(connectorsStub.abandonSync).toHaveBeenCalledWith(claim);
        expect(connectorsStub.completeSync).not.toHaveBeenCalled();
    });

    it('lets scheduled job records expire', async () => {
        await service.runScheduled(claim);

        const job = await jobModel.findOne({ connectionId }).sort({ createdAt: -1 });

        expect(job?.expiresAt?.getTime()).toBeGreaterThan(Date.now());
    });

    it('getJob 404s when the job belongs to a different connection', async () => {
        const jobId = await seedJob();

        await expect(
            service.getJob({ userId, jobId, connectionId: new Types.ObjectId().toString() }),
        ).rejects.toMatchObject({ status: 404 });
    });

    it('getJob 404s for another user, matching the not-found status exactly', async () => {
        const jobId = await seedJob();

        await expect(
            service.getJob({ userId: new Types.ObjectId().toString(), jobId, connectionId }),
        ).rejects.toMatchObject({ status: 404 });
    });

    it('getJob 404s for an unknown job', async () => {
        await expect(
            service.getJob({ userId, jobId: new Types.ObjectId().toString(), connectionId }),
        ).rejects.toMatchObject({ status: 404 });
    });

    it('getJob returns the job under its own connection', async () => {
        const jobId = await seedJob();

        const job = await service.getJob({ userId, jobId, connectionId });

        expect(String(job._id)).toBe(jobId);
    });

    /** Inserts a queued job directly, so the lookup checks are tested without starting a background sync. */
    async function seedJob(overrides: Partial<TaskSyncJobDocument> = {}): Promise<string> {
        const job = await jobModel.create({
            userId: new Types.ObjectId(userId),
            connectionId,
            source: 'google_tasks',
            status: 'queued',
            stage: null,
            synced: 0,
            skipped: 0,
            droppedOverQuota: 0,
            ...overrides,
        });

        return String(job._id);
    }

    function remoteTask(): RemoteTask {
        return {
            sourceId: `r1-${externalAccountId}`,
            title: 'Remote task',
            description: null,
            status: 'open',
            priority: null,
            due: null,
            deadline: null,
            duration: null,
            parentSourceId: null,
            tags: [],
            updatedAt: null,
        };
    }
});
