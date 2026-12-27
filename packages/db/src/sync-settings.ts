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

/** The modes that delete a task at the source when it is deleted in Central. */
export const FULL_WRITE_MODES: readonly SyncMode[] = [SyncMode.TwoWay, SyncMode.MirrorOut];
