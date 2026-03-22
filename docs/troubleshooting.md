# Troubleshooting

Use this page for common deployment and runtime issues.

## FiveM says "invalid API key"

Check:

- `Config.ApiKey` exactly matches the server API key in admin panel,
- the key belongs to the same server you are connecting,
- dependencies were installed in resource folder (`npm install`).

## Player accepted queue but still denied on join

Check:

- `Config.IdentityCheck` mode (`steam`, `discord`, `both`),
- whether required identities are actually present in the player client,
- whether Steam account linked in panel matches FiveM steam hex.

## Server appears offline in panel

Check:

- resource is running (`ensure softora-queue`),
- panel URL in `Config.ApiUrl` is reachable from game host,
- websocket/firewall rules are not blocking outbound traffic,
- heartbeat logs show successful sync.

## WebSocket not connecting

Check:

- `ALLOWED_ORIGIN` is set correctly in production,
- reverse proxy passes websocket upgrades for `/api/ws`,
- TLS and host headers are configured correctly.

## Queue state not updating in real time

Check:

- Redis connectivity in app logs,
- Socket.IO client connection state,
- fallback polling behavior (UI may still update with delay).

## Discord role sync not working

Check:

- bot is present in guild,
- Server Members Intent is enabled,
- guild and role IDs are correct,
- required bot token and guild variables are present.

## Database connection errors

Check:

- `DATABASE_URL` validity,
- DB network access from app host,
- Prisma schema has been pushed (`bunx prisma db push`),
- DB user has required privileges.

## Session decrypt/auth errors after changing secrets

If `AUTH_SECRET` changed, old cookies become invalid. Clear cookies for the site and sign in again.
