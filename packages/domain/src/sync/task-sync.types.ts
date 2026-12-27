import type { ExternalTaskSource, OAuthTokens, RemoteChanges, TaskField } from '@ctm/connectors';
import type { ConnectorConfigDocument, SyncMode, SyncWriteChange } from '@ctm/db';

/** An account being synced, and the adapter that talks to it. */
export type SyncTarget = {
    connection: ConnectorConfigDocument;
    source: ExternalTaskSource;
};

/** Outcome of storing a source's changes. */
export type ApplyRemoteResult = {
    /** Tasks added or updated in Central. */
    synced: number;
    /** Tasks on which Central's value was kept over a newer one from the source. */
    skipped: number;
    /** New tasks left out because the account is at its cap. */
    droppedOverQuota: number;
    /** Whether a task was edited while its change was being stored, so the change has to be fetched again. */
    interrupted: boolean;
};

/** Outcome of sending Central's changes to a source. */
export type PushResult = {
    pushed: number;
    pushFailed: number;
};

export type ApplyRemoteParams = SyncTarget & { changes: RemoteChanges };

export type PushParams = SyncTarget & { tokens: OAuthTokens };

/** What one task would send to its source. */
export type PreviewItem = {
    taskId: string;
    title: string;
    changes: SyncWriteChange[];
    /** Changed fields that would stay in Central. */
    heldBack: TaskField[];
};

/** What switching an account to `mode` would send straight away. */
export type SyncPreview = {
    mode: SyncMode;
    /** Every task that would change, including those beyond the listed items. */
    total: number;
    items: PreviewItem[];
};
