// HOR-7661: REPORT refused "Shorten the text, or leave the screenshot out" for a 108-character text with no screenshot,
// from a long Act IV run (live, Discord 11 Nov). Measured here: the context is cut to its per-block caps before it goes,
// so a long run's report with no screenshot is about 28 KB (93 KB at most, every block and the text at their caps in
// Korean), against a 1.4 MB cap: the size never refuses it. What can pass the cap is a full 1 MB screenshot beside text
// and context in Korean, which the game now cuts to fit (fitPayload), never the text. And a refusal says its cause from
// the server's code: only a refused screenshot asks to leave it out, and one refused before the service (no code, the 403
// a proxy answers) says the text isn't why, and none asks for a shorter text.
import { afterEach, describe, expect, test, vi } from 'vitest';
import { LIMITS, MAX_BODY, readConfig, reportHandler, validateReport } from '../server/report.ts';
import { formatReport } from '../src/game/diagnostics.ts';
import { bodyBytes, CUT_MARK, fitPayload, refusalCode, refusalText, reportPayload, sendReport, type ReportContext } from '../src/game/report.ts';

const config = readConfig({ GITHUB_REPORT_TOKEN: 'ghp_test' });

/** A GitHub that files everything: the label, the branch, the screenshot, the issue. */
const github = (async (url: string | URL | Request, init: RequestInit = {}) => {
  const u = String(url);
  const method = (init.method ?? 'GET').toUpperCase();
  if (u.endsWith('/git/ref/heads/report-assets')) return new Response(JSON.stringify({ ref: 'refs/heads/report-assets' }), { status: 200 });
  if (u.endsWith('/labels')) return new Response(JSON.stringify({ name: 'bug' }), { status: 201 });
  if (u.includes('/contents/') && method === 'PUT') return new Response('{}', { status: 201 });
  if (u.endsWith('/issues')) return new Response(JSON.stringify({ number: 1 }), { status: 201 });
  return new Response('?', { status: 400 });
}) as typeof fetch;

/** What the server answers this body, as the game sends it (its Content-Length in UTF-8 bytes). */
async function serverAnswer(body: string) {
  const handle = reportHandler(config, { fetch: github, now: () => 1_000_000, log: () => {} });
  const bytes = new TextEncoder().encode(body);
  return handle({
    method: 'POST',
    path: '/api/report',
    address: '203.0.113.9',
    headers: { contentType: 'application/json', contentLength: String(bytes.length), origin: 'https://d2s.smurfiez.com', fetchSite: 'same-origin' },
    body: (async function* () {
      yield bytes;
    })(),
  });
}

/** A long run's diagnostics: its facts, then hours of warnings, far past the 12,000 characters that go. */
function longDiagnostics(line = (i: number) => `Act IV River of Flame: a texture not loaded after 8 s (still loading: monsters), number ${i}`) {
  const facts: [string, string][] = [
    ['build', '20261105.3 ·583a02f9'],
    ['run', 'paladin, hell (terror 88), Act IV River of Flame, 14400 s, level 99, playing, 412 monsters'],
    ['uptime', '240:12'],
  ];
  return formatReport(
    facts,
    Array.from({ length: 2000 }, (_, i) => ({ at: i * 7, level: 'warn' as const, text: line(i), count: 1 })),
  );
}

/** A long run's context, every block past its cap. */
const longContext = (char = 'a', diagnostics = longDiagnostics()): ReportContext => ({
  platform: char.repeat(9000),
  run: `Paladin, Terror 88 (resumed), Act IV River of Flame, 240:00, level 99, playing ${char.repeat(9000)}`,
  build: char.repeat(9000),
  gear: char.repeat(9000),
  charsi: char.repeat(9000),
  diagnostics,
});

/** A WebP screenshot of `size` bytes, base64. */
function webp(size: number) {
  const bytes = new Uint8Array(size);
  bytes.set(new TextEncoder().encode('RIFF'), 0);
  bytes.set(new TextEncoder().encode('WEBPVP8 '), 8);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

const short = { kind: 'bug' as const, text: 'Act IV: the skill stops after the boss, and the report would not send. '.padEnd(108, '.'), contact: '' };

describe('a long run with no screenshot (the report from Discord)', () => {
  test('is about 28 KB, far under the 1.4 MB cap, and the server takes it, its log keeping its facts', async () => {
    const payload = reportPayload(short, longContext(), null);
    const bytes = bodyBytes(payload);
    expect(bytes).toBeLessThan(30_000);
    expect(MAX_BODY).toBeGreaterThan(1_390_000);
    expect(payload.context.diagnostics!.length).toBeLessThanOrEqual(LIMITS.diagnostics);
    expect(payload.context.diagnostics).toContain('run: paladin, hell (terror 88)');
    expect(payload.context.diagnostics!.endsWith('number 1999')).toBe(true);
    expect(fitPayload(payload)).toBe(payload);
    const res = await serverAnswer(JSON.stringify(payload));
    expect(res.status).toBe(202);
  });

  test('every block and the text at their caps in Korean is 93 KB at most, and still taken', async () => {
    const payload = reportPayload({ ...short, text: '한'.repeat(LIMITS.text) }, longContext('한', '한'.repeat(50_000)), null);
    expect(bodyBytes(payload)).toBeLessThan(100_000);
    expect(fitPayload(payload)).toBe(payload);
    expect((await serverAnswer(JSON.stringify(payload))).status).toBe(202);
  });
});

describe('with a screenshot', () => {
  test('a long run with a full screenshot fits and is taken', async () => {
    const payload = fitPayload(reportPayload(short, longContext(), webp(LIMITS.screenshot)));
    expect(bodyBytes(payload)).toBeLessThanOrEqual(MAX_BODY);
    expect(payload.screenshot).toBeDefined();
    expect((await serverAnswer(JSON.stringify(payload))).status).toBe(202);
  });

  test('Korean at the caps beside a full screenshot passed the cap (413): the context is cut to fit, never the text', async () => {
    const text = '한'.repeat(LIMITS.text);
    const diagnostics = longDiagnostics((i) => `${'경고'.repeat(20)} ${i}`);
    const whole = reportPayload({ ...short, text }, longContext('한', diagnostics), webp(LIMITS.screenshot));
    expect(bodyBytes(whole)).toBeGreaterThan(MAX_BODY);
    expect((await serverAnswer(JSON.stringify(whole))).status).toBe(413);

    const payload = fitPayload(whole);
    expect(bodyBytes(payload)).toBeLessThanOrEqual(MAX_BODY);
    expect(payload.text).toBe(text);
    expect(payload.screenshot).toBe(whole.screenshot);
    // The log gave way first, its oldest lines: its facts and its newest line stay, and it says it was cut.
    const log = payload.context.diagnostics!;
    expect(log.startsWith(CUT_MARK)).toBe(true);
    expect(log).toContain('run: paladin, hell (terror 88)');
    expect(log.endsWith(whole.context.diagnostics!.split('\n').at(-1)!)).toBe(true);
    expect(log.length).toBeLessThan(whole.context.diagnostics!.length);
    expect(validateReport(payload)).not.toHaveProperty('error');
    expect((await serverAnswer(JSON.stringify(payload))).status).toBe(202);
  });

  test('cut to a cap far smaller, every block gives way to its floor before the screenshot does', () => {
    const whole = reportPayload(short, longContext(), webp(2000));
    const payload = fitPayload(whole, bodyBytes(whole) - 15_000);
    expect(payload.screenshot).toBe(whole.screenshot);
    expect(payload.context.diagnostics!.startsWith(CUT_MARK)).toBe(true);
    expect(payload.context.gear!.startsWith(CUT_MARK)).toBe(true);
    expect(payload.text).toBe(whole.text);
    const none = fitPayload(whole, 3000);
    expect(none).not.toHaveProperty('screenshot');
    expect(none.text).toBe(whole.text);
  });
});

describe('what a refusal says', () => {
  afterEach(() => vi.unstubAllGlobals());

  test('none asks for a shorter text; only a screenshot refused asks to leave it out', () => {
    const shorten = /Shorten/i;
    // The form cuts the text to its cap: the text's own refusal is one with nothing readable in it.
    expect(refusalText('text', false)).toBe('Write a few words first.');
    expect(refusalText('too_large', true)).toBe('The screenshot was refused. Leave it out and try again.');
    expect(refusalText('screenshot', true)).toBe('The screenshot was refused. Leave it out and try again.');
    expect(refusalText('contact', false)).toBe('A contact is @name (X) or u/name (Reddit).');
    for (const [code, shot] of [
      ['too_large', false],
      [null, false],
      [null, true],
      ['origin', false],
      ['context', true],
      ['malformed', false],
    ] as const) {
      const line = refusalText(code, shot);
      expect(line).not.toMatch(shorten);
      expect(line).not.toMatch(/screenshot/i);
      expect(line).toMatch(/not for its text/);
    }
    for (const code of ['text', 'contact', 'screenshot', 'too_large', 'origin', null]) for (const shot of [true, false]) expect(refusalText(code, shot)).not.toMatch(shorten);
  });

  test('the unknown-refusal line points at GitHub Issues, not Discord', () => {
    expect(refusalText(null, false)).toBe('The server refused the report, and not for its text. Try again later, or copy the diagnostics and open an issue on GitHub.');
  });

  test('the code is read from the server fixed answers only', () => {
    expect(refusalCode('{"error":"too_large"}')).toBe('too_large');
    expect(refusalCode('<html><title>403 Forbidden</title></html>')).toBeNull();
    expect(refusalCode('{"error":"<b>x</b>"}')).toBeNull();
    expect(refusalCode('')).toBeNull();
  });

  test('a send refused says its code, and a 403 from before the service has none', async () => {
    const payload = reportPayload(short, longContext(), null);
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{"error":"too_large"}', { status: 413 })));
    expect(await sendReport(payload)).toEqual({ result: 'refused', code: 'too_large' });
    vi.stubGlobal('fetch', vi.fn(async () => new Response('<html>Attention Required</html>', { status: 403 })));
    expect(await sendReport(payload)).toEqual({ result: 'refused', code: null });
    expect(refusalText(null, false)).toMatch(/not for its text/);
  });

  test('the desktop app passes its main process code on', async () => {
    vi.stubGlobal('d2app', { report: vi.fn(async () => ({ status: 400, error: 'context' })) });
    expect(await sendReport(reportPayload(short, {}, null))).toEqual({ result: 'refused', code: 'context' });
  });
});
