import { TaskField, type DueDate, type RemoteTask, type TaskFields } from '@ctm/connectors';
import { ConflictWinner, SyncMode, type SyncWriteChange } from '@ctm/db';

/** The parts of a stored task that hold syncable values. */
export type StoredFields = {
    title: string;
    description: string | null;
    status: 'open' | 'done' | 'archived';
    priority: number | null;
    tags: string[];
    due: DueDate | null;
    deadlineDate: Date | null;
    duration: TaskFields['duration'];
};

/** The parts of a source that decide how its fields compare with Central's. */
export type SourceRules = {
    writableFields: ReadonlySet<TaskField>;
    toSourceFields: (fields: TaskFields) => TaskFields;
};

const ALL_FIELDS = Object.values(TaskField);

/** Read a stored task's syncable values. An archived task has left the source, so it takes no part as "done" or "open". */
export function readFields(task: StoredFields): TaskFields {
    return {
        title: task.title,
        description: task.description ?? null,
        status: task.status === 'archived' ? 'open' : task.status,
        priority: task.priority ?? null,
        tags: [...task.tags],
        due: task.due && { date: task.due.date, timezone: task.due.timezone, recurrence: task.due.recurrence },
        deadline: task.deadlineDate ?? null,
        duration: task.duration && { amount: task.duration.amount, unit: task.duration.unit },
    };
}

/** Pick out the syncable values of a remote task. */
export function remoteFields(remote: RemoteTask): TaskFields {
    const { title, description, status, priority, tags, due, deadline, duration } = remote;

    return { title, description, status, priority, tags, due, deadline, duration };
}

/** The stored columns for some syncable values. */
export function toStored(fields: Partial<TaskFields>): Partial<StoredFields> {
    const { deadline, ...rest } = fields;

    return { ...rest, ...(deadline !== undefined && { deadlineDate: deadline }) };
}

/** The writable fields on which Central differs from what the source last held. */
export function unsyncedFields({
    base,
    local,
    rules,
}: {
    base: TaskFields;
    local: TaskFields;
    rules: SourceRules;
}): TaskField[] {
    const asSource = rules.toSourceFields(local);

    return ALL_FIELDS.filter((field) => rules.writableFields.has(field) && !sameValue({ field, a: asSource, b: base }));
}

/**
 * Combine what a source now holds with what Central holds, field by field. A field only one side
 * changed takes that side's value; `winner` settles a field both changed.
 */
export function mergeRemote({
    base,
    local,
    remote,
    rules,
    winner,
    mode,
    localEditedAt,
    remoteUpdatedAt,
}: {
    /** Null for a task last synced before its source values were recorded. */
    base: TaskFields | null;
    local: TaskFields;
    remote: TaskFields;
    rules: SourceRules;
    winner: ConflictWinner;
    mode: SyncMode;
    localEditedAt: Date | null;
    remoteUpdatedAt: Date | null;
}): { fields: TaskFields; conflicts: SyncWriteChange[]; keptLocal: boolean } {
    const asSource = rules.toSourceFields(local);
    const fields = { ...remote };
    const conflicts: SyncWriteChange[] = [];
    let keptLocal = false;

    for (const field of ALL_FIELDS) {
        const remoteChanged = !base || !sameValue({ field, a: remote, b: base });
        const localChanged = localEditedAt !== null && (!base || !sameValue({ field, a: asSource, b: base }));

        // When they agree, Central may still hold detail the source dropped, so its copy is the fuller.
        if (!remoteChanged || sameValue({ field, a: asSource, b: remote })) {
            copyField({ field, from: local, to: fields });
            continue;
        }

        const centralWins =
            mode === SyncMode.MirrorOut ||
            (localChanged && (!base || beatsRemote({ winner, localEditedAt, remoteUpdatedAt })));

        if (centralWins) {
            copyField({ field, from: local, to: fields });
            keptLocal = true;
        }

        if (localChanged && base) {
            const [kept, lost] = centralWins ? [local, remote] : [remote, local];

            conflicts.push({ field, before: lost[field], after: kept[field] });
        }
    }

    return { fields, conflicts, keptLocal };
}

/** Decide which of a task's changes to send to its source, and which to hold back. */
export function planPush({
    base,
    local,
    rules,
    mode,
}: {
    base: TaskFields;
    local: TaskFields;
    rules: SourceRules;
    mode: SyncMode;
}): { changes: Partial<TaskFields>; heldBack: TaskField[] } {
    const changes: Partial<TaskFields> = {};
    const heldBack: TaskField[] = [];

    for (const field of unsyncedFields({ base, local, rules })) {
        if (!sends({ mode, field })) continue;

        // Sending only the date would end the repeat, and the rule itself does not survive the
        // trip through Todoist's own wording.
        if (field === TaskField.Due && (base.due?.recurrence || local.due?.recurrence)) {
            heldBack.push(field);
            continue;
        }

        copyField({ field, from: local, to: changes });
    }

    return { changes, heldBack };
}

function sends({ mode, field }: { mode: SyncMode; field: TaskField }): boolean {
    switch (mode) {
        case SyncMode.ReadOnly:
            return false;
        case SyncMode.TickOff:
            return field === TaskField.Status;
        case SyncMode.TwoWay:
        case SyncMode.MirrorOut:
            return true;
    }
}

function beatsRemote({
    winner,
    localEditedAt,
    remoteUpdatedAt,
}: {
    winner: ConflictWinner;
    localEditedAt: Date;
    remoteUpdatedAt: Date | null;
}): boolean {
    switch (winner) {
        case ConflictWinner.Central:
            return true;
        case ConflictWinner.Source:
            return false;
        case ConflictWinner.Newest:
            return remoteUpdatedAt !== null && localEditedAt > remoteUpdatedAt;
    }
}

/** Copies one field without losing the link between its name and its type. */
function copyField<F extends TaskField>({
    field,
    from,
    to,
}: {
    field: F;
    from: TaskFields;
    to: Partial<TaskFields>;
}): void {
    to[field] = from[field];
}

function sameValue({ field, a, b }: { field: TaskField; a: TaskFields; b: TaskFields }): boolean {
    return comparable({ field, fields: a }) === comparable({ field, fields: b });
}

/** A string that is equal for two values a user would call the same. */
function comparable({ field, fields }: { field: TaskField; fields: TaskFields }): string {
    switch (field) {
        case TaskField.Tags:
            return JSON.stringify([...fields.tags].sort());
        case TaskField.Due:
            // The timezone is left out: sources report the user's own for a date sent without one.
            return JSON.stringify(fields.due && [fields.due.date.getTime(), fields.due.recurrence ?? null]);
        case TaskField.Deadline:
            return String(fields.deadline?.getTime() ?? null);
        case TaskField.Duration:
            return JSON.stringify(fields.duration && [fields.duration.amount, fields.duration.unit]);
        case TaskField.Description:
            return fields.description ?? '';
        case TaskField.Title:
        case TaskField.Status:
        case TaskField.Priority:
            return String(fields[field] ?? null);
    }
}
