/**
 * Browser origin allowlist used for CORS and the CSRF Origin check.
 * A pattern is an exact origin, or an origin whose host contains `*`.
 * `*` matches one or more characters of [a-z0-9-] only (never a dot, slash or colon),
 * so `https://admin-*-team.vercel.app` cannot match `https://admin-x.evil.com/-team.vercel.app`.
 */
export interface OriginAllowlist {
  readonly patterns: readonly string[];
  matches(origin: string | undefined): boolean;
}

const WILDCARD = /\*/g;
const escapeRegExp = (value: string) => value.replace(/[.+?^${}()|[\]\\]/g, '\\$&');

export function compileOriginAllowlist(
  patterns: readonly string[],
  options: { allowWildcards: boolean },
): OriginAllowlist {
  const cleaned = patterns.map((pattern) => pattern.trim()).filter(Boolean);
  const compiled = cleaned.map((pattern) => {
    let url: URL;
    try {
      url = new URL(pattern.replace(WILDCARD, 'x'));
    } catch {
      throw new Error(`Invalid origin pattern: ${pattern}`);
    }
    if (url.pathname !== '/' || url.search || url.hash) {
      throw new Error(`Origin pattern must not contain a path, query or fragment: ${pattern}`);
    }
    if (pattern.includes('*')) {
      if (!options.allowWildcards)
        throw new Error(`Wildcard origins are not allowed here: ${pattern}`);
      const host = new URL(pattern.replace(WILDCARD, 'x')).host;
      if (!/^[a-z0-9.*-]+(:\d+)?$/.test(host) || !pattern.startsWith('https://')) {
        throw new Error(
          `Wildcard origins must be https and use only letters, digits, "-" and ".": ${pattern}`,
        );
      }
      if (/^https:\/\/\*/.test(pattern) && !pattern.slice(8).includes('.')) {
        throw new Error(`Wildcard origin is too broad: ${pattern}`);
      }
      const source = escapeRegExp(pattern)
        .replace(/\\\*/g, '[a-z0-9-]+')
        .replace(/\*/g, '[a-z0-9-]+');
      return new RegExp(`^${source}$`);
    }
    return pattern.replace(/\/$/, '');
  });

  return {
    patterns: cleaned,
    matches(origin) {
      if (!origin) return false;
      return compiled.some((entry) =>
        typeof entry === 'string' ? entry === origin : entry.test(origin),
      );
    },
  };
}

export function parseOriginList(value: string | undefined): string[] {
  return (value ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}
