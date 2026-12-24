#!/usr/bin/env bash
set -euo pipefail
corepack enable || npm install --global pnpm@10.34.10
pnpm install
node scripts/ensure-env.mjs
echo "Ready. Run: pnpm dev"
