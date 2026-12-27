import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { ConnectorName } from '@ctm/connectors';
import { ConflictWinner, SyncMode } from '../sync-settings.js';
import { ConnectorSettings } from './types.js';

@Schema({ timestamps: true })
export class ConnectorConfig<TConfig extends ConnectorSettings = ConnectorSettings> {
    @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
    userId!: Types.ObjectId;

    @Prop({ type: String, required: true, maxlength: 50, enum: ConnectorName })
    source!: TConfig['source'];

    @Prop({ type: String, default: null, maxlength: 255 })
    externalAccountId!: string | null;

    @Prop({ type: String, default: null, maxlength: 320 })
    email!: string | null;

    @Prop({ type: String, default: null, maxlength: 200 })
    label!: string | null;

    @Prop({ type: String, required: true })
    accessToken!: string;

    @Prop({ type: String, default: '' })
    refreshToken!: string;

    @Prop({ type: Date, required: true })
    tokenExpiresAt!: Date;

    @Prop({ type: Object, default: {} })
    settings!: TConfig['settings'];

    @Prop({ type: Date, default: null })
    lastSyncedAt!: Date | null;

    @Prop({ type: String, default: null, maxlength: 2000 })
    lastError!: string | null;

    @Prop({ type: Boolean, default: true })
    enabled!: boolean;

    /** Where the next sync resumes from, as issued by the connector. Null fetches everything. */
    @Prop({ type: String, default: null })
    syncCursor!: string | null;

    /** When the scheduled sync should next pick this connection up. Null means as soon as possible. */
    @Prop({ type: Date, default: null })
    nextSyncAt!: Date | null;

    /** Held while a sync runs. Expires so that a crashed process cannot block the connection. */
    @Prop({ type: Date, default: null })
    syncLockedUntil!: Date | null;

    /** Set when Central has a change to send, so the next sync does not wait for its hour. */
    @Prop({ type: Date, default: null })
    syncRequestedAt!: Date | null;

    /** Whether every task has been fetched since tasks began recording what the source held. */
    @Prop({ type: Boolean, default: false })
    syncBaseReady!: boolean;

    @Prop({ type: String, enum: SyncMode, default: SyncMode.ReadOnly })
    syncMode!: SyncMode;

    @Prop({ type: String, enum: ConflictWinner, default: ConflictWinner.Newest })
    conflictWinner!: ConflictWinner;

    /** Whether the user granted write access when connecting. Null on connections made before this was recorded. */
    @Prop({ type: Boolean, default: null })
    writeAccess!: boolean | null;

    /** Syncs failed in a row since the last success. */
    @Prop({ type: Number, default: 0 })
    syncFailures!: number;
}

/** Mongoose document type for ConnectorConfig. */
export type ConnectorConfigDocument = HydratedDocument<ConnectorConfig>;

export const ConnectorConfigSchema = SchemaFactory.createForClass(ConnectorConfig);
ConnectorConfigSchema.index({ enabled: 1, nextSyncAt: 1 });
ConnectorConfigSchema.index({ enabled: 1, syncRequestedAt: 1 });
// One row per connected external account. Partial filter lets legacy rows
// (externalAccountId null, pre-backfill) coexist without violating uniqueness.
ConnectorConfigSchema.index(
    { userId: 1, source: 1, externalAccountId: 1 },
    { unique: true, partialFilterExpression: { externalAccountId: { $type: 'string' } } },
);
