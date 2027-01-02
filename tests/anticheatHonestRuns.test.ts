// Anti-cheat honest-run guard: every web action kind, loot-filter value/field and guard screen is covered so a new
// feature cannot make an honest run get refused (readAction null) or marked modified (oddValues non-empty).
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { ACTION_KINDS, oddValues, readAction } from '../src/game/online/actionCheck.ts';
import {
  AFFIX_RULES, ETH_RULES, LOOT_ACTIONS, LOOT_RULES, ROLL_MIN_OPTIONS, lineActions, oddLootValues, readLootFilter,
  type LootFilter,
} from '../src/game/lootFilter.ts';
import { decodeFilter, encodeFilter } from '../src/game/lootProfiles.ts';
import { clampMoveVector, createScreenGuard, isIllegalMoveVector, stripDebugHandles } from '../src/game/anticheatGuards.ts';
import { STEPS, type ActionKind } from '../src/game/saveActions.ts';
import { AKARA_POTIONS } from '../src/game/akaraWares.ts';
import { SKILL_PAGES } from '../src/game/classes/trees.ts';
import { CARD_COUNT } from '../src/game/craft.ts';
import { DIFFICULTIES } from '../src/game/difficulty.ts';
import { FORGE_ACTS } from '../src/leaderboard/forge.ts';
import { MERC_TYPES } from '../src/game/hire.ts';
import { STASH_TABS } from '../src/game/itemGrid.ts';
import { MAX_BULK_RANKS, POWER_UP_IDS } from '../src/game/meta.ts';
import { HERO } from '../src/game/paperDoll.ts';
import { WISHES } from '../src/game/quests.ts';
import { ATTRIBUTES } from '../src/game/upgrades.ts';

const CLS = 'sorceress';
const HONEST_ACTIONS: Record<ActionKind, Record<string, unknown>> = {
  pickUp: { kind: 'pickUp', cls: CLS, item: 'item-1', from: { grid: 'inventory', x: 0, y: 0 } },
  putDown: { kind: 'putDown', cls: CLS, grid: 'inventory', cell: { x: 0, y: 0 } },
  wear: { kind: 'wear', cls: CLS, owner: HERO, slot: 'head' },
  equip: { kind: 'equip', cls: CLS, owner: HERO, item: 'item-1', stash: false },
  unequip: { kind: 'unequip', cls: CLS, owner: HERO, slot: 'head' },
  moveCharm: { kind: 'moveCharm', cls: CLS, item: 'item-1', stash: false },
  toStash: { kind: 'toStash', cls: CLS, item: 'item-1', page: STASH_TABS[0] },
  fromStash: { kind: 'fromStash', cls: CLS, item: 'item-1' },
  moveHeld: { kind: 'moveHeld', cls: CLS, page: STASH_TABS[0] },
  keepHeld: { kind: 'keepHeld', cls: CLS },
  swapTwin: { kind: 'swapTwin', cls: CLS, item: 'item-1' },
  collectAll: { kind: 'collectAll', cls: CLS },
  sortGrid: { kind: 'sortGrid', cls: CLS, grid: STASH_TABS[STASH_TABS.length - 1], mode: 'sort' },
  liftToUse: { kind: 'liftToUse', cls: CLS, item: 'item-1', stash: false },
  putBack: { kind: 'putBack' },
  discardHeld: { kind: 'discardHeld' },
  shopShown: { kind: 'shopShown', cls: CLS, stock: true, imbue: true, gamble: true, akara: true },
  buyRank: { kind: 'buyRank', id: POWER_UP_IDS[0] },
  buyStock: { kind: 'buyStock', cls: CLS, item: 'item-1' },
  buyAkara: { kind: 'buyAkara', cls: CLS, item: 'item-1' },
  buyPotion: { kind: 'buyPotion', cls: CLS, potion: AKARA_POTIONS[0] },
  buyBack: { kind: 'buyBack', buyer: null, item: 'item-1' },
  sell: { kind: 'sell', cls: CLS, item: 'item-1' },
  sellHeld: { kind: 'sellHeld' },
  gamble: { kind: 'gamble', cls: CLS, item: 'item-1' },
  rerollGamble: { kind: 'rerollGamble', cls: CLS },
  imbue: { kind: 'imbue', cls: CLS },
  spendPoints: { kind: 'spendPoints', cls: CLS, attribute: ATTRIBUTES[0], n: 1 },
  akaraReset: { kind: 'akaraReset', cls: CLS },
  akaraStats: { kind: 'akaraStats', cls: CLS },
  akaraRestart: { kind: 'akaraRestart', cls: CLS },
  akaraSwap: { kind: 'akaraSwap', cls: CLS, index: 0 },
  cainHandOver: { kind: 'cainHandOver', cls: CLS },
  akaraSearch: { kind: 'akaraSearch', cls: CLS },
  swapWeapons: { kind: 'swapWeapons', cls: CLS, from: 'world' },
  useQuest: { kind: 'useQuest', cls: CLS, item: 'item-1' },
  useToken: { kind: 'useToken', cls: CLS, item: 'item-1' },
  collectGems: { kind: 'collectGems', cls: CLS },
  readCodex: { kind: 'readCodex', cls: CLS, item: 'item-1' },
  setSkillMod: { kind: 'setSkillMod', cls: CLS, skill: 'fireball', option: null },
  wearWings: { kind: 'wearWings', cls: CLS, on: true },
  christmasTree: { kind: 'christmasTree', cls: CLS },
  christmasGift: { kind: 'christmasGift', cls: CLS },
  christmasLetter: { kind: 'christmasLetter', cls: CLS, wish: 'soj' },
  redraftOpen: { kind: 'redraftOpen', cls: CLS, onRun: false, bound: null },
  redraftPick: { kind: 'redraftPick', cls: CLS, index: 0 },
  redraftBanish: { kind: 'redraftBanish', cls: CLS, index: 0 },
  redraftReroll: { kind: 'redraftReroll', cls: CLS },
  redraftSkip: { kind: 'redraftSkip', cls: CLS },
  redraftDone: { kind: 'redraftDone', cls: CLS },
  hire: { kind: 'hire', cls: CLS, type: MERC_TYPES[0], name: 0 },
  takeBack: { kind: 'takeBack', cls: CLS, type: MERC_TYPES[0] },
  resurrectMerc: { kind: 'resurrectMerc', cls: CLS },
  mercPick: { kind: 'mercPick', cls: CLS, slot: 0, pick: 'pick-a' },
  lootFilter: { kind: 'lootFilter', filter: { magic: 'sell' } },
  forge: { kind: 'forge', cls: CLS, item: 'item-1', act: FORGE_ACTS[0] },
  forgeRefund: { kind: 'forgeRefund', cls: CLS },
  craftOpen: { kind: 'craftOpen', cls: CLS },
  craftStep: { kind: 'craftStep', cls: CLS, step: { kind: 'pick', card: 0 } },
  craftClaim: { kind: 'craftClaim', cls: CLS },
  craftRefused: { kind: 'craftRefused', cls: CLS },
  saveGearSet: { kind: 'saveGearSet', cls: CLS, index: 0 },
  wearGearSet: { kind: 'wearGearSet', cls: CLS, index: 0 },
  restoreBuild: { kind: 'restoreBuild', cls: CLS },
};

describe('honest actions pass the anti-cheat reader and oddValues', () => {
  test('the fixture manifest covers every ActionKind and every STEPS key', () => {
    expect(Object.keys(HONEST_ACTIONS).sort()).toEqual([...ACTION_KINDS].sort());
    expect(Object.keys(HONEST_ACTIONS).sort()).toEqual(Object.keys(STEPS).sort());
  });

  test('every honest fixture is read and raises no oddValues', () => {
    for (const [kind, raw] of Object.entries(HONEST_ACTIONS)) {
      expect(raw.kind, kind).toBe(kind);
      const read = readAction(raw);
      expect(read, `${kind} readAction`).not.toBeNull();
      expect(oddValues(raw), `${kind} oddValues`).toEqual([]);
      expect(oddValues(read), `${kind} oddValues(read)`).toEqual([]);
    }
  });

  test('optional fields the game sends stay accepted and quiet', () => {
    const variants: Array<Record<string, unknown>> = [
      { kind: 'buyRank', id: POWER_UP_IDS[0], count: 1 },
      { kind: 'buyRank', id: POWER_UP_IDS[0], count: MAX_BULK_RANKS },
      { kind: 'useQuest', cls: CLS, item: 'item-1' },
      { kind: 'useQuest', cls: CLS, item: 'item-1', choice: 1 },
      { kind: 'useQuest', cls: CLS, item: 'item-1', choice: ATTRIBUTES[0] },
      { kind: 'setSkillMod', cls: CLS, skill: 'fireball', option: null },
      { kind: 'setSkillMod', cls: CLS, skill: 'fireball', option: 'mod-a' },
      { kind: 'christmasLetter', cls: CLS, wish: WISHES[0] },
      { kind: 'christmasLetter', cls: CLS, wish: 'skiller', page: SKILL_PAGES[0] },
      { kind: 'christmasLetter', cls: CLS, wish: 'temper', item: 'item-1', line: 's12' },
      { kind: 'craftStep', cls: CLS, step: { kind: 'pick', card: 0 } },
      { kind: 'craftStep', cls: CLS, step: { kind: 'raise', card: CARD_COUNT - 1 } },
      { kind: 'craftStep', cls: CLS, step: { kind: 'reroll' } },
      { kind: 'craftStep', cls: CLS, step: { kind: 'leave' } },
      { kind: 'putDown', cls: CLS, grid: 'inventory', cell: { x: 0, y: 0 }, socket: 0 },
      { kind: 'wear', cls: CLS, owner: HERO, slot: 'head', socket: 6 },
      { kind: 'equip', cls: CLS, owner: HERO, item: 'item-1', stash: false, slot: 'head' },
      { kind: 'redraftOpen', cls: CLS, onRun: true, bound: DIFFICULTIES[0] },
      { kind: 'redraftOpen', cls: CLS, onRun: false, bound: null },
      { kind: 'buyBack', buyer: null, item: 'item-1' },
      { kind: 'buyBack', buyer: CLS, item: 'item-1' },
    ];
    const grids = ['inventory', 'charms', ...STASH_TABS];
    const sortModes = ['sort', 'compact'] as const;
    for (const grid of grids) {
      for (const mode of sortModes) variants.push({ kind: 'sortGrid', cls: CLS, grid, mode });
    }
    for (const from of ['world', 'character', 'stash']) {
      variants.push({ kind: 'swapWeapons', cls: CLS, from });
      variants.push({ kind: 'swapWeapons', cls: CLS, from, button: true });
    }
    for (const raw of variants) {
      const read = readAction(raw);
      expect(read, JSON.stringify(raw)).not.toBeNull();
      expect(oddValues(raw), JSON.stringify(raw)).toEqual([]);
      expect(oddValues(read), JSON.stringify(raw)).toEqual([]);
    }
  });
});

const maximalFilter = (): LootFilter => {
  const ethOnly: Partial<Record<(typeof ETH_RULES)[number], true>> = {};
  for (const rule of ETH_RULES) ethOnly[rule] = true;
  const filter: LootFilter = {
    ethOnly,
    keepAll: ['Harlequin Crest'],
    sellAll: ['Gheed\'s Fortune'],
    chaseJewels: false,
    affixRules: [...AFFIX_RULES],
    rollMin: ROLL_MIN_OPTIONS[0],
    ethUpgrade: true,
  };
  for (const rule of LOOT_RULES) filter[rule] = 'sell';
  return filter;
};

describe('honest loot filters never raise oddValues', () => {
  test('every rule and action the game offers is accepted', () => {
    for (const rule of LOOT_RULES) {
      for (const action of lineActions(rule)) {
        const raw = { [rule]: action };
        expect(oddLootValues(raw), `${rule}=${action}`).toEqual([]);
        expect(oddValues({ kind: 'lootFilter', filter: raw }), `${rule}=${action}`).toEqual([]);
        const read = readLootFilter(raw);
        if (read !== undefined) expect(read[rule], `${rule}=${action}`).toBe(action);
      }
    }
  });

  test('every affix rule, roll threshold, eth switch and action is accepted', () => {
    for (const id of AFFIX_RULES) expect(oddLootValues({ affixRules: [id] }), id).toEqual([]);
    for (const roll of ROLL_MIN_OPTIONS) expect(oddLootValues({ rollMin: roll }), String(roll)).toEqual([]);
    for (const rule of ETH_RULES) expect(oddLootValues({ ethOnly: { [rule]: true } }), rule).toEqual([]);
    for (const action of LOOT_ACTIONS) expect(oddLootValues({ magic: action }), action).toEqual([]);
    expect(oddLootValues({ chaseJewels: false })).toEqual([]);
    expect(oddLootValues({ ethUpgrade: true })).toEqual([]);
  });

  test('a maximal honest filter reads, stays quiet and survives a D2SF1 round-trip', () => {
    const raw = maximalFilter();
    expect(oddValues({ kind: 'lootFilter', filter: raw })).toEqual([]);
    expect(readLootFilter(raw)).toEqual(raw);
    const code = encodeFilter(raw);
    const decoded = decodeFilter(code);
    expect(decoded.ok, JSON.stringify(decoded)).toBe(true);
    if (decoded.ok) {
      expect(decoded.filter).toEqual(raw);
      expect(oddValues({ kind: 'lootFilter', filter: decoded.filter })).toEqual([]);
    }
  });

  test('every field declared on the LootFilter type is exercised by the maximal fixture', () => {
    const source = readFileSync(new URL('../src/game/lootFilter.ts', import.meta.url).pathname, 'utf8');
    const block = /export type LootFilter =[^{]*\{([\s\S]*?)\};/.exec(source)?.[1] ?? '';
    const keys = [...block.matchAll(/^\s+(\w+)\??:/gm)].map((m) => m[1]);
    expect(keys.length).toBeGreaterThan(0);
    const raw = maximalFilter();
    for (const key of keys) expect(Object.hasOwn(raw, key), key).toBe(true);
  });
});

describe('anticheat guards cover every screen and boundary', () => {
  test('every ScreenName opens and consumes through createScreenGuard', () => {
    const source = readFileSync(new URL('../src/game/anticheatGuards.ts', import.meta.url).pathname, 'utf8');
    const union = /export type ScreenName = ([^;]+);/.exec(source)?.[1] ?? '';
    const names = [...union.matchAll(/(['"])([^'"]+)\1/g)].map((m) => m[2]);
    expect(names.length).toBeGreaterThan(0);
    for (const name of names) {
      const guard = createScreenGuard();
      guard.open(name as never, 1);
      expect(guard.consume(name as never, () => 'ok')).toEqual({ ok: true, value: 'ok' });
      expect(guard.consume(name as never)).toEqual({ ok: false, fault: 'stale_screen_cmd' });
      guard.close();
      expect(guard.activeModal).toBeNull();
    }
  });

  test('move vector guards clamp and flag at the boundary', () => {
    expect(clampMoveVector({ x: 3, y: 4 })).toEqual({ x: 0.6, y: 0.8 });
    expect(clampMoveVector({ x: NaN, y: 0 })).toEqual({ x: 0, y: 0 });
    expect(clampMoveVector({ x: 0.3, y: 0.4 })).toEqual({ x: 0.3, y: 0.4 });
    expect(isIllegalMoveVector({ x: 1.005, y: 0 })).toBe(false);
    expect(isIllegalMoveVector({ x: 1.01, y: 0 })).toBe(false);
    expect(isIllegalMoveVector({ x: 1.02, y: 0 })).toBe(true);
    expect(isIllegalMoveVector({ x: NaN, y: 0 })).toBe(true);
  });

  test('stripDebugHandles removes __d2game only in production', () => {
    const dev = { __d2game: {} };
    stripDebugHandles(dev, false);
    expect('__d2game' in dev).toBe(true);
    const prod = { __d2game: {} };
    stripDebugHandles(prod, true);
    expect('__d2game' in prod).toBe(false);
  });
});
