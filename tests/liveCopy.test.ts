// The beta's COPY MY LIVE SAVE (HOR-8709): the beta's account panel offers it; its screens are PLAY ONLINE's on live's
// server, their sign-in saying it's live's, then the copy's modes, each read from live read-only (COPY TO OFFLINE's read)
// and handed to the beta server; a beta save that holds progress is replaced only after D2's popup says what each holds,
// CANCEL first. Live is never written to: the live client is asked its account and `load(mode, copy)` alone. And the
// live client names a release, asking again with the one live says it serves where that's newer. And the beta's one
// sign-in: PLAY ONLINE's sign-in on the beta is live's, entered on the beta with live's session, the live saves copied
// the first time, straight in after; live's session held in the page's memory alone, never stored, no cookie.
// Drawn on a stand-in surface, as tests/onlineScreen.test.ts draws PLAY ONLINE's.
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Answer, OnlineAccount, OnlineClient, Transport } from '../src/game/online/api.ts';
import type { Context } from '../src/game/frontend/screens.ts';
import { CLOSING_DAY } from '../src/game/online/closing.ts';

// Online play open, whatever today is (HOR-9749: a page opens online until the closing dates, closing.ts).
beforeEach(() => void vi.useFakeTimers({ toFake: ['Date'], now: CLOSING_DAY - 10 * 86_400_000 }));
afterEach(() => void vi.useRealTimers());

vi.mock('../src/game/audio.ts', () => ({ play: () => {}, playMusic: () => {}, audioSettings: () => ({}), setMuted: () => {}, setVolumes: () => {} }));
vi.mock('../src/game/frontend/subtitle.ts', () => ({ drawSubtitle: () => {} }));
vi.mock('../src/game/frontend/updates.ts', () => ({ updates: { ready: null, available: false, restart: () => {} } }));

/** The screen's field, as the page has it: typed in, Enter pressed. */
type Field = { value: string; keydown?: (e: { key: string; stopPropagation(): void }) => void };
let fields: Field[] = [];
beforeEach(() => {
  fields = [];
  vi.stubGlobal('document', {
    createElement: () => {
      const field: Field & Record<string, unknown> = { value: '', style: {}, isConnected: false, remove: () => {}, focus: () => {} };
      field.addEventListener = (_: string, run: Field['keydown']) => (field.keydown = run);
      fields.push(field);
      return field;
    },
    body: { append: () => {} },
    visibilityState: 'visible',
    activeElement: null,
    addEventListener: () => {},
    removeEventListener: () => {},
  });
  vi.stubGlobal('requestAnimationFrame', () => {});
});

const { freshSave } = await import('../src/game/meta.ts');
const { onlineScreen } = await import('../src/game/frontend/onlineScreen.ts');
const { LIVE_COPY, LIVE_COPY_REFUSED, betaNow, copiedToBeta, liveNow, nothingLive, replaceBeta, COPY, PROFILE, BETA_SIGN_IN, BETA_WELCOME, copiedFirst, copyFailedFirst, REFUSED, SIGN_IN, ACCOUNT: ACCOUNT_LINES } = await import('../src/game/online/lines.ts');
const { copyLiveSaves, enterWithLive, liveCopyClient, liveTransport } = await import('../src/game/online/liveCopy.ts');
const { OnlineClient: Client, webTransport } = await import('../src/game/online/api.ts');
// The build the page asks live with: the changelog's newest release, as vite.config.ts stamps it (each release moves it).
const { liveCopyBuild } = await import('../src/game/online/config.ts');
const STAMPED = liveCopyBuild();

function context() {
  const texts: string[] = [];
  const surface = {
    view: { portrait: false, x: 0, y: 0, width: 800, height: 600, scale: 1, top: 0, bottom: 600 },
    ui: { fonts: {} },
    color: (name: string) => name,
    text: (text: string) => (texts.push(text), { text, width: text.length * 8, height: 16 }),
    picture: () => {},
    image: () => ({ complete: false }),
    anim: () => {},
    print: (_g: unknown, text: string) => void texts.push(text),
    printFit: (_g: unknown, text: string) => void texts.push(text),
    target: () => {},
    place: () => {},
  };
  const nav = { heroSelect: vi.fn(), online: vi.fn(), offline: vi.fn(), options: vi.fn(), saves: vi.fn(), news: vi.fn() };
  const manifest = { menu: 'menu.png', logo: { x: 150, y: 30, layers: [] }, buttons: { wide: ['w', 'w2'], medium: ['m', 'm2'] }, popup: undefined };
  const c = { surface, manifest, nav } as unknown as Context;
  const g = new Proxy({}, { get: () => () => ({ addColorStop: () => {} }) }) as unknown as CanvasRenderingContext2D;
  const frame = (screen: { draw(g: CanvasRenderingContext2D, t: number): void }) => {
    texts.length = 0;
    screen.draw(g, 1);
    return [...texts];
  };
  return { c, frame };
}

const settled = async () => {
  for (let i = 0; i < 8; i++) await new Promise((resolve) => setTimeout(resolve, 0));
};
const press = (screen: { key?: (e: KeyboardEvent, t: number) => boolean }, code: string) => screen.key!({ code, key: code, preventDefault: () => {} } as unknown as KeyboardEvent, 1);
const save = (gold: number) => JSON.parse(JSON.stringify({ ...freshSave(false, 1_763_000_000), gold, ranks: { strength: 3 } })) as Record<string, unknown>;
const ACCOUNT: OnlineAccount = { id: 'live1', name: 'Deckard', created: 1, state: 'active', claimed: true };

/** Live's server as the copy meets it: every call it's asked, by name. */
function live(saves: Record<string, Record<string, unknown>>, account: OnlineAccount | null = ACCOUNT) {
  const calls: string[] = [];
  const client = {
    standing: vi.fn(async () => ({ status: 404, body: { error: 'not_found' } })),
    me: vi.fn(async () => (calls.push('me'), account ? { status: 200, body: { account, methods: ['email'] } } : { status: 401, body: { error: 'unauthorized' } })),
    load: vi.fn(async (mode: string, copy: boolean) => (calls.push(`load:${mode}:${copy}`), { status: 200, body: { version: 3, hash: 'h', save: saves[mode] } })),
    notice: vi.fn(async () => (calls.push('notice'), { status: 200, body: { shut: true } })),
  };
  return { client: client as unknown as OnlineClient, calls };
}
const menuOf = (client: OnlineClient) => ({ client, lang: () => 'en' as const, enter: vi.fn(), claims: () => [], turnstile: async () => 'token' });

describe('COPY MY LIVE SAVE (HOR-8709)', () => {
  test("the beta's account panel offers it, where the beta gives the way, and opens its screens", async () => {
    const { c, frame } = context();
    const beta = live({});
    const opened = vi.fn();
    const screen = onlineScreen(c, { ...menuOf(beta.client), liveCopy: opened }, () => {}, ACCOUNT);
    const drawn = frame(screen);
    expect(drawn).toEqual(expect.arrayContaining(['SOFTCORE', 'HARDCORE', LIVE_COPY.stone, PROFILE.title, 'BACK']));
    expect(drawn.indexOf(LIVE_COPY.stone)).toBeLessThan(drawn.indexOf(PROFILE.title));
    press(screen, 'ArrowDown');
    press(screen, 'ArrowDown');
    press(screen, 'ArrowDown');
    press(screen, 'Enter');
    expect(opened).toHaveBeenCalledOnce();
    // Off the beta, never.
    expect(frame(onlineScreen(c, menuOf(beta.client), () => {}, ACCOUNT))).not.toContain(LIVE_COPY.stone);
  });

  test("signed out of live, its sign-in says it's live's, and only reads", async () => {
    const { c, frame } = context();
    const l = live({}, null);
    const screen = onlineScreen(c, menuOf(l.client), () => {}, null, { give: vi.fn(), copied: vi.fn() });
    await settled();
    const drawn = frame(screen);
    expect(drawn).toEqual(expect.arrayContaining([LIVE_COPY.title, LIVE_COPY.signIn]));
    // Live's shut panel isn't asked: the copy's read is answered while live is shut.
    expect(l.calls).toEqual(['me']);
  });

  test('a beta save that holds progress is replaced only after the popup, CANCEL first; then copied, and the beta takes it from there', async () => {
    const { c, frame } = context();
    const l = live({ softcore: save(5_000), hardcore: JSON.parse(JSON.stringify(freshSave(true, 1))) as Record<string, unknown> });
    const give = vi.fn(async (_mode: string, _save: Record<string, unknown>, replace: boolean): Promise<Answer<{ copied?: boolean; held?: { gold: number; upgrades: number; gear: number } }>> =>
      replace ? { status: 200, body: { copied: true } } : { status: 409, body: { error: 'beta_held', held: { gold: 77, upgrades: 1, gear: 2 } } },
    );
    const copied = vi.fn();
    const back = vi.fn();
    const screen = onlineScreen(c, menuOf(l.client), back, null, { give, copied });
    await settled();
    // Signed in to live: the copy's modes at once, the live account's name in gold.
    expect(frame(screen)).toEqual(expect.arrayContaining([LIVE_COPY.title, LIVE_COPY.line, 'Deckard', LIVE_COPY.grey, 'SOFTCORE', 'HARDCORE', 'BACK']));
    // HARDCORE: nothing on live yet, said under the panel, nothing handed over.
    press(screen, 'ArrowDown');
    press(screen, 'ArrowDown');
    press(screen, 'Enter');
    await settled();
    expect(frame(screen)).toContain(nothingLive('hardcore'));
    expect(give).not.toHaveBeenCalled();
    // SOFTCORE: read read-only, handed over, refused as held: the popup says what each holds.
    press(screen, 'ArrowUp');
    press(screen, 'Enter');
    await settled();
    expect(l.calls).toContain('load:softcore:true');
    expect(give).toHaveBeenLastCalledWith('softcore', expect.objectContaining({ gold: 5_000 }), false);
    const asked = frame(screen);
    expect(asked).toEqual(expect.arrayContaining([replaceBeta('softcore').title, replaceBeta('softcore').text, betaNow(77, 1, 2), liveNow(5_000, 3, 0), "This can't be undone.", 'CANCEL', COPY.confirm]));
    expect(asked.indexOf('CANCEL')).toBeLessThan(asked.indexOf(COPY.confirm));
    // Esc takes CANCEL: nothing more handed over.
    press(screen, 'Escape');
    expect(give).toHaveBeenCalledOnce();
    // Again, and COPY this time: replaced, then the copied popup, whose OK hands back to the beta.
    press(screen, 'Enter');
    await settled();
    press(screen, 'ArrowDown');
    press(screen, 'ArrowDown');
    press(screen, 'Enter');
    await settled();
    expect(give).toHaveBeenLastCalledWith('softcore', expect.objectContaining({ gold: 5_000 }), true);
    expect(frame(screen)).toEqual(expect.arrayContaining([copiedToBeta('softcore').title, copiedToBeta('softcore').text]));
    press(screen, 'Enter');
    expect(copied).toHaveBeenCalledWith('softcore');
    expect(back).not.toHaveBeenCalled();
    // Live was asked its account and the reads, nothing else.
    expect(l.calls.every((call) => call === 'me' || call.startsWith('load:'))).toBe(true);
    expect(l.calls.filter((call) => call.startsWith('load:')).every((call) => call.endsWith(':true'))).toBe(true);
  });

  test("the beta server's refusals said under the panel", async () => {
    const { c, frame } = context();
    const l = live({ softcore: save(10) });
    const give = vi.fn(async () => ({ status: 409, body: { error: 'run_open' } }) as Answer);
    const screen = onlineScreen(c, menuOf(l.client), () => {}, null, { give, copied: vi.fn() });
    await settled();
    press(screen, 'ArrowDown');
    press(screen, 'Enter');
    await settled();
    expect(frame(screen)).toContain(LIVE_COPY_REFUSED.run_open);
  });
});

describe("the live client's build (HOR-8709)", () => {
  test('names a release, and asks again with the one live serves where it says the first is too old', async () => {
    const builds: string[] = [];
    const make = (build: string): Transport => ({
      call: async () => {
        builds.push(build);
        return build === '20261125.1' ? { status: 426, body: { error: 'build_old', minBuild: '20261201.2' } } : { status: 200, body: { ok: true } };
      },
    });
    const t = liveTransport(make, '20261125.1');
    expect((await t.call('GET', '/v1/save/softcore?copy=1')).status).toBe(200);
    expect((await t.call('GET', '/v1/me')).status).toBe(200);
    expect(builds).toEqual(['20261125.1', '20261201.2', '20261201.2']);
  });

  test('asks once more at most, and never for a build that isn\'t a release', async () => {
    let asked = 0;
    const t = liveTransport(() => ({ call: async () => (asked++, { status: 426, body: { error: 'build_old', minBuild: null } }) }), '20261125.1');
    expect((await t.call('GET', '/v1/me')).status).toBe(426);
    expect(asked).toBe(1);
  });
});

const type = async (value: string) => {
  const field = fields.at(-1)!;
  field.value = value;
  field.keydown!({ key: 'Enter', stopPropagation: () => {} });
  await settled();
};
const BETA_ACCOUNT: OnlineAccount = { id: 'aBeta', name: 'Deckard', created: 2, state: 'active', claimed: true };

/** The beta's PLAY ONLINE with its one sign-in: the beta's server (signed in or not), live's, and the hooks. */
function betaMenu(options: { signedIn?: boolean; fresh?: boolean; entered?: Answer; copied?: { copied: ('softcore' | 'hardcore')[]; nothing: ('softcore' | 'hardcore')[]; failed: { mode: 'softcore' | 'hardcore'; error: string }[] } } = {}) {
  const calls: string[] = [];
  let signedIn = !!options.signedIn;
  const beta = {
    standing: vi.fn(async () => ({ status: 404, body: { error: 'not_found' } })),
    me: vi.fn(async () => (calls.push('beta:me'), signedIn ? { status: 200, body: { account: BETA_ACCOUNT } } : { status: 401, body: { error: 'unauthorized' } })),
    notice: vi.fn(async () => ({ status: 200, body: { shut: false } })),
    requestCode: vi.fn(async () => (calls.push('beta:code'), { status: 202, body: {} })),
    verify: vi.fn(async () => (calls.push('beta:verify'), { status: 200, body: {} })),
    signOut: vi.fn(async () => (calls.push('beta:signOut'), { status: 200, body: {} })),
    claim: vi.fn(async () => ({ status: 200, body: { granted: [], refused: [] } })),
  };
  const liveAuth = {
    requestCode: vi.fn(async () => (calls.push('live:code'), { status: 202, body: { attempt: 'at1' } })),
    verify: vi.fn(async () => (calls.push('live:verify'), { status: 200, body: { account: ACCOUNT, created: false } })),
  };
  const enter = vi.fn(async () => {
    calls.push('enter');
    const answer = options.entered ?? { status: 200, body: { account: BETA_ACCOUNT, created: !!options.fresh, fresh: !!options.fresh } };
    if (answer.status === 200) signedIn = true;
    return answer;
  });
  const copy = vi.fn(async () => (calls.push('copy'), options.copied ?? { copied: ['softcore' as const], nothing: ['hardcore' as const], failed: [] }));
  const liveSignOut = vi.fn(async () => (calls.push('live:signOut'), { status: 200, body: {} }));
  const menu = {
    client: beta as unknown as OnlineClient,
    lang: () => 'en' as const,
    enter: vi.fn(),
    claims: () => [],
    turnstile: async () => 'token',
    live: { auth: liveAuth as unknown as OnlineClient, enter, copy, signOut: liveSignOut },
  };
  return { menu, calls, enter, copy, liveSignOut };
}

describe("the beta's one sign-in (HOR-8709)", () => {
  test("signed out, PLAY ONLINE's sign-in says it's the live account; the code is live's; the first entry copies, then the account's panel", async () => {
    const { c, frame } = context();
    const b = betaMenu({ fresh: true });
    const screen = onlineScreen(c, b.menu, () => {});
    await settled();
    // No Google or Discord in this stand-in: the address at once, saying it's live's account.
    expect(frame(screen)).toEqual(expect.arrayContaining([SIGN_IN.title, BETA_SIGN_IN.line, SIGN_IN.hint]));
    await type('hero@example.com');
    await type('123456');
    // The code asked of live and checked there; never the beta's own sign-in.
    expect(b.calls).toEqual(['beta:me', 'live:code', 'live:verify', 'enter', 'copy']);
    // The account's panel under the first entry's popup: what the beta is, what was copied.
    const drawn = frame(screen);
    expect(drawn).toEqual(expect.arrayContaining([BETA_WELCOME.title, BETA_WELCOME.line, copiedFirst('softcore')]));
    expect(drawn).not.toContain(copiedFirst('hardcore'));
    press(screen, 'Enter');
    expect(frame(screen)).toEqual(expect.arrayContaining(['Deckard', ACCOUNT_LINES.line, 'SOFTCORE', 'HARDCORE']));
  });

  test('a copy that fails is said in the popup, and still lets them in', async () => {
    const { c, frame } = context();
    const b = betaMenu({ fresh: true, copied: { copied: [], nothing: [], failed: [{ mode: 'softcore', error: 'bad_save' }, { mode: 'hardcore', error: 'unreachable' }] } });
    const screen = onlineScreen(c, b.menu, () => {});
    await settled();
    await type('hero@example.com');
    await type('123456');
    const drawn = frame(screen);
    expect(drawn).toEqual(expect.arrayContaining([BETA_WELCOME.title, copyFailedFirst('softcore'), copyFailedFirst('hardcore')]));
    press(screen, 'Enter');
    expect(frame(screen)).toEqual(expect.arrayContaining(['SOFTCORE', 'HARDCORE', 'BACK']));
  });

  test('nothing on live to copy says so; an account that holds something already is entered without a copy or popup', async () => {
    const { c, frame } = context();
    const empty = betaMenu({ fresh: true, copied: { copied: [], nothing: ['softcore', 'hardcore'], failed: [] } });
    const first = onlineScreen(c, empty.menu, () => {});
    await settled();
    await type('hero@example.com');
    await type('123456');
    expect(frame(first)).toContain(BETA_WELCOME.nothing);
    const held = betaMenu({ fresh: false });
    const later = onlineScreen(c, held.menu, () => {});
    await settled();
    await type('hero@example.com');
    await type('123456');
    expect(held.copy).not.toHaveBeenCalled();
    const drawn = frame(later);
    expect(drawn).not.toContain(BETA_WELCOME.title);
    expect(drawn).toEqual(expect.arrayContaining(['SOFTCORE', 'HARDCORE']));
  });

  test('signed in to the beta already, straight in: no sign-in, no copy', async () => {
    const { c, frame } = context();
    const b = betaMenu({ signedIn: true });
    const screen = onlineScreen(c, b.menu, () => {});
    await settled();
    expect(frame(screen)).toEqual(expect.arrayContaining(['Deckard', 'SOFTCORE', 'HARDCORE']));
    expect(b.calls).toEqual(['beta:me']);
  });

  test("a live session the beta server refuses goes back to the sign-in, saying why", async () => {
    const { c, frame } = context();
    const b = betaMenu({ entered: { status: 401, body: { error: 'live_refused' } } });
    const screen = onlineScreen(c, b.menu, () => {});
    await settled();
    await type('hero@example.com');
    await type('123456');
    expect(b.copy).not.toHaveBeenCalled();
    expect(frame(screen)).toEqual(expect.arrayContaining([BETA_SIGN_IN.line, REFUSED.live_refused]));
  });

  test("signing out of the beta drops live's session too", async () => {
    const { c } = context();
    const b = betaMenu({ signedIn: true });
    const screen = onlineScreen(c, b.menu, () => {}, BETA_ACCOUNT);
    // ACCOUNT, then SIGN OUT.
    press(screen, 'ArrowDown');
    press(screen, 'ArrowDown');
    press(screen, 'ArrowDown');
    press(screen, 'Enter');
    await settled();
    press(screen, 'ArrowDown');
    press(screen, 'Enter');
    await settled();
    expect(b.calls).toEqual(expect.arrayContaining(['beta:signOut', 'live:signOut']));
  });
});

describe("the one sign-in's calls (HOR-8709)", () => {
  /** A client whose calls are answered by `answer`, each one kept. */
  const client = (answer: (method: string, path: string, body: unknown) => Answer, held?: string) => {
    const calls: { method: string; path: string; body: unknown }[] = [];
    const transport: Transport = { call: async (method, path, body) => (calls.push({ method, path, body }), answer(method, path, body)), ...(held !== undefined && { held: () => held, build: () => '20261201.2' }) };
    return { client: new Client(transport), calls };
  };

  test("enters the beta with live's session as the page holds it, and the build live is asked with", async () => {
    const live = client(() => ({ status: 200, body: {} }), 'live-token');
    const beta = client(() => ({ status: 200, body: { account: BETA_ACCOUNT, created: true, fresh: true } }));
    const answer = await enterWithLive(live.client, beta.client);
    expect(answer.body.fresh).toBe(true);
    expect(beta.calls).toEqual([{ method: 'POST', path: '/v1/auth/live', body: { token: 'live-token', build: '20261201.2' } }]);
    expect(live.calls).toEqual([]);
    // The desktop app's page holds none: its main process puts it in.
    const app = client(() => ({ status: 200, body: {} }));
    await enterWithLive(client(() => ({ status: 200, body: {} })).client, app.client);
    expect((app.calls[0].body as Record<string, unknown>).token).toBeUndefined();
  });

  test('the first copy reads each mode read-only from live and hands over what holds progress, never replacing', async () => {
    const live = client((_m, path) => (path.startsWith('/v1/save/softcore') ? { status: 200, body: { save: save(500) } } : { status: 200, body: { save: JSON.parse(JSON.stringify(freshSave(true, 1))) } }));
    const beta = client(() => ({ status: 200, body: { copied: true } }));
    expect(await copyLiveSaves(live.client, beta.client)).toEqual({ copied: ['softcore'], nothing: ['hardcore'], failed: [] });
    expect(live.calls.map((c) => `${c.method} ${c.path}`)).toEqual(['GET /v1/save/softcore?copy=1', 'GET /v1/save/hardcore?copy=1']);
    expect(beta.calls.map((c) => [c.path, (c.body as { replace?: boolean }).replace])).toEqual([['/v1/save/softcore/beta-copy', undefined]]);
    // A read that fails, or a hand-over refused, is said; a beta save that holds progress is left as it is.
    const away = client((_m, path) => (path.startsWith('/v1/save/softcore') ? { status: null, body: {} } : { status: 200, body: { save: save(9) } }));
    const refusing = client(() => ({ status: 400, body: { error: 'bad_save' } }));
    expect(await copyLiveSaves(away.client, refusing.client)).toEqual({ copied: [], nothing: [], failed: [{ mode: 'softcore', error: 'unreachable' }, { mode: 'hardcore', error: 'bad_save' }] });
    const holding = client(() => ({ status: 409, body: { error: 'beta_held', held: { gold: 1, upgrades: 0, gear: 0 } } }));
    expect(await copyLiveSaves(live.client, holding.client)).toEqual({ copied: [], nothing: ['softcore', 'hardcore'], failed: [] });
  });

  test("the website's client to live holds its session in memory alone: a bearer token, no cookie, nothing stored, kept across a newer build", async () => {
    const stored: Record<string, string> = {};
    vi.stubGlobal('sessionStorage', { getItem: (k: string) => stored[k] ?? null, setItem: (k: string, v: string) => void (stored[k] = v), removeItem: (k: string) => void delete stored[k] });
    vi.stubGlobal('location', { hostname: 'd2survivors.example' });
    const sent: { url: string; credentials: string; authorization?: string; build: string; body?: string }[] = [];
    vi.stubGlobal('fetch', async (url: string, init: RequestInit & { headers: Record<string, string> }) => {
      sent.push({ url, credentials: String(init.credentials), authorization: init.headers.authorization, build: init.headers['x-d2s-build'], body: init.body as string | undefined });
      if (url.endsWith('/v1/auth/email/verify')) return new Response(JSON.stringify({ account: ACCOUNT, session: { expires: 1, token: 'live-tok' } }), { status: 200 });
      if (init.headers['x-d2s-build'] === STAMPED && url.endsWith('/v1/me')) return new Response(JSON.stringify({ error: 'build_old', minBuild: '20261201.2' }), { status: 426 });
      return new Response(JSON.stringify({ account: ACCOUNT }), { status: 200 });
    });
    try {
      const live = liveCopyClient('https://api.d2survivors.example');
      expect(live.transport.held!()).toBeNull();
      const verified = await live.verify('a@b.c', '123456');
      // The page never shows the token, and it asked for a bearer one though live is the same site.
      expect((verified.body as { session?: { token?: string } }).session?.token).toBeUndefined();
      expect(JSON.parse(sent[0].body!).session).toBe('bearer');
      expect(live.transport.held!()).toBe('live-tok');
      // Live's 426 makes a transport for a newer build: the same session goes with it.
      expect((await live.me()).status).toBe(200);
      expect(sent.slice(1).map((s) => [s.build, s.authorization])).toEqual([
        [STAMPED, 'Bearer live-tok'],
        ['20261201.2', 'Bearer live-tok'],
      ]);
      expect(live.transport.build!()).toBe('20261201.2');
      expect(sent.every((s) => s.credentials === 'omit')).toBe(true);
      expect(stored).toEqual({});
      // Signed out: gone.
      await live.signOut();
      expect(live.transport.held!()).toBeNull();
      // The build's own website client is as ever: the cookie, no token held.
      expect(webTransport('https://api-staging.d2survivors.example', 'dev', 'd2survivors.example', null).held).toBeUndefined();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
