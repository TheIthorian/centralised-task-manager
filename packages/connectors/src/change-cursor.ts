/**
 * Re-reads a little of the previous window, because Notion rounds edit times down to the minute
 * and neither provider's clock is guaranteed to agree with ours.
 */
const OVERLAP_MS = 5 * 60 * 1000;

/** The cursor for a source that filters by modification time. Take it before the first request, not after. */
export function timestampCursor(startedAt: Date): string {
    return new Date(startedAt.getTime() - OVERLAP_MS).toISOString();
}
