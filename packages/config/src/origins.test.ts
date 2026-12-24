import { describe, expect, it } from 'vitest';
import { compileOriginAllowlist } from './origins';

const allow = (patterns: string[], allowWildcards = true) =>
  compileOriginAllowlist(patterns, { allowWildcards });

describe('compileOriginAllowlist', () => {
  it('matches exact origins only', () => {
    const list = allow(['https://admin.example.com']);
    expect(list.matches('https://admin.example.com')).toBe(true);
    expect(list.matches('https://admin.example.com.evil.com')).toBe(false);
    expect(list.matches('http://admin.example.com')).toBe(false);
    expect(list.matches(undefined)).toBe(false);
  });

  it('matches a wildcard inside one host label', () => {
    const list = allow(['https://admin-web-git-*-myteam.vercel.app']);
    expect(list.matches('https://admin-web-git-feature-x-myteam.vercel.app')).toBe(true);
    expect(list.matches('https://admin-web-git-a.b-myteam.vercel.app')).toBe(false);
    expect(list.matches('https://admin-web-git--myteam.vercel.app')).toBe(false);
    expect(list.matches('https://admin-web-git-x-myteam.vercel.app.evil.com')).toBe(false);
    expect(list.matches('https://evil.com/admin-web-git-x-myteam.vercel.app')).toBe(false);
  });

  it('rejects wildcards when not allowed (production)', () => {
    expect(() => allow(['https://*-team.vercel.app'], false)).toThrow(/not allowed/);
  });

  it('rejects overly broad or unsafe patterns', () => {
    expect(() => allow(['https://*'])).toThrow();
    expect(() => allow(['http://*.example.com'])).toThrow(/https/);
    expect(() => allow(['https://example.com/path'])).toThrow(/path/);
  });
});
