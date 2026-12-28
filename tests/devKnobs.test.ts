// HOR-8172: the dev knobs config.ts reads from the address (?speed, ?god, ?t=, ?terror=, ?clone, ?uber= and the rest) work
// in a dev build and on a page this machine serves itself (the smoke gate's, the harness's, the replay service's), never
// on the website, the beta at /next/, a candidate's page or the desktop app; and on an online page, in any build, the
// ones that change what plays are off, the ones that only draw or log kept.
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { honoursKnobs } from '../src/game/site.ts';
import { CLOSING_DAY } from '../src/game/online/closing.ts';

// Online play open, whatever today is (HOR-9749: a page opens online until the closing dates, closing.ts).
beforeEach(() => void vi.useFakeTimers({ toFake: ['Date'], now: CLOSING_DAY - 10 * 86_400_000 }));
afterEach(() => void vi.useRealTimers());

/** Every knob config.ts reads, each away from its default (?uber=tristram is FINALE's). */
const EVERY =
  'speed=8&view=533x300&field=light&lockstep&record&t=600&god&cow&christmas&inifuss=key&slots=10&class=sorceress&modpoints=10&first=fireBolt' +
  '&carry=modest&replay=modest&terror=5&siege=infernal&power=3&mf=150&farm&affixes=strong,fire&act=2&noshadows&nolights&res=1.5&texturelimit=2048' +
  '&webgl=1&mana&manacost=0.05&manaregen=2&manathrottle=0.1&manakit=fcr&merc=rogue&mercpicks=jab,holyFreeze&mercranks=5' +
  '&mercgear=endgame&hireall&counts&thief=90&shard&chase&clone&keys&uber=matron&shards=10&autosell=magic&difficulty=hell&cain=log';
const FINALE = 'class=sorceress&terror=10&uber=tristram&god&speed=4';

type Config = typeof import('../src/game/config.ts');

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.resetModules();
});

/** config.ts as a page at `href` loads it, in a dev build or a release's (import.meta.env.DEV). */
async function configAt(href: string, dev: boolean): Promise<Config> {
  vi.resetModules();
  vi.stubEnv('DEV', dev);
  vi.stubGlobal('location', new URL(href));
  // RESOLUTION reads the screen.
  vi.stubGlobal('screen', { width: 1280, height: 720 });
  return import('../src/game/config.ts');
}

/** DEBUG's knobs (smoke is HOR-8105's own rule) beside every knob off, a page's with no query. */
async function knobs(href: string, dev: boolean) {
  const off = (await configAt('https://d2survivors.example/play/', false)).DEBUG as Record<string, unknown>;
  const config = await configAt(href, dev);
  const keys = Object.keys(off).filter((key) => key !== 'smoke');
  return { config, debug: config.DEBUG as Record<string, unknown>, off, keys };
}

describe('honoursKnobs', () => {
  test('a dev build anywhere', () => {
    for (const href of ['https://d2survivors.example/play/?god', 'app://game/play/index.html?god', 'http://localhost:5173/play/?god']) expect(honoursKnobs(href, true), href).toBe(true);
  });

  test("a release's build on a page this machine serves: the smoke gate's, the harness's, the replay service's", () => {
    for (const href of ['http://localhost:41233/play/?class=amazon&difficulty=normal&god&smoke', 'http://127.0.0.1:41233/next/play/?t=330', 'https://127.0.0.1:24911/play/?god', 'http://[::1]:8080/play/?god', 'http://localhost/?field=whole&view=533x300&lockstep'])
      expect(honoursKnobs(href, false), href).toBe(true);
  });

  test("never a release's or a preview's build on a player's page, whatever the address", () => {
    for (const href of [
      'https://d2survivors.example/play/?speed=8&god',
      'https://d2survivors.example/next/play/?god&t=1450',
      'https://d2survivors.example/candidate/play/?terror=40',
      'https://candidate.d2survivors.example/play/?god',
      'https://d2survivors.pages.dev/play/?god',
      'https://localhost.d2survivors.example/play/?god',
      'https://127.0.0.1.nip.io/play/?god',
      'https://d2survivors.example.localhost/play/?god',
      'http://d2survivors.test/play/?god',
      'https://localhost@d2survivors.example/play/?god',
      'http://[::ffff:127.0.0.1]/play/?god',
      // The desktop app (D2S_QUERY), a saved page, nothing parseable.
      'app://game/play/index.html?class=sorceress&god',
      'file:///Users/someone/d2/play/index.html?god',
      'about:blank?god',
      'not a url ?god',
    ])
      expect(honoursKnobs(href, false), href).toBe(false);
  });
});

describe('config.ts DEBUG, as the page loads', () => {
  test('the test sets every knob: each one away from off in a dev build', async () => {
    const { debug, off, keys } = await knobs(`http://localhost:5173/play/?${EVERY}`, true);
    const finale = (await configAt(`http://localhost:5173/play/?${FINALE}`, true)).DEBUG as Record<string, unknown>;
    for (const key of keys) expect(key === 'finale' ? finale[key] : debug[key], key).not.toEqual(off[key]);
  });

  test("a release's build ignores each knob on the website, the beta at /next/, a candidate's page and the desktop app", async () => {
    for (const href of [
      `https://d2survivors.example/play/?${EVERY}`,
      `https://d2survivors.example/next/play/?${EVERY}`,
      `https://d2survivors.example/candidate/play/?${EVERY}`,
      `https://d2survivors.example/play/?${FINALE}`,
      `app://game/play/index.html?${EVERY}`,
    ]) {
      const { config, debug, off, keys } = await knobs(href, false);
      expect(config.KNOBS_READ, href).toBe(false);
      for (const key of keys) expect(debug[key], `${key} at ${href}`).toEqual(off[key]);
      // ?difficulty and ?cain, read through DEBUG by difficulty.ts and Game.ts.
      const { debugDifficulty } = await import('../src/game/difficulty.ts');
      expect(debugDifficulty(), href).toBeNull();
    }
  });

  test('a dev build keeps every knob, on any page', async () => {
    for (const href of [`http://localhost:5173/play/?${EVERY}`, `https://d2survivors.example/play/?${EVERY}`]) {
      const { config, debug, off, keys } = await knobs(href, true);
      expect(config.KNOBS_READ).toBe(true);
      for (const key of keys.filter((k) => k !== 'finale')) expect(debug[key], `${key} at ${href}`).not.toEqual(off[key]);
      expect([config.DEBUG.speed, config.DEBUG.god, config.DEBUG.start, config.DEBUG.terror, config.DEBUG.clone, config.DEBUG.uber]).toEqual([8, true, 600, 5, true, 'matron']);
      const { debugDifficulty } = await import('../src/game/difficulty.ts');
      expect(debugDifficulty()).toBe('hell');
    }
  });

  test("a release's build keeps them on the smoke gate's own server", async () => {
    const { debug, off, keys } = await knobs(`http://127.0.0.1:41233/play/?${EVERY}&smoke`, false);
    for (const key of keys.filter((k) => k !== 'finale')) expect(debug[key], key).not.toEqual(off[key]);
    expect(debug.smoke).toBe(true);
  });

  test('an online page, in any build: the knobs that change play off, the ones that only draw or log kept', async () => {
    for (const [href, dev] of [
      [`http://localhost:5173/play/?${EVERY}`, true],
      [`http://127.0.0.1:41233/play/?${EVERY}`, false],
    ] as const) {
      const { config, debug, off, keys } = await knobs(href, dev);
      config.stopPlayKnobs();
      const drawing: readonly string[] = config.DRAWING_KNOBS;
      expect([...drawing].sort()).toEqual(['lights', 'record', 'res', 'shadows', 'textureLimit', 'webgl1']);
      for (const key of keys) {
        if (drawing.includes(key)) expect(debug[key], key).not.toEqual(off[key]);
        else expect(debug[key], key).toEqual(off[key]);
      }
      expect([config.DEBUG.speed, config.DEBUG.god, config.DEBUG.start, config.DEBUG.terror, config.DEBUG.clone, config.DEBUG.uber, config.DEBUG.view, config.DEBUG.field]).toEqual([1, false, 0, 0, false, null, null, null]);
      const { debugDifficulty } = await import('../src/game/difficulty.ts');
      expect(debugDifficulty()).toBeNull();
    }
  });

  test("the knobs an online page keeps are those quests.ts doesn't count as changing play", async () => {
    const { PLAY_PARAMS } = await import('../src/game/quests.ts');
    const config = await configAt('http://localhost:5173/play/', true);
    // Each kept knob by the parameter it's read from.
    const params: Record<string, string> = { shadows: 'noshadows', lights: 'nolights', res: 'res', textureLimit: 'texturelimit', webgl1: 'webgl', record: 'record' };
    for (const key of config.DRAWING_KNOBS) expect(PLAY_PARAMS, key).not.toContain(params[key]);
  });
});

describe('PLAY ONLINE: the page that opens online', () => {
  test('turns the knobs that change play off as it opens, a dev build too', async () => {
    const config = await configAt(`http://localhost:5173/play/?${EVERY}`, true);
    expect([config.DEBUG.speed, config.DEBUG.god, config.DEBUG.res]).toEqual([8, true, 1.5]);
    const { openOnlinePage } = await import('../src/game/online/page.ts');
    const { useSaveStore } = await import('../src/game/meta.ts');
    const save = { version: 3, gold: 0, ranks: {}, bestTimes: { normal: 0, nightmare: 0, hell: 0 }, unlocked: {}, stashTabs: {}, inventoryByClass: {}, equippedByClass: {}, stockByClass: {}, gambleByClass: {}, mode: 'sc' };
    const client = {
      me: async () => ({ status: 200, body: { account: { id: 'a1', name: 'Deckard', created: 1, state: 'active', claimed: true } } }),
      load: async () => ({ status: 200, body: { version: 1, save, hash: '' } }),
    };
    try {
      expect(await openOnlinePage('softcore', client as never)).not.toBeNull();
      expect([config.DEBUG.speed, config.DEBUG.god, config.DEBUG.start, config.DEBUG.cls, config.DEBUG.res, config.DEBUG.shadows]).toEqual([1, false, 0, null, 1.5, false]);
    } finally {
      useSaveStore(null);
    }
  });

  test("a page that couldn't open online plays offline, its knobs as they were", async () => {
    const config = await configAt(`http://localhost:5173/play/?${EVERY}`, true);
    const { openOnlinePage } = await import('../src/game/online/page.ts');
    const refused = { status: 401, body: {} };
    expect(await openOnlinePage('softcore', { me: async () => refused, load: async () => refused } as never)).toBeNull();
    expect([config.DEBUG.speed, config.DEBUG.god]).toEqual([8, true]);
  });
});
