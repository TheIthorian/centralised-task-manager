import {
    Body,
    Controller,
    Get,
    Post,
    Patch,
    Delete,
    Request,
    Res,
    UseGuards,
    HttpCode,
    BadRequestException,
} from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiResponse } from '@nestjs/swagger';
import { ConfigService } from '@nestjs/config';
import { ConnectorName, TaskConnectorName, OAuthConnectorRegistry, ExternalTaskSourceRegistry } from '@ctm/connectors';
import { appLogger } from '../logging/app-logger.js';
import type { NotionTaskSource } from '@ctm/connectors';
import {
    ConnectorAuthUrlDto,
    ConnectorHealthDto,
    ConnectorStatusDto,
    NotionDatabaseDto,
    UpdateConnectorResponseDto,
} from './dto/connector-response.dto.js';
import { OkDto } from '../common/dto/ok.dto.js';
import { JwtAuthGuard } from '../tokens/jwt-auth.guard.js';
import { ConnectorsService, hasWriteAccess } from './connectors.service.js';
import { ConnectionDetailsValidator } from './connection-details-validator.service.js';
import { UpdateConnectorDto } from './dto/update-connector.dto.js';
import type { JwtPayload } from '../tokens/token-claims.js';
import { objectIdSchema, UnvalidatedInput, ValidatedBody, ValidatedParam, ValidatedQueryValue } from '@ctm/nest-common';
import { z } from 'zod';

interface AuthRequest {
    user: JwtPayload;
}

@ApiTags('Connectors')
@Controller('connectors')
export class ConnectorsController {
    private readonly logger = appLogger(ConnectorsController.name);

    constructor(
        private readonly connectors: ConnectorsService,
        private readonly oAuthConnectorRegistry: OAuthConnectorRegistry,
        private readonly externalTaskSourceRegistry: ExternalTaskSourceRegistry,
        private readonly config: ConfigService,
        private readonly connectionDetailsValidator: ConnectionDetailsValidator,
    ) {}

    /** List connectors with connection state for the current user. */
    @ApiBearerAuth('jwt')
    @ApiOperation({ summary: 'List connectors for the current user' })
    @Get()
    @UseGuards(JwtAuthGuard)
    async listConnectors(@Request() req: AuthRequest): Promise<ConnectorStatusDto[]> {
        const available = this.connectors.listAvailable();
        const configs = await this.connectors.listConfigs(req.user.sub);

        const bySource = new Map<string, typeof configs>();

        for (const config of configs) {
            const list = bySource.get(config.source) ?? [];

            list.push(config);
            bySource.set(config.source, list);
        }

        return available.map((connectorName) => {
            const connector = this.oAuthConnectorRegistry.get(connectorName);
            const requiredKeys = Object.entries(connector.connectionDetailsSchema)
                .filter(([, v]) => v.inputDefinition.required)
                .map(([k]) => k);

            const accounts = (bySource.get(connectorName) ?? [])
                .filter((c) => c.enabled)
                .map((c) => ({
                    connectionId: String(c._id),
                    externalAccountId: c.externalAccountId ?? '',
                    email: c.email,
                    label: c.label,
                    lastSynced: c.lastSyncedAt?.toISOString(),
                    lastError: c.lastError ?? null,
                    syncMode: c.syncMode,
                    conflictWinner: c.conflictWinner,
                    writeAccess: hasWriteAccess(c),
                    setupRequired: requiredKeys.some((k) => !(c.settings as Record<string, unknown>)[k]),
                }));

            return {
                source: connectorName,
                connectorType: connector.connectorType,
                connectionSchema: connector.connectionDetailsSchema,
                accounts,
            };
        });
    }

    /** Health-check all connected task-sync connectors for the current user. */
    @ApiBearerAuth('jwt')
    @ApiOperation({ summary: 'Health-check connected task-sync connectors' })
    @Get('health')
    @UseGuards(JwtAuthGuard)
    async checkHealth(@Request() req: AuthRequest): Promise<ConnectorHealthDto[]> {
        const configs = await this.connectors.listConfigs(req.user.sub);
        const enabled = configs.filter((c) => c.enabled);

        const results = await Promise.allSettled(
            enabled.map(async (config) => {
                const connector = this.oAuthConnectorRegistry.get(config.source);
                const tokens = await this.connectors.ensureFreshTokens({
                    userId: req.user.sub,
                    connectionId: String(config._id),
                });
                const health = await connector.healthCheck(tokens);

                return { ...health, connectionId: String(config._id) };
            }),
        );

        return results.map((result, i) => {
            if (result.status === 'fulfilled') return result.value;
            const message = result.reason instanceof Error ? result.reason.message : 'Unknown error';
            return {
                source: enabled[i]!.source,
                connectionId: String(enabled[i]!._id),
                healthy: false,
                error: message,
            };
        });
    }

    /** List Notion databases available to the authenticated user's integration. */
    @ApiBearerAuth('jwt')
    @ApiOperation({ summary: 'List Notion databases for the connected integration' })
    @Get('connections/:connectionId/notion/databases')
    @UseGuards(JwtAuthGuard)
    async listNotionDatabases(
        @Request() req: AuthRequest,
        @ValidatedParam({ name: 'connectionId', schema: objectIdSchema }) connectionId: string,
    ): Promise<NotionDatabaseDto[]> {
        const source = await this.connectors.getConnectionSource({ userId: req.user.sub, connectionId });

        if (source !== ConnectorName.Notion) {
            throw new BadRequestException('Connection is not a Notion connection');
        }

        const tokens = await this.connectors.ensureFreshTokens({ userId: req.user.sub, connectionId });
        const connector = this.externalTaskSourceRegistry.get(TaskConnectorName.Notion) as NotionTaskSource;
        return connector.listDatabases(tokens);
    }

    /** Validate required fields against the connector's schema, then store in ConnectorConfig.settings. */
    @ApiBearerAuth('jwt')
    @ApiOperation({ summary: 'Save connection details for a connector' })
    @Post('connections/:connectionId/connection-details')
    @UseGuards(JwtAuthGuard)
    @HttpCode(200)
    @UnvalidatedInput('the connector supplies its own JSON Schema, checked by ConnectionDetailsValidator')
    async setConnectionDetails(
        @Request() req: AuthRequest,
        @ValidatedParam({ name: 'connectionId', schema: objectIdSchema }) connectionId: string,
        @Body() body: Record<string, unknown>,
    ): Promise<OkDto> {
        const source = await this.connectors.getConnectionSource({ userId: req.user.sub, connectionId });

        this.connectionDetailsValidator.validate({ connectorName: source as ConnectorName, details: body });

        await this.connectors.update({
            configId: connectionId,
            userId: req.user.sub,
            patch: { settings: body },
        });

        return { ok: true };
    }

    /** Get the OAuth URL for a connector. */
    @ApiBearerAuth('jwt')
    @ApiOperation({ summary: 'Get OAuth URL for a connector' })
    @Get(':connectorName/auth')
    @UseGuards(JwtAuthGuard)
    async getOAuthUrl(
        @Request() req: AuthRequest,
        @ValidatedParam({ name: 'connectorName', schema: z.enum(ConnectorName) }) connectorName: ConnectorName,
    ): Promise<ConnectorAuthUrlDto> {
        const url = await this.connectors.getOAuthUrl({ userId: req.user.sub, source: connectorName });
        return { url };
    }

    /** Disconnect a single connection. */
    @ApiBearerAuth('jwt')
    @ApiOperation({ summary: 'Disconnect a connection' })
    @ApiResponse({ status: 204 })
    @Delete('connections/:connectionId')
    @UseGuards(JwtAuthGuard)
    @HttpCode(204)
    async removeConnection(
        @Request() req: AuthRequest,
        @ValidatedParam({ name: 'connectionId', schema: objectIdSchema }) connectionId: string,
    ): Promise<void> {
        await this.connectors.removeConnection({ userId: req.user.sub, connectionId });
    }

    /** OAuth callback — called by the provider after user grants access. */
    @ApiOperation({
        summary: 'OAuth callback (called by provider)',
        description: 'This endpoint is called by the external provider after the user grants access.',
    })
    @Get('oauth/callback/:connectorName')
    async oauthCallback(
        @ValidatedParam({ name: 'connectorName', schema: z.enum(ConnectorName) }) connectorName: ConnectorName,
        @ValidatedQueryValue({ name: 'code', schema: z.string().min(1).max(2048) }) code: string,
        @ValidatedQueryValue({ name: 'state', schema: z.string().min(1).max(512) }) state: string,
        @Res() res: FastifyReply,
    ): Promise<void> {
        // The state token is a bearer credential for the callback, so it is never logged.
        this.logger.debug({ connectorName, hasCode: !!code }, 'Connector OAuth callback received');

        const webUrl = this.config.get<string>('WEB_URL', 'http://localhost:5173');

        try {
            const { userId } = this.connectors.verifyState(state);

            await this.connectors.handleCallback({ source: connectorName, code, userId });

            this.logger.debug({ connectorName }, 'Connector OAuth callback handled');

            const connector = this.oAuthConnectorRegistry.get(connectorName);
            const needsSetup = Object.keys(connector.connectionDetailsSchema).length > 0;
            const redirectQuery = needsSetup
                ? `connected=${connectorName}&setup=required`
                : `connected=${connectorName}`;

            await res.status(302).header('Location', `${webUrl}/settings/connectors?${redirectQuery}`).send();
        } catch (err) {
            const message = err instanceof Error ? err.message : 'Unknown error';

            this.logger.error({ err, connectorName }, 'Connector OAuth callback failed');

            await res
                .status(302)
                .header('Location', `${webUrl}/settings/connectors?error=${encodeURIComponent(message)}`)
                .send();
        }
    }

    /** Update a connector config. */
    @ApiBearerAuth('jwt')
    @ApiOperation({ summary: 'Update a connector config' })
    @Patch('configs/:id')
    @UseGuards(JwtAuthGuard)
    async update(
        @Request() req: AuthRequest,
        @ValidatedParam({ name: 'id', schema: objectIdSchema }) id: string,
        @ValidatedBody(UpdateConnectorDto) dto: UpdateConnectorDto,
    ): Promise<UpdateConnectorResponseDto> {
        const doc = await this.connectors.update({ configId: id, userId: req.user.sub, patch: dto });
        return { id: String(doc._id), enabled: doc.enabled };
    }
}
