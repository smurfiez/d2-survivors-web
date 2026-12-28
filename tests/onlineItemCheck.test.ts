// The online server's item checks against every item the server makes (HOR-7090; the owner, 8 Nov: "We need to be extra
// safe in all regards, detecting non-legit and not flagging legit as non-legit"). Online, every item comes from the
// server's own seeded actions: a checked run's drops, Charsi's stock (serverRules.endRun's restock), her gamble and
// Imbue, Akara's wares, Larzuk's sockets and the jewels put in them, and Charsi's Forge. Each item made here as those
// actions make it, many through the save action itself (saveActions.ts apply, as the account object runs it), is held
// to:
// - the batch's check (serverRules.itemFault, online/src/runs.ts): an item a batch adds or changes that fails it stops
//   the run from ranking;
// - the game's own item box (saveCheck.ts itemFault): the red "Not legit" line an honest player would see;
// - the board record's checks (boardRecord.ts readBoardRecord) with it worn, or in her Charms window;
// - the replay's: an action applied again from its seed and stamp makes the same item (replays.ts compares the items a
//   replay makes with the batches' by itemHash, and replays every save action from its seed).
// And the other way: an item no play makes, by hand, is still caught. Needs public/d2/itemstats.json (the real tables).
import { existsSync, readFileSync } from 'node:fs';
import { Container, Sprite, Texture } from 'pixi.js';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';

// A floor label draws its text on a canvas, which Node hasn't got (tests/legitFuzz.test.ts).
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
import { akaraRing, SEARCH_FOR_CAIN } from '../src/game/cainSearch.ts';
import type { ClassName } from '../src/game/classes/index.ts';
import { DROPS } from '../src/game/combat.ts';
import { ELITE_LEVELS } from '../src/game/experience.ts';
import { forgeable, itemCapLines, itemTemperLines } from '../src/game/forge.ts';
import { craftedItem, craftLines } from '../src/game/craft.ts';
import type { HeroView } from '../src/game/heroView.ts';
import {
  actBossItemLevel,
  actBossTreasureLevel,
  baseList,
  etherealBase,
  larzukSockets,
  fillStacks,
  makeEssence,
  makeRuneword,
  makeSetItem,
  makeUberCharm,
  makeUnique,
  mostSockets,
  newId,
  readItem,
  rollBase,
  rollShrineJewel,
  runewordBaseNames,
  socketJewel,
  socketRefusal,
  TERROR_ESSENCE,
  uniqueList,
  wirtsLeg,
  wornSlot,
  type Difficulty,
  type EquipSlot,
  type Item,
  type WornType,
} from '../src/game/items.ts';
import { useItemStats, type ItemStatData } from '../src/game/itemStats.ts';
import { charmRecord, gearRecord } from '../src/game/leaderboard.ts';
import type { Save } from '../src/game/meta.ts';
import { readBoardRecord } from '../src/game/online/boardRecord.ts';
import { forgeFault, itemChangeFault, onlineItemFault } from '../src/game/online/itemCheck.ts';
import { serverRules } from '../src/game/online/serverRules.ts';
import { KEY_CODES, ORGAN_CODES, pandemoniumItem } from '../src/game/pandemonium.ts';
import { dropItem } from '../src/game/pickups.ts';
import { newPlayer } from '../src/game/player.ts';
import { QUESTS } from '../src/game/quests.ts';
import { codexItem, questItem, searchItem, standardItem } from '../src/game/questItems.ts';
import { RUNEWORDS } from '../src/game/runewordList.ts';
import { apply, onlineId, ONLINE_IDS_MOST, type ActionBody, type SaveAction } from '../src/game/saveActions.ts';
import { itemFault } from '../src/game/saveCheck.ts';
import { SET_ITEMS } from '../src/game/setList.ts';
import { simRandom } from '../src/game/simRandom.ts';
import { openTerror, terrorOf, tierBossLevel, tierItemLevel, tierRun } from '../src/game/terror.ts';
import type { World } from '../src/game/types.ts';
import { heldTempers, temperCap, upgradeCost } from '../src/leaderboard/forge.ts';
import { forgedProblem, idMillis, ITEM_ID_SHAPE, ONLINE_ITEM_ID_SHAPE } from '../src/leaderboard/legit.ts';
import { gainsOf } from '../src/game/online/runPatch.ts';
import { stableJson } from '../online/src/saveHash.ts';
import { testRecord } from '../online/test/record.ts';
import { seedRandom } from './random.ts';

const REAL_TABLES = 'public/d2/itemstats.json';
const describeReal = describe.skipIf(!existsSync(REAL_TABLES));
const CLASSES: ClassName[] = ['amazon', 'assassin', 'barbarian', 'druid', 'necromancer', 'paladin', 'sorceress'];
const DIFFICULTIES: Difficulty[] = ['normal', 'nightmare', 'hell'];
const TIERS = [1, 5, 15, 50, 120, 500];
/** ONLINE_ITEMS_SCALE=N makes N times as many of each kind (one by default). */
const SCALE = Math.max(1, Number(process.env.ONLINE_ITEMS_SCALE) || 1);

const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

/** Every fourth item each kind made, for a batch's changes (HOR-7090: a run moves an item, never changes it). */
const changeSample: { kind: string; item: Item }[] = [];

/** Every check's verdict on every item: how many each kind had, and each false flag with how it was made. */
const counts = new Map<string, number>();
const flagged: { kind: string; check: string; why: string; how: string; item: unknown }[] = [];
const count = (kind: string) => counts.set(kind, (counts.get(kind) ?? 0) + 1);
/** Each false flag's check and reason, an id or a number in it as #, and how many items had it. */
const reasons = new Map<string, number>();
const flag = (kind: string, check: string, why: string, how: string, item: unknown) => {
  const reason = `${check}: ${why.replace(/[0-9a-z]{16,17}|\d+/g, '#')}`;
  reasons.set(reason, (reasons.get(reason) ?? 0) + 1);
  if (flagged.length < 200) flagged.push({ kind, check, why, how, item: copy(item) });
};
const flagsOf = (prefix: string) => flagged.filter((f) => f.kind.startsWith(prefix)).slice(0, 5);
const countOf = (prefix: string) => [...counts].filter(([k]) => k.startsWith(prefix)).reduce((n, [, c]) => n + c, 0);

/**
 * `item` (of `kind`, made `how`) held to the batch's check, the server's (serverRules.itemFault, on the item as the save
 * holds it: JSON), and to the game's item box (saveCheck.ts itemFault).
 */
function checkItem(kind: string, item: Item, how: string) {
  count(kind);
  if (counts.get(kind)! % 4 === 1) changeSample.push({ kind, item: copy(item) });
  const server = serverRules.itemFault(copy(item));
  if (server) flag(kind, 'batch', server, how, item);
  const box = itemFault(copy(item));
  if (box) flag(kind, 'box', `${box.fault}: ${box.why}`, how, item);
}

/** `save` with `cls` wearing what it does, read as the board reads a Terror tier's win (boardRecord.ts). */
function checkBoard(kind: string, save: Save, cls: ClassName, how: string) {
  count(`${kind} (board)`);
  const record = testRecord(cls, 10, `r${counts.get(`${kind} (board)`)}`) as Record<string, any>;
  const worn = save.equippedByClass[cls] ?? {};
  record.hero.gear = (Object.entries(worn) as [EquipSlot, Item | undefined][]).flatMap(([slot, item]) => (item ? [gearRecord(slot, item)] : []));
  const charms = save.charmsByClass?.[cls] ?? [];
  if (charms.length) record.hero.charms = charms.map((item) => charmRecord(item));
  const merc = save.mercs?.[cls]?.hired.rogue;
  if (merc) {
    record.hero.level = 3;
    record.merc = mercOf((Object.entries(merc.worn ?? {}) as [EquipSlot, Item][]).map(([slot, item]) => gearRecord(slot, item)));
  }
  const read = readBoardRecord(save, copy(record), { cls, tier: 10, seconds: 100 }, Date.parse('2026-11-08T12:00:00Z'));
  if (!read) flag(kind, 'board', 'not a record', how, record.hero.gear);
  else if (read.fault) flag(kind, 'board', read.fault, how, { worn, charms });
}

/** `item` worn by `cls` (gear on its slot, a charm in her Charms window) in a save of her own, read as the board reads her win. */
function checkWorn(kind: string, item: Item, cls: ClassName, how: string) {
  if (!forgeable(item) && item.type !== 'charm') return;
  const save = campSave(cls, 'hell', 20);
  const worn: Item = copy(item);
  delete worn.at;
  if (item.type === 'charm') save.charmsByClass = { ...save.charmsByClass, [cls]: [{ ...worn, at: { x: 0, y: 0 } }] };
  else save.equippedByClass[cls] = { [slotOf(worn)]: worn };
  checkBoard(`${kind}, worn`, save, cls, how);
  // On her Rogue too, where his slots take it (hire.ts MERC_SLOTS: no shield for a Rogue).
  const slot = item.type === 'charm' ? null : slotOf(worn);
  if (slot === 'weapon' || slot === 'head' || slot === 'body') checkBoard(`${kind}, on her mercenary`, withRogue(campSave(cls, 'hell', 20), cls, { [slot]: worn }), cls, how);
}

/** Her Rogue in a record, as the game's makeRecord has him (leaderboard.ts mercRecord), wearing `gear`. */
const mercOf = (gear: unknown[]) => ({
  type: 'rogue',
  typeName: 'Rogue Scout',
  name: 'Kyoko',
  level: 3,
  dead: false,
  picks: [],
  gear,
  stats: { strength: 10, dexterity: 10, damage: [1, 3], defense: 5, life: 50, lifeMax: 50, resist: { fire: 0, cold: 0, lightning: 0, poison: 0 } },
  ranks: { life: 0, resist: 0, defense: 0 },
  wares: { life: 0, resist: 0, defense: 0 },
});

/** `save` with `cls`'s Rogue hired and fighting for her, wearing `worn`. */
const withRogue = (save: Save, cls: ClassName, worn: Partial<Record<EquipSlot, Item>>) => {
  save.mercs = { ...save.mercs, [cls]: { active: 'rogue', hired: { rogue: { name: 0, picks: [], worn } } } } as Save['mercs'];
  return save;
};

let real: ItemStatData | null = null;
beforeAll(() => {
  if (!existsSync(REAL_TABLES)) return;
  real = JSON.parse(readFileSync(REAL_TABLES, 'utf8')) as ItemStatData;
  serverRules.useTables(real);
});
afterAll(() => {
  useItemStats(null);
  console.log(
    [...counts]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([kind, n]) => `${kind.padEnd(44)} ${String(n).padStart(7)}`)
      .join('\n'),
  );
  const flags = [...reasons.values()].reduce((a, b) => a + b, 0);
  console.log(`${[...counts.values()].reduce((a, b) => a + b, 0)} checks, ${flags} false flags`);
  for (const [reason, n] of [...reasons].sort((a, b) => b[1] - a[1])) console.log(`${String(n).padStart(7)}  ${reason}`);
});
beforeEach(() => {
  localStorage.clear();
  // The game's rolls with their seeds, as the server makes them (tests/setup.ts turns them off for every other test).
  (globalThis as { d2sItemSeeds?: boolean }).d2sItemSeeds = true;
  if (real) useItemStats(real);
  // A clock a millisecond on at each look: play makes its items over minutes (legit.ts `forged`, HOR-3370).
  const start = Date.parse('2026-11-08T10:00:00Z');
  let tick = 0;
  vi.spyOn(Date, 'now').mockImplementation(() => start + tick++);
});
afterEach(() => {
  vi.mocked(Date.now).mockRestore();
});

// ——— The run's drops (pickups.ts dropItem), as a checked run makes them ———

const placeholder = () => new Texture({ source: Texture.WHITE.source });

/** A world as dropItem asks it, without Pixi's renderer (tests/legitFuzz.test.ts dropWorld). */
function dropWorld(cls: ClassName, difficulty: Difficulty, minute: number, magicFind: number): World {
  const player = newPlayer(cls, {} as HeroView);
  player.magicFind = magicFind;
  const act = Math.floor(simRandom() * 5);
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

/** dropItem's item, the floor cleared after it; the Terror essence it may lay beside it too. */
function drop(world: World, options: Parameters<typeof dropItem>[3] = {}, levels = 0): Item[] {
  const item = dropItem(world, 0, 0, options, levels);
  const essences = world.pickups.flatMap((p) => ((p as { item?: Item }).item?.type === 'essence' ? [(p as { item: Item }).item] : []));
  for (const p of world.pickups) p.label?.destroy();
  world.pickups.length = 0;
  world.layer.removeChildren();
  return [item, ...essences];
}

const KILLS: [string, Parameters<typeof dropItem>[3], number][] = [
  ['horde', DROPS.horde, 0],
  ['champion', DROPS.champion, ELITE_LEVELS.champion],
  ['superUnique', DROPS.superUnique, ELITE_LEVELS.unique],
  ['chest', { ...DROPS.superUnique, source: 'chest' }, ELITE_LEVELS.unique],
];

/** Every forgeable item the drops made, for the Forge's journeys. */
const forgeSample: { item: Item; how: string; source: string }[] = [];

describeReal('the run: drops of every rarity, every difficulty and Terror tier', () => {
  // 4-5 s on a cloud VM, past vitest's 5 s now and then (HOR-8319).
  test('drops at every difficulty, act and Magic Find, and every tier', { timeout: 30_000 }, () => {
    seedRandom(7090);
    for (let pass = 0; pass < 8 * SCALE; pass++)
      for (const cls of CLASSES) {
        const settings: { label: string; world: () => World }[] = [
          ...DIFFICULTIES.flatMap((difficulty) =>
            [10, 25, 2000].map((minute) => ({ label: `${difficulty} minute ${minute}`, world: () => dropWorld(cls, difficulty, minute, [0, 150, 400, 1000][minute % 4]) })),
          ),
          ...TIERS.map((tier) => ({
            label: `tier ${tier}`,
            world: () => {
              const world = dropWorld(cls, 'hell', 3000, 300);
              world.terror = tierRun(tier, ['packs', 'healing']);
              world.itemLevel = tierItemLevel(world.terror.level);
              return world;
            },
          })),
        ];
        for (const { label, world: make } of settings) {
          const world = make();
          for (const [kill, options, levels] of KILLS)
            for (const item of drop(world, options, levels)) {
              const how = `${cls} ${label} ${kill}`;
              checkItem(`drop: ${item.rarity}`, item, how);
              checkWorn(`drop: ${item.rarity}`, item, cls, how);
              if (forgeable(item)) forgeSample.push({ item, how, source: 'drop' });
            }
          // The tier's act boss, at his own level or the tier's.
          if (world.terror) {
            const tier = world.terror.tier;
            const at = { itemLevel: Math.max(Math.min(99, actBossItemLevel(world.act, 'hell')), tierItemLevel(tierBossLevel(tier))), treasureLevel: actBossTreasureLevel(world.act, 'hell') };
            for (const item of drop(world, { ...DROPS.actBoss, ...at })) checkItem(`drop: ${item.rarity}`, item, `${cls} ${label} act boss`);
          }
          // A gem shrine's jewel (pickups.ts dropShrineJewel), and a Terror boss's essences.
          checkItem('drop: shrine jewel', rollShrineJewel(40, world.itemLevel ?? 60, cls), `${cls} ${label}`);
          if (world.terror) checkItem('drop: essence', makeEssence(40, 2, TERROR_ESSENCE), `${cls} ${label} boss`);
        }
      }
    expect(flagsOf('drop')).toEqual([]);
    for (const rarity of ['magic', 'rare', 'set', 'unique', 'runeword']) expect(countOf(`drop: ${rarity}`), rarity).toBeGreaterThan(20);
    expect(countOf('drop')).toBeGreaterThan(3000);
  });

  test('every unique and set item at its own level and 99, every runeword on its bases, ethereal where it can be', () => {
    seedRandom(7091);
    for (const u of uniqueList())
      for (const ilvl of [u.lvl, 99]) {
        const item = makeUnique(u, 40, Math.max(1, ilvl));
        checkItem('made: unique', item, `${u.name} ilvl ${ilvl}`);
        checkWorn('made: unique', item, CLASSES[ilvl % 7], `${u.name} ilvl ${ilvl}`);
        if (ilvl === 99) forgeSample.push({ item, how: u.name, source: 'unique' });
      }
    for (const def of SET_ITEMS)
      for (const ilvl of [def.lvl, 99]) {
        const item = makeSetItem(def, 40, Math.max(1, ilvl));
        checkItem('made: set', item, `${def.name} ilvl ${ilvl}`);
        checkWorn('made: set', item, CLASSES[ilvl % 7], `${def.name} ilvl ${ilvl}`);
        if (ilvl === 99) forgeSample.push({ item, how: def.name, source: 'set' });
      }
    for (const def of RUNEWORDS) {
      const bases = new Set([...runewordBaseNames(def.name, 99, 99), ...runewordBaseNames(def.name, Math.max(def.lvl, 30), 99)]);
      for (const base of bases)
        for (const ethereal of [false, true]) {
          if (ethereal && !etherealBase({ name: base })) continue;
          const item = makeRuneword(def, base, ethereal, 40, 99);
          checkItem('made: runeword', item, `${def.name} on ${base}${ethereal ? ', ethereal' : ''}`);
          checkWorn('made: runeword', item, CLASSES[base.length % 7], `${def.name} on ${base}`);
          forgeSample.push({ item, how: `${def.name} on ${base}${ethereal ? ', ethereal' : ''}`, source: ethereal ? 'runeword, ethereal' : 'runeword' });
        }
    }
    // Quivers (HOR-715), every rarity a quiver rolls, at every item level.
    for (const quiver of baseList().filter((b) => b.type === 'quiver'))
      for (const rarity of ['magic', 'rare'] as const)
        for (const ilvl of [5, 30, 60, 85, 99]) {
          const item = rollBase(quiver.name, rarity, 40, ilvl, 'amazon');
          checkItem('made: quiver', item, `${quiver.name} ${rarity} ilvl ${ilvl}`);
          checkWorn('made: quiver', item, 'amazon', `${quiver.name} ${rarity} ilvl ${ilvl}`);
          forgeSample.push({ item, how: `${quiver.name} ${rarity} ilvl ${ilvl}`, source: 'quiver' });
        }
    expect(flagsOf('made')).toEqual([]);
    expect(countOf('made: runeword')).toBeGreaterThan(200);
  });
});

describeReal("the run's other finds: quest items, Pandemonium's keys and organs, the ubers' charms, essences", () => {
  test('each as the game makes it', () => {
    seedRandom(7096);
    for (const quest of QUESTS) if (quest.reward !== 'ring') checkItem('found: quest item', questItem(quest.id), quest.id);
    for (const make of [() => searchItem('inifuss'), () => searchItem('key'), codexItem, wirtsLeg, standardItem]) checkItem('found: quest item', make(), 'quest');
    for (const id of Object.values(SEARCH_FOR_CAIN)) for (const cls of CLASSES) for (let i = 0; i < 10; i++) checkItem("found: Akara's ring", akaraRing(id, cls), `${id} ${cls}`);
    for (const code of [...KEY_CODES, ...ORGAN_CODES]) checkItem('found: Pandemonium', pandemoniumItem(code, newId()), code);
    for (const name of ['Hellfire Torch', 'Annihilus'] as const) for (const ilvl of [85, 99]) for (let i = 0; i < 20; i++) checkItem('found: uber charm', makeUberCharm(name, ilvl), `${name} ${ilvl}`);
    for (const level of [1, 40, 90]) {
      checkItem('found: essence', makeEssence(level), "Larzuk's");
      checkItem('found: essence', makeEssence(level, 2, TERROR_ESSENCE), 'Terror');
    }
    expect(flagsOf('found')).toEqual([]);
  });
});

// ——— Camp actions, through the save action the account object runs ———

/** A fresh online save (serverRules.freshSave) with `cls` at `difficulty`, the tiers to `tier`, and gold to spend. */
function campSave(cls: ClassName, difficulty: Difficulty, tier: number): Save {
  const save = serverRules.freshSave(false, Date.parse('2026-11-08T00:00:00Z')) as unknown as Save;
  save.unlocked = { [cls]: difficulty };
  save.bestTimes = { normal: 1800, nightmare: difficulty === 'normal' ? 0 : 1800, hell: difficulty === 'hell' ? 1800 : 0 };
  save.gold = 1e12;
  if (tier > 0) {
    openTerror(save, cls);
    const record = terrorOf(save, cls)!;
    record.best = record.cleared = tier;
    record.open = tier + 1;
  }
  return save;
}

/** A seed and a stamp for each action, from a counter, as the server gives them (online/src/seeds.ts never repeats one). */
let actionSeed = 0x7090;
const nextAction = () => ({ seed: (actionSeed = (Math.imul(actionSeed, 1103515245) + 12345) >>> 0), stamp: Date.parse('2026-11-08T11:00:00Z') + (actionSeed % 1_000_000) });

/**
 * `action` applied to `save` as the account object applies it (serverRules.apply: saveActions.ts apply with the
 * server's seed and stamp), twice from the same save: the replay applies every save action again from its seed, so the
 * two must be the same save, item for item.
 */
function act(save: Save, action: ActionBody) {
  const { seed, stamp } = nextAction();
  const full = { ...action, seed, stamp } as SaveAction;
  const once = apply(save, full);
  const again = apply(save, full);
  count('replay: action again');
  if (stableJson(once.save) !== stableJson(again.save)) flag('replay', 'replay', `${action.kind} made another save from its seed`, JSON.stringify(full), {});
  return once;
}

const inventory = (save: Save, cls: ClassName) => (save.inventoryByClass[cls] ?? []) as Item[];

describeReal("Charsi's stock, gamble and Imbue, and Akara's wares, as the server makes them", () => {
  test('every difficulty and tier: the run end restocks, her window shows, the hero buys, gambles and imbues', () => {
    seedRandom(7092);
    for (let pass = 0; pass < SCALE; pass++)
      for (const cls of CLASSES)
        for (const difficulty of DIFFICULTIES)
          for (const tier of difficulty === 'hell' ? [0, 1, 20, 150] : [0]) {
            const how = `${cls} ${difficulty} tier ${tier}`;
            let save = campSave(cls, difficulty, tier);
            // The run's end, as the account object ends one (serverRules.endRun: her stock and gamble rolled anew).
            for (const minutes of [5, 30, 120]) {
              const { seed, stamp } = nextAction();
              save = serverRules.endRun(save as never, cls, difficulty, minutes, seed, stamp) as unknown as Save;
              const shown = act(save, { kind: 'shopShown', cls, stock: true, imbue: true, gamble: true, akara: true });
              expect(shown.ok).toBe(true);
              save = shown.save;
              for (const item of save.stockByClass[cls] ?? []) checkItem("Charsi: stock", item, how);
              for (const item of save.gambleByClass[cls] ?? []) checkItem('Charsi: gamble offer', item, how);
              for (const item of save.akaraByClass?.[cls] ?? []) checkItem("Akara's wares", item, how);
              if (save.imbueByClass?.[cls]) checkItem('Charsi: imbue base', save.imbueByClass[cls]!, how);
              // Bought, gambled and imbued into her inventory, emptied between.
              for (const ware of [...(save.stockByClass[cls] ?? [])].slice(0, 3)) {
                save.inventoryByClass[cls] = [];
                const bought = act(save, { kind: 'buyStock', cls, item: ware.id });
                if (!bought.ok) continue;
                save = bought.save;
                for (const item of inventory(save, cls)) {
                  checkItem('Charsi: bought', item, how);
                  checkWorn('Charsi: bought', item, cls, how);
                  forgeSample.push({ item, how: `bought ${how}`, source: 'bought' });
                }
              }
              for (const offered of [...(save.gambleByClass[cls] ?? [])]) {
                save.inventoryByClass[cls] = [];
                const gambled = act(save, { kind: 'gamble', cls, item: offered.id });
                expect(gambled.ok, `${how}: gamble ${'error' in gambled ? gambled.error : ''}`).toBe(true);
                save = gambled.save;
                for (const item of inventory(save, cls)) {
                  checkItem('Charsi: gambled', item, how);
                  checkWorn('Charsi: gambled', item, cls, how);
                  if (forgeable(item)) forgeSample.push({ item, how: `gambled ${how}`, source: 'gambled' });
                }
              }
              save.inventoryByClass[cls] = [];
              const imbued = act(save, { kind: 'imbue', cls });
              if (imbued.ok) {
                save = imbued.save;
                for (const item of inventory(save, cls)) {
                  checkItem('Charsi: imbued', item, how);
                  checkWorn('Charsi: imbued', item, cls, how);
                  forgeSample.push({ item, how: `imbued ${how}`, source: 'imbued' });
                }
              }
              const ware = save.akaraByClass?.[cls]?.[0];
              if (ware) {
                save.inventoryByClass[cls] = [];
                const bought = act(save, { kind: 'buyAkara', cls, item: ware.id });
                if (bought.ok) save = bought.save;
                for (const item of inventory(save, cls)) {
                  checkItem("Akara's wares", item, how);
                  checkWorn("Akara's wares", item, cls, how);
                  forgeSample.push({ item, how: `Akara's ${how}`, source: 'Akara' });
                }
              }
            }
          }
    expect([...flagsOf('Charsi'), ...flagsOf('Akara'), ...flagsOf('replay')]).toEqual([]);
    expect(countOf('Charsi: gambled')).toBeGreaterThan(300);
    expect(countOf('Charsi: imbued')).toBeGreaterThan(30);
  });
});

// ——— Charsi's Forge, every try through the save action ———

/** Ten stacks of Burning Essences of Terror in the save's count (HOR-8315): more than any journey spends between refills. */
function essences(save: Save, _cls: ClassName) {
  save.essences = Array.from({ length: 10 }, (_, x) => ({ ...makeEssence(40, 99, TERROR_ESSENCE), id: `essence-${x}` }));
}

/** The slot an item is worn in: a ring's first, a weapon's own. */
const slotOf = (item: Item): EquipSlot => wornSlot(item.type as WornType);

/**
 * One item's journey at the Forge, worn by `cls` in a save of her own (so the board record reads it), every try a save
 * action: tempers until the Forge says it's full (each that took or missed), then the Hellforge (a brick or god tier),
 * tempers again after a brick, a second Hellforge (refused), a clean on some, every upgrade there is, and tempers after
 * it. The item, after every try, held to every check; the board, at each step's end.
 */
function forgeJourney(start: Item, cls: ClassName, how: string, clean: boolean): Record<string, number> {
  const outcomes: Record<string, number> = {};
  let save = campSave(cls, 'hell', 20);
  const item = copy(start);
  delete item.at;
  save.equippedByClass[cls] = { [slotOf(item)]: item };
  const now = () => save.equippedByClass[cls]![slotOf(item)]!;
  const tryAct = (what: 'temper' | 'undo' | 'clean' | 'hellforge' | 'upgrade') => {
    essences(save, cls);
    const result = act(save, { kind: 'forge', cls, item: item.id, act: what });
    const outcome = result.ok ? (result.done.forge?.outcome ?? 'done') : result.error;
    outcomes[outcome] = (outcomes[outcome] ?? 0) + 1;
    if (result.ok) {
      save = result.save;
      const forged = now();
      checkItem(`forge: ${outcome}`, forged, `${how} ${JSON.stringify(forged.forge ?? {})}`);
    }
    return outcome;
  };
  // Undo (HOR-7782) now and then right after a temper took, and once more after it (refused).
  let undos = 0;
  const temperUntilFull = () => {
    for (let k = 0; k < 200; k++) {
      const outcome = tryAct('temper');
      if (outcome === 'took' && ++undos % 3 === 0) {
        tryAct('undo');
        tryAct('undo');
      }
      if (outcome !== 'took' && outcome !== 'missed') return outcome;
    }
    return 'endless';
  };
  temperUntilFull();
  checkBoard('forge: tempered', save, cls, `${how} ${JSON.stringify(now().forge ?? {})}`);
  if (clean) {
    tryAct('clean');
    temperUntilFull();
  } else if (heldTempers(now().forge) >= temperCap(itemCapLines(now()))) {
    const fate = tryAct('hellforge');
    if (fate === 'brick') temperUntilFull();
    checkBoard(`forge: hellforge ${fate}`, save, cls, `${how} ${JSON.stringify(now().forge ?? {})}`);
    tryAct('hellforge');
  }
  while (upgradeCost(item.base, now().forge, item.rarity) !== null) if (tryAct('upgrade') !== 'upgraded') break;
  if (now().forge?.up) {
    tryAct('temper');
    checkBoard('forge: upgraded', save, cls, `${how} ${JSON.stringify(now().forge ?? {})}`);
  }
  return outcomes;
}

describeReal("Charsi's Forge: every result of every try, on every kind of item the server makes", () => {
  test('tempers took and missed, many on one item, the Hellforge both ways, clean, upgrade', () => {
    seedRandom(7093);
    expect(forgeSample.length).toBeGreaterThan(1000);
    // Some of each rarity from each source (drops, every unique and set item at 99, runewords and ethereal ones,
    // quivers, Charsi's wares, gambles and Imbues, Akara's), so the run stays short.
    const taken = new Map<string, number>();
    const picked = forgeSample.filter(({ item, source }) => {
      const key = `${source} ${item.rarity}`;
      const n = taken.get(key) ?? 0;
      taken.set(key, n + 1);
      return n < 50 * SCALE;
    });
    const total: Record<string, number> = {};
    picked.forEach(({ item, how }, i) => {
      const outcomes = forgeJourney(item, CLASSES[i % CLASSES.length], `${item.rarity} ${item.name} (${item.base}), ${how}`, i % 4 === 3);
      for (const [k, n] of Object.entries(outcomes)) total[k] = (total[k] ?? 0) + n;
    });
    console.log('Forge tries:', JSON.stringify(total));
    expect([...flagsOf('forge'), ...flagsOf('replay')]).toEqual([]);
    // Every outcome happened, and often.
    for (const outcome of ['took', 'missed', 'undone', 'forge:no_undo', 'brick', 'god', 'cleaned', 'upgraded', 'forge:full', 'forge:used', 'forge:magic']) expect(total[outcome] ?? 0, outcome).toBeGreaterThan(10);
    expect(countOf('forge: took')).toBeGreaterThan(2000);
  }, 120_000);
});

// ——— Larzuk's sockets and the jewels in them ———

describeReal("sockets: Larzuk's Essence on what the server makes, jewels of every kind in them, then the Forge", () => {
  test('socketed and filled, worn, tempered', () => {
    seedRandom(7094);
    const jewels = Array.from({ length: 400 }, (_, i) => rollShrineJewel(40, [20, 45, 70, 99][i % 4], CLASSES[i % CLASSES.length]));
    let n = 0;
    const sample = forgeSample.filter(({ item }) => item.rarity !== 'runeword' && mostSockets(item) > 0).slice(0, 400 * SCALE);
    sample.forEach(({ item: start, how }, i) => {
      const item = copy(start);
      if (!item.sockets) {
        if (socketRefusal(item)) return;
        item.sockets = larzukSockets(item);
      }
      for (let k = 0; k < item.sockets; k++) socketJewel(item, copy(jewels[n++ % jewels.length]));
      checkItem('sockets: filled', item, `${how}, ${item.sockets} sockets`);
      if (i % 4 === 0) forgeJourney(item, CLASSES[i % CLASSES.length], `socketed ${item.name}`, false);
    });
    expect([...flagsOf('sockets'), ...flagsOf('forge')]).toEqual([]);
    expect(countOf('sockets: filled')).toBeGreaterThan(200);
  }, 60_000);
});

// ——— A crafted item's sockets and Cannot Be Frozen toward its cap (HOR-9024) ———

describeReal("a crafted item: its socket line and Cannot Be Frozen count toward its cap (HOR-9024)", () => {
  test('tempered through the save action to 10 with both, to 8 without, every check taking it at its cap; then the rest of the Forge', () => {
    seedRandom(9024);
    // A Cleaver (an exceptional axe) with 4 temper lines, its socket line and Cannot Be Frozen, as Tools of the Trade makes it.
    const affixes = ['a:g105:enhancedDamage', 'a:g137:coldMinDamage', 'a:g138:fireMinDamage', 'a:g139:lightningMinDamage'];
    const make = (lines: string[]) => craftedItem('Cleaver', 'barbarian', { lines: lines.map((key) => [key, 3] as [string, number]), seed: 5 }, newId(), 905)!;
    const both = make([...affixes, 's', 'u:item_cannotbefrozen|']);
    const plain = make(affixes);
    expect(both.sockets).toBeGreaterThan(0);
    expect(itemTemperLines(both)).toHaveLength(4);
    expect([itemCapLines(both), itemCapLines(plain)]).toEqual([6, 4]);
    for (const [item, cap] of [[both, 10], [plain, 8]] as const) {
      let save = campSave('barbarian', 'hell', 20);
      save.equippedByClass.barbarian = { [slotOf(item)]: copy(item) };
      let refused = '';
      for (let k = 0; k < 300 && !refused; k++) {
        essences(save, 'barbarian');
        const r = act(save, { kind: 'forge', cls: 'barbarian', item: item.id, act: 'temper' });
        if (r.ok) save = r.save;
        else refused = r.error;
      }
      expect(refused).toBe('forge:full');
      const held = save.equippedByClass.barbarian![slotOf(item)]!;
      expect(heldTempers(held.forge)).toBe(cap);
      expect(forgeFault(held)).toBeNull();
      checkItem('craft: tempered to its cap', held, `${item.name} (${item.base}), ${JSON.stringify(held.forge)}`);
      checkBoard('craft: tempered to its cap', save, 'barbarian', `${item.name} (${item.base}), ${JSON.stringify(held.forge)}`);
      // One past it is no try's.
      expect(forgeFault({ ...copy(held), forge: { t: { [Object.keys(held.forge!.t!)[0]]: cap + 1 } } })).not.toBeNull();
    }
    forgeJourney(both, 'barbarian', 'crafted Cleaver with its socket line and Cannot Be Frozen', false);
    expect([...flagsOf('craft'), ...flagsOf('forge')]).toEqual([]);
    expect(countOf('craft: tempered to its cap')).toBe(4);
  });
});

// ——— Crafted gloves with Knockback, D2's Hit Power Gloves recipe line (HOR-9424) ———

describeReal('crafted gloves with Knockback: every check takes them, tempered to a cap that counts it (HOR-9424)', () => {
  test('tempered through the save action to its cap, one line more than without it; then the rest of the Forge', () => {
    seedRandom(9424);
    const affixes = craftLines('Heavy Bracers', 'barbarian').filter((l) => l.kind === 'affix').slice(0, 4).map((l) => l.key);
    const make = (lines: string[]) => craftedItem('Heavy Bracers', 'barbarian', { lines: lines.map((key) => [key, 3] as [string, number]), seed: 7 }, newId(), 905)!;
    const knock = make([...affixes, 'c:item_knockback|']);
    const plain = make(affixes);
    expect(knock.stats).toContainEqual({ stat: 'item_knockback', value: 1 });
    expect(itemCapLines(knock)).toBe(itemCapLines(plain) + 1);
    expect(onlineItemFault(knock)).toBeNull();
    let save = campSave('barbarian', 'hell', 20);
    save.equippedByClass.barbarian = { gloves: copy(knock) };
    let refused = '';
    for (let k = 0; k < 300 && !refused; k++) {
      essences(save, 'barbarian');
      const r = act(save, { kind: 'forge', cls: 'barbarian', item: knock.id, act: 'temper' });
      if (r.ok) save = r.save;
      else refused = r.error;
    }
    expect(refused).toBe('forge:full');
    const held = save.equippedByClass.barbarian!.gloves!;
    expect(heldTempers(held.forge)).toBe(temperCap(itemCapLines(knock)));
    expect(forgeFault(held)).toBeNull();
    checkItem('knockback gloves: tempered to its cap', held, `${knock.name} (${knock.base}), ${JSON.stringify(held.forge)}`);
    checkBoard('knockback gloves: tempered to its cap', save, 'barbarian', `${knock.name} (${knock.base}), ${JSON.stringify(held.forge)}`);
    forgeJourney(knock, 'barbarian', 'crafted Heavy Bracers with Knockback', false);
    expect([...flagsOf('knockback'), ...flagsOf('forge')]).toEqual([]);
    expect(countOf('knockback gloves: tempered to its cap')).toBe(2);
  });
});

// ——— The online ids: every one the server's actions write is one the board reads ———

describe("the server's item ids (saveActions.ts onlineId)", () => {
  test('every seed, place and stamp: an id the board reads, its millisecond the stamp; the offline shape alone misses nearly half', () => {
    const stamps = [Date.UTC(2025, 0, 1), Date.parse('2026-11-08T12:00:00Z'), Date.UTC(2059, 0, 1)];
    const seeds = [0, 1, 36 ** 6 - 1, 36 ** 6, 2 ** 31, 2 ** 32 - 1, ...Array.from({ length: 200 }, (_, i) => Math.floor(((i + 0.5) / 200) * 2 ** 32))];
    let longer = 0;
    for (const seed of seeds)
      for (const n of [0, 1, 35, 36, ONLINE_IDS_MOST - 1])
        for (const stamp of stamps) {
          const id = onlineId(seed, stamp, n);
          expect([id, idMillis(id, true)]).toEqual([id, stamp]);
          expect(ITEM_ID_SHAPE.test(id) || ONLINE_ITEM_ID_SHAPE.test(id), id).toBe(true);
          if (!ITEM_ID_SHAPE.test(id)) longer++;
        }
    // The false flag HOR-7090 found: a seed from 36^6 on writes a 17-character id, a character past the offline shape.
    expect(longer / (seeds.length * 5 * stamps.length)).toBeGreaterThan(0.4);
    // Offline, the shape is as it was: a 17-character id is no game's there.
    expect(idMillis(onlineId(2 ** 32 - 1, stamps[1], 0))).toBeNull();
    const gear = (id: string) => ({ slot: 'ring1' as const, item: { i: id, b: 'Ring', t: 'ring', r: 'r' as const, n: 'Ring', l: 1, m: [] } });
    const record = { hero: { gear: [gear(onlineId(2 ** 32 - 1, stamps[1], 0))] }, merc: undefined } as unknown as Parameters<typeof forgedProblem>[0];
    expect(forgedProblem(record)).toBe('ring1: an id the game never writes');
    expect(forgedProblem(record, true)).toBeNull();
    // One action makes many items at one stamp online (a fresh save's first look at Charsi): eight worn read as made.
    const many = { hero: { gear: Array.from({ length: 8 }, (_, n) => gear(onlineId(77, stamps[1], n))) }, merc: undefined } as unknown as Parameters<typeof forgedProblem>[0];
    expect(forgedProblem(many)).toBe('8 items made in one millisecond');
    expect(forgedProblem(many, true)).toBeNull();
    // An editor's ids are still none the online board reads.
    for (const id of ['barb90_weapon', '7eec4dc61685a6d8d8c5mvo4niz3', 'k3j9x0aq00000001', '2zzzzzzzzzzzzzzzz']) expect(idMillis(id, true), id).toBeNull();
  });
});

// ——— The other way: an item no play makes is still caught ———

describeReal('an item no play makes, made by hand, is caught', () => {
  test("a stat its base can't roll, a value past its range, too many affixes, an edited number, a forged Forge state", () => {
    seedRandom(7095);
    const ring = rollBase('Ring', 'rare', 40, 85, 'sorceress');
    const helm = rollBase('Cap', 'rare', 40, 85, 'sorceress');
    const shako = makeUnique(uniqueList().find((u) => u.name === 'Harlequin Crest')!, 40, 99);
    const enigma = makeRuneword(RUNEWORDS.find((d) => d.name === 'Enigma')!, 'Archon Plate', false, 40, 99);
    const tempered = (item: Item, t: Record<string, number>, more: Partial<NonNullable<Item['forge']>> = {}): Item => ({ ...copy(item), forge: { t, ...more } });
    const firstLine = (item: Item) => {
      const save = campSave('sorceress', 'hell', 20);
      essences(save, 'sorceress');
      save.equippedByClass.sorceress = { [slotOf(item)]: copy(item) };
      const done = apply(save, { kind: 'forge', cls: 'sorceress', item: item.id, act: 'temper', seed: 1, stamp: 1 });
      return Object.keys(done.save.equippedByClass.sorceress?.[slotOf(item)]?.forge?.t ?? {})[0];
    };
    const line = firstLine(helm);
    // The helm's own cap (HOR-7782): 2 a temper line, at most 10.
    const most = temperCap(itemCapLines(helm));
    const cases: [string, Item][] = [
      ['a stat no item has', { ...copy(ring), mods: [...ring.mods, { stat: 'allSkills', value: 5 }] }],
      ["a stat a ring can't roll (Enhanced Damage)", { ...copy(ring), mods: [...ring.mods.slice(0, 2), { stat: 'enhancedDamage', value: 40 }] }],
      ['a value past its range', { ...copy(ring), mods: ring.mods.map((m, i) => (i === 0 ? { ...m, value: m.value * 10 + 50 } : m)) }],
      ['too many affixes', { ...copy(helm), mods: [...helm.mods, ...helm.mods, ...helm.mods].slice(0, 9) }],
      ['a number its seed does not roll', { ...copy(helm), mods: helm.mods.map((m, i) => (i === helm.mods.length - 1 ? { ...m, value: Math.max(1, m.value - 1) } : m)) }],
      ['a unique outside its row', { ...copy(shako), stats: shako.stats!.map((s, i) => (i === 0 ? { ...s, value: s.value + 10 } : s)) }],
      ['a runeword outside its row', { ...copy(enigma), stats: enigma.stats!.map((s, i) => (i === 0 ? { ...s, value: s.value * 5 + 5 } : s)) }],
      ['tempers on a magic item', tempered(rollBase('Ring', 'magic', 40, 85, 'sorceress'), { m0: 5 })],
      ['tempers past the cap', tempered(helm, { [line]: most + 1 })],
      ["a god tier's doubled cap without the Hellforge", tempered(helm, { [line]: 2 * most })],
      ['a temper on a line that is none', tempered(helm, { m40: 1 })],
      ['an upgrade on a unique', { ...copy(shako), forge: { up: 1 } }],
    ];
    const missed: string[] = [];
    for (const [what, item] of cases) {
      if (!serverRules.itemFault(copy(item))) missed.push(`${what}: the batch's check`);
      const save = campSave('sorceress', 'hell', 20);
      save.equippedByClass.sorceress = { [slotOf(item)]: item };
      const record = testRecord('sorceress', 10, 'rhandmade') as Record<string, any>;
      record.hero.gear = [gearRecord(slotOf(item), item)];
      if (!readBoardRecord(save, copy(record), { cls: 'sorceress', tier: 10, seconds: 100 })?.fault) missed.push(`${what}: the board record`);
    }
    expect(missed).toEqual([]);
    // And the honest twins of the Forge's: the item's cap, a god tier's doubled cap, on lines a temper raises.
    expect(forgeFault(tempered(helm, { [line]: most }))).toBeNull();
    expect(forgeFault(tempered(helm, { [line]: 2 * most }, { hf: 1 }))).toBeNull();
    expect(forgeFault(tempered(helm, { [line]: 2 * most - 1 }, { hf: 1 }))).not.toBeNull();
  });
});

// ——— A batch moves an item, never changes it (HOR-7090) ———

describeReal('a batch: an item the save held, moved or its stack grown, never changed', () => {
  /** `before` changed to `after` in a run's batch, as the server sees it: gainsOf's changed item and its was, then the rule. */
  const batch = (before: Item, after: Item) => {
    const save = (item: Item) => ({ gold: 0, inventoryByClass: { sorceress: [item] } });
    const gains = gainsOf(save(before), save(after), 'sorceress');
    if (!gains.changed.length) return { changed: false, why: null, stacked: gains.stacked };
    return { changed: true, why: serverRules.itemChange(gains.was[0], gains.changed[0]), stacked: gains.stacked };
  };

  test('every honest change passes: moved, put down, taken off a grid, read again, a stack grown and spent', () => {
    expect(changeSample.length).toBeGreaterThan(5000);
    let passed = 0;
    const wrong: string[] = [];
    for (const { kind, item } of changeSample) {
      const honest: [string, Item][] = [
        ['moved', { ...copy(item), at: { x: 4, y: 2 } }],
        ['put down', { ...copy(item), at: { x: 0, y: 1 } }],
        ['taken off a grid', (({ at: _at, ...rest }) => rest as Item)(copy(item))],
        ['read again by the game', { ...(readItem(copy(item)) ?? copy(item)), at: { x: 7, y: 3 } }],
      ];
      if (item.type === 'essence') {
        const grown = copy(item);
        fillStacks([grown], makeEssence(40, 3, item.base as typeof TERROR_ESSENCE));
        honest.push(['a stack grown', grown], ['a stack spent to one', (({ count: _count, ...rest }) => rest as Item)(copy(item))]);
      }
      for (const [what, after] of honest) {
        const { why } = batch({ ...copy(item), at: { x: 1, y: 1 } }, after);
        if (why) wrong.push(`${kind} ${item.name}, ${what}: ${why}`);
        else passed++;
      }
    }
    expect(wrong.slice(0, 5)).toEqual([]);
    expect(passed).toBeGreaterThan(20_000);
    // A stack grown counts as items gained: an essence picked up joins her stack, never comes as an item added.
    const stack = { ...makeEssence(40, 2, TERROR_ESSENCE), at: { x: 0, y: 0 } };
    expect(batch(stack, { ...stack, count: 7 }).stacked).toBe(5);
  }, 60_000);

  test('every edited field is refused, on every kind of item', () => {
    let refused = 0;
    const missed: string[] = [];
    const jewel = rollShrineJewel(40, 85, 'sorceress');
    // Every other one of the sample: each edit reads the item again, the slow part.
    for (const { kind, item } of changeSample.filter((_, i) => i % 2 === 0)) {
      const edits: [string, (it: Item) => unknown][] = [
        ['a mod raised', (it) => it.mods.length && (it.mods[0] = { ...it.mods[0], value: it.mods[0].value + 1 })],
        ['a mod added', (it) => it.mods.push({ stat: 'strength', value: 5 })],
        ['a D2 stat raised', (it) => it.stats?.length && (it.stats[0] = { ...it.stats[0], value: it.stats[0].value + 1 })],
        ['its name', (it) => (it.name = `${it.name} X`)],
        ['its level', (it) => (it.level += 1)],
        ['its base', (it) => (it.base = it.base === 'Ring' ? 'Amulet' : 'Ring')],
        ['its rarity', (it) => (it.rarity = it.rarity === 'unique' ? 'rare' : 'unique')],
        ['its type', (it) => (it.type = it.type === 'ring' ? 'amulet' : 'ring')],
        ['its defense', (it) => (it.defense = (it.defense ?? 40) + 1)],
        ['made ethereal', (it) => (it.ethereal ? delete it.ethereal : (it.ethereal = true))],
        ['a socket added', (it) => (it.sockets = (it.sockets ?? 0) + 1)],
        ['a jewel put in', (it) => (it.socketed = [...(it.socketed ?? []), copy(jewel)])],
        ['a temper added', (it) => (it.forge = { ...it.forge, t: { ...it.forge?.t, m0: (it.forge?.t?.m0 ?? 0) + 1 } })],
        ['its roll', (it) => (it.roll ? (it.roll = [it.roll[0], (it.roll[1] + 1) >>> 0, it.roll[2]]) : (it.roll = [2, 1, 50]))],
        ['its price', (it) => (it.paid = (it.paid ?? 0) + 100)],
        ['a quest', (it) => (it.quest = it.quest === 'N1' ? 'N2' : 'N1')],
        ['a count on what never stacks, or past a stack', (it) => (it.count = it.type === 'essence' ? 150 : 5)],
        ['a gamble roll', (it) => (it.gambleRoll = { quality: 'rare' } as unknown as Item['gambleRoll'])],
        ['essences held', (it) => (it.forgeHeld = 3)],
      ];
      if (item.forge) edits.push(['its Forge state wiped', (it) => delete it.forge]);
      for (const [what, edit] of edits) {
        const after = copy(item);
        edit(after);
        if (stableJson(after) === stableJson(item)) continue;
        after.at = { x: 2, y: 2 };
        const { changed, why } = batch({ ...copy(item), at: { x: 1, y: 1 } }, after);
        if (!changed) continue;
        if (why) refused++;
        else missed.push(`${kind} ${item.name}: ${what}`);
      }
    }
    expect(missed.slice(0, 5)).toEqual([]);
    expect(refused).toBeGreaterThan(50_000);
  }, 60_000);

  test('the rule itself: a moved item passes, an edited one names what changed', () => {
    const ring = rollBase('Ring', 'rare', 40, 85, 'sorceress');
    expect(itemChangeFault({ ...ring, at: { x: 0, y: 0 } }, { ...ring, at: { x: 3, y: 1 } })).toBeNull();
    expect(itemChangeFault(ring, { ...ring, mods: [...ring.mods, { stat: 'strength', value: 9 }] })).toBe('mods');
    expect(itemChangeFault(ring, { ...ring, name: 'X', level: 99 })).toBe('level, name');
  });
});

// ——— Her mercenary's gear on the board: the save's (HOR-7090) ———

describeReal("the board's mercenary: his gear is the save's, never the record's", () => {
  test("a record that names his own gear holds; one that claims other gear, or a mercenary she hasn't, is at fault", () => {
    seedRandom(7097);
    const bow = rollBase('Short Bow', 'rare', 40, 60, 'amazon');
    const cap = rollBase('Cap', 'magic', 40, 60, 'amazon');
    const read = (save: Save, merc: unknown) => {
      const record = testRecord('amazon', 10, 'rmercgear', 3) as Record<string, any>;
      if (merc) record.merc = merc;
      return readBoardRecord(save, copy(record), { cls: 'amazon', tier: 10, seconds: 100 })!;
    };
    const save = withRogue(campSave('amazon', 'hell', 20), 'amazon', { weapon: bow, head: cap });
    const own = [gearRecord('weapon', bow), gearRecord('head', cap)];
    expect(read(save, mercOf(own)).fault).toBeNull();
    // Claimed gear: a better bow the save doesn't hold. The page shows the save's.
    const claimed = rollBase('Short Bow', 'rare', 40, 85, 'amazon');
    const other = read(save, mercOf([gearRecord('weapon', claimed), gearRecord('head', cap)]));
    expect(other.fault).toMatch(/merc gear/);
    expect((other.record.merc as { gear: { item: { i: string } }[] }).gear.map((g) => g.item.i)).toEqual([bow.id, cap.id]);
    // None claimed at all where he wears some: the save's again.
    expect(read(save, mercOf([])).fault).toMatch(/merc gear/);
    // A mercenary the save doesn't have fighting for her.
    expect(read(campSave('amazon', 'hell', 20), mercOf([])).fault).toMatch(/merc/);
    // An edited item on him: the online item check's.
    const edited = withRogue(campSave('amazon', 'hell', 20), 'amazon', { weapon: { ...bow, mods: [...bow.mods, { stat: 'allSkills', value: 3 }] } });
    expect(read(edited, mercOf([gearRecord('weapon', edited.mercs!.amazon!.hired.rogue!.worn!.weapon!)])).fault).toMatch(/item \(merc weapon/);
    // No mercenary in the record (he hadn't joined her run): nothing of his read.
    expect(read(save, null).fault).toBeNull();
  });
});
