# FiveM Resource Guide

The folder `fivem/softora-queue` is a standalone FiveM resource that connects game server events to the Softora Queue backend.

## Install

1. Copy the resource folder to your FiveM `resources` directory.
2. Install resource dependencies.
3. Ensure it in `server.cfg`.

Example:

```bash
cp -r fivem/softora-queue /path/to/server/resources/softora-queue
cd /path/to/server/resources/softora-queue
npm install
```

In `server.cfg`:

```cfg
ensure softora-queue
```

## Configure `config.lua`

Set these values before starting:

- `Config.ApiUrl`: URL of the web panel
- `Config.ApiKey`: server API key from admin panel
- `Config.QueueUrl`: URL shown to players when denied/deferred

Important optional settings:

- `Config.IdentityCheck`: `steam`, `discord`, or `both`
- `Config.OnApiFailure`: `deny` (recommended) or `allow`
- `Config.HeartbeatInterval`: player sync frequency
- `Config.Debug`: verbose console output

## Runtime behavior

At runtime, the resource:

- connects to `/fivem` with Socket.IO,
- validates players during `playerConnecting`,
- reports join/drop events,
- publishes heartbeat updates,
- falls back to HTTP when WebSocket is not available.

## Event mapping

- `playerConnecting` -> check authorization
- `playerJoining` -> connected event
- `playerDropped` -> disconnected event
- `onResourceStart` -> started status
- `onResourceStop` -> stopping status

## Operational recommendations

- Keep `OnApiFailure = "deny"` for controlled access.
- Use HTTPS for `ApiUrl` in production.
- Rotate API keys if server config leaks.
- Validate that firewall/proxy rules allow outbound connection to panel endpoints.
