// POST /api/report (HOR-510, server/report.ts) against a mocked Linear: what a good report files, and everything the
// open internet could send instead. Strict fields, the size caps, no markdown, HTML or mention reaching the issue, the
// rate limit per address (kept hashed), fixed answers that echo nothing, and the key in no answer and no log line.
import { describe, expect, test, vi } from 'vitest';
import {
  cleanText,
  fenced,
  GLOBAL_LIMIT,
  issueBody,
  issueTitle,
  LIMITS,
  LINEAR_DEFAULTS,
  MAX_BODY,
  RATE_LIMIT,
  RateLimit,
  readConfig,
  reportHandler,
  validateReport,
  type ReportRequest,
  type ValidReport,
} from '../server/report.ts';

const KEY = 'lin_api_SECRETSECRETSECRET0123456789';
const config = readConfig({ LINEAR_API_KEY: KEY });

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

/** A Linear that answers each of the four calls, keeping what it was sent. */
function mockLinear(overrides: { create?: () => Response; upload?: () => Response; put?: () => Response } = {}) {
  const calls: { url: string; init: RequestInit; body: { query?: string; variables?: Record<string, any> } | null }[] = [];
  const json = (data: unknown) => new Response(JSON.stringify({ data }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  const fetcher = vi.fn(async (url: string | URL | Request, init: RequestInit = {}) => {
    const body = typeof init.body === 'string' ? JSON.parse(init.body) : null;
    calls.push({ url: String(url), init, body });
    if (String(url).startsWith('https://storage.example/')) return overrides.put?.() ?? new Response(null, { status: 200 });
    const query: string = body?.query ?? '';
    if (query.includes('fileUpload'))
      return (
        overrides.upload?.() ??
        json({ fileUpload: { success: true, uploadFile: { uploadUrl: 'https://storage.example/put?sig=1', assetUrl: 'https://uploads.linear.app/shot.webp', headers: [{ key: 'x-goog-meta', value: '1' }] } } })
      );
    if (query.includes('issueCreate')) return overrides.create?.() ?? json({ issueCreate: { success: true, issue: { id: 'issue-1' } } });
    if (query.includes('attachmentCreate')) return json({ attachmentCreate: { success: true } });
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
    headers: { contentType: 'application/json', origin: 'https://d2survivors.example', fetchSite: 'same-origin', ...extra.headers },
  };
}

function setup(linear = mockLinear(), now = { t: 1_000_000 }) {
  const logs: string[] = [];
  const handle = reportHandler(config, { fetch: linear.fetcher, now: () => now.t, log: (line) => logs.push(line) });
  return { handle, logs, linear, now };
}

const FIXED_ANSWER = /^\{"(ok":true|error":"[a-z_]+")\}$/;

describe('a good report', () => {
  test('is filed in Linear: the screenshot uploaded, the issue in Backlog with the label, the screenshot attached', async () => {
    const { handle, linear, logs } = setup();
    const res = await handle(request(good()));
    expect(res.status).toBe(202);
    expect(res.body).toBe('{"ok":true}');
    expect(res.headers['Content-Type']).toMatch(/^application\/json/);
    expect(res.headers['X-Content-Type-Options']).toBe('nosniff');

    const [upload, put, create, attach] = linear.calls;
    expect(upload.body?.variables).toEqual({ contentType: 'image/webp', filename: 'screenshot.webp', size: 64 });
    expect(put.url).toBe('https://storage.example/put?sig=1');
    expect((put.init.headers as Record<string, string>)['x-goog-meta']).toBe('1');
    // The key goes only to Linear's API, as its Authorization header; never to the storage upload.
    expect((upload.init.headers as Record<string, string>).Authorization).toBe(KEY);
    expect(JSON.stringify(put.init.headers)).not.toContain(KEY);

    const input = create.body!.variables!.input;
    expect(input).toMatchObject({ ...{ teamId: LINEAR_DEFAULTS.teamId, projectId: LINEAR_DEFAULTS.projectId, stateId: LINEAR_DEFAULTS.stateId }, labelIds: [LINEAR_DEFAULTS.labelId] });
    expect(input.title).toBe("[Bug] Nature's Peace keeps growing my life");
    expect(input.description).toContain('![Screenshot](https://uploads.linear.app/shot.webp)');
    expect(input.description).toContain("+++ What's sent");
    expect(input.description).toContain('- Contact: `@player_1`');
    // Values travel as GraphQL variables: the query text is the same whatever the report says.
    expect(create.body!.query).not.toContain('Nature');
    expect(attach.body!.variables!.input).toEqual({ issueId: 'issue-1', url: 'https://uploads.linear.app/shot.webp', title: 'Screenshot' });
    expect(logs).toEqual(['report: filed a bug report (web, en)']);
  });

  test('from the beta at /next/, it is labelled Beta beside Player report; a live one is not (HOR-7661)', async () => {
    const beta = setup();
    expect((await beta.handle(request({ ...good(), build: 'preview claude/online-into-batch ·2215f0dbf' }))).status).toBe(202);
    const betaInput = beta.linear.calls.find((c) => c.body?.query?.includes('issueCreate'))!.body!.variables!.input;
    expect(betaInput.labelIds).toEqual([LINEAR_DEFAULTS.labelId, LINEAR_DEFAULTS.betaLabelId]);
    expect(betaInput.description).toContain('the beta at /next/');
    const live = setup();
    await live.handle(request(good()));
    expect(live.linear.calls.find((c) => c.body?.query?.includes('issueCreate'))!.body!.variables!.input.labelIds).toEqual([LINEAR_DEFAULTS.labelId]);
  });

  test('without a screenshot or a contact, and from the desktop app (no Origin)', async () => {
    const { handle, linear } = setup();
    const { screenshot: _, contact: __, ...rest } = good();
    const res = await handle(request({ ...rest, platform: 'desktop' }, { headers: { contentType: 'application/json', origin: undefined, fetchSite: undefined } }));
    expect(res.status).toBe(202);
    expect(linear.calls).toHaveLength(1);
    const description: string = linear.calls[0].body!.variables!.input.description;
    expect(description).toContain('- Contact: none');
    expect(description).toContain('- Platform: desktop app');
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
    '@your-name @everyone [click](https://evil.example) ![pixel](https://evil.example/p.png)',
    '````` five backticks',
    '+++',
    '# Heading',
  ].join('\n');

  test("the player's text lands only inside a code fence it cannot close", async () => {
    const { handle, linear } = setup();
    await handle(request({ ...good(), text: attack, context: { run: '+++\n```\n@everyone' } }));
    const description: string = linear.calls.find((c) => c.body?.query?.includes('issueCreate'))!.body!.variables!.input.description;
    // The fence around the text is longer than any run of backticks in it, so nothing in it ends the block.
    const open = description.match(/^(`{3,})text\n([\s\S]*?)\n\1$/m)!;
    expect(open[1].length).toBe(6);
    expect(open[2]).toContain('<script>alert(1)</script>');
    expect(open[2]).toContain('@everyone');
    // Outside the fences: no script, mention, link or image of the player's.
    const outside = description.replace(/^(`{3,})text\n[\s\S]*?\n\1$/gm, '');
    expect(outside).not.toMatch(/<script|onerror|@everyone|@your-name|evil\.example/);
    // A +++ line inside a fence is moved in, so the collapsible block keeps its one closing fence.
    expect(description.match(/^\+\+\+$/gm)).toHaveLength(1);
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
    const { handle, linear } = setup();
    expect((await handle(request(good(), { path: '/api/other' }))).status).toBe(404);
    expect((await handle(request(good(), { method: 'GET' }))).status).toBe(405);
    expect((await handle(request(good(), { headers: { contentType: 'text/plain' } }))).status).toBe(415);
    expect((await handle(request(good(), { headers: { contentType: 'application/x-www-form-urlencoded' } }))).status).toBe(415);
    expect((await handle(request(good(), { headers: { contentType: 'application/json', origin: 'https://evil.example' } }))).status).toBe(403);
    expect((await handle(request(good(), { headers: { contentType: 'application/json', origin: undefined, fetchSite: 'cross-site' } }))).status).toBe(403);
    expect(linear.calls).toHaveLength(0);
  });

  test('caps the body as it streams, and by its Content-Length', async () => {
    const { handle, linear } = setup();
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
    expect(linear.calls).toHaveLength(0);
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

describe('the Linear key', () => {
  test('is in no answer and no log line, even when Linear fails with it in its error', async () => {
    const leaky = () => new Response(JSON.stringify({ errors: [{ message: `bad key ${KEY}` }] }), { status: 401 });
    const { handle, logs } = setup(mockLinear({ create: leaky, upload: leaky }));
    const res = await handle(request(good()));
    expect(res.status).toBe(502);
    expect(res.body).toBe('{"error":"upstream"}');
    expect(JSON.stringify(res)).not.toContain(KEY);
    expect(logs.join('\n')).not.toContain(KEY);
    expect(logs).toEqual(['report: screenshot upload failed (HTTP 401)', 'report: Linear refused the issue (HTTP 401)']);
  });

  test('logs neither the address nor what the player wrote', async () => {
    const { handle, logs } = setup(mockLinear({ create: () => new Response('{', { status: 500 }) }));
    await handle(request(good()));
    expect(logs.join('\n')).not.toMatch(/203\.0\.113|Nature|player_1/);
  });

  test("Linear's storage must be https: a plain http:// upload URL is refused, outside a local test", async () => {
    const plain = () =>
      new Response(JSON.stringify({ data: { fileUpload: { success: true, uploadFile: { uploadUrl: 'http://127.0.0.1/put', assetUrl: 'http://127.0.0.1/a.webp', headers: [] } } } }), { status: 200 });
    const { handle, linear, logs } = setup(mockLinear({ upload: plain }));
    expect((await handle(request(good()))).status).toBe(202);
    expect(linear.calls.some((c) => c.url.startsWith('http://127.0.0.1/'))).toBe(false);
    expect(logs[0]).toBe('report: screenshot upload failed (upload refused)');
  });

  test('a failed screenshot upload still files the issue, saying so', async () => {
    const { handle, linear } = setup(mockLinear({ put: () => new Response(null, { status: 403 }) }));
    expect((await handle(request(good()))).status).toBe(202);
    const description: string = linear.calls.find((c) => c.body?.query?.includes('issueCreate'))!.body!.variables!.input.description;
    expect(description).toContain('could not be uploaded');
    expect(linear.calls.some((c) => c.body?.query?.includes('attachmentCreate'))).toBe(false);
  });

  test('comes only from LINEAR_API_KEY, and a bad config names the variable, never a value', () => {
    expect(() => readConfig({})).toThrow('LINEAR_API_KEY is not set');
    expect(() => readConfig({ LINEAR_API_KEY: KEY, REPORT_LINEAR_URL: 'https://evil.example/graphql' })).toThrow(/^REPORT_LINEAR_URL must be a local/);
    try {
      readConfig({ LINEAR_API_KEY: KEY, REPORT_LINEAR_TEAM: 'not-a-uuid' });
    } catch (error) {
      expect((error as Error).message).toBe('REPORT_LINEAR_TEAM must be a Linear UUID');
      expect((error as Error).message).not.toContain(KEY);
    }
    expect(readConfig({ LINEAR_API_KEY: KEY, REPORT_LINEAR_URL: 'http://127.0.0.1:9999/graphql' }).apiUrl).toBe('http://127.0.0.1:9999/graphql');
  });
});
