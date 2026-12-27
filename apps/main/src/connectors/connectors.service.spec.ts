import { describe, it, expect, vi, beforeAll } from 'vitest';
import { NotFoundException } from '@nestjs/common';
import { QuotaExceededError } from '@ctm/errors';
import { MAX_CONNECTIONS_PER_CONNECTOR } from '../config/limits.js';
import { Test } from '@nestjs/testing';
import { ConfigModule } from '@nestjs/config';
import { MongooseModule, getModelToken } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { ConnectorsService, type ClaimedConnection } from './connectors.service.js';
import {
    ConflictWinner,
    ConnectorConfig,
    ConnectorConfigSchema,
    SyncMode,
    type ConnectorConfigDocument,
} from '@ctm/db';
import { TaskSyncService } from '@ctm/domain';
import { EncryptionService } from './encryption.service.js';
import { JwtService } from '@nestjs/jwt';
import { OAuthConnectorRegistry, ConnectorName } from '@ctm/connectors';
import type { OAuthTokens } from '@ctm/connectors';

const freshTokens: OAuthTokens = {
    accessToken: 'fresh-access',
    refreshToken: 'fresh-refresh',
    expiresAt: new Date(Date.now() + 60 * 60 * 1000),
};

function makeService(configOverrides: Record<string, unknown> = {}) {
    const config = {
        _id: new Types.ObjectId(),
        accessToken: 'enc-access',
        refreshToken: 'enc-refresh',
        tokenExpiresAt: new Date(Date.now() + 60 * 60 * 1000), // 1 hour from now
        ...configOverrides,
    };

    const mockConnector = { refreshToken: vi.fn().mockResolvedValue(freshTokens) };
    const mockModel = {
        findOne: vi.fn().mockResolvedValue(config),
        findOneAndUpdate: vi.fn().mockResolvedValue(null),
        findByIdAndUpdate: vi.fn().mockResolvedValue(null),
    };
    const mockEncryption = {
        decrypt: vi.fn((v: string) => `decrypted-${v}`),
        encrypt: vi.fn((v: string) => `encrypted-${v}`),
    };
    const mockRegistry = { get: vi.fn().mockReturnValue(mockConnector) };
    const mockJwt = { sign: vi.fn(), verify: vi.fn() };

    const service = new ConnectorsService(
        mockModel as any,
        mockRegistry as any,
        mockEncryption as any,
        mockJwt as any,
        { forgetAccount: vi.fn() } as any,
    );

    return { service, mockModel, mockConnector, mockEncryption };
}

describe('ConnectorsService.ensureFreshTokens', () => {
    it('returns decrypted tokens without refresh when expiry is > 5 minutes away', async () => {
        const { service, mockConnector } = makeService({
            tokenExpiresAt: new Date(Date.now() + 10 * 60 * 1000), // 10 min from now
        });

        const result = await service.ensureFreshTokens({
            userId: new Types.ObjectId().toString(),
            connectionId: new Types.ObjectId().toString(),
        });

        expect(mockConnector.refreshToken).not.toHaveBeenCalled();
        expect(result.accessToken).toBe('decrypted-enc-access');
        expect(result.refreshToken).toBe('decrypted-enc-refresh');
    });

    it('calls refreshToken and persists when expiry is within 5 minutes', async () => {
        const { service, mockConnector, mockModel, mockEncryption } = makeService({
            tokenExpiresAt: new Date(Date.now() + 3 * 60 * 1000), // 3 min from now
        });

        const result = await service.ensureFreshTokens({
            userId: new Types.ObjectId().toString(),
            connectionId: new Types.ObjectId().toString(),
        });

        expect(mockConnector.refreshToken).toHaveBeenCalled();
        expect(mockModel.findByIdAndUpdate).toHaveBeenCalledWith(
            expect.anything(),
            expect.objectContaining({
                accessToken: `encrypted-${freshTokens.accessToken}`,
                refreshToken: `encrypted-${freshTokens.refreshToken}`,
                tokenExpiresAt: freshTokens.expiresAt,
            }),
        );
        expect(result.accessToken).toBe(freshTokens.accessToken);
    });

    it('shares one refresh between concurrent callers', async () => {
        const { service, mockConnector } = makeService({ tokenExpiresAt: new Date() });
        const ids = { userId: new Types.ObjectId().toString(), connectionId: new Types.ObjectId().toString() };

        await Promise.all([service.ensureFreshTokens(ids), service.ensureFreshTokens(ids)]);

        expect(mockConnector.refreshToken).toHaveBeenCalledTimes(1);
    });

    it('throws NotFoundException when no config found', async () => {
        const { service, mockModel } = makeService();
        mockModel.findOne.mockResolvedValue(null);

        await expect(
            service.ensureFreshTokens({
                userId: new Types.ObjectId().toString(),
                connectionId: new Types.ObjectId().toString(),
            }),
        ).rejects.toThrow(NotFoundException);
    });
});

describe('ConnectorsService connections (real DB)', () => {
    const forgetAccount = vi.fn();
    let service: ConnectorsService;
    let model: Model<ConnectorConfigDocument>;
    let externalAccountId = 'ext-1';

    const mockConnector = {
        exchangeCode: vi.fn(async () => ({
            accessToken: 'a',
            refreshToken: 'r',
            expiresAt: new Date(Date.now() + 3_600_000),
        })),
        resolveAccountIdentity: vi.fn(async () => ({ externalAccountId, email: 'e@x.com' })),
    };

    const getConnector = (source: ConnectorName): object => ({
        ...mockConnector,
        connectionDetailsSchema:
            source === ConnectorName.Notion ? { databaseId: { inputDefinition: { required: true } } } : {},
    });

    beforeAll(async () => {
        const moduleRef = await Test.createTestingModule({
            imports: [
                ConfigModule.forRoot({ isGlobal: true }),
                MongooseModule.forRoot(process.env['MONGODB_URI']!),
                MongooseModule.forFeature([{ name: ConnectorConfig.name, schema: ConnectorConfigSchema }]),
            ],
            providers: [
                ConnectorsService,
                { provide: TaskSyncService, useValue: { forgetAccount } },
                { provide: OAuthConnectorRegistry, useValue: { get: getConnector } },
                { provide: EncryptionService, useValue: { encrypt: (v: string) => v, decrypt: (v: string) => v } },
                { provide: JwtService, useValue: {} },
            ],
        }).compile();

        service = moduleRef.get(ConnectorsService);
        model = moduleRef.get<Model<ConnectorConfigDocument>>(getModelToken(ConnectorConfig.name));
    });

    it('handleCallback dedups by externalAccountId (re-auth updates in place)', async () => {
        const userId = new Types.ObjectId().toString();
        const source = ConnectorName.GoogleTasks;
        externalAccountId = 'ext-1-' + Date.now();

        await service.handleCallback({ source, code: 'c1', userId });
        await service.handleCallback({ source, code: 'c2', userId });

        const rows = await service.listConnectionsForSource({ userId, source });
        expect(rows).toHaveLength(1);
        expect(rows[0]!.externalAccountId).toBe(externalAccountId);
    });

    it('listConnectionsForSource returns all accounts of a source', async () => {
        const userId = new Types.ObjectId().toString();
        const source = ConnectorName.GoogleTasks;
        const extA = 'ext-A-' + Date.now();
        const extB = 'ext-B-' + Date.now();

        externalAccountId = extA;
        await service.handleCallback({ source, code: 'c1', userId });
        externalAccountId = extB;
        await service.handleCallback({ source, code: 'c2', userId });

        const rows = await service.listConnectionsForSource({ userId, source });
        expect(rows.map((r) => r.externalAccountId).sort()).toEqual([extA, extB].sort());
    });

    it('caps the number of accounts per connector but still allows re-auth', async () => {
        const userId = new Types.ObjectId().toString();
        const source = ConnectorName.GoogleTasks;
        const max = MAX_CONNECTIONS_PER_CONNECTOR;
        const stamp = Date.now();

        for (let i = 0; i < max; i++) {
            externalAccountId = `ext-cap-${stamp}-${i}`;
            await service.handleCallback({ source, code: `c${i}`, userId });
        }

        externalAccountId = `ext-cap-${stamp}-overflow`;
        await expect(service.handleCallback({ source, code: 'overflow', userId })).rejects.toBeInstanceOf(
            QuotaExceededError,
        );

        externalAccountId = `ext-cap-${stamp}-0`;
        await expect(service.handleCallback({ source, code: 'reauth', userId })).resolves.toBeDefined();

        // The cap is per connector type, so a different source is unaffected.
        externalAccountId = `ext-cap-${stamp}-other`;
        await expect(
            service.handleCallback({ source: ConnectorName.Todoist, code: 'other', userId }),
        ).resolves.toBeDefined();
    });

    describe('claiming a sync', () => {
        const HOUR = 60 * 60 * 1000;

        async function seedConnection(overrides: Record<string, unknown> = {}): Promise<ConnectorConfigDocument> {
            return model.create({
                userId: new Types.ObjectId(),
                source: ConnectorName.Todoist,
                externalAccountId: `claim-${new Types.ObjectId().toString()}`,
                accessToken: 'a',
                refreshToken: 'r',
                tokenExpiresAt: new Date(Date.now() + HOUR),
                ...overrides,
            });
        }

        async function claimOwn(doc: ConnectorConfigDocument): Promise<ClaimedConnection | null> {
            return service.claimConnection({ userId: String(doc.userId), connectionId: String(doc._id) });
        }

        async function claimAllDue(): Promise<string[]> {
            const ids: string[] = [];

            for (;;) {
                const claim = await service.claimDueConnection({
                    sources: [ConnectorName.Todoist, ConnectorName.Notion],
                });

                if (!claim) break;

                ids.push(String(claim.connection._id));
            }

            // Tests leave their rows behind, and these would be due again on every later run.
            await model.updateMany({ _id: { $in: ids } }, { enabled: false });

            return ids;
        }

        it('claims due and never-scheduled connections, and nothing else', async () => {
            const neverScheduled = await seedConnection();
            const overdue = await seedConnection({ nextSyncAt: new Date(Date.now() - 1000) });
            const later = await seedConnection({ nextSyncAt: new Date(Date.now() + HOUR) });
            const disabled = await seedConnection({ enabled: false });
            const unfinished = await seedConnection({ source: ConnectorName.Notion });
            const ready = await seedConnection({ source: ConnectorName.Notion, settings: { databaseId: 'db' } });

            const claimed = await claimAllDue();

            expect(claimed).toEqual(expect.arrayContaining([neverScheduled.id, overdue.id, ready.id]));

            for (const doc of [later, disabled, unfinished]) expect(claimed).not.toContain(doc.id);
        });

        it('gives a connection to one caller at a time', async () => {
            const doc = await seedConnection();

            const claims = await Promise.all([claimOwn(doc), claimOwn(doc), claimOwn(doc)]);

            expect(claims.filter(Boolean)).toHaveLength(1);
        });

        it('completeSync saves the cursor, clears errors and schedules the next hour', async () => {
            const doc = await seedConnection({ syncFailures: 4, lastError: 'old' });
            const claim = (await claimOwn(doc))!;

            await service.completeSync({ claim, cursor: 'c2' });

            const saved = (await model.findById(doc._id))!;
            expect(saved).toMatchObject({ syncCursor: 'c2', lastError: null, syncFailures: 0, syncLockedUntil: null });
            expect(saved.nextSyncAt!.getTime()).toBeGreaterThan(Date.now() + HOUR - 60_000);
        });

        it('failSync backs off, and reports an error and starts over only once failures persist', async () => {
            const doc = await seedConnection({ syncCursor: 'c1' });

            await service.failSync({ claim: (await claimOwn(doc))!, error: 'down' });
            expect(await model.findById(doc._id)).toMatchObject({ lastError: null, syncCursor: 'c1' });

            await service.failSync({ claim: (await claimOwn(doc))!, error: 'down' });
            await service.failSync({ claim: (await claimOwn(doc))!, error: 'down' });

            const saved = (await model.findById(doc._id))!;
            expect(saved).toMatchObject({ lastError: 'down', syncFailures: 3, syncCursor: null });
            expect(saved.nextSyncAt!.getTime()).toBeGreaterThan(Date.now() + 4 * HOUR - 60_000);
        });

        it('claims early when a change is waiting, unless the connection is failing', async () => {
            const nextSyncAt = new Date(Date.now() + HOUR);
            const waiting = await seedConnection({ nextSyncAt, syncRequestedAt: new Date() });
            const failing = await seedConnection({ nextSyncAt, syncRequestedAt: new Date(), syncFailures: 1 });

            const claimed = await claimAllDue();

            expect(claimed).toContain(waiting.id);
            expect(claimed).not.toContain(failing.id);
            expect((await model.findById(waiting._id))!.syncRequestedAt).toBeNull();
        });

        it('starts over when settings change, even under a running sync', async () => {
            const doc = await seedConnection({ syncCursor: 'old-database' });
            const claim = (await claimOwn(doc))!;

            await service.update({ configId: doc.id, userId: String(doc.userId), patch: { settings: { a: 1 } } });
            await service.completeSync({ claim, cursor: 'also-old-database' });

            expect(await model.findById(doc._id)).toMatchObject({ syncCursor: null, nextSyncAt: null });
        });
    });

    describe('sync settings', () => {
        const settings = { mode: SyncMode.TwoWay, conflictWinner: ConflictWinner.Central };

        it('starts a new account on tick off and keeps the choice when it reconnects', async () => {
            const params = { userId: new Types.ObjectId().toString(), source: ConnectorName.GoogleTasks, code: 'x' };
            const created = await service.handleCallback(params);

            expect(created).toMatchObject({ syncMode: SyncMode.TickOff, writeAccess: true });

            await service.updateSyncSettings({ ...settings, userId: params.userId, connectionId: created.id });

            expect((await service.handleCallback(params)).syncMode).toBe(SyncMode.TwoWay);
        });

        it('refuses to write to a Todoist account connected for reading, until it reconnects', async () => {
            const userId = new Types.ObjectId();
            const doc = await model.create({
                userId,
                source: ConnectorName.Todoist,
                externalAccountId: `acct-${Date.now()}`,
                accessToken: 'a',
                refreshToken: 'r',
                tokenExpiresAt: new Date(),
                enabled: false,
            });
            const update = { ...settings, userId: userId.toString(), connectionId: doc.id };

            expect(doc.syncMode).toBe(SyncMode.ReadOnly);
            await expect(service.updateSyncSettings(update)).rejects.toThrow('Reconnect');

            await model.updateOne({ _id: doc._id }, { writeAccess: true });

            expect(await service.updateSyncSettings(update)).toMatchObject({
                syncMode: SyncMode.TwoWay,
                conflictWinner: ConflictWinner.Central,
            });
        });

        it('drops the sync history with the connection', async () => {
            const userId = new Types.ObjectId().toString();
            const doc = await service.handleCallback({ userId, source: ConnectorName.GoogleTasks, code: 'x' });

            await service.removeConnection({ userId, connectionId: doc.id });

            expect(forgetAccount).toHaveBeenCalledWith({ connectionId: doc.id });
        });
    });
});
