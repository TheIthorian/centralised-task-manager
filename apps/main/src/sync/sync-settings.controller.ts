import { Controller, Get, HttpCode, Patch, Post, Request, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { SyncMode } from '@ctm/api-client';
import { ExternalTaskSourceRegistry, type TaskConnectorName } from '@ctm/connectors';
import { TaskSyncService } from '@ctm/domain';
import { objectIdSchema, ValidatedBody, ValidatedParam, ValidatedQueryValue } from '@ctm/nest-common';
import { z } from 'zod';
import { ConnectorsService } from '../connectors/connectors.service.js';
import { JwtAuthGuard } from '../tokens/jwt-auth.guard.js';
import type { JwtPayload } from '../tokens/token-claims.js';
import { SyncSettingsDto, UpdateSyncSettingsDto } from './dto/sync-settings.dto.js';
import { SyncPreviewDto, SyncWriteDto } from './dto/sync-write.dto.js';
import { toSyncPreviewDto, toSyncWriteDto } from './sync-write.mapper.js';

const MAX_LISTED_WRITES = 50;

type AuthRequest = {
    user: JwtPayload;
};

@ApiTags('Sync')
@Controller('connectors/connections/:connectionId')
@ApiBearerAuth('jwt')
@UseGuards(JwtAuthGuard)
export class SyncSettingsController {
    constructor(
        private readonly connectors: ConnectorsService,
        private readonly registry: ExternalTaskSourceRegistry,
        private readonly taskSync: TaskSyncService,
    ) {}

    /** Choose which changes a connection sends and how its conflicts settle. */
    @ApiOperation({ summary: "Change a connection's sync settings" })
    @Patch('sync-settings')
    async updateSettings(
        @Request() req: AuthRequest,
        @ValidatedParam({ name: 'connectionId', schema: objectIdSchema }) connectionId: string,
        @ValidatedBody(UpdateSyncSettingsDto) dto: UpdateSyncSettingsDto,
    ): Promise<SyncSettingsDto> {
        const { syncMode, conflictWinner } = await this.connectors.updateSyncSettings({
            userId: req.user.sub,
            connectionId,
            ...dto,
        });

        return { mode: syncMode, conflictWinner };
    }

    /** List what switching to a mode would send, without sending it. */
    @ApiOperation({ summary: 'Preview the changes a sync mode would send' })
    @Get('sync-preview')
    async preview(
        @Request() req: AuthRequest,
        @ValidatedParam({ name: 'connectionId', schema: objectIdSchema }) connectionId: string,
        @ValidatedQueryValue({ name: 'mode', schema: z.enum(SyncMode) }) mode: SyncMode,
    ): Promise<SyncPreviewDto> {
        const connection = await this.connectors.getConnectionForSync({ userId: req.user.sub, connectionId });
        const source = this.registry.get(connection.source as unknown as TaskConnectorName);
        const preview = await this.taskSync.preview({ connection, source, mode });

        return toSyncPreviewDto({ preview, ready: connection.syncBaseReady });
    }

    /** List a connection's most recent changes, newest first. */
    @ApiOperation({ summary: "List a connection's sync history" })
    @Get('sync-writes')
    async listWrites(
        @Request() req: AuthRequest,
        @ValidatedParam({ name: 'connectionId', schema: objectIdSchema }) connectionId: string,
    ): Promise<SyncWriteDto[]> {
        const connection = await this.connectors.getConnectionForSync({ userId: req.user.sub, connectionId });
        const writes = await this.taskSync.listWrites({ connectionId: connection._id, limit: MAX_LISTED_WRITES });

        return writes.map(toSyncWriteDto);
    }

    /** Reverse one change. */
    @ApiOperation({ summary: 'Undo a synced change' })
    @Post('sync-writes/:writeId/undo')
    @HttpCode(200)
    async undo(
        @Request() req: AuthRequest,
        @ValidatedParam({ name: 'connectionId', schema: objectIdSchema }) connectionId: string,
        @ValidatedParam({ name: 'writeId', schema: objectIdSchema }) writeId: string,
    ): Promise<SyncWriteDto> {
        return toSyncWriteDto(await this.taskSync.undo({ userId: req.user.sub, connectionId, writeId }));
    }
}
