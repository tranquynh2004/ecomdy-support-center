# 0002-mongodb-official-driver: MongoDB with the official driver and Zod

Status: Accepted (2026-12-23)

## Context
The company chose MongoDB. Prisma for MongoDB has no migrations and limited transaction support. Mongoose adds hidden behaviour.

## Decision
Use the official mongodb driver. Document shapes are Zod schemas in packages/database; API shapes are separate Zod schemas in packages/contracts. Indexes are declared per module and applied only through versioned migrations (own runner with a lock). MongoDB always runs as a replica set.

## Consequences
No RLS: partner scope is enforced in repositories and tested (INV-3). More code than an ORM, but explicit indexes and transactions.
