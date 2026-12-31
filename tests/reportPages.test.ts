// functions/api/report.ts: the Cloudflare Pages Function for POST /api/report, adapting a Pages Request and env to
// server/report.ts's handler and GitHub. Fixed answers, headers, the shared rate limit, and no token or player text
// in any log.
import { afterEach, describe, expect, test, vi } from 'vitest';
import * as reportPages from '../functions/api/report.ts';
import { MAX_BODY } from '../server/report.ts';

const KEY = 'ghp_SECRETSECRET0123456789';
const TEXT = "Nature's Peace keeps growing my life\nSecond line";

function webp(size = 64) {
  const bytes = new Uint8Array(size);
  bytes.set(new TextEncoder().encode('RIFF'), 0);
  bytes.set(new TextEncoder().encode('WEBPVP8 '), 8);
  return bytes;
}
const base64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));

const goodReport = () => ({
  v: 1,
  kind: 'bug',
  text: TEXT,
  contact: '@player_1',
  build: '20261017.14 · 82066fb',
  lang: 'en',
  platform: 'web',
  context: { run: 'druid, normal, Act II, 12:30, level 24' },
  screenshot: base64(webp()),
});

function mockGitHub(overrides: { label?: () => Response; create?: () => Response; put?: () => Response } = {}) {
  const calls: { url: string; init: RequestInit; body: Record<string, any> | null }[] = [];
  const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
  let branchExists = false;
  const fetcher = vi.fn(async (url: string | URL | Request, init: RequestInit = {}) => {
    const u = String(url);
    const method = (init.method ?? 'GET').toUpperCase();
    const body = typeof init.body === 'string' ? JSON.parse(init.body) : null;
    calls.push({ url: u, init, body });
    if (u.endsWith('/git/ref/heads/report-assets')) {
      return branchExists ? json({ ref: 'refs/heads/report-assets' }) : json({ message: 'Not Found' }, 404);
    }
    if (u.endsWith('/git/ref/heads/main')) return json({ object: { sha: 'base-sha' } });
    if (u.endsWith('/git/refs') && method === 'POST') {
      branchExists = true;
      return json({ ref: body?.ref }, 201);
    }
    if (u.includes('/contents/') && method === 'PUT') return overrides.put?.() ?? json({}, 201);
    if (u.endsWith('/labels') && method === 'POST') return overrides.label?.() ?? json({ name: body?.name }, 201);
    if (u.endsWith('/issues') && method === 'POST') return overrides.create?.() ?? json({ number: 1 }, 201);
    return new Response('?', { status: 400 });
  });
  return { fetcher: fetcher as unknown as typeof fetch, calls, mock: fetcher };
}

function reportRequest(address: string | null, body: unknown = goodReport(), extra: Record<string, string> = {}) {
  const headers: Record<string, string> = { 'Content-Type': 'application/json', ...extra };
  if (address !== null) headers['CF-Connecting-IP'] = address;
  return new Request('https://d2s.smurfiez.com/api/report', { method: 'POST', headers, body: JSON.stringify(body) });
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('the Pages Function', () => {
  test('files a good report in GitHub Issues and answers the fixed JSON', async () => {
    const github = mockGitHub();
    vi.stubGlobal('fetch', github.fetcher);
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const res = await reportPages.onRequestPost({ request: reportRequest('203.0.113.7'), env: { GITHUB_REPORT_TOKEN: KEY } });
    expect(res.status).toBe(202);
    expect(await res.text()).toBe('{"ok":true}');
    expect(res.headers.get('Content-Type')).toBe('application/json; charset=utf-8');
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff');
    const issues = github.calls.filter((c) => c.url.endsWith('/issues'));
    expect(issues).toHaveLength(1);
    expect(issues[0].body).toMatchObject({ title: "[Bug] Nature's Peace keeps growing my life", labels: ['bug'] });
    const logged = log.mock.calls.map((c) => c.join(' ')).join('\n');
    expect(logged).not.toContain(KEY);
    expect(logged).not.toMatch(/Nature|player_1/);
  });

  test('a missing token answers 500 internal without any outbound fetch, naming only the variable', async () => {
    const fetcher = vi.fn();
    vi.stubGlobal('fetch', fetcher);
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = await reportPages.onRequestPost({ request: reportRequest('203.0.113.8'), env: {} });
    expect(res.status).toBe(500);
    expect(await res.text()).toBe('{"error":"internal"}');
    expect(fetcher).not.toHaveBeenCalled();
    const logged = error.mock.calls.map((c) => c.join(' ')).join('\n');
    expect(logged).toContain('GITHUB_REPORT_TOKEN');
    expect(logged).not.toContain(KEY);
  });

  test('refuses another Origin before any GitHub call', async () => {
    const github = mockGitHub();
    vi.stubGlobal('fetch', github.fetcher);
    const res = await reportPages.onRequestPost({
      request: reportRequest('203.0.113.9', goodReport(), { Origin: 'https://evil.example' }),
      env: { GITHUB_REPORT_TOKEN: KEY },
    });
    expect(res.status).toBe(403);
    expect(await res.text()).toBe('{"error":"origin"}');
    expect(github.calls).toHaveLength(0);
  });

  test('five reports an hour from one address, then a sixth is 429 with Retry-After', async () => {
    vi.stubGlobal('fetch', mockGitHub().fetcher);
    vi.spyOn(console, 'log').mockImplementation(() => {});
    for (let i = 0; i < 5; i++) {
      const res = await reportPages.onRequestPost({ request: reportRequest('198.51.100.42'), env: { GITHUB_REPORT_TOKEN: KEY } });
      expect(res.status).toBe(202);
    }
    const limited = await reportPages.onRequestPost({ request: reportRequest('198.51.100.42'), env: { GITHUB_REPORT_TOKEN: KEY } });
    expect(limited.status).toBe(429);
    expect(limited.headers.get('Retry-After')).toBe('3600');
    expect(await limited.text()).toBe('{"error":"rate_limited"}');
  });

  test('without CF-Connecting-IP the report still processes, with the address as unknown', async () => {
    vi.stubGlobal('fetch', mockGitHub().fetcher);
    vi.spyOn(console, 'log').mockImplementation(() => {});
    for (let i = 0; i < 5; i++) {
      const res = await reportPages.onRequestPost({ request: reportRequest(null), env: { GITHUB_REPORT_TOKEN: KEY } });
      expect(res.status).toBe(202);
    }
    // All headerless requests share the one "unknown" bucket.
    const limited = await reportPages.onRequestPost({ request: reportRequest(null), env: { GITHUB_REPORT_TOKEN: KEY } });
    expect(limited.status).toBe(429);
  });

  test('a body over MAX_BODY streamed through the adapter is 413 too_large without posting to GitHub', async () => {
    const github = mockGitHub();
    vi.stubGlobal('fetch', github.fetcher);
    const chunk = new Uint8Array(64 * 1024).fill(0x20);
    const total = Math.ceil(MAX_BODY / chunk.length) + 5;
    let pulls = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (pulls >= total) {
          controller.close();
          return;
        }
        pulls++;
        controller.enqueue(chunk);
      },
    });
    const request = new Request('https://d2s.smurfiez.com/api/report', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '192.0.2.55' },
      body: stream,
      duplex: 'half',
    } as RequestInit);
    const res = await reportPages.onRequestPost({ request, env: { GITHUB_REPORT_TOKEN: KEY } });
    expect(res.status).toBe(413);
    expect(await res.text()).toBe('{"error":"too_large"}');
    expect(github.calls).toHaveLength(0);
    // It stopped reading at the cap, not at the end of the stream.
    expect(pulls).toBeLessThan(total);
  });

  test('missing JSON Content-Type is 415; only POST is exported and the query string is not part of the path', async () => {
    expect(Object.keys(reportPages)).toEqual(['onRequestPost']);
    const github = mockGitHub();
    vi.stubGlobal('fetch', github.fetcher);
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const noType = new Request('https://d2s.smurfiez.com/api/report', {
      method: 'POST',
      headers: { 'CF-Connecting-IP': '192.0.2.56' },
      body: JSON.stringify(goodReport()),
    });
    const refused = await reportPages.onRequestPost({ request: noType, env: { GITHUB_REPORT_TOKEN: KEY } });
    expect(refused.status).toBe(415);
    expect(await refused.text()).toBe('{"error":"content_type"}');

    const withQuery = new Request('https://d2s.smurfiez.com/api/report?x=1', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '192.0.2.57' },
      body: JSON.stringify(goodReport()),
    });
    const ok = await reportPages.onRequestPost({ request: withQuery, env: { GITHUB_REPORT_TOKEN: KEY } });
    expect(ok.status).toBe(202);
    expect(github.calls.some((c) => c.url.endsWith('/issues'))).toBe(true);
  });
});
