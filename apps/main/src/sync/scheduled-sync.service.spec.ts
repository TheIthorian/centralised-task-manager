import { describe, it, expect, beforeEach, vi } from 'vitest';
import { ConnectorName, ExternalTaskSourceRegistry, TaskConnectorName } from '@ctm/connectors';
import { ExternalServiceError } from '@ctm/errors';
import { ConnectorsService, type ClaimedConnection } from '../connectors/connectors.service.js';
import { SyncService } from './sync.service.js';
import { ScheduledSyncService } from './scheduled-sync.service.js';

describe('ScheduledSyncService', () => {
    const connectors = Object.create(ConnectorsService.prototype) as ConnectorsService;
    const registry = new ExternalTaskSourceRegistry();
    const sync = Object.create(SyncService.prototype) as SyncService;

    let due: ClaimedConnection[];
    let service: ScheduledSyncService;

    beforeEach(() => {
        vi.restoreAllMocks();

        due = Array.from({ length: 12 }, () => ({ lockedUntil: new Date() }) as ClaimedConnection);

        vi.spyOn(registry, 'list').mockReturnValue([TaskConnectorName.GoogleTasks, TaskConnectorName.Todoist]);
        vi.spyOn(connectors, 'claimDueConnection').mockImplementation(async () => due.shift() ?? null);
        vi.spyOn(sync, 'runScheduled').mockResolvedValue(undefined);

        service = new ScheduledSyncService(connectors, registry, sync);
    });

    it('syncs every due connection once', async () => {
        const expected = [...due];

        await service.syncDueConnections();

        expect(connectors.claimDueConnection).toHaveBeenCalledWith({
            sources: [ConnectorName.GoogleTasks, ConnectorName.Todoist],
        });
        expect(vi.mocked(sync.runScheduled).mock.calls.map(([claim]) => claim)).toEqual(expected);
    });

    it('runs at most five syncs at once', async () => {
        let inFlight = 0;
        let peak = 0;

        vi.mocked(sync.runScheduled).mockImplementation(async () => {
            peak = Math.max(peak, ++inFlight);
            await new Promise((resolve) => setTimeout(resolve, 5));
            inFlight--;
        });

        await service.syncDueConnections();

        expect(peak).toBe(5);
    });

    it('does not start while the previous run is still going', async () => {
        const first = service.syncDueConnections();

        await service.syncDueConnections();
        await first;

        expect(sync.runScheduled).toHaveBeenCalledTimes(12);
        expect(connectors.claimDueConnection).toHaveBeenCalledTimes(12 + 5);
    });

    it('keeps syncing other connections when one throws', async () => {
        vi.mocked(sync.runScheduled).mockRejectedValueOnce(new ExternalServiceError('db', 'boom'));

        await expect(service.syncDueConnections()).resolves.toBeUndefined();

        expect(sync.runScheduled).toHaveBeenCalledTimes(12);
    });
});
