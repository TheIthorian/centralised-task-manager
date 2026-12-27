# sync

Scheduled and on-demand task sync module for `apps/main`.

Syncing pulls tasks from an external source (e.g. Todoist) into the local MongoDB, so the app has a fast local copy to query without hitting the connector API on every request, then sends back the changes its account allows. The rules for both directions live in `packages/domain/src/sync`.

## Responsibilities

- **Schedule**: each connection syncs an hour after its last sync, which also keeps its access token fresh. A check every minute picks up whatever is due. An edit to a task whose account accepts changes makes that account due at once, unless its last sync failed. A connection that keeps failing is retried less and less often, down to once a day.
- **Incremental fetches**: a connection stores a cursor issued by its connector, so a sync asks only for what changed. The cursor moves on only when everything fetched was stored. Changing a connection's settings or reconnecting it clears the cursor, and the next sync fetches everything.
- **Sync modes**: `read_only` sends nothing, `tick_off` sends completion, `two_way` sends edits and deletions, and `mirror_out` also overwrites changes made at the source. Tasks created in Central are never created at a source.
- **Merging**: each task keeps `syncBase`, the values its source last held. A side that differs from it is the side that changed. When both did, the account's `conflictWinner` decides, one field at a time.
- **Ledger**: every change sent, refused or overruled is a `SyncWrite`, kept for 90 days. Undoing one makes an ordinary edit, which the next sync sends.
- **One sync at a time**: a sync claims its connection first. Asking for a sync while one is running returns the running job.
- **Job lifecycle** — sync runs are tracked as persistent jobs so clients can poll or receive real-time progress, and so failed syncs are visible rather than silent. Claiming a connection fails any job a restart left open on it.
- **Cancellation** — long-running syncs can be cancelled mid-flight, which matters when a user disconnects a source or triggers a fresh sync.
- **Real-time progress** — Socket.IO pushes stage transitions to the client so the UI can show live feedback. An event sent while a client is disconnected is not repeated, so clients also poll a running job.
