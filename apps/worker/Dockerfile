# syntax=docker/dockerfile:1.7
# Build context is the REPOSITORY ROOT:  docker build -f apps/worker/Dockerfile .
ARG NODE_VERSION=24
FROM node:${NODE_VERSION}-alpine AS base
ARG PNPM_VERSION=10.34.10
RUN npm install --global pnpm@${PNPM_VERSION} turbo@2 --no-audit --no-fund
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH
WORKDIR /app

# 1) Keep only what worker needs (manifests + sources).
FROM base AS pruner
COPY . .
RUN turbo prune worker --docker

# 2) Install and build.
FROM base AS build
COPY --from=pruner /app/out/json/ .
COPY --from=pruner /app/out/pnpm-lock.yaml ./pnpm-lock.yaml
# No BuildKit cache mount here: Railway only accepts cache-mount ids of the form s/<service-id>-..., and a
# plain install builds the same way on GitHub Actions, Railway or a laptop.
RUN pnpm install --frozen-lockfile
COPY --from=pruner /app/out/full/ .
RUN turbo run build --filter=worker...
# Standalone production folder (prod dependencies + built workspace packages).
RUN pnpm --filter=worker --prod --legacy deploy /out

# 3) Runtime image.
FROM node:${NODE_VERSION}-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build --chown=node:node /out ./
USER node
ENV WORKER_HEARTBEAT_FILE=/tmp/ecomdy-worker-alive
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "const s=require('fs').statSync(process.env.WORKER_HEARTBEAT_FILE);process.exit(Date.now()-s.mtimeMs<30000?0:1)"
CMD ["node", "dist/main.js"]
