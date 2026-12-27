import { ConflictWinner, SyncMode, type SyncSettingsDto as ISyncSettingsDto } from '@ctm/api-client';
import { createZodDto, requestObject } from '@ctm/nest-common';
import { ApiProperty } from '@nestjs/swagger';
import { z } from 'zod';

export const updateSyncSettingsSchema = requestObject({
    mode: z.enum(SyncMode),
    conflictWinner: z.enum(ConflictWinner),
});

export class UpdateSyncSettingsDto extends createZodDto<ISyncSettingsDto>({
    schema: updateSyncSettingsSchema,
    name: 'UpdateSyncSettingsDto',
}) {}

/** How a connection syncs. */
export class SyncSettingsDto implements ISyncSettingsDto {
    @ApiProperty({ enum: SyncMode, enumName: 'SyncMode' })
    mode!: SyncMode;

    @ApiProperty({ enum: ConflictWinner, enumName: 'ConflictWinner' })
    conflictWinner!: ConflictWinner;
}
