# WASIYUQ 2.0

WASIYUQ 2.0 is the technical rebuild of the Wasiyuq platform as a Bun/TypeScript modular monolith.

> Business/domain documentation and legacy audit remain in [`docs/`](docs/README.md).  
> Legacy Laravel implementation has been retired from the active runtime; reusable references are preserved in `legacy-assets/` and selected `database/` folders.

## Monorepo structure

- `apps/api` — Hono API (Bun + TypeScript)
- `apps/web` — React + Vite + TanStack Router/Query + Tailwind scaffold
- `apps/mobile` — React Native + Expo workspace (prepared, not implemented)
- `modules/*` — bounded-context module boundaries (identity, organizations, pets, adoptions, follow-ups, content, community, integrations)
- `packages/*` — shared packages (`core`, `db`, `auth`, `validation`, `api-client`, `ui`, `config`)
- `infra/docker` — development infrastructure (PostgreSQL)
- `docs/` — business, technical, and modernization documentation

## Prerequisites

- [Bun](https://bun.sh/) (recommended 1.2+)
- Docker + Docker Compose (for PostgreSQL dev service)

## Setup

```bash
bun install
cp .env.example .env
docker compose --env-file .env -f infra/docker/docker-compose.yml up -d   # PostgreSQL on 127.0.0.1:55432 + Mailpit (UI http://127.0.0.1:58025)
bun run --filter @wasiyuq/db db:migrate                                    # apply migrations to wasiyuq_dev
bun run --filter @wasiyuq/api seed:demo                                    # optional: fictional demo data (prints the demo accounts)
bun run dev --filter=@wasiyuq/api --filter=@wasiyuq/web                    # http://localhost:5173
```

See [`infra/docker/README.md`](infra/docker/README.md) (start/stop/logs/reset) and
[`docs/technical/DATABASE_FOUNDATION.md`](docs/technical/DATABASE_FOUNDATION.md) (env vars, migration workflow, safeguards).

## Development

```bash
bun run dev        # turbo dev (apps/packages)
bun run build      # turbo build
bun run lint       # turbo lint
bun run typecheck  # turbo typecheck
bun run test       # turbo test (unit + integration against wasiyuq_test and Mailpit when available)
bun run test:e2e   # Playwright browser E2E (own API/web servers on 3101/5273, wasiyuq_test + Mailpit)
```

Browser E2E needs a Chromium: `cd apps/web && bunx playwright install chromium`, or set
`E2E_CHROMIUM_PATH=/usr/bin/chromium`. Password hashing benchmark: `bun run --filter @wasiyuq/module-identity bench:hash`.

### API only
```bash
bun run --filter @wasiyuq/api dev
# liveness:  GET http://localhost:3001/health   (process up, no database)
# readiness: GET http://localhost:3001/ready    (200 when PostgreSQL is reachable, 503 otherwise)
```

### Database
```bash
bun run --filter @wasiyuq/db db:generate       # generate SQL migrations from packages/db/src/schema
bun run --filter @wasiyuq/db db:migrate        # apply to DATABASE_URL (development)
bun run --filter @wasiyuq/db db:migrate:test   # apply to TEST_DATABASE_URL (test)
```
Migrations only run against databases listed in `DB_MIGRATION_ALLOWED_DATABASES`, on local hosts, never in production.

### Web only
```bash
bun run --filter @wasiyuq/web dev
# http://localhost:5173 (proxies /api to VITE_API_PROXY_TARGET, default http://localhost:3001)
```

Auth docs: [`docs/technical/AUTHENTICATION.md`](docs/technical/AUTHENTICATION.md),
[`docs/technical/AUTHORIZATION_RBAC.md`](docs/technical/AUTHORIZATION_RBAC.md),
[`docs/technical/API_IDENTITY_CONTRACT.md`](docs/technical/API_IDENTITY_CONTRACT.md).

## Notes

- Database/stack migration is in progress; original databases are not modified by this repository setup.
- Database foundation (PostgreSQL + Drizzle, Phase 2).
- Identity & organizations (Phase 3): email/password sign-up, email verification, password recovery, sessions,
  optional Google OAuth (Better Auth), organizations, memberships, invitations and organization-scoped RBAC.
  2FA and passkeys are deferred.
- Pets (Phase 4): public catalog and detail pages, organization-scoped management with photos, fictional demo data
  ([`docs/technical/API_PETS_CONTRACT.md`](docs/technical/API_PETS_CONTRACT.md)).
- Adoptions (Phase 5): applications, team review, handover and email notices
  ([`docs/technical/API_ADOPTIONS_CONTRACT.md`](docs/technical/API_ADOPTIONS_CONTRACT.md)). Follow-ups are not implemented yet.
- Grant platform administration: `bun run --filter @wasiyuq/api admin:grant -- user@example.com`.
- In development, emails (verification, reset, invitations, security notices) are delivered over SMTP to Mailpit
  (`MAIL_TRANSPORT=smtp`); `MAIL_TRANSPORT=console` prints them instead. Production requires a real SMTP provider and
  refuses to start without one (see `docs/technical/EMAIL_DELIVERY.md` and `docs/technical/PRODUCTION_READINESS.md`).
- Phase 3.1 hardening: bounded, compatible password hashing; enumeration-safe sign-up; dependency audit with no
  critical advisories (see `docs/technical/AUTHENTICATION_SECURITY.md`).
- See `docs/development/LEGACY_CLEANUP_LOG.md` for cleanup record and risks.
