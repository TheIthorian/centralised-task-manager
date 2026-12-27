import { Test } from '@nestjs/testing';
import { ConfigModule } from '@nestjs/config';
import { MongooseModule, getModelToken } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { ExternalTaskSourceRegistry, type RemoteTask } from '@ctm/connectors';
import { ConflictError, ExternalServiceError } from '@ctm/errors';
import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest';
import {
    Job,
    JobSchema,
    Task,
    TASK_SYNC_JOB_MODEL,
    type TaskDocument,
    TaskSchema,
    type TaskSyncJobDocument,
    TaskSyncJobSchema,
} from '@ctm/db';
import { ConnectorsService, type ClaimedConnection } from '../connectors/connectors.service.js';
import { TasksService } from '@ctm/domain';
import { SyncGateway } from './sync.gateway.js';
import { SyncService } from './sync.service.js';

describe('SyncService per connection', () => {
    let service: SyncService;
    let tasksService: TasksService;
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
            syncFailures: 0,
        },
        lockedUntil: new Date(Date.now() + 60_000),
    } as unknown as ClaimedConnection;

    const connectorsStub = {
        claimConnection: vi.fn().mockResolvedValue(claim),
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
    const registryStub = { get: vi.fn().mockReturnValue({ fetchChanges }) };

    beforeEach(() => {
        vi.clearAllMocks();
        fetchChanges.mockResolvedValue({ tasks: [remoteTask()], cursor: 'cursor-2' });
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
                ]),
            ],
            providers: [
                SyncService,
                {
                    provide: TasksService,
                    inject: [getModelToken(Task.name)],
                    useFactory: (taskModel: Model<TaskDocument>): TasksService => new TasksService({ taskModel }),
                },
                { provide: ConnectorsService, useValue: connectorsStub },
                { provide: ExternalTaskSourceRegistry, useValue: registryStub },
                { provide: SyncGateway, useValue: { emitProgress: vi.fn() } },
            ],
        }).compile();

        service = moduleRef.get(SyncService);
        tasksService = moduleRef.get(TasksService);
        taskModel = moduleRef.get<Model<TaskDocument>>(getModelToken(Task.name));
        jobModel = moduleRef.get<Model<TaskSyncJobDocument>>(getModelToken(TASK_SYNC_JOB_MODEL));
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

    it('keeps the old cursor when the account is too full to import everything', async () => {
        vi.spyOn(tasksService, 'upsertFromRemote').mockResolvedValueOnce({
            synced: 0,
            skipped: 0,
            droppedOverQuota: 1,
        });

        await service.runScheduled(claim);

        expect(connectorsStub.completeSync).toHaveBeenCalledWith({ claim, cursor: null });
    });

    it('releases the connection when cancelled mid-fetch', async () => {
        fetchChanges.mockImplementationOnce(async () => {
            await jobModel.updateMany({ connectionId, status: 'running' }, { status: 'cancelled' });

            return { tasks: [remoteTask()], cursor: 'cursor-2' };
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
        };
    }
});
