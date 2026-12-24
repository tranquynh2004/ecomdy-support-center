# 0004-outbox-polling-with-claim: Outbox relay: polling with atomic claim and lease

Status: Accepted (2026-12-23)

## Context
State changes and events must not diverge; several workers run in parallel; MongoDB has no SKIP LOCKED.

## Decision
Write data and outbox_events in one transaction. Workers claim with findOneAndUpdate (PENDING, or CLAIMED with an expired lease), publish to BullMQ with jobId = event id, then mark PUBLISHED. Failures back off and end as DEAD. A change stream may later be used only as a wake-up signal.

## Consequences
At-least-once, unordered delivery: every consumer is idempotent. A few seconds of latency. Survives worker crashes through lease expiry.
