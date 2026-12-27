import {
    SyncMode,
    SyncWriteKind,
    SyncWriteStatus,
    TaskField,
    type SyncFieldChangeDto as ISyncFieldChangeDto,
    type SyncFieldValue,
    type SyncPreviewDto as ISyncPreviewDto,
    type SyncPreviewItemDto as ISyncPreviewItemDto,
    type SyncWriteDto as ISyncWriteDto,
} from '@ctm/api-client';
import { ApiProperty } from '@nestjs/swagger';

const FIELD_VALUE = {
    nullable: true,
    oneOf: [{ type: 'string' }, { type: 'number' }, { type: 'array', items: { type: 'string' } }],
};

/** One field's change. Dates are ISO strings and durations are minutes. */
export class SyncFieldChangeDto implements ISyncFieldChangeDto {
    @ApiProperty({ enum: TaskField, enumName: 'TaskField' })
    field!: TaskField;

    @ApiProperty(FIELD_VALUE)
    before!: SyncFieldValue;

    @ApiProperty(FIELD_VALUE)
    after!: SyncFieldValue;
}

/** What one task would send to its source. */
export class SyncPreviewItemDto implements ISyncPreviewItemDto {
    taskId!: string;
    title!: string;
    changes!: SyncFieldChangeDto[];

    /** Changed fields that would stay in Central. */
    @ApiProperty({ enum: TaskField, enumName: 'TaskField', isArray: true })
    heldBack!: TaskField[];
}

/** What switching a connection to a mode would send straight away. */
export class SyncPreviewDto implements ISyncPreviewDto {
    @ApiProperty({ enum: SyncMode, enumName: 'SyncMode' })
    mode!: SyncMode;

    /** False until a full sync has recorded what the source holds. */
    ready!: boolean;
    total!: number;
    items!: SyncPreviewItemDto[];
}

/** One entry in a connection's sync history. */
export class SyncWriteDto implements ISyncWriteDto {
    id!: string;
    taskId!: string;
    title!: string;

    @ApiProperty({ enum: SyncWriteKind, enumName: 'SyncWriteKind' })
    kind!: SyncWriteKind;

    @ApiProperty({ enum: SyncWriteStatus, enumName: 'SyncWriteStatus' })
    status!: SyncWriteStatus;

    changes!: SyncFieldChangeDto[];
    error!: string | null;
    createdAt!: string;
}
