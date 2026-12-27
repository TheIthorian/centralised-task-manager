import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { TaskField } from '@ctm/connectors';

/** What a ledger entry records. */
export enum SyncWriteKind {
    /** Fields sent to the source. */
    Update = 'update',
    /** A task deleted at the source because it was deleted in Central. */
    Delete = 'delete',
    /** Both sides changed a field. `before` holds the value that lost, `after` the one kept. */
    Conflict = 'conflict',
}

/** Where a ledger entry has got to. */
export enum SyncWriteStatus {
    Pending = 'pending',
    Applied = 'applied',
    Failed = 'failed',
    Undone = 'undone',
}

/** One field's change. Values are stored as the task holds them. */
export type SyncWriteChange = {
    field: TaskField;
    before: unknown;
    after: unknown;
};

export type SyncWriteDocument = HydratedDocument<SyncWrite>;

@Schema({ timestamps: true })
export class SyncWrite {
    @Prop({ type: Types.ObjectId, ref: 'User', required: true })
    userId!: Types.ObjectId;

    @Prop({ type: Types.ObjectId, ref: 'ConnectorConfig', required: true })
    connectionId!: Types.ObjectId;

    @Prop({ type: Types.ObjectId, ref: 'Task', required: true })
    taskId!: Types.ObjectId;

    @Prop({ type: String, required: true, maxlength: 255 })
    sourceId!: string;

    @Prop({ type: String, required: true })
    title!: string;

    @Prop({ type: String, required: true, enum: SyncWriteKind })
    kind!: SyncWriteKind;

    @Prop({ type: String, required: true, enum: SyncWriteStatus })
    status!: SyncWriteStatus;

    @Prop({ type: [Object], default: [] })
    changes!: SyncWriteChange[];

    /** The deleted task as it was stored, so that a delete can be undone. */
    @Prop({ type: Object, default: null })
    deletedTask!: Record<string, unknown> | null;

    @Prop({ type: String, default: null, maxlength: 2000 })
    error!: string | null;

    /** When MongoDB may delete this entry. */
    @Prop({ type: Date, required: true })
    expiresAt!: Date;

    createdAt?: Date;
    updatedAt?: Date;
}

export const SyncWriteSchema = SchemaFactory.createForClass(SyncWrite);
SyncWriteSchema.index({ connectionId: 1, createdAt: -1 });
SyncWriteSchema.index({ connectionId: 1, kind: 1, status: 1 });
SyncWriteSchema.index({ taskId: 1, status: 1 });
SyncWriteSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
