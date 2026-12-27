# sync

Scheduled and on-demand task sync module for `apps/main`.

Syncing pulls tasks from an external source (e.g. Todoist) and upserts them into the local MongoDB, so the app has a fast local copy to query without hitting the connector API on every request.

## Responsibilities

- **Schedule** — each connection syncs an hour after its last sync, which also keeps its access token fresh. A check every five minutes picks up whatever is due, so the work spreads across the hour. A connection that keeps failing is retried less and less often, down to once a day.
- **Incremental fetches** — a connection stores a cursor issued by its connector, so a sync asks only for what changed. The cursor moves on only when everything fetched was stored. Changing a connection's settings or reconnecting it clears the cursor, and the next sync fetches everything.
- **One sync at a time** — a sync claims its connection first. Asking for a sync while one is running returns the running job.
- **Job lifecycle** — sync runs are tracked as persistent jobs so clients can poll or receive real-time progress, and so failed syncs are visible rather than silent.
- **Cancellation** — long-running syncs can be cancelled mid-flight, which matters when a user disconnects a source or triggers a fresh sync.
- **Real-time progress** — Socket.IO pushes stage transitions to the client so the UI can show live feedback without polling.
