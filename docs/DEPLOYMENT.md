# Deployment

Web apps deploy to **Vercel** (one project each). `api` and `worker` ship as **container images** to GHCR. The container host is provisional (Railway or a VPS): the workflow builds and pushes images and records a GitHub Deployment, but **no host adapter exists yet** (see "Host adapters").

## Environments

| App | Environments | Trigger |
|---|---|---|
| admin-web | Vercel `Preview` (per PR), `Production` | Vercel Git integration |
| customer-web | Vercel `Preview` (per PR), `Production` | Vercel Git integration |
| api | GitHub Environments `api-staging`, `api-production` | `deploy-backend.yml` |
| worker | GitHub Environments `worker-staging`, `worker-production` | `deploy-backend.yml` |

Push to `main` deploys **staging** for the apps whose code changed. Production is a manual run (Actions -> Deploy backend -> Run workflow -> environment `production`) and stops at the Environment's required reviewers. To roll back, run the workflow from an older commit (the image is rebuilt from that ref).

## GitHub setup

1. **Environments**: create the four backend environments above. On `api-production` and `worker-production` add required reviewers and restrict deployment to `main`.
2. **Variables per environment**: `DEPLOY_TARGET` (empty for now), `API_PUBLIC_URL` (api only, shown on the deployment).
3. **Branch protection on `main`**: require the `ci-ok` check (it aggregates every CI job; skipped jobs count as success), require a pull request, require Code Owners review (edit `.github/CODEOWNERS` first).
4. Optional Turborepo remote cache: repository variable `TURBO_TEAM`, secret `TURBO_TOKEN`.
5. GitHub Deployments for the web apps come from Vercel's GitHub integration. For api/worker, GitHub creates the Deployment and its status automatically because the job references an `environment`.

## Vercel setup (do this once per web app)

1. Import the repository twice: project `admin-web` with **Root Directory** `apps/admin-web`; project `customer-web` with `apps/customer-web`.
2. Keep **Include source files outside of the Root Directory** enabled (workspace packages live in `packages/`). Framework: Next.js. pnpm is detected from `packageManager`.
3. **Ignored Build Step** is already set in each app's `vercel.json` (`npx turbo-ignore`): a project builds only when that app or a package it depends on changed.
4. Production branch: `main`. Turn on Deployment Protection for Preview.
5. Environment variables, per environment:

| Variable | Preview | Production |
|---|---|---|
| `NEXT_PUBLIC_API_BASE_URL` | `/api/v1` | `https://api.example.com/api/v1` |
| `API_PROXY_TARGET` | `https://api-staging.example.com` | (leave empty) |

   Preview proxies `/api/*` to the staging API so the `__Host-` cookie stays first-party. Production calls the API origin directly. Details and the cookie review: `API_CONTRACTS.md` section 6.5.
6. Staging API `CORS_ORIGINS` must list the Preview URL pattern, e.g. `https://admin-web-git-*-<team>.vercel.app` (a wildcard is accepted only outside production).
7. Domains: `help.example.com`, `admin.example.com`, `api.example.com` must share one registrable domain.

## API and worker configuration

Set these in the container host for each environment (values from `.env.example`, all validated at boot; the process refuses to start on a bad value):

`APP_ENV=staging|production`, `MONGODB_URI`, `MONGODB_DB`, `REDIS_URL`, `CORS_ORIGINS` (exact origins in production), `COOKIE_PREFIX=__Host-`, `COOKIE_SECURE=true`, `TRUST_PROXY_HOPS` (number of proxies in front), `LOG_LEVEL`, `API_PORT` (api), `WORKER_HEARTBEAT_FILE` (worker, default is fine).

- **MongoDB** must be a replica set (transactions, outbox). Use a managed service (Atlas suggested), one cluster or database per environment, backups on.
- **Redis** must use `maxmemory-policy noeviction` (BullMQ). One instance per environment.
- **Migrations** run before the new version takes traffic. Inside the api image: `node node_modules/@ecomdy/database/dist/migrate/cli.js` (reads the same env vars). Configure it as the host's pre-deploy/release command. Migrations are forward-only and idempotent.
- **Healthchecks**: api `GET /health` (liveness) and `GET /ready` (Mongo + Redis, returns 503 when degraded). The worker exposes no port; its image checks a heartbeat file.
- The worker service needs **no public domain**.

## Host adapters (not written yet)

The last step of `deploy-backend.yml` fails fast when `DEPLOY_TARGET` is set but has no adapter, and only prints a notice when it is empty. Add an adapter when the host is chosen. Outline, to be verified against the host's current documentation before use:

- **Railway**: create two services (api, worker). Either deploy from the GHCR image or build from the repo Dockerfile (`apps/api/Dockerfile`, build context = repo root). Set the variables above, the pre-deploy command above, health check path `/health`, and no public domain on the worker.
- **VPS**: `docker login ghcr.io`, then `docker compose pull && docker compose run --rm api <migrate command> && docker compose up -d` over SSH, with a reverse proxy (Caddy or nginx) terminating TLS and with response buffering disabled for SSE.

## First deploy checklist

- [ ] DNS for the three domains; TLS working
- [ ] MongoDB replica set reachable from the host; Redis `noeviction`
- [ ] Environments, variables and secrets created; production reviewers set
- [ ] `ci-ok` required on `main`
- [ ] Staging: `/ready` returns `ok`; migration history present in `_migrations`
- [ ] Vercel Preview opens and `/api/v1/...` reaches staging through the rewrite
- [ ] A bootstrap admin plan exists (ARCHITECTURE.md Q8)

## Known gaps

No host adapter; no auth or business modules yet; no remote Turbo cache by default; GitHub Actions are pinned to major tags (pin to commit SHAs before production).
