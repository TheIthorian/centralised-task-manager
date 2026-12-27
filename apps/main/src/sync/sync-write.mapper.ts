import type { SyncFieldChangeDto, SyncFieldValue, SyncPreviewDto, SyncWriteDto } from '@ctm/api-client';
import type { TaskFields } from '@ctm/connectors';
import type { SyncWriteChange, SyncWriteDocument } from '@ctm/db';
import type { SyncPreview } from '@ctm/domain';

const MINUTES_PER_DAY = 24 * 60;

/** Serialize a ledger entry to the wire DTO. */
export function toSyncWriteDto(entry: SyncWriteDocument): SyncWriteDto {
    return {
        id: String(entry._id),
        taskId: String(entry.taskId),
        title: entry.title,
        kind: entry.kind,
        status: entry.status,
        changes: entry.changes.map(toChangeDto),
        error: entry.error,
        createdAt: (entry.createdAt ?? new Date(0)).toISOString(),
    };
}

/** Serialize a preview to the wire DTO. */
export function toSyncPreviewDto({ preview, ready }: { preview: SyncPreview; ready: boolean }): SyncPreviewDto {
    return {
        mode: preview.mode,
        ready,
        total: preview.total,
        items: preview.items.map((item) => ({ ...item, changes: item.changes.map(toChangeDto) })),
    };
}

function toChangeDto({ field, before, after }: SyncWriteChange): SyncFieldChangeDto {
    return {
        field,
        before: toFieldValue({ [field]: before }),
        after: toFieldValue({ [field]: after }),
    };
}

/** Flatten the one field present to a plain value. */
function toFieldValue({ due, deadline, duration, ...plain }: Partial<TaskFields>): SyncFieldValue {
    if (due) return due.date.toISOString();
    if (deadline) return deadline.toISOString();
    if (duration) return duration.amount * (duration.unit === 'day' ? MINUTES_PER_DAY : 1);

    const [value] = Object.values(plain);

    return value ?? null;
}
