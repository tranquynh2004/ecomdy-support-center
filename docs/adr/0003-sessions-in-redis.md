# 0003-sessions-in-redis: Opaque sessions stored in Redis

Status: Accepted (2026-12-23)

## Context
Admin sessions must be revocable immediately (offboarding, role change).

## Decision
The cookie holds a random 256-bit id; Redis stores sha256(id) -> principal with idle and absolute expiry, plus an index per agent.

## Consequences
Instant revocation. Redis loss logs everyone out (no business data is lost). No JWT in cookies.
