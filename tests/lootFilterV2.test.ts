// QoL #13: the LOOT FILTER's curated AFFIX RULES, ROLL MIN and ETHEREAL UPGRADE, plus the saved profiles and D2SF1
// filter codes (lootProfiles.ts). The filter takes items.ts's types alone, never its tables; these tests hold that too.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, test, vi } from 'vitest';
import type { Context } from '../src/game/frontend/screens.ts';
import type { Item } from '../src/game/items.ts';
import {
  AFFIX_RULES,
  AFFIX_RULE_HINTS,
  AFFIX_RULE_NAMES,
  LOOT_PRESETS,
  ROLL_MIN_OPTIONS,
  lootAction,
  lootCommand,
  lootCommanded,
  matchesAffixRules,
  oddLootValues,
  outcome,
  outcomeLines,
  presetName,
  readLootFilter,
  setAway,
  stepPreset,
  toggleAffixRule,
  withAffixRule,
  withEthUpgrade,
  withRollMin,
  withRule,
  withTwinKey,
  type AffixRuleId,
  type LootFilter,
  type LootFilterMod,
  type LootRule,
} from '../src/game/lootFilter.ts';
import {
  BUILTIN_LOOT_PROFILES,
  FILTER_CODE_ERRORS,
  FILTER_CODE_PREFIX,
  MAX_FILTER_CODE_LENGTH,
  PROFILE_SLOTS,
  READY_LOOT_PROFILES,
  STORAGE_KEY,
  activeLootProfile,
  decodeFilter,
  deleteLootProfile,
  encodeFilter,
  encodeFilterChecked,
  loadLootProfiles,
  saveLootProfile,
} from '../src/game/lootProfiles.ts';

type TestItem = Pick<Item, 'rarity' | 'type' | 'base'> & { name?: string; mods?: LootFilterMod[] };

const mod = (stat: string, value: number): LootFilterMod => ({ stat, value });
const item = (rarity: Item['rarity'], type: Item['type'], mods: LootFilterMod[] = [], name?: string): TestItem => ({
  rarity,
  type,
  base: type === 'charm' ? 'Grand Charm' : type === 'jewel' ? 'Jewel' : type,
  mods,
  ...(name !== undefined && { name }),
});
const unique = (name = 'Shako', type: Item['type'] = 'head'): TestItem => item('unique', type, [], name);
const runeword = (name = 'Spirit'): TestItem => item('runeword', 'shield', [], name);

describe('matchesAffixRules: each curated affix rule (QoL #13)', () => {
  test('skills2: all skills, a class skill stat or a tree skill stat at 2 or more (real and prefixed forms)', () => {
    expect(matchesAffixRules(['skills2'], { type: 'ring', mods: [mod('allSkills', 2)] })).toBe(true);
    expect(matchesAffixRules(['skills2'], { type: 'ring', mods: [mod('allSkills', 1)] })).toBe(false);
    expect(matchesAffixRules(['skills2'], { type: 'ring', mods: [mod('allSkills', 1), mod('allSkills', 1)] })).toBe(true);
    expect(matchesAffixRules(['skills2'], { type: 'head', mods: [mod('classskills0', 2)] })).toBe(true);
    expect(matchesAffixRules(['skills2'], { type: 'head', mods: [mod('classskills0', 1)] })).toBe(false);
    expect(matchesAffixRules(['skills2'], { type: 'head', mods: [mod('skilltab2', 2)] })).toBe(true);
    expect(matchesAffixRules(['skills2'], { type: 'head', mods: [mod('skilltab2', 1)] })).toBe(false);
    expect(matchesAffixRules(['skills2'], { type: 'head', mods: [mod('tree:fire', 2)] })).toBe(true);
    expect(matchesAffixRules(['skills2'], { type: 'head', mods: [mod('class:sorceress', 2)] })).toBe(true);
    // One stat per threshold: a class stat at 1 and a tree stat at 1 don't add across stats.
    expect(matchesAffixRules(['skills2'], { type: 'head', mods: [mod('classskills0', 1), mod('skilltab2', 1)] })).toBe(false);
  });

  test('fcr20, frw30 and mf30 sum their stat and meet the threshold', () => {
    for (const [rule, stat, threshold] of [
      ['fcr20', 'fcr', 20],
      ['frw30', 'frw', 30],
      ['mf30', 'magicFind', 30],
    ] as const) {
      expect(matchesAffixRules([rule], { type: 'ring', mods: [mod(stat, threshold)] }), `${rule} at`).toBe(true);
      expect(matchesAffixRules([rule], { type: 'ring', mods: [mod(stat, threshold - 1)] }), `${rule} below`).toBe(false);
      expect(matchesAffixRules([rule], { type: 'ring', mods: [mod(stat, 1), mod(stat, threshold - 1)] }), `${rule} split`).toBe(true);
      const other = stat === 'magicFind' ? 'magicFindPerLevel' : `${stat}Other`;
      expect(matchesAffixRules([rule], { type: 'ring', mods: [mod(other, threshold)] }), `${rule} other stat`).toBe(false);
    }
    expect(matchesAffixRules(['mf30'], { type: 'ring', mods: [mod('magicFindPerLevel', 30)] })).toBe(false);
  });

  test('allRes10 needs all four elemental resistances at 10 or more', () => {
    const res = (value: number) => [mod('fireResist', value), mod('coldResist', value), mod('lightningResist', value), mod('poisonResist', value)];
    expect(matchesAffixRules(['allRes10'], { type: 'ring', mods: res(10) })).toBe(true);
    expect(matchesAffixRules(['allRes10'], { type: 'ring', mods: [mod('fireResist', 12), mod('coldResist', 10), mod('lightningResist', 10), mod('poisonResist', 11)] })).toBe(true);
    expect(matchesAffixRules(['allRes10'], { type: 'ring', mods: [mod('fireResist', 9), mod('coldResist', 20), mod('lightningResist', 20), mod('poisonResist', 20)] })).toBe(false);
    expect(matchesAffixRules(['allRes10'], { type: 'ring', mods: [mod('fireResist', 10), mod('coldResist', 10), mod('lightningResist', 10)] })).toBe(false);
    expect(matchesAffixRules(['allRes10'], { type: 'ring', mods: [...res(10).filter((m) => m.stat !== 'fireResist'), mod('fireResist', 6), mod('fireResist', 4)] })).toBe(true);
  });

  test('skiller: a charm with a tree skill stat at 1 or more, not a ring or +all skills alone', () => {
    expect(matchesAffixRules(['skiller'], { type: 'charm', mods: [mod('skilltab2', 1)] })).toBe(true);
    expect(matchesAffixRules(['skiller'], { type: 'charm', mods: [mod('tree:fire', 1)] })).toBe(true);
    expect(matchesAffixRules(['skiller'], { type: 'charm', mods: [mod('skilltab2', 0)] })).toBe(false);
    expect(matchesAffixRules(['skiller'], { type: 'charm', mods: [mod('allSkills', 2)] })).toBe(false);
    expect(matchesAffixRules(['skiller'], { type: 'ring', mods: [mod('skilltab2', 3)] })).toBe(false);
  });

  test('casterJewel and iasEdJewel: jewels only, each its own rows', () => {
    const caster = ['fireMastery', 'coldMastery', 'lightningMastery', 'poisonMastery', 'magicMastery', 'firePierce', 'coldPierce', 'lightningPierce', 'poisonPierce'];
    for (const stat of caster) {
      expect(matchesAffixRules(['casterJewel'], { type: 'jewel', mods: [mod(stat, 5)] }), stat).toBe(true);
      expect(matchesAffixRules(['casterJewel'], { type: 'ring', mods: [mod(stat, 5)] }), `${stat} on a ring`).toBe(false);
    }
    expect(matchesAffixRules(['casterJewel'], { type: 'jewel', mods: [mod('fireMastery', 0)] })).toBe(false);
    expect(matchesAffixRules(['casterJewel'], { type: 'jewel', mods: [mod('attackSpeed', 15)] })).toBe(false);

    expect(matchesAffixRules(['iasEdJewel'], { type: 'jewel', mods: [mod('attackSpeed', 15)] })).toBe(true);
    expect(matchesAffixRules(['iasEdJewel'], { type: 'jewel', mods: [mod('attackSpeed', 14)] })).toBe(false);
    expect(matchesAffixRules(['iasEdJewel'], { type: 'jewel', mods: [mod('enhancedDamage', 30)] })).toBe(true);
    expect(matchesAffixRules(['iasEdJewel'], { type: 'jewel', mods: [mod('enhancedDamage', 29)] })).toBe(false);
    expect(matchesAffixRules(['iasEdJewel'], { type: 'jewel', mods: [mod('attackSpeed', 10), mod('attackSpeed', 5)] })).toBe(true);
    expect(matchesAffixRules(['iasEdJewel'], { type: 'jewel', mods: [mod('enhancedDamage', 20), mod('enhancedDamage', 10)] })).toBe(true);
    expect(matchesAffixRules(['iasEdJewel'], { type: 'ring', mods: [mod('attackSpeed', 20)] })).toBe(false);
    expect(matchesAffixRules(['iasEdJewel'], { type: 'jewel', mods: [mod('defense', 20)] })).toBe(false);
  });

  test('every AffixRuleId has a name and a hint; no rules matches nothing; any of the chosen rules matches', () => {
    expect(AFFIX_RULES).toHaveLength(8);
    expect(new Set(AFFIX_RULES).size).toBe(8);
    for (const rule of AFFIX_RULES) {
      expect(typeof AFFIX_RULE_NAMES[rule]).toBe('string');
      expect(AFFIX_RULE_NAMES[rule].length).toBeGreaterThan(0);
      expect(typeof AFFIX_RULE_HINTS[rule]).toBe('string');
      expect(AFFIX_RULE_HINTS[rule].length).toBeGreaterThan(0);
    }
    expect(matchesAffixRules([], { type: 'ring', mods: [mod('fcr', 20)] })).toBe(false);
    expect(matchesAffixRules(['mf30', 'fcr20'], { type: 'ring', mods: [mod('fcr', 20)] })).toBe(true);
    expect(matchesAffixRules(['mf30', 'fcr20'], { type: 'ring', mods: [mod('fcr', 19)] })).toBe(false);
  });
});

describe('lootAction with AFFIX RULES, ROLL MIN and ETHEREAL UPGRADE (QoL #13)', () => {
  test('AFFIX RULES pick up matching hidden magic and rare gear, never gear a line sells', () => {
    const hidden: LootFilter = { magic: 'hide', rare: 'hide', other: 'hide', affixRules: ['fcr20'] };
    const fcrRing = item('magic', 'ring', [mod('fcr', 20)]);
    const plainRing = item('magic', 'ring', [mod('fcr', 10)]);
    expect(lootAction(hidden, fcrRing, true)).toBe('pick');
    expect(lootAction(hidden, plainRing, true)).toBe('hide');
    expect(lootAction(hidden, { ...fcrRing, rarity: 'rare' }, true)).toBe('pick');
    expect(lootAction(hidden, { ...plainRing, rarity: 'rare' }, true)).toBe('hide');
    // SELL and HIDE AND SELL win over the affix rule; only HIDDEN is rescued.
    for (const action of ['sell', 'hidesell'] as const) {
      const filter: LootFilter = { magic: action, rare: action, other: action, affixRules: ['fcr20'] };
      expect(lootAction(filter, fcrRing, true), `magic ${action}`).toBe(action);
      expect(lootAction(filter, { ...fcrRing, rarity: 'rare' }, true), `rare ${action}`).toBe(action);
      expect(lootAction(filter, fcrRing, false), `other ${action}`).toBe(action);
    }
    // Another class's item hidden by NOT FOR MY CLASS is picked up; sold by it stays sold.
    expect(lootAction(hidden, fcrRing, false)).toBe('pick');
    expect(lootAction({ magic: 'sell', rare: 'sell', other: 'sell', affixRules: ['fcr20'] }, fcrRing, false)).toBe('sell');
  });

  test('AFFIX RULES pick up matching hidden charms and jewels, never sold ones', () => {
    const charm = item('magic', 'charm', [mod('skilltab2', 1)]);
    const jewel = item('magic', 'jewel', [mod('fireMastery', 20)]);
    const hidden: LootFilter = { magic: 'hide', charm: 'hide', jewel: 'hide', chaseJewels: false, affixRules: ['skiller', 'casterJewel'] };
    expect(lootAction(hidden, charm, true)).toBe('pick');
    expect(lootAction(hidden, jewel, true)).toBe('pick');
    expect(lootAction(hidden, item('magic', 'jewel', [mod('defense', 5)]), true)).toBe('hide');
    // Selling wins over the affix rule.
    const sold: LootFilter = { magic: 'sell', charm: 'sell', jewel: 'sell', chaseJewels: false, affixRules: ['skiller', 'casterJewel'] };
    expect(lootAction(sold, charm, true)).toBe('sell');
    expect(lootAction(sold, jewel, true)).toBe('sell');
    // A jewel that only matches extra attack speed is not a casterJewel.
    expect(lootAction({ magic: 'sell', jewel: 'sell', chaseJewels: false, affixRules: ['casterJewel'] }, item('magic', 'jewel', [mod('attackSpeed', 15)]), true)).toBe('sell');
  });

  test('never overrides the chase charms or a unique jewel going by IN MY COLLECTION', () => {
    expect(lootAction({ collected: 'sell', affixRules: ['mf30'] }, item('unique', 'charm', [], 'Annihilus'), true, true)).toBe('pick');
    expect(lootAction({ collected: 'sell', jewel: 'sell', chaseJewels: false, affixRules: ['casterJewel'] }, item('unique', 'jewel', [mod('fireMastery', 25)], 'Rainbow Facet'), true, true)).toBe('sell');
  });

  test('ROLL MIN keeps a kept twin at BETTER ONLY from its threshold up, by the uniques and runeword lines alike', () => {
    for (const roll of ROLL_MIN_OPTIONS) {
      const filter: LootFilter = { collected: 'better', rollMin: roll };
      expect(lootAction(filter, unique(), true, true, false, false, roll), `unique at ${roll}`).toBe('pick');
      expect(lootAction(filter, unique(), true, true, false, false, roll - 1), `unique under ${roll}`).toBe('sell');
      expect(lootAction(filter, unique(), true, true, false, false, null), `unique null ${roll}`).toBe('sell');
      const rw: LootFilter = { runeword: 'better', rollMin: roll };
      expect(lootAction(rw, runeword(), true, true, false, false, roll), `runeword at ${roll}`).toBe('pick');
      expect(lootAction(rw, runeword(), true, true, false, false, roll - 1), `runeword under ${roll}`).toBe('sell');
      expect(lootAction(rw, runeword(), true, true, false, false, null), `runeword null ${roll}`).toBe('sell');
    }
    // Existing betterTwin's pick still wins under the threshold.
    expect(lootAction({ collected: 'better', rollMin: 100 }, unique(), true, true, true, false, 10)).toBe('pick');
    // Only at BETTER ONLY and only for a kept copy.
    expect(lootAction({ collected: 'sell', rollMin: 90 }, unique(), true, true, false, false, 100)).toBe('sell');
    expect(lootAction({ collected: 'hide', rollMin: 90 }, unique(), true, true, false, false, 100)).toBe('hide');
    expect(lootAction({ collected: 'better', rollMin: 90 }, unique(), true, false, false, false, 50)).toBe('pick');
  });

  test('ETHEREAL UPGRADE keeps a kept twin that is the ethereal upgrade, at BETTER ONLY alone', () => {
    expect(lootAction({ collected: 'better', ethUpgrade: true }, unique(), true, true, false, true, null, true)).toBe('pick');
    expect(lootAction({ collected: 'better', ethUpgrade: true }, unique(), true, true, false, true, null, false)).toBe('sell');
    expect(lootAction({ runeword: 'better', ethUpgrade: true }, runeword(), true, true, false, true, null, true)).toBe('pick');
    expect(lootAction({ runeword: 'better', ethUpgrade: true }, runeword(), true, true, false, true, null, false)).toBe('sell');
    expect(lootAction({ collected: 'better', ethUpgrade: true }, unique(), true, false, false, false, null, true)).toBe('pick');
    expect(lootAction({ collected: 'sell', ethUpgrade: true }, unique(), true, true, false, true, null, true)).toBe('sell');
    expect(lootAction({ collected: 'better' }, unique(), true, true, false, true, null, true)).toBe('sell');
    // Either condition keeps it when both switches are on.
    expect(lootAction({ collected: 'better', rollMin: 90, ethUpgrade: true }, unique(), true, true, false, false, 95, false)).toBe('pick');
    expect(lootAction({ collected: 'better', rollMin: 90, ethUpgrade: true }, unique(), true, true, false, true, 10, true)).toBe('pick');
    expect(lootAction({ collected: 'better', rollMin: 90, ethUpgrade: true }, unique(), true, true, false, true, 10, false)).toBe('sell');
  });
});

describe('validation of the new fields (QoL #13)', () => {
  test('readLootFilter sanitizes affixRules, rollMin and ethUpgrade; only new fields still make a filter', () => {
    expect(readLootFilter({ magic: 'sell', affixRules: ['mf30', 'skills2', 'mf30', 'bogus', 7], rollMin: 85, ethUpgrade: true })).toEqual({
      magic: 'sell',
      affixRules: ['skills2', 'mf30'],
      rollMin: 85,
      ethUpgrade: true,
    });
    for (const roll of ROLL_MIN_OPTIONS) expect(readLootFilter({ rollMin: roll })).toEqual({ rollMin: roll });
    expect(readLootFilter({ affixRules: ['skills2'] })).toEqual({ affixRules: ['skills2'] });
    expect(readLootFilter({ ethUpgrade: true })).toEqual({ ethUpgrade: true });
    expect(readLootFilter({ affixRules: ['bogus'] })).toBeUndefined();
    expect(readLootFilter({ affixRules: [] })).toBeUndefined();
    expect(readLootFilter({ affixRules: 'skills2' })).toBeUndefined();
    expect(readLootFilter({ rollMin: 50 })).toBeUndefined();
    expect(readLootFilter({ rollMin: 0 })).toBeUndefined();
    expect(readLootFilter({ rollMin: 80.5 })).toBeUndefined();
    expect(readLootFilter({ rollMin: '90' })).toBeUndefined();
    expect(readLootFilter({ ethUpgrade: false })).toBeUndefined();
    expect(readLootFilter({ ethUpgrade: 'yes' })).toBeUndefined();
    const saved: LootFilter = { magic: 'sell', affixRules: ['skiller', 'mf30'], rollMin: 90, ethUpgrade: true };
    expect(readLootFilter(JSON.parse(JSON.stringify(saved)))).toEqual(saved);
  });

  test('setAway is true for any of the new fields, so the save keeps the filter', () => {
    expect(setAway({ affixRules: ['mf30'] })).toBe(true);
    expect(setAway({ rollMin: 75 })).toBe(true);
    expect(setAway({ ethUpgrade: true })).toBe(true);
    expect(setAway({ rollMin: 90, magic: 'sell' })).toBe(true);
    expect(setAway({})).toBe(false);
    expect(setAway({ affixRules: [] })).toBe(false);
    expect(setAway(undefined)).toBe(false);
  });

  test('oddLootValues takes valid new fields as ours, and flags tampered shapes', () => {
    expect(oddLootValues({ magic: 'sell', affixRules: ['skills2', 'mf30'], rollMin: 90, ethUpgrade: true })).toEqual([]);
    expect(oddLootValues({ affixRules: [] })).toEqual([]);
    for (const roll of ROLL_MIN_OPTIONS) expect(oddLootValues({ rollMin: roll })).toEqual([]);
    expect(oddLootValues({ other: 'modSellMagic', magic: 'sell', rare: 'modSellRare' })).toEqual(['other modSellMagic', 'rare modSellRare']);
    expect(oddLootValues({ trophy: 'keep' })).toEqual([]);

    expect(oddLootValues({ affixRules: 'skills2' })).toEqual(['affixRules skills2']);
    expect(oddLootValues({ affixRules: { skills2: true } })).toEqual(['affixRules [object Object]']);
    expect(oddLootValues({ affixRules: ['skills2', 'bogus'] })).toEqual(['affixRules skills2,bogus']);
    expect(oddLootValues({ affixRules: ['skills2', 'skills2'] })).toEqual(['affixRules skills2,skills2']);
    expect(oddLootValues({ affixRules: [...AFFIX_RULES, 'skills2'] })).toEqual([`affixRules ${[...AFFIX_RULES, 'skills2'].join(',').slice(0, 24)}`]);
    expect(oddLootValues({ rollMin: 0 })).toEqual(['rollMin 0']);
    expect(oddLootValues({ rollMin: 80.5 })).toEqual(['rollMin 80.5']);
    expect(oddLootValues({ rollMin: '90' })).toEqual(['rollMin 90']);
    expect(oddLootValues({ rollMin: null })).toEqual(['rollMin null']);
    expect(oddLootValues({ ethUpgrade: false })).toEqual(['ethUpgrade false']);
    expect(oddLootValues({ ethUpgrade: 'yes' })).toEqual(['ethUpgrade yes']);
    expect(oddLootValues({ ethUpgrade: 1 })).toEqual(['ethUpgrade 1']);
  });

  test('the immutable helpers normalize and omit empty fields', () => {
    let filter: LootFilter = {};
    filter = toggleAffixRule(filter, 'mf30');
    expect(filter).toEqual({ affixRules: ['mf30'] });
    filter = toggleAffixRule(filter, 'skills2');
    expect(filter).toEqual({ affixRules: ['skills2', 'mf30'] });
    filter = toggleAffixRule(filter, 'skills2');
    expect(filter).toEqual({ affixRules: ['mf30'] });
    filter = toggleAffixRule(filter, 'mf30');
    expect(filter).toEqual({});
    expect(withAffixRule({}, 'fcr20', false)).toEqual({});
    expect(withRollMin({ magic: 'sell' }, 80)).toEqual({ magic: 'sell', rollMin: 80 });
    expect(withRollMin({ magic: 'sell', rollMin: 80 }, null)).toEqual({ magic: 'sell' });
    expect(withRollMin({}, 50 as never)).toEqual({});
    expect(withEthUpgrade({}, true)).toEqual({ ethUpgrade: true });
    expect(withEthUpgrade({ ethUpgrade: true, magic: 'hide' }, false)).toEqual({ magic: 'hide' });
  });
});

describe('lootCommand / lootCommanded carry the new fields (QoL #13)', () => {
  test('a rules-only change stays a small lootRules command and reconstructs the new fields', () => {
    const current: LootFilter = { magic: 'sell', keepAll: ['Shako'], affixRules: ['skills2'], rollMin: 90, ethUpgrade: true };
    const next = withEthUpgrade(withRollMin(withAffixRule(withRule(current, 'rare', 'hide'), 'mf30', true), 80), true);
    const [call, ...args] = lootCommand(current, next);
    expect(call).toBe('lootRules');
    expect(JSON.stringify(args).length).toBeLessThan(100);
    expect(lootCommanded(current, call, args)).toEqual(next);
    expect((args[0] as LootFilter).affixRules).toEqual(['skills2', 'mf30']);
    expect((args[0] as LootFilter).rollMin).toBe(80);
    expect((args[0] as LootFilter).ethUpgrade).toBe(true);
    // Turning the new fields off too is still the rules alone.
    const cleared: LootFilter = { magic: 'sell', keepAll: ['Shako'], rollMin: 75 };
    const gone: LootFilter = { magic: 'sell', keepAll: ['Shako'] };
    const [call2, ...args2] = lootCommand(cleared, gone);
    expect(call2).toBe('lootRules');
    expect(lootCommanded(cleared, call2, args2)).toEqual(gone);
  });

  test('a kept-card change stays lootTwin and keeps the new fields', () => {
    const current: LootFilter = { magic: 'sell', keepAll: ['Shako'], affixRules: ['skiller'], rollMin: 85, ethUpgrade: true };
    const next = withTwinKey(current, 'Ethereal Edge', 'sell');
    const [call, ...args] = lootCommand(current, next);
    expect(call).toBe('lootTwin');
    expect(lootCommanded(current, call, args)).toEqual(next);
  });

  test('a change of lines and lists still sends the whole filter and rebuilds it', () => {
    const current: LootFilter = { magic: 'sell', keepAll: ['Shako'], affixRules: ['mf30'], rollMin: 95, ethUpgrade: true };
    const next: LootFilter = { rare: 'hide', affixRules: ['fcr20'] };
    const [call, ...args] = lootCommand(current, next);
    expect(call).toBe('lootFilter');
    expect(lootCommanded(current, call, args)).toEqual(next);
  });
});

describe('lootProfiles: built-ins, saved slots and D2SF1 codes (QoL #13)', () => {
  test('three built-in profiles read cleanly through the filter', () => {
    expect(BUILTIN_LOOT_PROFILES.map((p) => p.name)).toEqual(['Leveling', 'Terror Farm', 'Siege']);
    for (const profile of BUILTIN_LOOT_PROFILES) {
      expect(profile.hint.length).toBeGreaterThan(0);
      expect(readLootFilter(profile.filter), profile.name).toEqual(profile.filter);
      expect(oddLootValues(profile.filter), profile.name).toEqual([]);
      expect(setAway(profile.filter), profile.name).toBe(true);
      const decoded = decodeFilter(encodeFilter(profile.filter));
      expect(decoded, profile.name).toEqual({ ok: true, filter: profile.filter });
    }
  });

  test('encodeFilter writes a canonical D2SF1 base64url code that decodeFilter reads back', () => {
    const filter: LootFilter = { magic: 'sell', keepAll: ['Shako'], affixRules: ['skills2', 'mf30'], rollMin: 90, ethUpgrade: true };
    const code = encodeFilter(filter);
    expect(code.startsWith(FILTER_CODE_PREFIX)).toBe(true);
    expect(code.slice(FILTER_CODE_PREFIX.length)).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(code).not.toContain('=');
    expect(decodeFilter(code)).toEqual({ ok: true, filter });
    // Defaults and invalid entries are dropped before encoding.
    expect(encodeFilter({ magic: 'pick' })).toBe(encodeFilter({}));
    expect(decodeFilter(encodeFilter({}))).toEqual({ ok: true, filter: {} });
    const messy = decodeFilter(encodeFilter({ affixRules: ['mf30', 'skills2', 'mf30'], rollMin: 80 }));
    expect(messy).toEqual({ ok: true, filter: { affixRules: ['skills2', 'mf30'], rollMin: 80 } });
    // UTF-8 names round-trip through the base64url helpers.
    expect(decodeFilter(encodeFilter({ keepAll: ['é'] }))).toEqual({ ok: true, filter: { keepAll: ['é'] } });
    // Outer whitespace around a pasted code is ignored.
    expect(decodeFilter(`  ${code}\n`)).toEqual({ ok: true, filter });
    // A large kept-item list still round-trips inside the code length bound (QoL #13 share codes).
    const large: LootFilter = { keepAll: Array.from({ length: 400 }, (_, i) => `Unique Number ${i}`).sort() };
    const bigCode = encodeFilter(large);
    expect(bigCode.length).toBeLessThanOrEqual(MAX_FILTER_CODE_LENGTH);
    expect(decodeFilter(bigCode)).toEqual({ ok: true, filter: large });
  });

  test('oversized filters and codes are rejected cleanly at the 64 KB cap (QoL #13)', () => {
    expect(MAX_FILTER_CODE_LENGTH).toBe(64_000);
    expect(FILTER_CODE_ERRORS.tooLongExport.length).toBeGreaterThan(0);
    const huge: LootFilter = { keepAll: Array.from({ length: 2000 }, (_, i) => `Unique ${String(i).padStart(4, '0')} ${'x'.repeat(30)}`) };
    expect(encodeFilter(huge).length).toBeGreaterThan(MAX_FILTER_CODE_LENGTH);
    expect(encodeFilterChecked(huge)).toEqual({ ok: false, error: FILTER_CODE_ERRORS.tooLongExport });
    const ok = encodeFilterChecked({ magic: 'sell', affixRules: ['mf30'], rollMin: 90, ethUpgrade: true });
    expect(ok.ok).toBe(true);
    if (ok.ok) {
      expect(ok.code.length).toBeLessThanOrEqual(MAX_FILTER_CODE_LENGTH);
      expect(decodeFilter(ok.code)).toEqual({ ok: true, filter: { magic: 'sell', affixRules: ['mf30'], rollMin: 90, ethUpgrade: true } });
    }
    // Import: one character past the cap is refused as too long, never decoded.
    expect(decodeFilter(`${FILTER_CODE_PREFIX}${'A'.repeat(MAX_FILTER_CODE_LENGTH + 1)}`)).toEqual({ ok: false, error: FILTER_CODE_ERRORS.tooLong });
    expect(decodeFilter(`${FILTER_CODE_PREFIX}${'A'.repeat(MAX_FILTER_CODE_LENGTH)}`)).toEqual({ ok: false, error: FILTER_CODE_ERRORS.tooLong });
  });

  test('decodeFilter rejects every broken code with a plain error and no throw', () => {
    const raw = (text: string) => `${FILTER_CODE_PREFIX}${globalThis.btoa(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}`;
    expect(decodeFilter('')).toEqual({ ok: false, error: FILTER_CODE_ERRORS.empty });
    expect(decodeFilter('   ')).toEqual({ ok: false, error: FILTER_CODE_ERRORS.empty });
    expect(decodeFilter('D2SF2:abc')).toEqual({ ok: false, error: FILTER_CODE_ERRORS.prefix });
    expect(decodeFilter('magic sell')).toEqual({ ok: false, error: FILTER_CODE_ERRORS.prefix });
    expect(decodeFilter(`${FILTER_CODE_PREFIX}${'A'.repeat(MAX_FILTER_CODE_LENGTH)}`)).toEqual({ ok: false, error: FILTER_CODE_ERRORS.tooLong });
    expect(decodeFilter(`${FILTER_CODE_PREFIX}${'A'.repeat(MAX_FILTER_CODE_LENGTH - FILTER_CODE_PREFIX.length)}`)).toEqual({ ok: false, error: FILTER_CODE_ERRORS.damaged });
    expect(decodeFilter(`${FILTER_CODE_PREFIX}`)).toEqual({ ok: false, error: FILTER_CODE_ERRORS.damaged });
    expect(decodeFilter(`${FILTER_CODE_PREFIX}abc+def`)).toEqual({ ok: false, error: FILTER_CODE_ERRORS.damaged });
    expect(decodeFilter(`${FILTER_CODE_PREFIX}abc=`)).toEqual({ ok: false, error: FILTER_CODE_ERRORS.damaged });
    expect(decodeFilter(`${FILTER_CODE_PREFIX}A`)).toEqual({ ok: false, error: FILTER_CODE_ERRORS.damaged });
    expect(decodeFilter(`${FILTER_CODE_PREFIX}_w`)).toEqual({ ok: false, error: FILTER_CODE_ERRORS.damaged });
    for (const json of ['not json', '[1,2]', 'null', '"magic"', '123', 'true']) {
      expect(decodeFilter(raw(json)), json).toEqual({ ok: false, error: FILTER_CODE_ERRORS.damaged });
    }
    for (const filter of [{ magic: 'modSellMagic' }, { affixRules: ['bogus'] }, { affixRules: 'skills2' }, { rollMin: 50 }, { ethUpgrade: false }]) {
      expect(decodeFilter(raw(JSON.stringify(filter))), JSON.stringify(filter)).toEqual({ ok: false, error: FILTER_CODE_ERRORS.unknownValues });
    }
  });

  test('saveLootProfile, loadLootProfiles and deleteLootProfile keep four sanitized slots in localStorage', () => {
    expect(STORAGE_KEY).toBe('d2s:lootProfiles');
    expect(PROFILE_SLOTS).toBe(4);
    const empty = () => Array.from({ length: PROFILE_SLOTS }, () => null);
    expect(loadLootProfiles()).toEqual(empty());

    saveLootProfile(1, '  Farm  ', { magic: 'sell', rollMin: 90 });
    expect(loadLootProfiles()).toEqual([null, { id: 'slot-1', name: 'Farm', filter: { magic: 'sell', rollMin: 90 } }, null, null]);

    saveLootProfile(0, '', {});
    expect(loadLootProfiles()[0]).toEqual({ id: 'slot-0', name: 'Profile 1', filter: {} });

    saveLootProfile(2, 'Sanitized', { magic: 'pick', rollMin: 80, affixRules: ['bogus' as AffixRuleId] });
    expect(loadLootProfiles()[2]).toEqual({ id: 'slot-2', name: 'Sanitized', filter: { rollMin: 80 } });

    // Out-of-range slots are ignored, and don't disturb the stored ones.
    saveLootProfile(-1, 'No', { magic: 'sell' });
    saveLootProfile(PROFILE_SLOTS, 'No', { magic: 'sell' });
    saveLootProfile(1.5, 'No', { magic: 'sell' });
    expect(loadLootProfiles()[1]).toEqual({ id: 'slot-1', name: 'Farm', filter: { magic: 'sell', rollMin: 90 } });

    deleteLootProfile(1);
    expect(loadLootProfiles()[1]).toBeNull();
    deleteLootProfile(-1);
    deleteLootProfile(PROFILE_SLOTS);
    expect(loadLootProfiles()[0]).not.toBeNull();

    // Corrupt storage reads as empty, and bad entries are dropped instead of throwing.
    globalThis.localStorage.setItem(STORAGE_KEY, '{bad json');
    expect(loadLootProfiles()).toEqual(empty());
    globalThis.localStorage.setItem(STORAGE_KEY, JSON.stringify({ slot: 0 }));
    expect(loadLootProfiles()).toEqual(empty());
    globalThis.localStorage.setItem(STORAGE_KEY, JSON.stringify([{ name: 'x', filter: 'bad' }, null, { name: 42, filter: { magic: 'sell' } }]));
    expect(loadLootProfiles()).toEqual([null, null, { id: 'slot-2', name: 'Profile 3', filter: { magic: 'sell' } }, null]);
  });

  test('blocked storage never throws', () => {
    const get = vi.spyOn(globalThis.localStorage, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(loadLootProfiles()).toEqual([null, null, null, null]);
    get.mockRestore();
    const set = vi.spyOn(globalThis.localStorage, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(() => saveLootProfile(0, 'Farm', { magic: 'sell' })).not.toThrow();
    expect(() => deleteLootProfile(0)).not.toThrow();
    set.mockRestore();
  });
});

describe('presets, outcome notes and commands with the QoL #13 fields', () => {
  test('a filter with any of the new fields is CUSTOM; the presets still name themselves', () => {
    for (const preset of LOOT_PRESETS) expect(presetName(preset.filter), preset.name).toBe(preset.name);
    expect(presetName({ magic: 'sell', affixRules: ['mf30'] })).toBe('CUSTOM');
    expect(presetName({ magic: 'sell', rollMin: 90 })).toBe('CUSTOM');
    expect(presetName({ magic: 'sell', ethUpgrade: true })).toBe('CUSTOM');
    expect(presetName({ magic: 'sell', chaseJewels: false })).toBe('CUSTOM');
    expect(presetName({ magic: 'sell' })).toBe('SELL MAGIC');
  });

  test('stepPreset resets the new fields with the lines and keeps the Uniques-tab marks', () => {
    const custom: LootFilter = { magic: 'sell', affixRules: ['mf30'], rollMin: 90, ethUpgrade: true, chaseJewels: false, keepAll: ['Shako'], sellAll: ['Gnasher'] };
    expect(stepPreset(custom)).toEqual({ magic: 'hide', keepAll: ['Shako'], sellAll: ['Gnasher'] });
    expect(stepPreset(custom, -1)).toEqual({ keepAll: ['Shako'], sellAll: ['Gnasher'] });
    expect(presetName(stepPreset(custom))).toBe('HIDE MAGIC');
  });

  test('lootCommanded rejects arrays as a filter or rules payload', () => {
    expect(lootCommanded({}, 'lootFilter', [[]])).toBeNull();
    expect(lootCommanded({}, 'lootFilter', [['magic']])).toBeNull();
    expect(lootCommanded({}, 'lootRules', [[]])).toBeNull();
    expect(lootCommanded({}, 'lootRules', [['magic']])).toBeNull();
    expect(lootCommanded({ keepAll: ['Shako'] }, 'lootFilter', [{ magic: 'sell' }])).toEqual({ magic: 'sell' });
  });

  test('outcome notes name affix rules over hidden magic, rare, charm and jewel lines, never sold ones', () => {
    const cases: [LootRule, LootFilter][] = [
      ['magic', { magic: 'hide', affixRules: ['mf30'] }],
      ['rare', { rare: 'hide', affixRules: ['skills2'] }],
      ['charm', { charm: 'hide', affixRules: ['skiller'] }],
      ['jewel', { jewel: 'hide', chaseJewels: false, affixRules: ['casterJewel'] }],
    ];
    for (const [rule, filter] of cases) {
      const o = outcome(filter, rule);
      expect(o.notes, rule).toEqual(['Items matching your affix rules are picked up instead']);
      expect(outcomeLines(o).at(-1), rule).toBe('Items matching your affix rules are picked up instead');
    }
    for (const action of ['sell', 'hidesell'] as const) {
      expect(outcome({ magic: action, affixRules: ['mf30'] }, 'magic').notes, action).toEqual([]);
    }
    expect(outcome({ magic: 'sell' }, 'magic').notes).toEqual([]);
    expect(outcome({ magic: 'pick', affixRules: ['mf30'] }, 'magic').notes).toEqual([]);
    expect(outcome({ charm: 'keep', affixRules: ['skiller'] }, 'charm').notes).toEqual([]);
    expect(outcome({ magic: 'hide', affixRules: [] }, 'magic').notes).toEqual([]);
  });

  test('outcome notes name affix rules over hidden other and by-kind lines, never sold ones', () => {
    for (const [rule, filter] of [
      ['boots', { boots: 'hide', affixRules: ['frw30'] }],
      ['other', { other: 'hide', affixRules: ['skills2'] }],
    ] as [LootRule, LootFilter][]) {
      const o = outcome(filter, rule);
      expect(o.notes, rule).toEqual(['Items matching your affix rules are picked up instead']);
      expect(outcomeLines(o).at(-1), rule).toBe('Items matching your affix rules are picked up instead');
    }
    expect(outcome({ boots: 'sell', affixRules: ['frw30'] }, 'boots').notes).toEqual([]);
    expect(outcome({ other: 'hidesell', affixRules: ['skills2'] }, 'other').notes).toEqual([]);
    expect(outcome({ boots: 'pick', affixRules: ['frw30'] }, 'boots').notes).toEqual([]);
    expect(outcome({ other: 'keep', affixRules: ['skills2'] }, 'other').notes).toEqual([]);
  });

  test('outcome notes name ROLL MIN and ETHEREAL UPGRADE on collected and runeword at BETTER ONLY', () => {
    const collected = outcome({ collected: 'better', rollMin: 90, ethUpgrade: true }, 'collected');
    expect(collected.notes).toEqual([
      'BETTER ONLY also keeps a twin at 90% or better',
      'BETTER ONLY also keeps an ethereal twin when the copy you kept is not ethereal',
    ]);
    expect(outcomeLines(collected)).toEqual([
      'Uniques and set items you have: a copy that rolls higher than yours picked up, the rest sold',
      'BETTER ONLY also keeps a twin at 90% or better',
      'BETTER ONLY also keeps an ethereal twin when the copy you kept is not ethereal',
    ]);
    expect(outcome({ runeword: 'better', rollMin: 80 }, 'runeword').notes).toEqual(['BETTER ONLY also keeps a twin at 80% or better']);
    expect(outcome({ runeword: 'better', ethUpgrade: true }, 'runeword').notes).toEqual(['BETTER ONLY also keeps an ethereal twin when the copy you kept is not ethereal']);
    expect(outcome({ collected: 'sell', rollMin: 90, ethUpgrade: true }, 'collected').notes).toEqual([]);
  });
});

/** The panel over a stub surface: labels, drawn text and the filter it sets. */
async function filterPanel(start: LootFilter) {
  vi.stubGlobal('window', globalThis);
  const { lootFilterScreen } = await import('../src/game/frontend/lootFilterScreen.ts');
  const targets: { label: string; x: number; y: number; width: number; height: number }[] = [];
  const drawn: string[] = [];
  const surface = {
    view: { portrait: false, x: 0, y: 0, width: 800, height: 600, scale: 1, top: 0, bottom: 600 },
    text: (text: string) => {
      drawn.push(text);
      return { width: text.length * 8, height: 16 };
    },
    printFit: () => {},
    picture: () => {},
    color: (name: string) => name,
    target: (label: string, x: number, y: number, width: number, height: number) => targets.push({ label, x, y, width, height }),
    show: vi.fn(),
  };
  const g = { drawImage: () => {}, fillRect: () => {}, fillStyle: '' } as unknown as CanvasRenderingContext2D;
  let filter = start;
  const c = { surface, manifest: {}, lootFilter: { get: () => filter, set: (next: LootFilter) => (filter = next) } } as unknown as Context;
  const screen = lootFilterScreen(c, vi.fn(), true);
  const draw = () => {
    targets.length = 0;
    drawn.length = 0;
    screen.draw(g, 0);
  };
  draw();
  const at = (label: string) => {
    const t = targets.find((t) => t.label === label);
    if (!t) throw new Error(`no ${label} in ${targets.map((t) => t.label).join(', ')}`);
    return [t.x + t.width / 2, t.y + t.height / 2] as const;
  };
  const click = (label: string) => {
    screen.pointerMove!(...at(label), 0);
    draw();
    screen.pointerDown!(...at(label), 0);
    draw();
  };
  const key = (code: string) => {
    screen.key!({ code } as KeyboardEvent, 0);
    draw();
  };
  return { screen, filter: () => filter, drawn, draw, click, key, targets };
}

describe('the panel: profile marks, export limit, hint and arrows (QoL #13)', () => {
  test('loading a built-in or saved profile keeps the current Uniques-tab marks unless the profile has its own', async () => {
    saveLootProfile(0, 'Farm', { magic: 'sell' });
    saveLootProfile(1, 'Own', { magic: 'hide', keepAll: ['Nagelring'] });
    saveLootProfile(2, 'Sell', { magic: 'hide', sellAll: ['Shako', 'Other'] });
    const marks: LootFilter = { keepAll: ['Shako'], sellAll: ['Gnasher'], magic: 'pick' };
    const p = await filterPanel(marks);
    p.click('PROFILES & SHARE');
    p.click('Leveling');
    expect(p.filter().affixRules).toEqual(['skills2', 'fcr20', 'frw30', 'allRes10', 'mf30']);
    expect(p.filter().ethUpgrade).toBe(true);
    expect(p.filter().keepAll).toEqual(['Shako']);
    expect(p.filter().sellAll).toEqual(['Gnasher']);
    p.click('Farm');
    expect(p.filter()).toEqual({ magic: 'sell', keepAll: ['Shako'], sellAll: ['Gnasher'] });
    p.click('Own');
    expect(p.filter()).toEqual({ magic: 'hide', keepAll: ['Nagelring'], sellAll: ['Gnasher'] });
    p.click('Sell');
    expect(p.filter()).toEqual({ magic: 'hide', keepAll: ['Nagelring'], sellAll: ['Other', 'Shako'] });
  });

  test('ETHEREAL UPGRADE hint names BETTER ONLY', async () => {
    const p = await filterPanel({});
    p.click('AFFIX & ROLL RULES');
    p.click('ETHEREAL UPGRADE');
    expect(p.drawn).toContain('At BETTER ONLY, keeps an ethereal twin when the copy you kept is not ethereal');
  });

  test('COPY FILTER CODE refuses an oversized filter and shows why', async () => {
    const huge: LootFilter = { keepAll: Array.from({ length: 2000 }, (_, i) => `Unique ${String(i).padStart(4, '0')} ${'x'.repeat(30)}`) };
    const p = await filterPanel(huge);
    p.click('PROFILES & SHARE');
    p.click('COPY FILTER CODE');
    expect(p.drawn).toContain(FILTER_CODE_ERRORS.tooLongExport);
  });

  test('left and right cycle only rows with settings, never COPY, IMPORT, ready profiles or slots', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    saveLootProfile(0, 'Farm', { magic: 'sell' });
    const p = await filterPanel({ boots: 'sell' });
    p.click('PROFILES & SHARE');
    // Ready row (OFF chosen): arrows do not load it.
    p.key('ArrowRight');
    p.key('ArrowLeft');
    expect(p.filter()).toEqual({ boots: 'sell' });
    // Slot 0 (nine ready rows down): arrows do not load it.
    for (let i = 0; i < 9; i++) p.key('ArrowDown');
    p.key('ArrowRight');
    p.key('ArrowLeft');
    expect(p.filter()).toEqual({ boots: 'sell' });
    // COPY (four rows down): arrows do not copy.
    for (let i = 0; i < 4; i++) p.key('ArrowDown');
    p.key('ArrowRight');
    p.key('ArrowLeft');
    expect(writeText).not.toHaveBeenCalled();
    expect(p.drawn.filter((text) => text === 'COPIED')).toHaveLength(1);
    // IMPORT (one row down): arrows do not open its overlay.
    p.key('ArrowDown');
    const createElement = vi.fn(() => {
      throw new Error('arrow opened import');
    });
    vi.stubGlobal('document', { body: { append: vi.fn() }, createElement });
    p.key('ArrowRight');
    p.key('ArrowLeft');
    expect(createElement).not.toHaveBeenCalled();
    expect(() => p.draw()).not.toThrow();
  });

  test('the picker lists all nine ready profiles, marks the active one ACTIVE, and keeps Uniques-tab marks', async () => {
    const terror = BUILTIN_LOOT_PROFILES.find((profile) => profile.name === 'Terror Farm')!;
    const p = await filterPanel({ ...terror.filter, keepAll: ['Shako'], sellAll: ['Gnasher'] });
    expect(p.drawn).toContain('Terror Farm');
    p.click('PROFILES & SHARE');
    for (const profile of [...LOOT_PRESETS, ...BUILTIN_LOOT_PROFILES]) {
      expect(p.targets.some((t) => t.label === profile.name), profile.name).toBe(true);
    }
    expect(p.drawn).toContain('ACTIVE');
    expect(p.drawn).toContain('LOAD');
    p.click('Leveling');
    expect(activeLootProfile(p.filter())?.name).toBe('Leveling');
    expect(p.filter().keepAll).toEqual(['Shako']);
    expect(p.filter().sellAll).toEqual(['Gnasher']);
  });

  test('HOW IT DECIDES lists the five priority stages, shows each sentence, and returns to the main page', async () => {
    const { HOW_NAME, PRIORITY_ROWS } = await import('../src/game/frontend/lootFilterScreen.ts');
    const p = await filterPanel({});
    p.click(HOW_NAME);
    expect(p.targets.filter((t) => !t.label.includes(': ')).map((t) => t.label)).toEqual([...PRIORITY_ROWS.map((row) => row.label), 'PREVIOUS MENU']);
    for (const row of PRIORITY_ROWS) {
      p.click(row.label);
      expect(p.filter()).toEqual({});
      expect(p.drawn).toContain(row.text);
    }
    p.click('PREVIOUS MENU');
    expect(p.targets.some((t) => t.label === HOW_NAME)).toBe(true);
  });

  test('left and right still cycle a rule, affix rule, roll and eth upgrade', async () => {
    const rule = await filterPanel({});
    rule.click('MAGIC ITEMS');
    rule.click('MAGIC ITEMS');
    // MAGIC ITEMS chosen now; arrows step it either way.
    const before = rule.filter();
    rule.key('ArrowRight');
    expect(rule.filter()).not.toEqual(before);
    rule.key('ArrowLeft');
    expect(rule.filter()).toEqual(before);
    const affix = await filterPanel({});
    affix.click('AFFIX & ROLL RULES');
    affix.key('ArrowRight');
    expect(affix.filter()).toEqual({ affixRules: ['skills2'] });
    affix.key('ArrowLeft');
    expect(affix.filter()).toEqual({});
    for (let i = 0; i < 8; i++) affix.key('ArrowDown');
    affix.key('ArrowRight');
    expect(affix.filter().rollMin).toBe(75);
    affix.key('ArrowLeft');
    expect(affix.filter().rollMin).toBeUndefined();
    affix.key('ArrowDown');
    affix.key('ArrowRight');
    expect(affix.filter().ethUpgrade).toBe(true);
    affix.key('ArrowLeft');
    expect(affix.filter().ethUpgrade).toBeUndefined();
  });
});

describe('ready loot profiles and active matching', () => {
  test('READY_LOOT_PROFILES is the six presets then the three built-ins, and each matches itself', () => {
    expect(READY_LOOT_PROFILES.map((profile) => profile.name)).toEqual([
      ...LOOT_PRESETS.map((profile) => profile.name),
      ...BUILTIN_LOOT_PROFILES.map((profile) => profile.name),
    ]);
    for (const profile of READY_LOOT_PROFILES) {
      expect(profile.hint.length, profile.name).toBeGreaterThan(0);
      expect(activeLootProfile(profile.filter)?.name, profile.name).toBe(profile.name);
    }
  });

  test('activeLootProfile ignores Uniques-tab KEEP/SELL marks and treats extra settings as CUSTOM', () => {
    const leveling = BUILTIN_LOOT_PROFILES.find((profile) => profile.name === 'Leveling')!;
    expect(activeLootProfile({ ...leveling.filter, keepAll: ['Shako'], sellAll: ['Gnasher'] })?.name).toBe('Leveling');
    expect(activeLootProfile({ magic: 'sell', gloves: 'keep' })).toBeNull();
    expect(activeLootProfile({ ...leveling.filter, affixRules: ['skills2'] })).toBeNull();
    const { ethUpgrade: _ethUpgrade, ...withoutEthUpgrade } = leveling.filter;
    expect(activeLootProfile(withoutEthUpgrade)).toBeNull();
    expect(activeLootProfile({ ...leveling.filter, chaseJewels: false })).toBeNull();
    expect(activeLootProfile({ ...leveling.filter, rollMin: 90 })).toBeNull();
    expect(activeLootProfile({ ...leveling.filter, ethOnly: { collected: true } })).toBeNull();
  });
});

test('lootFilter.ts and lootProfiles.ts take no runtime import from items.ts or itemStats.ts (QoL #13)', () => {
  for (const file of ['lootFilter.ts', 'lootProfiles.ts']) {
    const source = readFileSync(fileURLToPath(new URL(`../src/game/${file}`, import.meta.url)), 'utf8');
    const imports = source.split('\n').filter((line) => /^\s*import\b/.test(line));
    expect(imports.length, file).toBeGreaterThan(0);
    for (const line of imports) {
      if (!/items\.ts|itemStats\.ts/.test(line)) continue;
      expect(file, line).toBe('lootFilter.ts');
      expect(line.trimStart().startsWith('import type '), line).toBe(true);
    }
  }
});
