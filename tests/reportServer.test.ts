// POST /api/report (HOR-510, server/report.ts) against a mocked GitHub API: what a good report files, and everything the
// open internet could send instead. Strict fields, the size caps, no markdown, HTML or mention reaching the issue, the
// rate limit per address (kept hashed), fixed answers that echo nothing, and the token in no answer and no log line.
import { describe, expect, test, vi } from 'vitest';
import {
  cleanText,
  fenced,
  GitHub,
  GLOBAL_LIMIT,
  issueBody,
  issueTitle,
  KIND_LABELS,
  LIMITS,
  MAX_BODY,
  RATE_LIMIT,
  RateLimit,
  readConfig,
  reportHandler,
  validateReport,
  type ReportRequest,
  type ValidReport,
} from '../server/report.ts';

const KEY = 'ghp_SECRETSECRET0123456789';
const config = readConfig({ GITHUB_REPORT_TOKEN: KEY });

/** A WebP's first bytes and some more: what the game's canvas.toBlob('image/webp') starts with. */
function webp(size = 64) {
  const bytes = new Uint8Array(size);
  bytes.set(new TextEncoder().encode('RIFF'), 0);
  bytes.set(new TextEncoder().encode('WEBPVP8 '), 8);
  return bytes;
}
const base64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const bigBase64 = (bytes: Uint8Array) => {
  let out = '';
  for (let i = 0; i < bytes.length; i += 0x8000) out += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(out);
};

const good = () => ({
  v: 1,
  kind: 'bug',
  text: "Nature's Peace keeps growing my life\nSecond line",
  contact: '@player_1',
  build: '20261017.14 · 82066fb',
  lang: 'en',
  platform: 'web',
  context: { run: 'druid, normal, Act II, 12:30, level 24', diagnostics: 'D2 Survivors diagnostics\nNo errors or warnings.' },
  screenshot: base64(webp()),
});

interface GitHubOverride {
  ref?: () => Response;
  mainRef?: () => Response;
  branchCreate?: () => Response;
  put?: () => Response;
  label?: () => Response;
  create?: () => Response;
}

/** A GitHub API that answers each call the GitHub client makes, keeping what it was sent. */
function mockGitHub(overrides: GitHubOverride = {}) {
  const calls: { url: string; init: RequestInit; body: Record<string, any> | null }[] = [];
  const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
  let branchExists = false;
  const fetcher = vi.fn(async (url: string | URL | Request, init: RequestInit = {}) => {
    const u = String(url);
    const method = (init.method ?? 'GET').toUpperCase();
    const body = typeof init.body === 'string' ? JSON.parse(init.body) : null;
    calls.push({ url: u, init, body });
    if (u.endsWith('/git/ref/heads/report-assets')) {
      if (overrides.ref) return overrides.ref();
      return branchExists ? json({ ref: 'refs/heads/report-assets', object: { sha: 'assets-sha' } }) : json({ message: 'Not Found' }, 404);
    }
    if (u.endsWith('/git/ref/heads/main')) return overrides.mainRef?.() ?? json({ object: { sha: 'base-sha' } });
    if (u.endsWith('/git/refs') && method === 'POST') {
      branchExists = true;
      return overrides.branchCreate?.() ?? json({ ref: body?.ref }, 201);
    }
    if (u.includes('/contents/') && method === 'PUT') return overrides.put?.() ?? json({}, 201);
    if (u.endsWith('/labels') && method === 'POST') return overrides.label?.() ?? json({ name: body?.name }, 201);
    if (u.endsWith('/issues') && method === 'POST') return overrides.create?.() ?? json({ number: 1 }, 201);
    return new Response('?', { status: 400 });
  });
  return { fetcher: fetcher as unknown as typeof fetch, calls, mock: fetcher };
}

async function* chunks(...parts: (string | Uint8Array)[]) {
  for (const part of parts) yield typeof part === 'string' ? new TextEncoder().encode(part) : part;
}

function request(body: unknown, extra: Partial<ReportRequest> & { headers?: ReportRequest['headers'] } = {}): ReportRequest {
  const text = typeof body === 'string' ? body : JSON.stringify(body);
  return {
    method: 'POST',
    path: '/api/report',
    address: '203.0.113.7',
    body: chunks(text),
    ...extra,
    headers: { contentType: 'application/json', origin: 'https://d2s.smurfiez.com', fetchSite: 'same-origin', ...extra.headers },
  };
}

function setup(github = mockGitHub(), now = { t: 1_000_000 }) {
  const logs: string[] = [];
  const handle = reportHandler(config, { fetch: github.fetcher, now: () => now.t, log: (line) => logs.push(line) });
  return { handle, logs, github, now };
}

const FIXED_ANSWER = /^\{"(ok":true|error":"[a-z_]+")\}$/;
const issueBodyOf = (github: ReturnType<typeof mockGitHub>) => github.calls.find((c) => c.url.endsWith('/issues'))!.body! as { title: string; body: string; labels: string[] };
const RAW_URL = /https:\/\/raw\.githubusercontent\.com\/smurfiez\/d2-survivors-web\/report-assets\/report-assets\/\d{4}-\d{2}\/[0-9a-f-]{36}\.webp/;

describe('the GitHub client', () => {
  test('calls fetch detached with a User-Agent: the Workers runtime rejects a receiver', async () => {
    const receivers: unknown[] = [];
    let sent: HeadersInit | undefined;
    const wrapped = function (this: unknown, _url: string | URL | Request, init: RequestInit = {}) {
      receivers.push(this);
      sent = init.headers;
      return Promise.resolve(new Response(JSON.stringify({ number: 7 }), { status: 201, headers: { 'Content-Type': 'application/json' } }));
    };
    const github = new GitHub(config, wrapped as unknown as typeof fetch);
    expect(await github.create('title', 'body', ['bug'])).toBe(7);
    expect(receivers).toEqual([undefined]);
    expect((sent as Record<string, string>)['User-Agent']).toBe('d2-survivors-report');
  });
});

describe('a good report', () => {
  test('is filed in GitHub Issues: the screenshot uploaded to report-assets, the label ensured, the issue created', async () => {
    const { handle, github, logs } = setup();
    const res = await handle(request(good()));
    expect(res.status).toBe(202);
    expect(res.body).toBe('{"ok":true}');
    expect(res.headers['Content-Type']).toMatch(/^application\/json/);
    expect(res.headers['X-Content-Type-Options']).toBe('nosniff');
    expect(res.headers['Cache-Control']).toBe('no-store');

    // Every GitHub call carries the token only as its Authorization header.
    for (const call of github.calls) expect((call.init.headers as Record<string, string>).Authorization).toBe(`Bearer ${KEY}`);
    expect(github.calls.every((c) => c.init.signal instanceof AbortSignal)).toBe(true);

    const label = github.calls.find((c) => c.url.endsWith('/labels'))!;
    expect(label.body).toEqual({ name: 'bug', color: 'd73a4a' });

    const put = github.calls.find((c) => c.url.includes('/contents/'))!;
    expect(put.body).toMatchObject({ message: 'Add report screenshot', branch: 'report-assets' });
    expect(typeof put.body!.content).toBe('string');

    const issue = issueBodyOf(github);
    expect(issue.title).toBe("[Bug] Nature's Peace keeps growing my life");
    expect(issue.labels).toEqual(['bug']);
    expect(issue.body).toContain('<details>');
    expect(issue.body).toContain("<summary>What's sent</summary>");
    expect(issue.body).toContain('</details>');
    expect(issue.body).toContain('- Contact: `@player_1`');
    const raw = issue.body.match(RAW_URL)?.[0];
    expect(raw).toBeDefined();
    expect(issue.body).toContain(`![Screenshot](${raw})`);
    expect(logs).toEqual(['report: filed a bug report (web, en)']);
  });

  test('the screenshot creates the report-assets branch on first upload; a second report does not create it again', async () => {
    const github = mockGitHub();
    const { handle } = setup(github);
    expect((await handle(request(good()))).status).toBe(202);
    const ref = github.calls.find((c) => c.url.endsWith('/git/refs'))!;
    expect(ref.body).toEqual({ ref: 'refs/heads/report-assets', sha: 'base-sha' });
    expect(github.calls.filter((c) => c.url.endsWith('/git/refs'))).toHaveLength(1);

    expect((await handle(request(good(), { address: '203.0.113.8' }))).status).toBe(202);
    expect(github.calls.filter((c) => c.url.endsWith('/git/refs'))).toHaveLength(1);
    expect(github.calls.filter((c) => c.url.includes('/contents/'))).toHaveLength(2);
  });

  test('a balance report creates the balance label and labels the issue balance', async () => {
    const { handle, github } = setup();
    expect((await handle(request({ ...good(), kind: 'balance' }))).status).toBe(202);
    expect(github.calls.find((c) => c.url.endsWith('/labels'))!.body).toEqual({ name: 'balance', color: 'fbca04' });
    expect(issueBodyOf(github).labels).toEqual(['balance']);
  });

  test('an idea report creates the enhancement label and labels the issue enhancement', async () => {
    const { handle, github } = setup();
    expect((await handle(request({ ...good(), kind: 'idea' }))).status).toBe(202);
    expect(github.calls.find((c) => c.url.endsWith('/labels'))!.body).toEqual({ name: 'enhancement', color: 'a2eeef' });
    expect(issueBodyOf(github).labels).toEqual(['enhancement']);
    expect(KIND_LABELS.idea).toEqual({ name: 'enhancement', color: 'a2eeef' });
  });

  test('an existing label (422) does not fail the report; the issue is still created', async () => {
    const { handle, github, logs } = setup(mockGitHub({ label: () => new Response(JSON.stringify({ message: 'Validation Failed' }), { status: 422 }) }));
    const res = await handle(request(good()));
    expect(res.status).toBe(202);
    expect(res.body).toBe('{"ok":true}');
    expect(issueBodyOf(github).labels).toEqual(['bug']);
    expect(logs).toEqual(['report: filed a bug report (web, en)']);
  });

  test('a branch ref create race (422) still uploads the screenshot and creates the issue', async () => {
    const github = mockGitHub({ branchCreate: () => new Response(JSON.stringify({ message: 'Reference already exists' }), { status: 422 }) });
    const { handle } = setup(github);
    expect((await handle(request(good()))).status).toBe(202);
    expect(github.calls.some((c) => c.url.includes('/contents/'))).toBe(true);
    expect(issueBodyOf(github).body).toContain('![Screenshot]');
  });

  test('a missing main ref (500) still files the issue, saying the screenshot could not be uploaded', async () => {
    const { handle, github, logs } = setup(mockGitHub({ mainRef: () => new Response('', { status: 500 }) }));
    const res = await handle(request(good()));
    expect(res.status).toBe(202);
    expect(issueBodyOf(github).body).toContain('could not be uploaded');
    expect(logs).toEqual(['report: screenshot upload failed (HTTP 500)', 'report: filed a bug report (web, en)']);
  });

  test('from the beta at /next/, the body says so and the issue gets only the kind label', async () => {
    const { handle, github } = setup();
    expect((await handle(request({ ...good(), build: 'preview claude/online-into-batch ·2215f0dbf' }))).status).toBe(202);
    const issue = issueBodyOf(github);
    expect(issue.labels).toEqual(['bug']);
    expect(issue.body).toContain('the beta at /next/');
  });

  test('without a screenshot or a contact, and from the desktop app (no Origin)', async () => {
    const { handle, github } = setup();
    const { screenshot: _, contact: __, ...rest } = good();
    const res = await handle(request({ ...rest, platform: 'desktop' }, { headers: { contentType: 'application/json', origin: undefined, fetchSite: undefined } }));
    expect(res.status).toBe(202);
    expect(github.calls).toHaveLength(2);
    const body = issueBodyOf(github).body;
    expect(body).toContain('- Contact: none');
    expect(body).toContain('- Platform: desktop app');
  });

  test('a JPEG screenshot (a browser that cannot write WebP) is taken by its own bytes', async () => {
    const jpeg = new Uint8Array(40);
    jpeg.set([0xff, 0xd8, 0xff, 0xe0]);
    expect(validateReport({ ...good(), screenshot: base64(jpeg) })).toMatchObject({ screenshot: { type: 'image/jpeg' } });
  });
});

describe('injection', () => {
  const attack = [
    'Title line',
    '```',
    '</code><script>alert(1)</script><img src=x onerror=alert(1)>',
    '@smurfiez @everyone [click](https://evil.example) ![pixel](https://evil.example/p.png)',
    '````` five backticks',
    '+++',
    '</details>',
    '# Heading',
  ].join('\n');

  test("the player's text lands only inside a code fence it cannot close", async () => {
    const { handle, github } = setup();
    await handle(request({ ...good(), text: attack, context: { run: '+++\n```\n@everyone\n</details>' } }));
    const description = issueBodyOf(github).body;
    // The fence around the text is longer than any run of backticks in it, so nothing in it ends the block.
    const open = description.match(/^(`{3,})text\n([\s\S]*?)\n\1$/m)!;
    expect(open[1].length).toBe(6);
    expect(open[2]).toContain('<script>alert(1)</script>');
    expect(open[2]).toContain('@everyone');
    expect(open[2]).toContain('</details>');
    // Outside the fences: no script, mention, link or image of the player's.
    const outside = description.replace(/^(`{3,})text\n[\s\S]*?\n\1$/gm, '');
    expect(outside).not.toMatch(/<script|onerror|@everyone|@smurfiez|evil\.example/);
    // The collapsible context block appears once, and only around our own wrapper.
    expect(outside.match(/<details>/g)).toHaveLength(1);
    expect(outside.match(/<\/details>/g)).toHaveLength(1);
  });

  test('every fence is longer than the backtick runs inside it', () => {
    for (const text of ['plain', '`', '```', '``````````', 'a ``` b\n````\n']) {
      const out = fenced(text);
      const fence = out.match(/^`+/)![0];
      expect(fence.length).toBeGreaterThan(Math.max(2, ...(text.match(/`+/g) ?? []).map((r) => r.length)));
      expect(out.endsWith(`\n${fence}`)).toBe(true);
    }
  });

  test('the title is one plain line, cut short', () => {
    const title = issueTitle({ kind: 'idea', text: `${'x'.repeat(200)}\nsecond` });
    expect(title).not.toContain('\n');
    expect([...title].length).toBeLessThanOrEqual(80);
    expect(issueTitle({ kind: 'balance', text: '\n\n  spaced\tout  \n' })).toBe('[Balance] spaced out');
    // No mention, tag or code where the title travels on (notifications, Slack).
    expect(issueTitle({ kind: 'bug', text: '@everyone <!channel> <b>x</b> `code`' })).toBe('[Bug] ＠everyone ‹!channel› ‹b›x‹/b› ˋcodeˋ');
  });

  test('control, zero-width and bidirectional characters are taken out', () => {
    expect(cleanText('a\u0000b‮c​d﻿e\r\nf\tg\u0007')).toBe('abcde\nf\tg');
    const report = validateReport({ ...good(), text: '‮\u0000   ' });
    expect(report).toEqual({ error: 'text' });
  });

  test('a contact handle is @name or u/name and nothing else', () => {
    for (const contact of ['@name', 'u/some-one', 'plain_name']) expect(validateReport({ ...good(), contact })).not.toHaveProperty('error');
    for (const contact of ['<b>x</b>', '@a b', '[x](y)', 'name@mail.com', '@'.padEnd(40, 'a'), 7, '`x`'])
      expect(validateReport({ ...good(), contact })).toEqual({ error: 'contact' });
  });

  test('the build line is the game build pattern only', () => {
    expect(validateReport({ ...good(), build: 'dev · 82066fb+' })).not.toHaveProperty('error');
    for (const build of ['<img>', '`x`', 'a'.repeat(81), '', 3]) expect(validateReport({ ...good(), build })).toEqual({ error: 'build' });
  });

  test('a report from the beta at /next/ is filed and says it came from the beta (HOR-7661)', () => {
    const build = 'preview claude/online-into-batch ·2215f0dbf';
    const valid = validateReport({ ...good(), build });
    expect(valid).not.toHaveProperty('error');
    expect(issueBody(valid as Exclude<typeof valid, { error: string }>, null)).toContain('the beta at /next/');
    const live = validateReport(good());
    expect(issueBody(live as Exclude<typeof live, { error: string }>, null)).not.toContain('the beta');
  });

  test('a built body still renders the build and contact as plain inline code', () => {
    const report = validateReport(good()) as ValidReport;
    const body = issueBody(report, null);
    expect(body).toContain('- Build: `20261017.14 · 82066fb`');
    expect(body).toContain('_No screenshot');
  });
});

describe('strict fields', () => {
  const refused = (change: Record<string, unknown>, error: string) => expect(validateReport({ ...good(), ...change })).toEqual({ error });

  test('every field has its type, length and allowed values', () => {
    refused({ v: 2 }, 'version');
    refused({ kind: 'rant' }, 'kind');
    refused({ kind: ['bug'] }, 'kind');
    refused({ text: '' }, 'text');
    refused({ text: 'x'.repeat(LIMITS.text + 1) }, 'text');
    refused({ text: { length: 3 } }, 'text');
    refused({ lang: 'fr' }, 'lang');
    refused({ platform: 'console' }, 'platform');
    refused({ context: [] }, 'context');
    refused({ context: { secrets: 'x' } }, 'context');
    refused({ context: { run: 5 } }, 'context');
    refused({ context: { run: 'x'.repeat(LIMITS.context + 1) } }, 'context');
    refused({ context: { diagnostics: 'x'.repeat(LIMITS.diagnostics + 1) } }, 'context');
    refused({ extra: true }, 'unknown_field');
    expect(validateReport(JSON.parse('{"__proto__":{"admin":true},"v":1}'))).toEqual({ error: 'unknown_field' });
    expect(validateReport([good()])).toEqual({ error: 'not_an_object' });
    expect(validateReport(null)).toEqual({ error: 'not_an_object' });
    // 4,000 characters exactly, in Hangul too (each one character, whatever its UTF-16 length).
    expect(validateReport({ ...good(), text: '가'.repeat(LIMITS.text) })).not.toHaveProperty('error');
  });

  test('the screenshot must be a WebP or JPEG of at most 1 MB, in base64', () => {
    const png = new Uint8Array(32);
    png.set([0x89, 0x50, 0x4e, 0x47]);
    refused({ screenshot: base64(png) }, 'screenshot');
    refused({ screenshot: 'not base64!' }, 'screenshot');
    refused({ screenshot: 'data:image/webp;base64,AAAA' }, 'screenshot');
    refused({ screenshot: 42 }, 'screenshot');
    refused({ screenshot: bigBase64(webp(LIMITS.screenshot + 3)) }, 'screenshot');
    expect(validateReport({ ...good(), screenshot: bigBase64(webp(LIMITS.screenshot - 2)) })).not.toHaveProperty('error');
  });
});

describe('the endpoint', () => {
  test('refuses what is not a JSON POST to /api/report from the website, before reading the body', async () => {
    const { handle, github } = setup();
    expect((await handle(request(good(), { path: '/api/other' }))).status).toBe(404);
    expect((await handle(request(good(), { method: 'GET' }))).status).toBe(405);
    expect((await handle(request(good(), { headers: { contentType: 'text/plain' } }))).status).toBe(415);
    expect((await handle(request(good(), { headers: { contentType: 'application/x-www-form-urlencoded' } }))).status).toBe(415);
    expect((await handle(request(good(), { headers: { contentType: 'application/json', origin: 'https://evil.example' } }))).status).toBe(403);
    expect((await handle(request(good(), { headers: { contentType: 'application/json', origin: undefined, fetchSite: 'cross-site' } }))).status).toBe(403);
    expect(github.calls).toHaveLength(0);
  });

  test('caps the body as it streams, and by its Content-Length', async () => {
    const { handle, github } = setup();
    const big = new Uint8Array(64 * 1024).fill(0x20);
    const parts = Array.from({ length: Math.ceil(MAX_BODY / big.length) + 2 }, () => big);
    let read = 0;
    const counted = (async function* () {
      for (const part of parts) {
        read++;
        yield part;
      }
    })();
    expect((await handle(request('', { body: counted }))).status).toBe(413);
    // It stopped reading once over the cap, not at the end of what was sent.
    expect(read).toBeLessThan(parts.length);
    expect((await handle(request(good(), { address: '198.51.100.1', headers: { contentType: 'application/json', contentLength: String(MAX_BODY + 1) } }))).status).toBe(413);
    expect((await handle(request(good(), { address: '198.51.100.2', headers: { contentType: 'application/json', contentLength: '1e9' } }))).status).toBe(413);
    expect(github.calls).toHaveLength(0);
  });

  test('refuses malformed JSON and broken UTF-8', async () => {
    const { handle } = setup();
    expect((await handle(request('{"v":1,'))).body).toBe('{"error":"malformed"}');
    expect((await handle(request('', { body: chunks(new Uint8Array([0x7b, 0xff, 0xfe, 0x7d])) }))).body).toBe('{"error":"malformed"}');
  });

  test('never echoes what it was sent', async () => {
    const { handle } = setup();
    const marker = '<script>MARKER_7f3</script>';
    const answers = [
      await handle(request({ ...good(), kind: marker })),
      await handle(request({ ...good(), [marker]: 1 })),
      await handle(request(`{"text":"${marker}"`)),
      await handle(request(good(), { path: `/api/${marker}` })),
    ];
    for (const res of answers) {
      expect(res.body).toMatch(FIXED_ANSWER);
      expect(JSON.stringify(res)).not.toContain('MARKER');
    }
  });

  test('five reports an hour from one address, then 429 until the hour has passed; other addresses go on', async () => {
    const { handle, now } = setup();
    for (let i = 0; i < RATE_LIMIT; i++) expect((await handle(request(good()))).status).toBe(202);
    const limited = await handle(request(good()));
    expect(limited.status).toBe(429);
    expect(limited.headers['Retry-After']).toBe('3600');
    // Malformed or not, every request from it counts while it's limited.
    expect((await handle(request('{'))).status).toBe(429);
    expect((await handle(request(good(), { address: '203.0.113.8' }))).status).toBe(202);
    now.t += 3600_000;
    expect((await handle(request(good()))).status).toBe(202);
  });

  test('all addresses together are capped too', async () => {
    const { handle } = setup();
    for (let i = 0; i < GLOBAL_LIMIT; i++) expect((await handle(request(good(), { address: `10.0.${i >> 8}.${i & 255}` }))).status).toBe(202);
    expect((await handle(request(good(), { address: '10.9.9.9' }))).body).toBe('{"error":"busy"}');
  });

  test('keeps no address, only salted hashes of them', async () => {
    const limit = new RateLimit();
    await limit.take('203.0.113.7', 0);
    await limit.take('2001:db8::1', 0);
    expect(limit.size).toBe(2);
    const kept = JSON.stringify([...(limit as unknown as { hits: Map<string, number[]> }).hits.keys()]);
    expect(kept).not.toContain('203.0.113');
    expect(kept).not.toContain('2001');
    // Another process (another salt) hashes the same address differently.
    const other = new RateLimit();
    await other.take('203.0.113.7', 0);
    expect([...(other as unknown as { hits: Map<string, number[]> }).hits.keys()][0]).not.toBe(JSON.parse(kept)[0]);
  });
});

describe('the GitHub token', () => {
  test('is in no answer and no log line, even when GitHub fails with it in its error', async () => {
    const leaky = () => new Response(JSON.stringify({ message: `bad token ${KEY}` }), { status: 401 });
    const { handle, logs } = setup(mockGitHub({ put: leaky, create: leaky }));
    const res = await handle(request(good()));
    expect(res.status).toBe(502);
    expect(res.body).toBe('{"error":"upstream"}');
    expect(JSON.stringify(res)).not.toContain(KEY);
    expect(logs.join('\n')).not.toContain(KEY);
    expect(logs).toEqual(['report: screenshot upload failed (HTTP 401)', 'report: GitHub refused the issue (HTTP 401)']);
    expect(logs.join('\n')).not.toMatch(/203\.0\.113|Nature|player_1/);
  });

  test('logs neither the address nor what the player wrote', async () => {
    const { handle, logs } = setup(mockGitHub({ create: () => new Response('{', { status: 500 }) }));
    await handle(request(good()));
    expect(logs).toEqual(['report: GitHub refused the issue (HTTP 500)']);
    expect(logs.join('\n')).not.toMatch(/203\.0\.113|Nature|player_1/);
  });

  test('a failed screenshot upload still files the issue, saying so', async () => {
    const github = mockGitHub({ put: () => new Response(null, { status: 403 }) });
    const { handle, logs } = setup(github);
    expect((await handle(request(good()))).status).toBe(202);
    const issue = issueBodyOf(github);
    expect(issue.body).toContain('could not be uploaded');
    expect(issue.body).not.toContain('![Screenshot]');
    expect(logs).toEqual(['report: screenshot upload failed (HTTP 403)', 'report: filed a bug report (web, en)']);
  });

  test('comes only from GITHUB_REPORT_TOKEN, and a bad config names the variable, never a value', () => {
    expect(() => readConfig({})).toThrow('GITHUB_REPORT_TOKEN is not set');
    expect(() => readConfig({ GITHUB_REPORT_TOKEN: KEY, REPORT_GITHUB_API_URL: 'https://evil.example' })).toThrow(/^REPORT_GITHUB_API_URL must be a local/);
    expect(() => readConfig({ GITHUB_REPORT_TOKEN: KEY, GITHUB_REPORT_REPO: 'not-a-repo' })).toThrow('GITHUB_REPORT_REPO must be owner/repo');
    expect(readConfig({ GITHUB_REPORT_TOKEN: KEY }).repo).toBe('smurfiez/d2-survivors-web');
    expect(readConfig({ GITHUB_REPORT_TOKEN: KEY, GITHUB_REPORT_REPO: 'someone/other' }).repo).toBe('someone/other');
    expect(readConfig({ GITHUB_REPORT_TOKEN: KEY, REPORT_GITHUB_API_URL: 'http://127.0.0.1:9999' }).apiUrl).toBe('http://127.0.0.1:9999');
    expect(readConfig({ GITHUB_REPORT_TOKEN: KEY, REPORT_GITHUB_API_URL: 'http://localhost:9999' }).apiUrl).toBe('http://localhost:9999');
    for (const env of [
      { GITHUB_REPORT_TOKEN: KEY, REPORT_GITHUB_API_URL: 'https://evil.example' },
      { GITHUB_REPORT_TOKEN: KEY, GITHUB_REPORT_REPO: 'not-a-repo' },
    ]) {
      try {
        readConfig(env);
        expect.unreachable();
      } catch (error) {
        expect((error as Error).message).not.toContain(KEY);
      }
    }
  });
});
