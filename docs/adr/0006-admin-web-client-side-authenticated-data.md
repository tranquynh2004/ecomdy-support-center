# 0006-admin-web-client-side-authenticated-data: admin-web fetches authenticated data on the client only

Status: Accepted (2026-12-23)

## Context
The session cookie belongs to the API host, so Next.js servers never receive it in production.

## Decision
Server Components in admin-web do not fetch authenticated data. Pages use a client shell that checks /auth/me and loads data with TanStack Query. customer-web may server-render public content only.

## Consequences
Same behaviour in every environment. Slightly slower first paint for admin, acceptable for an internal tool.
