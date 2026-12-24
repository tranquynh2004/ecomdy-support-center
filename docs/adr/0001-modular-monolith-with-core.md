# 0001-modular-monolith-with-core: Modular monolith with a shared core package

Status: Accepted (2026-12-23)

## Context
Two runtimes (api, worker) must execute the same business rules. AI agents write most code, so boundaries must be mechanical.

## Decision
One codebase. Business modules live in packages/core; apps/api and apps/worker are thin shells wired in src/bootstrap. The import matrix is enforced by dependency-cruiser, pnpm strict dependencies and ESLint.

## Consequences
A rule exists in one place. Modules can be extracted later. Cost: one extra package, and a discipline that controllers never hold logic.
