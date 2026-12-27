---
id: connectors
title: Connectors
sidebar_position: 4
---

# Connectors

Connectors link CTM to external task services. Each connector stores encrypted OAuth tokens and syncs tasks every hour.

## Supported sources

| Source       | ID             |
| ------------ | -------------- |
| Todoist      | `todoist`      |
| Google Tasks | `google_tasks` |

## Connecting a source

### 1. Get the OAuth URL

```http
POST /connectors/configs
Authorization: Bearer <token>
Content-Type: application/json

{ "source": "todoist" }
```

### 2. Redirect the user

Open the returned `url` in a browser. The user authorises CTM; the provider redirects back to `/connectors/oauth/callback/:source`.

### 3. Check the connection

```http
GET /connectors/configs
Authorization: Bearer <token>
```

```json
[
    {
        "id": "...",
        "source": "todoist",
        "enabled": true,
        "lastSyncedAt": "2026-05-20T10:00:00.000Z",
        "lastError": null
    }
]
```

## Sending changes back

Each connection has a sync mode. New connections start on `tick_off`.

| Mode         | What is sent to the source                                   |
| ------------ | ------------------------------------------------------------ |
| `read_only`  | Nothing                                                      |
| `tick_off`   | Completing and reopening tasks                               |
| `two_way`    | Edits, completion and deletions                              |
| `mirror_out` | As `two_way`, and changes made at the source are overwritten |

```http
PATCH /connectors/connections/:connectionId/sync-settings
Authorization: Bearer <token>
Content-Type: application/json

{ "mode": "two_way", "conflictWinner": "newest" }
```

`conflictWinner` decides which value is kept when the same field changed on both sides: `newest`, `central` or `source`.

To see what a mode would send before turning it on, call `GET /connectors/connections/:connectionId/sync-preview?mode=two_way`.

`GET /connectors/connections/:connectionId/sync-writes` lists recent changes, and `POST /connectors/connections/:connectionId/sync-writes/:writeId/undo` reverses one.

Some things are never sent:

- Tasks created in CTM.
- The date of a repeating task.
- Fields the source does not have. Google Tasks takes the title, notes, day and completion. Notion takes everything except the notes, deadline and duration.

## Enabling / disabling a connector

```http
PATCH /connectors/configs/:id
Authorization: Bearer <token>
Content-Type: application/json

{ "enabled": false }
```

## Removing a connector

```http
DELETE /connectors/configs/:id
Authorization: Bearer <token>
```

Returns `204 No Content`. Tasks mirrored from this source remain in CTM.
