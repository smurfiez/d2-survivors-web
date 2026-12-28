// The Windows beta app (HOR-8709, desktop/identity.ts, deploy/beta-app.md): "D2 Survivors Beta" installs beside the live
// app and never touches it. Its own appId, name, data folder, installer and feed; its page plays the beta's server; and
// of live it asks COPY MY LIVE SAVE's few read-only calls alone, its live session held in memory, never on disk.
// Electron is stood in for: the app's session store runs against a folder of the test's own.
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { BETA_IDENTITY, betaConfig, betaId, dataPath, LIVE_IDENTITY } from '../desktop/identity.ts';
import { betaApp, betaPage, FALLBACK_RELEASE, liveCopyApi, liveCopyBuild, liveCopyHere, LIVE_API, onlineApi, onlineBuild, STAGING_API } from '../src/game/online/config.ts';

const root = join(import.meta.dirname, '..');
const builder = JSON.parse(readFileSync(join(root, 'desktop/electron-builder.json'), 'utf8')) as Record<string, any>;

describe("the beta app's identity", () => {
  test("the live app's is electron-builder.json's, as every build before", () => {
    expect(LIVE_IDENTITY.appId).toBe(builder.appId);
    expect(LIVE_IDENTITY.productName).toBe(builder.productName);
    expect(LIVE_IDENTITY.feed).toBe(builder.publish[0].url);
    expect(builder.nsis.artifactName.startsWith(`${LIVE_IDENTITY.artifact}-`)).toBe(true);
  });

  test("the beta's is its own in every part", () => {
    for (const key of ['appId', 'productName', 'dataFolder', 'feed', 'artifact'] as const) expect(BETA_IDENTITY[key], key).not.toBe(LIVE_IDENTITY[key]);
    // Neither feed is inside the other's folder's file names: latest.yml at download/ is live's alone.
    expect(BETA_IDENTITY.feed.startsWith(LIVE_IDENTITY.feed)).toBe(true);
    expect(BETA_IDENTITY.feed).not.toBe(LIVE_IDENTITY.feed);
    expect(BETA_IDENTITY.readsBuildFile).toBe(false);
  });

  test('keeps its data in its own folder, never the live app\'s', () => {
    const appData = 'C:\\Users\\p\\AppData\\Roaming';
    expect(dataPath(LIVE_IDENTITY, appData, undefined)).toBeNull();
    expect(dataPath(BETA_IDENTITY, appData, undefined)).toBe(join(appData, 'D2 Survivors Beta'));
    expect(dataPath(BETA_IDENTITY, appData, undefined)).not.toBe(join(appData, LIVE_IDENTITY.dataFolder));
    // A test's own folder (D2S_USER_DATA) wins, as for the live app.
    expect(dataPath(BETA_IDENTITY, appData, '/tmp/x')).toBeNull();
  });

  test("its package: Windows alone, its own appId, name, installer, shortcuts, uninstall entry and feed, in release/beta", () => {
    const before = JSON.stringify(builder);
    const beta = betaConfig(builder, BETA_IDENTITY, '20261127.1131');
    expect(JSON.stringify(builder)).toBe(before);
    expect(beta.appId).toBe('example.d2survivors.desktop.beta');
    expect(beta.productName).toBe('D2 Survivors Beta');
    expect(beta.extraMetadata.productName).toBe('D2 Survivors Beta');
    expect(beta.publish).toEqual([{ provider: 'generic', url: 'https://d2survivors.example/download/beta/' }]);
    expect(beta.directories.output).toBe('release/beta');
    expect(beta.nsis.artifactName).toBe('D2-Survivors-Beta-20261127.1131-win-${arch}-setup.${ext}');
    expect(beta.nsis.shortcutName).toBe('D2 Survivors Beta');
    expect(beta.nsis.uninstallDisplayName).toBe('D2 Survivors Beta');
    expect(beta.mac).toBeUndefined();
    expect(beta.linux).toBeUndefined();
    // The rest is the live app's: the same files, hooks and installer script.
    expect(beta.files).toEqual(builder.files);
    expect(beta.afterPack).toBe(builder.afterPack);
    expect(beta.nsis.include).toBe(builder.nsis.include);
  });

  test("its build number is the day and the minute: a release's shape, never a release's tag, within Windows' parts", () => {
    const at = (h: number, m: number) => betaId(new Date(2026, 10, 27, h, m));
    expect(at(0, 0)).toBe('20261127.1');
    expect(at(23, 59)).toBe('20261127.1440');
    expect(Number(at(18, 31).split('.')[1])).toBeGreaterThan(Number(at(18, 30).split('.')[1]));
    expect(at(12, 0)).toMatch(/^\d{8}\.\d{1,4}$/);
  });

  test('the main process takes its name and data folder from it, and the updater its feed', () => {
    const main = readFileSync(join(root, 'desktop/main.ts'), 'utf8');
    expect(main).toContain('app.setName(IDENTITY.productName)');
    expect(main).toMatch(/dataPath\(IDENTITY, app\.getPath\('appData'\)/);
    expect(main).not.toContain("app.setName('D2 Survivors')");
    // Set before anything reads the data folder.
    expect(main.indexOf('const betaData')).toBeLessThan(main.indexOf("const USER = app.getPath('userData')"));
    expect(readFileSync(join(root, 'desktop/updates.ts'), 'utf8')).toContain('const FEED = IDENTITY.feed;');
  });
});

describe("the beta app's page", () => {
  test('plays the beta server, as /next/ does, calling as dev', () => {
    expect(onlineApi({ VITE_BETA_APP: '1' }, false)).toBe(STAGING_API);
    expect(onlineApi({ VITE_BETA_APP: '1' }, true)).toBe(STAGING_API);
    expect(onlineApi({ VITE_BETA_APP: '1', VITE_ONLINE_API: 'http://127.0.0.1:8787' }, true)).toBe('http://127.0.0.1:8787');
    expect(betaApp({ VITE_BETA_APP: '1' })).toBe(true);
    expect(betaApp({})).toBe(false);
    // The live app's page is as it was.
    expect(onlineApi({}, true)).toBe(LIVE_API);
    // Named "beta <number>" by desktop/dist.ts --beta: it calls as dev, as /next/'s "preview <branch>" does.
    expect(onlineBuild('beta 20261127.1131 ·abc1234')).toBe('dev');
  });

  test('offers COPY MY LIVE SAVE on the beta alone, read from live with a release build', () => {
    expect(liveCopyHere({ VITE_BETA_APP: '1' })).toBe(true);
    expect(liveCopyHere({ VITE_PREVIEW: '1' })).toBe(true);
    expect(betaPage({ VITE_PREVIEW: '1' })).toBe(true);
    expect(liveCopyHere({})).toBe(false);
    expect(liveCopyHere({ DEV: true })).toBe(false);
    expect(liveCopyHere({ DEV: true, VITE_LIVE_API: 'http://127.0.0.1:8788' })).toBe(true);
    expect(liveCopyApi({ VITE_BETA_APP: '1' })).toBe(LIVE_API);
    expect(liveCopyApi({ VITE_BETA_APP: '1', VITE_LIVE_API: 'http://x' })).toBe(LIVE_API);
    expect(liveCopyBuild('20261125.1')).toBe('20261125.1');
    // No release stamped in (a test's loader: undefined takes the stamp, so an empty one stands for it).
    expect(liveCopyBuild('')).toBe(FALLBACK_RELEASE);
    expect(liveCopyBuild('dev')).toBe(FALLBACK_RELEASE);
    // vite.config.ts stamps the changelog's newest release in.
    const newest = (JSON.parse(readFileSync(join(root, 'public/changelog.json'), 'utf8')) as { build: string }[])[0].build;
    expect(liveCopyBuild()).toBe(newest);
  });
});

const electron = (userData: string) => {
  const handlers = new Map<string, (...args: unknown[]) => unknown>();
  const fetches: { url: string; method: string; headers: Record<string, string>; body?: string; bytes?: Uint8Array }[] = [];
  let answer = (url: string): { status: number; body: string } => ({ status: 200, body: url.endsWith('/verify') || url.endsWith('/v1/auth/live') ? JSON.stringify({ account: { id: 'a' }, session: { expires: 1, token: `tok:${new URL(url).host}` } }) : '{}' });
  vi.doMock('electron', () => ({
    app: { getPath: () => userData },
    BrowserWindow: class {},
    shell: {},
    ipcMain: { handle: (name: string, fn: (...args: unknown[]) => unknown) => handlers.set(name, fn) },
    safeStorage: { isEncryptionAvailable: () => true, encryptString: (s: string) => Buffer.from(s), decryptString: (b: Buffer) => b.toString() },
    session: {
      fromPartition: () => ({
        webRequest: { onBeforeRequest: () => {} },
        // Turnstile's window's session refuses every permission it asks for (HOR-9113).
        setPermissionRequestHandler: () => {},
        fetch: async (url: string, init: { method: string; headers: Record<string, string>; body?: string | Uint8Array }) => {
          fetches.push({ url, method: init.method, headers: init.headers, body: typeof init.body === 'string' ? init.body : undefined, ...(init.body instanceof Uint8Array && { bytes: init.body }) });
          const a = answer(url);
          return { status: a.status, text: async () => a.body };
        },
      }),
    },
  }));
  return { handlers, fetches, answerWith: (f: typeof answer) => (answer = f) };
};

/** desktop/online.ts as the beta app (`beta`) or the live app runs it, on a data folder of its own. */
async function app(beta: boolean, d2?: string) {
  vi.resetModules();
  (globalThis as { __D2S_BETA__?: boolean }).__D2S_BETA__ = beta;
  const userData = mkdtempSync(join(tmpdir(), beta ? 'd2s-beta-' : 'd2s-live-'));
  const mock = electron(userData);
  const online = await import('../desktop/online.ts');
  const started = online.startOnline(() => null, d2);
  const page = (server: string, method: string, path: string, body?: string) =>
    mock.handlers.get('app:online')!({ senderFrame: { url: 'app://game/play/index.html' } }, server, 'dev', method, path, body) as Promise<{ status: number | null; body: string | null }>;
  const file = join(userData, 'online', 'session.bin');
  const kept = () => (existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as Record<string, string>) : {});
  return { online, started, page, kept, userData, ...mock };
}

const STAGING = 'https://api-staging.d2survivors.example';
const LIVE = 'https://api.d2survivors.example';
const verify = JSON.stringify({ address: 'a@b.c', code: '123456' });

describe("the beta app and live (desktop/online.ts)", () => {
  afterEach(() => {
    delete (globalThis as { __D2S_BETA__?: boolean }).__D2S_BETA__;
    vi.doUnmock('electron');
    vi.resetModules();
  });

  test('asks live for COPY MY LIVE SAVE\'s reads alone: no play, no write', async () => {
    const a = await app(true);
    try {
      const allowed = (method: string, path: string) => a.online.liveCallAllowed(BETA_IDENTITY, LIVE, method, path);
      for (const [m, p] of [['GET', '/health'], ['GET', '/v1/me'], ['GET', '/v1/notice'], ['GET', '/v1/save/softcore?copy=1'], ['GET', '/v1/save/hardcore?copy=1'], ['POST', '/v1/auth/email/code'], ['POST', '/v1/auth/email/verify'], ['POST', '/v1/auth/handoff'], ['POST', '/v1/auth/sign-out']]) expect(allowed(m, p), `${m} ${p}`).toBe(true);
      for (const [m, p] of [['GET', '/v1/save/softcore'], ['POST', '/v1/save/softcore/actions'], ['POST', '/v1/run/softcore/start'], ['POST', '/v1/run/softcore/batch'], ['POST', '/v1/me/name'], ['DELETE', '/v1/me'], ['POST', '/v1/claim'], ['POST', '/v1/place'], ['POST', '/v1/replays/lease'], ['POST', '/v1/save/softcore/beta-copy'], ['GET', '/v1/save/softcore/actions?copy=1']]) expect(allowed(m, p), `${m} ${p}`).toBe(false);
      // The live app, and the beta app's own server, as ever.
      expect(a.online.liveCallAllowed(LIVE_IDENTITY, LIVE, 'POST', '/v1/save/softcore/actions')).toBe(true);
      expect(allowed('POST', '/v1/save/softcore/actions')).toBe(false);
      expect(a.online.liveCallAllowed(BETA_IDENTITY, STAGING, 'POST', '/v1/save/softcore/actions')).toBe(true);
      // Refused in the main process, never sent.
      const refused = await a.page(LIVE, 'POST', '/v1/save/softcore/actions', '{"base":1,"actions":[]}');
      expect(refused.status).toBe(403);
      expect(a.fetches.some((f) => f.url.startsWith(LIVE))).toBe(false);
      expect((await a.page(LIVE, 'GET', '/v1/save/softcore?copy=1')).status).toBe(200);
      expect(a.fetches.at(-1)!.url).toBe(`${LIVE}/v1/save/softcore?copy=1`);
    } finally {
      rmSync(a.userData, { recursive: true, force: true });
    }
  });

  test("holds live's session in memory alone, its own server's on disk", async () => {
    const a = await app(true);
    try {
      expect((await a.page(STAGING, 'POST', '/v1/auth/email/verify', verify)).status).toBe(200);
      expect((await a.page(LIVE, 'POST', '/v1/auth/email/verify', verify)).status).toBe(200);
      expect(Object.keys(a.kept())).toEqual([STAGING]);
      // Signed in to live for this launch: its read carries live's token.
      await a.page(LIVE, 'GET', '/v1/save/softcore?copy=1');
      expect(a.fetches.at(-1)!.headers.authorization).toBe('Bearer tok:api.d2survivors.example');
      expect(a.online.signedInAt(LIVE)).toBe(true);
      // SIGN OUT of live as the copy's screens close: gone, the beta's kept.
      await a.page(LIVE, 'POST', '/v1/auth/sign-out', '{}');
      expect(a.online.signedInAt(LIVE)).toBe(false);
      expect(Object.keys(a.kept())).toEqual([STAGING]);
    } finally {
      rmSync(a.userData, { recursive: true, force: true });
    }
  });

  test("puts live's session into the beta's one sign-in, to the beta's server alone; the page never sees it", async () => {
    const a = await app(true);
    try {
      // Signed out of live: the one sign-in carries no token, which the beta server refuses.
      await a.page(STAGING, 'POST', '/v1/auth/live', JSON.stringify({ build: '20261125.1' }));
      expect(JSON.parse(a.fetches.at(-1)!.body!)).toEqual({ build: '20261125.1', session: 'bearer', token: '' });
      // Signed in to live (memory alone), then the one sign-in: live's token in its body, the beta's session kept on disk.
      await a.page(LIVE, 'POST', '/v1/auth/email/verify', verify);
      const entered = await a.page(STAGING, 'POST', '/v1/auth/live', JSON.stringify({ build: '20261125.1', token: 'the page has none' }));
      const sent = a.fetches.at(-1)!;
      expect(sent.url).toBe(`${STAGING}/v1/auth/live`);
      expect(JSON.parse(sent.body!)).toEqual({ build: '20261125.1', session: 'bearer', token: 'tok:api.d2survivors.example' });
      expect(entered.body).not.toContain('tok:');
      expect(Object.keys(a.kept())).toEqual([STAGING]);
      expect(a.kept()[STAGING]).toBe('tok:api-staging.d2survivors.example');
      // Never to live itself: the beta app may not call it there, and nothing of live's token goes in its body.
      expect((await a.page(LIVE, 'POST', '/v1/auth/live', '{}')).status).toBe(403);
      expect(a.online.bodyToSend('/v1/auth/live', '{}', null, null)).toBe(JSON.stringify({ session: 'bearer', token: '' }));
    } finally {
      rmSync(a.userData, { recursive: true, force: true });
    }
    // The live app never puts a token in it.
    const l = await app(false);
    try {
      await l.page(LIVE, 'POST', '/v1/auth/email/verify', verify);
      await l.page(STAGING, 'POST', '/v1/auth/live', '{}');
      expect(JSON.parse(l.fetches.at(-1)!.body!).token).toBe('');
    } finally {
      rmSync(l.userData, { recursive: true, force: true });
    }
  });

  test("never reads a live session from disk, and the live app's store is as it was", async () => {
    const live = await app(false);
    try {
      await live.page(LIVE, 'POST', '/v1/auth/email/verify', verify);
      expect(Object.keys(live.kept())).toEqual([LIVE]);
    } finally {
      rmSync(live.userData, { recursive: true, force: true });
    }
    const beta = await app(true);
    try {
      expect(beta.online.keptOnDisk(BETA_IDENTITY, LIVE)).toBe(false);
      expect(beta.online.keptOnDisk(BETA_IDENTITY, STAGING)).toBe(true);
      expect(beta.online.keptOnDisk(LIVE_IDENTITY, LIVE)).toBe(true);
    } finally {
      rmSync(beta.userData, { recursive: true, force: true });
    }
  });

  test("lets COPY TO OFFLINE's and COPY MY LIVE SAVE's read through, and the hand-over carry a whole save", async () => {
    const a = await app(false);
    try {
      expect(a.online.PATH.test('/v1/save/softcore?copy=1')).toBe(true);
      expect(a.online.PATH.test('/v1/save/hardcore?copy=1')).toBe(true);
      expect(a.online.PATH.test('/v1/save/softcore?copy=2')).toBe(false);
      expect(a.online.PATH.test('/v1/save/softcore/beta-copy')).toBe(true);
      expect(a.online.bodyMost('/v1/save/softcore/beta-copy')).toBe(2 * 1024 * 1024);
      expect(a.online.bodyMost('/v1/save/softcore/actions')).toBe(65_536);
      // The server's own most, as online/src/http.ts says it (read as text: the Worker's types aren't this project's).
      expect(readFileSync(join(root, 'online/src/http.ts'), 'utf8')).toContain('export const BETA_COPY_BODY_MOST = 2 * 1024 * 1024;');
      expect(a.online.BETA_COPY_BODY_MOST).toBe(2 * 1024 * 1024);
    } finally {
      rmSync(a.userData, { recursive: true, force: true });
    }
  });

  test("sends its extraction's sim pack to the beta's server alone, with its token, where it's the page's game data", async () => {
    // A small extraction as the app's userData/d2.
    const d2 = mkdtempSync(join(tmpdir(), 'd2s-beta-d2-'));
    writeFileSync(join(d2, 'monsters.json'), '{"zombie":1}');
    writeFileSync(join(d2, 'items.json'), '{"sword":2}');
    const { makePack } = (await import('../tools/replay/bundle.ts' as string)) as { makePack(d2: string): { id: string } };
    const made = makePack(d2);
    const pack = (a: Awaited<ReturnType<typeof app>>, server: string, data = made.id) =>
      a.handlers.get('app:beta-pack')!({ senderFrame: { url: 'app://game/play/index.html' } }, server, 'dev', data) as Promise<{ status: number | null; body: string | null }>;
    const beta = await app(true, d2);
    try {
      await beta.page(STAGING, 'POST', '/v1/auth/email/verify', verify);
      beta.answerWith(() => ({ status: 200, body: JSON.stringify({ data: made.id, stored: true }) }));
      const sent = await pack(beta, STAGING);
      expect(sent.status).toBe(200);
      const call = beta.fetches.at(-1)!;
      expect(call.url).toBe(`${STAGING}/v1/beta/pack?data=${made.id}`);
      expect(call.headers.authorization).toBe(`Bearer tok:${new URL(STAGING).host}`);
      expect(call.headers['content-type']).toBe('application/gzip');
      expect(JSON.parse(gunzipSync(call.bytes!).toString('utf8'))).toEqual(made);
      // Never to live, never for other data than the folder's.
      const before = beta.fetches.length;
      expect((await pack(beta, LIVE)).status).toBe(400);
      expect((await pack(beta, STAGING, '0123456789abcdef')).status).toBe(409);
      expect(beta.fetches.length).toBe(before);
    } finally {
      rmSync(beta.userData, { recursive: true, force: true });
    }
    // The live app sends none.
    const live = await app(false, d2);
    try {
      expect((await pack(live, STAGING)).status).toBe(400);
      expect(live.fetches.length).toBe(0);
    } finally {
      rmSync(live.userData, { recursive: true, force: true });
      rmSync(d2, { recursive: true, force: true });
    }
  });
});
