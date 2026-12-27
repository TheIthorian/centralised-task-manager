import type { ApiHttpClient } from '../../http/api-http-client.js';
import type { DomainClientOptions } from '../../http/http.types.js';
import type {
    CancelSyncJobParams,
    GetSyncJobParams,
    ListSyncWritesParams,
    PreviewSyncParams,
    SyncConnectorParams,
    SyncPreviewDto,
    SyncSettingsDto,
    SyncWriteDto,
    TaskSyncJobDto,
    UndoSyncWriteParams,
    UpdateSyncSettingsParams,
} from './sync.types.js';

/** Sync jobs, settings and history for a connection. */
export class SyncClient {
    private readonly http: ApiHttpClient;

    constructor({ http }: DomainClientOptions) {
        this.http = http;
    }

    /** Start a sync job for a connection. */
    async syncConnector({ connectionId }: SyncConnectorParams): Promise<TaskSyncJobDto> {
        return this.http.request<TaskSyncJobDto>({
            method: 'POST',
            path: `/connectors/connections/${connectionId}/sync`,
        });
    }

    /** Get the status of a sync job. */
    async getSyncJob({ connectionId, jobId }: GetSyncJobParams): Promise<TaskSyncJobDto> {
        return this.http.request<TaskSyncJobDto>({
            method: 'GET',
            path: `/connectors/connections/${connectionId}/sync/${jobId}`,
        });
    }

    /** Cancel a sync job. */
    async cancelSyncJob({ connectionId, jobId }: CancelSyncJobParams): Promise<void> {
        await this.http.request<void>({
            method: 'DELETE',
            path: `/connectors/connections/${connectionId}/sync/${jobId}`,
        });
    }

    /** Choose which changes a connection sends and how its conflicts settle. */
    async updateSyncSettings({ connectionId, settings }: UpdateSyncSettingsParams): Promise<SyncSettingsDto> {
        return this.http.request<SyncSettingsDto>({
            method: 'PATCH',
            path: `/connectors/connections/${connectionId}/sync-settings`,
            body: settings,
        });
    }

    /** List what switching to a mode would send, without sending it. */
    async previewSync({ connectionId, mode }: PreviewSyncParams): Promise<SyncPreviewDto> {
        return this.http.request<SyncPreviewDto>({
            method: 'GET',
            path: `/connectors/connections/${connectionId}/sync-preview?mode=${mode}`,
        });
    }

    /** List a connection's most recent changes, newest first. */
    async listSyncWrites({ connectionId }: ListSyncWritesParams): Promise<SyncWriteDto[]> {
        return this.http.request<SyncWriteDto[]>({
            method: 'GET',
            path: `/connectors/connections/${connectionId}/sync-writes`,
        });
    }

    /** Reverse one change. */
    async undoSyncWrite({ connectionId, writeId }: UndoSyncWriteParams): Promise<SyncWriteDto> {
        return this.http.request<SyncWriteDto>({
            method: 'POST',
            path: `/connectors/connections/${connectionId}/sync-writes/${writeId}/undo`,
        });
    }
}
