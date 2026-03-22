# Softora Queue

Softora Queue is a web-based queue and access management system for FiveM servers. It gives communities a reliable way to control server entry with real-time queue updates, role-based priorities, account verification, and operational tooling for staff.

## Live links

- Public queue panel: https://queue.softora.com.np/
- FiveM direct connect: cfx.re/join/48al99
- Discord (Softora Scripts): https://discord.gg/EAx3dBwZXW
- Product preview: https://youtu.be/aRHjZY8QUS8?si=MkQqIif3LkTIlDmO

If you need paid support, customization, or managed hosting, join Discord and open a ticket.

## What the project includes

Softora Queue is composed of two parts:

1. A Next.js web panel for players and staff.
2. A FiveM resource that connects your game server to the panel.

Core capabilities include:

- queue joining and acceptance flow,
- Discord login with Steam linking,
- role-based priority queues,
- real-time updates over Socket.IO,
- server heartbeat and status sync,
- admin tools for users, bans, announcements, and audits.

## Quick start

```bash
git clone https://github.com/rojinc/softora-queue.git
cd softora-queue
bun install
cp .env.example .env
bunx prisma generate
bunx prisma db push
bun run dev
```

Then open `http://localhost:3000`.

For full setup and production steps, use the docs listed below.

## Documentation index

- [Setup guide](docs/setup.md)
- [Architecture](docs/architecture.md)
- [API reference](docs/api-reference.md)
- [FiveM resource guide](docs/fivem-resource.md)
- [Deployment guide](docs/deployment.md)
- [Security notes](docs/security.md)
- [Troubleshooting](docs/troubleshooting.md)

## Support and contact

- General contact: info@softora.com.np
- Legal enquiries: rojin@softora.com.np
- Commercial support/customization/hosting: open a ticket in Discord

## Legal and compliance

You are responsible for complying with local law, platform terms (including FiveM/Cfx.re terms), and any third-party service requirements (Discord, Steam, hosting providers) when running this software.

## License

This project is released as **source-available** under the **Softora Source Available License (SSAL) v1.0** in this repository. It is not an OSI-approved open-source license.

Under SSAL, you may review and run the software, but you may not:

- resell the software,
- offer it as a paid hosted service,
- modify it and then resell or redistribute that modified version.

Read the full terms in [LICENSE](LICENSE).
