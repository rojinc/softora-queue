# Architecture

This document explains the main runtime components and how data moves through the system.

## High-level design

Softora Queue has two connected runtimes:

1. **Web panel** (Next.js + custom Bun server)
2. **FiveM resource** (`fivem/softora-queue`)

The web panel handles player login, queue state, admin tools, and API/WebSocket endpoints. The FiveM resource enforces queue checks at connection time and reports live server activity.

## Core components

### Web runtime

- `server.mjs`: unified Bun HTTP server for Next.js routes, Socket.IO, and background workers.
- `app/`: App Router pages and API route handlers.
- `lib/queue.ts`: queue scoring, transitions, and cleanup logic.
- `lib/queue-events.ts`: event fan-out through Redis and WebSocket.
- `auth.ts`: Discord auth and user session strategy.

### Storage/runtime dependencies

- **MySQL** via Prisma for persistent records (users, servers, bans, audit logs, queue metadata).
- **Redis** for active queue state, sorted ordering, and temporary lookup/state keys.

### FiveM runtime

- `fivem/softora-queue/server/main.js`: FiveM event hooks.
- `fivem/softora-queue/server/ws.js`: Socket.IO client to `/fivem` namespace.
- `fivem/softora-queue/server/heartbeat.js`: periodic sync.
- `fivem/softora-queue/server/http.lua`: HTTP fallback if WS is unavailable.

## Queue ordering model

Queue entries are ranked in Redis sorted sets using a composite score:

`score = priority * 1_000_000_000_000 + timestamp_ms`

Meaning:

- Lower numeric priority is processed first.
- Within the same priority, earlier joins are processed first.

## Queue lifecycle

The typical state flow is:

`waiting -> offered -> accepted -> connected`

Timeouts control transitions:

- offer timeout: `offered` can return to `waiting`
- join timeout: `accepted` can be removed if not connected in time

## Player connection flow

1. Player signs in to the panel with Discord.
2. Player links Steam identity (if required by server policy).
3. Player joins queue from the panel.
4. Server capacity frees up; player receives an offer.
5. Player accepts the offer.
6. FiveM `playerConnecting` triggers a queue authorization check.
7. If valid, connection proceeds and `playerJoining` is reported.
8. Entry is moved to connected state and the next queue slot is processed.

## Real-time channel model

- Browser clients connect to Socket.IO path `/api/ws`.
- FiveM resource connects to namespace `/fivem` using API key auth.
- If WebSocket transport is unavailable on FiveM, resource events can fall back to HTTP endpoints.

## Operational workers

`server.mjs` also runs periodic tasks for queue consistency and offline detection. These tasks keep queue state clean and server status accurate even during transient disconnects.
