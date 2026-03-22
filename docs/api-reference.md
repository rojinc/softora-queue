# API Reference

This document summarizes the public and server-facing interfaces used by the web panel and FiveM resource.

## Authentication model

- Player-facing routes use session authentication (Auth.js cookie session).
- FiveM/server routes use per-server API key authentication.

---

## Player-facing HTTP endpoints

### `POST /api/queue/join`
Adds the authenticated user to a server queue.

Request body:

```json
{ "serverId": "<server-id>" }
```

### `POST /api/queue/leave`
Removes the authenticated user from a server queue.

Request body:

```json
{ "serverId": "<server-id>" }
```

### `POST /api/queue/accept`
Accepts an active slot offer for a server.

Request body:

```json
{ "serverId": "<server-id>" }
```

### `GET /api/queue/status?serverId=<server-id>`
Returns queue status for one server. If `serverId` is omitted, returns queue entries for the authenticated user across servers.

### `POST /api/connection-log`
Writes an anti-abuse connection log entry from the client.

Request body:

```json
{ "fingerprint": "<client-fingerprint>" }
```

### `GET /api/auth/steam`
Starts Steam OpenID flow to link Steam identity to the current user.

---

## FiveM/server HTTP endpoints (fallback mode)

These endpoints support legacy or fallback integration when the FiveM Socket.IO channel is unavailable.

### `GET /api/server/check-player`
Validates whether a player is currently authorized to enter.

Query parameters:

- `apiKey`
- `steamHex` (if steam verification is enabled)
- `discordId` (if discord verification is enabled)

Possible denied reasons include:

- `not_in_queue`
- `not_accepted`
- `join_expired`
- `mismatch_steam`
- `mismatch_discord`
- `server_offline`
- `server_restarting`
- `server_maintenance`

### `POST /api/server/heartbeat`
Sends a full player list and updates current server/player state.

### `POST /api/server/player-event`
Reports individual player connect/disconnect events.

### `POST /api/server/status`
Reports lifecycle events such as started/stopping.

### `GET /api/server/player-count`
Returns server name and current player/queue counts.

---

## WebSocket channels

### Browser channel

- Socket.IO path: `/api/ws`
- Event stream: `queue:event`

Common event `type` values:

- `queue:update`
- `queue:offer`
- `server:status`

Payloads include enough data for UI count/status updates without forced re-fetch in the normal path.

### FiveM channel

- Namespace: `/fivem`
- Transport: Socket.IO client from resource
- Auth: API key

Resource-side events mirror HTTP fallback actions:

- check player authorization
- player connected/disconnected events
- heartbeat sync
- server status updates

---

## Security notes for integrators

- Treat API keys as secrets and rotate if exposed.
- Prefer HTTPS/WSS in all production paths.
- Restrict inbound access to server-only endpoints where possible.
- Avoid logging URL query strings for key-bearing requests at proxy level.
