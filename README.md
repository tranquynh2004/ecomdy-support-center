# Ecomdy Support Center

Monorepo (pnpm + Turborepo): Help Center and chat for customers, an admin portal for Ecomdy staff and partners, one API, one background worker.

| Path | What | Runs on |
|---|---|---|
| `apps/customer-web` | Next.js. Help Center and customer chat (`/help`) | Vercel |
| `apps/admin-web` | Next.js. Admin portal | Vercel |
| `apps/api` | NestJS HTTP API (thin shell over `@ecomdy/core`) | Container |
| `apps/worker` | Background process (outbox relay, AI agent, notifications, SLA) | Container |
| `packages/core` | Business modules shared by api and worker | library |
| `packages/contracts` | Zod schemas, DTOs, enums, error codes | library |
| `packages/database` | MongoDB client, indexes, migrations, seed | library |
| `packages/redis` | Redis client, key namespace, lock, idempotency | library |
| `packages/ui` | Design tokens and shared components | library |
| `packages/config` | ESLint, TSConfig, env validation, origin allowlist | library |

## Start

Requirements: Node 24 (`.nvmrc`), pnpm 10 (`corepack enable`), Docker.

```bash
pnpm install
pnpm dev        # creates .env, starts MongoDB (replica set) + Redis, runs migrations, starts every app
```

Or open the folder in VS Code and choose **Reopen in Container**: it installs packages and provides MongoDB and Redis; then run `pnpm dev`.

| URL | App |
|---|---|
| http://localhost:3000/help | customer-web |
| http://localhost:3001 | admin-web |
| http://localhost:4000/health, `/ready` | api |

## Checks (the same ones CI runs)

```bash
pnpm lint && pnpm typecheck && pnpm test && pnpm boundaries && pnpm format:check && pnpm build
```

## Read before changing anything

1. [CLAUDE.md](CLAUDE.md): rules, import matrix, business invariants (INV-1..10)
2. [ARCHITECTURE.md](ARCHITECTURE.md): design, Lark login, chat, outbox, webhooks, Redis namespace
3. [API_CONTRACTS.md](API_CONTRACTS.md): endpoints, errors, cookies, CORS/CSRF
4. [MIGRATION_PULL.md](MIGRATION_PULL.md): pulling UI from the Kelly prototype
5. [REVIEW_CHECKLIST.md](REVIEW_CHECKLIST.md): how pull requests are reviewed
6. [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md), [docs/adr/](docs/adr/)
