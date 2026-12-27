/** Which changes flow between Central and a connected account. */
export enum SyncMode {
    /** Changes arrive from the source. Nothing is sent back. */
    ReadOnly = 'read_only',
    /** As read only, but completing and reopening tasks is sent back. */
    TickOff = 'tick_off',
    /** Every change flows both ways. */
    TwoWay = 'two_way',
    /** Central's tasks overwrite the source's. */
    MirrorOut = 'mirror_out',
}

/** Which side is kept when both changed the same field since the last sync. */
export enum ConflictWinner {
    Newest = 'newest',
    Central = 'central',
    Source = 'source',
}

/** A task field that can be kept in step with a source. */
export enum TaskField {
    Title = 'title',
    Description = 'description',
    Status = 'status',
    Priority = 'priority',
    Tags = 'tags',
    Due = 'due',
    Deadline = 'deadline',
    Duration = 'duration',
}

/** What an entry in the sync history records. */
export enum SyncWriteKind {
    /** Fields sent to the source. */
    Update = 'update',
    /** A task deleted at the source because it was deleted in Central. */
    Delete = 'delete',
    /** Both sides changed a field. `before` holds the value that lost, `after` the one kept. */
    Conflict = 'conflict',
}

/** Where an entry in the sync history has got to. */
export enum SyncWriteStatus {
    Pending = 'pending',
    Applied = 'applied',
    Failed = 'failed',
    Undone = 'undone',
}

/** A field's value. Dates are ISO strings and durations are minutes. */
export type SyncFieldValue = string | number | string[] | null;

/** One field's change. */
export type SyncFieldChangeDto = {
    field: TaskField;
    before: SyncFieldValue;
    after: SyncFieldValue;
};

/** How a connection syncs. */
export type SyncSettingsDto = {
    mode: SyncMode;
    conflictWinner: ConflictWinner;
};

/** What one task would send to its source. */
export type SyncPreviewItemDto = {
    taskId: string;
    title: string;
    changes: SyncFieldChangeDto[];
    /** Changed fields that would stay in Central. */
    heldBack: TaskField[];
};

/** What switching a connection to `mode` would send straight away. */
export type SyncPreviewDto = {
    mode: SyncMode;
    /** False until a full sync has recorded what the source holds, before which nothing can be compared. */
    ready: boolean;
    /** Every task that would change, including those beyond the listed items. */
    total: number;
    items: SyncPreviewItemDto[];
};

/** One entry in a connection's sync history. */
export type SyncWriteDto = {
    id: string;
    taskId: string;
    title: string;
    kind: SyncWriteKind;
    status: SyncWriteStatus;
    changes: SyncFieldChangeDto[];
    error: string | null;
    createdAt: string;
};

/** Status snapshot of a background task-sync job. */
export type TaskSyncJobDto = {
    id: string;
    type: string;
    status: 'queued' | 'running' | 'done' | 'failed' | 'cancelled';
    source: string;
    connectionId: string;
    stage: 'fetching' | 'upserting' | 'pushing' | null;
    synced: number;
    skipped: number;
    /** Remote tasks left unimported because the account hit its task cap. */
    droppedOverQuota: number;
    /** Tasks whose changes were sent to the source. */
    pushed: number;
    pushFailed: number;
    error: string | null;
    completedAt: string | null;
};

/** Parameters for {@link SyncClient.syncConnector}. */
export type SyncConnectorParams = {
    connectionId: string;
};

/** Parameters for {@link SyncClient.getSyncJob}. */
export type GetSyncJobParams = {
    connectionId: string;
    jobId: string;
};

/** Parameters for {@link SyncClient.cancelSyncJob}. */
export type CancelSyncJobParams = {
    connectionId: string;
    jobId: string;
};

/** Parameters for {@link SyncClient.updateSyncSettings}. */
export type UpdateSyncSettingsParams = {
    connectionId: string;
    settings: SyncSettingsDto;
};

/** Parameters for {@link SyncClient.previewSync}. */
export type PreviewSyncParams = {
    connectionId: string;
    mode: SyncMode;
};

/** Parameters for {@link SyncClient.listSyncWrites}. */
export type ListSyncWritesParams = {
    connectionId: string;
};

/** Parameters for {@link SyncClient.undoSyncWrite}. */
export type UndoSyncWriteParams = {
    connectionId: string;
    writeId: string;
};
