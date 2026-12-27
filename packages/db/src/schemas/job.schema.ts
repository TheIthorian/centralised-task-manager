import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

/** Lifecycle status of a background job. */
export type JobStatus = 'queued' | 'running' | 'done' | 'failed' | 'cancelled';

/** Hydrated Mongoose document type for a Job. */
export type JobDocument = HydratedDocument<Job>;

@Schema({ discriminatorKey: 'type', timestamps: true })
export class Job {
    @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
    userId!: Types.ObjectId;

    @Prop({ type: String, required: true })
    type!: string;

    @Prop({
        type: String,
        required: true,
        enum: ['queued', 'running', 'done', 'failed', 'cancelled'],
        default: 'queued',
    })
    status!: JobStatus;

    @Prop({ type: Date, default: null })
    completedAt!: Date | null;

    @Prop({ type: String, default: null })
    error!: string | null;

    /** When MongoDB may delete this record. Null keeps it. */
    @Prop({ type: Date, default: null })
    expiresAt!: Date | null;

    createdAt?: Date;
    updatedAt?: Date;
}

export const JobSchema = SchemaFactory.createForClass(Job);
JobSchema.index({ userId: 1, type: 1, status: 1 });
JobSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
