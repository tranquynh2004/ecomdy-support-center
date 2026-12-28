import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getArticle, listArticles, searchArticles } from '../../lib/help-api';
import { headingsOf, Markdown } from './markdown';

const html = (text: string) => renderToStaticMarkup(<Markdown text={text} />);

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const summary = (id: string) => ({
  id,
  slug: id,
  title: id,
  summary: id,
  category: { slug: 'payments', name: 'Payments' },
  updatedAt: '2026-12-01T00:00:00.000Z',
  change: null,
});

describe('markdown', () => {
  it('renders headings, lists and bold text', () => {
    const out = html('## While you **wait**\n\n- one\n- two\n\n1. first');
    expect(out).toContain('<h2 id="while-you-wait">While you <strong>wait</strong></h2>');
    expect(out).toContain('<ul><li>one</li><li>two</li></ul>');
    expect(out).toContain('<ol><li>first</li></ol>');
  });

  it('escapes HTML', () => {
    expect(html('<img src=x onerror=alert(1)>')).toContain('&lt;img');
  });

  it('renders known figures and ignores unknown or remote images', () => {
    expect(html('![Specs](figure:video-specs "Caption")')).toContain('aria-label="Specs"');
    expect(html('![x](figure:constructor)')).toBe('');
    expect(html('![x](https://evil.example/a.png)')).toBe('');
    expect(html('![x](javascript:void)')).toBe('');
  });

  it('lists headings', () => {
    expect(headingsOf('## A b\ntext')).toEqual([{ id: 'a-b', label: 'A b' }]);
  });
});

describe('help api', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  const stub = (...responses: Response[]) => {
    vi.stubEnv('API_PROXY_TARGET', 'http://api.test/');
    const fetchMock = vi.fn();
    responses.forEach((response) => fetchMock.mockResolvedValueOnce(response));
    vi.stubGlobal('fetch', fetchMock);
    return fetchMock;
  };

  it('follows cursors with cached, anonymous requests', async () => {
    const fetchMock = stub(
      json({ data: [summary('a')], meta: { nextCursor: 'MQ', hasMore: true } }),
      json({ data: [summary('b')], meta: { nextCursor: null, hasMore: false } }),
    );
    expect((await listArticles()).map((item) => item.id)).toEqual(['a', 'b']);
    expect(fetchMock.mock.calls[0]![0]).toBe(
      'http://localhost:4000/api/v1/public/help/articles?limit=100&sort=order',
    );
    expect(fetchMock.mock.calls[0]![1]).toMatchObject({
      credentials: 'omit',
      next: { revalidate: 300 },
    });
  });

  it('uses the search route', async () => {
    const fetchMock = stub(json({ data: [], meta: { nextCursor: null, hasMore: false } }));
    await searchArticles('top up');
    expect(fetchMock.mock.calls[0]![0]).toContain('/public/help/search?q=top+up');
  });

  it('maps 404 and invalid slugs to null, and rejects contract violations', async () => {
    const fetchMock = stub(
      json({ error: { code: 'NOT_FOUND', message: 'x', requestId: 'r' } }, 404),
      json({ data: { id: 1 } }),
    );
    expect(await getArticle('missing')).toBeNull();
    expect(await getArticle('../secret')).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await expect(getArticle('broken')).rejects.toThrow();
  });
});
