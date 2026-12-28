// The legit check never flags an item the game itself made (HOR-2866, HOR-2926, HOR-2879's lesson): every path that
// makes an item (drops at every difficulty, minute, item level, Magic Find, class and Terror tier, bosses, chests, the
// Cow Level, the treasure thief; Charsi's stock, gamble and imbue; Cain's quest items and Akara's ring, the Codex,
// Wirt's Leg; carried gear, makeUnique, rollBase, upgradeItem on load; mercenaries' gear) rolls items with seeds, and
// each is held to saveCheck.ts itemFault. A sample of each goes into a save, written and read back, through a save code,
// sealed and unsealed, and onto a hero and her mercenary in a run record the service's rules (legit.ts breaches) take
// with the real tables. Needs public/d2/itemstats.json (the real tables).
import { SET_ITEMS } from '../src/game/setList.ts';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { Container, Sprite, Texture } from 'pixi.js';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';

// A floor label draws its text on a canvas, which Node hasn't got (tests/floorPickup.test.ts).
vi.mock('../src/game/worldText.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/game/worldText.ts')>()),
  itemLabel: (text: string) => {
    const label = new Sprite(Texture.WHITE);
    label.anchor.set(0.5, 1);
    label.setSize(text.length * 7, 17);
    return label;
  },
  worldLabel: (text: string) => {
    const label = new Sprite(Texture.WHITE);
    label.setSize(text.length * 7, 17);
    return label;
  },
}));

import '../src/game/skills.ts';
import { cowKingTreasure, FARM_LEVEL } from '../src/game/acts/cows.ts';
import { akaraRing, SEARCH_FOR_CAIN } from '../src/game/cainSearch.ts';
import { CARRY, carriedGear, ENDGAME, MODEST } from '../src/game/carryOver.ts';
import { kitFor, type ClassName } from '../src/game/classes/index.ts';
import { DROPS } from '../src/game/combat.ts';
import { ELITE_LEVELS } from '../src/game/experience.ts';
import type { HeroView } from '../src/game/heroView.ts';
import {
  actBossItemLevel,
  affixNames,
  actBossTreasureLevel,
  baseList,
  canEquip,
  isCharm,
  fitsSlot,
  gambleOffer,
  imbueBase,
  isTwoHanded,
  larzukSockets,
  makeSetItem,
  mostSockets,
  makeUnique,
  rareWords,
  readItem,
  rollBase,
  rollMatches,
  socketJewel,
  socketRefusal,
  uniqueList,
  upgradeItem,
  wirtsLeg,
  type Difficulty,
  type EquipSlot,
  type Item,
} from '../src/game/items.ts';
import { CHARMS, settle } from '../src/game/itemGrid.ts';
import { useItemStats, type ItemStatData } from '../src/game/itemStats.ts';
import { makeRecord, mercGameFlags, type MercInput, type RecordInput } from '../src/game/leaderboard.ts';
import { mercFits } from '../src/game/mercGear.ts';
import { mercKit } from '../src/game/mercKit.ts';
import { gambleOn, imbueFor, imbueOn, loadSave, readSaveCode, rollStock, saveCode, writeSave, type Save } from '../src/game/meta.ts';
import { dropItem } from '../src/game/pickups.ts';
import { newPlayer } from '../src/game/player.ts';
import { QUESTS } from '../src/game/quests.ts';
import { codexItem, questItem, searchItem } from '../src/game/questItems.ts';
import { editedBlockers, itemFault, saveItems, saveProblems, wornFaults } from '../src/game/saveCheck.ts';
import { openTerror, terrorOf, tierBossLevel, tierItemLevel, tierRun } from '../src/game/terror.ts';
import { thiefDrop } from '../src/game/thief.ts';
import type { World } from '../src/game/types.ts';
import { newBuild } from '../src/game/upgrades.ts';
import { breaches, type LegitContext } from '../src/leaderboard/legit.ts';
import { temperRefused, upgradeCost } from '../src/leaderboard/forge.ts';
import { forgeable, itemTemperLines } from '../src/game/forge.ts';
import { validateRecord } from '../src/leaderboard/record.ts';
import type { ItemTables } from '../src/leaderboard/rolls.ts';
import { seedRandom } from './random.ts';
import { simRandom } from '../src/game/simRandom.ts';

const REAL_TABLES = 'public/d2/itemstats.json';
const CLASSES: ClassName[] = ['amazon', 'assassin', 'barbarian', 'druid', 'necromancer', 'paladin', 'sorceress'];
const DIFFICULTIES: Difficulty[] = ['normal', 'nightmare', 'hell'];
const MINUTES = [0, 60, 600, 1200, 5000, 50_000];
const MAGIC_FIND = [0, 100, 300, 1000];
const KEY = 'd2-survivors/save/v1';
/** How many items of each path go into the saves and the records. */
const SAMPLE = 160;
/** LEGIT_FUZZ_SCALE=N rolls N times as many of each path (one by default: about 100,000 items in all). */
const SCALE = Math.max(1, Number(process.env.LEGIT_FUZZ_SCALE) || 1);
/** `n` times over, SCALE times as many. */
const times = (n: number) => Array.from({ length: n * SCALE }, (_, i) => i);

let real: ItemStatData | null = null;
const tables = () => real as unknown as ItemTables;

/** What each path made: its count, the flagged ones (fault, why, its JSON, how it was made), and a sample for the saves. */
interface PathLog {
  count: number;
  flagged: { fault: string; why: string; how: string; item: unknown }[];
  /** An item readItem refuses or reads back otherwise (a save would drop or change it). */
  misread: { how: string; item: unknown; read: unknown }[];
  sample: Item[];
}
const log = new Map<string, PathLog>();
const pathOf = (path: string) => {
  let entry = log.get(path);
  if (!entry) log.set(path, (entry = { count: 0, flagged: [], misread: [], sample: [] }));
  return entry;
};

/** The item as a save keeps it: a JSON copy, its cell aside. */
const asSaved = (item: Item) => {
  const { at: _, ...rest } = JSON.parse(JSON.stringify(item));
  return rest;
};

/** JSON with every object's keys in order: two items alike whatever order their fields were set in. */
const canon = (value: unknown): string =>
  JSON.stringify(value, (_, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b))) : v));

/** Holds `item` (made by `path`, `how`) to itemFault, and to readItem reading it back the same. */
function check(path: string, item: Item, how: string) {
  const entry = pathOf(path);
  entry.count++;
  const fault = itemFault(item);
  if (fault) entry.flagged.push({ fault: fault.fault, why: fault.why, how, item: JSON.parse(JSON.stringify(item)) });
  const read = readItem(JSON.parse(JSON.stringify(item)));
  if (!read || canon(asSaved(read)) !== canon(asSaved(item))) entry.misread.push({ how, item: asSaved(item), read: read && asSaved(read) });
  if (!fault && entry.sample.length < SAMPLE && (entry.count % 3 === 1 || entry.count < 40)) entry.sample.push(item);
}

const flaggedOf = (path: string) => pathOf(path).flagged.slice(0, 5);
const misreadOf = (path: string) => pathOf(path).misread.slice(0, 5);
/** Every path's flagged and misread items are none. */
const expectClean = (...paths: string[]) => {
  for (const path of paths) {
    expect(pathOf(path).count, path).toBeGreaterThan(0);
    expect([path, flaggedOf(path)]).toEqual([path, []]);
    expect([path, misreadOf(path)]).toEqual([path, []]);
  }
};

beforeAll(() => {
  if (existsSync(REAL_TABLES)) {
    real = JSON.parse(readFileSync(REAL_TABLES, 'utf8')) as ItemStatData;
    useItemStats(real);
  }
});
afterAll(() => {
  useItemStats(null);
  const out = process.env.LEGIT_FUZZ_OUT;
  const summary = [...log].map(([path, e]) => ({ path, count: e.count, flagged: e.flagged.length, misread: e.misread.length }));
  console.log(summary.map((s) => `${s.path.padEnd(40)} ${String(s.count).padStart(6)} items, ${s.flagged} flagged, ${s.misread} misread`).join('\n'));
  if (out) writeFileSync(out, JSON.stringify({ paths: [...log].map(([path, e]) => ({ path, count: e.count, flagged: e.flagged, misread: e.misread })), saves: saveFindings, recordCounts }, null, 1));
});
beforeEach(() => {
  localStorage.clear();
  // The game's rolls, each from a seed of its own (tests/setup.ts turns them off for every other test).
  (globalThis as { d2sItemSeeds?: boolean }).d2sItemSeeds = true;
  if (real) useItemStats(real);
  // A clock a millisecond on at each look: play makes its items over minutes, never thousands in one millisecond as
  // these loops would (legit.ts `forged`, HOR-3370).
  const start = Date.now();
  let tick = 0;
  vi.spyOn(Date, 'now').mockImplementation(() => start + tick++);
});
afterEach(() => {
  vi.mocked(Date.now).mockRestore();
});

// ——— A world dropItem rolls in ———

const placeholder = () => new Texture({ source: Texture.WHITE.source });

/** A world as dropItem and layItem ask it, without Pixi's renderer (tests/floorPickup.test.ts). */
function dropWorld(cls: ClassName, difficulty: Difficulty, minute: number, magicFind: number): World {
  const player = newPlayer(cls, {} as HeroView);
  player.magicFind = magicFind;
  const act = Math.floor(simRandom() * 5);
  // A world whose clock is the whole career's (a Terror climb's minutes keep growing, HOR-2879): the act began a few
  // minutes before.
  const time = minute * 60 + Math.floor(simRandom() * 60);
  return {
    difficulty,
    time,
    act,
    actStart: Math.max(0, time - Math.floor(simRandom() * 6 * 60)),
    player,
    pickups: [],
    events: [],
    layer: new Container(),
    art: {
      gems: [],
      pickups: { potion: placeholder(), rejuvenation: placeholder(), gold: placeholder(), scroll: placeholder(), item: placeholder(), chest: placeholder() },
      items: null,
      anims: {},
      missiles: {},
    },
    view: { halfW: 400, halfH: 300 },
  } as unknown as World;
}

/** dropItem's item, the floor cleared after it. */
function drop(world: World, options: Parameters<typeof dropItem>[3] = {}, levels = 0): Item {
  const item = dropItem(world, 0, 0, options, levels);
  for (const p of world.pickups) p.label?.destroy();
  world.pickups.length = 0;
  world.layer.removeChildren();
  return item;
}

/** Each kind of kill's drop options and its levels over the area (combat.ts DROPS, experience.ts ELITE_LEVELS). */
const KILLS: [string, Parameters<typeof dropItem>[3], number][] = [
  ['horde', DROPS.horde, 0],
  ['minion', DROPS.horde, ELITE_LEVELS.unique],
  ['champion', DROPS.champion, ELITE_LEVELS.champion],
  ['superUnique', DROPS.superUnique, ELITE_LEVELS.unique],
  ['randomUnique', { ...DROPS.superUnique, source: 'randomUnique' }, ELITE_LEVELS.unique],
  ['breakable', { source: 'breakable', minRarity: 'magic' }, 0],
  ['barbarianFind', {}, 0],
];

const describeReal = describe.skipIf(!existsSync(REAL_TABLES));

describeReal('drops (pickups.ts dropItem, items.ts rollItem)', () => {
  test('every difficulty, minute, class, kill and Magic Find, at the area its act stands for', () => {
    seedRandom(101);
    for (const difficulty of DIFFICULTIES)
      for (const minute of MINUTES)
        for (const cls of CLASSES)
          for (const [kill, options, levels] of KILLS)
            for (const mf of MAGIC_FIND)
              for (const _ of times(1)) {
              const world = dropWorld(cls, difficulty, minute, mf);
              check('drop: area', drop(world, options, levels), `${difficulty} minute ${minute} ${cls} ${kill} mf ${mf} act ${world.act}`);
            }
    expectClean('drop: area');
  });

  test('item levels 1 to 99 (an area with its own level, as the Moo Moo Farm sets), every class', () => {
    seedRandom(102);
    for (let ilvl = 1; ilvl <= 99; ilvl++)
      for (const cls of CLASSES)
        for (const [kill, options, levels] of [KILLS[0], KILLS[2], KILLS[3]])
          for (const _ of times(1)) {
          const difficulty = DIFFICULTIES[ilvl % 3];
          const world = dropWorld(cls, difficulty, MINUTES[ilvl % MINUTES.length], MAGIC_FIND[ilvl % 4]);
          world.itemLevel = ilvl;
          check('drop: item level 1-99', drop(world, options, levels), `${difficulty} ilvl ${ilvl} ${cls} ${kill}`);
        }
    expectClean('drop: item level 1-99');
  });

  test("act bosses: each act's own item and treasure class levels, risen ones too, both drops", () => {
    seedRandom(103);
    for (const difficulty of DIFFICULTIES)
      for (let act = 0; act < 5; act++)
        for (const lift of [0, 3, 10, 30])
          for (const cls of CLASSES)
            for (const minute of [5, 600, 50_000])
              for (const mf of [0, 300])
                for (const _ of times(1)) {
                const world = dropWorld(cls, difficulty, minute, mf);
                world.act = act;
                const at = { itemLevel: Math.min(99, actBossItemLevel(act, difficulty) + lift), treasureLevel: actBossTreasureLevel(act, difficulty) };
                check('drop: act boss', drop(world, { ...DROPS.actBossQuest, ...at }), `${difficulty} act ${act} lift ${lift} ${cls} quest drop`);
                check('drop: act boss', drop(world, { ...DROPS.actBoss, ...at }), `${difficulty} act ${act} lift ${lift} ${cls}`);
              }
    expectClean('drop: act boss');
  });

  test("chests (Game.openNextChest's roll): a champion's and an act boss's", () => {
    seedRandom(104);
    for (const difficulty of DIFFICULTIES)
      for (const minute of MINUTES)
        for (const cls of CLASSES)
          for (const boss of [false, true])
            for (const mf of MAGIC_FIND)
              for (const _ of times(1)) {
              const world = dropWorld(cls, difficulty, minute, mf);
              const item = drop(world, { ...(boss ? DROPS.superUnique : DROPS.champion), source: 'chest' }, boss ? ELITE_LEVELS.unique : ELITE_LEVELS.champion);
              check('drop: chest', item, `${difficulty} minute ${minute} ${cls} ${boss ? 'act boss' : 'champion'} chest mf ${mf}`);
            }
    expectClean('drop: chest');
  });

  test('Terror tiers: the tier as item level, its affixes paying Magic Find, the endgame unique boost, its bosses', () => {
    seedRandom(105);
    const affixSets = [[], ['packs'], ['packs', 'healing', 'possessed'], ['strong', 'fast', 'packs', 'possessed', 'might', 'healing', 'nobelt']];
    for (const tier of [1, 2, 5, 10, 14, 15, 20, 50, 110, 500, 9999])
      for (const cls of CLASSES)
        for (const affixes of affixSets)
          for (const minute of [10, 1200, 50_000])
            for (const _ of times(1)) {
            const world = dropWorld(cls, 'hell', minute, MAGIC_FIND[tier % 4]);
            world.terror = tierRun(tier, affixes);
            world.itemLevel = tierItemLevel(world.terror.level);
            for (const [kill, options, levels] of KILLS) check('drop: Terror', drop(world, options, levels), `tier ${tier} ${cls} ${kill} affixes ${affixes.length} minute ${minute}`);
            // The tier's act boss (combat.ts): at his own level, risen, or the tier's, up to 99.
            const own = Math.min(99, actBossItemLevel(world.act, 'hell'));
            const at = { itemLevel: Math.max(own, tierItemLevel(tierBossLevel(tier))), treasureLevel: actBossTreasureLevel(world.act, 'hell') };
            check('drop: Terror', drop(world, { ...DROPS.actBossQuest, ...at }), `tier ${tier} ${cls} act boss quest drop`);
            check('drop: Terror', drop(world, { ...DROPS.actBoss, ...at }), `tier ${tier} ${cls} act boss`);
            check('drop: Terror', drop(world, { ...DROPS.superUnique, source: 'chest' }, ELITE_LEVELS.unique), `tier ${tier} ${cls} act boss chest`);
          }
    expectClean('drop: Terror');
  });

  test('the Cow Level: the herd at the farm level, the Cow King by his treasure class, the Cow tier', () => {
    seedRandom(106);
    for (const difficulty of DIFFICULTIES)
      for (const cls of CLASSES)
        for (const mf of MAGIC_FIND)
          for (const i of times(8)) {
            const world = dropWorld(cls, difficulty, [19, 600, 50_000][i % 3], mf);
            world.itemLevel = FARM_LEVEL[difficulty];
            check('drop: Cow Level', drop(world, DROPS.horde, 0), `${difficulty} herd ${cls} mf ${mf}`);
            check('drop: Cow Level', drop(world, DROPS.champion, ELITE_LEVELS.champion), `${difficulty} champion ${cls} mf ${mf}`);
            check('drop: Cow Level', drop(world, cowKingTreasure(difficulty).drop, ELITE_LEVELS.unique), `${difficulty} Cow King ${cls} mf ${mf}`);
          }
    for (const tier of [1, 10, 20, 100])
      for (const cls of CLASSES)
        for (let i = 0; i < 6; i++) {
          const world = dropWorld(cls, 'hell', [10, 1500][i % 2], MAGIC_FIND[i % 4]);
          world.terror = tierRun(tier, ['packs'], true);
          world.itemLevel = tierItemLevel(world.terror.level);
          check('drop: Cow Level', drop(world, DROPS.horde, 0), `Cow tier ${tier} herd ${cls}`);
          check('drop: Cow Level', drop(world, cowKingTreasure('hell', world.terror.level).drop, ELITE_LEVELS.unique), `Cow tier ${tier} Cow King ${cls}`);
        }
    expectClean('drop: Cow Level');
  });

  test("the treasure thief: a champion's draw with his Magic Find on top", () => {
    seedRandom(107);
    for (const difficulty of DIFFICULTIES)
      for (const minute of MINUTES)
        for (const cls of CLASSES)
          for (const mf of MAGIC_FIND)
            for (const _ of times(4)) {
              const world = dropWorld(cls, difficulty, minute, mf);
              check('drop: treasure thief', drop(world, thiefDrop(DROPS.champion), ELITE_LEVELS.champion), `${difficulty} minute ${minute} ${cls} mf ${mf}`);
            }
    for (const tier of [1, 15, 100])
      for (const cls of CLASSES)
        for (let i = 0; i < 8; i++) {
          const world = dropWorld(cls, 'hell', 2000, 300);
          world.terror = tierRun(tier, ['packs', 'healing']);
          world.itemLevel = tierItemLevel(world.terror.level);
          check('drop: treasure thief', drop(world, thiefDrop(DROPS.champion), ELITE_LEVELS.champion), `tier ${tier} ${cls}`);
        }
    expectClean('drop: treasure thief');
  });
});

describeReal("Charsi's stock, gamble and imbue", () => {
  /** A save with `cls` at `difficulty`, its best time `best` seconds there, and the Terror tiers to `tier`. */
  function charsiSave(cls: ClassName, difficulty: Difficulty, best: number, tier = 0): Save {
    localStorage.clear();
    const save = loadSave(cls);
    save.unlocked = { [cls]: difficulty };
    save.bestTimes = { normal: 1800, nightmare: difficulty === 'normal' ? 0 : 1800, hell: 0, [difficulty]: best };
    save.gold = 1e9;
    if (tier > 0) {
      openTerror(save, cls);
      const record = terrorOf(save, cls)!;
      record.best = record.cleared = tier;
      record.open = tier + 1;
    }
    return save;
  }

  test('stock at each difficulty and minute', () => {
    seedRandom(201);
    for (const difficulty of DIFFICULTIES)
      for (const minute of [0, 5, 12, 20, 30, 60, 1000, 50_000])
        for (const cls of CLASSES)
          for (const _ of times(4)) for (const item of rollStock(cls, minute, difficulty)) check("Charsi's stock", item, `${difficulty} minute ${minute} ${cls}`);
    expectClean("Charsi's stock");
  });

  test('gamble and its offer at each difficulty, best time and Terror tier', () => {
    seedRandom(202);
    for (const difficulty of DIFFICULTIES)
      for (const best of [0, 300, 900, 1800])
        for (const tier of difficulty === 'hell' ? [0, 1, 10, 20, 200] : [0])
          for (const cls of CLASSES) {
            const save = charsiSave(cls, difficulty, best, tier);
            const offer = gambleOffer(1, 30, cls, 12);
            for (const item of offer) check('Charsi: gamble offer', item, `${difficulty} ${cls}`);
            for (const _ of times(12)) for (const offered of offer) check('Charsi: gamble', gambleOn(save, cls, offered, 0), `${difficulty} best ${best} tier ${tier} ${cls} on ${offered.base}`);
          }
    expectClean('Charsi: gamble offer', 'Charsi: gamble');
  });

  test('imbue at each difficulty, best time and Terror tier', () => {
    seedRandom(203);
    for (const difficulty of DIFFICULTIES)
      for (const best of [0, 900, 1800])
        for (const tier of difficulty === 'hell' ? [0, 5, 25] : [0])
          for (const cls of CLASSES) {
            const save = charsiSave(cls, difficulty, best, tier);
            for (const _ of times(30)) {
              save.inventoryByClass[cls] = [];
              // Her price grows with each Imbue: a save that can always pay.
              save.gold = 1e9;
              save.imbues = 0;
              check('Charsi: imbue base', imbueFor(save, cls), `${difficulty} best ${best} tier ${tier} ${cls}`);
              const item = imbueOn(save, cls);
              expect(item).not.toBeNull();
              check('Charsi: imbue', item!, `${difficulty} best ${best} tier ${tier} ${cls}`);
            }
            for (let i = 0; i < 20; i++) check('Charsi: imbue base', imbueBase(30 + i, 1 + i * 5, cls), `imbueBase ilvl ${1 + i * 5} ${cls}`);
          }
    expectClean('Charsi: imbue base', 'Charsi: imbue');
  });
});

describeReal("quests: Cain's quest items, Akara's ring, the Horadric Codex, Wirt's Leg", () => {
  test('each made as the game makes it', () => {
    seedRandom(301);
    for (const quest of QUESTS) if (quest.reward !== 'ring') for (let i = 0; i < 5; i++) check('quest items', questItem(quest.id), quest.id);
    for (let i = 0; i < 20; i++) {
      check('quest items', searchItem('inifuss'), 'Scroll of Inifuss');
      check('quest items', searchItem('key'), 'Key to the Cairn Stones');
      check('quest items', codexItem(), 'Horadric Codex');
      check('quest items', wirtsLeg(), "Wirt's Leg");
    }
    for (const id of Object.values(SEARCH_FOR_CAIN)) for (const cls of CLASSES) for (const _ of times(200)) check("Akara's ring", akaraRing(id, cls), `${id} ${cls}`);
    expectClean('quest items', "Akara's ring");
  });
});

describeReal('carried over and made directly', () => {
  test('carryOver.ts: every kit, class and difficulty', () => {
    seedRandom(401);
    const kits = { finished: CARRY, modest: MODEST };
    for (const cls of CLASSES)
      for (const _ of times(8)) {
        for (const [name, kit] of Object.entries(kits))
          for (const to of ['nightmare', 'hell'] as const) for (const item of Object.values(carriedGear(cls, kit[to].from, kit[to].gear))) check('carried gear', item!, `${name} into ${to} ${cls}`);
        for (const item of Object.values(carriedGear(cls, ENDGAME.from, ENDGAME.gear))) check('carried gear', item!, `endgame ${cls}`);
      }
    expectClean('carried gear');
    // About 2.5 s alone, past the default 5 s in a loaded full run since HOR-5878's StaffMods (more mods to check).
  }, 20_000);

  test('makeUnique: every unique at its own item level, between and 99, at any minute', () => {
    seedRandom(402);
    for (const u of uniqueList())
      for (const ilvl of [u.lvl, Math.round((u.lvl + 99) / 2), 99])
        for (const level of [0, 30, 50_000])
          for (const _ of times(1)) check('makeUnique', makeUnique(u, level, Math.max(1, ilvl)), `${u.name} ilvl ${ilvl} level ${level}`);
    expectClean('makeUnique');
  });

  test('makeSetItem: every set item at its own item level, between and 99, at any minute (HOR-174)', () => {
    seedRandom(406);
    for (const def of SET_ITEMS)
      for (const ilvl of [def.lvl, Math.round((def.lvl + 99) / 2), 99])
        for (const level of [0, 30, 50_000])
          for (const _ of times(1)) check('makeSetItem', makeSetItem(def, level, Math.max(1, ilvl)), `${def.name} ilvl ${ilvl} level ${level}`);
    expectClean('makeSetItem');
  });

  test('rollBase: every base, white, magic and rare, at item levels 1-99 and every class', () => {
    seedRandom(403);
    const ilvls = [1, 7, 15, 28, 40, 49, 60, 75, 85, 99];
    let i = 0;
    for (const base of baseList())
      for (const rarity of ['normal', 'magic', 'rare'] as const)
        for (const ilvl of ilvls)
          for (const _ of times(1)) {
          const cls = CLASSES[i++ % CLASSES.length];
          check('rollBase', rollBase(base.name, rarity, MINUTES[i % MINUTES.length], ilvl, i % 5 === 0 ? undefined : cls), `${base.name} ${rarity} ilvl ${ilvl} ${cls}`);
        }
    expectClean('rollBase');
  });

  test('upgradeItem as a save loads: a unique from before its D2 stats, one under an old name, old poison', () => {
    seedRandom(404);
    // A unique from before HOR-164: its base's own mod alone, no stats and no stamp; it rolls them as it's read.
    for (const u of uniqueList())
      for (let i = 0; i < 3; i++) {
        const fresh = makeUnique(u, 40, 99);
        const old: Record<string, unknown> = { ...asSaved(fresh), mods: fresh.mods.filter((m) => m.implicit) };
        delete old.stats;
        delete old.roll;
        delete old.defense;
        const read = readItem(old);
        if (!read) pathOf('upgradeItem on load').misread.push({ how: `${u.name} without stats`, item: old, read: null });
        else check('upgradeItem on load', read, `${u.name} without stats`);
      }
    // Under an old name (RENAMED_UNIQUES).
    const renamed: [string, string, string][] = [
      ['Stone of Jordan', 'The Stone of Jordan', 'Ring'],
      ['Lazarus Spire', 'Spire of Lazarus', ''],
      ['Piercerib', "Rogue's Bow", ''],
      ["Iro's Torch", 'Torch of Iro', ''],
    ];
    for (const [old, now] of renamed) {
      const def = uniqueList().find((u) => u.name === now);
      if (!def) continue;
      for (let i = 0; i < 10; i++) {
        const fresh = makeUnique(def, 40, 99);
        const read = readItem({ ...asSaved(fresh), name: old });
        if (!read) pathOf('upgradeItem on load').misread.push({ how: `${old} renamed`, item: { ...asSaved(fresh), name: old }, read: null });
        else check('upgradeItem on load', read, `${old} renamed`);
      }
    }
    // A voodoo head's poison from before HOR-235 (two automagic flatDamage mods, half its dose each) and HOR-230's one
    // poisonDamage mod: each becomes the pair it is now as it's read. From before the seeds: no stamp.
    const heads = baseList().filter((b) => b.itype === 'head');
    expect(heads.length).toBeGreaterThan(0);
    for (const head of heads)
      for (const rarity of ['normal', 'magic', 'rare'] as const)
        for (let i = 0; i < 8; i++) {
          const fresh = rollBase(head.name, rarity, 30, [10, 30, 60, 99][i % 4], 'necromancer');
          const min = fresh.mods.find((m) => m.auto && m.stat === 'poisonMinDamage');
          const max = fresh.mods.find((m) => m.auto && m.stat === 'poisonMaxDamage');
          if (!min || !max) continue;
          const rest = fresh.mods.filter((m) => m !== min && m !== max);
          const flat = { ...asSaved(fresh), roll: undefined, mods: [...rest, ...[min, max].map((m) => ({ stat: 'flatDamage', value: (m.value * min.length!) / 256 / 2, auto: true }))] };
          const legacy = { ...asSaved(fresh), roll: undefined, mods: [...rest, { stat: 'poisonDamage', value: min.value, length: min.length, auto: true }] };
          for (const [how, old] of [['flat', flat], ['poisonDamage', legacy]] as const) {
            const read = readItem(JSON.parse(JSON.stringify(old)));
            if (!read) pathOf('upgradeItem on load').misread.push({ how: `${head.name} ${how} poison`, item: old, read: null });
            else check('upgradeItem on load', read, `${head.name} ${rarity} ${how} poison`);
          }
        }
    // Every item the paths above made, read back as a save reads it: upgradeItem again on the copy.
    for (const [path, entry] of log) {
      if (path === 'upgradeItem on load') continue;
      for (const item of entry.sample) {
        const copy = JSON.parse(JSON.stringify(item)) as Item;
        upgradeItem(copy);
        check('upgradeItem on load', copy, `${path} upgraded again`);
      }
    }
    expectClean('upgradeItem on load');
  });

  test("sockets (HOR-4663): Larzuk's Essence on every path's items, a unique's own, jewels of every path in them", () => {
    seedRandom(4663);
    // The jewels the paths above dropped, and more rolled at every item level, magic and rare, for every class.
    const jewels = [...log.values()].flatMap((e) => e.sample.filter((it) => it.type === 'jewel'));
    for (const ilvl of [1, 20, 40, 66, 85, 99]) for (const _ of times(20)) jewels.push(rollBase('Jewel', jewels.length % 3 ? 'magic' : 'rare', 40, ilvl, CLASSES[jewels.length % CLASSES.length]));
    for (const jewel of jewels) check('jewels', jewel, `${jewel.name} ilvl ${jewel.roll?.[2]}`);
    expectClean('jewels');
    let n = 0;
    const next = () => JSON.parse(JSON.stringify(jewels[n++ % jewels.length])) as Item;
    // Every path's socketable items, socketed as the essence does and filled, a unique's own sockets too.
    for (const [path, entry] of [...log]) {
      if (path === 'jewels' || path === 'sockets') continue;
      for (const item of entry.sample) {
        if (item.rarity === 'runeword' || item.type === 'quest' || mostSockets(item) === 0) continue;
        const copy = JSON.parse(JSON.stringify(item)) as Item;
        if (!copy.sockets) {
          if (socketRefusal(copy)) continue;
          copy.sockets = larzukSockets(copy);
        }
        for (let i = 0; i < copy.sockets; i++) socketJewel(copy, next());
        check('sockets', copy, `${path}: ${copy.name}, ${copy.sockets} sockets`);
      }
    }
    // The uniques and set items with sockets of their own, filled, at their item levels and 99.
    for (const def of [...uniqueList(), ...SET_ITEMS])
      for (const ilvl of [def.lvl, 99]) {
        const item = 'set' in def ? makeSetItem(def, 40, ilvl) : makeUnique(def, 40, ilvl);
        if (!item.sockets) continue;
        for (let i = 0; i < item.sockets; i++) socketJewel(item, next());
        check('sockets', item, `${item.name} ilvl ${ilvl}, its own ${item.sockets}`);
      }
    expect(pathOf('sockets').count).toBeGreaterThan(200);
    expectClean('sockets');
  });
});

describeReal('mercenaries', () => {
  test("mercKit.ts's uniques, and gear from every path on each type", () => {
    seedRandom(501);
    for (const type of ['rogue', 'desert', 'ironWolf', 'barbarian'] as const)
      for (const picks of [[], ['frenzy']])
        for (let i = 0; i < 25; i++) for (const [, piece] of Object.entries(mercKit(type, picks))) check('merc: kit', makeUnique(piece!, 99, 99), `${type} ${piece!.name}`);
    expectClean('merc: kit');
  });
});

// ——— Through the save ———

const SHARED_TABS = ['shared1', 'shared2', 'shared3'] as const;
const SLOT_ORDER: EquipSlot[] = ['weapon', 'shield', 'head', 'body', 'gloves', 'belt', 'boots', 'amulet', 'ring1', 'ring2'];
type MercType = 'rogue' | 'desert' | 'ironWolf' | 'barbarian';
const MERC_FOR: MercType[] = ['rogue', 'desert', 'ironWolf', 'barbarian'];

/** A set `cls` can wear from `items`: each slot's first that fits it, no shield beside a two-handed weapon. */
function wornSet(items: Item[], cls: ClassName): Partial<Record<EquipSlot, Item>> {
  const worn: Partial<Record<EquipSlot, Item>> = {};
  const used = new Set<Item>();
  for (const slot of SLOT_ORDER) {
    if (slot === 'shield' && worn.weapon && isTwoHanded(worn.weapon, cls)) continue;
    const item = items.find((it) => !used.has(it) && it.type !== 'quest' && it.base !== "Wirt's Leg" && fitsSlot(it, slot, cls) && canEquip(it, cls) && (slot !== 'shield' || it.type === 'shield'));
    if (item) {
      worn[slot] = item;
      used.add(item);
    }
  }
  return worn;
}

/** A merc's set of `type` from `items`. */
function mercSet(items: Item[], type: MercType): Partial<Record<'weapon' | 'head' | 'body' | 'shield', Item>> {
  const worn: Partial<Record<'weapon' | 'head' | 'body' | 'shield', Item>> = {};
  for (const slot of ['weapon', 'head', 'body', 'shield'] as const) {
    const item = items.find((it) => it.type !== 'quest' && mercFits(type, it, slot) && !Object.values(worn).includes(it));
    if (item) worn[slot] = item;
  }
  return worn;
}

/** A save holding `items`: each hero's stash tab, the shared ones, her inventory, worn set, Charsi's, her mercenary's. */
function saveHolding(items: Item[], path: string): Save {
  localStorage.clear();
  const save = loadSave('amazon');
  const gear = items.filter((it) => it.type !== 'quest');
  // Only the inventory and her personal tab take a quest item but the Codex (questItems.ts boundGrid).
  const bound = (it: Item) => it.type === 'quest' && it.base !== codexItem().base;
  const free = items.filter((it) => !bound(it));
  const tabs = save.stashTabs as Record<string, Item[]>;
  SHARED_TABS.forEach((tab, i) => (tabs[tab] = free.filter((_, k) => k % 6 === i).slice(0, 12)));
  CLASSES.forEach((cls, c) => {
    tabs[cls] = items.filter((_, k) => k % 6 === 3 && k % 7 === c).slice(0, 12);
    save.inventoryByClass[cls] = items.filter((it, k) => k % 6 === 4 && (bound(it) || k % 7 === c)).slice(0, 8);
    save.equippedByClass[cls] = wornSet(gear.slice(c * 5).concat(gear), cls);
  });
  // Charsi's: her stock and imbue as she rolls them, her gamble's white bases; what came from her goes back to her.
  if (path === "Charsi's stock") save.stockByClass = { amazon: items.slice(0, 6) };
  if (path === 'Charsi: gamble offer') save.gambleByClass = { amazon: items.slice(0, 12) };
  if (path === 'Charsi: imbue base') save.imbueByClass = { amazon: items[0] };
  // Her mercenary, the type whose slots the items fill best.
  const type = MERC_FOR.map((t) => [t, mercSet(gear, t)] as const).sort((a, b) => Object.keys(b[1]).length - Object.keys(a[1]).length)[0];
  if (type && Object.keys(type[1]).length) save.mercs = { amazon: { active: type[0], hired: { [type[0]]: { name: 0, picks: [], worn: type[1] } } } } as Save['mercs'];
  return save;
}

/** Each item of `save` by its id, as a save keeps it. */
const byId = (save: Save) => new Map(saveItems(save).map((it) => [it.id, canon(asSaved(it))]));

/** What came back from `save` written and read: lost items, changed ones, and the checks' findings. */
function compare(written: Save, read: Save) {
  const before = byId(written);
  const after = byId(read);
  const lost = [...before.keys()].filter((id) => !after.has(id));
  const changed = [...before].filter(([id, json]) => after.has(id) && after.get(id) !== json).map(([id, json]) => ({ before: JSON.parse(json), after: JSON.parse(after.get(id)!) }));
  const faults = saveItems(read).flatMap((it) => (itemFault(it) ? [{ fault: itemFault(it), item: asSaved(it) }] : []));
  return { lost, changed, faults, problems: saveProblems(read, 50), blockers: editedBlockers(read), edited: !!read.leaderboard?.edited, seeds: saveItems(read).filter((it) => rollMatches(it) === false).map(asSaved) };
}

const clean = { lost: [], changed: [], faults: [], problems: [], blockers: [], edited: false, seeds: [] };

/** What the save tests found, for the log. */
const saveFindings: unknown[] = [];
/** How many records the service's rules held, and the items worn in them. */
const recordCounts = { records: 0, worn: 0, saves: 0 };

/** Where in `save` the item `id` lies. */
function whereIn(save: Save, id: string): string {
  for (const [tab, items] of Object.entries(save.stashTabs ?? {})) if (items?.some((it) => it.id === id)) return `stash ${tab}`;
  for (const [cls, items] of Object.entries(save.inventoryByClass ?? {})) if (items?.some((it) => it.id === id)) return `inventory ${cls}`;
  for (const [cls, set] of Object.entries(save.equippedByClass ?? {})) for (const [slot, it] of Object.entries(set ?? {})) if (it?.id === id) return `worn ${cls} ${slot}`;
  for (const [cls, items] of Object.entries(save.stockByClass ?? {})) if (items?.some((it) => it.id === id)) return `stock ${cls}`;
  for (const [cls, items] of Object.entries(save.gambleByClass ?? {})) if (items?.some((it) => it.id === id)) return `gamble ${cls}`;
  return 'merc or imbue';
}

describeReal('through the save: written and read, a save code, sealed and from before the seal', () => {
  test('every path', async () => {
    const results: Record<string, unknown> = {};
    for (const [path, entry] of log) {
      if (!entry.sample.length) continue;
      const save = saveHolding(entry.sample, path);
      const written = JSON.parse(JSON.stringify(save)) as Save;
      // Before anything: the save as held.
      const held = { problems: saveProblems(save, 50), blockers: editedBlockers(save), worn: wornFaults(save).map((w) => asSaved(w.item)) };
      expect([path, held]).toEqual([path, { problems: [], blockers: [], worn: [] }]);
      // Written (sealed) and read back.
      writeSave(save);
      const sealed = compare(written, loadSave('amazon'));
      // From before the seal (version 10, no seal): loadSave holds it to the rule checks.
      const raw = JSON.parse(localStorage.getItem(KEY)!);
      delete raw.seal;
      raw.version = 10;
      localStorage.setItem(KEY, JSON.stringify(raw));
      const unsealed = compare(written, loadSave('amazon'));
      // A save code, and one from before the seal.
      // A code leaves Charsi's stock, gamble and base to imbue behind (meta.ts readImported): the rest comes over.
      const carried = { ...written, stockByClass: {}, gambleByClass: {}, imbueByClass: undefined } as Save;
      const code = await readSaveCode(await saveCode(save));
      const fromCode = 'save' in code ? compare(carried, code.save) : { error: code.error };
      const { seal: _, ...bare } = JSON.parse(JSON.stringify({ ...save, version: 10 }));
      const oldCode = await readSaveCode(await codeFrom(JSON.stringify(bare)));
      const fromOldCode = 'save' in oldCode ? compare(carried, oldCode.save) : { error: oldCode.error };
      results[path] = { sealed, unsealed, fromCode, fromOldCode };
      recordCounts.saves += saveItems(written).length;
      for (const [way, got] of Object.entries({ sealed, unsealed, fromCode, fromOldCode })) {
        if (JSON.stringify(got) === JSON.stringify(clean)) continue;
        // What a lost item was, as written.
        const lost = 'lost' in got ? got.lost.map((id) => saveItems(written).find((it) => it.id === id)).map((it) => it && { ...asSaved(it), where: whereIn(written, it.id) }) : [];
        saveFindings.push({ path, way, got, lost });
      }
    }
    expect(Object.keys(results).length).toBeGreaterThan(15);
    expect(saveFindings).toEqual([]);
  });
});

/** A code of `text` as saveCode packs one (tests/legitAgain.test.ts). */
async function codeFrom(text: string) {
  const deflated = await new Response(new Blob([text]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer();
  let binary = '';
  for (const byte of new Uint8Array(deflated)) binary += String.fromCharCode(byte);
  return `D2S1:${btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')}`;
}

// ——— Onto a hero in a run record ———

/** The service's own rules with the real tables and no releases (its build isn't checked). */
const service = (): LegitContext => ({ releases: null, tables: tables(), now: Date.parse('2026-10-25T00:00:00Z'), acceptDev: false });

/** A clear of Hell's Baal by a level-90 `cls` wearing `equipped`, her mercenary `merc` of `type` wearing his. */
function clearBy(cls: ClassName, equipped: Partial<Record<EquipSlot, Item>>, type: MercType, merc: Partial<Record<'weapon' | 'head' | 'body' | 'shield', Item>>, charms: Item[] = []) {
  const build = newBuild(kitFor(cls)!, 'hell');
  const mercInput: MercInput = {
    view: {
      type,
      typeName: type,
      name: 'Kyle',
      level: 90,
      joins: 1,
      stats: { strength: 100, dexterity: 100, damage: [10, 20], defense: 100, life: 1000, lifeMax: 1000, resist: { fire: 0, cold: 0, lightning: 0, poison: 0 } },
      base: { level: 90, str: 100, dex: 100 },
      picks: [],
      worn: merc,
      dead: false,
    } as unknown as MercInput['view'],
    ranks: { life: 0, resist: 0, defense: 0 },
    wares: { life: 0, resist: 0, defense: 0 },
  };
  const input: RecordInput = {
    runId: 'r_legit_fuzz_00000001',
    player: 'p_legit_fuzz_00000001',
    name: null,
    build: '20261024.1 · abcdef0',
    platform: 'web',
    lang: 'en',
    endedAt: '2026-10-25T00:00:00.000Z',
    board: { kind: 'difficulty', difficulty: 'hell' },
    time: 1900,
    continued: true,
    cls,
    level: 90,
    xp: 0,
    glow: false,
    hero: { ...build, slots: build.slots ?? 6, history: [], unspent: 0 } as unknown as RecordInput['hero'],
    equipped: equipped as RecordInput['equipped'],
    charms,
    ranks: {},
    tomes: { strength: 0, dexterity: 0, vitality: 0, energy: 0 },
    stats: [],
    numbers: { life: 500, strength: 40, dexterity: 40, vitality: 40, energy: 40, fireResist: 0, coldResist: 0, lightningResist: 0, poisonResist: 0, magicFind: 0 },
    merc: mercInput,
    imported: false,
    edited: false,
  };
  return { record: makeRecord(input), mercFlags: mercGameFlags(mercInput) };
}

describeReal("onto a hero and her mercenary: the record's flags and the service's rules", () => {
  test('every path, every class, every mercenary type', () => {
    const found: unknown[] = [];
    let records = 0;
    let worn = 0;
    for (const [path, entry] of log) {
      const gear = entry.sample.filter((it) => it.type !== 'quest' && it.base !== "Wirt's Leg");
      if (!gear.length) continue;
      CLASSES.forEach((cls, c) => {
        // A few sets each, from different parts of the sample.
        for (let start = 0; start < gear.length; start += 40) {
          const pool = gear.slice(start).concat(gear.slice(0, start)).slice(c * 3).concat(gear);
          const equipped = wornSet(pool, cls);
          const type = MERC_FOR[(c + start) % 4];
          const merc = mercSet(pool, type);
          if (!Object.keys(equipped).length && !Object.keys(merc).length) continue;
          const { record, mercFlags } = clearBy(cls, equipped, type, merc);
          records++;
          worn += Object.keys(equipped).length + Object.keys(merc).length;
          // As the service reads it: validated from JSON, then its rules.
          const validated = validateRecord(JSON.parse(JSON.stringify(record)));
          const refused = 'v' in validated ? breaches(validated, service()) : [{ reason: 'invalid', detail: JSON.stringify(validated) }];
          if (record.flags.length || mercFlags.length || refused.length)
            found.push({ path, cls, type, flags: record.flags, mercFlags, refused, equipped: Object.fromEntries(Object.entries(equipped).map(([s, it]) => [s, asSaved(it!)])), merc: Object.fromEntries(Object.entries(merc).map(([s, it]) => [s, asSaved(it!)])) });
        }
      });
    }
    recordCounts.records = records;
    recordCounts.worn = worn;
    expect(records).toBeGreaterThan(100);
    expect(found.slice(0, 3)).toEqual([]);
  });

  test("Charsi's Forge (HOR-6256): every path's gear tempered 25 times at random and upgraded to its elite, on every class", () => {
    seedRandom(6256);
    // As the service makes a state: tempers on lines at random, every upgrade there is, and its head. Never a temper on
    // a magic item (HOR-6743: Temper refuses one; HOR-7005: a run wearing one is refused), only its upgrade.
    const forged = (item: Item): Item => {
      const lines = temperRefused(item.rarity as Parameters<typeof temperRefused>[0]) ? [] : itemTemperLines(item);
      const t: Record<string, number> = {};
      for (let k = 0; k < 25 && lines.length; k++) {
        const key = lines[Math.floor(simRandom() * lines.length)].key;
        t[key] = (t[key] ?? 0) + 1;
      }
      let up = 0;
      while (upgradeCost(item.base, { up }, item.rarity) !== null) up++;
      return { ...item, forge: { ...(Object.keys(t).length && { t }), ...(up && { up }), h: '0123456789abcdef' } };
    };
    const found: unknown[] = [];
    let records = 0;
    let upgraded = 0;
    for (const [path, entry] of [...log]) {
      if (path.startsWith('forge ')) continue;
      const gear = entry.sample.filter((it) => it.type !== 'quest' && it.base !== "Wirt's Leg" && forgeable(it)).map(forged);
      if (!gear.length) continue;
      // Each held to the save's item check and read back the same, its Forge state with it.
      for (const item of gear) check(`forge ${path}`, item, `${item.name} ${JSON.stringify(item.forge)}`);
      upgraded += gear.filter((it) => it.forge?.up).length;
      CLASSES.forEach((cls, c) => {
        for (let start = 0; start < gear.length; start += 40) {
          const pool = gear.slice(start).concat(gear.slice(0, start)).slice(c * 3).concat(gear);
          const equipped = wornSet(pool, cls);
          const type = MERC_FOR[(c + start) % 4];
          const merc = mercSet(pool, type);
          if (!Object.keys(equipped).length && !Object.keys(merc).length) continue;
          const { record, mercFlags } = clearBy(cls, equipped, type, merc);
          records++;
          const validated = validateRecord(JSON.parse(JSON.stringify(record)));
          const refused = 'v' in validated ? breaches(validated, service()) : [{ reason: 'invalid', detail: JSON.stringify(validated) }];
          if (record.flags.length || mercFlags.length || refused.length) found.push({ path, cls, type, flags: record.flags, mercFlags, refused, equipped: Object.fromEntries(Object.entries(equipped).map(([s, it]) => [s, asSaved(it!)])) });
        }
      });
    }
    expectClean(...[...log.keys()].filter((path) => path.startsWith('forge ')));
    expect(records).toBeGreaterThan(100);
    expect(upgraded).toBeGreaterThan(100);
    expect(found.slice(0, 3)).toEqual([]);
  });

  test("her Charms window (HOR-1367): every charm a path made and rollBase's at each item level, Gheed's Fortune, laid out as the game lays them", () => {
    seedRandom(407);
    const charms = [...log.values()].flatMap((e) => e.sample.filter(isCharm));
    for (const base of ['Small Charm', 'Large Charm', 'Grand Charm'])
      for (const ilvl of [1, 15, 40, 60, 75, 90, 99]) for (const _ of times(12)) charms.push(rollBase(base, 'magic', 0, ilvl, CLASSES[charms.length % CLASSES.length]));
    const gheed = uniqueList().find((u) => u.name === "Gheed's Fortune")!;
    for (const ilvl of [62, 80, 99]) for (const _ of times(4)) charms.push(makeUnique(gheed, 0, ilvl));
    for (const item of charms) check('charms', item, `${item.base} ${item.name} ilvl ${item.level}`);
    expectClean('charms');
    const found: unknown[] = [];
    let windows = 0;
    for (let start = 0; start < charms.length; start += 9) {
      // A window as the game lays one (Game.ts postRun): one Gheed's Fortune at most, the rest where they fit.
      let ones = 0;
      const pool = charms.slice(start, start + 9).filter((it) => it.rarity !== 'unique' || ones++ === 0).map((it) => ({ ...it, at: undefined }));
      const laid = settle(pool, CHARMS).placements.map((p) => p.item);
      const cls = CLASSES[windows++ % CLASSES.length];
      const { record } = clearBy(cls, {}, 'rogue', {}, laid);
      const validated = validateRecord(JSON.parse(JSON.stringify(record)));
      const refused = 'v' in validated ? breaches(validated, service()) : [{ reason: 'invalid', detail: JSON.stringify(validated) }];
      if (record.flags.length || refused.length || record.hero.charms?.length !== laid.length) found.push({ cls, flags: record.flags, refused, charms: laid.map(asSaved) });
    }
    expect(windows).toBeGreaterThan(20);
    expect(found.slice(0, 3)).toEqual([]);
  });

  test('the control: an empty hero is taken, and a forged item is not', () => {
    const empty = clearBy('sorceress', {}, 'rogue', {});
    expect(empty.record.flags).toEqual([]);
    expect(breaches(empty.record, service())).toEqual([]);
    const ring = { id: 'forged', base: 'Ring', type: 'ring', rarity: 'magic', name: 'Ring of Strength', level: 7, mods: [{ stat: 'strength', value: 999 }] } as Item;
    expect(breaches(clearBy('sorceress', { ring1: ring }, 'rogue', {}).record, service()).map((b) => b.reason)).toContain('gear');
  });
});

// ——— Edges ———

describeReal('edges', () => {
  test("every name the game gives is one readItem reads: D2's letters, 64 at most", () => {
    const NAME = /^[A-Za-z' -]{1,64}$/;
    const bad: string[] = [];
    for (const u of uniqueList()) if (!NAME.test(u.name)) bad.push(`unique ${u.name}`);
    const bases = baseList();
    for (const b of bases) if (!NAME.test(b.name)) bad.push(`base ${b.name}`);
    const prefixes = affixNames('prefix');
    const suffixes = affixNames('suffix');
    for (const a of [...prefixes, ...suffixes]) if (!NAME.test(a)) bad.push(`affix ${a}`);
    // The longest magic name: any prefix, base and suffix together (more than any one base takes).
    const longest = (list: string[]) => Math.max(...list.map((n) => n.length));
    // An essence is never magic (HOR-8111's Festering Essence of Destruction is the longest base name).
    const magic = longest(prefixes) + 1 + longest(bases.filter((b) => b.type !== 'essence').map((b) => b.name)) + 1 + longest(suffixes);
    if (magic > 64) bad.push(`magic names up to ${magic} letters`);
    for (const b of bases) {
      const words = [rareWords('prefix', b.itype), rareWords('suffix', b.itype)];
      for (const w of words.flat()) if (!NAME.test(w)) bad.push(`rare word ${w}`);
      if (words[0].length && words[1].length && longest(words[0]) + 1 + longest(words[1]) > 64) bad.push(`rare names on ${b.name}`);
    }
    expect(bad).toEqual([]);
  });

  test("a world's minute past 100,000 (a saved run's clock reads to MAX_TIER hours: resume.ts MAX_RUN_TIME)", () => {
    seedRandom(901);
    const found: unknown[] = [];
    for (const minute of [99_000, 99_988, 99_990, 120_000, 599_000])
      for (const cls of CLASSES) {
        const world = dropWorld(cls, 'hell', minute, 300);
        world.terror = tierRun(500, ['packs']);
        world.itemLevel = tierItemLevel(world.terror.level);
        const item = drop(world, DROPS.champion, ELITE_LEVELS.champion);
        const fault = itemFault(item);
        if (fault) found.push({ minute, level: item.level, fault, readItem: readItem(JSON.parse(JSON.stringify(item))) === null ? 'refused' : 'read' });
      }
    expect(found).toEqual([]);
  });

  test("a session without the tables (itemstats.json didn't load): its uniques worn into a clear the service takes", () => {
    seedRandom(902);
    // The game plays on without them (assets.ts loadD2Assets: useItemStats(null)): a unique drops with its base's mod alone.
    useItemStats(null);
    const uniques: Item[] = [];
    for (const u of uniqueList()) uniques.push(makeUnique(u, 30, 99));
    for (const cls of CLASSES)
      for (let i = 0; i < 200; i++) {
        const world = dropWorld(cls, 'hell', 30, 1000);
        const item = drop(world, { ...DROPS.actBoss, itemLevel: 99, treasureLevel: 85 });
        if (item.rarity === 'unique') uniques.push(item);
      }
    expect(uniques.every((u) => !u.stats)).toBe(true);
    const found: unknown[] = [];
    CLASSES.forEach((cls, c) => {
      // The game, still without the tables, makes the record (its own flags), and the service holds it with them.
      useItemStats(null);
      const equipped = wornSet(uniques.slice(c * 11).concat(uniques), cls);
      for (const item of Object.values(equipped)) if (itemFault(item!)) found.push({ cls, item: item!.name, fault: itemFault(item!) });
      const { record } = clearBy(cls, equipped, 'rogue', {});
      useItemStats(real);
      const refused = breaches(record, service());
      if (record.flags.length || refused.length) found.push({ cls, flags: record.flags, refused, worn: Object.values(equipped).map((it) => it!.name) });
    });
    if (real) useItemStats(real);
    expect(found.slice(0, 3)).toEqual([]);
  });
});
