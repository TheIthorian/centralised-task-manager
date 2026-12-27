# @ctm/web

Vite + React SPA. The main user-facing task management interface. In production it is served as static files by `apps/main`.

## Pages

| Route               | Description                                    |
| ------------------- | ---------------------------------------------- |
| `/login`            | Login form                                     |
| `/register`         | Registration form                              |
| `/tasks`            | Task list — view, create, update, delete tasks |
| `/settings/sources` | Connect / disconnect Todoist and Google Tasks  |
| `/settings/profile` | Edit profile and account settings              |

## Stack

- Vite + React + TypeScript (strict)
- React Router v7
- TanStack Query
- Tailwind CSS v4
- `@ctm/api-client` as the pure typed REST layer
- a web-only API wrapper for cookie auth, refresh, redirect-on-401, and toast errors

## Setup

```bash
cp .env.example .env.local   # set API_ORIGIN — required, the dev server throws without it
pnpm --filter @ctm/web dev
```

The SPA always talks to the same-origin `/api` path (`apps/web/src/config.ts`) —
there is no build-time API URL to configure. In dev, the Vite proxy forwards
`/api/*` to `API_ORIGIN`; in production, the Cloudflare Pages Function
(`functions/api/[[path]].ts`) does the same, reading `API_ORIGIN` at request time from
the `[vars]` block in `wrangler.toml`.

### Environment Variables

| Variable                       | Description                                                                                                                                                                                                                                     |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `API_ORIGIN`                   | Origin of `apps/main` (no default — required). Locally it comes from `.env` and is read by the Vite dev proxy; in production it comes from `[vars]` in `wrangler.toml` and is read by the Pages Function. Never a build-time/`VITE_*` variable. |
| `VITE_SERVICE_WORKER_DISABLED` | `true` builds the app without its service worker and removes one already installed in the browser. Unset or `false` includes it. Any other value fails the build.                                                                               |

## Service worker

Production builds include `/sw.js` (`service-worker/`). It caches the app shell and the files in
`/assets`, so the app opens without a connection. It never handles `/api`.

Open tasks, connected accounts and the signed-in user are saved separately, in IndexedDB
(`src/offline/`), each time the server returns them. When the server cannot be reached, the app
starts from that copy and refuses every change. Signing out or signing in removes the copy, and a
build without the service worker never keeps one.

The dev server has no service worker. To test one, build with it enabled and preview the result:

```bash
VITE_SERVICE_WORKER_DISABLED=false pnpm --filter @ctm/web build
pnpm --filter @ctm/web preview
```

## Commands

```bash
pnpm --filter @ctm/web dev      # Vite dev server
pnpm --filter @ctm/web build    # production build → dist/
pnpm --filter @ctm/web test     # vitest
```
