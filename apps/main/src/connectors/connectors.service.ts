import { Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { InternalError, QuotaExceededError, ValidationError } from '@ctm/errors';
import { InjectModel } from '@nestjs/mongoose';
import { JwtService } from '@nestjs/jwt';
import { Model, Types } from 'mongoose';
import { ConnectorName, OAuthConnectorRegistry } from '@ctm/connectors';
import type { OAuthTokens } from '@ctm/connectors';
import { TaskSyncService } from '@ctm/domain';
import { ConflictWinner, ConnectorConfig, SyncMode, type ConnectorConfigDocument } from '@ctm/db';
import { EncryptionService } from './encryption.service.js';
import { MAX_CONNECTIONS_PER_CONNECTOR } from '../config/limits.js';

type OAuthStatePayload = { sub: string };

const HOUR_MS = 60 * 60 * 1000;
const SYNC_INTERVAL_MS = HOUR_MS;
const MAX_SYNC_BACKOFF_MS = 24 * HOUR_MS;
/** Longer than any first import should take: Notion needs a request per page at three a second. */
const SYNC_LOCK_MS = HOUR_MS / 2;
const FAILURES_BEFORE_ALERT = 3;
const MAX_ERROR_LENGTH = 2000;

/** A connection held for one sync. */
export type ClaimedConnection = {
    connection: ConnectorConfigDocument;
    lockedUntil: Date;
};

/** Makes the next sync start over at the next opportunity, and stops a running one saving its cursor. */
const RESTART_SYNC = { syncCursor: null, nextSyncAt: null, syncLockedUntil: null, syncFailures: 0 };

/**
 * Whether Central may write to an account. Connections made before this was recorded asked Todoist
 * for read access only.
 */
export function hasWriteAccess({ source, writeAccess }: ConnectorConfigDocument): boolean {
    return writeAccess ?? source !== ConnectorName.Todoist;
}

@Injectable()
export class ConnectorsService {
    private readonly refreshes = new Map<string, Promise<OAuthTokens>>();

    constructor(
        @InjectModel(ConnectorConfig.name) private readonly configModel: Model<ConnectorConfigDocument>,
        private readonly registry: OAuthConnectorRegistry,
        private readonly encryption: EncryptionService,
        private readonly jwt: JwtService,
        private readonly taskSync: TaskSyncService,
    ) {}

    /** List all available connector source names. */
    listAvailable(): ConnectorName[] {
        return this.registry.list();
    }

    /** List the current user's connector configs. */
    async listConfigs(userId: string): Promise<ConnectorConfigDocument[]> {
        return this.configModel.find({ userId: new Types.ObjectId(userId) });
    }

    /** Get the OAuth authorization URL for a connector source. */
    async getOAuthUrl({ userId, source }: { userId: string; source: ConnectorName }): Promise<string> {
        const connector = this.registry.get(source);
        const state = this.jwt.sign({ sub: userId }, { expiresIn: '15m' });

        return connector.getAuthUrl(state);
    }

    /** Verify an OAuth state JWT. Throws if invalid or expired. */
    verifyState(state: string): { userId: string } {
        try {
            const payload = this.jwt.verify<OAuthStatePayload>(state);
            return { userId: payload.sub };
        } catch {
            throw new UnauthorizedException('Invalid or expired OAuth state');
        }
    }

    /** Handle OAuth callback: exchange code, resolve account identity, encrypt and upsert tokens per account. */
    async handleCallback({
        source,
        code,
        userId,
    }: {
        source: ConnectorName;
        code: string;
        userId: string;
    }): Promise<ConnectorConfigDocument> {
        const connector = this.registry.get(source);
        const tokens = await connector.exchangeCode(code);
        const identity = await connector.resolveAccountIdentity(tokens);
        const extra = (await connector.resolveConnectionSettings?.(tokens)) ?? {};

        await this.assertConnectionAllowed({ userId, source, externalAccountId: identity.externalAccountId });

        const doc = await this.configModel.findOneAndUpdate(
            { userId: new Types.ObjectId(userId), source, externalAccountId: identity.externalAccountId },
            {
                ...extra,
                externalAccountId: identity.externalAccountId,
                email: identity.email ?? null,
                label: identity.label ?? null,
                accessToken: this.encryption.encrypt(tokens.accessToken),
                refreshToken: this.encryption.encrypt(tokens.refreshToken),
                tokenExpiresAt: tokens.expiresAt,
                enabled: true,
                lastError: null,
                writeAccess: true,
                ...RESTART_SYNC,
                $setOnInsert: { syncMode: SyncMode.TickOff },
            },
            { upsert: true, returnDocument: 'after' },
        );

        if (!doc) throw new InternalError('Upsert failed unexpectedly');

        return doc;
    }

    /**
     * Guard the per-source connection cap. Reconnecting an account that is already linked
     * is always allowed — only adding a new account can push a user over the limit.
     */
    private async assertConnectionAllowed({
        userId,
        source,
        externalAccountId,
    }: {
        userId: string;
        source: ConnectorName;
        externalAccountId: string;
    }): Promise<void> {
        const existing = await this.configModel.findOne({
            userId: new Types.ObjectId(userId),
            source,
            externalAccountId,
        });

        if (existing) return;

        const count = await this.configModel.countDocuments({ userId: new Types.ObjectId(userId), source });

        if (count >= MAX_CONNECTIONS_PER_CONNECTOR) {
            throw new QuotaExceededError(
                `You can connect at most ${MAX_CONNECTIONS_PER_CONNECTOR} ${source} accounts. Remove one first.`,
            );
        }
    }

    /** List all of a user's connection rows for one source. */
    async listConnectionsForSource({
        userId,
        source,
    }: {
        userId: string;
        source: ConnectorName;
    }): Promise<ConnectorConfigDocument[]> {
        return this.configModel.find({ userId: new Types.ObjectId(userId), source });
    }

    /** Load a single connection by id, scoped to the user. Throws if not found. */
    private async getConnection({
        userId,
        connectionId,
    }: {
        userId: string;
        connectionId: string;
    }): Promise<ConnectorConfigDocument> {
        const doc = await this.configModel.findOne({
            _id: connectionId,
            userId: new Types.ObjectId(userId),
        });

        if (!doc) throw new NotFoundException('Connection not found');

        return doc;
    }

    /** Load a single connection by id (public wrapper for sync). Throws if not found. */
    async getConnectionForSync({
        userId,
        connectionId,
    }: {
        userId: string;
        connectionId: string;
    }): Promise<ConnectorConfigDocument> {
        return this.getConnection({ userId, connectionId });
    }

    /** Get the source name for a connection. Throws if not found. */
    async getConnectionSource({ userId, connectionId }: { userId: string; connectionId: string }): Promise<string> {
        const doc = await this.getConnection({ userId, connectionId });

        return doc.source;
    }

    /** Update a connector config's settings or enabled state. */
    async update({
        configId,
        userId,
        patch,
    }: {
        configId: string;
        userId: string;
        patch: { enabled?: boolean; settings?: Record<string, unknown> };
    }): Promise<ConnectorConfigDocument> {
        const doc = await this.configModel.findOneAndUpdate(
            { _id: configId, userId: new Types.ObjectId(userId) },
            { ...patch, ...(patch.settings && RESTART_SYNC) },
            { returnDocument: 'after' },
        );

        if (!doc) throw new NotFoundException('Connector config not found');

        return doc;
    }

    /** Choose which changes a connection sends and how its conflicts settle, then ask it to sync. */
    async updateSyncSettings({
        userId,
        connectionId,
        mode,
        conflictWinner,
    }: {
        userId: string;
        connectionId: string;
        mode: SyncMode;
        conflictWinner: ConflictWinner;
    }): Promise<ConnectorConfigDocument> {
        const connection = await this.getConnection({ userId, connectionId });

        if (mode !== SyncMode.ReadOnly && !hasWriteAccess(connection)) {
            throw new ValidationError('Reconnect this account to let Central make changes to it');
        }

        connection.set({ syncMode: mode, conflictWinner, syncRequestedAt: new Date() });

        return connection.save({ validateModifiedOnly: true });
    }

    /** Remove a single connection by id. */
    async removeConnection({ userId, connectionId }: { userId: string; connectionId: string }): Promise<void> {
        const result = await this.configModel.deleteOne({
            _id: connectionId,
            userId: new Types.ObjectId(userId),
        });

        if (result.deletedCount === 0) throw new NotFoundException('Connection not found');

        await this.taskSync.forgetAccount({ connectionId });
    }

    /** Get decrypted OAuthTokens for a connection. Throws NotFoundException if not connected. */
    async getDecryptedTokens({ userId, connectionId }: { userId: string; connectionId: string }): Promise<OAuthTokens> {
        const config = await this.getConnection({ userId, connectionId });

        return {
            accessToken: this.encryption.decrypt(config.accessToken),
            refreshToken: this.encryption.decrypt(config.refreshToken),
            expiresAt: config.tokenExpiresAt,
        };
    }

    /**
     * Returns decrypted tokens for a connection, refreshing them first if they
     * expire within 5 minutes. Persists updated tokens to the database on refresh.
     */
    async ensureFreshTokens({ userId, connectionId }: { userId: string; connectionId: string }): Promise<OAuthTokens> {
        const config = await this.getConnection({ userId, connectionId });

        const tokens: OAuthTokens = {
            accessToken: this.encryption.decrypt(config.accessToken),
            refreshToken: this.encryption.decrypt(config.refreshToken),
            expiresAt: config.tokenExpiresAt,
        };

        const msUntilExpiry = config.tokenExpiresAt.getTime() - Date.now();

        if (msUntilExpiry > 5 * 60 * 1000) {
            return tokens;
        }

        // Providers that rotate refresh tokens reject the second of two concurrent refreshes, and a
        // health check can easily overlap a sync.
        const inFlight = this.refreshes.get(connectionId);

        if (inFlight) return inFlight;

        const refresh = this.refreshTokens({ config, tokens }).finally(() => this.refreshes.delete(connectionId));

        this.refreshes.set(connectionId, refresh);

        return refresh;
    }

    /** Get the stored settings for a connection. Returns empty object if not found. */
    async getSettings({
        userId,
        connectionId,
    }: {
        userId: string;
        connectionId: string;
    }): Promise<Record<string, unknown>> {
        const config = await this.getConnection({ userId, connectionId });

        return config.settings ?? {};
    }

    /**
     * Claim the longest-overdue connection for the scheduled sync, or null when none is due.
     * Claiming is atomic, so any number of workers can call this at once.
     */
    async claimDueConnection({ sources }: { sources: ConnectorName[] }): Promise<ClaimedConnection | null> {
        const now = new Date();

        return this.claim({
            filter: {
                enabled: true,
                $and: [
                    {
                        $or: [
                            // Not $lte: that would leave out a connection that has never been scheduled.
                            { nextSyncAt: { $not: { $gt: now } } },
                            // A failing connection waits out its backoff however much is edited.
                            { syncRequestedAt: { $ne: null }, syncFailures: 0 },
                        ],
                    },
                ],
                $or: sources.map((source) => ({ source, ...this.setupCompleteFilter(source) })),
            },
            now,
        });
    }

    /** Claim one connection for a sync the user asked for, or null when a sync already holds it. */
    async claimConnection({
        userId,
        connectionId,
    }: {
        userId: string;
        connectionId: string;
    }): Promise<ClaimedConnection | null> {
        await this.getConnection({ userId, connectionId });

        return this.claim({
            filter: { _id: connectionId, userId: new Types.ObjectId(userId) },
            now: new Date(),
        });
    }

    /** Record a finished sync, release the claim and schedule the next one. */
    async completeSync({ claim, cursor }: { claim: ClaimedConnection; cursor: string | null }): Promise<void> {
        const now = new Date();

        await this.releaseClaim({
            claim,
            patch: {
                lastSyncedAt: now,
                lastError: null,
                syncFailures: 0,
                nextSyncAt: new Date(now.getTime() + SYNC_INTERVAL_MS),
                ...(cursor !== null && { syncCursor: cursor, syncBaseReady: true }),
            },
        });
    }

    /** Record a failed sync, release the claim and back off before the next attempt. */
    async failSync({ claim, error }: { claim: ClaimedConnection; error: string }): Promise<void> {
        const failures = claim.connection.syncFailures + 1;
        const delay = Math.min(SYNC_INTERVAL_MS * 2 ** (failures - 1), MAX_SYNC_BACKOFF_MS);

        await this.releaseClaim({
            claim,
            patch: {
                syncFailures: failures,
                nextSyncAt: new Date(Date.now() + delay),
                // `lastError` triggers a "needs reconnecting" alert, which one provider outage should not.
                // The cursor goes too, in case the provider no longer accepts it.
                ...(failures >= FAILURES_BEFORE_ALERT && {
                    lastError: error.slice(0, MAX_ERROR_LENGTH),
                    syncCursor: null,
                }),
            },
        });
    }

    /** Release a claim without recording a result, for a sync that was cancelled. */
    async abandonSync(claim: ClaimedConnection): Promise<void> {
        await this.releaseClaim({ claim, patch: { nextSyncAt: new Date(Date.now() + SYNC_INTERVAL_MS) } });
    }

    private async claim({
        filter,
        now,
    }: {
        filter: Record<string, unknown>;
        now: Date;
    }): Promise<ClaimedConnection | null> {
        const lockedUntil = new Date(now.getTime() + SYNC_LOCK_MS);

        const connection = await this.configModel.findOneAndUpdate(
            { ...filter, syncLockedUntil: { $not: { $gt: now } } },
            { syncLockedUntil: lockedUntil, syncRequestedAt: null },
            { returnDocument: 'after', sort: { nextSyncAt: 1 } },
        );

        return connection && { connection, lockedUntil };
    }

    /** Matches on the claim's own expiry, so a sync that outlived it cannot overwrite its successor. */
    private async releaseClaim({
        claim,
        patch,
    }: {
        claim: ClaimedConnection;
        patch: Record<string, unknown>;
    }): Promise<void> {
        await this.configModel.updateOne(
            { _id: claim.connection._id, syncLockedUntil: claim.lockedUntil },
            { ...patch, syncLockedUntil: null },
        );
    }

    private setupCompleteFilter(source: ConnectorName): Record<string, unknown> {
        const fields = Object.entries(this.registry.get(source).connectionDetailsSchema);

        return Object.fromEntries(
            fields
                .filter(([, field]) => field.inputDefinition.required)
                .map(([key]) => [`settings.${key}`, { $exists: true }]),
        );
    }

    private async refreshTokens({
        config,
        tokens,
    }: {
        config: ConnectorConfigDocument;
        tokens: OAuthTokens;
    }): Promise<OAuthTokens> {
        const fresh = await this.registry.get(config.source as ConnectorName).refreshToken(tokens);

        await this.configModel.findByIdAndUpdate(config._id, {
            accessToken: this.encryption.encrypt(fresh.accessToken),
            refreshToken: this.encryption.encrypt(fresh.refreshToken),
            tokenExpiresAt: fresh.expiresAt,
        });

        return fresh;
    }
}
