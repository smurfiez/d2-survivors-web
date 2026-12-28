/**
 * The smoke gate's player journey (HOR-2395): the camp as players come back to it, played on the built site in each
 * layout's tab. The class runs after it start each from nothing; the traps 20261022.3 and 20261023.1 shipped hid in the
 * saves players already had (HOR-2387, HOR-2391, HOR-2392, HOR-2517). So each of the states tools/smoke-saves.ts builds
 * (and any real save in --saves) reaches the game as a player's does, through its own loading, migration and SAVES
 * import, and then the camp is walked:
 *
 * - every person in it, by a click as a player's: Warriv, Kashya (Hire and his list), Akara (her
 *   word, then her menu: its lines, the earlier heroes' list), Charsi (her window, each page, every ware drawn, a rank
 *   bought), Gheed (his gamble), the stash, Deckard Cain (the Quest Log) once he's free, and the waypoint (every tab of
 *   its panel); a Book of Skill read from the mercenary's panel (HOR-2517);
 * - the camp's Esc menu, and the page hidden and shown again;
 * - each state's own choices where they're safe: Akara's re-draft taken, an earlier hero swapped back in, a hireling
 *   hired, a gamble and an imbue bought; then a run started (CONTINUE, a new one or a Terror replay), played, and left
 *   (SAVE AND EXIT, its cost named; or a death) back into the camp.
 *
 * Every person's menu (Akara's, Kashya's) and the waypoint's rows are read as drawn: a greyed line must say why under it
 * (or be the reason itself), and every line must be drawn inside the screen. Throughout, besides the gate's checks (no
 * console error, frames drawn, nothing drawn with a freed texture): the camp in play (Game.update with no director, the
 * freeze of HOR-2517) and game time standing still in the camp or a run for FREEZE_MS each fail at once, and after every
 * menu the camp must stand playable: its HUD, its clock going, the hero walking when walked.
 */
import { keyDown, keyUp, press, stateOf, untilPlaying, waitFor, type KeyName } from './harness/page.ts';
import type { JourneySave } from './smoke-saves.ts';
import { sleep, type Cdp } from './video/browser.ts';

export interface JourneyTab {
  layout: 'desktop';
  cdp: Cdp;
  origin: string;
  errors: string[];
  step: string;
}

type Point = { x: number; y: number };
type Cards = { taken: number };

/** What the journey borrows from tools/smoke.ts: its paths, its checks and the way it clicks. */
export interface JourneyKit {
  /** The game's page under the base: /play/. */
  game: string;
  /** A blank page on the tab's origin, for the save to be put in place with no game reading or writing it. */
  blank: string;
  Stuck: new (message: string) => Error;
  step(name: string, body: () => Promise<void>): Promise<void>;
  reach(tab: JourneyTab, test: string, ms: number, what: string): Promise<void>;
  clickAt(tab: JourneyTab, at: Point): Promise<void>;
  pagePoint(tab: JourneyTab, at: string): Promise<Point>;
  campLooks(tab: JourneyTab, what: string): Promise<void>;
  inPlay(tab: JourneyTab, cards: Cards): Promise<void>;
}

/** A line of a person's menu or the waypoint's, as drawn. */
export interface MenuLine {
  label: string;
  disabled: boolean;
}

/** How long game time may stand still in the camp or a run before it counts as frozen. */
const FREEZE_MS = 4_000;
const SAVE_KEY = 'd2-survivors/save/v1';
const CLASS_KEY = 'd2-survivors/class/v1';

/**
 * The watchdog, in the page from its first script on every load (Page.addScriptToEvaluateOnNewDocument): each frame,
 * the camp in play (HOR-2517) and game time standing still in the camp or in play are noted in __journey.faults; and
 * every text the front end draws on its canvas inside the screen is kept (__journey.drawn): its lines are bitmaps
 * (surface.text), each marked with its words, and a drawImage of one whose middle lands in the window counts. So a line
 * the code meant for the screen but laid out of it, or never drew, is told from one a player reads (HOR-2392's Save and
 * Exit cost laid out of the screen).
 */
const WATCHDOG = `(() => {
  const j = (window.__journey = { faults: [], drawn: [] });
  let last = null;
  let since = performance.now();
  let inPlay = 0;
  let hooked = null;
  const drawImage = CanvasRenderingContext2D.prototype.drawImage;
  CanvasRenderingContext2D.prototype.drawImage = function (image, ...a) {
    try {
      const said = image && image.__said;
      if (said) {
        const [x, y, w, h] = a.length >= 8 ? a.slice(4, 8) : a.length >= 4 ? a.slice(0, 4) : [a[0], a[1], image.width, image.height];
        const m = this.getTransform();
        const cx = m.a * (x + w / 2) + m.c * (y + h / 2) + m.e;
        const cy = m.b * (x + w / 2) + m.d * (y + h / 2) + m.f;
        const r = this.canvas.getBoundingClientRect ? this.canvas.getBoundingClientRect() : null;
        const px = r ? r.left + (cx * r.width) / this.canvas.width : -1;
        const py = r ? r.top + (cy * r.height) / this.canvas.height : -1;
        if (px >= 0 && py >= 0 && px <= innerWidth && py <= innerHeight && j.drawn[j.drawn.length - 1] !== said) {
          j.drawn.push(said);
          if (j.drawn.length > 400) j.drawn.splice(0, 200);
        }
      }
    } catch {}
    return drawImage.call(this, image, ...a);
  };
  const tick = () => {
    const g = window.game;
    const now = performance.now();
    try {
      const surface = g && g.frontend && g.frontend.context && g.frontend.context.surface;
      if (surface && hooked !== surface && typeof surface.text === 'function') {
        hooked = surface;
        const text = surface.text.bind(surface);
        surface.text = (s, ...rest) => {
          const canvas = text(s, ...rest);
          try {
            if (typeof s === 'string' && canvas) canvas.__said = s;
          } catch {}
          return canvas;
        };
      }
      if (g && g.world) {
        inPlay = g.camp && g.state === 'playing' ? inPlay + 1 : 0;
        if (inPlay === 3) j.faults.push('the camp went into play: Game.update ran in it with no run (HOR-2517)');
        const live = g.state === 'camp' || g.state === 'playing';
        const t = g.world.time;
        if (!live || t !== last) {
          last = t;
          since = now;
        } else if (now - since > ${FREEZE_MS}) {
          j.faults.push('frozen: game time stood at ' + t.toFixed(1) + ' s for ${FREEZE_MS / 1000} s in ' + (g.camp ? 'the camp' : 'a run') + ' (' + g.state + ')');
          since = now;
        }
      }
    } catch (error) {
      j.faults.push('watchdog: ' + error);
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
})()`;

/** The desktop app's bridge as preload.ts gives it, holding the save's copy outside Chromium (HOR-2418). */
const desktopBridge = (text: string) => `window.d2app = {
  saveCopy: () => ${JSON.stringify(text)},
  persist: () => {},
  facts: async () => ({}),
  report: async () => ({ status: null }),
  quit: async () => {},
}`;

/** What a state's walk visits in the camp. */
type Visit = 'warriv' | 'kashya' | 'book' | 'akara' | 'charsi' | 'gheed' | 'stash' | 'cain' | 'waypoint' | 'esc' | 'hidden';

/**
 * Each state's walk: the fresh save and a real one visit everything; the others what their state puts to the test, so
 * the journey stays a couple of minutes while every person is visited in two states at least. Every state then starts
 * a run from the waypoint and comes back.
 */
const VISITS: Record<JourneySave['id'], Visit[] | 'all'> = {
  fresh: 'all',
  real: 'all',
  'saved-run': ['akara', 'waypoint', 'esc'],
  'ring-owed': ['akara', 'cain', 'charsi', 'gheed', 'stash'],
  restarted: ['akara', 'kashya', 'waypoint', 'hidden'],
  terror: ['akara', 'charsi', 'gheed', 'cain', 'waypoint'],
  copy: ['warriv', 'kashya', 'book', 'akara', 'stash', 'esc', 'hidden'],
};

/** A greyed line's own words that say why it's greyed: Akara's "after your first Baal kill". */
const SAYS_WHEN = /\b(after|until|once|first|not while)\b/i;

/** The record of a state's walk: each menu's lines as drawn, for the gate's log. */
export interface JourneyRecord {
  state: string;
  menus: Record<string, MenuLine[]>;
}

/**
 * The journey from each of `saves` in turn. A state's failure ends it, unless `failed` takes it (--keep-going): then the
 * next state plays on from its own save.
 */
export async function playJourney(tab: JourneyTab, saves: JourneySave[], kit: JourneyKit, failed?: (error: unknown) => Promise<void>): Promise<JourneyRecord[]> {
  const records: JourneyRecord[] = [];
  const { identifier } = await tab.cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: WATCHDOG });
  try {
    for (const save of saves) {
      try {
        records.push(await journeyState(tab, save, kit));
      } catch (error) {
        if (!failed) throw error;
        await failed(error);
        tab.errors = [];
      }
    }
  } finally {
    await tab.cdp.send('Page.removeScriptToEvaluateOnNewDocument', { identifier }).catch(() => {});
  }
  return records;
}

/** The tab left with no save, as the class runs after the journey expect: on the blank page, its storage cleared. */
export async function clearJourney(tab: JourneyTab, kit: Pick<JourneyKit, 'blank'>) {
  await tab.cdp.send('Page.navigate', { url: `${tab.origin}${kit.blank}` }).catch(() => {});
  await sleep(500);
  await tab.cdp.evaluate('(localStorage.clear(), sessionStorage.clear(), 1)').catch(() => {});
}

async function journeyState(tab: JourneyTab, save: JourneySave, kit: JourneyKit): Promise<JourneyRecord> {
  const record: JourneyRecord = { state: save.name, menus: {} };
  const cards: Cards = { taken: 0 };
  const cls = save.cls;
  const plan = VISITS[save.id];
  const visits = (v: Visit) => plan === 'all' || plan.includes(v);
  const step = (name: string, body: () => Promise<void>) => kit.step(`journey: ${save.id}: ${name}`, async () => {
    await body();
    await faults(tab);
  });

  await step('the save', async () => {
    // Put in place on a blank page of the origin, where no game reads it first or writes its own over it as it goes.
    await tab.cdp.send('Page.navigate', { url: `${tab.origin}${kit.blank}` });
    await sleep(300);
    const stored = save.via === 'stored' ? save.text : null;
    // IndexedDB too: the website's backup copy of the last state's save would come back in this one's place (HOR-2928).
    await tab.cdp.evaluate(`(async () => {
      localStorage.clear();
      sessionStorage.clear();
      for (const db of (await indexedDB.databases?.()) ?? []) {
        if (db.name) await new Promise((done) => { const r = indexedDB.deleteDatabase(db.name); r.onsuccess = r.onerror = r.onblocked = done; });
      }
      localStorage.setItem(${JSON.stringify(CLASS_KEY)}, ${JSON.stringify(cls)});
      ${stored ? `localStorage.setItem(${JSON.stringify(SAVE_KEY)}, ${JSON.stringify(stored)});` : ''}
      return 1;
    })()`);
    let bridge: string | null = null;
    if (save.via === 'copy') bridge = (await tab.cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: desktopBridge(save.text) })).identifier;
    try {
      await tab.cdp.send('Page.navigate', { url: `${tab.origin}${kit.game}?camp&smoke&texturecheck` });
      await kit.reach(tab, 'game.frontend?.open', 60_000, 'the title never came');
    } finally {
      if (bridge) await tab.cdp.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: bridge });
    }
    if (save.via === 'code') await importCode(tab, kit, save.text);
    if (save.via === 'copy' && !(await tab.cdp.evaluate<boolean>(`!!game.save.heroes?.[${JSON.stringify(cls)}]`))) throw new Error("the desktop app's save copy was never read");
  });

  await step('into the camp', async () => {
    await tab.cdp.evaluate('game.frontend.context.nav.heroSelect()');
    await kit.reach(tab, `game.state === 'camp' && game.kit.id === ${JSON.stringify(cls)} && !game.swapping`, 90_000, 'PLAY never led into the camp');
    await campPlayable(tab, kit, 'the camp');
  });

  const spot = (id: string) => `game.camp.view.spots().find((s) => s.id === ${JSON.stringify(id)})`;
  const standing = (id: string) => tab.cdp.evaluate<boolean>(`!!${spot(id)}`);

  if (visits('warriv')) await step('Warriv', async () => {
    await clickInCamp(tab, kit, spot('warriv1'));
    await sleep(600);
    await campPlayable(tab, kit, 'the camp after Warriv', false);
  });

  if (visits('kashya')) await step('Kashya', async () => {
    await clickInCamp(tab, kit, spot('kashya'));
    record.menus.Kashya = await menuLines(tab, kit, 'Kashya');
    await takeLine(tab, kit, /^Hire/);
    record.menus['Kashya: Hire'] = await menuLines(tab, kit, "Kashya's hire list");
    // The desktop copy's hero takes a hireling: the first she can pay for, that isn't one she has.
    const hired = save.id === 'copy' && (await takeLine(tab, kit, /\w/, (line) => !line.disabled && !/^Cancel$|yours/.test(line.label), false));
    if (hired) await kit.reach(tab, "game.state === 'camp'", 10_000, 'the hire never went back to the camp');
    else await cancelMenu(tab, kit);
    await campPlayable(tab, kit, 'the camp after Kashya', false);
  });

  // A Book of Skill read from the mercenary's panel in the camp (HOR-2517): on 20261023.1 its close put the camp in play,
  // the run's frame throwing over it every frame with no run under it.
  if (visits('book') && (await tab.cdp.evaluate<boolean>(`(game.save.inventoryByClass[${JSON.stringify(cls)}] ?? []).some((i) => i.base === 'ass') && !!game.save.mercs?.[${JSON.stringify(cls)}]?.active`))) {
    await step("a Book from the mercenary's panel", () => bookFromMerc(tab, kit));
  }

  if (visits('akara')) await step('Akara', async () => {
    // Her word of the Search for Cain may come first, a click each (HOR-1634); her menu by the third click at most, unless
    // she has nothing to offer (a hero with no bank, no saved run and no earlier copies: a fresh save).
    const offers = save.id !== 'fresh';
    for (let click = 0; click < 3 && !(await menuOpen(tab)); click++) {
      await clickInCamp(tab, kit, spot('akara'));
      await sleep(700);
    }
    if (!(await menuOpen(tab))) {
      if (offers) throw new Error("Akara's menu never opened in three clicks (HOR-2391)");
      await campPlayable(tab, kit, 'the camp after Akara');
      return;
    }
    const lines = (record.menus.Akara = await menuLines(tab, kit, "Akara's menu"));
    const has = (pattern: RegExp, enabled = true) => lines.some((l) => pattern.test(l.label) && (!enabled || !l.disabled));
    if (save.id === 'saved-run' && !(has(/^Re-draft your skills/) && has(/^Start over at level 1/))) {
      throw new Error(`with a run saved, Akara's re-draft and start over must both be there to take (HOR-2387): ${describe(lines)}`);
    }
    if (save.id === 'restarted' && !has(/^Earlier heroes/)) throw new Error(`a restarted hero has no earlier heroes at Akara: ${describe(lines)}`);
    if (has(/^Earlier heroes/)) {
      await takeLine(tab, kit, /^Earlier heroes/);
      record.menus['Akara: earlier heroes'] = await menuLines(tab, kit, "Akara's earlier heroes");
      if (save.id === 'restarted') {
        // Her earlier self swapped back in: the second click (Click again to swap) does it, and the camp stands her.
        await takeLine(tab, kit, /swap this hero in/);
        await takeLine(tab, kit, /swap this hero in/);
        await kit.reach(tab, "game.state === 'camp' && !game.swapping", 30_000, 'the swap never went back to the camp');
        await campPlayable(tab, kit, 'the camp after the swap');
        return;
      }
      await takeLine(tab, kit, /^Back$/);
      await menuLines(tab, kit, "Akara's menu, back");
    }
    if (save.id === 'saved-run') {
      // The re-draft taken (a second click resets her), its cards each taken, back into the camp (HOR-2387).
      await takeLine(tab, kit, /^Re-draft your skills/);
      if (await menuOpen(tab)) await takeLine(tab, kit, /^Re-draft your skills/);
      await redraftCards(tab, kit);
      await campPlayable(tab, kit, 'the camp after the re-draft');
      return;
    }
    await cancelMenu(tab, kit);
    await campPlayable(tab, kit, 'the camp after Akara');
  });

  if (visits('charsi')) await step('Charsi', async () => {
    await clickInCamp(tab, kit, spot('charsi'));
    // Her menu first (HOR-6256): Trade, then her Forge, one window for its services since HOR-7784. Trade opens her window.
    const lines = (record.menus.Charsi = await menuLines(tab, kit, "Charsi's menu"));
    for (const service of [/^Trade/, /^Forge/]) {
      if (!lines.some((l) => service.test(l.label))) throw new Error(`Charsi's menu has no ${service} line (HOR-6256): ${describe(lines)}`);
    }
    await takeLine(tab, kit, /^Trade/);
    await kit.reach(tab, "game.state === 'town' && !document.getElementById('character').classList.contains('hidden')", 10_000, "Charsi's Trade never opened her window");
    // Each page of her store, by its tab.
    const pages = await tab.cdp.evaluate<number>("document.querySelectorAll('#character .store-page').length");
    for (let i = 0; i < pages; i++) {
      const at = await middle(tab, '#character .store-page', i);
      if (at) await kit.clickAt(tab, at);
      await sleep(300);
    }
    await clickSelector(tab, kit, '#character .store-page', 0);
    await waresDrawn(tab);
    // A rank of a ware where she can pay for one; the imbue on the ladder's hero (900,000 gold).
    const gold = await tab.cdp.evaluate<number>('game.save.gold');
    const bought = await buyWare(tab, kit, '#store-panel .ware-item:not(.maxed):not(.unusable):has(.ware-rank)');
    if (bought && (await tab.cdp.evaluate<number>('game.save.gold')) >= gold) throw new Error("a rank bought from Charsi cost nothing");
    if (save.id === 'terror') {
      const imbues = await tab.cdp.evaluate<number>('game.save.imbues ?? 0');
      // Her imbue is on her Buy page, the tab after her Ranks (HOR-2608).
      if (pages > 1) await clickSelector(tab, kit, '#character .store-page', 1);
      // Her imbue's base, by its name on its tile.
      const index = await tab.cdp.evaluate<number>(`(() => {
        const ware = (game.hud.d2?.store?.shown?.[1] ?? []).find((w) => w.imbue);
        if (!ware) return -2;
        // Its tile by its picture's name; one drawn without its picture by its place, while every ware has a tile.
        const tiles = [...document.querySelectorAll('#store-panel .ware-item')];
        const named = tiles.findIndex((t) => t.querySelector('img')?.alt === ware.name);
        const wares = game.hud.d2.store.shown[1];
        return named >= 0 ? named : tiles.length === wares.length ? wares.indexOf(ware) : -1;
      })()`);
      if (index < 0) throw new Error(index === -2 ? 'Charsi offers no imbue' : "Charsi's imbue isn't drawn in her store");
      await buyAt(tab, kit, '#store-panel .ware-item', index);
      if (!(await waitFor(tab.cdp, `(game.save.imbues ?? 0) > ${imbues}`, 5_000))) throw new Error("Charsi's imbue was never bought");
    }
    await closeWindow(tab, kit, 'Charsi');
  });

  if (visits('gheed')) await step('Gheed', async () => {
    await clickInCamp(tab, kit, spot('gheed'));
    await kit.reach(tab, "game.state === 'town' && !document.getElementById('character').classList.contains('hidden')", 10_000, 'a click on Gheed never opened his gamble');
    if (save.id === 'terror') {
      const carried = await tab.cdp.evaluate<number>(`(game.save.inventoryByClass[${JSON.stringify(cls)}] ?? []).length`);
      await buyWare(tab, kit, '#store-panel .ware-item:not(.unusable)');
      if (!(await waitFor(tab.cdp, `(game.save.inventoryByClass[${JSON.stringify(cls)}] ?? []).length > ${carried}`, 5_000))) throw new Error("Gheed's gamble was never bought");
    }
    await closeWindow(tab, kit, 'Gheed');
  });

  if (visits('stash')) await step('the stash', async () => {
    await clickInCamp(tab, kit, spot('stash'));
    await kit.reach(tab, "game.state === 'town' && !document.getElementById('character').classList.contains('hidden')", 10_000, 'a click on the stash never opened it');
    await closeWindow(tab, kit, 'the stash');
  });

  if (visits('cain') && (await standing('cain2'))) {
    await step('Cain', async () => {
      await clickInCamp(tab, kit, spot('cain2'));
      await kit.reach(tab, "!document.getElementById('quest-log').classList.contains('hidden') && document.querySelectorAll('#quest-log .ql-quest').length > 0", 10_000, 'a click on Cain never opened the Quest Log');
      await press(tab.cdp, 'Escape');
      await kit.reach(tab, "game.state === 'camp' && document.getElementById('quest-log').classList.contains('hidden')", 10_000, 'Esc never shut the Quest Log');
      await campPlayable(tab, kit, 'the camp after Cain', false);
    });
  } else if (plan !== 'all' && visits('cain')) throw new Error('Deckard Cain, freed in the save, never stood in the camp');

  if (visits('waypoint')) await step('the waypoint', async () => {
    await openWaypoint(tab, kit, spot);
    const tabs = await tab.cdp.evaluate<number>("document.querySelectorAll('#waypoint .wp-tab').length");
    const rows: MenuLine[] = [];
    for (let i = 0; i < tabs; i++) {
      await clickSelector(tab, kit, '#waypoint .wp-tab', i);
      rows.push(...(await waypointRows(tab)));
    }
    record.menus.waypoint = rows.filter((row, i) => rows.findIndex((r) => r.label === row.label) === i);
    await shut(tab, kit, '#waypoint', "game.state === 'camp' && document.getElementById('waypoint').classList.contains('hidden')", 'the waypoint');
    await campPlayable(tab, kit, 'the camp after the waypoint', false);
  });

  if (visits('esc')) await step('the Esc menu', async () => {
    await press(tab.cdp, 'Escape');
    await kit.reach(tab, "game.state === 'paused'", 5_000, "the camp's Esc menu never opened");
    await press(tab.cdp, 'Escape');
    await kit.reach(tab, "game.state === 'camp'", 5_000, "the camp's Esc menu never went back to the camp");
    await campPlayable(tab, kit, 'the camp after its Esc menu', false);
  });

  if (visits('hidden')) await step('the page hidden', async () => {
    await setHidden(tab, true);
    await sleep(600);
    await setHidden(tab, false);
    await sleep(400);
    // Hidden, the camp may wait on its Esc menu as a run does: back from it as a player is.
    if ((await stateOf(tab.cdp)) === 'paused') {
      await press(tab.cdp, 'Escape');
      await kit.reach(tab, "game.state === 'camp'", 5_000, 'the camp never came back after the page was shown');
    }
    await campPlayable(tab, kit, 'the camp after the page was hidden');
  });

  await step('a run and back', () => runAndBack(tab, save, kit, cards, spot));
  return record;
}

/** The journey's faults so far (the watchdog's), and the camp in play: thrown as the step's failure. */
async function faults(tab: JourneyTab) {
  const found = await tab.cdp.evaluate<string[]>('window.__journey?.faults ?? []').catch(() => []);
  if (found.length) throw new Error(found[0] + (found.length > 1 ? ` (and ${found.length - 1} more)` : ''));
}

/**
 * The camp stands playable: its look (smoke.ts campLooks), its state, nothing the watchdog found, and (`walks`, after
 * whatever changes her or leaves the camp a while) the hero walking.
 */
async function campPlayable(tab: JourneyTab, kit: JourneyKit, what: string, walks = true) {
  await kit.reach(tab, "game.state === 'camp' && !game.swapping", 10_000, `${what}: not back in the camp`);
  await kit.campLooks(tab, what);
  await faults(tab);
  if (!walks) return;
  // From where the camp set her down as she came in (beside a person she'd stand in their way), keys walk her.
  await tab.cdp.evaluate(`(() => {
    const p = game.world.player;
    const home = (window.__journeyHome ??= { x: p.x, y: p.y });
    p.x = home.x;
    p.y = home.y;
    game.walkTarget = null;
    return 1;
  })()`);
  const walk = async (key: KeyName) => {
    const before = await tab.cdp.evaluate<[number, number]>('[game.world.player.x, game.world.player.y]');
    await keyDown(tab.cdp, key);
    await sleep(350);
    await keyUp(tab.cdp, key);
    const after = await tab.cdp.evaluate<[number, number]>('[game.world.player.x, game.world.player.y]');
    return Math.hypot(after[0] - before[0], after[1] - before[1]);
  };
  // Down, or another way where a wall or a person stands below her.
  let moved = 0;
  for (const key of ['Down', 'Up', 'Right', 'Left'] as const) if ((moved = Math.max(moved, await walk(key))) >= 10) break;
  if (moved < 10) throw new Error(`${what}: the hero didn't walk (${Math.round(moved)} px for a held key)`);
}

/** The hero set down by `spot`, then a real click (a tap) on it, as smoke.ts clickInCamp. */
async function clickInCamp(tab: JourneyTab, kit: JourneyKit, spot: string) {
  await tab.cdp.evaluate(`(() => { const s = ${spot}; if (!s) throw new Error('no ' + ${JSON.stringify(spot)}); game.world.player.x = s.x + 16; game.world.player.y = s.y + 8; game.walkTarget = null; })()`);
  await sleep(300);
  await kit.clickAt(tab, await kit.pagePoint(tab, `(() => { const s = ${spot}; return { x: s.x, y: s.y - (s.id === 'waypoint' || s.id === 'stash' ? 4 : 40) }; })()`));
}

const menuOpen = (tab: JourneyTab) => tab.cdp.evaluate<boolean>("!document.getElementById('npc-menu').classList.contains('hidden') && document.querySelectorAll('#npc-menu .npc-line').length > 0");

/**
 * The person's menu open, its lines read as drawn: each with its label and the lines under it (its aria-label), whether
 * it's greyed. A greyed line must say why under it, or in its own words ("after your first Baal kill"); every line and
 * every one under it must be drawn, inside the screen.
 */
async function menuLines(tab: JourneyTab, kit: JourneyKit, what: string): Promise<MenuLine[]> {
  await kit.reach(tab, `!document.getElementById('npc-menu').classList.contains('hidden') && document.querySelectorAll('#npc-menu .npc-line').length > 0`, 10_000, `${what} never opened`);
  await sleep(150);
  const read = await tab.cdp.evaluate<{ label: string; disabled: boolean; notes: number; offscreen: string[] }[]>(`[...document.querySelectorAll('#npc-menu .npc-line')].map((b) => ({
    label: b.getAttribute('aria-label') ?? '',
    disabled: b.disabled,
    notes: b.querySelectorAll('.npc-note').length,
    offscreen: (() => {
      const drawn = (c) => {
        const r = c.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && getComputedStyle(c).display !== 'none' && getComputedStyle(c).visibility !== 'hidden';
      };
      const off = (c) => {
        const r = c.getBoundingClientRect();
        return r.left < 0 || r.top < 0 || r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5;
      };
      // Its label in white, or in gold under the pointer; then each line under it.
      const label = [...b.querySelectorAll('canvas.npc-white, canvas.npc-gold')].find(drawn);
      const notes = [...b.querySelectorAll('canvas.npc-note')];
      return [
        ...(!label ? ['its label not drawn'] : off(label) ? ['its label off the screen'] : []),
        ...notes.flatMap((c, i) => (!drawn(c) ? ['line ' + (i + 1) + ' under it not drawn'] : off(c) ? ['line ' + (i + 1) + ' under it off the screen'] : [])),
      ];
    })(),
  }))`);
  const problems: string[] = [];
  for (const line of read) {
    if (line.disabled && line.notes === 0 && !SAYS_WHEN.test(line.label)) problems.push(`"${line.label}" is greyed with no line saying why`);
    if (line.offscreen.length) problems.push(`"${line.label}": ${line.offscreen.join(', ')}`);
  }
  if (problems.length) throw new Error(`${what}: ${problems.join('; ')}`);
  return read.map(({ label, disabled }) => ({ label, disabled }));
}

/** A click on the menu line matching `pattern` (and `ok`); whether there was one to take (none fails, if `required`). */
async function takeLine(tab: JourneyTab, kit: JourneyKit, pattern: RegExp, ok: (line: MenuLine) => boolean = (line) => !line.disabled, required = true): Promise<boolean> {
  const lines = await tab.cdp.evaluate<MenuLine[]>("[...document.querySelectorAll('#npc-menu .npc-line')].map((b) => ({ label: b.getAttribute('aria-label') ?? '', disabled: b.disabled }))");
  const index = lines.findIndex((line) => pattern.test(line.label) && ok(line));
  if (index < 0) {
    if (!required) return false;
    throw new Error(`no line ${pattern} to take: ${describe(lines)}`);
  }
  await clickSelector(tab, kit, '#npc-menu .npc-line', index);
  return true;
}

/** Cancel, the menu's last line. */
async function cancelMenu(tab: JourneyTab, kit: JourneyKit) {
  await takeLine(tab, kit, /^Cancel$/);
  await kit.reach(tab, "game.state === 'camp' && document.getElementById('npc-menu').classList.contains('hidden')", 10_000, 'Cancel never shut the menu');
}

const describe = (lines: MenuLine[]) => lines.map((l) => `${l.disabled ? '(greyed) ' : ''}${l.label}`).join(' | ');

/** An element's middle in the page, or null with none drawn; index -1: the first of them drawn. */
const middle = (tab: JourneyTab, selector: string, index = 0) =>
  tab.cdp.evaluate<Point | null>(`(() => {
    const all = [...document.querySelectorAll(${JSON.stringify(selector)})];
    const drawn = (node) => {
      const r = node.getBoundingClientRect();
      return r.width && r.height && getComputedStyle(node).visibility !== 'hidden' ? r : null;
    };
    const node = ${index} < 0 ? all.find(drawn) : all[${index}];
    const r = node && drawn(node);
    return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null;
  })()`);

async function clickSelector(tab: JourneyTab, kit: JourneyKit, selector: string, index = 0) {
  // A panel drawn again (a ware bought, a tab turned) may take a frame or two to stand.
  let at = await middle(tab, selector, index);
  for (let i = 0; !at && i < 8; i++) {
    await sleep(250);
    at = await middle(tab, selector, index);
  }
  if (!at) throw new Error(`nothing drawn at ${selector} #${index}`);
  await kit.clickAt(tab, at);
  await sleep(250);
}

/**
 * Every ware her store lists is drawn on its page: one with no room is left out (d2screens.ts D2Store.render), and a
 * big stock dropped the imbue's base (HOR-2537). Her ranks and her gear have pages of their own (HOR-2608): each page
 * is turned to and counted against the wares it shows (d2screens.ts pageWares), then the page she was on comes back.
 */
async function waresDrawn(tab: JourneyTab) {
  const short = await tab.cdp.evaluate<{ page: string; listed: number; drawn: number; missing: string[] }[]>(`(() => {
    const store = game.hud.d2?.store;
    const shown = store?.shown;
    if (!shown) return [];
    const wares = shown[1];
    const split = store.kind === 'store' && wares.some((w) => !w.item);
    const pages = split ? ['ranks', 'store'] : [store.page === 'sold' ? store.kind : store.page];
    const was = store.page;
    const short = [];
    for (const page of pages) {
      store.page = page;
      store.render(...shown);
      const listed = split ? wares.filter((w) => (page === 'ranks' ? !w.item : !!w.item)) : wares;
      const tiles = [...document.querySelectorAll('#store-panel .ware-item')];
      const names = new Set(tiles.map((t) => t.querySelector('img')?.alt).filter(Boolean));
      if (tiles.length < listed.length) short.push({ page, listed: listed.length, drawn: tiles.length, missing: listed.filter((w) => !names.has(w.name)).map((w) => w.name + (w.imbue ? ' (her imbue)' : '')) });
    }
    store.page = was;
    store.render(...shown);
    return short;
  })()`);
  const first = short[0];
  if (first) throw new Error(`Charsi's ${first.page} page lists ${first.listed} wares and draws ${first.drawn}: ${first.missing.slice(0, 3).join(', ')} with no room on her page (HOR-2537)`);
}

/** A ware bought: a click. Whether there was one. */
async function buyWare(tab: JourneyTab, kit: JourneyKit, selector: string) {
  if (!(await middle(tab, selector))) return false;
  await buyAt(tab, kit, selector, 0);
  return true;
}

async function buyAt(tab: JourneyTab, kit: JourneyKit, selector: string, index: number) {
  await clickSelector(tab, kit, selector, index);
}

/** A trade window (Charsi's, Gheed's, the stash's) shut, back into the camp. */
async function closeWindow(tab: JourneyTab, kit: JourneyKit, whose: string) {
  await shut(tab, kit, '#character', "game.state === 'camp'", `${whose}'s window`);
  await campPlayable(tab, kit, `the camp after ${whose}`, false);
}

/**
 * A panel shut as a player shuts it: Esc. A second
 * time where the first went back a page (the waypoint's replay panel), until `test` holds.
 */
async function shut(tab: JourneyTab, kit: JourneyKit, panel: string, test: string, what: string) {
  for (let i = 0; i < 3; i++) {
    await press(tab.cdp, 'Escape', 300);
    if (await waitFor(tab.cdp, test, 2_000)) return;
  }
  await kit.reach(tab, test, 5_000, `${what} never shut`);
}

async function openWaypoint(tab: JourneyTab, kit: JourneyKit, spot: (id: string) => string) {
  await clickInCamp(tab, kit, spot('waypoint'));
  await kit.reach(tab, "!document.getElementById('waypoint').classList.contains('hidden')", 10_000, 'a click on the waypoint never opened its panel');
}

/** The waypoint's rows on the open tab, as drawn: a shut one must say what opens it, and every one stands inside the screen. */
async function waypointRows(tab: JourneyTab): Promise<MenuLine[]> {
  const rows = await tab.cdp.evaluate<{ label: string; shut: boolean; line: boolean; off: boolean }[]>(`[...document.querySelectorAll('#waypoint .wp-row')].map((r) => {
    const b = r.getBoundingClientRect();
    return { label: r.getAttribute('aria-label') ?? '', shut: r.classList.contains('shut'), line: !!r.querySelector('.wp-line'), off: !(b.width > 0 && b.height > 0) || b.left < 0 || b.top < 0 || b.right > innerWidth + 0.5 || b.bottom > innerHeight + 0.5 };
  })`);
  const problems = rows.flatMap((r) => [...(r.shut && !r.line ? [`"${r.label}" is shut with no line saying why`] : []), ...(r.off ? [`"${r.label}" isn't drawn inside the screen`] : [])]);
  if (problems.length) throw new Error(`the waypoint: ${problems.join('; ')}`);
  return rows.map((r) => ({ label: r.label, disabled: r.shut }));
}

/** A waypoint row matching `pattern` taken: its second click too, where it asks again (it would end a saved run). */
async function takeRow(tab: JourneyTab, kit: JourneyKit, pattern: RegExp) {
  for (let i = 0; i < 2; i++) {
    const index = await tab.cdp.evaluate<number>(`[...document.querySelectorAll('#waypoint .wp-row')].findIndex((r) => !r.classList.contains('shut') && ${pattern}.test(r.getAttribute('aria-label') ?? ''))`);
    if (index < 0 || (await tab.cdp.evaluate<boolean>("document.getElementById('waypoint').classList.contains('hidden')"))) return i > 0;
    await clickSelector(tab, kit, '#waypoint .wp-row', index);
    await sleep(300);
  }
  return true;
}

/** The waypoint's tab holding a row matching `pattern`, opened. */
async function openTabWith(tab: JourneyTab, kit: JourneyKit, pattern: RegExp) {
  const tabs = await tab.cdp.evaluate<number>("document.querySelectorAll('#waypoint .wp-tab').length");
  for (let i = 0; i < tabs; i++) {
    await clickSelector(tab, kit, '#waypoint .wp-tab', i);
    if (await tab.cdp.evaluate<boolean>(`[...document.querySelectorAll('#waypoint .wp-row')].some((r) => ${pattern}.test(r.getAttribute('aria-label') ?? ''))`)) return;
  }
  throw new Error(`no row ${pattern} on any of the waypoint's tabs`);
}

/** Akara's re-draft's cards, the first of each hand taken, until the camp stands her again. */
async function redraftCards(tab: JourneyTab, kit: JourneyKit) {
  await kit.reach(tab, "game.state === 'levelUp' || game.state === 'camp'", 10_000, "Akara's re-draft never began");
  for (let hand = 0; hand < 120; hand++) {
    const state = await stateOf(tab.cdp);
    if (state === 'camp') return;
    if (state === 'levelUp') await press(tab.cdp, '1', 250);
    else await sleep(250);
    await faults(tab);
    if (tab.errors.length) return;
  }
  throw new kit.Stuck(`Akara's re-draft never ended: still ${await stateOf(tab.cdp)}`);
}

/**
 * His panel opened (O, the Party button's key), the Book of Skill in her inventory beside it read (a right-click, a
 * finger's hold), a tree taken on the skill tree it opens (its tab clicked: the one shown takes it), the hero's screen
 * it reopens shut: back in the camp.
 */
async function bookFromMerc(tab: JourneyTab, kit: JourneyKit) {
  const o = { key: 'o', code: 'KeyO', windowsVirtualKeyCode: 79, nativeVirtualKeyCode: 79 };
  await tab.cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', ...o });
  await sleep(80);
  await tab.cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', ...o });
  await kit.reach(tab, "game.state === 'character' && game.mercOpen", 10_000, "O never opened the mercenary's panel");
  const book = await tab.cdp.evaluate<number>("[...document.querySelectorAll('#inventory .item')].findIndex((t) => t.textContent === 'ass' || t.querySelector('img')?.alt === 'ass')");
  if (book < 0) throw new Error("the Book of Skill isn't drawn in the inventory beside his panel");
  const at = (await middle(tab, '#inventory .item', book))!;
  await tab.cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: at.x, y: at.y });
  await tab.cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: at.x, y: at.y, button: 'right', clickCount: 1 });
  await sleep(80);
  await tab.cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: at.x, y: at.y, button: 'right', clickCount: 1 });
  await kit.reach(tab, "[...document.querySelectorAll('.tree-tab.open')].some((t) => t.getBoundingClientRect().width > 0)", 10_000, 'reading the Book never opened the skill tree');
  const shown = await tab.cdp.evaluate<number>("[...document.querySelectorAll('.tree-tab')].findIndex((t) => t.classList.contains('open') && t.getBoundingClientRect().width > 0)");
  await clickSelector(tab, kit, '.tree-tab', shown);
  await kit.reach(tab, "game.state === 'character' || game.state === 'camp' || game.state === 'playing'", 10_000, 'the tree taken never went back to her screen');
  if (!(await tab.cdp.evaluate<boolean>(`(game.save.cain?.quests?.[game.kit.id]?.N6 ?? 'g') !== 'g'`))) throw new Error('the Book of Skill was never read');
  if ((await stateOf(tab.cdp)) === 'character') await shut(tab, kit, '#character', "game.state !== 'character'", 'her screen after the Book');
  await campPlayable(tab, kit, "the camp after a Book read from his panel");
}

/** The page hidden or shown, as a locked screen or another tab does it: visibilityState and its event. */
const setHidden = (tab: JourneyTab, hidden: boolean) =>
  tab.cdp.evaluate(`(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => ${hidden ? "'hidden'" : "'visible'"} });
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => ${hidden} });
    document.dispatchEvent(new Event('visibilitychange'));
    return 1;
  })()`);

/**
 * Each state's run: started from the waypoint as its save offers one (CONTINUE, a Terror replay, a new run), in play,
 * then left as players leave (SAVE AND EXIT, its cost said first; or a death) and back into the camp.
 */
async function runAndBack(tab: JourneyTab, save: JourneySave, kit: JourneyKit, cards: Cards, spot: (id: string) => string) {
  await openWaypoint(tab, kit, spot);
  const continuing = save.id === 'saved-run';
  if (continuing) {
    await openTabWith(tab, kit, /^Continue/);
    if (!(await takeRow(tab, kit, /^Continue/))) throw new Error("the waypoint's Continue never started the saved run");
  } else if (save.id === 'terror') {
    // A cleared tier replayed (HOR-1333): its row opens the replay panel, whose tier 7 starts the run.
    await openTabWith(tab, kit, /^Replay a cleared tier/);
    await takeRow(tab, kit, /^Replay a cleared tier/);
    await kit.reach(tab, "[...document.querySelectorAll('#waypoint .wp-row')].some((r) => /^Terror 7\\b/.test(r.getAttribute('aria-label') ?? ''))", 10_000, 'the replay panel never listed tier 7');
    await takeRow(tab, kit, /^Terror 7\b/);
  } else {
    // The first start Act I's tab offers: Normal for a new hero, her bank's next difficulty for a kept one.
    await clickSelector(tab, kit, '#waypoint .wp-tab', 0);
    if (!(await takeRow(tab, kit, /^(Normal|Nightmare|Hell)\b/))) throw new Error("no new run to take on the waypoint's Act I");
  }
  await kit.reach(tab, "['playing', 'levelUp'].includes(game.state) && !game.camp", 90_000, 'the run never started from the waypoint');
  if (!(await untilPlaying(tab.cdp, 60_000, cards, () => tab.errors.length > 0))) throw new kit.Stuck(`its first cards: still ${await stateOf(tab.cdp)}`);
  await kit.inPlay(tab, cards);
  if (save.id === 'terror' && !(await tab.cdp.evaluate<boolean>('!!game.world.terror'))) throw new Error('the replay started no Terror tier');
  if (continuing) {
    const act = await tab.cdp.evaluate<number>('game.world.act');
    if (act !== 2) throw new Error(`CONTINUE resumed Act ${act + 1}, not the saved Act III`);
  }

  if (save.id === 'terror' || save.id === 'ring-owed') {
    // Out by a death, as a tier run often ends.
    await tab.cdp.evaluate('(game.world.player.revives = 0, game.world.player.life = -1e9)');
    await kit.reach(tab, "game.state === 'dead'", 15_000, 'the hero never died');
    await sleep(1200);
    await press(tab.cdp, 'Escape');
  } else {
    // A few levels past the act's start, then SAVE AND EXIT: what leaving costs must be said, on every layout (HOR-2392).
    if (continuing) {
      await tab.cdp.evaluate('{ const to = game.level + 3; for (let i = 0; i < 20000 && game.level + game.pendingLevelUps < to; i++) game.gainXp(200); }');
      if (!(await untilPlaying(tab.cdp, 30_000, cards, () => tab.errors.length > 0))) throw new kit.Stuck(`the levels' cards: still ${await stateOf(tab.cdp)}`);
    }
    await tab.cdp.evaluate('(window.__journey.drawn = [], 1)');
    await press(tab.cdp, 'Escape');
    if (!(await waitFor(tab.cdp, "game.state === 'paused'", 5_000))) {
      // A card came as Esc went: taken, and Esc again.
      if (!(await untilPlaying(tab.cdp, 30_000, cards, () => tab.errors.length > 0))) throw new kit.Stuck(`Esc's menu never came: ${await stateOf(tab.cdp)}`);
      await press(tab.cdp, 'Escape');
      await kit.reach(tab, "game.state === 'paused'", 5_000, "Esc's menu never came");
    }
    await sleep(600);
    await tab.cdp.evaluate('game.saveAndExit()');
    await sleep(600);
    const said = await tab.cdp.evaluate<string[]>('window.__journey.drawn');
    const cost = continuing ? /levels in this act are lost|CONTINUE starts Act III over/ : /Act I is not saved|CONTINUE starts Act/;
    if (!said.some((text) => cost.test(text))) throw new Error(`SAVE AND EXIT never said what leaving costs (HOR-2392): the menu drew ${said.slice(-8).map((t) => `"${t}"`).join(', ')}`);
    // EXIT ANYWAY (OK for Act I's): the popup's own way out, Game.leaveRun.
    if ((await stateOf(tab.cdp)) === 'paused') await tab.cdp.evaluate('game.leaveRun()');
    // Out to the main menu, or with the camp on, back into it (Game.leaveRun).
    await kit.reach(tab, "game.state === 'select' || game.state === 'camp'", 15_000, 'SAVE AND EXIT never left the run');
    if ((await stateOf(tab.cdp)) === 'select') await tab.cdp.evaluate('game.frontend.context.nav.heroSelect()');
  }
  await kit.reach(tab, `game.state === 'camp' && game.kit.id === ${JSON.stringify(save.cls)} && !game.swapping`, 60_000, 'never back in the camp after the run');
  await campPlayable(tab, kit, 'the camp after the run');
  if (continuing && !(await tab.cdp.evaluate<boolean>(`!!game.save.heroes?.${save.cls}?.run`))) throw new Error('SAVE AND EXIT kept no saved run');
}

/** A save code through SAVES (HOR-82): pasted, Import, its comparison's Replace, then shut, as a player brings one. */
async function importCode(tab: JourneyTab, kit: JourneyKit, code: string) {
  await tab.cdp.evaluate('game.transferSave()');
  await kit.reach(tab, "!document.getElementById('save-transfer').classList.contains('hidden')", 10_000, 'SAVES never opened');
  await tab.cdp.evaluate(`(() => {
    const box = [...document.querySelectorAll('#save-transfer textarea')].find((t) => !t.readOnly);
    box.value = ${JSON.stringify(code)};
    box.dispatchEvent(new Event('input', { bubbles: true }));
    return 1;
  })()`);
  const button = (label: string) => `[...document.querySelectorAll('#save-transfer button')].findIndex((b) => b.textContent.trim() === ${JSON.stringify(label)} && b.offsetParent)`;
  await clickSelector(tab, kit, '#save-transfer button', await tab.cdp.evaluate<number>(button('Import')));
  await kit.reach(tab, `${button('Replace')} >= 0`, 10_000, `SAVES never took the code: ${await tab.cdp.evaluate<string>("document.querySelector('#save-transfer .message')?.textContent ?? ''")}`);
  await clickSelector(tab, kit, '#save-transfer button', await tab.cdp.evaluate<number>(button('Replace')));
  await kit.reach(tab, "document.querySelector('#save-transfer .message.done')", 10_000, 'SAVES never imported the code');
  await press(tab.cdp, 'Escape');
  await kit.reach(tab, "document.getElementById('save-transfer').classList.contains('hidden')", 5_000, 'SAVES never shut');
}
