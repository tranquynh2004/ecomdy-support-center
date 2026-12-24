# 0005-host-only-cookies-and-origin-allowlist: Host-only __Host- cookies, SameSite=Lax, Origin allowlist

Status: Accepted (2026-12-23)

## Context
Web apps and the API share a registrable domain but are different origins. SameSite=Lax does not stop CSRF from sibling subdomains.

## Decision
Session cookies are __Host-, Secure, HttpOnly, Lax, no Domain. State-changing requests require an allowlisted Origin, X-Requested-With and application/json. Preview uses same-origin rewrites. Partner-owned domains need a same-origin proxy, never SameSite=None.

## Consequences
Strong cookie scoping. Server components of the web apps cannot read the session (see ADR 0006). See API_CONTRACTS.md section 6.5.
