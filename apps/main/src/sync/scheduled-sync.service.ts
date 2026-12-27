import { Injectable } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { ExternalTaskSourceRegistry, toConnectorName, type ConnectorName } from '@ctm/connectors';
import { appLogger } from '../logging/app-logger.js';
import { ConnectorsService } from '../connectors/connectors.service.js';
import { SyncService } from './sync.service.js';

const MAX_CONCURRENT_SYNCS = 5;

@Injectable()
export class ScheduledSyncService {
    private readonly logger = appLogger(ScheduledSyncService.name);
    private running = false;

    constructor(
        private readonly connectors: ConnectorsService,
        private readonly registry: ExternalTaskSourceRegistry,
        private readonly sync: SyncService,
    ) {}

    /**
     * Sync every connection that is due. Each is due an hour after its last sync, so checking often
     * spreads the work across the hour. Syncing also renews the connection's access token.
     */
    @Cron('*/5 * * * *')
    async syncDueConnections(): Promise<void> {
        // A run longer than the interval would otherwise stack its workers on top of the next one's.
        if (this.running) return;

        this.running = true;

        try {
            const sources = this.registry.list().map(toConnectorName);
            const counts = await Promise.all(
                Array.from({ length: MAX_CONCURRENT_SYNCS }, () => this.drainDueConnections(sources)),
            );
            const attempted = counts.reduce((total, count) => total + count, 0);

            if (attempted > 0) {
                this.logger.info({ attempted }, 'Finished scheduled sync');
            }
        } finally {
            this.running = false;
        }
    }

    /** Sync due connections one after another until none is left. Returns how many were attempted. */
    private async drainDueConnections(sources: ConnectorName[]): Promise<number> {
        let attempted = 0;

        try {
            for (;;) {
                const claim = await this.connectors.claimDueConnection({ sources });

                if (!claim) break;

                attempted++;

                await this.sync.runScheduled(claim);
            }
        } catch (err) {
            this.logger.error({ err }, 'Scheduled sync worker stopped early');
        }

        return attempted;
    }
}
