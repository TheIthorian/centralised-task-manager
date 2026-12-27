import { Injectable, NotFoundException } from '@nestjs/common';
import { appLogger } from '../logging/app-logger.js';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { TaskConnectorName, ExternalTaskSourceRegistry } from '@ctm/connectors';
import { Job, TASK_SYNC_JOB_MODEL, type ConnectorConfigDocument, type TaskSyncJobDocument } from '@ctm/db';
import { ConflictError } from '@ctm/errors';
import { ConnectorsService, type ClaimedConnection } from '../connectors/connectors.service.js';
import { TaskSyncService, type ApplyRemoteResult, type PushResult } from '@ctm/domain';
import { SyncGateway } from './sync.gateway.js';

/** Scheduled syncs run hourly for every connection, so their records are not kept. */
const SCHEDULED_JOB_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;

@Injectable()
export class SyncService {
    private readonly logger = appLogger(SyncService.name);

    constructor(
        // Injected to ensure Mongoose registers the base Job model before the discriminator is used.
        @InjectModel(Job.name) _jobModel: Model<never>,
        @InjectModel(TASK_SYNC_JOB_MODEL) private readonly taskSyncModel: Model<TaskSyncJobDocument>,
        private readonly connectors: ConnectorsService,
        private readonly registry: ExternalTaskSourceRegistry,
        private readonly taskSync: TaskSyncService,
        private readonly gateway: SyncGateway,
    ) {}

    /**
     * Start syncing a connection in the background and return its job. When a sync is already
     * running, returns that one instead.
     */
    async createJob({ userId, connectionId }: { userId: string; connectionId: string }): Promise<TaskSyncJobDocument> {
        const claim = await this.connectors.claimConnection({ userId, connectionId });

        if (!claim) return this.getActiveJob({ userId, connectionId });

        const job = await this.createJobRecord({ claim, expiresAt: null });

        void this.runSync({ job, claim });

        return job;
    }

    /** Sync a connection the scheduler has claimed. Resolves when it finishes, whether or not it succeeded. */
    async runScheduled(claim: ClaimedConnection): Promise<void> {
        const job = await this.createJobRecord({
            claim,
            expiresAt: new Date(Date.now() + SCHEDULED_JOB_RETENTION_MS),
        });

        await this.runSync({ job, claim });
    }

    /** Retrieve a job by ID within a connection. Throws 404 when it does not exist, belongs to another user, or sits on another connection. */
    async getJob({
        userId,
        jobId,
        connectionId,
    }: {
        userId: string;
        jobId: string;
        connectionId: string;
    }): Promise<TaskSyncJobDocument> {
        const job = await this.taskSyncModel.findById(jobId);

        // One 404 for every miss: a distinct status for "owned by someone else" would confirm the job id exists.
        if (!job || String(job.userId) !== userId || job.connectionId !== connectionId) {
            throw new NotFoundException('Sync job not found');
        }

        return job;
    }

    /** Cancel a queued or running job. No-op if already terminal. */
    async cancelJob({
        userId,
        jobId,
        connectionId,
    }: {
        userId: string;
        jobId: string;
        connectionId: string;
    }): Promise<void> {
        // Verify ownership first
        await this.getJob({ userId, jobId, connectionId });

        // Atomic status-guarded update — prevents TOCTOU race with runSync completing
        const updated = await this.taskSyncModel.findOneAndUpdate(
            { _id: jobId, status: { $in: ['queued', 'running'] } },
            { status: 'cancelled', completedAt: new Date() },
            { returnDocument: 'after' },
        );

        if (updated) this.gateway.emitProgress(userId, updated);
        // If updated is null, job was already terminal — no-op is intentional
    }

    private async getActiveJob({
        userId,
        connectionId,
    }: {
        userId: string;
        connectionId: string;
    }): Promise<TaskSyncJobDocument> {
        const job = await this.taskSyncModel
            .findOne({ userId: new Types.ObjectId(userId), connectionId, status: { $in: ['queued', 'running'] } })
            .sort({ createdAt: -1 });

        // A cancelled sync keeps its claim until the request it was waiting on returns.
        if (!job) throw new ConflictError('The previous sync is still stopping. Try again in a moment.');

        return job;
    }

    private async createJobRecord({
        claim: { connection },
        expiresAt,
    }: {
        claim: ClaimedConnection;
        expiresAt: Date | null;
    }): Promise<TaskSyncJobDocument> {
        // The claim proves nothing else is syncing this connection, so a job still open was cut off
        // by a restart. Left open, whoever is following it would wait for ever.
        await this.taskSyncModel.updateMany(
            { userId: connection.userId, connectionId: String(connection._id), status: { $in: ['queued', 'running'] } },
            { status: 'failed', error: 'The sync was interrupted.', completedAt: new Date() },
        );

        return this.taskSyncModel.create({
            userId: connection.userId,
            connectionId: String(connection._id),
            source: connection.source,
            status: 'queued',
            stage: null,
            synced: 0,
            skipped: 0,
            droppedOverQuota: 0,
            pushed: 0,
            pushFailed: 0,
            expiresAt,
        });
    }

    private async runSync({ job, claim }: { job: TaskSyncJobDocument; claim: ClaimedConnection }): Promise<void> {
        const jobId = String(job._id);
        const userId = String(claim.connection.userId);
        const connectionId = String(claim.connection._id);

        try {
            const pulled = await this.pull({ jobId, userId, connectionId, connection: claim.connection });
            const pushed = pulled && (await this.push({ jobId, userId, connectionId }));

            if (!pulled || !pushed) {
                await this.connectors.abandonSync(claim);

                return;
            }

            const { cursor, interrupted, ...counts } = pulled;
            // Moving on would lose the tasks not stored, since only changes are fetched from here.
            const incomplete = interrupted || counts.droppedOverQuota > 0;

            await this.connectors.completeSync({ claim, cursor: incomplete ? null : cursor });
            // Last, because clients re-read the connection's sync time when they see `done`.
            await this.updateActiveJob({
                jobId,
                userId,
                patch: { ...counts, ...pushed, status: 'done', stage: null, completedAt: new Date() },
            });
        } catch (err) {
            const message = err instanceof Error ? err.message : 'Unknown error';

            this.logger.error({ err, jobId, connectionId, userId }, 'Sync job failed');

            await this.connectors.failSync({ claim, error: message });
            await this.updateActiveJob({
                jobId,
                userId,
                patch: { status: 'failed', error: message, completedAt: new Date() },
            });
        }
    }

    /** Fetch and store a connection's changes. Returns null when the job was cancelled part way. */
    private async pull({
        jobId,
        userId,
        connectionId,
        connection,
    }: {
        jobId: string;
        userId: string;
        connectionId: string;
        connection: ConnectorConfigDocument;
    }): Promise<(ApplyRemoteResult & { cursor: string }) | null> {
        const fetching = { status: 'running', stage: 'fetching' } as const;

        if (!(await this.updateActiveJob({ jobId, userId, patch: fetching }))) return null;

        const source = this.registry.get(connection.source as unknown as TaskConnectorName);
        const tokens = await this.connectors.ensureFreshTokens({ userId, connectionId });
        const changes = await source.fetchChanges({
            tokens,
            connectionDetails: connection.settings ?? {},
            cursor: connection.syncBaseReady ? (connection.syncCursor ?? null) : null,
        });

        if (!(await this.updateActiveJob({ jobId, userId, patch: { stage: 'upserting' } }))) return null;

        const result = await this.taskSync.applyRemote({ connection, source, changes });

        return { ...result, cursor: changes.cursor };
    }

    /** Send Central's changes to a connection. Returns null when the job was cancelled first. */
    private async push({
        jobId,
        userId,
        connectionId,
    }: {
        jobId: string;
        userId: string;
        connectionId: string;
    }): Promise<PushResult | null> {
        if (!(await this.updateActiveJob({ jobId, userId, patch: { stage: 'pushing' } }))) return null;

        // Read again, because the user may have turned writing off during the pull.
        const connection = await this.connectors.getConnectionForSync({ userId, connectionId });
        const tokens = await this.connectors.ensureFreshTokens({ userId, connectionId });

        return this.taskSync.push({
            connection,
            source: this.registry.get(connection.source as unknown as TaskConnectorName),
            tokens,
        });
    }

    /** Update a job and tell the user, unless it has been cancelled or removed, when it returns null. */
    private async updateActiveJob({
        jobId,
        userId,
        patch,
    }: {
        jobId: string;
        userId: string;
        patch: Partial<TaskSyncJobDocument>;
    }): Promise<TaskSyncJobDocument | null> {
        const job = await this.taskSyncModel.findOneAndUpdate(
            { _id: jobId, status: { $in: ['queued', 'running'] } },
            patch,
            { returnDocument: 'after' },
        );

        if (job) this.gateway.emitProgress(userId, job);

        return job;
    }
}
