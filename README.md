# Rakazo (Lean Core)

Persistent AI teammates with their own memory, routines and computer, running on your own server with your own models.

This is a trimmed fork of [Rakazo](https://github.com/elie222/rakazo) that keeps the load-bearing core: the web app, API, worker, Postgres and Docker computers. `apps/mobile`, `apps/desktop`, `apps/exact` and `apps/www` are slated for removal; [AUDIT_REPORT.md](AUDIT_REPORT.md) tracks the plan.

## Features

- Bots with one continuous chat, durable memory and background work
- Routines on a schedule, from an email or from a webhook
- A computer per bot (browser, terminal, files, desktop) that you can watch and take over
- Group chats, delegation and subagents
- Pages: dashboards and documents bots build and you share by link
- Approvals that decide when a bot asks before acting
- Any model with your own keys, plus MCP servers and OpenAPI tools

## Run locally

Requires Node.js 24.x (24.15.0 or newer) or 26+, pnpm 12, and Docker.

```bash
cp .env.example .env
pnpm install
pnpm sandbox:build
pnpm dev
```

Before the first run, set these in `.env`:

- `POSTGRES_PASSWORD` and `POSTGRES_APP_PASSWORD` (`openssl rand -hex 16` each), also used in `DATABASE_MIGRATION_URL` and `DATABASE_URL`.
- `BETTER_AUTH_SECRET`, `ENCRYPTION_KEY` and `SCREEN_PROXY_SECRET`: independent long random values.
- `SANDBOX_SUPERVISOR_TOKEN` for Docker computers. With Docker Desktop, also set `SANDBOX_CONTROL_VIA_LOOPBACK=true`.

`pnpm dev` uses the Postgres in `DATABASE_URL` if it answers, otherwise starts a shared local one, then applies migrations and prints the URL (`http://127.0.0.1:5173` by default). Create an account, connect a model, and create a bot.

## Self-host

`pnpm compose:up` builds and runs this checkout with Docker Compose: Postgres, the computer supervisor, API, worker and web. Put HTTPS in front of port 5173 before exposing it. The published-image installer in upstream's docs pulls upstream's images, not this fork's.

- [Self-hosting](docs/self-host.md) and [configuration](docs/self-host-configuration.md)
- [Secrets](docs/self-host-secrets.md), [accounts](docs/self-host-accounts.md), [models](docs/self-host-models.md), [tools and integrations](docs/self-host-integrations.md)
- [Docker computers](docs/self-host-docker-computers.md) and [computer runtime](docs/computer-runtime.md)
- [Storage and encryption](docs/self-host-storage.md), [production](docs/self-host-production.md), [backups](docs/self-host-backups.md), [upgrading](docs/self-host-upgrading.md), [observability](docs/self-host-observability.md)

## Develop

```text
apps/       api, worker, web, cli
packages/   contracts, core, db, adapters, auth, UI and test tooling
infra/      Compose files and computer images
docs/       product and operations guides
```

Read [AGENTS.md](AGENTS.md) before changing code and [DESIGN.md](DESIGN.md) before changing UI. [CONTRIBUTING.md](CONTRIBUTING.md) lists the checks. [VISION.md](VISION.md) and [PRODUCT.md](PRODUCT.md) define what the product is.

Report vulnerabilities as [SECURITY.md](SECURITY.md) describes, never in a public issue.

Licensed under the [Apache License 2.0](LICENSE).
