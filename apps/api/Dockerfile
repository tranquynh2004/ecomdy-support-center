# syntax=docker/dockerfile:1.7
# Build context is the REPOSITORY ROOT:  docker build -f apps/api/Dockerfile .
ARG NODE_VERSION=24
FROM node:${NODE_VERSION}-alpine AS base
ARG PNPM_VERSION=10.34.10
RUN npm install --global pnpm@${PNPM_VERSION} turbo@2 --no-audit --no-fund
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH
WORKDIR /app

# 1) Keep only what api needs (manifests + sources).
FROM base AS pruner
COPY . .
RUN turbo prune api --docker

# 2) Install and build.
FROM base AS build
COPY --from=pruner /app/out/json/ .
COPY --from=pruner /app/out/pnpm-lock.yaml ./pnpm-lock.yaml
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store pnpm install --frozen-lockfile
COPY --from=pruner /app/out/full/ .
RUN turbo run build --filter=api...
# Standalone production folder (prod dependencies + built workspace packages).
RUN pnpm --filter=api --prod --legacy deploy /out

# 3) Runtime image.
FROM node:${NODE_VERSION}-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build --chown=node:node /out ./
USER node
ENV API_PORT=4000
EXPOSE 4000
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:4000/health >/dev/null || exit 1
CMD ["node", "dist/main.js"]
