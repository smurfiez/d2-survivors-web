// The fork's game-side UI ports: mobile entry, hidden replay toggle, root-relative setup links, open online dates,
// passkey sign-in and Electrobun bridge, runtime API base/build id, Ko-fi removal and framara credit.
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Context } from '../src/game/frontend/screens.ts';
import type { OnlineAccount, OnlineClient } from '../src/game/online/api.ts';

vi.mock('../src/game/audio.ts', () => ({ play: () => {}, playMusic: () => {}, audioSettings: () => ({}), canMixMusic: () => false, setMuted: () => {}, setVolumes: () => {}, setOtherMusic: () => {}, loadSounds: () => {}, addAudio: () => {} }));
vi.mock('../src/game/frontend/subtitle.ts', () => ({ drawSubtitle: () => {} }));
vi.mock('../src/game/frontend/updates.ts', () => ({ updates: { ready: null, available: false, restart: () => {} } }));

import { closingNow, closingSoon, CLOSED_FROM, CLOSING_DAY, copiesOver, COPIES_OVER, onlineClosed, onlineOffered } from '../src/game/online/closing.ts';
import { LIVE_API, onlineApi, onlineBuild, STAGING_API } from '../src/game/online/config.ts';
import { KOFI, kofiAskDue, KOFI_ASK_KEY } from '../src/game/frontend/kofiAsk.ts';
import { optionRows } from '../src/game/frontend/optionRows.ts';
import { electrobunSignInCancel, signInUrl } from '../src/game/online/providerSignIn.ts';
import { AUTHOR, AUTHOR_CREDIT, AUTHOR_URL, menuScreen, optionsScreen, titleScreen } from '../src/game/frontend/screens.ts';
import { onSetupPage } from '../src/game/ownFiles/choice.ts';
import { isHandheld } from '../src/game/device.ts';
import { onlineScreen } from '../src/game/frontend/onlineScreen.ts';
import { CLOSING } from '../src/game/online/lines.ts';

/** Mirrors tools/browser/lib/transform.mjs hasRelativeSetupLink: a setup.html URL resolved against document.baseURI. */
function hasRelativeSetupLink(text: string): boolean {
  let idx = text.indexOf('document.baseURI');
  while (idx !== -1) {
    const start = text.lastIndexOf('new URL(', idx);
    if (start !== -1) {
      const between = text.slice(start, idx);
      if (!between.includes(');') && between.includes('setup.html')) return true;
    }
    idx = text.indexOf('document.baseURI', idx + 1);
  }
  return false;
}

/** A page's input and body stubs for onlineScreen's DOM field. */
interface Field {
  value: string;
  placeholder?: string;
  style: Record<string, string>;
  disabled?: boolean;
  isConnected: boolean;
  focused: number;
  keydown?: (e: { key: string; stopPropagation(): void }) => void;
}
let fields: Field[] = [];
const page = { visibility: 'visible' as 'visible' | 'hidden', active: null as Field | null, frames: [] as (() => void)[] };

beforeEach(() => {
  fields = [];
  Object.assign(page, { visibility: 'visible', active: null, frames: [] });
  vi.stubGlobal('document', {
    createElement: () => {
      const field: Field = { value: '', style: {}, isConnected: false, focused: 0 };
      fields.push(field);
      return Object.assign(field, {
        addEventListener: (_: string, run: Field['keydown']) => (field.keydown = run),
        remove: () => void (field.isConnected = false),
        focus: () => {
          field.focused++;
          page.active = field;
        },
      });
    },
    body: { append: (field: Field) => void (field.isConnected = true) },
    get visibilityState() {
      return page.visibility;
    },
    get activeElement() {
      return page.active;
    },
    addEventListener: () => {},
    removeEventListener: () => {},
  });
  vi.stubGlobal('requestAnimationFrame', (run: () => void) => {
    page.frames.push(run);
    return 0;
  });
});

const ownGlobals = ['__d2ApiBase', '__d2Build', '__d2sElectrobunSignIn', '__d2sElectrobunSignInCancel'] as const;
const savedGlobals = new Map<string, { had: boolean; value: unknown }>();
for (const key of ownGlobals) {
  savedGlobals.set(key, { had: Object.prototype.hasOwnProperty.call(globalThis, key), value: (globalThis as Record<string, unknown>)[key] });
}
afterEach(() => {
  vi.useRealTimers();
  for (const key of ownGlobals) {
    const saved = savedGlobals.get(key)!;
    if (saved.had) (globalThis as Record<string, unknown>)[key] = saved.value;
    else delete (globalThis as Record<string, unknown>)[key];
  }
});

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const settled = async () => {
  for (let i = 0; i < 6; i++) await settle();
};
const press = (screen: { key?: (e: KeyboardEvent, t: number) => boolean }, code: string) => screen.key!({ code, key: code, preventDefault: () => {} } as unknown as KeyboardEvent, 1);

/** A stand-in surface and context for menu/online screens, as the existing onlineScreen tests use. */
function screenContext(options: { online?: { here: boolean }; captureImages?: { text: string; x: number; y: number; width: number; height: number }[] } = {}) {
  const texts: string[] = [];
  const stones: { label: string; x: number; y: number; width: number }[] = [];
  const surface = {
    view: { portrait: false, x: 0, y: 0, width: 800, height: 600, scale: 1, top: 0, bottom: 600 },
    ui: { fonts: {} },
    color: (name: string) => name,
    text: (text: string) => {
      texts.push(text);
      return { text, width: text.length * 8, height: 16 };
    },
    picture: () => {},
    image: () => ({ complete: false }),
    anim: () => {},
    print: (_g: unknown, text: string) => void texts.push(text),
    printFit: (_g: unknown, text: string) => void texts.push(text),
    target: (label: string, x: number, y: number, width: number) => void stones.push({ label, x, y, width }),
    place: () => {},
  };
  const nav = {
    title: vi.fn(),
    menu: vi.fn(),
    heroSelect: vi.fn(),
    online: vi.fn(),
    offline: vi.fn(),
    mobile: vi.fn(),
    options: vi.fn(),
    news: vi.fn(),
    ownFiles: vi.fn(),
    saves: vi.fn(),
    report: vi.fn(),
  };
  const logo = { x: 150, y: 30, layers: [] };
  const manifest = { title: 'title.png', menu: 'menu.png', logo, buttons: { wide: ['w', 'w2'], medium: ['m', 'm2'] }, popup: undefined };
  const c = { surface, manifest, nav, ...(options.online && { online: options.online }) } as unknown as Context;
  const drawImage = (image: { text?: string; width?: number; height?: number }, x: number, y: number) => {
    if (image && typeof image.text === 'string' && options.captureImages) {
      options.captureImages.push({ text: image.text, x, y, width: image.width ?? 0, height: image.height ?? 0 });
    }
  };
  const g = new Proxy({ drawImage, fillRect: () => {} } as Record<string, unknown>, {
    get: (target, prop) => (prop in target ? target[prop as string] : () => ({ addColorStop: () => {} })),
  }) as unknown as CanvasRenderingContext2D;
  const frame = (screen: { draw(g: CanvasRenderingContext2D, t: number): void }) => {
    texts.length = 0;
    stones.length = 0;
    screen.draw(g, 1);
    return [...texts];
  };
  const column = (screen: { draw(g: CanvasRenderingContext2D, t: number): void }) => (frame(screen), [...stones]);
  return { c, nav, frame, column, g };
}

describe('online schedule stays open', () => {
  test('the closing dates are pushed to 2098/2099 so online never closes in 2027+', () => {
    expect(new Date(CLOSING_DAY).getUTCFullYear()).toBe(2098);
    expect(new Date(CLOSED_FROM).getUTCFullYear()).toBe(2099);
    expect(new Date(COPIES_OVER).getUTCFullYear()).toBe(2099);
    for (const year of [2027, 2030, 2050, 2097]) {
      const at = Date.UTC(year, 11, 31, 12);
      expect(onlineClosed(at), String(year)).toBe(false);
      expect(copiesOver(at), String(year)).toBe(false);
      expect(closingSoon(at), String(year)).toBe(false);
      expect(closingNow(at), String(year)).toBe(false);
      expect(onlineOffered(at), String(year)).toBe(true);
    }
    expect(onlineClosed(CLOSED_FROM)).toBe(true);
    expect(copiesOver(COPIES_OVER)).toBe(true);
  });

  test('the Account screen never shows the December 31 closing notice, even near the date', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: CLOSING_DAY - 10 * 86_400_000 });
    const { c, frame } = screenContext({ online: { here: false } });
    const account: OnlineAccount = { id: 'a1', name: 'Deckard', created: 1, state: 'active', claimed: true };
    const client = {
      standing: vi.fn(async () => ({ status: 404, body: {} })),
      me: vi.fn(async () => ({ status: 200, body: { account, methods: ['email'] } })),
    } as unknown as OnlineClient;
    const screen = onlineScreen(c, { client, lang: () => 'en' as const, enter: vi.fn(), claims: () => [], turnstile: async () => '' }, () => {});
    await settled();
    const shown = frame(screen);
    expect(shown).not.toContain(CLOSING.soon);
    expect(shown).not.toContain(CLOSING.how);
  });
});

describe('passkey sign-in', () => {
  test('the sign-in screen hides EMAIL and PASSKEY for now, while the provider label map still knows Passkey', async () => {
    const { c, frame } = screenContext({ online: { here: false } });
    const account: OnlineAccount = { id: 'a1', name: 'Deckard', created: 1, state: 'active', claimed: true };
    let calls = 0;
    const client = {
      standing: vi.fn(async () => ({ status: 404, body: {} })),
      me: vi.fn(async () => {
        calls++;
        return calls === 1 ? { status: 401, body: { error: 'unauthorized' } } : { status: 200, body: { account, methods: ['email', 'google', 'discord', 'passkey'] } };
      }),
    } as unknown as OnlineClient;
    const signInWith = vi.fn(async () => null);
    const screen = onlineScreen(c, { client, lang: () => 'en' as const, enter: vi.fn(), claims: () => [], turnstile: async () => '', signInWith }, () => {});
    await settled();
    const shown = frame(screen);
    expect(shown).toEqual(expect.arrayContaining(['SIGN IN WITH GOOGLE', 'SIGN IN WITH DISCORD', 'BACK']));
    expect(shown).not.toContain('SIGN IN WITH PASSKEY');
    expect(shown).not.toContain('SIGN IN WITH EMAIL');
    // GOOGLE, DISCORD, BACK: two downs to DISCORD, Enter runs the same sign-in flow with 'discord'.
    for (let i = 0; i < 2; i++) press(screen, 'ArrowDown');
    press(screen, 'Enter');
    await settled();
    expect(signInWith).toHaveBeenCalledWith('discord');

    // The account's panel labels the method Passkey too (PROVIDER_NAME[/passkey/]).
    const { c: c2, frame: frame2 } = screenContext({ online: { here: false } });
    let meCalls = 0;
    const client2 = {
      standing: vi.fn(async () => ({ status: 404, body: {} })),
      me: vi.fn(async () => {
        meCalls++;
        return { status: 200, body: { account, methods: ['email', 'google', 'discord', 'passkey'] } };
      }),
    } as unknown as OnlineClient;
    const screen2 = onlineScreen(c2, { client: client2, lang: () => 'en' as const, enter: vi.fn(), claims: () => [], turnstile: async () => '' }, () => {});
    await settled();
    // SOFTCORE, HARDCORE, PROFILE, BACK: three downs to PROFILE.
    for (let i = 0; i < 3; i++) press(screen2, 'ArrowDown');
    press(screen2, 'Enter');
    await settled();
    expect(frame2(screen2)).toContain('Email, Google, Discord, Passkey');
    expect(meCalls).toBeGreaterThanOrEqual(2);
  });
});

describe('Electrobun system-browser sign-in bridge', () => {
  test('signInUrl returns the d2s_signin hash when the bridge exists, and cancelSignIn calls the cancel bridge', async () => {
    const storage = new Map<string, string>();
    vi.stubGlobal('sessionStorage', {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => void storage.set(key, value),
      removeItem: (key: string) => void storage.delete(key),
    });
    const code = 'C'.repeat(43);
    const seen: unknown[] = [];
    vi.stubGlobal('__d2sElectrobunSignIn', async (request: unknown) => {
      seen.push(request);
      return { code };
    });
    const url = await signInUrl('https://d2s-api.example/', 'passkey', { origin: 'https://d2s.example', pathname: '/play/' });
    expect(url).toBe(`https://d2s.example/play/?d2s_signin=1#d2s-signin=${code}`);
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({ base: 'https://d2s-api.example/', provider: 'passkey', challenge: expect.stringMatching(/^[\w-]{43}$/) });
    expect(storage.get('d2s:online-signin')).toMatch(/^[\w-]{43}$/);
    expect(storage.get('d2s:online-signin-provider')).toBe('passkey');

    vi.stubGlobal('__d2sElectrobunSignIn', async () => ({ error: 'cancelled' }));
    expect(await signInUrl('https://d2s-api.example', 'google', { origin: 'https://d2s.example', pathname: '/play/' })).toBe(
      'https://d2s.example/play/?d2s_signin=1#d2s-signin-error=cancelled',
    );
    vi.stubGlobal('__d2sElectrobunSignIn', async () => null);
    expect(await signInUrl('https://d2s-api.example', 'discord', { origin: 'https://d2s.example', pathname: '/play/' })).toBe(
      'https://d2s.example/play/?d2s_signin=1#d2s-signin-error=failed',
    );

    const cancel = vi.fn();
    expect(electrobunSignInCancel()).toBeNull();
    vi.stubGlobal('__d2sElectrobunSignInCancel', cancel);
    const cancelSignIn = electrobunSignInCancel();
    expect(typeof cancelSignIn).toBe('function');
    cancelSignIn!();
    expect(cancel).toHaveBeenCalledOnce();
    // Game.ts exposes this on the browser sign-in API as cancelSignIn.
    expect(readFileSync('src/game/Game.ts', 'utf8')).toMatch(/electrobunSignInCancel\(\)/);
  });
});

describe('runtime API base and build id', () => {
  test('onlineApi prefers globalThis.__d2ApiBase over staging/live; onlineBuild and BUILD_ID honor globalThis.__d2Build', async () => {
    (globalThis as Record<string, unknown>).__d2ApiBase = 'https://api.fork.example/';
    expect(onlineApi({ DEV: true })).toBe('https://api.fork.example');
    expect(onlineApi({ DEV: true, VITE_ONLINE_API: 'http://127.0.0.1:8787' })).toBe('https://api.fork.example');
    expect(onlineApi({ VITE_PREVIEW: '1' })).toBe('https://api.fork.example');
    expect(onlineApi({}, false)).toBe('https://api.fork.example');

    (globalThis as Record<string, unknown>).__d2ApiBase = '   ';
    expect(onlineApi({ DEV: true })).toBe(STAGING_API);
    expect(onlineApi({}, false)).toBeNull();
    expect(onlineApi({ VITE_ONLINE: '1' }, false)).toBe(LIVE_API);
    delete (globalThis as Record<string, unknown>).__d2ApiBase;
    expect(onlineApi({ DEV: true })).toBe(STAGING_API);

    (globalThis as Record<string, unknown>).__d2Build = '20261229.1-fork.1';
    // Online calls and replay jobs key on the base simulation build (20261229.1), not the fork suffix.
    expect(onlineBuild()).toBe('20261229.1');
    expect(onlineBuild('20261229.2 ·abc1234')).toBe('20261229.2');
    expect(onlineBuild('dev ·abc1234')).toBe('dev');

    (globalThis as Record<string, unknown>).__d2Build = '20990101.1';
    vi.resetModules();
    const build = await import('../src/game/build.ts');
    expect(build.BUILD_ID).toBe('20990101.1');
    expect(build.BUILD).toBe('Build 20990101.1');
    vi.resetModules();
  });
});

describe('option rows and setup links', () => {
  test('GAME OPTIONS omits HELP CHECK RUNS even when replays is passed', () => {
    const rows = optionRows('game', { inGame: false, updates: true, files: true, replays: true });
    const labels = rows.map((row) => row.label);
    expect(labels).not.toContain('HELP CHECK RUNS');
    expect(labels).toContain('AUTO UPDATE');
    expect(labels).toContain('GAME FILES');
    expect(rows.some((row) => (row as { toggle?: string }).toggle === 'replays')).toBe(false);
    expect(readFileSync('src/game/frontend/screens.ts', 'utf8')).not.toMatch(/HELP CHECK RUNS|helpReplaysOption/);
  });

  test('every setup.html link in src/game is root-relative on location.origin', () => {
    const files = [
      'src/game/frontend/screens.ts',
      'src/game/frontend/index.ts',
      'src/game/ownFiles/plain.ts',
      'src/game/ownFiles/staleItems.ts',
      'src/game/ownFiles/gate.ts',
      'src/game/Game.ts',
    ];
    for (const file of files) {
      const source = readFileSync(file, 'utf8');
      expect(hasRelativeSetupLink(source), file).toBe(false);
      expect(source).not.toMatch(/new URL\(`[^`]*setup\.html[^`]*`, document\.baseURI\)/);
      expect(source).not.toMatch(/new URL\('setup\.html[^']*', document\.baseURI\)/);
    }
    const index = readFileSync('src/game/frontend/index.ts', 'utf8');
    expect(index).toContain("new URL('/setup', location.origin)");
    expect(index).toContain("new URL('/setup?mode=send&from=play', location.origin)");
    expect(readFileSync('src/game/ownFiles/plain.ts', 'utf8')).toContain('new URL(`/setup.html${');
    expect(readFileSync('src/game/ownFiles/gate.ts', 'utf8')).toContain('new URL(`/setup.html${');
  });

  test('GAME FILES shows in Options on shim and Android pages even when canImport is false', () => {
    const previousShim = (globalThis as any).__d2ShimActive;
    const previousAndroid = (globalThis as any).__d2sAndroid;
    const labelsFor = () => {
      const ctx = screenContext();
      (ctx.c.manifest as any).options = { bar: 'b', skull: 's', pentagram: { file: 'p', frames: 1 } };
      const screen = optionsScreen(ctx.c, undefined, undefined, 'game');
      return ctx.frame(screen);
    };
    try {
      delete (globalThis as any).__d2ShimActive;
      delete (globalThis as any).__d2sAndroid;
      expect(labelsFor()).not.toContain('GAME FILES');

      (globalThis as any).__d2ShimActive = true;
      expect(labelsFor()).toContain('GAME FILES');

      delete (globalThis as any).__d2ShimActive;
      (globalThis as any).__d2sAndroid = {};
      expect(labelsFor()).toContain('GAME FILES');
    } finally {
      if (previousShim === undefined) delete (globalThis as any).__d2ShimActive;
      else (globalThis as any).__d2ShimActive = previousShim;
      if (previousAndroid === undefined) delete (globalThis as any).__d2sAndroid;
      else (globalThis as any).__d2sAndroid = previousAndroid;
    }
  });

  test('onSetupPage recognizes /setup, /setup/ and /setup.html', () => {
    for (const pathname of ['/setup', '/setup/', '/setup.html']) {
      vi.stubGlobal('location', { pathname });
      expect(onSetupPage(), pathname).toBe(true);
    }
    for (const pathname of ['/play/', '/setupx', '/setup/foo']) {
      vi.stubGlobal('location', { pathname });
      expect(onSetupPage(), pathname).toBe(false);
    }
    vi.stubGlobal('location', new URL('http://localhost/'));
  });
});

describe('Ko-fi removed and framara credit kept', () => {
  test('kofiAskDue never asks and the module never points at ko-fi', () => {
    localStorage.setItem(KOFI_ASK_KEY, String(Date.UTC(2026, 0, 1)));
    for (const now of [0, Date.UTC(2026, 10, 29), Date.UTC(2030, 0, 1)]) {
      expect(kofiAskDue(true, now)).toBe(false);
      expect(kofiAskDue(false, now)).toBe(false);
    }
    expect(localStorage.getItem(KOFI_ASK_KEY)).toBe(String(Date.UTC(2026, 0, 1)));
    expect(KOFI).toMatch(/reddit\.com\/r\/diablo2survivors/);
    expect(KOFI).not.toMatch(/ko-fi\.com/i);
    const source = readFileSync('src/game/frontend/kofiAsk.ts', 'utf8');
    expect(source).not.toMatch(/ko-fi\.com/i);
    expect(readFileSync('src/game/frontend/index.ts', 'utf8')).not.toMatch(/kofiAskDue|openKofi|KOFI_ASK/);
  });

  test('the title screen shows the D2 Survivors by framara credit and links to GitHub', () => {
    expect(AUTHOR).toBe('D2 Survivors by framara');
    expect(AUTHOR_URL).toBe('https://github.com/framara');
    expect(AUTHOR_CREDIT).toContain(AUTHOR);
    expect(AUTHOR_CREDIT).toContain(AUTHOR_URL);
    const drawn: { text: string; x: number; y: number; width: number; height: number }[] = [];
    const { c, nav, g } = screenContext({ captureImages: drawn });
    const open = vi.fn();
    vi.stubGlobal('window', { open });
    const title = titleScreen(c);
    title.draw(g, 2);
    const credit = drawn.find((line) => line.text === AUTHOR_CREDIT);
    expect(credit).toBeDefined();
    title.pointerDown!(credit!.x + 1, credit!.y + 1, 2);
    expect(open).toHaveBeenCalledWith('https://github.com/framara', '_blank', 'noopener');
    expect(nav.menu).not.toHaveBeenCalled();
    title.pointerDown!(790, 590, 2);
    expect(nav.menu).toHaveBeenCalledOnce();
  });
});

describe('handheld detection', () => {
  test('Windows touchscreen desktops are never handheld, even with a coarse-only pointer report', () => {
    const coarseOnly = (q: string) => ({ matches: q === '(pointer: coarse)' });
    const windows = {
      navigator: {
        userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36',
        platform: 'Win32',
        maxTouchPoints: 10,
      },
      matchMedia: coarseOnly,
    };
    expect(isHandheld(windows)).toBe(false);
    expect(isHandheld({ navigator: { userAgent: 'Desktop', platform: 'Win32' }, matchMedia: coarseOnly })).toBe(false);
    expect(isHandheld({ navigator: { userAgent: 'Desktop' }, matchMedia: coarseOnly })).toBe(true);
    expect(isHandheld({ navigator: { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_1 like Mac OS X)' } })).toBe(true);
  });
});

describe('PLAY ON MOBILE menu entry', () => {
  test('the main menu shows PLAY ON MOBILE under PLAY ONLINE / PLAY OFFLINE and under PLAY when offline', () => {
    const online = screenContext({ online: { here: false } });
    const menu = menuScreen(online.c);
    expect(online.frame(menu)).toContain('PLAY ON MOBILE');
    expect(online.column(menu).filter((stone) => stone.width === 272).map((stone) => stone.label)).toEqual([
      'PLAY ONLINE',
      'PLAY OFFLINE',
      'PLAY ON MOBILE',
      'OPTIONS',
    ]);
    // PLAY ONLINE, PLAY OFFLINE, PLAY ON MOBILE: three downs then Enter calls nav.mobile.
    const mobile = screenContext({ online: { here: false } });
    const mobileMenu = menuScreen(mobile.c);
    for (let i = 0; i < 3; i++) press(mobileMenu, 'ArrowDown');
    press(mobileMenu, 'Enter');
    expect(mobile.nav.mobile).toHaveBeenCalledOnce();

    const offline = screenContext();
    expect(offline.frame(menuScreen(offline.c))).toContain('PLAY ON MOBILE');
    expect(offline.frame(menuScreen(offline.c))).toContain('PLAY');
    expect(offline.column(menuScreen(offline.c)).filter((stone) => stone.width === 272).map((stone) => stone.label)).toEqual([
      'PLAY',
      'PLAY ON MOBILE',
      'OPTIONS',
    ]);
  });

  test('the main menu hides PLAY ON MOBILE on a phone or in the Android APK', () => {
    const prev = (globalThis as any).matchMedia;
    const prevAndroid = (globalThis as any).__d2sAndroid;
    try {
      (globalThis as any).matchMedia = (query: string) => ({ matches: query.includes('coarse') });
      const phone = screenContext({ online: { here: false } });
      const phoneMenu = menuScreen(phone.c);
      expect(phone.frame(phoneMenu)).not.toContain('PLAY ON MOBILE');
      expect(phone.column(phoneMenu).filter((stone) => stone.width === 272).map((stone) => stone.label)).toEqual([
        'PLAY ONLINE',
        'PLAY OFFLINE',
        'OPTIONS',
      ]);
      for (let i = 0; i < 3; i++) press(phoneMenu, 'ArrowDown');
      press(phoneMenu, 'Enter');
      expect(phone.nav.mobile).not.toHaveBeenCalled();
      expect(phone.nav.options).toHaveBeenCalledOnce();

      (globalThis as any).matchMedia = undefined;
      (globalThis as any).__d2sAndroid = {};
      const apk = screenContext();
      expect(apk.frame(menuScreen(apk.c))).not.toContain('PLAY ON MOBILE');
      expect(apk.column(menuScreen(apk.c)).filter((stone) => stone.width === 272).map((stone) => stone.label)).toEqual([
        'PLAY',
        'OPTIONS',
      ]);
    } finally {
      (globalThis as any).matchMedia = prev;
      if (prevAndroid === undefined) delete (globalThis as any).__d2sAndroid;
      else (globalThis as any).__d2sAndroid = prevAndroid;
    }
  });
});
