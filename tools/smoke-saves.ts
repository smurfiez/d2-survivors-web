/**
 * The smoke gate's player journey's saves (HOR-2395, tools/smoke-journey.ts): the states a returning player's save is in
 * that hid traps no test caught, built by the game's own code (meta.ts, resume.ts, terror.ts, cainSearch.ts) as its tests
 * build them, its heroes levelled card by card on a run's host without Pixi. Loaded through Vite in Node with the
 * browser stood in for (tools/harness/headless), as the headless harness loads the game; never in the page.
 *
 * Each reaches the built game the way a player's does: `stored`, the page's localStorage as an older build left it, read
 * and migrated by loadSave; `code`, a save code through SAVES' import (readSaveCode's checks, then importSave); `copy`,
 * the desktop app's copy outside Chromium with localStorage empty (HOR-2418, meta.ts desktopCopy); `none`, no save.
 */
import '../src/game/skills.ts';
import { newBelt } from '../src/game/belt.ts';
import { akaraRing } from '../src/game/cainSearch.ts';
import { kitFor, ROSTER, type ClassName } from '../src/game/classes/index.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { INVENTORY, put, roomFor } from '../src/game/itemGrid.ts';
import { gearLevelUp, gearTotals, type Item } from '../src/game/items.ts';
import { gainLevelLife } from '../src/game/life.ts';
import { bankHero, loadSave, readSaveCode, restartHero, saveCode, slayBaal, type Save } from '../src/game/meta.ts';
import { newPlayer } from '../src/game/player.ts';
import { questItem } from '../src/game/questItems.ts';
import { takeSnapshot, type RunCounters, type RunHost, type SavedRun } from '../src/game/resume.ts';
import { beginReplay, beginTier, openTerror, replayCleared, tierCleared } from '../src/game/terror.ts';
import type { World } from '../src/game/types.ts';
import { applyChoice, newBuild, openChest, rollChoices, type Build } from '../src/game/upgrades.ts';

/** Which of the journey's states (smoke-journey.ts plays each its own way on top of the walk every state gets). */
export type JourneyId = 'fresh' | 'saved-run' | 'ring-owed' | 'restarted' | 'terror' | 'copy' | 'real';

export interface JourneySave {
  id: JourneyId;
  /** What the report calls it. */
  name: string;
  cls: ClassName;
  via: 'stored' | 'code' | 'copy' | 'none';
  /** The stored save's or the copy's JSON, or the save code; empty for none. */
  text: string;
}

/** A run's host without Pixi, as tests/resetWithRun.test.ts has it. */
function host(cls: ClassName): RunHost {
  const kit = kitFor(cls)!;
  let world!: World;
  let build!: Build;
  let run!: RunCounters;
  const h: RunHost = {
    get world() {
      return world;
    },
    get build() {
      return build;
    },
    cls: () => cls,
    difficulty: () => world.difficulty,
    run: () => run,
    setRun: (r) => {
      run = r;
    },
    gearTotals: () => gearTotals({}),
    reset() {
      build = newBuild(kit, 'normal');
      const player = newPlayer(cls, {} as HeroView);
      world = { difficulty: 'normal', time: 0, kills: 0, gold: 0, act: 4, actStart: 0, player, events: [], belt: newBelt(2), enemies: [], pickups: [] } as unknown as World;
      run = { xp: 0, level: 1, pendingLevelUps: 0, pendingChests: [], buildFullAt: null };
    },
    hold: () => {},
    loadSkillArt: async () => {},
    settle: () => {},
    travel: async () => {},
  };
  h.reset();
  return h;
}

/** `h`'s hero `levels` levels on, a card at random each (as a player takes them), a chest now and then. */
function level(h: RunHost, levels: number) {
  const { world, build } = h;
  for (let i = 0; i < levels; i++) {
    const run = h.run();
    run.level++;
    build.level = world.player.level = run.level;
    (build.history ??= []).push('level');
    gainLevelLife(world.player);
    gearLevelUp(world.player, h.gearTotals(), run.level - 1);
    const choices = rollChoices(build);
    applyChoice(build, world, choices[Math.floor(Math.random() * choices.length)]);
    if (i % 5 === 4) openChest(build, world, i % 10 === 9);
  }
}

const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value));

/** A save with `cls`'s hero banked at `bankLevel` as Baal fell on `slain`, the difficulty after it open. */
function banked(cls: ClassName, bankLevel: number, slain: 'normal' | 'nightmare' | 'hell'): { save: Save; h: RunHost; bank: SavedRun } {
  const h = host(cls);
  level(h, bankLevel - 1);
  h.world.time = 1800;
  const bank: SavedRun = { ...copy(takeSnapshot(h)), difficulty: slain };
  const save = loadSave(cls);
  save.unlocked = { ...save.unlocked, [cls]: slain === 'normal' ? 'nightmare' : 'hell' };
  slayBaal(save, cls, slain);
  bankHero(save, bank);
  save.waypointFound = true;
  save.betaNoted = true;
  save.freshStartOffered = true;
  return { save, h, bank };
}

/** Seeded, so a journey plays the same heroes every time (mulberry32). */
function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The journey's states, each as a player's save reaches the game. */
export async function journeySaves(): Promise<JourneySave[]> {
  const random = Math.random;
  Math.random = seeded(2395);
  try {
    const saves: JourneySave[] = [{ id: 'fresh', name: 'a fresh save', cls: 'amazon', via: 'none', text: '' }];

    // HOR-2387: a hero banked at Normal's Baal (level 60) with a run of hers saved, level 64 in Nightmare's Act III, as
    // a version 9 save stored them (its saved run and kept hero), which loadSave folds into the one hero (HOR-2240) and
    // the camp says so once (the one-hero note). Akara's re-draft and start over must both be there to take.
    {
      const cls: ClassName = 'sorceress';
      const { save, h, bank } = banked(cls, 60, 'normal');
      level(h, 4);
      const run: SavedRun = { ...copy(takeSnapshot(h)), difficulty: 'nightmare', act: 3 };
      save.gold = 40_000;
      const v9: Record<string, unknown> = { ...copy(save), version: 9, runs: { [cls]: run }, snapshots: { [cls]: { nightmare: bank } } };
      delete v9.heroes;
      delete v9.freshStartOffered;
      saves.push({ id: 'saved-run', name: 'a kept hero with a saved run (version 9)', cls, via: 'stored', text: JSON.stringify(v9) });
    }

    // HOR-2391: the Search for Cain done, Akara's ring owed, and an inventory full of rings: her menu must still open.
    // Through SAVES' import, as a code from another browser.
    {
      const cls: ClassName = 'barbarian';
      const { save } = banked(cls, 30, 'normal');
      save.gold = 20_000;
      save.cain = { freed: cls, quests: { [cls]: { N1: 'o' } } };
      const bag: Item[] = [];
      for (;;) {
        const ring = akaraRing('N1', cls);
        const cell = roomFor(bag, ring, INVENTORY);
        if (!cell) break;
        put(bag, ring, cell);
      }
      save.inventoryByClass = { ...save.inventoryByClass, [cls]: bag };
      saves.push({ id: 'ring-owed', name: 'a ring owed, the inventory full (a save code)', cls, via: 'code', text: await saveCode(save) });
    }

    // HOR-2393, HOR-2512: a hero who reached Hell (level 75) started over at level 1, kept at Akara: nothing to re-draft
    // till Baal falls again, her earlier self to swap back in.
    {
      const cls: ClassName = 'necromancer';
      const { save } = banked(cls, 75, 'nightmare');
      save.gold = 10_000;
      if (!restartHero(save, cls)) throw new Error('the necromancer never started over');
      saves.push({ id: 'restarted', name: 'a restarted hero', cls, via: 'stored', text: JSON.stringify(save) });
    }

    // HOR-558, HOR-1333: a hero on the Terror ladder, tier 13 open, 12 her best, 7 replayed last, Deckard Cain freed,
    // and gold for Charsi's gamble and imbue.
    {
      const cls: ClassName = 'paladin';
      const { save } = banked(cls, 85, 'hell');
      save.gold = 900_000;
      save.cain = { freed: cls };
      openTerror(save, cls);
      for (let tier = 1; tier <= 12; tier++) {
        beginTier(save, cls, 0);
        tierCleared(save, cls, tier);
      }
      beginReplay(save, cls, 7);
      replayCleared(save, cls);
      saves.push({ id: 'terror', name: 'a hero on the Terror ladder', cls, via: 'stored', text: JSON.stringify(save) });
    }

    // HOR-2418: the desktop app's copy of the save, Chromium's localStorage empty. Her One Tree done, its Book of Skill
    // given and carried, to read from her mercenary's panel once Kashya has hired her one (HOR-2517).
    {
      const cls: ClassName = 'druid';
      const { save } = banked(cls, 40, 'normal');
      save.gold = 15_000;
      save.cain = { freed: cls, quests: { [cls]: { N6: 'g' } } };
      const book = questItem('N6');
      const bag: Item[] = [];
      put(bag, book, roomFor(bag, book, INVENTORY)!);
      save.inventoryByClass = { ...save.inventoryByClass, [cls]: bag };
      saves.push({ id: 'copy', name: "the desktop app's save copy", cls, via: 'copy', text: JSON.stringify(save) });
    }
    return saves;
  } finally {
    Math.random = random;
  }
}


/**
 * Real saves (--saves, never committed: a player's own): each file a save code as SAVES exports it (.txt), played
 * through the import, or a stored save's JSON (.json, the page's localStorage as it was), read and migrated by loadSave.
 * Each plays as the class whose hero is furthest along (or the first it names), its walk the same as every state's.
 */
export async function realSaves(files: { name: string; text: string }[]): Promise<JourneySave[]> {
  const saves: JourneySave[] = [];
  for (const { name, text } of files) {
    const code = !text.trimStart().startsWith('{');
    let raw: Record<string, any>;
    if (code) {
      const read = await readSaveCode(text);
      if ('error' in read) throw new Error(`${name}: ${read.error}`);
      raw = read.save;
    } else raw = JSON.parse(text);
    const level = (cls: ClassName) => {
      const hero = raw.heroes?.[cls] ?? {};
      const runs = [hero.run, hero.kept, raw.runs?.[cls], ...Object.values(raw.snapshots?.[cls] ?? {})] as (SavedRun | undefined)[];
      return Math.max(0, ...runs.map((run) => run?.run.level ?? 0));
    };
    const named = ROSTER.map((entry) => entry.id).filter((cls) => level(cls) > 0 || raw.unlocked?.[cls] || raw.inventoryByClass?.[cls]?.length);
    const cls = [...named].sort((a, b) => level(b) - level(a))[0] ?? 'sorceress';
    saves.push({ id: 'real', name: `${name} (${cls})`, cls, via: code ? 'code' : 'stored', text: text.trim() });
  }
  return saves;
}
