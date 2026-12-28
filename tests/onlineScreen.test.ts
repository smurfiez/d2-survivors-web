// PLAY ONLINE in the main menu (HOR-7088): PLAY OFFLINE beside it where the build has a server, PLAY alone where it
// hasn't (a live build until the owner says so), no SAVES on an online page; and its screens' way through sign-in by
// email code, a name the first time, the wings and glow carried over, and delete my account behind its confirmation.
// Drawn on a stand-in surface: what's checked is what each step shows and calls, not its look.
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { OnlineAccount, OnlineClient } from '../src/game/online/api.ts';
import type { Context } from '../src/game/frontend/screens.ts';
import { CLOSED_FROM, CLOSING_DAY, COPIES_OVER } from '../src/game/online/closing.ts';

vi.mock('../src/game/audio.ts', () => ({ play: () => {}, playMusic: () => {}, audioSettings: () => ({}), setMuted: () => {}, setVolumes: () => {} }));
vi.mock('../src/game/frontend/subtitle.ts', () => ({ drawSubtitle: () => {} }));
vi.mock('../src/game/frontend/updates.ts', () => ({ updates: { ready: null, available: false, restart: () => {} } }));

/** The page's one input, as the screen makes it: on the page or not, its keys, where it was placed. */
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
/** The page as the stand-in keeps it: what's shown, what has the keys, its frames waiting, its visibility's listeners. */
const page = {
  visibility: 'visible' as 'visible' | 'hidden',
  active: null as Field | null,
  frames: [] as (() => void)[],
  shown: [] as (() => void)[],
};
/** The page draws `n` frames: each frame's callbacks, the frontend's draw among them where it draws. */
const frames = (n: number) => {
  for (let i = 0; i < n; i++) {
    const due = page.frames.splice(0);
    for (const run of due) run();
  }
};
/** The tab hidden or shown, as a browser says it. */
const tab = (visibility: 'visible' | 'hidden') => {
  page.visibility = visibility;
  for (const run of page.shown) run();
};
// Online play open, but for the tests that move the date (HOR-9749, closing.ts).
beforeEach(() => void vi.useFakeTimers({ toFake: ['Date'], now: CLOSING_DAY - 10 * 86_400_000 }));
afterEach(() => void vi.useRealTimers());
beforeEach(() => {
  fields = [];
  Object.assign(page, { visibility: 'visible', active: null, frames: [], shown: [] });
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
    addEventListener: (_: string, run: () => void) => void page.shown.push(run),
    removeEventListener: (_: string, run: () => void) => void page.shown.splice(page.shown.indexOf(run), 1),
  });
  vi.stubGlobal('requestAnimationFrame', (run: () => void) => page.frames.push(run));
});

const { menuScreen } = await import('../src/game/frontend/screens.ts');
const { freshSave, loadSave, writeSave } = await import('../src/game/meta.ts');
const { COPY_KEY } = await import('../src/game/online/copyOffline.ts');
const { settleMode } = await import('../src/game/modeSwitch.ts');
const { onlineScreen } = await import('../src/game/frontend/onlineScreen.ts');
const { ACCOUNT, BANNED, BROWSER_HINT, browserWait, CLOSED, CLOSED_COPY, CLOSED_GOOD, CLOSING, CODE, COPY, COPY_UNREAD, DELETE, DELETED, DELETE_UNHEARD, KEPT_LINE, KEPT_OVER, keptAsOf, noneKept, nothingOnline, offlineNow, onlineCopy, replaceOffline, INVITE, NAME, OLD, PROFILE, QUEUE, SIGN_IN, UNREACHABLE, WELCOME, placeInLine } = await import('../src/game/online/lines.ts');
const { dropKept, keepCopy, keptCopy, keptWhen } = await import('../src/game/online/keptCopy.ts');
const { saveKeys } = await import('../src/game/saveMode.ts');

/** Where the field was put, each draw. */
let placed: { field: Field; x: number; y: number; width: number; height: number }[] = [];

/** A stand-in surface: what each frame drew, as text. */
function context(online?: { here: boolean }) {
  const texts: string[] = [];
  /** The stones drawn this frame, top to bottom as drawn: their labels and where they stand. */
  const stones: { label: string; x: number; y: number; width: number }[] = [];
  placed = [];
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
    place: (field: Field, x: number, y: number, width: number, height: number) => void placed.push({ field, x, y, width, height }),
  };
  const nav = { heroSelect: vi.fn(), online: vi.fn(), offline: vi.fn(), mobile: vi.fn(), options: vi.fn(), saves: vi.fn(), news: vi.fn() };
  const logo = { x: 150, y: 30, layers: [] };
  const manifest = { menu: 'menu.png', logo, buttons: { wide: ['w', 'w2'], medium: ['m', 'm2'] }, popup: undefined };
  const c = { surface, manifest, nav, ...(online && { online }) } as unknown as Context;
  const g = new Proxy({}, { get: () => () => ({ addColorStop: () => {} }) }) as unknown as CanvasRenderingContext2D;
  const frame = (screen: { draw(g: CanvasRenderingContext2D, t: number): void }) => {
    texts.length = 0;
    stones.length = 0;
    screen.draw(g, 1);
    return [...texts];
  };
  /** The frame's stones, drawn afresh. */
  const column = (screen: { draw(g: CanvasRenderingContext2D, t: number): void }) => (frame(screen), [...stones]);
  return { c, nav, frame, column, surface };
}

describe('the main menu', () => {
  test("PLAY ONLINE, PLAY OFFLINE, then OPTIONS set apart, and no EXIT (the owner, 10 Nov, HOR-7616): SAVES is PLAY OFFLINE's (HOR-7547)", () => {
    const { c, nav, frame, column } = context({ here: false });
    const menu = menuScreen(c);
    const drawn = frame(menu);
    expect(drawn).not.toContain('PLAY');
    expect(drawn).not.toContain('SAVES');
    expect(drawn).not.toContain('EXIT');
    // The column's wide stones (the corner's medium WEBSITE, DISCORD and NEWS aside): OPTIONS last, 20 lower.
    const stones = column(menu).filter((s) => s.width === 272);
    expect(stones.map((s) => s.label)).toEqual(['PLAY ONLINE', 'PLAY OFFLINE', 'PLAY ON MOBILE', 'OPTIONS']);
    expect(stones.slice(1).map((s, i) => s.y - stones[i].y)).toEqual([40, 40, 60]);
    // Esc does nothing: the main menu has no way back. Enter takes the first, PLAY ONLINE.
    expect(press(menu, 'Escape')).toBe(false);
    press(menu, 'Enter');
    expect(nav.online).toHaveBeenCalledOnce();
    expect(nav.offline).not.toHaveBeenCalled();
  });

  test('the arrows walk the main menu top to bottom: PLAY ONLINE, PLAY OFFLINE, PLAY ON MOBILE, OPTIONS', () => {
    for (const [downs, opens] of [[1, 'online'], [2, 'offline'], [3, 'mobile'], [4, 'options']] as const) {
      const { c, nav } = context({ here: false });
      const menu = menuScreen(c);
      for (let i = 0; i < downs; i++) press(menu, 'ArrowDown');
      press(menu, 'Enter');
      expect(nav[opens]).toHaveBeenCalledOnce();
    }
  });

  test("PLAY alone where it hasn't: a live build until online opens, OPTIONS under it and no EXIT", () => {
    const { c, frame, column } = context();
    const drawn = frame(menuScreen(c));
    expect(drawn).toContain('PLAY');
    expect(drawn).not.toContain('PLAY ONLINE');
    expect(drawn).not.toContain('EXIT');
    expect(column(menuScreen(c)).filter((s) => s.width === 272).map((s) => s.label)).toEqual(['PLAY', 'PLAY ON MOBILE', 'OPTIONS']);
  });

  test('an online page has no SAVES: the server holds the only copy', () => {
    const { c, frame } = context({ here: true });
    expect(frame(menuScreen(c))).not.toContain('SAVES');
  });

  test("an online page says nothing over the column: no who's online (HOR-7714)", () => {
    const { c, frame } = context({ here: true });
    expect(frame(menuScreen(c)).join(' ')).not.toContain('Online:');
  });

  test("the desktop app's EXIT stands under OPTIONS, set apart again, and the arrows reach it (HOR-7714)", () => {
    const { c, nav, column } = context({ here: false });
    const exit = vi.fn();
    const menu = menuScreen({ ...c, nav: { ...nav, exit } } as unknown as Context);
    const stones = column(menu).filter((s) => s.width === 272);
    expect(stones.map((s) => s.label)).toEqual(['PLAY ONLINE', 'PLAY OFFLINE', 'PLAY ON MOBILE', 'OPTIONS', 'EXIT']);
    expect(stones.slice(1).map((s, i) => s.y - stones[i].y)).toEqual([40, 40, 60, 60]);
    expect(press(menu, 'Escape')).toBe(false);
    for (let i = 0; i < 5; i++) press(menu, 'ArrowDown');
    press(menu, 'Enter');
    expect(exit).toHaveBeenCalledOnce();
  });

  test('no word players must not read', () => {
    const { c, frame } = context({ here: false });
    const words = frame(menuScreen(c)).join(' ').toLowerCase();
    for (const word of ['realm', 'ladder', 'battle.net']) expect(words).not.toContain(word);
  });
});

/** A server's answers, scripted: `methods`, how the account signs in (HOR-7547). */
function server(account: OnlineAccount | null, methods: string[] = ['email'], saves: Record<'softcore' | 'hardcore', Record<string, unknown>> = { softcore: onlineSave(false), hardcore: onlineSave(true) }) {
  let me = account;
  const calls: string[] = [];
  const client = {
    standing: vi.fn(async () => ({ status: 404, body: { error: 'not_found' } })),
    me: vi.fn(async () => (calls.push('me'), me ? { status: 200, body: { account: me, methods } } : { status: 401, body: { error: 'unauthorized' } })),
    requestCode: vi.fn(async () => (calls.push('code'), { status: 202, body: { sent: true, attempt: `attempt-${calls.filter((c) => c === 'code').length}`.padEnd(22, 'x') } })),
    verify: vi.fn(async (_address: string, code: string) => {
      calls.push('verify');
      if (code !== '123456') return { status: 401, body: { error: 'wrong_code', triesLeft: 4 } };
      me = { id: 'a1', name: null, created: 1, state: 'active' as const, claimed: false };
      return { status: 200, body: { account: me, created: true } };
    }),
    setName: vi.fn(async (name: string) => (calls.push('name'), (me = { ...me!, name }), { status: 200, body: { account: me } })),
    claim: vi.fn(async () => (calls.push('claim'), { status: 200, body: { granted: [{ mode: 'softcore', wings: true, glow: ['sorceress'] }], refused: [{ mode: 'hardcore', why: 'edited' }] } })),
    signOut: vi.fn(async () => (calls.push('signOut'), (me = null), { status: 200, body: {} })),
    deleteAccount: vi.fn(async () => (calls.push('delete'), (me = null), { status: 200, body: { deleted: true } })),
    // The mode's online save (COPY TO OFFLINE, HOR-8632).
    load: vi.fn(async (mode: 'softcore' | 'hardcore') => (calls.push(`load:${mode}`), { status: 200, body: { version: 1, hash: 'h', save: saves[mode] } })),
  };
  return { client: client as unknown as OnlineClient, calls };
}

/** An online save as the server sends it, with gold and a rank. */
function onlineSave(hc: boolean, gold = 4_321): Record<string, unknown> {
  return JSON.parse(JSON.stringify({ ...freshSave(hc, 1_763_000_000), gold, ranks: { strength: 2 } })) as Record<string, unknown>;
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const enter = async (field: Field, value: string) => {
  field.value = value;
  field.keydown!({ key: 'Enter', stopPropagation: () => {} });
  for (let i = 0; i < 5; i++) await settle();
};

const press = (screen: { key?: (e: KeyboardEvent, t: number) => boolean }, code: string) => screen.key!({ code, key: code, preventDefault: () => {} } as unknown as KeyboardEvent, 1);
const settled = async () => {
  for (let i = 0; i < 6; i++) await settle();
};

describe("PLAY ONLINE's screens (HOR-7092's design)", () => {
  test('a code by email, a name the first time, then the account with its first popup: what carried over', async () => {
    const { c, frame } = context({ here: false });
    const { client, calls } = server(null);
    const entered = vi.fn();
    const menu = { client, lang: () => 'en' as const, enter: entered, claims: () => [{ mode: 'softcore' as const, born: 1, heroes: [], wings: true, glow: [], edited: false }], turnstile: async () => 'token' };
    const screen = onlineScreen(c, menu, () => {});
    await settle();
    expect(frame(screen)).toEqual(expect.arrayContaining([SIGN_IN.title, SIGN_IN.line, SIGN_IN.hint, 'SEND CODE', 'BACK']));
    const [field] = fields;
    await enter(field, 'not an address');
    expect(frame(screen)).toContain("That isn't an email address.");
    await enter(field, 'hero@example.com');
    expect(client.requestCode).toHaveBeenCalledWith('hero@example.com', 'token', 'en');
    expect(frame(screen)).toEqual(expect.arrayContaining([CODE.title, CODE.went, 'hero@example.com', CODE.lasts, 'SIGN IN', 'NEW CODE', 'BACK']));
    await enter(field, '111111');
    expect(frame(screen)).toContain('Wrong code. 4 tries left.');
    // The field keeps what was typed beside its refusal.
    expect(field.value).toBe('111111');
    await enter(field, '123 456');
    // The code goes with the attempt its request was answered (HOR-7484).
    expect(client.verify).toHaveBeenLastCalledWith('hero@example.com', '123456', ['attempt-1'.padEnd(22, 'x')]);
    expect(frame(screen)).toEqual(expect.arrayContaining([NAME.title, NAME.line, 'OK', 'SIGN OUT']));
    // A name refused on the player's own screen says which rule it breaks (HOR-8907): every name read alike before.
    await enter(field, 'x');
    expect(frame(screen)).toContain("That name can't be used: it's 2 to 15 letters.");
    await enter(field, 'Deckard 2');
    expect(frame(screen)).toContain("That name can't be used: letters only, with one - or _ inside at most.");
    await enter(field, 'Deckard');
    expect(calls).toEqual(['me', 'code', 'verify', 'verify', 'name', 'claim']);
    // The account under its first popup: what online is, each look carried over in gold, what wasn't in grey.
    const first = frame(screen);
    expect(first).toEqual(
      expect.arrayContaining([WELCOME.title, WELCOME.line, WELCOME.over, "Tyrael's Wings, for Softcore", 'The golden glow, for the Softcore Sorceress', 'Nothing from the Hardcore save: the game marks it edited.', 'OK']),
    );
    expect(first).toEqual(expect.arrayContaining(['Deckard', ACCOUNT.line, 'SOFTCORE', 'HARDCORE', PROFILE.title]));
    press(screen, 'Enter');
    const account = frame(screen);
    expect(account).not.toContain(WELCOME.title);
    // The modes, and ACCOUNT (HOR-7547): SIGN OUT and DELETE ACCOUNT are behind it.
    expect(account).toEqual(expect.arrayContaining(['Deckard', ACCOUNT.line, 'SOFTCORE', 'HARDCORE', 'BACK', PROFILE.title]));
    expect(account).not.toContain('SIGN OUT');
    expect(account).not.toContain('DELETE ACCOUNT');
  });

  test('an account signing in again, with nothing to carry over, opens on the account with no popup', async () => {
    const { c, frame } = context({ here: false });
    const { client } = server({ id: 'a1', name: 'Deckard', created: 1, state: 'active', claimed: true });
    const screen = onlineScreen(c, { client, lang: () => 'en' as const, enter: vi.fn(), claims: () => [], turnstile: async () => '' }, () => {});
    await settled();
    const drawn = frame(screen);
    expect(drawn).toEqual(expect.arrayContaining(['Deckard', 'SOFTCORE']));
    expect(drawn).not.toContain(WELCOME.title);
  });

  test('"Connecting to the server..." only once the call has taken 0.3 s, with CANCEL', async () => {
    const { c, frame } = context({ here: false });
    const { client } = server(null);
    let answer: (a: unknown) => void = () => {};
    Object.assign(client, { me: vi.fn(() => new Promise((resolve) => (answer = resolve))) });
    const back = vi.fn();
    const screen = onlineScreen(c, { client, lang: () => 'en' as const, enter: vi.fn(), claims: () => [], turnstile: async () => '' }, back);
    const at = (t: number) => {
      const texts: string[] = [];
      const surface = c.surface as unknown as { text: (text: string) => unknown };
      const text = surface.text;
      surface.text = (s: string) => (texts.push(s), text(s));
      screen.draw(new Proxy({}, { get: () => () => ({ addColorStop: () => {} }) }) as never, t);
      surface.text = text;
      return texts;
    };
    expect(at(0.1)).not.toContain(SIGN_IN.connecting);
    expect(at(0.35)).toEqual(expect.arrayContaining([SIGN_IN.connecting, 'CANCEL']));
    expect(frame(screen).join(' ')).not.toContain('…');
    press(screen, 'Escape');
    expect(back).toHaveBeenCalled();
    answer({ status: 401, body: {} });
  });

  test('each why its own panel: unreachable, shut with the owner line, an old build, a banned account', async () => {
    const cases: [Record<string, unknown> | null, string[], string][] = [
      [null, [UNREACHABLE.title, UNREACHABLE.line, UNREACHABLE.grey, 'TRY AGAIN', 'BACK'], 'unreachable'],
      [{ status: 503, body: { error: 'closed', line: { en: 'Back by 18:00 UTC: a new build is going up.', ko: 'UTC 18:00' }, update: { at: 1, back: null }, now: 1 } }, [CLOSED.title, CLOSED.line, 'Back by 18:00 UTC: a new build is going up.', 'TRY AGAIN', 'BACK'], 'closed for an update'],
      [{ status: 503, body: { error: 'tables_missing' } }, [CLOSED.title, CLOSED.line, 'TRY AGAIN'], 'tables missing'],
      // The owner's shut with no update under way (HOR-8637): for good, the copy itself.
      [{ status: 503, body: { error: 'closed', line: { en: 'Online play has closed for good.', ko: '' } } }, [CLOSED.title, CLOSED_GOOD, 'Online play has closed for good.', 'SOFTCORE', 'HARDCORE', 'BACK'], 'closed for good'],
      [{ status: 426, body: { error: 'build_old' } }, [OLD.title, OLD.web, 'RELOAD', 'BACK'], 'old'],
      [{ status: 403, body: { error: 'banned' } }, [BANNED.title, BANNED.line, BANNED.grey, 'SIGN OUT', 'BACK'], 'banned'],
    ];
    for (const [answer, shown, what] of cases) {
      const { c, frame } = context({ here: false });
      const { client } = server(null);
      Object.assign(client, { me: vi.fn(async () => answer ?? { status: null, body: {} }) });
      const screen = onlineScreen(c, { client, lang: () => 'en' as const, enter: vi.fn(), claims: () => [], turnstile: async () => '' }, () => {});
      await settled();
      expect(frame(screen), what).toEqual(expect.arrayContaining(shown));
      expect(frame(screen), what).not.toContain('SEND CODE');
    }
  });

  test('NEW CODE sends again to the same address and stays, said in gold; BACK goes to another address', async () => {
    const { c, frame } = context({ here: false });
    const { client } = server(null);
    const screen = onlineScreen(c, { client, lang: () => 'en' as const, enter: vi.fn(), claims: () => [], turnstile: async () => 'token' }, () => {});
    await settle();
    const [field] = fields;
    await enter(field, 'hero@example.com');
    press(screen, 'ArrowDown');
    press(screen, 'ArrowDown');
    press(screen, 'Enter');
    await settled();
    expect(client.requestCode).toHaveBeenCalledTimes(2);
    expect(client.requestCode).toHaveBeenLastCalledWith('hero@example.com', 'token', 'en');
    expect(frame(screen)).toEqual(expect.arrayContaining([CODE.title, CODE.sent]));
    press(screen, 'ArrowDown');
    press(screen, 'Enter');
    expect(frame(screen)).toEqual(expect.arrayContaining([SIGN_IN.title, 'SEND CODE']));
    expect(field.value).toBe('hero@example.com');
  });

  test("the server's refusals in the design's words: too many codes, an expired one, the last try, a name taken", async () => {
    const { c, frame } = context({ here: false });
    const { client } = server(null);
    const answers = [
      { status: 401, body: { error: 'wrong_code', triesLeft: 0 } },
      { status: 401, body: { error: 'no_code' } },
      { status: 429, body: { error: 'locked' } },
      // The server answered, with nothing the game has words for (HOR-7811): never "can't be reached".
      { status: 500, body: { error: 'internal' } },
      { status: null, body: {} },
    ];
    Object.assign(client, { verify: vi.fn(async () => answers.shift()) });
    const screen = onlineScreen(c, { client, lang: () => 'en' as const, enter: vi.fn(), claims: () => [], turnstile: async () => '' }, () => {});
    await settle();
    const [field] = fields;
    await enter(field, 'hero@example.com');
    await enter(field, '111111');
    expect(frame(screen)).toContain('Wrong code, and that was the last try. Send a new one.');
    await enter(field, '111111');
    expect(frame(screen)).toContain('That code ran out. Send a new one.');
    await enter(field, '111111');
    expect(frame(screen)).toContain('Too many wrong codes. Wait an hour, then send a new one.');
    await enter(field, '111111');
    expect(frame(screen)).toContain('Something went wrong on our side. Try again in a minute.');
    expect(frame(screen)).not.toContain(UNREACHABLE.line);
    await enter(field, '111111');
    expect(frame(screen)).toContain(UNREACHABLE.line);

    const named = context({ here: false });
    const taken = server({ id: 'a1', name: null, created: 1, state: 'active', claimed: true });
    Object.assign(taken.client, { setName: vi.fn(async () => ({ status: 409, body: { error: 'name_taken' } })) });
    const nameScreen = onlineScreen(named.c, { client: taken.client, lang: () => 'en' as const, enter: vi.fn(), claims: () => [], turnstile: async () => '' }, () => {});
    await settled();
    const nameField = fields.at(-1)!;
    await enter(nameField, 'Deckard');
    expect(named.frame(nameScreen)).toContain('That name is taken.');
    expect(nameField.value).toBe('Deckard');
  });

  test('a name a moderator reset: the generic one in the field, why above the rule, until the player keeps it or picks another (HOR-7092)', async () => {
    const { c, frame } = context({ here: false });
    const { client, calls } = server({ id: 'a1', name: 'Wanderer_Kotaz', created: 1, state: 'active', claimed: true, nameReset: true });
    Object.assign(client, { setName: vi.fn(async (name: string) => (calls.push('name'), { status: 200, body: { account: { id: 'a1', name, created: 1, state: 'active', claimed: true, nameReset: false } } })) });
    const screen = onlineScreen(c, { client, lang: () => 'en' as const, enter: vi.fn(), claims: () => [], turnstile: async () => '' }, () => {});
    await settled();
    const drawn = frame(screen);
    expect(drawn).toEqual(expect.arrayContaining([NAME.title, NAME.reset, NAME.line]));
    expect(drawn.indexOf(NAME.reset)).toBeLessThan(drawn.indexOf(NAME.line));
    const field = fields.at(-1)!;
    expect(field.value).toBe('Wanderer_Kotaz');
    // Kept as it stands: the account, and the reason gone with the reset.
    await enter(field, field.value);
    expect(client.setName).toHaveBeenCalledWith('Wanderer_Kotaz');
    const after = frame(screen);
    expect(after).toContain('Wanderer_Kotaz');
    expect(after).not.toContain(NAME.reset);
    for (const word of ['realm', 'ladder', 'battle.net']) expect(NAME.reset.toLowerCase()).not.toContain(word);
  });

  test("Turnstile's tick: Cloudflare's box under the panel, said in gold, gone once answered", async () => {
    const { c, frame } = context({ here: false });
    const { client } = server(null);
    const box = { style: {} as Record<string, string> };
    let ask: (box: HTMLElement | null) => void = () => {};
    let token: (t: string) => void = () => {};
    const turnstile = (a?: (box: HTMLElement | null) => void) => ((ask = a!), new Promise<string>((resolve) => (token = resolve)));
    const screen = onlineScreen(c, { client, lang: () => 'en' as const, enter: vi.fn(), claims: () => [], turnstile }, () => {});
    await settle();
    const [field] = fields;
    await enter(field, 'hero@example.com');
    ask(box as unknown as HTMLElement);
    expect(frame(screen)).toContain(SIGN_IN.turnstile);
    expect(placed.some((p) => (p.field as unknown) === box)).toBe(true);
    ask(null);
    token('token');
    await settled();
    expect(frame(screen)).not.toContain(SIGN_IN.turnstile);
    expect(frame(screen)).toContain(CODE.title);
  });

  test('delete my account: D2\'s popup, CANCEL first and Enter\'s and Esc\'s, then DELETE, and ACCOUNT DELETED over signing in', async () => {
    const { c, frame } = context({ here: false });
    const { client, calls } = server({ id: 'a1', name: 'Deckard', created: 1, state: 'active', claimed: true });
    const menu = { client, lang: () => 'ko' as const, enter: vi.fn(), claims: () => [], turnstile: async () => '' };
    const screen = onlineScreen(c, menu, () => {});
    await settled();
    // ACCOUNT, the stone after SOFTCORE and HARDCORE; then DELETE ACCOUNT, the stone after SIGN OUT.
    for (let i = 0; i < 3; i++) press(screen, 'ArrowDown');
    press(screen, 'Enter');
    await settled();
    // From none picked, the third stone; from DELETE ACCOUNT, still picked once the popup has closed, a full turn.
    let presses = 3;
    const toDelete = () => {
      for (let i = 0; i < presses; i++) press(screen, 'ArrowDown');
      presses = 4;
    };
    toDelete();
    press(screen, 'Enter');
    const asked = frame(screen);
    expect(asked).toEqual(expect.arrayContaining([DELETE.title, DELETE.text, "This can't be undone.", 'CANCEL', 'DELETE']));
    expect(asked.indexOf('CANCEL')).toBeLessThan(asked.indexOf('DELETE'));
    // Enter takes CANCEL, and so does Esc: nothing deleted.
    press(screen, 'Enter');
    expect(frame(screen)).not.toContain(DELETE.title);
    toDelete();
    press(screen, 'Enter');
    press(screen, 'Escape');
    expect(frame(screen)).not.toContain(DELETE.title);
    expect(calls).not.toContain('delete');
    // DELETE, the popup's second stone.
    toDelete();
    press(screen, 'Enter');
    press(screen, 'ArrowDown');
    press(screen, 'ArrowDown');
    press(screen, 'Enter');
    await settled();
    expect(calls).toContain('delete');
    expect(frame(screen)).toEqual(expect.arrayContaining([DELETED.title, DELETED.text, 'OK', SIGN_IN.title]));
  });

  test("a DELETE whose answer is lost says it may be done, never that it failed, and signs out (HOR-9522)", async () => {
    const { c, frame } = context({ here: false });
    const { client, calls } = server({ id: 'a1', name: 'Deckard', created: 1, state: 'active', claimed: true });
    vi.mocked(client.deleteAccount).mockImplementation(async () => (calls.push('delete'), { status: null, body: {} }));
    const menu = { client, lang: () => 'en' as const, enter: vi.fn(), claims: () => [], turnstile: async () => '' };
    const screen = onlineScreen(c, menu, () => {});
    await settled();
    for (let i = 0; i < 3; i++) press(screen, 'ArrowDown');
    press(screen, 'Enter');
    await settled();
    for (let i = 0; i < 3; i++) press(screen, 'ArrowDown');
    press(screen, 'Enter');
    press(screen, 'ArrowDown');
    press(screen, 'ArrowDown');
    press(screen, 'Enter');
    await settled();
    expect(calls).toContain('delete');
    const shown = frame(screen);
    expect(shown).toEqual(expect.arrayContaining([DELETE_UNHEARD.title, DELETE_UNHEARD.text]));
    expect(shown).not.toContain(UNREACHABLE.line);
  });

  test('an online page deleting its account goes back to offline play, the main menu told why', async () => {
    const { c } = context({ here: true });
    const { client } = server({ id: 'a1', name: 'Deckard', created: 1, state: 'active', claimed: true });
    const left = vi.fn();
    const account = { id: 'a1', name: 'Deckard', created: 1, state: 'active' as const, claimed: true };
    const screen = onlineScreen(c, { client, lang: () => 'en' as const, enter: vi.fn(), claims: () => [], turnstile: async () => '', left }, () => {}, account);
    for (let i = 0; i < 3; i++) press(screen, 'ArrowDown');
    press(screen, 'Enter');
    await settled();
    for (let i = 0; i < 3; i++) press(screen, 'ArrowDown');
    press(screen, 'Enter');
    press(screen, 'ArrowDown');
    press(screen, 'ArrowDown');
    press(screen, 'Enter');
    await settled();
    expect(left).toHaveBeenCalledWith('deleted');
  });
});

describe('Google and Discord (HOR-7092)', () => {
  const account = { id: 'a2', name: null, created: 1, state: 'active' as const, claimed: false };

  test("the desktop app: the three ways in, the browser's wait naming its provider, then the name", async () => {
    const { c, frame } = context({ here: false });
    const { client, calls } = server(null);
    let finish: (answer: { status: number; body: Record<string, unknown> }) => void = () => {};
    const signInWith = vi.fn((_provider: 'google' | 'discord') => new Promise<{ status: number; body: Record<string, unknown> }>((resolve) => (finish = resolve)));
    const cancelSignIn = vi.fn(() => finish({ status: 401, body: { error: 'cancelled' } }));
    const menu = { client, lang: () => 'en' as const, enter: vi.fn(), claims: () => [], turnstile: async () => '', signInWith, cancelSignIn };
    const screen = onlineScreen(c, menu as never, () => {});
    await settle();
    const ways = frame(screen);
    expect(ways).toEqual(expect.arrayContaining([SIGN_IN.line, SIGN_IN.email, 'SIGN IN WITH GOOGLE', 'SIGN IN WITH DISCORD', 'BACK']));
    expect(ways).not.toContain('SEND CODE');
    // Down to SIGN IN WITH DISCORD, the third stone.
    for (let i = 0; i < 3; i++) press(screen, 'ArrowDown');
    press(screen, 'Enter');
    await settle();
    expect(signInWith).toHaveBeenCalledWith('discord');
    expect(frame(screen)).toEqual(expect.arrayContaining([browserWait('Discord'), BROWSER_HINT, 'CANCEL']));
    // Its CANCEL (Esc, as every step's last stone) takes a press while the call rests: back to the address, said why.
    press(screen, 'Escape');
    await settled();
    expect(cancelSignIn).toHaveBeenCalled();
    expect(frame(screen)).toEqual(expect.arrayContaining([SIGN_IN.line, 'Sign-in with Discord was cancelled.']));
    // Google this time, the stone above, signed in: a new account picks its name.
    press(screen, 'ArrowUp');
    press(screen, 'Enter');
    await settle();
    expect(signInWith).toHaveBeenLastCalledWith('google');
    finish({ status: 200, body: { account, created: true } });
    await settled();
    expect(frame(screen)).toEqual(expect.arrayContaining([NAME.title]));
    expect(calls).toEqual(['me']);
  });

  test("the website's page back from the provider: signed in by its handoff, or told why not, naming it", async () => {
    const { c, frame } = context({ here: false });
    const { client } = server(null);
    const base = { client, lang: () => 'ko' as const, enter: vi.fn(), claims: () => [], turnstile: async () => 'token', signInWith: vi.fn(async () => null) };
    let returned: Promise<unknown> | null = Promise.resolve({ status: 200, body: { account: { ...account, name: 'Kashya' }, created: false } });
    const signed = onlineScreen(c, { ...base, returned: () => ((r) => ((returned = null), r))(returned) } as never, () => {});
    await settled();
    expect(frame(signed)).toEqual(expect.arrayContaining(['Kashya', 'SOFTCORE', 'HARDCORE']));

    const failed = onlineScreen(c, { ...base, returned: () => Promise.resolve({ status: 401, body: { error: 'no_handoff', provider: 'google' } }) } as never, () => {});
    await settled();
    expect(frame(failed)).toEqual(expect.arrayContaining([SIGN_IN.line, "Sign-in with Google didn't finish. Try again."]));

    const cancelled = onlineScreen(c, { ...base, returned: () => Promise.resolve({ status: 401, body: { error: 'cancelled', provider: 'discord' } }) } as never, () => {});
    await settled();
    expect(frame(cancelled)).toContain('Sign-in with Discord was cancelled.');
  });

  test('"Signing in..." while the handoff is traded', async () => {
    const { c, frame } = context({ here: false });
    const { client } = server(null);
    const screen = onlineScreen(c, { client, lang: () => 'en' as const, enter: vi.fn(), claims: () => [], turnstile: async () => '', signInWith: vi.fn(async () => null), returned: () => new Promise(() => {}) } as never, () => {});
    await settle();
    expect(frame(screen)).toContain(SIGN_IN.signingIn);
  });

  test('the three ways in (HOR-7547): the address only behind EMAIL, its BACK and Esc to the three, theirs out', async () => {
    const { c, frame } = context({ here: false });
    const { client } = server(null);
    const back = vi.fn();
    const screen = onlineScreen(c, { client, lang: () => 'en' as const, enter: vi.fn(), claims: () => [], turnstile: async () => 'token', signInWith: vi.fn(async () => null) } as never, back);
    await settle();
    const ways = frame(screen);
    expect(ways).toEqual(expect.arrayContaining([SIGN_IN.title, SIGN_IN.line, SIGN_IN.email, 'SIGN IN WITH GOOGLE', 'SIGN IN WITH DISCORD', 'BACK']));
    for (const hidden of [SIGN_IN.hint, 'SEND CODE']) expect(ways).not.toContain(hidden);
    expect(fields[0].style.display).toBe('none');
    // EMAIL, the first stone: the address, its field and SEND CODE.
    press(screen, 'ArrowDown');
    press(screen, 'Enter');
    const email = frame(screen);
    expect(email).toEqual(expect.arrayContaining([SIGN_IN.email, SIGN_IN.hint, 'SEND CODE', 'BACK']));
    expect(email).not.toContain('SIGN IN WITH GOOGLE');
    expect(fields[0].style.display).toBe('');
    // Esc in the field, then on the screen: back to the three, then out.
    fields[0].keydown!({ key: 'Escape', stopPropagation: () => {} });
    expect(frame(screen)).toContain('SIGN IN WITH GOOGLE');
    expect(back).not.toHaveBeenCalled();
    press(screen, 'Escape');
    expect(back).toHaveBeenCalled();
  });

  test('the code step goes back to the address, and signing out comes back to the three ways in', async () => {
    const { c, frame } = context({ here: false });
    const { client } = server(null);
    const screen = onlineScreen(c, { client, lang: () => 'en' as const, enter: vi.fn(), claims: () => [], turnstile: async () => 'token', signInWith: vi.fn(async () => null) } as never, () => {});
    await settle();
    press(screen, 'ArrowDown');
    press(screen, 'Enter');
    const [field] = fields;
    await enter(field, 'hero@example.com');
    expect(frame(screen)).toContain(CODE.title);
    press(screen, 'Escape');
    expect(frame(screen)).toEqual(expect.arrayContaining([SIGN_IN.email, 'SEND CODE']));
    expect(field.value).toBe('hero@example.com');
  });

  test('ACCOUNT (HOR-7547): the name, how it signs in, SIGN OUT and DELETE ACCOUNT, BACK and Esc to the modes', async () => {
    const { c, frame } = context({ here: false });
    const { client, calls } = server({ id: 'a1', name: 'Deckard', created: 1, state: 'active', claimed: true }, ['email', 'google', 'discord']);
    const screen = onlineScreen(c, { client, lang: () => 'en' as const, enter: vi.fn(), claims: () => [], turnstile: async () => '', signInWith: vi.fn(async () => null) } as never, () => {});
    await settled();
    for (let i = 0; i < 3; i++) press(screen, 'ArrowDown');
    press(screen, 'Enter');
    await settled();
    const shown = frame(screen);
    expect(shown).toEqual(expect.arrayContaining([PROFILE.title, PROFILE.name, 'Deckard', PROFILE.methods, 'Email, Google, Discord', 'SIGN OUT', COPY.stone, 'BACK', 'DELETE ACCOUNT']));
    for (const gone of ['SOFTCORE', 'HARDCORE']) expect(shown).not.toContain(gone);
    // BACK (Esc) to the modes.
    press(screen, 'Escape');
    expect(frame(screen)).toEqual(expect.arrayContaining(['Deckard', ACCOUNT.line, 'SOFTCORE', PROFILE.title]));
    // ACCOUNT again (still the stone picked), then SIGN OUT, its first stone: back to the three ways in.
    press(screen, 'Enter');
    await settled();
    press(screen, 'ArrowDown');
    press(screen, 'Enter');
    await settled();
    expect(calls).toContain('signOut');
    expect(frame(screen)).toEqual(expect.arrayContaining([SIGN_IN.line, SIGN_IN.email, 'SIGN IN WITH GOOGLE']));
  });

  test('COPY TO OFFLINE (HOR-8632): the mode picked, the offline save it replaces said first where it holds any, then staged and reloaded into that mode', async () => {
    const session = new Map<string, string>();
    vi.stubGlobal('sessionStorage', { getItem: (k: string) => session.get(k) ?? null, setItem: (k: string, v: string) => void session.set(k, v), removeItem: (k: string) => void session.delete(k) });
    const reload = vi.fn();
    vi.stubGlobal('location', Object.assign(new URL('http://localhost/'), { reload }));
    // The menu's page, holding the play lock (Hardcore needs it: modeSwitch.ts hardcoreRefusal).
    settleMode(true, '', false);
    // This device's offline Softcore save holds progress.
    const mine = loadSave('sorceress');
    mine.gold = 1_240;
    writeSave(mine);
    const { c, frame } = context({ here: false });
    const empty = JSON.parse(JSON.stringify(freshSave(true, 1))) as Record<string, unknown>;
    const { client, calls } = server({ id: 'a1', name: 'Deckard', created: 1, state: 'active', claimed: true }, ['email'], { softcore: onlineSave(false), hardcore: empty });
    const screen = onlineScreen(c, { client, lang: () => 'en' as const, enter: vi.fn(), claims: () => [], turnstile: async () => '' }, () => {});
    await settled();
    // ACCOUNT, then COPY TO OFFLINE, its second stone.
    for (let i = 0; i < 3; i++) press(screen, 'ArrowDown');
    press(screen, 'Enter');
    await settled();
    press(screen, 'ArrowDown');
    press(screen, 'ArrowDown');
    press(screen, 'Enter');
    expect(frame(screen)).toEqual(expect.arrayContaining([COPY.title, COPY.line, COPY.grey, 'SOFTCORE', 'HARDCORE', 'BACK']));
    // HARDCORE, the second: nothing online yet, said under the panel, nothing staged.
    press(screen, 'ArrowDown');
    press(screen, 'ArrowDown');
    press(screen, 'Enter');
    await settled();
    expect(calls).toContain('load:hardcore');
    expect(frame(screen)).toContain(nothingOnline('hardcore'));
    expect(session.has(COPY_KEY)).toBe(false);
    // SOFTCORE: the popup says what the offline save holds and what the copy brings, CANCEL first.
    press(screen, 'ArrowUp');
    press(screen, 'Enter');
    await settled();
    const asked = frame(screen);
    expect(asked).toEqual(expect.arrayContaining([replaceOffline('softcore').title, replaceOffline('softcore').text, offlineNow(1_240, 0, 0), onlineCopy(4_321, 2, 0), "This can't be undone.", 'CANCEL', COPY.confirm]));
    expect(asked.indexOf('CANCEL')).toBeLessThan(asked.indexOf(COPY.confirm));
    // Esc takes CANCEL: nothing staged.
    press(screen, 'Escape');
    expect(session.has(COPY_KEY)).toBe(false);
    expect(reload).not.toHaveBeenCalled();
    // COPY, the popup's second stone: staged for the page that opens in Softcore, and the page reloads.
    press(screen, 'Enter');
    await settled();
    press(screen, 'ArrowDown');
    press(screen, 'ArrowDown');
    press(screen, 'Enter');
    expect(JSON.parse(session.get(COPY_KEY)!)).toMatchObject({ mode: 'softcore', save: { gold: 4_321 } });
    expect(reload).toHaveBeenCalledOnce();
  });

  /** The copy's page: sessionStorage and a reload stood in, the play lock held, no copies kept, no offline Softcore save. */
  const copyPage = () => {
    const session = new Map<string, string>();
    vi.stubGlobal('sessionStorage', { getItem: (k: string) => session.get(k) ?? null, setItem: (k: string, v: string) => void session.set(k, v), removeItem: (k: string) => void session.delete(k) });
    const reload = vi.fn();
    vi.stubGlobal('location', Object.assign(new URL('http://localhost/'), { reload }));
    settleMode(true, '', false);
    dropKept();
    localStorage.removeItem(saveKeys('softcore', true).save);
    return { session, reload };
  };
  /** This device's offline Softcore save, holding `gold`. */
  const offlineGold = (gold: number) => {
    const mine = loadSave('sorceress');
    mine.gold = gold;
    writeSave(mine);
  };
  const shutLine = { en: 'Online play has closed for good. Take your heroes to offline play.', ko: '온라인 플레이가 닫혔습니다.' };
  const shutNotice = vi.fn(async () => ({ status: 200, body: { shut: true, update: null, line: shutLine, now: 1 } }));

  test('shut for good (HOR-8637): the shut panel at once, signed out too, its modes its stones; SOFTCORE signs in first, then copies, read while shut', async () => {
    const { session, reload } = copyPage();
    const { c, frame } = context({ here: false });
    const { client, calls } = server(null);
    Object.assign(client, { notice: shutNotice });
    const screen = onlineScreen(c, { client, lang: () => 'en' as const, enter: vi.fn(), claims: () => [], turnstile: async () => '' }, () => {});
    await settled();
    expect(frame(screen)).toEqual(expect.arrayContaining([CLOSED.title, CLOSED_GOOD, shutLine.en, COPY.grey, 'SOFTCORE', 'HARDCORE', 'BACK']));
    for (const gone of [CLOSED.line, 'TRY AGAIN', COPY.stone]) expect(frame(screen)).not.toContain(gone);
    // SOFTCORE, the first stone: signed out, the sign-in first; its BACK (Esc) back to the shut panel.
    press(screen, 'ArrowDown');
    press(screen, 'Enter');
    expect(frame(screen)).toContain('SEND CODE');
    press(screen, 'Escape');
    expect(frame(screen)).toEqual(expect.arrayContaining([CLOSED.title, CLOSED_GOOD]));
    // SOFTCORE still picked: signed in by code, then copied at once, nothing offline to replace. No name asked and nothing
    // claimed while shut.
    press(screen, 'Enter');
    await enter(fields.at(-1)!, 'deckard@example.com');
    await enter(fields.at(-1)!, '123456');
    await settled();
    expect(calls).not.toContain('name');
    expect(calls).not.toContain('claim');
    expect(client.load).toHaveBeenCalledWith('softcore', true);
    // Staged closed: the next page says the online save stays readable a while.
    expect(JSON.parse(session.get(COPY_KEY)!)).toMatchObject({ mode: 'softcore', closed: true, save: { gold: 4_321 } });
    expect(reload).toHaveBeenCalledOnce();
    // What it read is kept on the device too, for the day the server is gone.
    expect(keptCopy('softcore', 'a1')?.save).toMatchObject({ gold: 4_321 });
  });

  test('shut for good, signed in: the offline save it replaces said first, CANCEL first; COPY staged closed', async () => {
    const { session, reload } = copyPage();
    offlineGold(1_240);
    const { c, frame } = context({ here: false });
    const { client } = server({ id: 'a1', name: 'Deckard', created: 1, state: 'active', claimed: true });
    Object.assign(client, { notice: shutNotice });
    const screen = onlineScreen(c, { client, lang: () => 'en' as const, enter: vi.fn(), claims: () => [], turnstile: async () => '' }, () => {});
    await settled();
    expect(frame(screen)).toEqual(expect.arrayContaining([CLOSED.title, CLOSED_GOOD, 'SOFTCORE', 'HARDCORE']));
    expect(frame(screen)).not.toContain(ACCOUNT.line);
    press(screen, 'ArrowDown');
    press(screen, 'Enter');
    await settled();
    const asked = frame(screen);
    expect(asked).toEqual(expect.arrayContaining([replaceOffline('softcore').title, offlineNow(1_240, 0, 0), onlineCopy(4_321, 2, 0), "This can't be undone.", 'CANCEL', COPY.confirm]));
    expect(asked.indexOf('CANCEL')).toBeLessThan(asked.indexOf(COPY.confirm));
    press(screen, 'Escape');
    expect(session.has(COPY_KEY)).toBe(false);
    expect(frame(screen)).toContain(CLOSED_GOOD);
    press(screen, 'Enter');
    await settled();
    press(screen, 'ArrowDown');
    press(screen, 'ArrowDown');
    press(screen, 'Enter');
    expect(JSON.parse(session.get(COPY_KEY)!)).toMatchObject({ mode: 'softcore', closed: true });
    expect(reload).toHaveBeenCalledOnce();
  });

  test('shut for an update: online back soon, COPY TO OFFLINE beside TRY AGAIN, its modes behind it', async () => {
    copyPage();
    const { c, frame } = context({ here: false });
    const { client } = server({ id: 'a1', name: 'Deckard', created: 1, state: 'active', claimed: true });
    Object.assign(client, { notice: vi.fn(async () => ({ status: 200, body: { shut: true, update: { at: 1, back: null }, line: null, now: 1 } })) });
    const screen = onlineScreen(c, { client, lang: () => 'en' as const, enter: vi.fn(), claims: () => [], turnstile: async () => '' }, () => {});
    await settled();
    expect(frame(screen)).toEqual(expect.arrayContaining([CLOSED.title, CLOSED.line, CLOSED_COPY, COPY.stone, 'TRY AGAIN', 'BACK']));
    expect(frame(screen)).not.toContain(CLOSED_GOOD);
    press(screen, 'ArrowDown');
    press(screen, 'Enter');
    expect(frame(screen)).toEqual(expect.arrayContaining([COPY.title, COPY.line, 'SOFTCORE', 'HARDCORE']));
    // Its BACK to the shut panel.
    press(screen, 'Escape');
    expect(frame(screen)).toContain(CLOSED.line);
  });

  test("shut, from a server that won't send the save while shut: this account's copy kept on the device, dated; none kept, said", async () => {
    const { session } = copyPage();
    offlineGold(1_240);
    const at = new Date(2026, 10, 25, 14, 2).getTime();
    keepCopy('softcore', 'a1', onlineSave(false, 999), at);
    const { c, frame } = context({ here: false });
    const { client } = server({ id: 'a1', name: 'Deckard', created: 1, state: 'active', claimed: true });
    Object.assign(client, { notice: shutNotice, load: vi.fn(async () => ({ status: 503, body: { error: 'closed', line: shutLine } })) });
    const screen = onlineScreen(c, { client, lang: () => 'en' as const, enter: vi.fn(), claims: () => [], turnstile: async () => '' }, () => {});
    await settled();
    // HARDCORE: nothing kept for it, so the refusal said under the panel.
    press(screen, 'ArrowDown');
    press(screen, 'ArrowDown');
    press(screen, 'Enter');
    await settled();
    expect(frame(screen)).toEqual(expect.arrayContaining([CLOSED_GOOD, COPY_UNREAD]));
    // SOFTCORE: the kept copy, its date in the popup over what the offline save holds and what the copy brings.
    press(screen, 'ArrowUp');
    press(screen, 'Enter');
    await settled();
    expect(frame(screen)).toEqual(expect.arrayContaining([replaceOffline('softcore').title, keptAsOf('softcore', '2026-11-25 14:02'), offlineNow(1_240, 0, 0), onlineCopy(999, 2, 0), 'CANCEL', COPY.confirm]));
    press(screen, 'Escape');
    expect(session.has(COPY_KEY)).toBe(false);
  });

  test("can't connect after the server answered an error (HOR-8677): SIGN OUT under it, the way to the sign-in even where the server fails it; silence offers none", async () => {
    const { c, frame } = context({ here: false });
    const { client, calls } = server(null);
    // A delete cut short (HOR-8635): this device's session answered 500 on every call, its sign-out too.
    Object.assign(client, {
      me: vi.fn(async () => (calls.push('me'), { status: 500, body: { error: 'internal' } })),
      signOut: vi.fn(async () => (calls.push('signOut'), { status: 500, body: { error: 'internal' } })),
    });
    const screen = onlineScreen(c, { client, lang: () => 'en' as const, enter: vi.fn(), claims: () => [], turnstile: async () => '' }, () => {});
    await settled();
    expect(frame(screen)).toEqual(expect.arrayContaining([UNREACHABLE.title, UNREACHABLE.line, 'TRY AGAIN', 'SIGN OUT', 'BACK']));
    press(screen, 'ArrowDown');
    press(screen, 'ArrowDown');
    press(screen, 'Enter');
    await settled();
    expect(calls).toContain('signOut');
    expect(frame(screen)).toEqual(expect.arrayContaining([SIGN_IN.title]));
    expect(frame(screen)).not.toContain(UNREACHABLE.title);
    // No answer at all (the server down): TRY AGAIN and BACK alone, as before.
    const quiet = context({ here: false });
    const { client: down } = server(null);
    Object.assign(down, { me: vi.fn(async () => ({ status: null, body: {} })) });
    const silent = onlineScreen(quiet.c, { client: down, lang: () => 'en' as const, enter: vi.fn(), claims: () => [], turnstile: async () => '' }, () => {});
    await settled();
    expect(quiet.frame(silent)).toEqual(expect.arrayContaining([UNREACHABLE.title, 'TRY AGAIN', 'BACK']));
    expect(quiet.frame(silent)).not.toContain('SIGN OUT');
  });

  test("can't connect (HOR-8637): COPY TO OFFLINE only where a copy is kept on this device; each mode's dated, or none; the copy staged from it", async () => {
    const { session, reload } = copyPage();
    const { c, frame } = context({ here: false });
    const { client } = server(null);
    Object.assign(client, { me: vi.fn(async () => ({ status: null, body: {} })), notice: vi.fn(async () => ({ status: null, body: {} })) });
    const screen = onlineScreen(c, { client, lang: () => 'en' as const, enter: vi.fn(), claims: () => [], turnstile: async () => '' }, () => {});
    await settled();
    expect(frame(screen)).toEqual(expect.arrayContaining([UNREACHABLE.title, 'TRY AGAIN', 'BACK']));
    expect(frame(screen)).not.toContain(COPY.stone);
    // A copy kept (an earlier online page), then TRY AGAIN: COPY TO OFFLINE first.
    const at = Date.now() - 3_600_000;
    keepCopy('softcore', 'a1', onlineSave(false, 999), at);
    offlineGold(1_240);
    press(screen, 'ArrowDown');
    press(screen, 'Enter');
    await settled();
    expect(frame(screen)).toEqual(expect.arrayContaining([UNREACHABLE.title, COPY.stone, 'TRY AGAIN', 'BACK']));
    // From TRY AGAIN, still picked, up to COPY TO OFFLINE.
    press(screen, 'ArrowUp');
    press(screen, 'Enter');
    expect(frame(screen)).toEqual(expect.arrayContaining([COPY.title, KEPT_LINE, keptAsOf('softcore', keptWhen(at)), noneKept('hardcore'), 'SOFTCORE', 'HARDCORE', 'BACK']));
    // SOFTCORE: dated in the popup; COPY stages the kept save and reloads.
    press(screen, 'ArrowDown');
    press(screen, 'Enter');
    expect(frame(screen)).toEqual(expect.arrayContaining([keptAsOf('softcore', keptWhen(at)), offlineNow(1_240, 0, 0), onlineCopy(999, 2, 0)]));
    press(screen, 'ArrowDown');
    press(screen, 'ArrowDown');
    press(screen, 'Enter');
    expect(JSON.parse(session.get(COPY_KEY)!)).toMatchObject({ mode: 'softcore', save: { gold: 999 } });
    expect(reload).toHaveBeenCalledOnce();
  });

  test('online play over and the server gone (HOR-9749): nothing asked, the kept copies at once, BACK to the main menu', async () => {
    const { session, reload } = copyPage();
    keepCopy('softcore', 'a1', onlineSave(false, 999), Date.now());
    vi.setSystemTime(COPIES_OVER + 86_400_000);
    const { c, frame } = context({ here: false });
    const { client } = server(null);
    const asked = vi.fn(async () => ({ status: null, body: {} }));
    Object.assign(client, { me: asked, notice: asked, load: asked });
    const back = vi.fn();
    const open = () => onlineScreen(c, { client, lang: () => 'en' as const, enter: vi.fn(), claims: () => [], turnstile: async () => '' }, back);
    const screen = open();
    await settled();
    expect(frame(screen)).toEqual(expect.arrayContaining([COPY.title, KEPT_OVER, noneKept('hardcore'), 'SOFTCORE', 'HARDCORE', 'BACK']));
    expect(frame(screen)).not.toContain(UNREACHABLE.title);
    press(screen, 'Escape');
    expect(back).toHaveBeenCalledOnce();
    // SOFTCORE copies what was kept, with no server.
    const again = open();
    await settled();
    frame(again);
    press(again, 'ArrowDown');
    press(again, 'Enter');
    expect(JSON.parse(session.get(COPY_KEY)!)).toMatchObject({ mode: 'softcore', save: { gold: 999 } });
    expect(reload).toHaveBeenCalledOnce();
    expect(asked).not.toHaveBeenCalled();
  });

  test("the account's panel carries no closing notice: this fork's online play stays open", async () => {
    const { c, frame } = context({ here: false });
    const { client } = server({ id: 'a1', name: 'Deckard', created: 1, state: 'active', claimed: true });
    const screen = onlineScreen(c, { client, lang: () => 'en' as const, enter: vi.fn(), claims: () => [], turnstile: async () => '' }, () => {});
    await settled();
    expect(frame(screen)).not.toContain(CLOSING.soon);
    expect(frame(screen)).not.toContain(CLOSING.how);
    vi.setSystemTime(CLOSED_FROM + 86_400_000);
    expect(frame(screen)).not.toContain(CLOSING.soon);
  });

  test("the menus' rules (the owner, 10 Nov): one column of wide stones, the way back last and set apart, the keys walking it top to bottom", async () => {
    const { c, column } = context({ here: false });
    const { client } = server({ id: 'a1', name: 'Deckard', created: 1, state: 'active', claimed: true });
    const screen = onlineScreen(c, { client, lang: () => 'en' as const, enter: vi.fn(), claims: () => [], turnstile: async () => '' }, () => {});
    await settled();
    const rule = (labels: string[]) => {
      const drawn = column(screen);
      expect(drawn.map((s) => s.label)).toEqual(labels);
      // Wide stones alone, in one column: no medium stone left apart under it (ACCOUNT's, DELETE ACCOUNT's).
      for (const s of drawn) expect(s).toMatchObject({ width: 272, x: drawn[0].x });
      // A stone every 40, the way back 20 lower, as the main menu's EXIT.
      const steps = drawn.slice(1).map((s, i) => s.y - drawn[i].y);
      expect(steps).toEqual([...steps.slice(0, -1).map(() => 40), 60]);
    };
    rule(['SOFTCORE', 'HARDCORE', PROFILE.title, 'BACK']);
    // The arrows walk it as drawn: the third stone is ACCOUNT, DELETE ACCOUNT its screen's third.
    for (let i = 0; i < 3; i++) press(screen, 'ArrowDown');
    press(screen, 'Enter');
    await settled();
    rule(['SIGN OUT', COPY.stone, 'DELETE ACCOUNT', 'BACK']);
    for (let i = 0; i < 3; i++) press(screen, 'ArrowDown');
    press(screen, 'Enter');
    // Its popup over the screen: the safe answer first.
    expect(column(screen).slice(-2).map((s) => s.label)).toEqual(['CANCEL', 'DELETE']);
  });

  test("ACCOUNT from a server that doesn't say how it signs in: the name alone", async () => {
    const { c, frame } = context({ here: false });
    const { client } = server({ id: 'a1', name: 'Deckard', created: 1, state: 'active', claimed: true });
    Object.assign(client, { me: vi.fn(async () => ({ status: 200, body: { account: { id: 'a1', name: 'Deckard', created: 1, state: 'active', claimed: true } } })) });
    const screen = onlineScreen(c, { client, lang: () => 'en' as const, enter: vi.fn(), claims: () => [], turnstile: async () => '' }, () => {});
    await settled();
    for (let i = 0; i < 3; i++) press(screen, 'ArrowDown');
    press(screen, 'Enter');
    await settled();
    const shown = frame(screen);
    expect(shown).toEqual(expect.arrayContaining([PROFILE.title, PROFILE.name, 'Deckard', 'SIGN OUT', 'DELETE ACCOUNT']));
    expect(shown).not.toContain(PROFILE.methods);
  });

  test('without a sign-in in the browser, the code alone', async () => {
    const { c, frame } = context({ here: false });
    const { client } = server(null);
    const screen = onlineScreen(c, { client, lang: () => 'en' as const, enter: vi.fn(), claims: () => [], turnstile: async () => '' }, () => {});
    await settle();
    const drawn = frame(screen);
    expect(drawn).toContain(SIGN_IN.line);
    expect(drawn).not.toContain('SIGN IN WITH GOOGLE');
  });
});

describe("the field stays while its screen does (HOR-7088: Safari's code field, gone after the mail tab)", () => {
  /** The screen at ENTER THE CODE, its field on the page, as the frontend draws it every frame. */
  async function atCode() {
    const ctx = context({ here: false });
    const { client } = server(null);
    const menu = { client, lang: () => 'en' as const, enter: vi.fn(), claims: () => [], turnstile: async () => 'token' };
    const screen = onlineScreen(ctx.c, menu, () => {});
    await settle();
    const [field] = fields;
    ctx.frame(screen);
    await enter(field, 'hero@example.com');
    ctx.frame(screen);
    field.value = '12';
    /** The frontend's frames: the screen drawn in each (`drawn`), or another screen in its place. */
    const run = (n: number, drawn = true) => {
      for (let i = 0; i < n; i++) {
        frames(1);
        if (drawn) ctx.frame(screen);
      }
    };
    return { ...ctx, screen, field, run };
  }
  const shows = (field: Field) => field.isConnected && field.style.display === '' && !field.disabled;

  test('a tab hidden and shown: the field is there, its digits kept', async () => {
    const { field, run, frame, screen } = await atCode();
    expect(shows(field)).toBe(true);
    tab('hidden');
    // A hidden tab draws nothing; a browser that still runs a frame or two then doesn't count them. The mail read takes
    // half a minute.
    frames(100);
    const now = performance.now();
    vi.spyOn(performance, 'now').mockReturnValue(now + 30_000);
    tab('visible');
    // Back, the page's first frames can come before the front end draws.
    frames(5);
    frame(screen);
    run(10);
    expect(shows(field)).toBe(true);
    expect(field.value).toBe('12');
  });

  test('even where a long gap took it off, the next draw puts it back', async () => {
    const { field, run, frame, screen } = await atCode();
    run(40, false);
    expect(field.isConnected).toBe(false);
    frame(screen);
    expect(shows(field)).toBe(true);
    expect(field.value).toBe('12');
  });

  test('the keys come back to it as the tab shows, where it had them', async () => {
    const { field } = await atCode();
    await settle();
    expect(page.active).toBe(field);
    const before = field.focused;
    tab('hidden');
    page.active = null;
    tab('visible');
    await settle();
    expect(field.focused).toBe(before + 1);
    expect(page.active).toBe(field);
  });

  test('a window blurred and focused again: placed again on the panel each draw', async () => {
    const { field, frame, screen } = await atCode();
    // Blur and focus don't touch it: still there, the next draw places it as before.
    const at = placed.at(-1)!;
    frame(screen);
    expect(placed.at(-1)).toMatchObject({ x: at.x, y: at.y, width: at.width, field });
    expect(shows(field)).toBe(true);
  });

  test('another screen over it a while (a note, the pause), then back: the field again', async () => {
    const { field, run, frame, screen } = await atCode();
    run(120, false);
    expect(field.isConnected).toBe(false);
    frame(screen);
    run(5);
    expect(shows(field)).toBe(true);
    expect(field.value).toBe('12');
  });

  test('every step that asks for it shows it: the address, the code, a refusal, BACK to the address, the name', async () => {
    const ctx = context({ here: false });
    const { client } = server(null);
    const menu = { client, lang: () => 'en' as const, enter: vi.fn(), claims: () => [], turnstile: async () => 'token' };
    const screen = onlineScreen(ctx.c, menu, () => {});
    await settle();
    const [field] = fields;
    const step = () => (ctx.frame(screen), shows(field));
    expect(step()).toBe(true);
    await enter(field, 'nope');
    expect([step(), ctx.frame(screen).includes("That isn't an email address.")]).toEqual([true, true]);
    await enter(field, 'hero@example.com');
    expect([step(), field.placeholder]).toEqual([true, 'Six digits']);
    await enter(field, '000000');
    expect([step(), ctx.frame(screen).includes('Wrong code. 4 tries left.')]).toEqual([true, true]);
    // BACK: the address again, as typed, for another.
    for (let i = 0; i < 3; i++) press(screen, 'ArrowDown');
    press(screen, 'Enter');
    expect([step(), field.value, field.placeholder]).toEqual([true, 'hero@example.com', 'Email address']);
    await enter(field, 'hero@example.com');
    await enter(field, '123456');
    expect([step(), field.placeholder]).toEqual([true, 'Name']);
  });

  test('the screen left: the field goes for good', async () => {
    const ctx = context({ here: false });
    const { client } = server(null);
    const back = vi.fn();
    const screen = onlineScreen(ctx.c, { client, lang: () => 'en' as const, enter: vi.fn(), claims: () => [], turnstile: async () => '' }, back);
    await settle();
    const [field] = fields;
    ctx.frame(screen);
    screen.key!({ code: 'Escape', key: 'Escape', preventDefault: () => {} } as unknown as KeyboardEvent, 1);
    expect(back).toHaveBeenCalled();
    expect(field.isConnected).toBe(false);
    expect(page.shown).toEqual([]);
  });
});

describe('the cap on players online at once (HOR-7092)', () => {
  const deckard = { id: 'a1', name: 'Deckard', created: 1, state: 'active' as const, claimed: true };
  test('SOFTCORE past the cap: the place in the queue, asked again as the server says, then in', async () => {
    const { c, frame } = context({ here: false });
    const { client } = server(deckard);
    const answers = [
      { status: 200, body: { in: false, place: 3, retryAfter: 30 } },
      { status: 200, body: { in: false, place: 1, retryAfter: 30 } },
      { status: 200, body: { in: true } },
    ];
    const place = vi.fn(async () => answers.shift()!);
    Object.assign(client, { place });
    const entered = vi.fn();
    const screen = onlineScreen(c, { client, lang: () => 'en' as const, enter: entered, claims: () => [], turnstile: async () => '' }, () => {}, deckard);
    vi.useFakeTimers();
    try {
      const press = (code: string) => screen.key!({ code, key: code, preventDefault: () => {} } as unknown as KeyboardEvent, 1);
      press('ArrowDown');
      press('Enter');
      await vi.advanceTimersByTimeAsync(0);
      expect(place).toHaveBeenCalledTimes(1);
      const waiting = frame(screen);
      expect(waiting).toEqual(expect.arrayContaining([QUEUE.title, QUEUE.full, placeInLine(3), QUEUE.next, 'CANCEL']));
      expect(waiting).not.toContain('SOFTCORE');
      // Spaced as the server says: nothing before 30 s.
      await vi.advanceTimersByTimeAsync(29_000);
      expect(place).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(1_000);
      expect(frame(screen)).toContain(placeInLine(1));
      expect(entered).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(30_000);
      expect(entered).toHaveBeenCalledWith('softcore');
      expect(place).toHaveBeenCalledTimes(3);
    } finally {
      vi.useRealTimers();
    }
  });

  test('CANCEL leaves the queue: no more checks', async () => {
    const { c, frame } = context({ here: false });
    const { client } = server(deckard);
    const place = vi.fn(async () => ({ status: 200, body: { in: false, place: 7, retryAfter: 60 } }));
    Object.assign(client, { place });
    const screen = onlineScreen(c, { client, lang: () => 'en' as const, enter: vi.fn(), claims: () => [], turnstile: async () => '' }, () => {}, deckard);
    vi.useFakeTimers();
    try {
      const press = (code: string) => screen.key!({ code, key: code, preventDefault: () => {} } as unknown as KeyboardEvent, 1);
      press('ArrowDown');
      press('ArrowDown');
      press('Enter');
      await vi.advanceTimersByTimeAsync(0);
      expect(frame(screen)).toContain(placeInLine(7));
      press('Escape');
      expect(frame(screen)).toEqual(expect.arrayContaining(['SOFTCORE', 'HARDCORE']));
      await vi.advanceTimersByTimeAsync(5 * 60_000);
      expect(place).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("online play's words (HOR-7092)", async () => {
  const lines = await import('../src/game/online/lines.ts');
  /** Every line lines.ts holds, its builders filled. */
  const all = Object.values(lines).flatMap((value): string[] => {
    if (typeof value === 'string') return [value];
    if (typeof value === 'function') {
      const out = (value as (...a: unknown[]) => unknown)('Softcore', 'Sorceress');
      if (typeof out === 'string') return [out];
      return out && typeof out === 'object' ? JSON.stringify(out).match(/"text":"[^"]*"/g) ?? [] : [];
    }
    return JSON.stringify(value).match(/"(text|title|[a-z]+)":"[^"]*"/g) ?? [];
  });

  test('three dots, never an ellipsis: D2\'s fonts have none', () => {
    expect(all.length).toBeGreaterThan(60);
    expect(all.filter((line) => line.includes('…'))).toEqual([]);
  });

  test('never "realm", "ladder" or "Battle.net"', () => {
    expect(all.filter((line) => /realm|ladder|battle\.net/i.test(line))).toEqual([]);
  });

  test("the Esc menu's pause line: gold minutes left, rounded up, then red once spent", () => {
    expect(lines.pauseLine(3 * 60_000)).toEqual({ text: 'This run may pause 3 more minutes and still rank.', color: 'gold' });
    expect(lines.pauseLine(2 * 60_000 + 1)).toEqual({ text: 'This run may pause 3 more minutes and still rank.', color: 'gold' });
    expect(lines.pauseLine(30_000)).toEqual({ text: 'This run may pause 1 more minute and still rank.', color: 'gold' });
    expect(lines.pauseLine(0)).toEqual({ text: 'Paused over 10 minutes, so this run no longer ranks.', color: 'red' });
  });

  test("the lost connection's countdown: seconds to the cut-off, never below 0", () => {
    expect(lines.connectionLost(lines.secondsLeft(60_000, 18_000))).toBe("Connection lost. The run ends in 42 seconds unless it's back.");
    expect(lines.secondsLeft(1000, 5000)).toBe(0);
  });

  test("the owner's line on a shut server: the game's language, else English, else none", () => {
    expect(lines.ownerLine({ en: 'Back by 18:00 UTC', ko: 'UTC 18:00까지' }, 'ko')).toEqual([{ text: 'UTC 18:00까지', color: 'gold', gap: 10 }]);
    expect(lines.ownerLine({ en: 'Back by 18:00 UTC', ko: '' }, 'ko')[0].text).toBe('Back by 18:00 UTC');
    expect(lines.ownerLine(null, 'en')).toEqual([]);
  });

  test("a run ended without its last seconds: Hardcore's grey line, the hero waiting; Softcore's without", () => {
    expect(lines.lostEnded(true).lines!.at(-1)).toMatchObject({ color: 'grey' });
    expect(lines.lostEnded(false).lines!.some((l) => l.color === 'grey')).toBe(false);
    expect(lines.reloadEnded(true).title).toBe('THE RUN ENDED');
    // The server's end never says why.
    expect(JSON.stringify(lines.SERVER_ENDED)).not.toMatch(/speed|refused|check/i);
  });
});

describe("the beta's invite code (HOR-7814)", () => {
  /** The server's answers to a code redeemed: a wrong one, a used one, then the right one. */
  const redeeming = (client: OnlineClient, calls: string[], account: OnlineAccount) => {
    const redeemInvite = vi.fn(async (code: string) => {
      calls.push('invite');
      if (code === 'WRONG') return { status: 400, body: { error: 'invite_wrong' } };
      if (code === 'USED') return { status: 409, body: { error: 'invite_used' } };
      return { status: 200, body: { account: { ...account, inviteNeeded: undefined } } };
    });
    Object.assign(client, { redeemInvite });
    return redeemInvite;
  };

  test('a new account signed in by email is asked for its code at once; a wrong or used one says so; the right one goes on to the name', async () => {
    const { c, frame } = context({ here: false });
    const { client, calls } = server(null);
    const account = { id: 'a1', name: null, created: 1, state: 'active' as const, claimed: false, inviteNeeded: true };
    Object.assign(client, { verify: vi.fn(async () => (calls.push('verify'), { status: 200, body: { account, created: true } })) });
    const redeemInvite = redeeming(client, calls, account);
    const screen = onlineScreen(c, { client, lang: () => 'en' as const, enter: vi.fn(), claims: () => [], turnstile: async () => 'token' }, () => {});
    await settle();
    const [field] = fields;
    await enter(field, 'hero@example.com');
    await enter(field, '123456');
    expect(frame(screen)).toEqual(expect.arrayContaining([INVITE.title, INVITE.line, 'OK', 'SIGN OUT']));
    expect(field.placeholder).toBe(INVITE.field);
    await enter(field, 'WRONG');
    expect(frame(screen)).toContain("That code isn't right. Check it and try again.");
    expect(field.value).toBe('WRONG');
    await enter(field, 'USED');
    expect(frame(screen)).toContain('That code was already used. Ask for a new one.');
    await enter(field, ' abcd-efgh-jkmn ');
    expect(redeemInvite).toHaveBeenLastCalledWith('abcd-efgh-jkmn');
    // On as any new account: its name, then the account with its first popup.
    expect(frame(screen)).toEqual(expect.arrayContaining([NAME.title, NAME.line]));
    await enter(field, 'Deckard');
    expect(frame(screen)).toEqual(expect.arrayContaining([WELCOME.title, 'Deckard', 'SOFTCORE']));
    expect(calls).toEqual(['me', 'code', 'verify', 'invite', 'invite', 'invite', 'name']);
  });

  test('an account the server refuses for want of a code (its code taken back) gets the field, not ACCOUNT CLOSED', async () => {
    const { c, frame } = context({ here: false });
    const { client, calls } = server(null);
    Object.assign(client, { me: vi.fn(async () => (calls.push('me'), { status: 403, body: { error: 'invite_needed' } })) });
    redeeming(client, calls, { id: 'a1', name: 'Kashya', created: 1, state: 'active', claimed: true });
    const screen = onlineScreen(c, { client, lang: () => 'en' as const, enter: vi.fn(), claims: () => [], turnstile: async () => '' }, () => {});
    await settled();
    const drawn = frame(screen);
    expect(drawn).toEqual(expect.arrayContaining([INVITE.title, INVITE.line]));
    expect(drawn).not.toContain(BANNED.title);
    await enter(fields[0], 'ABCD-EFGH-JKMN');
    expect(frame(screen)).toEqual(expect.arrayContaining(['Kashya', 'SOFTCORE', 'HARDCORE']));
  });

  test("the desktop app's sign-in through the system browser asks for the code too", async () => {
    const { c, frame } = context({ here: false });
    const { client, calls } = server(null);
    const account = { id: 'a2', name: 'Akara', created: 1, state: 'active' as const, claimed: true, inviteNeeded: true };
    redeeming(client, calls, account);
    const signInWith = vi.fn(async () => ({ status: 200, body: { account, created: false } }));
    const screen = onlineScreen(c, { client, lang: () => 'ko' as const, enter: vi.fn(), claims: () => [], turnstile: async () => '', signInWith, cancelSignIn: vi.fn() } as never, () => {});
    await settle();
    press(screen, 'ArrowDown');
    press(screen, 'ArrowDown');
    press(screen, 'Enter');
    await settled();
    expect(signInWith).toHaveBeenCalledWith('google');
    expect(frame(screen)).toEqual(expect.arrayContaining([INVITE.title, INVITE.line]));
    await enter(fields[0], 'ABCD-EFGH-JKMN');
    expect(frame(screen)).toEqual(expect.arrayContaining(['Akara', 'SOFTCORE']));
  });

  test('a place refused for want of a code goes to the field', async () => {
    const { c, frame } = context({ here: false });
    const { client, calls } = server({ id: 'a1', name: 'Deckard', created: 1, state: 'active', claimed: true });
    Object.assign(client, { place: vi.fn(async () => ({ status: 403, body: { error: 'invite_needed' } })) });
    redeeming(client, calls, { id: 'a1', name: 'Deckard', created: 1, state: 'active', claimed: true });
    const entered = vi.fn();
    const screen = onlineScreen(c, { client, lang: () => 'en' as const, enter: entered, claims: () => [], turnstile: async () => '' }, () => {});
    await settled();
    press(screen, 'ArrowDown');
    press(screen, 'Enter');
    await settled();
    expect(client.place).toHaveBeenCalled();
    expect(frame(screen)).toEqual(expect.arrayContaining([INVITE.title, INVITE.line]));
    expect(entered).not.toHaveBeenCalled();
  });
});
