# 0007-email-otp-local-staff-auth: Local email and OTP authentication for staff

Status: Accepted (2026-12-29)

## Context

The leader approved email plus OTP for staff authentication only when `APP_ENV=local`, with staff identities and roles supplied by seed data. The current authentication contract describes Lark, and INV-1 requires the Lark approval flow outside local. This ADR is a local-only exception and does not change INV-1 elsewhere.

The requested pilot is local-only. It requires OTP configuration to remain server-side, generic responses for unknown emails, expiring single-use challenges, bounded failed attempts, rate limiting, and auditing. It also requires `/me` and logout to use the host-only session-cookie and Origin/CSRF protections in ADR-0005.

## Decision

- Add `POST /auth/email-otp/challenges`, `POST /auth/email-otp/verify`, `GET /auth/me`, and `POST /auth/logout`. The email OTP routes only issue sessions when local OTP auth is enabled in local; OTP routes return not-found elsewhere.
- Resolve staff identity and permissions from seeded records. Do not create a session unless the email matches a seeded active staff identity and the OTP challenge is valid.
- Return indistinguishable responses for known and unknown emails. Never log the OTP, session identifier, cookie, or unmasked email.
- Store challenge state in Redis for five minutes. Consume a challenge atomically on success or the fifth incorrect attempt. Limit challenge creation and verification to ten requests per client IP per five minutes; fail closed if auth rate limiting is unavailable.
- Store seeded identities in `staff_users` with a unique email index created by a new idempotent migration.
- Use an opaque, revocable session with a 30-minute idle TTL and 12-hour absolute TTL, plus the agent session index. Redis Lua scripts perform challenge consumption, session creation, activation, expiry refresh, and revocation atomically.
- Reuse the existing `keys.session()` builder with domain-separated SHA-256 identifiers for challenge and session records; do not write Redis key strings directly.
- Keep the OTP in `LOCAL_STAFF_OTP`; use `LOCAL_EMAIL_OTP_AUTH_ENABLED=false` by default. Reject startup if OTP auth is enabled outside local or the local OTP is not six digits.
- Use the session cookie name formed from `COOKIE_PREFIX` plus `ecomdy_session`, with HttpOnly, SameSite=Lax, Path=/, no Domain, and Secure when configured. Mutations continue to require an allowlisted Origin, `X-Requested-With: ecomdy`, and JSON content type.
- Seed `admin@ecomdy.local` as `ADMIN` and `agent@ecomdy.local` as `AGENT`, both active Ecomdy staff users.
- Audit successful authentication and logout with the established request/correlation identifiers.

## Consequences

This is a local-only deviation from INV-1. Environments other than local keep the Lark-only rule. Email OTP is a shared local code and is not delivered by email; it must not be enabled in deployed environments.

## Open questions

- None for this local-only implementation. Email delivery and any change to INV-1 outside local require a separate decision and ADR.
