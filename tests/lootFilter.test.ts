// HOR-1641: the LOOT FILTER, on top of AUTO SELL (HOR-1265). Each line (magic, rare, not for my class, each kind of
// gear, charms) picks up, keeps, hides or sells what it names, KEEP winning and otherwise the strictest line (HOR-3153),
// CHARMS at KEEP until set; a unique or a set item only by IN MY
// COLLECTION, and only one already kept in the Uniques tab (HOR-3090, HOR-3143), at its BETTER ONLY only a twin rolling
// higher than the kept copy (HOR-3339); never a quest item (the Codex too),
// Wirt's Leg or gear the hero dropped herself. HIDE leaves it on the floor unnamed, SELL sends it to Charsi for her price, its gold the
// run's and the item on her Buy Back page. Its presets, its panel, its Korean; kept on the save, each its own, a save
// code carrying it, and an AUTO SELL setting from before it read as its SELL lines. A burst of sales is one line.
import { Container, Sprite, Texture } from 'pixi.js';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { SALE_BURST_MS, SALE_SOUND_MS, SaleTally } from '../src/game/autoSell.ts';
import { optionRows } from '../src/game/frontend/optionRows.ts';
import type { Context } from '../src/game/frontend/screens.ts';
import { CARRY_ONE, ESSENCE, makeEssence, makeSetItem, makeUnique, sellPrice, TERROR_ESSENCE, setItemList, suitsClass, uniqueList, wirtsLeg, type GearType, type Item, type ItemRarity } from '../src/game/items.ts';
import ko from '../src/game/lang/ko.json';
import { untranslated } from '../src/game/lang/coverage.ts';
import { useItemStats, type ItemStat, type ItemStatData } from '../src/game/itemStats.ts';
import { Translator } from '../src/game/lang/translate.ts';
import {
  ACTION_NAMES,
  ALWAYS_PICKED,
  CODEX_BASE,
  ETH_ONLY_NAMES,
  filtering,
  fromAutoSell,
  outcome,
  outcomeLines,
  OUTCOME_VERBS,
  lineActions,
  LOOT_ACTIONS,
  LOOT_FILTER_HINT,
  LOOT_PRESETS,
  LOOT_RULES,
  lootAction,
  presetName,
  readLootFilter,
  ruleAction,
  RULE_NAMES,
  stepPreset,
  stepRule,
  withRule,
  type LineAction,
  type LootFilter,
  type LootRule, filterKeeps } from '../src/game/lootFilter.ts';
import { charsiPays, loadSave, readSaveCode, saveCode, sellTo, soldItems, soldOff, type Save } from '../src/game/meta.ts';
import { pickupMark } from '../src/game/automap.ts';
import { FLOOR_CAPS, floorItemAt, layItem, refilterFloor, updatePickups } from '../src/game/pickups.ts';
import { BASE_SPEED, newPlayer } from '../src/game/player.ts';
import { codexItem, QUEST_ITEMS, questItem, standardItem } from '../src/game/questItems.ts';
import { KEY_CODES, ORGAN_CODES, pandemoniumItem } from '../src/game/pandemonium.ts';
import { betterTwin, betterTwins, keepsTwin, keepUnique, keptOne, rollsBetter, swapTwin } from '../src/game/uniquesTab.ts';
import type { HeroView } from '../src/game/heroView.ts';
import type { World } from '../src/game/types.ts';

// A floor label draws its text on a canvas, which Node hasn't got (floorPickup.test.ts).
vi.mock('../src/game/worldText.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/game/worldText.ts')>()),
  itemLabel: (text: string) => {
    const label = new Sprite(Texture.WHITE);
    label.anchor.set(0.5, 1);
    label.setSize(text.length * 7, 17);
    return label;
  },
  // The keys' and organs' red names (HOR-6490, pickups.ts redOnFloor).
  worldLabel: (text: string) => {
    const label = new Sprite(Texture.WHITE);
    label.anchor.set(0.5, 1);
    label.setSize(text.length * 7, 17);
    return label;
  },
}));

// Worn gear's kinds; a charm (HOR-1367) goes by its own line alone (below).
const BASES: Record<Exclude<GearType, 'charm' | 'jewel' | 'essence'>, string> = {
  weapon: 'Short Sword',
  shield: 'Buckler',
  quiver: 'Arrows',
  head: 'Cap',
  body: 'Quilted Armor',
  gloves: 'Leather Gloves',
  belt: 'Sash',
  boots: 'Heavy Boots',
  ring: 'Ring',
  amulet: 'Amulet',
};
const gear = (rarity: ItemRarity, type: Exclude<GearType, 'essence'> = 'boots', name = `${rarity} ${type}`, base = type === 'charm' ? 'Grand Charm' : type === 'jewel' ? 'Jewel' : BASES[type]): Item => ({ id: name, base, type, rarity, name, level: 30, mods: [] });
const KINDS = Object.keys(BASES) as Exclude<GearType, 'charm' | 'jewel' | 'essence'>[];
/** A filter that takes everything it can off the floor: every line at `action`. */
const all = (action: Exclude<LineAction, 'pick'>): LootFilter => Object.fromEntries(LOOT_RULES.map((rule) => [rule, action]));

describe('what the filter does with a drop (lootAction)', () => {
  test('off, everything is picked up', () => {
    for (const rarity of ['magic', 'rare', 'unique'] as const) for (const own of [true, false]) expect(lootAction({}, gear(rarity), own)).toBe('pick');
    expect(lootAction({}, gear('magic', 'charm'), false)).toBe('pick');
  });

  test('a rarity line names every kind of that rarity, and nothing of the other', () => {
    for (const action of ['hide', 'sell'] as const) {
      for (const type of KINDS) {
        expect(lootAction({ magic: action }, gear('magic', type), true), type).toBe(action);
        expect(lootAction({ magic: action }, gear('rare', type), true), type).toBe('pick');
        expect(lootAction({ rare: action }, gear('rare', type), true), type).toBe(action);
        expect(lootAction({ rare: action }, gear('magic', type), true), type).toBe('pick');
      }
    }
  });

  test('a kind line names magic and rare gear of that kind, and no other kind', () => {
    for (const action of ['hide', 'sell'] as const) {
      for (const kind of KINDS) {
        for (const type of KINDS) {
          for (const rarity of ['magic', 'rare'] as const) expect(lootAction({ [kind]: action }, gear(rarity, type), true), `${kind} ${type}`).toBe(type === kind ? action : 'pick');
        }
      }
    }
  });

  test("NOT FOR MY CLASS names what isn't the hero's class's, by suitsClass", () => {
    const orb = gear('rare', 'weapon', 'Eagle Orb', 'Eagle Orb');
    expect(suitsClass(orb, 'paladin')).toBe(false);
    expect(suitsClass(orb, 'sorceress')).toBe(true);
    expect(lootAction({ other: 'sell' }, orb, suitsClass(orb, 'paladin'))).toBe('sell');
    expect(lootAction({ other: 'sell' }, orb, suitsClass(orb, 'sorceress'))).toBe('pick');
    expect(lootAction({ other: 'hide' }, gear('magic'), false)).toBe('hide');
  });

  test('where two lines name a drop, the strictest wins: HIDDEN over SELL over PICK UP', () => {
    expect(lootAction({ magic: 'sell', boots: 'hide' }, gear('magic'), true)).toBe('hide');
    expect(lootAction({ magic: 'hide', boots: 'sell' }, gear('magic'), true)).toBe('hide');
    expect(lootAction({ rare: 'sell', other: 'hide' }, gear('rare'), false)).toBe('hide');
    expect(lootAction({ boots: 'sell', other: 'sell' }, gear('rare'), false)).toBe('sell');
    // A line at PICK UP never takes back another's SELL.
    expect(lootAction({ other: 'sell' }, gear('rare'), false)).toBe('sell');
  });

  test('HIDE AND SELL ranks with SELL: over SELL and PICK UP, under HIDDEN and KEEP (HOR-6683)', () => {
    expect(lootAction({ magic: 'hidesell' }, gear('magic'), true)).toBe('hidesell');
    expect(lootAction({ magic: 'sell', boots: 'hidesell' }, gear('magic'), true)).toBe('hidesell');
    expect(lootAction({ magic: 'hidesell', boots: 'sell' }, gear('magic'), true)).toBe('hidesell');
    expect(lootAction({ magic: 'hidesell', boots: 'hide' }, gear('magic'), true)).toBe('hide');
    expect(lootAction({ rare: 'hidesell', amulet: 'keep' }, gear('rare', 'amulet'), true)).toBe('pick');
    expect(lootAction({ rare: 'hidesell' }, gear('rare', 'amulet'), true)).toBe('hidesell');
    // A magic charm only past CHARMS's KEEP, as SELL.
    expect(lootAction({ magic: 'hidesell' }, gear('magic', 'charm'), true)).toBe('pick');
    expect(lootAction({ magic: 'hidesell', charm: 'pick' }, gear('magic', 'charm'), true)).toBe('hidesell');
    expect(filtering({ ring: 'hidesell' })).toBe(true);
    expect(ACTION_NAMES.hidesell).toBe('HIDE AND SELL');
    // Every line has it, IN MY COLLECTION's and RUNEWORDS' before BETTER ONLY, the Codex's last.
    for (const rule of LOOT_RULES) expect(lineActions(rule), rule).toContain('hidesell');
    expect(lineActions('collected').slice(-2)).toEqual(['hidesell', 'better']);
  });

  test('KEEP picks up what it names over any HIDDEN or SELL, on every pair of lines naming a drop (HOR-3153)', () => {
    for (const rarity of ['magic', 'rare'] as const) {
      for (const type of [...KINDS, 'charm'] as const) {
        if (type === 'charm' && rarity === 'rare') continue;
        for (const own of [true, false]) {
          const naming: LootRule[] = own ? [rarity, type] : [rarity, type, 'other'];
          for (const kept of naming) {
            for (const other of naming.filter((rule) => rule !== kept)) {
              for (const action of ['hide', 'sell', 'hidesell'] as const) {
                // Every other line at PICK UP, CHARMS too.
                const filter = { charm: 'pick', [kept]: 'keep', [other]: action } as LootFilter;
                expect(lootAction(filter, gear(rarity, type), own), `${kept} KEEP, ${other} ${action}, ${rarity} ${type}`).toBe('pick');
                // Without the KEEP, the other line has its way.
                expect(lootAction(withRule(filter, kept, 'pick'), gear(rarity, type), own), `${other} ${action}, ${rarity} ${type}`).toBe(action);
              }
            }
          }
        }
      }
    }
    // A KEEP alone picks up as PICK UP does.
    for (const rule of LOOT_RULES) expect(lootAction({ [rule]: 'keep' }, gear('rare', 'amulet'), false)).toBe('pick');
  });

  test('RARE ITEMS at SELL with AMULETS at KEEP keeps rare amulets and sells every other rare', () => {
    const filter: LootFilter = { rare: 'sell', amulet: 'keep' };
    for (const own of [true, false]) {
      expect(lootAction(filter, gear('rare', 'amulet'), own)).toBe('pick');
      for (const type of KINDS.filter((kind) => kind !== 'amulet')) expect(lootAction(filter, gear('rare', type), own), type).toBe('sell');
      // Magic amulets aren't RARE ITEMS'.
      expect(lootAction(filter, gear('magic', 'amulet'), own)).toBe('pick');
    }
  });

  test('a magic charm goes by the same rule, CHARMS at KEEP until set: MAGIC ITEMS at SELL sells it only with CHARMS at PICK UP (HOR-1367)', () => {
    const charm = gear('magic', 'charm');
    expect(ruleAction({}, 'charm')).toBe('keep');
    expect(lootAction({ magic: 'sell', other: 'sell', ring: 'hide' }, charm, false)).toBe('pick');
    expect(lootAction({ magic: 'sell', charm: 'pick' }, charm, true)).toBe('sell');
    expect(lootAction({ magic: 'hide', charm: 'pick' }, charm, true)).toBe('hide');
    expect(lootAction({ other: 'sell', charm: 'pick' }, charm, false)).toBe('sell');
    expect(lootAction({ other: 'sell', charm: 'pick' }, charm, true)).toBe('pick');
    for (const action of ['hide', 'sell'] as const) expect(lootAction({ charm: action }, charm, true)).toBe(action);
    // Gheed's Fortune is a unique: always picked up.
    expect(lootAction(all('sell'), gear('unique', 'charm', "Gheed's Fortune"), true)).toBe('pick');
    expect(lootAction({ ...all('sell'), charm: 'pick' }, gear('unique', 'charm', "Gheed's Fortune"), true)).toBe('pick');
    // The line is the save's, read back.
    expect(readLootFilter({ charm: 'sell' })).toEqual({ charm: 'sell' });
    expect(readLootFilter({ charm: 'pick' })).toEqual({ charm: 'pick' });
  });

  test('the panel says it in red on QUIVERS and NOT FOR MY CLASS where NOT FOR MY CLASS hides or sells quivers over it, and not at KEEP (HOR-6928, HOR-9429)', () => {
    // A Paladin's quiver: not her class's (only the Amazon wields a bow or a crossbow).
    const quiver = gear('magic', 'quiver');
    for (const quiverAt of LOOT_ACTIONS) {
      for (const otherAt of LOOT_ACTIONS) {
        const filter = { quiver: quiverAt, other: otherAt } as LootFilter;
        // Red exactly where NOT FOR MY CLASS hides or sells a quiver that QUIVERS alone wouldn't.
        const quiversAlone = quiverAt === 'keep' ? 'pick' : quiverAt;
        const done = lootAction(filter, quiver, false);
        const over = done !== quiversAlone && done !== 'pick';
        expect(outcome(filter, 'quiver').warn, `QUIVERS ${quiverAt}, NOT FOR MY CLASS ${otherAt}`).toBe(over);
        // And the QUIVERS line's sentence says what NOT FOR MY CLASS does to them.
        if (over) expect(outcome(filter, 'quiver').except).toContainEqual({ rule: 'other', does: done });
      }
    }
    // The report: QUIVERS at PICK UP, NOT FOR MY CLASS at SELL, said on NOT FOR MY CLASS too.
    expect(outcome({ other: 'sell' }, 'other').also).toContain('quiver');
    expect(outcomeLines(outcome({ other: 'sell' }, 'quiver'))).toEqual(['Magic and rare quivers: picked up, except NOT FOR MY CLASS (sold)']);
    expect(outcome({ other: 'sell', quiver: 'keep' }, 'other').warn).toBe(false);
  });

  test("the panel says it in red on CHARMS and MAGIC ITEMS where MAGIC ITEMS hides or sells magic charms over CHARMS, and not at KEEP or once MAGIC ITEMS picks up (HOR-4878, HOR-9429)", () => {
    const charm = gear('magic', 'charm');
    for (const charmAt of LOOT_ACTIONS) {
      for (const magicAt of LOOT_ACTIONS) {
        const filter = { magic: magicAt, charm: charmAt } as LootFilter;
        // Red exactly where MAGIC ITEMS hides or sells a magic charm that CHARMS alone wouldn't, on both lines.
        const charmsAlone = charmAt === 'keep' ? 'pick' : charmAt;
        const done = lootAction(filter, charm, true);
        const over = done !== charmsAlone && done !== 'pick';
        expect(outcome(filter, 'charm').warn, `CHARMS ${charmAt}, MAGIC ITEMS ${magicAt}`).toBe(over);
        expect(outcome(filter, 'magic').also.includes('charm'), `CHARMS ${charmAt}, MAGIC ITEMS ${magicAt}`).toBe(over);
        if (charmAt === 'keep' || magicAt === 'pick' || magicAt === 'keep') expect(over).toBe(false);
      }
    }
    // CHARMS at KEEP by default: SELL MAGIC and every other preset keep charms, so none is red.
    for (const preset of LOOT_PRESETS) expect(outcome(preset.filter, 'charm').warn, preset.name).toBe(false);
    // Said in Korean too.
    const korean = new Translator([ko as Record<string, string>]);
    for (const filter of [{ magic: 'sell', charm: 'pick' }, { magic: 'hide', charm: 'pick' }, { magic: 'hidesell', charm: 'pick' }] as LootFilter[]) {
      for (const rule of ['charm', 'magic'] as const) for (const text of outcomeLines(outcome(filter, rule), (english) => korean.translate(english))) expect(text).not.toMatch(/[A-Za-z]/);
    }
  });

  test("never a unique, Wirt's Leg or a quest item, whatever the lines say", () => {
    for (const action of ['keep', 'hide', 'sell'] as const) {
      for (const own of [true, false]) {
        for (const type of KINDS) expect(lootAction(all(action), gear('unique', type), own)).toBe('pick');
        expect(lootAction(all(action), wirtsLeg(), own)).toBe('pick');
        expect(lootAction(all(action), questItem('N4'), own)).toBe('pick');
        // A quest item is kept by its type, not only its rarity.
        expect(lootAction(all(action), { ...questItem('N4'), rarity: 'magic' }, own)).toBe('pick');
      }
    }
  });
});

describe('uniques and set items already kept in the Uniques tab (HOR-3090)', () => {
  const unique = (name: string) => makeUnique(uniqueList().find((u) => u.name === name)!, 60, 80);
  const setItem = (name: string) => makeSetItem(setItemList().find((s) => s.name === name)!, 60, 80);
  const shako = () => unique('Harlequin Crest');
  const lidless = () => setItem("Tal Rasha's Lidless Eye");
  /** A save whose Uniques tab keeps `items`. */
  const saveKeeping = (...items: Item[]) => {
    const save = {} as Save;
    for (const item of items) expect(keepUnique(save, item)).toBe(null);
    return save;
  };

  test('IN MY COLLECTION picks up, hides or sells a twin of a kept unique or set item, as it says; off by default', () => {
    const save = saveKeeping(shako(), lidless());
    const twins = [shako(), lidless()];
    for (const twin of twins) expect(keptOne(save, twin), twin.name).toBe(true);
    for (const action of LOOT_ACTIONS) {
      for (const own of [true, false]) {
        for (const twin of twins) expect(lootAction(withRule({}, 'collected', action), twin, own, keptOne(save, twin)), `${twin.name} ${action}`).toBe(action === 'keep' ? 'pick' : action);
        // No other line touches them.
        const others = Object.fromEntries(LOOT_RULES.filter((r) => r !== 'collected').map((r) => [r, action === 'pick' ? 'sell' : action]));
        for (const twin of twins) expect(lootAction(others, twin, own, true)).toBe('pick');
      }
    }
    for (const preset of LOOT_PRESETS) expect(preset.filter.collected, preset.name).toBeUndefined();
    expect(lootAction({}, shako(), true, true)).toBe('pick');
    expect(readLootFilter({ collected: 'sell' })).toEqual({ collected: 'sell' });
  });

  // HOR-3153: no other line names a unique or a set item, so a KEEP set for rares (AMULETS for rare amulets, RARE ITEMS,
  // NOT FOR MY CLASS) never brings back the twins a collector sells or hides.
  test("another line's KEEP never takes back IN MY COLLECTION's HIDDEN or SELL", () => {
    const amulet = unique('The Mahim-Oak Curio');
    const save = saveKeeping(shako(), lidless(), amulet);
    for (const action of ['hide', 'sell'] as const) {
      for (const own of [true, false]) {
        for (const twin of [shako(), lidless(), unique('The Mahim-Oak Curio')]) {
          const filter: LootFilter = { ...all('keep'), collected: action };
          expect(lootAction(filter, twin, own, keptOne(save, twin)), `${twin.name} ${action}`).toBe(action);
        }
      }
    }
  });

  test('IN MY COLLECTION never hides or sells a unique or set item the collection lacks, whichever it says', () => {
    const save = saveKeeping(unique('Nagelring'));
    for (const action of LOOT_ACTIONS) {
      for (const item of [shako(), lidless()]) {
        expect(keptOne(save, item), item.name).toBe(false);
        expect(lootAction(withRule({}, 'collected', action), item, true, keptOne(save, item)), `${item.name} ${action}`).toBe('pick');
      }
    }
  });

  test("an old save's filter loads with IN MY COLLECTION at PICK UP: batch/next's KEPT UNIQUES and KEPT SET ITEMS are dropped", () => {
    expect(readLootFilter({ magic: 'sell' })).toEqual({ magic: 'sell' });
    expect(readLootFilter({ magic: 'sell', keptUnique: 'sell', keptSet: 'hide' })).toEqual({ magic: 'sell' });
    expect(readLootFilter({ keptUnique: 'sell', keptSet: 'hide' })).toBeUndefined();
  });

  test("never one not yet kept, whatever the lines say: a unique, a set item, Wirt's Leg, a quest item or the Codex", () => {
    const save = saveKeeping(unique('Nagelring'), setItem("Tal Rasha's Adjudication"));
    // The tab never takes Wirt's Leg, so it never counts as kept.
    expect(keepUnique(save, wirtsLeg())).toBe(false);
    for (const action of ['hide', 'sell'] as const) {
      // Every line but HORADRIC CODEX, which names the Codex alone (HOR-4323, below).
      const others = withRule(all(action), 'codex', 'pick');
      for (const own of [true, false]) {
        for (const item of [shako(), lidless(), wirtsLeg(), questItem('N4'), codexItem(), { ...codexItem(), rarity: 'unique' as const }]) {
          expect(keptOne(save, item), item.name).toBe(false);
          expect(lootAction(others, item, own, keptOne(save, item)), item.name).toBe('pick');
        }
        // A quest item or the Codex, even said to be kept.
        expect(lootAction(others, codexItem(), own, true)).toBe('pick');
        expect(lootAction(others, { ...codexItem(), rarity: 'unique' }, own, true)).toBe('pick');
        expect(lootAction(all(action), questItem('N4'), own, true)).toBe('pick');
      }
    }
  });

  test("a unique on another base, or another rarity by a kept one's name, is no twin", () => {
    const save = saveKeeping(shako());
    expect(keptOne(save, { ...shako(), base: 'Cap' })).toBe(false);
    expect(keptOne(save, { ...shako(), rarity: 'set' })).toBe(false);
    expect(keptOne(save, { ...shako(), rarity: 'rare' })).toBe(false);
    expect(keptOne({}, shako())).toBe(false);
  });
});

// HOR-3339: IN MY COLLECTION's fifth action. A twin that rolls higher than the kept copy on one ranged stat (its
// unique's or set item's row rolls it in a range), or on an armour's defense, is picked up; every other twin is sold,
// one with no ranges too. KEEP still picks up every twin.
describe("IN MY COLLECTION's BETTER ONLY (HOR-3339)", () => {
  const prop = (stat: string, min: number, max = min) => ({ stats: [{ stat, func: 1 }], min, max });
  // The rows the twins roll by: Nagelring's two ranges, The Stone of Jordan's and Harlequin Crest's none, the Lidless Eye's one.
  const TABLES = {
    uniques: {
      Nagelring: { level: 7, props: [prop('item_magicbonus', 15, 30), prop('tohit', 50, 75), prop('item_attackertakesdamage', 3)] },
      'The Stone of Jordan': { level: 29, props: [prop('item_allskills', 1), prop('item_maxmana_percent', 25)] },
      'Harlequin Crest': { level: 62, props: [prop('item_allskills', 2), prop('item_magicbonus', 50)] },
      // HOR-4639: a proc whose level the item level gives (max 0), and a func-17 line with no par.
      Hellslayer: { level: 71, props: [{ stats: [{ stat: 'item_skillonattack', func: 11 }], min: 4, max: 0, par: 47 }, prop('item_strength', 25)] },
      'Blade of Ali Baba': { level: 35, props: [{ stats: [{ stat: 'item_find_gold_perlevel', func: 17 }], min: 10, max: 20 }, prop('item_dexterity', 15)] },
    },
    setItems: { "Tal Rasha's Lidless Eye": { level: 65, props: [prop('item_fastercastrate', 20), prop('passive_fire_mastery', 10, 15)] } },
    stats: {},
    groups: {},
    skills: {},
    classes: [],
    bases: {},
    strings: {},
  } as unknown as ItemStatData;
  afterEach(() => useItemStats(null));

  const stat = (name: string, value: number): ItemStat => ({ stat: name, value });
  /** `name`'s unique (or set item), rolled `stats`, and `defense` for armour. */
  const twin = (name: string, stats: ItemStat[], defense?: number): Item => {
    const set = setItemList().find((s) => s.name === name);
    const item = set ? makeSetItem(set, 60, 80) : makeUnique(uniqueList().find((u) => u.name === name)!, 60, 80);
    return { ...item, stats, ...(defense !== undefined ? { defense } : { defense: undefined }) };
  };
  const nagel = (mf: number, ar: number) => twin('Nagelring', [stat('item_magicbonus', mf), stat('tohit', ar), stat('item_attackertakesdamage', 3)]);
  /** What `filter` does with `item` walked onto, `save`'s tab keeping `kept`: Game.loot's lootAction. */
  const looted = (filter: LootFilter, kept: Item, item: Item) => {
    const save = {} as Save;
    expect(keepUnique(save, kept)).toBe(null);
    return lootAction(filter, item, true, keptOne(save, item), keepsTwin(save, item));
  };
  const BETTER: LootFilter = { collected: 'better' };

  test('a twin that rolls lower or the same on every ranged stat is sold', () => {
    useItemStats(TABLES);
    expect(looted(BETTER, nagel(25, 70), nagel(20, 60))).toBe('sell');
    expect(looted(BETTER, nagel(25, 70), nagel(25, 70))).toBe('sell');
  });

  test('a twin that rolls higher on one ranged stat and lower on none is picked up (HOR-7120)', () => {
    useItemStats(TABLES);
    expect(looted(BETTER, nagel(25, 70), nagel(26, 70))).toBe('pick');
    expect(looted(BETTER, nagel(25, 70), nagel(25, 71))).toBe('pick');
    expect(looted(BETTER, nagel(25, 70), nagel(30, 75))).toBe('pick');
    // Higher on one and lower on another is sold: "90% worse but one property better" (HOR-7120).
    expect(looted(BETTER, nagel(25, 70), nagel(26, 50))).toBe('sell');
    expect(looted(BETTER, nagel(25, 70), nagel(15, 71))).toBe('sell');
    // The tab's swap still takes it, higher on any one: the player weighs it there.
    const save = {} as Save;
    keepUnique(save, nagel(25, 70));
    expect(betterTwin(save, nagel(26, 50))).toBe(true);
    // A set item by its own row.
    const lidless = (mastery: number) => twin("Tal Rasha's Lidless Eye", [stat('item_fastercastrate', 20), stat('passive_fire_mastery', mastery)]);
    expect(looted(BETTER, lidless(12), lidless(14))).toBe('pick');
    expect(looted(BETTER, lidless(14), lidless(12))).toBe('sell');
    // A fixed stat higher by some other path is no roll: only the row's ranges count.
    expect(rollsBetter(nagel(25, 70), { stats: [stat('item_magicbonus', 25), stat('tohit', 70), stat('item_attackertakesdamage', 1)] })).toBe(false);
  });

  test('a twin with no roll ranges is sold, and so is every twin without the tables', () => {
    useItemStats(TABLES);
    const soj = () => twin('The Stone of Jordan', [stat('item_allskills', 1), stat('item_maxmana_percent', 25)]);
    expect(looted(BETTER, soj(), soj())).toBe('sell');
    useItemStats(null);
    expect(looted(BETTER, nagel(15, 50), nagel(30, 75))).toBe('sell');
  });

  test("an armour's defense counts: a higher one is picked up, the same or lower sold", () => {
    useItemStats(TABLES);
    const shako = (defense: number) => twin('Harlequin Crest', [stat('item_allskills', 2), stat('item_magicbonus', 50)], defense);
    expect(looted(BETTER, shako(120), shako(121))).toBe('pick');
    expect(looted(BETTER, shako(120), shako(120))).toBe('sell');
    expect(looted(BETTER, shako(120), shako(98))).toBe('sell');
  });

  test("a proc's or charge's level from item level, or a per-level line's roll, higher is picked up (HOR-4639)", () => {
    useItemStats(TABLES);
    const proc = (level: number): ItemStat => ({ stat: 'item_skillonattack', value: 4, param: 47, level });
    const hellslayer = (level: number) => twin('Hellslayer', [proc(level), stat('item_strength', 25)]);
    expect(looted(BETTER, hellslayer(14), hellslayer(16))).toBe('pick');
    expect(looted(BETTER, hellslayer(16), hellslayer(16))).toBe('sell');
    expect(looted(BETTER, hellslayer(16), hellslayer(14))).toBe('sell');
    const aliBaba = (perLevel: number) => twin('Blade of Ali Baba', [stat('item_find_gold_perlevel', perLevel), stat('item_dexterity', 15)]);
    expect(looted(BETTER, aliBaba(12), aliBaba(18))).toBe('pick');
    expect(looted(BETTER, aliBaba(18), aliBaba(18))).toBe('sell');
    expect(looted(BETTER, aliBaba(18), aliBaba(12))).toBe('sell');
  });

  test("a Hellfire Torch of another class is picked up whatever it rolled, one of the kept one's class by its rolls (HOR-7038)", () => {
    // randclassskill (func 36): the class is the line's param, rolled per copy, so two Torches are two classes' charms.
    useItemStats({ ...TABLES, uniques: { ...TABLES.uniques, 'Hellfire Torch': { level: 110, props: [{ stats: [{ stat: 'item_addclassskills', func: 36 }], min: 0, max: 6, par: 3 }, prop('item_allattrib', 10, 20), prop('item_allres', 10, 20)] } } } as ItemStatData);
    const torch = (cls: number, rolled: number): Item => ({ ...twin('Hellfire Torch', []), stats: [{ stat: 'item_addclassskills', value: 3, param: cls }, stat('item_allattrib', rolled), stat('item_allres', rolled)] });
    // What Game.loot asks for BETTER ONLY (keepsTwin), the tab keeping `kept`.
    const filtered = (kept: Item, item: Item) => {
      const save = {} as Save;
      expect(keepUnique(save, kept)).toBe(null);
      return lootAction(BETTER, item, true, keptOne(save, item), keepsTwin(save, item));
    };
    // A Barbarian's 18 kept: a lower Druid's is no worse twin, a lower Barbarian's is (keepsTwin), but since HOR-7178
    // every Torch is picked up whatever IN MY COLLECTION says (ALWAYS_PICKED).
    expect(filtered(torch(4, 18), torch(5, 12))).toBe('pick');
    expect(filtered(torch(4, 18), torch(4, 12))).toBe('pick');
    expect(filtered(torch(4, 12), torch(4, 18))).toBe('pick');
    const kept18 = {} as Save;
    keepUnique(kept18, torch(4, 18));
    expect(keepsTwin(kept18, torch(4, 12))).toBe(false);
    // The tab's swap still weighs rolls alone: a lower Torch of another class is no better one to swap in.
    const save = {} as Save;
    const kept = torch(4, 18);
    keepUnique(save, kept);
    const druid = torch(5, 12);
    expect(betterTwin(save, druid)).toBe(false);
    expect(betterTwins(save, [druid]).size).toBe(0);
    expect(swapTwin(save, druid)).toBe(null);
    expect(save.uniques).toEqual([kept]);
  });

  test('Annihilus, the Hellfire Torch and Gheed\'s Fortune are always picked up, a kept one\'s twins too, at every IN MY COLLECTION action (HOR-7178)', () => {
    useItemStats(TABLES);
    // The same three as D2's carry-one charms.
    expect([...ALWAYS_PICKED].sort()).toEqual([...CARRY_ONE].sort());
    for (const name of ALWAYS_PICKED) {
      const charm = gear('unique', 'charm', name);
      for (const action of ['hide', 'sell', 'hidesell', 'better'] as const) {
        expect(lootAction({ collected: action }, charm, true, true, false)).toBe('pick');
        expect(lootAction({ collected: action }, charm, false, true, false)).toBe('pick');
      }
    }
    // Every other kept unique's twin still goes by IN MY COLLECTION.
    expect(looted({ collected: 'sell' }, nagel(25, 70), nagel(20, 60))).toBe('sell');
    expect(looted({ collected: 'hidesell' }, nagel(25, 70), nagel(20, 60))).toBe('hidesell');
  });

  test('KEEP still picks up every twin, better or not, and HIDDEN and SELL are as they were', () => {
    useItemStats(TABLES);
    for (const item of [nagel(20, 60), nagel(30, 75)]) {
      expect(looted({ collected: 'keep' }, nagel(25, 70), item)).toBe('pick');
      expect(looted({ collected: 'sell' }, nagel(25, 70), item)).toBe('sell');
      expect(looted({ collected: 'hide' }, nagel(25, 70), item)).toBe('hide');
    }
    // One not yet kept is picked up whatever it rolls.
    expect(lootAction(BETTER, nagel(15, 50), true, keptOne({}, nagel(15, 50)), betterTwin({}, nagel(15, 50)))).toBe('pick');
  });

  test('IN MY COLLECTION alone steps on to it, after HIDE AND SELL; a save keeps it, opt-in, and no other line reads it', () => {
    expect(ruleAction(stepRule({ collected: 'hidesell' }, 'collected'), 'collected')).toBe('better');
    expect(stepRule({ collected: 'better' }, 'collected')).toEqual({});
    expect(stepRule({}, 'collected', -1)).toEqual({ collected: 'better' });
    expect(stepRule({ boots: 'hidesell' }, 'boots')).toEqual({});
    expect(ACTION_NAMES.better).toBe('BETTER ONLY');
    expect(filtering(BETTER)).toBe(true);
    expect(readLootFilter({ collected: 'better' })).toEqual({ collected: 'better' });
    expect(readLootFilter({ collected: 'better', magic: 'better', boots: 'sell' })).toEqual({ collected: 'better', boots: 'sell' });
    expect(ruleAction({}, 'collected')).toBe('pick');
    for (const preset of LOOT_PRESETS) expect(preset.filter.collected, preset.name).toBeUndefined();
  });
});

describe('its lines and presets', () => {
  test('a line steps PICK UP, KEEP, HIDDEN, SELL, HIDE AND SELL and round again, either way; PICK UP leaves it off the save', () => {
    const seen: string[] = [];
    let filter: LootFilter = {};
    for (let i = 0; i < 5; i++) {
      seen.push(ruleAction(filter, 'boots'));
      filter = stepRule(filter, 'boots');
    }
    seen.push(ruleAction(filter, 'boots'));
    expect(seen).toEqual(['pick', 'keep', 'hide', 'sell', 'hidesell', 'pick']);
    expect(filter).toEqual({});
    expect(stepRule({}, 'boots')).toEqual({ boots: 'keep' });
    expect(stepRule({}, 'boots', -1)).toEqual({ boots: 'hidesell' });
  });

  test('CHARMS starts at KEEP and steps as every line does; KEEP leaves it off the save, PICK UP is kept on it', () => {
    const seen: string[] = [];
    let filter: LootFilter = {};
    for (let i = 0; i < 5; i++) {
      seen.push(ruleAction(filter, 'charm'));
      filter = stepRule(filter, 'charm');
    }
    seen.push(ruleAction(filter, 'charm'));
    expect(seen).toEqual(['keep', 'hide', 'sell', 'hidesell', 'pick', 'keep']);
    expect(filter).toEqual({});
    expect(stepRule({}, 'charm', -1)).toEqual({ charm: 'pick' });
    expect(withRule({ charm: 'pick' }, 'charm', 'keep')).toEqual({});
  });

  test('each preset is named for itself; any other filter is CUSTOM', () => {
    expect(LOOT_PRESETS.map((preset) => preset.name)).toEqual(['OFF', 'HIDE MAGIC', 'SELL MAGIC', 'SELL MAGIC AND RARE', 'MY CLASS ONLY', 'RARES FOR MY CLASS']);
    for (const preset of LOOT_PRESETS) expect(presetName(preset.filter)).toBe(preset.name);
    expect(presetName({ boots: 'hide' })).toBe('CUSTOM');
    // CHARMS at KEEP, its default, is every preset's; set anywhere else it's CUSTOM.
    expect(presetName({ magic: 'sell', charm: 'keep' })).toBe('SELL MAGIC');
    for (const charm of ['pick', 'hide', 'sell'] as const) expect(presetName({ magic: 'sell', charm })).toBe('CUSTOM');
    expect(presetName({ magic: 'sell', amulet: 'keep' })).toBe('CUSTOM');
    for (const preset of LOOT_PRESETS) expect(ruleAction(preset.filter, 'charm'), preset.name).toBe('keep');
  });

  test('the presets do what they say', () => {
    const preset = (name: string) => LOOT_PRESETS.find((p) => p.name === name)!.filter;
    expect(lootAction(preset('HIDE MAGIC'), gear('magic'), true)).toBe('hide');
    expect(lootAction(preset('SELL MAGIC AND RARE'), gear('rare'), true)).toBe('sell');
    expect(lootAction(preset('MY CLASS ONLY'), gear('magic'), true)).toBe('pick');
    expect(lootAction(preset('MY CLASS ONLY'), gear('magic'), false)).toBe('sell');
    expect(lootAction(preset('RARES FOR MY CLASS'), gear('rare'), true)).toBe('pick');
    expect(lootAction(preset('RARES FOR MY CLASS'), gear('rare'), false)).toBe('sell');
    expect(lootAction(preset('RARES FOR MY CLASS'), gear('magic'), true)).toBe('sell');
    // Each hint says it keeps charms, and each does, of the hero's class or another's.
    const charm = gear('magic', 'charm');
    for (const { name, filter, hint } of LOOT_PRESETS) {
      if (name !== 'OFF') expect(hint, name).toMatch(/charms/);
      for (const own of [true, false]) expect(lootAction(filter, charm, own), name).toBe('pick');
    }
    expect(lootAction(preset('SELL MAGIC'), gear('magic', 'gloves'), true)).toBe('sell');
    expect(lootAction(preset('HIDE MAGIC'), gear('magic', 'gloves'), true)).toBe('hide');
  });

  test('PRESET steps through them all and round again; from CUSTOM, on to the first after OFF', () => {
    let filter: LootFilter = {};
    const seen: string[] = [];
    for (let i = 0; i <= LOOT_PRESETS.length; i++) {
      seen.push(presetName(filter));
      filter = stepPreset(filter);
    }
    expect(seen).toEqual([...LOOT_PRESETS.map((preset) => preset.name), 'OFF']);
    expect(presetName(stepPreset({}, -1))).toBe('RARES FOR MY CLASS');
    expect(presetName(stepPreset({ boots: 'hide' }))).toBe('HIDE MAGIC');
    // A preset puts CHARMS back at KEEP.
    expect(stepPreset({ charm: 'sell' })).toEqual({ magic: 'hide' });
  });
});

describe('the save and the save code', () => {
  const save = (): Save => ({ version: 10, gold: 0, ranks: {}, bestTimes: { normal: 0, nightmare: 0, hell: 0 }, unlocked: {}, stashTabs: {}, inventoryByClass: {}, equippedByClass: {}, stockByClass: {}, gambleByClass: {} });
  const store = (raw: object) => localStorage.setItem('d2-survivors/save/v1', JSON.stringify(raw));

  test('HIDE AND SELL is kept on the save and carried by a save code; a save from before it reads as it did (HOR-6683)', async () => {
    expect(readLootFilter({ magic: 'hidesell', codex: 'hidesell', collected: 'hidesell' })).toEqual({ magic: 'hidesell', codex: 'hidesell', collected: 'hidesell' });
    expect(readLootFilter({ magic: 'sell', rare: 'hide' })).toEqual({ magic: 'sell', rare: 'hide' });
    localStorage.clear();
    const filter: LootFilter = { magic: 'hidesell', rare: 'sell', ring: 'hide' };
    store({ ...save(), lootFilter: filter });
    const kept = loadSave('amazon');
    expect(kept.lootFilter).toEqual(filter);
    const read = await readSaveCode(await saveCode(kept));
    expect('save' in read && read.save.lootFilter).toEqual(filter);
    // One from before it: as it was.
    localStorage.clear();
    store({ ...save(), lootFilter: { magic: 'sell', gloves: 'hide' } });
    expect(loadSave('amazon').lootFilter).toEqual({ magic: 'sell', gloves: 'hide' });
  });

  test('a save reads the lines it knows with an action it knows; anything else is off', () => {
    expect(readLootFilter({ magic: 'hide', boots: 'sell' })).toEqual({ magic: 'hide', boots: 'sell' });
    expect(readLootFilter({ magic: 'pick', jewels: 'sell', rare: 'burn', ring: 'hide' })).toEqual({ ring: 'hide' });
    for (const raw of [undefined, null, 'magic', 1, [], {}, { magic: 'pick' }]) expect(readLootFilter(raw)).toBeUndefined();
  });

  test("AUTO SELL's setting from before is read as its SELL lines", () => {
    expect(fromAutoSell('magic')).toEqual({ magic: 'sell' });
    expect(fromAutoSell('rare')).toEqual({ rare: 'sell' });
    expect(fromAutoSell('both')).toEqual({ magic: 'sell', rare: 'sell' });
    for (const raw of [undefined, 'everything', 'MAGIC', 1]) expect(fromAutoSell(raw)).toBeUndefined();
  });

  test('kept on the save and carried by a save code', async () => {
    localStorage.clear();
    store({ ...save(), lootFilter: { magic: 'hide', other: 'sell' } });
    const kept = loadSave('amazon');
    expect(kept.lootFilter).toEqual({ magic: 'hide', other: 'sell' });
    const read = await readSaveCode(await saveCode(kept));
    expect('save' in read && read.save.lootFilter).toEqual({ magic: 'hide', other: 'sell' });
    store({ ...save(), lootFilter: { magic: 'everything' } });
    expect(loadSave('amazon').lootFilter).toBeUndefined();
  });

  test('a save or a code from before KEEP loads with CHARMS at KEEP, so no charm it kept starts selling; one set to HIDDEN or SELL keeps it', async () => {
    localStorage.clear();
    store({ ...save(), lootFilter: { magic: 'sell', other: 'sell' } });
    const kept = loadSave('amazon');
    expect(kept.lootFilter).toEqual({ magic: 'sell', other: 'sell' });
    expect(ruleAction(kept.lootFilter!, 'charm')).toBe('keep');
    expect(lootAction(kept.lootFilter!, gear('magic', 'charm'), false)).toBe('pick');
    expect(presetName(kept.lootFilter!)).toBe('RARES FOR MY CLASS');
    for (const charm of ['hide', 'sell'] as const) {
      store({ ...save(), lootFilter: { magic: 'sell', charm } });
      const set = loadSave('amazon').lootFilter!;
      expect(set).toEqual({ magic: 'sell', charm });
      expect(lootAction(set, gear('magic', 'charm'), true)).toBe(charm);
    }
    // AUTO SELL's from before the filter too.
    store({ ...save(), autoSell: 'both' });
    expect(lootAction(loadSave('amazon').lootFilter!, gear('magic', 'charm'), true)).toBe('pick');
    // A save that never set the filter: nothing is hidden or sold, a charm is kept.
    store(save());
    expect(loadSave('amazon').lootFilter).toBeUndefined();
    // KEEP and CHARMS at PICK UP are kept on the save and a code, alone or not.
    for (const filter of [{ amulet: 'keep' }, { charm: 'pick' }, { rare: 'sell', amulet: 'keep', charm: 'pick' }] as LootFilter[]) {
      store({ ...save(), lootFilter: filter });
      const read = loadSave('amazon');
      expect(read.lootFilter).toEqual(filter);
      const code = await readSaveCode(await saveCode(read));
      expect('save' in code && code.save.lootFilter).toEqual(filter);
    }
  });

  test('a save or a code from before IN MY COLLECTION loads, the line at PICK UP', async () => {
    localStorage.clear();
    store({ ...save(), lootFilter: { magic: 'hide' } });
    const kept = loadSave('amazon');
    expect(kept.lootFilter).toEqual({ magic: 'hide' });
    expect(ruleAction(kept.lootFilter!, 'collected')).toBe('pick');
    // batch/next's two lines, which IN MY COLLECTION replaced before a release, are dropped rather than read as it.
    const read = await readSaveCode(await saveCode({ ...save(), lootFilter: { other: 'sell', keptUnique: 'sell', keptSet: 'hide' } } as unknown as Save));
    expect('save' in read && read.save.lootFilter).toEqual({ other: 'sell' });
  });

  test("a save's or a code's AUTO SELL from before becomes its SELL lines, and the old field goes", async () => {
    localStorage.clear();
    store({ ...save(), autoSell: 'rare' });
    const kept = loadSave('amazon');
    expect(kept.lootFilter).toEqual({ rare: 'sell' });
    expect('autoSell' in kept).toBe(false);
    const old = await readSaveCode(await saveCode({ ...save(), autoSell: 'both' } as Save));
    expect('save' in old && old.save.lootFilter).toEqual({ magic: 'sell', rare: 'sell' });
    // A filter, where both are there, is the save's.
    store({ ...save(), autoSell: 'both', lootFilter: { boots: 'hide' } });
    expect(loadSave('amazon').lootFilter).toEqual({ boots: 'hide' });
  });
});

/** A surface that measures text as 8 pixels a letter and draws nothing, noting each line's target. */
function stubSurface() {
  const targets: { label: string; x: number; y: number; width: number; height: number }[] = [];
  const surface = {
    view: { portrait: false, x: 0, y: 0, width: 800, height: 600, scale: 1, top: 0, bottom: 600 },
    text: (text: string) => ({ width: text.length * 8, height: 16 }),
    printFit: () => {},
    picture: () => {},
    color: () => [0, 0, 0],
    target: (label: string, x: number, y: number, width: number, height: number) => targets.push({ label, x, y, width, height }),
    show: vi.fn(),
  };
  const g = { drawImage: () => {}, fillRect: () => {}, fillStyle: '' } as unknown as CanvasRenderingContext2D;
  return { surface, g, targets };
}

/** The panel, its module loaded once window is there: updates.ts reads it as it loads, and Node has none. */
async function screenModule() {
  vi.stubGlobal('window', globalThis);
  return import('../src/game/frontend/lootFilterScreen.ts');
}
async function panelModule() {
  return (await screenModule()).lootFilterScreen;
}

describe('GAME OPTIONS, the Esc menu and the panel', () => {
  test("LOOT FILTER is under AUTO STATS, in AUTO SELL's place, out of a run and over one, saying what it does", () => {
    for (const where of [
      { inGame: false, updates: false, files: true },
      { inGame: false, updates: true, files: false },
      { inGame: true, updates: false, files: true },
    ]) {
      const rows = optionRows('game', where);
      const at = rows.findIndex((row) => row.lootFilter);
      expect(rows[at - 1].label).toBe('AUTO STATS');
      expect(rows[at]).toMatchObject({ label: 'LOOT FILTER', hint: LOOT_FILTER_HINT });
      expect(rows.some((row) => row.label === 'AUTO SELL')).toBe(false);
    }
  });

  test('choosing it opens the panel, and the Esc menu has it under OPTIONS', async () => {
    // updates.ts reads window as it loads; Node has none (optionsStartOver.test.ts).
    vi.stubGlobal('window', globalThis);
    const { gameMenuScreen, optionsScreen } = await import('../src/game/frontend/screens.ts');
    const { surface } = stubSurface();
    const manifest = { buttons: { wide: ['w', 'wd'], medium: ['m', 'md'] }, options: { bar: 'b', skull: 's', pentagram: { file: 'p' } } };
    const c = { surface, nav: {}, manifest, lootFilter: { get: () => ({}), set: () => {} } } as unknown as Context;
    const options = optionsScreen(c, undefined, undefined, 'game');
    options.key!({ code: 'ArrowDown' } as KeyboardEvent, 0);
    options.key!({ code: 'Enter' } as KeyboardEvent, 0);
    expect(surface.show).toHaveBeenCalledTimes(1);
    expect(surface.show.mock.calls[0][0]).not.toBe(options);
    const opened = vi.fn();
    const menu = gameMenuScreen(c, { options: () => {}, lootFilter: opened, exit: () => {}, resume: () => {} });
    // RESUME, OPTIONS, LOOT FILTER.
    menu.key!({ code: 'ArrowDown' } as KeyboardEvent, 0);
    menu.key!({ code: 'ArrowDown' } as KeyboardEvent, 0);
    menu.key!({ code: 'Enter' } as KeyboardEvent, 0);
    expect(opened).toHaveBeenCalled();
  });

  test('the keys and the pad: first row opens the profile picker, a line steps either way, Esc goes back', async () => {
    const lootFilterScreen = await panelModule();
    const { surface, g, targets } = stubSurface();
    let filter: LootFilter = {};
    const back = vi.fn();
    const c = { surface, manifest: {}, lootFilter: { get: () => filter, set: (next: LootFilter) => (filter = next) } } as unknown as Context;
    const panel = lootFilterScreen(c, back, true);
    const draw = () => {
      targets.length = 0;
      panel.draw(g, 0);
    };
    const key = (code: string) => panel.key!({ code } as KeyboardEvent, 0);
    key('Enter');
    draw();
    expect(targets.some((t) => t.label === 'HIDE MAGIC')).toBe(true);
    expect(filter).toEqual({});
    key('Escape');
    draw();
    expect(targets.some((t) => t.label === 'MAGIC ITEMS')).toBe(true);
    expect(back).not.toHaveBeenCalled();
    // Down past HOW IT DECIDES to MAGIC ITEMS.
    key('ArrowDown');
    key('ArrowDown');
    key('ArrowRight');
    expect(filter).toEqual({ magic: 'keep' });
    key('Enter');
    expect(filter).toEqual({ magic: 'hide' });
    key('Enter');
    expect(filter).toEqual({ magic: 'sell' });
    key('ArrowLeft');
    key('ArrowLeft');
    key('ArrowLeft');
    expect(filter).toEqual({});
    key('Escape');
    expect(back).toHaveBeenCalledTimes(1);
  });

  test('a click on a line chooses it and on the chosen one steps it on; BY KIND opens the gear kinds; PREVIOUS MENU goes back', async () => {
    const { lootFilterScreen, HOW_NAME } = await screenModule();
    const { surface, g, targets } = stubSurface();
    let filter: LootFilter = {};
    const back = vi.fn();
    const c = { surface, manifest: {}, lootFilter: { get: () => filter, set: (next: LootFilter) => (filter = next) } } as unknown as Context;
    const panel = lootFilterScreen(c, back, true);
    const draw = () => {
      targets.length = 0;
      panel.draw(g, 0);
    };
    draw();
    // A mouse over a line's name, then a click there.
    const tap = (label: string) => {
      const target = targets.find((t) => t.label === label)!;
      panel.pointerMove!(target.x + 4, target.y + target.height / 2, 0);
      draw();
      panel.pointerDown!(target.x + 4, target.y + target.height / 2, 0);
      draw();
    };
    const lines = () => targets.filter((t) => !t.label.includes(': ')).map((t) => t.label);
    // ETHEREAL ONLY under IN MY COLLECTION and RUNEWORDS (HOR-6684), PER ITEM and BY KIND (HOR-9429), CHASED JEWELS under JEWELS (HOR-9009).
    expect(lines()).toEqual(['PROFILES & SHARE', HOW_NAME, 'MAGIC ITEMS', 'RARE ITEMS', 'NOT FOR MY CLASS', 'CHARMS', 'JEWELS', 'BY KIND', 'HORADRIC CODEX', 'IN MY COLLECTION', ETH_ONLY_NAMES.collected, 'RUNEWORDS', ETH_ONLY_NAMES.runeword, 'PER ITEM', 'CHASED JEWELS', 'AFFIX & ROLL RULES', 'PREVIOUS MENU']);
    tap('NOT FOR MY CLASS');
    expect(filter).toEqual({ other: 'keep' });
    // CHARMS steps on from KEEP.
    tap('CHARMS');
    expect(filter).toEqual({ other: 'keep', charm: 'hide' });
    // CHASED JEWELS flips from its ON (HOR-9009), and back.
    tap('CHASED JEWELS');
    expect(filter).toEqual({ other: 'keep', charm: 'hide', chaseJewels: false });
    tap('CHASED JEWELS');
    expect(filter).toEqual({ other: 'keep', charm: 'hide' });
    tap('BY KIND');
    expect(lines()).toEqual([...LOOT_RULES.filter((rule) => ['weapon', 'shield', 'quiver', 'head', 'body', 'gloves', 'belt', 'boots', 'ring', 'amulet'].includes(rule)).map((rule) => RULE_NAMES[rule]), 'PREVIOUS MENU']);
    tap('BOOTS');
    tap('BOOTS');
    tap('BOOTS');
    expect(filter).toEqual({ other: 'keep', charm: 'hide', boots: 'sell' });
    tap('PREVIOUS MENU');
    expect(back).not.toHaveBeenCalled();
    tap('PREVIOUS MENU');
    expect(back).toHaveBeenCalledTimes(1);
  });

  // HOR-4909: AMULETS at KEEP, and a kept unique amulet's twin was sold, though the panel's always-on line said KEEP wins.
  test("the live sentence says AMULETS names magic and rare amulets, and IN MY COLLECTION a kept unique's second copy (HOR-9429)", async () => {
    // What it says is what the filter does: AMULETS' KEEP doesn't take back a kept unique amulet's second copy, and
    // IN MY COLLECTION doesn't touch a runeword's.
    expect(lootAction({ amulet: 'keep', collected: 'sell' }, { rarity: 'unique', type: 'amulet', base: 'Amulet' }, true, true)).toBe('sell');
    expect(lootAction({ collected: 'sell' }, { rarity: 'runeword', type: 'weapon', base: 'Long Sword' }, true, true)).toBe('pick');
    expect(lootAction({ weapon: 'keep', runeword: 'sell' }, { rarity: 'runeword', type: 'weapon', base: 'Long Sword' }, true, true)).toBe('sell');
    const lootFilterScreen = await panelModule();
    const { surface, g, targets } = stubSurface();
    const drawn: string[] = [];
    surface.text = (text: string) => {
      drawn.push(text);
      return { width: text.length * 8, height: 16 };
    };
    const filter: LootFilter = { amulet: 'keep', collected: 'sell' };
    const c = { surface, manifest: {}, lootFilter: { get: () => filter, set: () => {} } } as unknown as Context;
    const panel = lootFilterScreen(c, () => {}, true);
    panel.draw(g, 0);
    const over = (label: string) => {
      const target = targets.find((t) => t.label === label)!;
      panel.pointerMove!(target.x + 4, target.y + target.height / 2, 0);
      drawn.length = 0;
      targets.length = 0;
      panel.draw(g, 0);
    };
    over('IN MY COLLECTION');
    expect(drawn).toContain('Uniques and set items you have: sold as you walk onto them');
    over('BY KIND');
    panel.key!({ code: 'Enter' } as KeyboardEvent, 0);
    targets.length = 0;
    panel.draw(g, 0);
    over('AMULETS');
    expect(drawn).toContain('Magic and rare amulets: picked up, whatever another line says');
  });

  test('reads in Korean: its lines, actions, presets, hints and the sales', async () => {
    const { HOW_NAME, ACTIVE_NAME, DROPS_HEADING, UNIQUES_HEADING, OVERRIDES_HEADING, READY_HEADING, SAVED_HEADING, SHARE_HEADING, DECIDES_HINT, PRIORITY_LINE, PRIORITY_ROWS } = await screenModule();
    const korean = new Translator([ko as Record<string, string>]);
    const english = [
      'LOOT FILTER',
      'PRESET',
      'CUSTOM',
      HOW_NAME,
      ACTIVE_NAME,
      DROPS_HEADING,
      UNIQUES_HEADING,
      OVERRIDES_HEADING,
      READY_HEADING,
      SAVED_HEADING,
      SHARE_HEADING,
      DECIDES_HINT,
      PRIORITY_LINE,
      ...PRIORITY_ROWS.flatMap((row) => [row.label, row.text]),
      LOOT_FILTER_HINT,
      'You set each line below',
      'Tap a line to change it',
      'Enter or arrows to change - Esc to go back',
      "Never hides or sells new uniques, Annihilus, Torches, Gheed's Fortunes, quest items or your drops. Buy Back keeps sales",
      ...Object.values(RULE_NAMES),
      ...Object.values(ACTION_NAMES),
      ...Object.values(OUTCOME_VERBS),
      ...LOOT_PRESETS.flatMap((preset) => [preset.name, preset.hint]),
    ];
    for (const text of english) expect(untranslated(korean, text), text).toBeNull();
    // HIDDEN is its own word, not ko.json's "Hide", a rare armour's name.
    expect(korean.translate(ACTION_NAMES.hide)).toBe('숨김');
    expect(korean.translate(ACTION_NAMES.keep)).toBe('보관');
    expect(korean.translate('Sold 방어의 공고한 부츠 for 120 gold')).toBe('방어의 공고한 부츠 판매: 120 골드');
    expect(korean.translate('Sold 3 items for 412 gold')).toBe('아이템 3개 판매: 412 골드');
  });
});

describe('a burst of sales is one line (SaleTally)', () => {
  test('the first names what sold, those after it add up on the same line', () => {
    const tally = new SaleTally();
    expect(tally.add('Grim Jack', 120, 0).text).toBe('Sold Grim Jack for 120 gold');
    expect(tally.add('Gloves of Doom', 30, 100).text).toBe('Sold 2 items for 150 gold');
    expect(tally.add('Ring', 50, 100 + SALE_BURST_MS - 1).text).toBe('Sold 3 items for 200 gold');
    // A pause as long as a banner shows: a new line.
    expect(tally.add('Amulet', 80, 100 + 2 * SALE_BURST_MS).text).toBe('Sold Amulet for 80 gold');
  });

  test("D2's gold sound rings once for a pile, not at each item", () => {
    const tally = new SaleTally();
    const rang = [0, 1, 2, 3, SALE_SOUND_MS, SALE_SOUND_MS + 5].map((now) => tally.add('x', 1, now).sound);
    expect(rang).toEqual([true, false, false, false, true, false]);
  });
});

describe("the sale: her price, the run's gold, her Buy Back page", () => {
  const save = (): Save => ({ version: 10, gold: 0, ranks: {}, bestTimes: { normal: 0, nightmare: 0, hell: 0 }, unlocked: {}, stashTabs: {}, inventoryByClass: {}, equippedByClass: {}, stockByClass: {}, gambleByClass: {} });

  test('soldOff pays nothing into the bank and puts it on her page, the newest first; sellTo still banks it', () => {
    const s = save();
    s.ranks.sellPrice = 3;
    const boots = gear('magic');
    const price = soldOff(s, 'amazon', boots);
    expect(price).toBe(charsiPays(s, boots));
    expect(s.gold).toBe(0);
    expect(soldItems(s)).toEqual([{ item: boots, cls: 'amazon' }]);
    const ring = gear('rare', 'ring');
    expect(sellTo(s, 'amazon', ring)).toBe(charsiPays(s, ring));
    expect(s.gold).toBe(charsiPays(s, ring));
    expect(soldItems(s).map((sold) => sold.item)).toEqual([ring, boots]);
  });
});

describe('gear walked onto (pickups.ts)', () => {
  const DT = 1 / 60;

  /** A paladin's floor under `filter` (Game.loot's: lootAction with suitsClass and keptOne, `save`'s Uniques tab) and a bag of `room` cells. */
  function makeWorld(filter: LootFilter, room = 40, save: Pick<Save, 'uniques'> = {}) {
    const carried: Item[] = [];
    const sold: Item[] = [];
    const placeholder = () => new Texture({ source: Texture.WHITE.source });
    const world = {
      difficulty: 'normal',
      time: 0,
      player: newPlayer('paladin', {} as HeroView),
      pickups: [],
      events: [],
      carry: (item: Item) => carried.length < room && carried.push(item) > 0,
      loot: (item: Item) => lootAction(filter, item, suitsClass(item, 'paladin'), keptOne(save, item), betterTwin(save, item)),
      keeps: (item: Item) => filterKeeps(filter, item, suitsClass(item, 'paladin')),
      sell: (item: Item) => void sold.push(item),
      reaching: null,
      layer: new Container(),
      art: { gems: [], pickups: { potion: placeholder(), rejuvenation: placeholder(), gold: placeholder(), scroll: placeholder(), item: placeholder(), chest: placeholder() }, items: null, anims: {}, missiles: {} },
      view: { halfW: 400, halfH: 300 },
    } as unknown as World;
    return { world, carried, sold, set: (next: LootFilter) => (filter = next) };
  }

  /** Walks the hero to (x, y) at her pace, the floor running each frame. */
  function walk(world: World, x: number, y: number) {
    const { player } = world;
    for (let i = 0; i < 600; i++) {
      const d = Math.hypot(x - player.x, y - player.y);
      if (d < 0.5) break;
      const step = Math.min(d, BASE_SPEED * DT);
      player.x += ((x - player.x) / d) * step;
      player.y += ((y - player.y) / d) * step;
      world.time += DT;
      updatePickups(world, DT);
      world.pickups = world.pickups.filter((p) => !p.dead);
    }
  }

  const onFloor = (world: World) => world.pickups.filter((p) => !p.dead && p.item);

  test('each action, walked onto: PICK UP into the bag, SELL to Charsi, HIDDEN left on the floor unnamed', () => {
    const { world, carried, sold } = makeWorld({ boots: 'sell', gloves: 'hide' });
    const [boots, gloves, belt] = [gear('magic', 'boots'), gear('rare', 'gloves'), gear('magic', 'belt')];
    [boots, gloves, belt].forEach((item, i) => layItem(world, item, 60 + i * 60, 0));
    expect(onFloor(world).map((p) => [p.item!.type, p.loot, p.label!.visible])).toEqual([
      ['boots', 'sell', true],
      ['gloves', 'hide', false],
      ['belt', undefined, true],
    ]);
    walk(world, 240, 0);
    expect(sold).toEqual([boots]);
    expect(carried).toEqual([belt]);
    expect(onFloor(world).map((p) => [p.item, p.label!.visible])).toEqual([[gloves, false]]);
  });

  test("the automap's KEEP mark (HOR-6408) is on a drop a line at KEEP names, never on what she dropped herself", () => {
    const { world } = makeWorld({ gloves: 'keep' });
    layItem(world, gear('magic', 'gloves'), 60, 0);
    layItem(world, gear('magic', 'gloves'), 120, 0, true);
    expect(onFloor(world).map((p) => p.keep ?? false)).toEqual([true, false]);
  });

  test('a click on a hidden drop leaves it where it lies (HOR-9428, hiddenNeverTaken.test.ts)', () => {
    const { world, carried, sold } = makeWorld({ magic: 'hide' });
    const boots = gear('magic');
    layItem(world, boots, 60, 0);
    world.reaching = onFloor(world)[0];
    walk(world, 60, 0);
    expect(carried).toEqual([]);
    expect(sold).toEqual([]);
    expect(onFloor(world).map((p) => p.item)).toEqual([boots]);
    expect(world.reaching).toBeNull();
  });

  // HOR-2873: players who walk by clicking (D2's way) click the names of the drops on their path, a boss chest's pile
  // most of all, and the filter took each one into the bag where AUTO SELL had sold it.
  test('a click on a drop it sells sells it too, as AUTO SELL did, with the bag full or not', () => {
    for (const room of [40, 0]) {
      const { world, carried, sold } = makeWorld({ magic: 'sell' }, room);
      const boots = gear('magic');
      layItem(world, boots, 60, 0);
      world.reaching = onFloor(world)[0];
      walk(world, 60, 0);
      expect(sold).toEqual([boots]);
      expect(carried).toEqual([]);
      expect(onFloor(world)).toEqual([]);
      expect(world.reaching).toBeNull();
    }
  });

  test('KEEP, walked onto: RARE ITEMS sells the rare ring, AMULETS at KEEP puts the rare amulet into the bag; a magic charm sells only with CHARMS at PICK UP', () => {
    const { world, carried, sold, set } = makeWorld({ rare: 'sell', amulet: 'keep' });
    const [ring, amulet] = [gear('rare', 'ring'), gear('rare', 'amulet')];
    layItem(world, ring, 60, 0);
    layItem(world, amulet, 120, 0);
    walk(world, 120, 0);
    expect(sold).toEqual([ring]);
    expect(carried).toEqual([amulet]);
    set({ magic: 'sell' });
    const charm = gear('magic', 'charm', 'kept charm');
    layItem(world, charm, 180, 0);
    walk(world, 180, 0);
    expect(carried).toEqual([amulet, charm]);
    set({ magic: 'sell', charm: 'pick' });
    const sale = gear('magic', 'charm', 'sold charm');
    layItem(world, sale, 240, 0);
    walk(world, 240, 0);
    expect(sold).toEqual([ring, sale]);
  });

  test("NOT FOR MY CLASS: another class's orb sells, the paladin's own boots go into the bag", () => {
    const { world, carried, sold } = makeWorld({ other: 'sell' });
    const orb = gear('rare', 'weapon', 'Eagle Orb', 'Eagle Orb');
    const boots = gear('rare');
    layItem(world, orb, 60, 0);
    layItem(world, boots, 120, 0);
    walk(world, 120, 0);
    expect(sold).toEqual([orb]);
    expect(carried).toEqual([boots]);
  });

  test("never a unique, Wirt's Leg or a quest item: walked onto, each goes into the bag", () => {
    for (const action of ['hide', 'sell'] as const) {
      const { world, carried, sold } = makeWorld(all(action));
      const floor = [gear('unique'), wirtsLeg(), questItem('N4')];
      floor.forEach((item, i) => layItem(world, item, 60 + i * 60, 0));
      expect(onFloor(world).every((p) => p.loot === undefined && p.label!.visible)).toBe(true);
      walk(world, 60 + floor.length * 60, 0);
      expect(sold).toEqual([]);
      expect(carried).toEqual(floor);
    }
  });

  test('IN MY COLLECTION, walked onto: the kept ones\' twins hide or sell, new ones and the Codex go into the bag', () => {
    const named = (name: string) => uniqueList().find((u) => u.name === name)!;
    const setNamed = (name: string) => setItemList().find((s) => s.name === name)!;
    const save: Pick<Save, 'uniques'> = {};
    keepUnique(save as Save, makeUnique(named('Harlequin Crest'), 60, 80));
    keepUnique(save as Save, makeSetItem(setNamed("Tal Rasha's Lidless Eye"), 60, 80));
    for (const action of ['hide', 'sell'] as const) {
      const { world, carried, sold } = makeWorld({ collected: action }, 40, save);
      const twins = [makeUnique(named('Harlequin Crest'), 60, 80), makeSetItem(setNamed("Tal Rasha's Lidless Eye"), 60, 80)];
      const fresh = [makeUnique(named('Nagelring'), 60, 80), makeSetItem(setNamed("Tal Rasha's Adjudication"), 60, 80), wirtsLeg(), questItem('N4')];
      const floor = [...twins, ...fresh];
      floor.forEach((item, i) => layItem(world, item, 60 + i * 60, 0));
      walk(world, 60 + floor.length * 60, 0);
      expect(carried, action).toEqual(fresh);
      expect(sold, action).toEqual(action === 'sell' ? twins : []);
      expect(onFloor(world).map((p) => [p.item!.name, p.loot]), action).toEqual(action === 'hide' ? twins.map((item) => [item.name, 'hide']) : []);
    }
  });

  test('gear she dropped herself is never sold or hidden: walked back onto, it goes back into the bag', () => {
    for (const action of ['hide', 'sell'] as const) {
      const { world, carried, sold } = makeWorld(all(action));
      const boots = gear('magic');
      layItem(world, boots, 0, 0, true);
      expect(onFloor(world)[0].loot).toBeUndefined();
      // Away from it, and back onto it (dropGuard.ts: she has left it).
      walk(world, 300, 0);
      walk(world, 0, 0);
      expect(sold).toEqual([]);
      expect(carried).toEqual([boots]);
    }
  });

  test('a twin of a kept unique she dropped herself is never sold or hidden by IN MY COLLECTION: walked back onto, it goes back into the bag', () => {
    const named = uniqueList().find((u) => u.name === 'Harlequin Crest')!;
    const save: Pick<Save, 'uniques'> = {};
    keepUnique(save as Save, makeUnique(named, 60, 80));
    for (const action of ['hide', 'sell'] as const) {
      const { world, carried, sold } = makeWorld({ collected: action }, 40, save);
      const twin = makeUnique(named, 60, 80);
      layItem(world, twin, 0, 0, true);
      expect(onFloor(world)[0].loot).toBeUndefined();
      walk(world, 300, 0);
      walk(world, 0, 0);
      expect(sold, action).toEqual([]);
      expect(carried, action).toEqual([twin]);
    }
  });

  test('a sale needs no cell: with the bag full, the magic boots sell and the unique stays on the floor', () => {
    const { world, carried, sold } = makeWorld({ magic: 'sell', rare: 'sell' }, 0);
    layItem(world, gear('magic'), 60, 0);
    layItem(world, gear('unique'), 120, 0);
    walk(world, 120, 0);
    expect(sold.map((item) => item.rarity)).toEqual(['magic']);
    expect(carried).toEqual([]);
    expect(onFloor(world).map((p) => p.item!.rarity)).toEqual(['unique']);
  });

  test('HIDE AND SELL (HOR-6683): not drawn, unnamed, and sold walked onto, never into the bag, room or not', () => {
    for (const room of [40, 0]) {
      const { world, carried, sold } = makeWorld({ boots: 'hidesell', gloves: 'sell', belt: 'hide' }, room);
      const [boots, gloves, belt] = [gear('rare', 'boots'), gear('magic', 'gloves'), gear('magic', 'belt')];
      [boots, gloves, belt].forEach((item, i) => layItem(world, item, 60 + i * 60, 0));
      expect(onFloor(world).map((p) => [p.item!.type, p.loot, p.sprite.visible, p.label!.visible])).toEqual([
        ['boots', 'hidesell', false, false],
        ['gloves', 'sell', true, true],
        ['belt', 'hide', true, false],
      ]);
      // No mark on the automap, as HIDDEN's.
      expect(onFloor(world).map(pickupMark)).toEqual([null, null, null]);
      walk(world, 240, 0);
      expect(sold).toEqual([boots, gloves]);
      expect(carried).toEqual([]);
      expect(onFloor(world).map((p) => p.item)).toEqual([belt]);
    }
  });

  test('HIDE AND SELL (HOR-6683): a click where it lies finds it and sells it, never into the bag; a tap beside it reaches for nothing', () => {
    const { world, carried, sold } = makeWorld({ magic: 'hidesell' });
    const boots = gear('magic');
    layItem(world, boots, 60, 0);
    const [p] = onFloor(world);
    expect(floorItemAt(world, p.x, p.y - 0.5, false)).toBe(p);
    expect(floorItemAt(world, p.x + 12, p.y, true)).toBeNull();
    world.reaching = p;
    walk(world, 60, 0);
    expect(sold).toEqual([boots]);
    expect(carried).toEqual([]);
    expect(world.reaching).toBeNull();
    // With no Charsi to sell to, it lies where it fell, walked over or clicked, never taken.
    const lone = makeWorld({ magic: 'hidesell' });
    delete (lone.world as { sell?: unknown }).sell;
    layItem(lone.world, gear('magic'), 60, 0);
    lone.world.reaching = onFloor(lone.world)[0];
    walk(lone.world, 120, 0);
    expect(lone.carried).toEqual([]);
    expect(onFloor(lone.world)).toHaveLength(1);
  });

  test('HIDE AND SELL set over a run (refilterFloor) stops drawing what it names, and drawn again once set back (HOR-6683)', () => {
    const { world, carried, set } = makeWorld({});
    const ring = gear('rare', 'ring');
    layItem(world, ring, 60, 0);
    set({ ring: 'hidesell' });
    refilterFloor(world);
    expect(onFloor(world).map((p) => [p.loot, p.sprite.visible, p.label!.visible])).toEqual([['hidesell', false, false]]);
    set({});
    refilterFloor(world);
    expect(onFloor(world).map((p) => [p.loot, p.sprite.visible, p.label!.visible])).toEqual([[undefined, true, true]]);
    walk(world, 60, 0);
    expect(carried).toEqual([ring]);
  });

  test('changed over a run (refilterFloor): what it now hides loses its name, what it no longer hides is picked up', () => {
    const { world, carried, set } = makeWorld({});
    const [ring, amulet] = [gear('rare', 'ring'), gear('rare', 'amulet')];
    layItem(world, ring, 60, 0);
    layItem(world, amulet, 120, 0);
    set({ ring: 'hide' });
    refilterFloor(world);
    expect(onFloor(world).map((p) => [p.item!.type, p.loot, p.label!.visible])).toEqual([
      ['ring', 'hide', false],
      ['amulet', undefined, true],
    ]);
    set({});
    refilterFloor(world);
    expect(onFloor(world).map((p) => p.label!.visible)).toEqual([true, true]);
    walk(world, 120, 0);
    expect(carried).toEqual([ring, amulet]);
  });

  test('hidden gear counts toward the floor cap with the magic, so hidden rares never pile up all act', () => {
    const { world } = makeWorld({ rare: 'hide' });
    world.player.x = 5000;
    for (let i = 0; i <= FLOOR_CAPS.magic; i++) layItem(world, gear('rare', 'ring', `ring ${i}`), (i % 10) * 30, Math.floor(i / 10) * 30);
    const left = onFloor(world);
    expect(left).toHaveLength(FLOOR_CAPS.magic);
    expect(left[0].item!.name).toBe('ring 1');
  });

  test('a jewel or charm the filter keeps never goes to the floor cap, however many hidden magic items fall after it (HOR-6299)', () => {
    const { world } = makeWorld({ magic: 'hide', rare: 'hide' });
    world.player.x = 5000;
    layItem(world, gear('magic', 'jewel', 'kept jewel'), 0, 300);
    layItem(world, gear('magic', 'charm', 'kept charm'), 30, 300);
    for (let i = 0; i < 2 * FLOOR_CAPS.magic; i++) layItem(world, gear('magic', 'ring', `ring ${i}`), (i % 10) * 30, Math.floor(i / 10) * 30);
    const left = onFloor(world);
    expect(left.map((p) => p.item!.name)).toEqual(expect.arrayContaining(['kept jewel', 'kept charm']));
    // The hidden ones stay bounded, the kept two beside them.
    expect(left).toHaveLength(FLOOR_CAPS.magic + 2);
  });

  test('a jewel or charm the filter hides still counts toward the floor cap and goes first (HOR-6299)', () => {
    const { world } = makeWorld({ magic: 'hide', jewel: 'hide' });
    world.player.x = 5000;
    layItem(world, gear('magic', 'jewel', 'hidden jewel'), 0, 300);
    for (let i = 0; i < FLOOR_CAPS.magic; i++) layItem(world, gear('magic', 'ring', `ring ${i}`), (i % 10) * 30, Math.floor(i / 10) * 30);
    const left = onFloor(world);
    expect(left).toHaveLength(FLOOR_CAPS.magic);
    expect(left.map((p) => p.item!.name)).not.toContain('hidden jewel');
  });

  test("MAGIC ITEMS at HIDDEN leaves a chest's blue weapon on the floor unnamed; only the blue jewel and charm, at KEEP, are named and picked up (HOR-6187)", () => {
    const { world, carried } = makeWorld({ magic: 'hide' });
    const [bow, jewel, charm] = [gear('magic', 'weapon', "Maiden's Composite Bow", 'Composite Bow'), gear('magic', 'jewel'), gear('magic', 'charm')];
    layItem(world, bow, 60, 0, false, 'chest');
    layItem(world, jewel, 120, 0, false, 'chest');
    layItem(world, charm, 180, 0, false, 'chest');
    expect(onFloor(world).map((p) => [p.item!.type, p.loot, p.label!.visible])).toEqual([
      ['weapon', 'hide', false],
      ['jewel', undefined, true],
      ['charm', undefined, true],
    ]);
    walk(world, 180, 0);
    expect(carried).toEqual([jewel, charm]);
    expect(onFloor(world).map((p) => p.item)).toEqual([bow]);
  });

  test("Pandemonium's keys and organs, walked onto under every line at HIDE AND SELL but the Codex's, go to the save, never to Charsi (HOR-6579)", () => {
    const { world, carried, sold } = makeWorld(withRule(all('hidesell'), 'codex', 'pick'));
    const drops = PANDEMONIUM_DROPS();
    drops.forEach((item, i) => layItem(world, item, 60 + i * 40, 0));
    expect(onFloor(world).map((p) => p.loot)).toEqual(drops.map(() => undefined));
    walk(world, 60 + drops.length * 40, 0);
    expect(sold).toEqual([]);
    expect(carried).toEqual(drops);
  });
});

/** The six Pandemonium drops (HOR-6157), as pickups.ts lays them: three keys and three organs, quest items. */
const PANDEMONIUM_DROPS = () => [...KEY_CODES, ...ORGAN_CODES].map((code) => pandemoniumItem(code, `ledger-${code}`));

describe('drops no gear line sells: the keys and organs, the essences, the Token, the Standard (HOR-6579)', () => {
  // Two zh-TW reports (HOR-6579, HOR-6605, build 20261104.2) said MAGIC ITEMS at SELL sold the keys and organs. Both ran
  // the d2_zh.js bookmarklet (its own filter, HOR-8389); the game's lootAction picks up every quest item before any line.
  const token: Item = { id: 'token', base: QUEST_ITEMS.token.code, type: 'quest', rarity: 'unique', name: QUEST_ITEMS.token.name, level: 0, mods: [] };
  const others = () => [makeEssence(80), makeEssence(80, 3, TERROR_ESSENCE), token, standardItem()];

  test('MAGIC ITEMS, RARE ITEMS and NOT FOR MY CLASS at each action leave them picked up, for the class and not', () => {
    expect(others().map((item) => item.name)).toEqual([ESSENCE, TERROR_ESSENCE, 'Token of Absolution', 'Standard of Heroes']);
    for (const item of [...PANDEMONIUM_DROPS(), ...others()]) {
      for (const own of [true, false]) {
        for (const rule of ['magic', 'rare', 'other'] as const) {
          for (const action of ['keep', 'hide', 'sell', 'hidesell'] as const) expect(lootAction({ [rule]: action }, item, own), `${item.name} ${rule} ${action}`).toBe('pick');
        }
        // Every line at once, but the Codex's own, which names the Codex alone.
        for (const action of ['hide', 'sell', 'hidesell'] as const) expect(lootAction(withRule(all(action), 'codex', 'pick'), item, own), `${item.name} all ${action}`).toBe('pick');
      }
    }
  });
});

describe('HORADRIC CODEX (HOR-4323)', () => {
  test('its own line hides or sells the Codex, and names nothing else; no other line names it', () => {
    expect(codexItem().base).toBe(CODEX_BASE);
    expect(LOOT_RULES.at(-1)).toBe('codex');
    expect(lineActions('codex')).toEqual(['pick', 'hide', 'sell', 'hidesell']);
    expect(ruleAction({}, 'codex')).toBe('pick');
    for (const own of [true, false]) {
      for (const action of ['hide', 'sell'] as const) {
        expect(lootAction({ codex: action }, codexItem(), own)).toBe(action);
        // A quest item stays picked up, and gear isn't named by it.
        expect(lootAction({ codex: action }, questItem('N4'), own)).toBe('pick');
        expect(lootAction({ codex: action }, gear('magic'), own)).toBe('pick');
        expect(lootAction({ codex: action }, gear('magic', 'charm'), own)).toBe('pick');
      }
      // Off, and under every other line at SELL, it's picked up.
      expect(lootAction({}, codexItem(), own)).toBe('pick');
      expect(lootAction(withRule(all('sell'), 'codex', 'pick'), codexItem(), own)).toBe('pick');
    }
  });

  test('it steps PICK UP, HIDDEN, SELL, HIDE AND SELL, is kept on the save, and no preset sets it', () => {
    let filter: LootFilter = {};
    filter = stepRule(filter, 'codex');
    expect(ruleAction(filter, 'codex')).toBe('hide');
    filter = stepRule(filter, 'codex');
    expect(filter).toEqual({ codex: 'sell' });
    expect(filtering(filter)).toBe(true);
    expect(readLootFilter({ codex: 'sell' })).toEqual({ codex: 'sell' });
    expect(readLootFilter({ codex: 'keep' })).toBeUndefined();
    filter = stepRule(filter, 'codex');
    expect(filter).toEqual({ codex: 'hidesell' });
    expect(readLootFilter({ codex: 'hidesell' })).toEqual({ codex: 'hidesell' });
    expect(stepRule(filter, 'codex')).toEqual({});
    for (const preset of LOOT_PRESETS) expect(ruleAction(preset.filter, 'codex'), preset.name).toBe('pick');
  });

  test('Charsi pays for it as she does at her window', () => {
    expect(sellPrice(codexItem())).toBeGreaterThan(0);
  });
});

describe('MAGIC ITEMS or RARE ITEMS at HIDDEN, SELL or HIDE AND SELL, with other lines at KEEP (HOR-6187)', () => {
  const korean = new Translator([ko as Record<string, string>]);
  const KINDS = LOOT_RULES.filter((rule) => !['magic', 'rare', 'collected', 'runeword', 'codex'].includes(rule));

  test('blue jewels and charms at their default KEEP are still picked up, as KEEP wins, and MAGIC ITEMS says so', () => {
    for (const action of ['hide', 'sell', 'hidesell'] as const) {
      expect(lootAction({ magic: action }, gear('magic', 'jewel'), true), action).toBe('pick');
      expect(lootAction({ magic: action }, gear('magic', 'charm'), true), action).toBe('pick');
      expect(lootAction({ magic: action }, gear('magic', 'weapon'), true), action).toBe(action);
    }
    const kept = (filter: LootFilter, rarity: 'magic' | 'rare') => outcome(filter, rarity).except.filter((e) => e.does === 'keep').map((e) => e.rule);
    expect(kept({ magic: 'hide' }, 'magic')).toEqual(['charm', 'jewel']);
    expect(kept({ magic: 'sell', charm: 'sell' }, 'magic')).toEqual(['jewel']);
    expect(kept({ magic: 'hidesell', jewel: 'pick' }, 'magic')).toEqual(['charm']);
    expect(kept({ rare: 'hide' }, 'rare')).toEqual(['jewel']);
    expect(kept({}, 'magic')).toEqual([]);
    expect(kept({ magic: 'hide', charm: 'hide', jewel: 'hide' }, 'magic')).toEqual([]);
    expect(kept({ magic: 'hide' }, 'rare')).toEqual([]);
    expect(outcomeLines(outcome({ magic: 'hide' }, 'magic'))).toEqual(['Magic items: left on the floor unnamed, never picked up, except CHARMS, JEWELS (at KEEP)']);
  });

  test('a kind line other than CHARMS or JEWELS at KEEP is named too: AMULETS at KEEP keeps blue amulets with MAGIC ITEMS hidden', () => {
    const filter: LootFilter = { magic: 'hide', amulet: 'keep', charm: 'pick', jewel: 'pick', chaseJewels: false };
    expect(lootAction(filter, gear('magic', 'amulet'), true)).toBe('pick');
    expect(outcomeLines(outcome(filter, 'magic'))).toEqual(['Magic items: left on the floor unnamed, never picked up, except AMULETS (at KEEP), and CHARMS, JEWELS too']);
  });

  test('the lines it names at KEEP are exactly those whose KEEP takes a drop of their kind back, for every kind line and both rarities', () => {
    for (const rarity of ['magic', 'rare'] as const) {
      for (const rule of KINDS) {
        // Every other kind line away from KEEP, this one at it.
        const filter: LootFilter = Object.fromEntries([...KINDS.map((other) => [other, 'pick']), [rule, 'keep'], [rarity, 'hide']]);
        const kept = outcome(filter, rarity).except.filter((e) => e.does === 'keep').map((e) => e.rule);
        const type = rule === 'other' ? 'weapon' : (rule as Exclude<GearType, 'essence'>);
        // A charm is never rare: no rare charm to take back, and RARE ITEMS never names CHARMS.
        if (rarity === 'rare' && rule === 'charm') {
          expect(kept, rule).toEqual([]);
          continue;
        }
        expect(lootAction(filter, gear(rarity, type), rule !== 'other'), `${rarity} ${rule}`).toBe('pick');
        expect(lootAction(filter, gear(rarity, type === 'weapon' ? 'boots' : 'weapon'), true), `${rarity} ${rule}`).toBe('hide');
        expect(kept, `${rarity} ${rule}`).toEqual([rule]);
        expect(outcomeLines(outcome(filter, rarity))[0], rule).toContain(`${RULE_NAMES[rule]} (at KEEP)`);
      }
    }
  });

  test('each sentence reads in Korean, however many lines it names', () => {
    for (const action of ['hide', 'sell', 'hidesell'] as const) {
      for (const keep of [{}, { amulet: 'keep' }, { amulet: 'keep', other: 'keep' }, Object.fromEntries(KINDS.map((rule) => [rule, 'keep']))] as LootFilter[]) {
        for (const rarity of ['magic', 'rare'] as const) {
          for (const text of outcomeLines(outcome({ ...keep, [rarity]: action }, rarity), (english) => korean.translate(english))) expect(text).not.toMatch(/[A-Za-z]/);
        }
      }
    }
  });

  test('each preset that hides or sells gear says it leaves charms and jewels, in Korean too', () => {
    for (const preset of LOOT_PRESETS) {
      if (filtering(preset.filter)) {
        expect(lootAction(preset.filter, gear('magic', 'jewel'), false), preset.name).toBe('pick');
        expect(preset.hint, preset.name).toMatch(/charms,? (and )?jewels/);
      }
      expect(untranslated(korean, preset.hint), preset.hint).toBeNull();
    }
  });
});

describe('HOR-6408: what a line at KEEP names, for the automap', () => {
  test('a magic or rare item named by its rarity, its kind or NOT FOR MY CLASS at KEEP; nothing else', () => {
    const glove = (rarity: ItemRarity) => ({ rarity, type: 'gloves' }) as Item;
    expect(filterKeeps({ gloves: 'keep' }, glove('magic'), true)).toBe(true);
    expect(filterKeeps({ magic: 'keep' }, glove('magic'), true)).toBe(true);
    expect(filterKeeps({ magic: 'keep' }, glove('rare'), true)).toBe(false);
    expect(filterKeeps({ other: 'keep' }, glove('magic'), false)).toBe(true);
    expect(filterKeeps({ other: 'keep' }, glove('magic'), true)).toBe(false);
    expect(filterKeeps({ gloves: 'pick' }, glove('magic'), true)).toBe(false);
    expect(filterKeeps(undefined, glove('magic'), true)).toBe(false);
    for (const rarity of ['unique', 'set', 'runeword', 'normal'] as ItemRarity[]) expect(filterKeeps({ gloves: 'keep', collected: 'keep' }, glove(rarity), true), rarity).toBe(false);
  });
});
