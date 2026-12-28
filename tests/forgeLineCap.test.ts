// HOR-7782 (the owner, 12 Nov): each temper line grants an item 2 tempers, up to 10; the Hellforge opens at the item's
// own cap; Undo last temper for 3 essences; and an item past its new cap trimmed to it once, its trimmed tempers'
// average cost owed back. The rules (leaderboard/forge.ts), the save action that offline and online play run
// (saveActions.ts `forge`), the save's migration (meta.ts upgradeSave, SAVE_VERSION 19, the online server's too), the old
// leaderboard service an older build still calls (server/leaderboardForge.ts) and the online item check.
import { sealedJson } from '../src/game/saveSeal.ts';
import { beforeEach, describe, expect, test } from 'vitest';
import { leaderboardHandler, type LbRequest } from '../server/leaderboard.ts';
import { Checks } from '../server/leaderboardChecks.ts';
import { forgeFaults, forgeHead, forgeKey, forgePrint } from '../server/leaderboardForge.ts';
import type { RunStore } from '../server/leaderboardStore.ts';
import { forgePrice, essencesOf } from '../src/game/forgeAnvil.ts';
import { itemCapLines, itemTemperLines, itemTemperMost, trimItemForge } from '../src/game/forge.ts';
import { anvilView } from '../src/game/forgeView.ts';
import { describeItem, makeEssence, readItem, TERROR_ESSENCE, type Item } from '../src/game/items.ts';
import { loadSave, SAVE_VERSION, writeSave, type Save } from '../src/game/meta.ts';
import { forgeFault } from '../src/game/online/itemCheck.ts';
import { serverRules } from '../src/game/online/serverRules.ts';
import { apply, type ActionBody } from '../src/game/saveActions.ts';
import {
  capLineCount, FORGE_ACTS, forgeTry, hellforged, packedCapLines, hellforgeOpen, heldTempers, temperCap, temperFull, temperLines, temperRefund, trimmedTempers, UNDO_COST, withTemper, type ForgeAct, type ForgeState, type RawLine,
} from '../src/leaderboard/forge.ts';
import type { PackedItem } from '../src/leaderboard/pack.ts';
import { publicId } from '../src/leaderboard/record.ts';
import { fresh, storeKind, STORES } from './leaderboardStores.ts';

/** `n` lines a temper raises, each its own stat. */
const raw = (n: number): RawLine[] => ['strength', 'fcr', 'fireResist', 'coldResist', 'dexterity', 'lifeSteal'].slice(0, n).map((stat, i) => ({ stat, value: 10 + i }));
const linesOf = (n: number) => temperLines(raw(n), false);
const draws = (take: number, pick = 0, fate = 0) => ({ take, pick, fate });
const t = (f: ForgeState | undefined) => heldTempers(f);

describe('the cap: 2 tempers a temper line, at most 10 for the item (HOR-7782)', () => {
  test('1 line holds 2, 2 lines 4, 3 lines 6, 4 lines 8, 5 or more 10', () => {
    expect([0, 1, 2, 3, 4, 5, 6, 12].map(temperCap)).toEqual([0, 2, 4, 6, 8, 10, 10, 10]);
    expect(linesOf(3)).toHaveLength(3);
  });

  test("it's the item's, not a line's: all six of a 3-line item's tempers may sit on one line, and the 7th is refused", () => {
    const lines = linesOf(3);
    let forge: ForgeState | undefined;
    for (let i = 0; i < 6; i++) {
      const tried = forgeTry('temper', lines, forge, draws(0, 0));
      expect(tried).toMatchObject({ outcome: 'took', line: 'm0' });
      forge = 'forge' in tried ? tried.forge : forge;
    }
    expect(forge).toEqual({ t: { m0: 6 } });
    expect(temperFull(forge, 3)).toBe(true);
    expect(forgeTry('temper', lines, forge, draws(0))).toEqual({ refused: 'full' });
    // The chance curve and the even draw are as they were: 6 held is 1 in 2.5, the pick even.
    expect(forgeTry('temper', linesOf(5), forge, draws(0.39, 0.99))).toMatchObject({ outcome: 'took', line: 'm4' });
    expect(forgeTry('temper', linesOf(5), forge, draws(0.41))).toMatchObject({ outcome: 'missed' });
  });

  test('the Hellforge opens at the item\'s own cap, once, and its god tier doubles it: twice the cap is the most', () => {
    const lines = linesOf(3);
    expect(hellforgeOpen({ t: { m0: 5 } }, 3)).toBe(false);
    expect(forgeTry('hellforge', lines, { t: { m0: 5 } }, draws(0))).toEqual({ refused: 'not_yet' });
    expect(hellforgeOpen({ t: { m0: 4, m1: 2 } }, 3)).toBe(true);
    const god = forgeTry('hellforge', lines, { t: { m0: 4, m1: 2 } }, draws(0, 0, 0.9));
    expect(god).toEqual({ outcome: 'god', forge: { t: { m0: 8, m1: 4 }, hf: 1, g: 1 } });
    // Past its cap now, Temper refuses it and the Hellforge is used: 12 is its most.
    const after = 'forge' in god ? god.forge : undefined;
    expect(forgeTry('temper', lines, after, draws(0))).toEqual({ refused: 'full' });
    expect(forgeTry('hellforge', lines, after, draws(0))).toEqual({ refused: 'used' });
    // A 5-line item: 10, then 20, as before.
    expect(hellforgeOpen({ t: { m0: 9 } }, 5)).toBe(false);
    expect(hellforgeOpen({ t: { m0: 10 } }, 5)).toBe(true);
    expect(hellforged({ t: { m0: 10 } }, 'god')).toEqual({ t: { m0: 20 }, hf: 1, g: 1 });
    // No temper line, no Hellforge.
    expect(hellforgeOpen({}, 0)).toBe(false);
  });
});

describe('Undo last temper (HOR-7782)', () => {
  const lines = linesOf(3);

  test('takes back the temper that just landed, its line one less, nothing rolled; 3 essences', () => {
    expect(UNDO_COST).toBe(3);
    expect(FORGE_ACTS).toContain('undo');
    expect(forgeTry('undo', lines, { t: { m0: 2, m1: 1 } }, draws(0.99, 0.99, 0.99), '', 'rare', 'm1')).toEqual({ outcome: 'undone', line: 'm1', forge: { t: { m0: 2 } } });
    expect(forgeTry('undo', lines, { t: { m0: 2 }, up: 1, hf: 1 }, draws(0), '', 'rare', 'm0')).toEqual({ outcome: 'undone', line: 'm0', forge: { t: { m0: 1 }, up: 1, hf: 1 } });
    expect(forgeTry('undo', lines, { t: { m0: 1 }, up: 1 }, draws(0), '', 'rare', 'm0')).toEqual({ outcome: 'undone', line: 'm0', forge: { up: 1 } });
  });

  test('is refused with nothing to take back: no last temper, or none left on its line', () => {
    expect(forgeTry('undo', lines, { t: { m0: 2 } }, draws(0), '', 'rare')).toEqual({ refused: 'no_undo' });
    expect(forgeTry('undo', lines, { t: { m0: 2 } }, draws(0), '', 'rare', 'm1')).toEqual({ refused: 'no_undo' });
    expect(forgeTry('undo', lines, undefined, draws(0), '', 'rare', 'm0')).toEqual({ refused: 'no_undo' });
  });
});

// ——— The save action, offline's and online's alike ———

const HERO = 'sorceress' as const;

/** A rare ring of `n` temper lines, worn, with `forge`. */
function ring(n: number, forge?: ForgeState, id = 'kring0000001'): Item {
  const mods = raw(n).map(({ stat, value }) => ({ stat, value }));
  return { id, base: 'Ring', type: 'ring', rarity: 'rare', name: 'Rune Loop', level: 40, mods, ...(forge && { forge }) } as Item;
}

/** A fresh save wearing `item`, with `essences` Burning Essences of Terror in the save's count (HOR-8315). */
function saveWith(item: Item, essences = 99): Save {
  const save = serverRules.freshSave(false, Date.parse('2026-11-12T00:00:00Z')) as unknown as Save;
  save.equippedByClass[HERO] = { ring1: item };
  save.inventoryByClass[HERO] = [];
  if (essences) save.essences = [{ ...makeEssence(40, essences, TERROR_ESSENCE), id: 'kessence0001' }];
  return save;
}

const worn = (save: Save) => save.equippedByClass[HERO]!.ring1!;
let seed = 1;
/** A Forge try as the account object applies it, from a seed. */
function act(save: Save, what: ForgeAct, s = seed++) {
  const body: ActionBody = { kind: 'forge', cls: HERO, item: worn(save).id, act: what };
  return apply(save, { ...body, seed: s, stamp: s });
}

describe('Undo through the save action: only right after a temper took (HOR-7782)', () => {
  test('a temper that took marks its line on the item; Undo takes it back for 3 essences and drops the mark', () => {
    let save = saveWith(ring(3));
    // The first temper always takes.
    const took = act(save, 'temper');
    expect(took.ok && took.done.forge).toMatchObject({ outcome: 'took' });
    save = took.save;
    const line = (took.ok && took.done.forge!.line)!;
    expect(worn(save).forgeLast).toBe(line);
    expect(forgePrice(worn(save), 'undo')).toBe(3);
    const before = essencesOf(save, HERO);
    expect(anvilView(worn(save), before).undo).toMatchObject({ open: true, cost: 3 });
    const undone = act(save, 'undo');
    expect(undone.ok && undone.done.forge).toEqual({ outcome: 'undone', line });
    save = undone.save;
    expect(worn(save).forge).toBeUndefined();
    expect(worn(save).forgeLast).toBeUndefined();
    expect(essencesOf(save, HERO)).toBe(before - 3);
    // Once a temper: a second Undo is refused, nothing spent.
    const again = act(save, 'undo');
    expect(again).toMatchObject({ ok: false, error: 'forge:no_undo' });
    expect(anvilView(worn(save), 99).undo.open).toBe(false);
  });

  test('not after a miss, a Clean, the Hellforge or an Upgrade', () => {
    // A miss: draws over the chance till one misses.
    let save = saveWith(ring(3, { t: { m0: 4 } }));
    worn(save).forgeLast = 'm0';
    let missed = false;
    for (let s = 1000; !missed; s++) {
      const r = act(save, 'temper', s);
      if (r.ok && r.done.forge!.outcome === 'missed') {
        missed = true;
        expect(r.save.equippedByClass[HERO]!.ring1!.forgeLast).toBeUndefined();
        expect(act(r.save, 'undo')).toMatchObject({ ok: false, error: 'forge:no_undo' });
      }
    }
    // A Clean.
    save = saveWith(ring(3, { t: { m0: 4 } }));
    worn(save).forgeLast = 'm0';
    const cleaned = act(save, 'clean');
    expect(cleaned.ok && worn(cleaned.save).forgeLast).toBeUndefined();
    expect(act(cleaned.save, 'undo')).toMatchObject({ ok: false, error: 'forge:no_undo' });
    // The Hellforge, at the 3-line ring's cap of 6.
    save = saveWith(ring(3, { t: { m0: 6 } }));
    worn(save).forgeLast = 'm0';
    const hf = act(save, 'hellforge');
    expect(hf.ok).toBe(true);
    expect(hf.ok && worn(hf.save).forgeLast).toBeUndefined();
    expect(act(hf.save, 'undo')).toMatchObject({ ok: false, error: 'forge:no_undo' });
  });

  test('too few essences: refused, nothing spent, the mark kept', () => {
    const save = saveWith(ring(3, { t: { m0: 1 } }), 2);
    worn(save).forgeLast = 'm0';
    expect(act(save, 'undo')).toMatchObject({ ok: false, error: 'essence' });
    expect(worn(save).forgeLast).toBe('m0');
  });

  test('the mark is read back from a save only where the item still holds a temper on its line', () => {
    const item = ring(3, { t: { m1: 2 } });
    expect(readItem({ ...item, forgeLast: 'm1' })?.forgeLast).toBe('m1');
    expect(readItem({ ...item, forgeLast: 'm0' })?.forgeLast).toBeUndefined();
    expect(readItem({ ...item, forgeLast: 7 })?.forgeLast).toBeUndefined();
    // Never inside the Forge state, which an older build reads strictly.
    expect(readItem({ ...item, forgeLast: 'm1' })?.forge).toEqual({ t: { m1: 2 } });
  });

  test("the item's box says its tempers against its cap: Tempered (3/6), and twice the cap after a god tier (HOR-7784)", () => {
    const last = (item: Item) => describeItem(item, HERO, 40).lines.at(-1)!.text;
    expect(last(ring(3, { t: { m0: 3 } }))).toBe('Tempered (3/6)');
    expect(last(ring(5, { t: { m0: 2, m1: 1 } }))).toBe('Tempered (3/10)');
    expect(last(ring(3, { t: { m0: 8, m1: 4 }, hf: 1 }))).toBe('Tempered (12/12)');
    // After a brick, back under its cap: its cap again, and nothing said of the failure (HOR-9247).
    expect(last(ring(3, { t: { m0: 2 }, hf: 1 }))).toBe('Tempered (2/6)');
    expect(describeItem(ring(3), HERO, 40).lines.some((l) => l.text.startsWith('Tempered'))).toBe(false);
    expect(anvilView(ring(3, { t: { m0: 3 } }), 9)).toMatchObject({ lineCount: 3, cap: 6, most: 6 });
    expect(anvilView(ring(3, { t: { m0: 8, m1: 4 }, hf: 1 }), 9)).toMatchObject({ cap: 6, most: 12 });
  });

  test('the Hellforge and Temper on the anvil light at the item\'s own cap', () => {
    const view = anvilView(ring(3, { t: { m0: 6 } }), 9);
    expect(view).toMatchObject({ cap: 6, temper: { open: false, full: true }, hellforge: { open: true } });
    expect(anvilView(ring(3, { t: { m0: 5 } }), 9)).toMatchObject({ cap: 6, temper: { open: true }, hellforge: { open: false } });
    expect(anvilView(ring(5, { t: { m0: 6 } }), 9)).toMatchObject({ cap: 10, temper: { open: true }, hellforge: { open: false } });
  });
});

// ——— Trim and refund ———

describe('an item past its new cap: trimmed once, its tempers\' average cost owed back (HOR-7782)', () => {
  test('the refund: 1 + h/4 essences for the h-th temper held, summed and rounded up', () => {
    // The owner, 12 Nov: "if we are trimming from 10 to 6, then we need to refund the cost of the last 4 tempers":
    // tempers 7 to 10, held 6 to 9: 2.5 + 2.75 + 3 + 3.25. And 8 to 6: 2.5 + 2.75, 5.25, rounded up.
    expect(temperRefund(10, 6)).toBe(12);
    expect(temperRefund(8, 6)).toBe(6);
    expect(trimmedTempers({ t: { m0: 8 } }, 3)).toEqual({ forge: { t: { m0: 6 } }, refund: 6 });
    expect(temperRefund(10, 4)).toBe(16);
    expect(temperRefund(7, 6)).toBe(3);
    expect(temperRefund(6, 6)).toBe(0);
  });

  test('a 3-line item at 10: 6, each line its share, 12 essences back', () => {
    expect(trimmedTempers({ t: { m0: 5, m1: 3, m2: 2 } }, 3)).toEqual({ forge: { t: { m0: 3, m1: 2, m2: 1 } }, refund: 12 });
    // Its upgrade and head stay; a brick's Hellforge used stays, a state re-tempered after it.
    expect(trimmedTempers({ t: { m0: 10 }, up: 1, hf: 1, h: 'abcdefabcdefabcd' }, 3)).toEqual({ forge: { t: { m0: 6 }, up: 1, hf: 1, h: 'abcdefabcdefabcd' }, refund: 12 });
  });

  test("a god tier's 20 on a 3-line item: 12, refunding the tempers trimmed before the doubling (held 6 to 9)", () => {
    expect(trimmedTempers({ t: { m0: 10, m1: 6, m2: 4 }, hf: 1 }, 3)).toEqual({ forge: { t: { m0: 6, m1: 4, m2: 2 }, hf: 1 }, refund: 12 });
    // On a 5-line item, 20 is its most: untouched.
    expect(trimmedTempers({ t: { m0: 20 }, hf: 1 }, 5)).toBeNull();
  });

  test('once: a state the rules reach is never trimmed, a trimmed one included', () => {
    for (const [forge, lines] of [[{ t: { m0: 6 } }, 3], [{ t: { m0: 8, m1: 4 }, hf: 1 }, 3], [{ t: { m0: 10 } }, 5], [{ t: { m0: 3 }, hf: 1 }, 3], [{}, 0]] as [ForgeState, number][]) {
      expect(trimmedTempers(forge, lines)).toBeNull();
    }
    const cut = trimmedTempers({ t: { m0: 9, m1: 7, m2: 4 }, hf: 1 }, 3)!;
    expect(t(cut.forge)).toBe(12);
    expect(trimmedTempers(cut.forge, 3)).toBeNull();
    const plain = trimmedTempers({ t: { m0: 9 } }, 1)!;
    expect(plain).toEqual({ forge: { t: { m0: 2 } }, refund: temperRefund(9, 2) });
    expect(trimmedTempers(plain.forge, 1)).toBeNull();
  });

  test('a pre-cap item (20261105.1) is first held to HOR-6667\'s 10 or 20 with no refund, as decided then, then to its own cap', () => {
    // 37 tempers, no Hellforge: HOR-6667 made it a god tier's 20; the 3-line item's 12, refunding held 6 to 9.
    const cut = trimmedTempers({ t: { m0: 37 } }, 3)!;
    expect(cut).toEqual({ forge: { t: { m0: 12 }, hf: 1 }, refund: 12 });
    // 14 with no Hellforge on a 5-line item: HOR-6667's 10, nothing owed.
    expect(trimmedTempers({ t: { m0: 14 } }, 5)).toEqual({ forge: { t: { m0: 10 } }, refund: 0 });
  });

  test('any state comes out one the rules reach, never more on a line than it held, its refund what it lost, and is trimmed once', () => {
    let state = 11;
    const random = () => ((state = (state * 16807) % 2147483647) / 2147483647);
    for (let k = 0; k < 5000; k++) {
      const lineCount = 1 + Math.floor(random() * 6);
      const t: Record<string, number> = {};
      for (let i = 0; i < lineCount; i++) if (random() < 0.8) t[`m${i}`] = 1 + Math.floor(random() * (random() < 0.1 ? 60 : 12));
      const before: ForgeState = { ...(Object.keys(t).length && { t }), ...(random() < 0.4 && { hf: 1 as const }), ...(random() < 0.2 && { up: 1 }) };
      const cut = trimmedTempers(before, lineCount);
      const cap = temperCap(lineCount);
      if (!cut) {
        expect(heldTempers(before)).toBeLessThanOrEqual(before.hf ? 2 * cap : cap);
        continue;
      }
      const after = cut.forge;
      expect(trimmedTempers(after, lineCount)).toBeNull();
      expect(heldTempers(after)).toBeLessThanOrEqual(after.hf ? 2 * cap : cap);
      expect(after.up).toBe(before.up);
      for (const [key, n] of Object.entries(after.t ?? {})) expect(n).toBeLessThanOrEqual(t[key]);
      expect(cut.refund).toBeGreaterThanOrEqual(0);
      // The online check takes it on an item of as many lines (a ring, which has no base to upgrade to).
      const { up: _up, ...plain } = after;
      expect(forgeFault(ring(lineCount, plain))).toBeNull();
    }
  });

  test('on the game\'s item: trimmed in place, the refund owed on it, its last-temper mark gone', () => {
    const item = ring(3, { t: { m0: 10 } });
    item.forgeLast = 'm0';
    item.forgeOwed = 4;
    expect(trimItemForge(item)).toBe(12);
    expect(item).toMatchObject({ forge: { t: { m0: 6 } }, forgeOwed: 16 });
    expect(item.forgeLast).toBeUndefined();
    expect(trimItemForge(item)).toBe(0);
    expect(item.forgeOwed).toBe(16);
  });
});

describe('the save comes up to version 19: its items trimmed once, offline and on the online server (HOR-7782)', () => {
  /** A version 18 save as an older build stored it, round-tripped through JSON. */
  function oldSave(): Record<string, unknown> {
    const save = saveWith(ring(3, { t: { m0: 7, m1: 3 }, h: '0123456789abcdef' }, 'kring0000003'));
    save.inventoryByClass[HERO]!.push({ ...ring(5, { t: { m0: 10 } }, 'kring0000005'), at: { x: 2, y: 0 } });
    save.stashTabs.shared1 = [{ ...ring(2, { t: { m1: 9 }, hf: 1 }, 'kring0000002'), at: { x: 0, y: 0 } }];
    const raw = JSON.parse(JSON.stringify(save)) as Record<string, unknown>;
    raw.version = 18;
    return raw;
  }

  test('the server\'s migration (the account object\'s) trims each, owes the refund on it, and leaves the rest as it was', () => {
    expect(SAVE_VERSION).toBeGreaterThanOrEqual(19);
    const up = serverRules.upgrade(oldSave() as never, new Map()) as unknown as Save;
    expect(up.version).toBe(SAVE_VERSION);
    const three = worn(up);
    expect(three.forge).toEqual({ t: { m0: 4, m1: 2 }, h: '0123456789abcdef' });
    expect(three.forgeOwed).toBe(temperRefund(10, 6));
    // The 5-line ring at 10 is at its cap: untouched, nothing owed.
    const five = up.inventoryByClass[HERO]!.find((i) => i.id === 'kring0000005')!;
    expect(five.forge).toEqual({ t: { m0: 10 } });
    expect(five.forgeOwed).toBeUndefined();
    // A 2-line ring re-tempered to 9 after a brick: 4, held 4 to 8 refunded.
    const two = up.stashTabs.shared1!.find((i) => i.id === 'kring0000002')!;
    expect(two.forge).toEqual({ t: { m1: 4 }, hf: 1 });
    expect(two.forgeOwed).toBe(temperRefund(9, 4));
    // Written and read again (at 19): the same save, nothing trimmed or owed twice.
    const again = serverRules.upgrade(JSON.parse(JSON.stringify(up)), new Map()) as unknown as Save;
    expect(JSON.parse(JSON.stringify(again))).toEqual(JSON.parse(JSON.stringify(up)));
    // Every item it holds passes the online item check.
    for (const item of [three, five, two]) expect(forgeFault(item)).toBeNull();
  });

  test("a version 16 save, live's (build 20261105.3, before six shared tabs), comes up to 19 in one step: trimmed once, every item where it was (HOR-7924)", () => {
    // A live player's save takes 16 → 18 → 19 in one read: the six shared tabs and the Forge's cap together.
    const raw = oldSave();
    raw.version = 16;
    const tabs = raw.stashTabs as Record<string, unknown>;
    for (const tab of ['shared4', 'shared5', 'shared6']) delete tabs[tab];
    const up = serverRules.upgrade(raw as never, new Map()) as unknown as Save;
    const v18 = serverRules.upgrade(oldSave() as never, new Map()) as unknown as Save;
    expect(up.version).toBe(SAVE_VERSION);
    expect(worn(up).forge).toEqual({ t: { m0: 4, m1: 2 }, h: '0123456789abcdef' });
    expect(worn(up).forgeOwed).toBe(temperRefund(10, 6));
    expect(up.stashTabs.shared1!.find((i) => i.id === 'kring0000002')).toMatchObject({ forge: { t: { m1: 4 }, hf: 1 }, forgeOwed: temperRefund(9, 4), at: { x: 0, y: 0 } });
    // The same save as a version 18 one comes up to: nothing of the jump's own.
    expect(JSON.parse(JSON.stringify(up))).toEqual(JSON.parse(JSON.stringify(v18)));
    // And on the device: loadSave's read of the same save, sealed as live wrote it, trimmed once and never marked edited.
    if (typeof localStorage === 'undefined') return;
    localStorage.clear();
    localStorage.setItem('d2-survivors/save/v1', sealedJson(raw));
    const read = loadSave(HERO);
    expect(JSON.parse(JSON.stringify(read))).toEqual(JSON.parse(JSON.stringify(up)));
    localStorage.clear();
  });

  test('a version 19 save is never trimmed again, even one holding more (no second refund)', () => {
    const raw = oldSave();
    raw.version = 19;
    const up = serverRules.upgrade(raw as never, new Map()) as unknown as Save;
    expect(worn(up).forge).toEqual({ t: { m0: 7, m1: 3 }, h: '0123456789abcdef' });
    expect(worn(up).forgeOwed).toBeUndefined();
  });

  test('items with their tempers under their caps, old saves\' included, round-trip unchanged', () => {
    const save = saveWith(ring(3, { t: { m0: 2, m1: 1 }, up: 1 }));
    const raw = JSON.parse(JSON.stringify(save)) as Record<string, unknown>;
    raw.version = 18;
    const up = serverRules.upgrade(raw as never, new Map()) as unknown as Save;
    expect(worn(up).forge).toEqual({ t: { m0: 2, m1: 1 }, up: 1 });
    expect(worn(up).forgeOwed).toBeUndefined();
  });
});

describe('offline: the device loads a version 18 save once trimmed, and writes it back at 19 (HOR-7782)', () => {
  const KEY = 'd2-survivors/save/v1';

  test.skipIf(typeof localStorage === 'undefined')('the trim and the refund owed on the item, kept as written; read again, nothing more', () => {
    localStorage.clear();
    const save = saveWith(ring(3, { t: { m0: 10 } }, 'kring0000010'));
    const raw = JSON.parse(JSON.stringify(save)) as Record<string, unknown>;
    raw.version = 18;
    localStorage.setItem(KEY, JSON.stringify(raw));
    const read = loadSave(HERO);
    expect(worn(read)).toMatchObject({ forge: { t: { m0: 6 } }, forgeOwed: 12 });
    writeSave(read);
    expect((JSON.parse(localStorage.getItem(KEY)!) as { version: number }).version).toBe(SAVE_VERSION);
    const again = loadSave(HERO);
    expect(worn(again)).toMatchObject({ forge: { t: { m0: 6 } }, forgeOwed: 12 });
    localStorage.clear();
  });
});

describe('online, the refund owed on an item is paid by a save action, once (HOR-7782)', () => {
  /** A version 18 save wearing a 3-line ring at 10, brought up to 19 by the online server's migration. */
  const migrated = (essences = 0) => {
    const save = saveWith(ring(3, { t: { m0: 10 } }, 'kring0000012'), essences);
    const raw = JSON.parse(JSON.stringify(save)) as Record<string, unknown>;
    raw.version = 18;
    return serverRules.upgrade(raw as never, new Map()) as unknown as Save;
  };
  const refund = (save: Save, s = seed++) => apply(save, { kind: 'forgeRefund', cls: HERO, seed: s, stamp: s });

  test('its 12 essences go into the count (HOR-8315), the item owes nothing more, and a second pays nothing', () => {
    const up = migrated();
    expect(worn(up).forgeOwed).toBe(12);
    expect(essencesOf(up, HERO)).toBe(0);
    const paid = refund(up);
    expect(paid.ok && paid.done.count).toBe(12);
    if (!paid.ok) throw new Error(paid.error);
    expect(essencesOf(paid.save, HERO)).toBe(12);
    expect(worn(paid.save).forgeOwed).toBeUndefined();
    // Once: nothing owed now, so nothing to pay, nothing written.
    expect(refund(paid.save)).toMatchObject({ ok: false, error: 'nothing' });
    // The same action from the same seed makes the same save (the copy following the server).
    const again = refund(up, 777);
    const twice = refund(up, 777);
    expect(again.ok && twice.ok && JSON.stringify(again.save)).toBe(twice.ok && JSON.stringify(twice.save));
  });

  test('onto a stack first, into the count: with the inventory and the stash full, all of it paid (HOR-8315)', () => {
    // A stack of 95 in the count, the inventory and every stash tab full: the count always has room, so all 12 are paid,
    // 4 onto the stack and 8 as a stack of their own, and nothing stays owed.
    const up = migrated(95);
    const filler = (n: number, at: { x: number; y: number }) => ({ ...ring(1, undefined, `kfill${String(n).padStart(7, '0')}`), at });
    const full = (w: number, h: number) => {
      const out: Item[] = [];
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) out.push(filler(out.length + 1000 * (w + h + y), { x, y }));
      return out;
    };
    up.inventoryByClass[HERO] = full(10, 4);
    let n = 0;
    for (const tab of ['shared1', 'shared2', 'shared3', 'shared4', 'shared5', 'shared6', HERO] as const) up.stashTabs[tab] = full(10, 12).map((it) => ({ ...it, id: `kstash${String(n++).padStart(6, '0')}` }));
    const paid = refund(up);
    if (!paid.ok) throw new Error(paid.error);
    expect(paid.done.count).toBe(12);
    expect(essencesOf(paid.save, HERO)).toBe(107);
    expect(paid.save.essences!.map((it) => it.count)).toEqual([99, 8]);
    expect(worn(paid.save).forgeOwed).toBeUndefined();
    // Nothing owed now: refused, nothing written.
    expect(refund(paid.save)).toMatchObject({ ok: false, error: 'nothing' });
  });

  test('the online server reads the action: the class alone, anything else dropped', async () => {
    const { readAction } = await import('../src/game/online/actionCheck.ts');
    expect(readAction({ kind: 'forgeRefund', cls: HERO, count: 999 })).toEqual({ kind: 'forgeRefund', cls: HERO });
    expect(readAction({ kind: 'forgeRefund', cls: 'nobody' })).toBeNull();
  });
});

describe('the online item check holds an item to its own cap (HOR-7782)', () => {
  test('past the cap is a fault, but for a god tier\'s twice the cap', () => {
    expect(forgeFault(ring(3, { t: { m0: 6 } }))).toBeNull();
    expect(forgeFault(ring(3, { t: { m0: 7 } }))).toBe('7 tempers, past what the Forge gives');
    expect(forgeFault(ring(3, { t: { m0: 8, m1: 4 }, hf: 1 }))).toBeNull();
    // A trim's share may leave a god tier's lines uneven.
    expect(forgeFault(ring(3, { t: { m0: 7, m1: 5 }, hf: 1 }))).toBeNull();
    expect(forgeFault(ring(3, { t: { m0: 10 }, hf: 1 }))).toBe('10 tempers, past what the Forge gives');
    expect(forgeFault(ring(5, { t: { m0: 20 }, hf: 1 }))).toBeNull();
    expect(itemTemperLines(ring(3))).toHaveLength(3);
  });
});

// ——— A crafted item's sockets and Cannot Be Frozen (HOR-9024) ———

/**
 * A crafted item of Tools of the Trade, worn on the ring slot's place in a save (the save action finds it there): 4
 * temper lines as D2 stats, its socket line's sockets and its Cannot Be Frozen where asked, its recipe naming them.
 */
function crafted(opts: { sockets?: boolean; cbf?: boolean; rarity?: Item['rarity'] } = {}, forge?: ForgeState): Item {
  const { sockets = true, cbf = true, rarity = 'crafted' } = opts;
  const stats = [
    { stat: 'strength', value: 20 },
    { stat: 'maxhp', value: 60 },
    { stat: 'item_fastercastrate', value: 20 },
    { stat: 'fireresist', value: 30 },
    ...(cbf ? [{ stat: 'item_cannotbefrozen', value: 1 }] : []),
  ];
  const lines: [string, number][] = [['a:g1:strength', 3], ['a:g2:life', 3], ['a:g3:fcr', 3], ['a:g4:fireResist', 3], ...(sockets ? [['s', 3] as [string, number]] : []), ...(cbf ? [['u:item_cannotbefrozen|', 3] as [string, number]] : [])];
  return {
    id: 'kcraft000001', base: 'Ring', type: 'ring', rarity, name: 'Craft Loop', level: 905, mods: [], stats,
    ...(sockets && { sockets: 2 }),
    ...(rarity === 'crafted' && { craft: { lines, seed: 5 } }),
    ...(forge && { forge }),
  } as Item;
}

describe("a crafted item's socket line and Cannot Be Frozen count toward its cap (HOR-9024, the owner, 3 Dec: \"Yes, count them\")", () => {
  test('the rule: 4 temper lines with both are 6 lines, 10 tempers; each alone 5; on any other rarity, or with no temper line, nothing more', () => {
    const lines = linesOf(4);
    const both = { recipe: ['a:x', 's', 'u:item_cannotbefrozen|'], stats: ['strength', 'item_cannotbefrozen'] };
    expect(capLineCount(lines, 'crafted', both.recipe, both.stats)).toBe(6);
    expect(temperCap(capLineCount(lines, 'crafted', both.recipe, both.stats))).toBe(10);
    expect(capLineCount(lines, 'crafted', ['a:x', 's'], ['strength'])).toBe(5);
    expect(capLineCount(lines, 'crafted', ['a:x', 'u:item_cannotbefrozen|'], ['item_cannotbefrozen'])).toBe(5);
    expect(capLineCount(lines, 'crafted')).toBe(4);
    // A unique's, a runeword's, a rare's sockets or Cannot Be Frozen: their temper lines alone, as before.
    for (const rarity of ['unique', 'runeword', 'set', 'rare'] as const) expect(capLineCount(lines, rarity, both.recipe, both.stats), rarity).toBe(4);
    expect(capLineCount([], 'crafted', both.recipe, both.stats)).toBe(0);
    // Cannot Be Frozen is never a temper line itself, so it never counts twice.
    expect(temperLines([{ stat: 'item_cannotbefrozen', value: 1 }], true)).toEqual([]);
  });

  test('the game reads it off the item: 6 lines and 10 tempers with both, 4 lines and 8 without; a unique with sockets and Cannot Be Frozen unchanged', () => {
    expect(itemTemperLines(crafted())).toHaveLength(4);
    expect(itemCapLines(crafted())).toBe(6);
    expect(itemCapLines(crafted({ sockets: false }))).toBe(5);
    expect(itemCapLines(crafted({ cbf: false }))).toBe(5);
    expect(itemCapLines(crafted({ sockets: false, cbf: false }))).toBe(4);
    // A unique with the same stats and sockets: its 4 temper lines alone, cap 8.
    const unique = crafted({ rarity: 'unique' });
    expect(unique.sockets).toBe(2);
    expect(itemCapLines(unique)).toBe(4);
    // The anvil, the box and the trim count alike.
    expect(anvilView(crafted({}, { t: { s0: 8 } }), 9)).toMatchObject({ lineCount: 6, cap: 10, most: 10, temper: { open: true, full: false }, hellforge: { open: false } });
    expect(anvilView(crafted({}, { t: { s0: 10 } }), 9)).toMatchObject({ cap: 10, temper: { open: false, full: true }, hellforge: { open: true } });
    expect(anvilView(crafted({ sockets: false, cbf: false }, { t: { s0: 8 } }), 9)).toMatchObject({ lineCount: 4, cap: 8, temper: { full: true }, hellforge: { open: true } });
    expect(anvilView(unique, 9)).toMatchObject({ lineCount: 4, cap: 8 });
    expect(itemTemperMost(crafted({}, { t: { s0: 10 } }))).toBe(10);
    expect(describeItem(crafted({}, { t: { s0: 9 } }), HERO, 40).lines.some((l) => l.text === 'Tempered (9/10)')).toBe(true);
    // A brick re-tempered to 10 is at the cap of 10: the Hellforge takes it again (HOR-9015); a god tier's 20 it doesn't.
    expect(anvilView(crafted({}, { t: { s0: 10 }, hf: 1 }), 9).hellforge).toMatchObject({ open: true, used: false });
    expect(anvilView(crafted({}, { t: { s0: 20 }, hf: 1 }), 9).hellforge).toMatchObject({ open: false, used: true });
    // A save's trim (meta.ts upgradeSave) leaves a crafted item at its new cap as it is; a unique at 10 still comes down to 8.
    const at10 = crafted({}, { t: { s0: 10 } });
    expect(trimItemForge(at10)).toBe(0);
    expect(at10.forge).toEqual({ t: { s0: 10 } });
    const unique10 = crafted({ rarity: 'unique' }, { t: { s0: 10 } });
    expect(trimItemForge(unique10)).toBeGreaterThan(0);
    expect(heldTempers(unique10.forge)).toBe(8);
  });

  test('the save action tempers it past 8 to 10, then refuses; the Hellforge opens at 10 (forgeTry with its cap lines)', () => {
    let save = saveWith(crafted({}, { t: { s0: 8 } }));
    let landed = 0;
    for (let s = 1; landed < 2 && s < 500; s++) {
      const r = act(save, 'temper', s);
      expect(r.ok, `try ${s}`).toBe(true);
      if (r.ok) save = r.save;
      if (r.ok && r.done.forge!.outcome === 'took') landed++;
    }
    expect(heldTempers(worn(save).forge)).toBe(10);
    expect(act(save, 'temper')).toMatchObject({ ok: false, error: 'forge:full' });
    expect(forgeFault(worn(save))).toBeNull();
    expect(act(save, 'hellforge')).toMatchObject({ ok: true });
    // Without its socket line and Cannot Be Frozen: full at 8, as before; a unique with sockets too.
    expect(act(saveWith(crafted({ sockets: false, cbf: false }, { t: { s0: 8 } })), 'temper')).toMatchObject({ ok: false, error: 'forge:full' });
    expect(act(saveWith(crafted({ rarity: 'unique' }, { t: { s0: 8 } })), 'temper')).toMatchObject({ ok: false, error: 'forge:full' });
    // The rules alone, as the old service calls them: the cap lines given, or its temper lines' count by default.
    expect(forgeTry('temper', linesOf(4), { t: { m0: 8 } }, draws(0), '', 'crafted', undefined, 6)).toMatchObject({ outcome: 'took' });
    expect(forgeTry('temper', linesOf(4), { t: { m0: 8 } }, draws(0), '', 'crafted')).toEqual({ refused: 'full' });
    expect(forgeTry('hellforge', linesOf(4), { t: { m0: 8 } }, draws(0), '', 'crafted', undefined, 6)).toEqual({ refused: 'not_yet' });
  });

  test("the online server's check takes 10 tempers on it, refuses 11, and holds one without them, and a unique, to 8", () => {
    expect(forgeFault(crafted({}, { t: { s0: 10 } }))).toBeNull();
    expect(forgeFault(crafted({}, { t: { s0: 20 }, hf: 1 }))).toBeNull();
    expect(forgeFault(crafted({}, { t: { s0: 11 } }))).toBe('11 tempers, past what the Forge gives');
    expect(forgeFault(crafted({ sockets: false, cbf: false }, { t: { s0: 8 } }))).toBeNull();
    expect(forgeFault(crafted({ sockets: false, cbf: false }, { t: { s0: 9 } }))).toBe('9 tempers, past what the Forge gives');
    expect(forgeFault(crafted({ rarity: 'unique' }, { t: { s0: 9 } }))).toBe('9 tempers, past what the Forge gives');
  });

  test('the leaderboard\'s packed item counts alike (packedCapLines)', () => {
    const packed = (item: Item): PackedItem => ({
      i: item.id, b: item.base, t: item.type, r: item.rarity === 'crafted' ? 'c' : 'u', n: item.name, l: item.level,
      s: item.stats!.map((st) => [st.stat, st.value]), ...(item.craft && { x: [item.craft.lines, item.craft.seed] }),
    });
    expect(packedCapLines(packed(crafted()))).toBe(6);
    expect(packedCapLines(packed(crafted({ cbf: false })))).toBe(5);
    expect(packedCapLines(packed(crafted({ rarity: 'unique' })))).toBe(4);
  });
});

// ——— The old leaderboard service, for builds before HOR-7493 ———

const PLAYER = 'forge_cap_player_7782_01';
const START = Date.parse('2026-11-12T12:00:00Z');
/** A rare ring with 2 temper lines: its cap is 4. */
const RING: PackedItem = { i: 'kx1y2z3m0abc', b: 'Ring', t: 'ring', r: 'r', n: 'Rune Loop', l: 40, m: [['strength', 15], ['fcr', 10]] };

function body(text: string): AsyncIterable<Uint8Array> {
  return (async function* () {
    yield new TextEncoder().encode(text);
  })();
}

function service(draws: number[]) {
  const store: RunStore = fresh();
  const logs: string[] = [];
  const handle = leaderboardHandler({ origins: ['https://d2survivors.example'], acceptDev: false }, { store, now: () => START, log: (l) => logs.push(l), checks: new Checks(store.checks), forgeDraw: () => draws.shift() ?? 0 });
  const forge = async (item: PackedItem, act: string, f?: ForgeState, claim?: string, v = 2) => {
    const r = await handle({
      method: 'POST',
      url: '/api/leaderboard/forge',
      address: '203.0.113.9',
      headers: { contentType: 'application/json', origin: 'https://d2survivors.example', fetchSite: 'same-origin' },
      body: body(JSON.stringify({ v, player: PLAYER, act, item: { ...item, ...(f && { f }) }, ...(claim && { claim }) })),
    } satisfies LbRequest);
    return { status: r.status, json: JSON.parse(r.body) as Record<string, unknown> & { forge?: ForgeState } };
  };
  return { store, logs, forge };
}

describe.each(STORES)('the old service on %s: the new cap, and a record past it trimmed once with its refund owed (HOR-7782)', (_name, kind) => {
  beforeEach(() => storeKind(kind));

  test('a record at 10 on a 2-line ring: 4, a new head, 16 essences owed till claimed, a run in the old state still ranking', async () => {
    const { store, forge, logs } = service([0.1, 0.1, 0]);
    const key = forgeKey(await publicId(PLAYER), false);
    const old: ForgeState = { t: { m0: 6, m1: 4 } };
    const was: ForgeState = { ...old, h: forgeHead(key, RING.i, 30, old) };
    store.forge.set(key, RING.i, { print: forgePrint(RING), forge: was, tries: 30, seen: START - 3600_000, spent: 30 });
    // A run played in the old state, sent after the trim: it ranks, as one waiting in the queue.
    const run = { hero: { gear: [{ slot: 'ring1', item: { ...RING, f: was } }] } };
    expect(forgeFaults(store.forge, key, run, START - 60_000, START, (l) => logs.push(l))).toEqual([]);
    const row = store.forge.get(key, RING.i)!;
    expect(row.forge.t).toEqual({ m0: 2, m1: 2 });
    expect(row).toMatchObject({ owed: 16, spent: 14, tries: 30 });
    expect(row.past?.[0]).toMatchObject({ h: was.h, trim: 1 });
    expect(logs.filter((l) => l.includes('trimmed to the cap') && l.includes('16 essences owed back'))).toHaveLength(1);
    // The look an older build makes: the trimmed state with its new head, and the essences owed.
    const look = await forge(RING, 'look', was);
    expect(look.json).toMatchObject({ outcome: 'look', owed: 16, forge: { t: { m0: 2, m1: 2 } } });
    expect(look.json.forge!.h).not.toBe(was.h);
    // Once: read again, the same; no second refund.
    expect((await forge(RING, 'look', was)).json).toEqual(look.json);
    expect(logs.filter((l) => l.includes('trimmed to the cap'))).toHaveLength(1);
    // A version 1 call (20261105.1's game) reads it too.
    expect((await forge(RING, 'look', was, undefined, 1)).json).toMatchObject({ forge: { t: { m0: 2, m1: 2 } } });
    // The claim takes the 16 once (HOR-6743's path); its retry is told the same.
    expect((await forge(RING, 'claim', look.json.forge, '0123456789abcdef')).json).toMatchObject({ outcome: 'claimed', owed: 16 });
    expect((await forge(RING, 'claim', look.json.forge, '0123456789abcdef')).json).toMatchObject({ outcome: 'claimed', owed: 16 });
    expect((await forge(RING, 'claim', look.json.forge, 'fedcba9876543210')).json).toMatchObject({ owed: 0 });
    // At its cap, Temper is refused with nothing spent; the Hellforge takes it at 4. The trim counted no try (no lock).
    expect((await forge(RING, 'temper', look.json.forge)).json).toEqual({ error: 'refused', why: 'full' });
    expect((await forge(RING, 'hellforge', look.json.forge)).json).toMatchObject({ ok: true, outcome: 'brick' });
    expect(store.forge.get(key, RING.i)!.locked).toBeUndefined();
  });

  test('a god tier\'s 20 on the 2-line ring: 8, owed what the undoubled tempers held 4 to 9 cost', async () => {
    const { store, forge } = service([]);
    const key = forgeKey(await publicId(PLAYER), false);
    const old: ForgeState = { t: { m0: 12, m1: 8 }, hf: 1 };
    store.forge.set(key, RING.i, { print: forgePrint(RING), forge: { ...old, h: forgeHead(key, RING.i, 40, old) }, tries: 40, seen: START, spent: 40 });
    const look = await forge(RING, 'look', old);
    expect(look.json).toMatchObject({ owed: temperRefund(10, 4), forge: { t: { m0: 5, m1: 3 }, hf: 1 } });
    // An older build's (version 1) answer leaves `hf` out, as it always did.
    expect((await forge(RING, 'look', old, undefined, 1)).json.forge!.hf).toBeUndefined();
  });

  test('a record at its cap or under it is left exactly as it was', async () => {
    const { store, forge } = service([]);
    const key = forgeKey(await publicId(PLAYER), false);
    const old: ForgeState = { t: { m0: 3, m1: 1 } };
    const row = { print: forgePrint(RING), forge: { ...old, h: forgeHead(key, RING.i, 9, old) }, tries: 9, seen: START, spent: 9 };
    store.forge.set(key, RING.i, row);
    await forge(RING, 'look', row.forge);
    expect(store.forge.get(key, RING.i)).toEqual(row);
  });

  test('a new try under the new rules: Temper stops at the ring\'s cap of 4', async () => {
    const { forge } = service([0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    let f: ForgeState | undefined;
    for (let i = 0; i < 4; i++) f = (await forge(RING, 'temper', f)).json.forge;
    expect(t(f)).toBe(4);
    expect((await forge(RING, 'temper', f)).json).toEqual({ error: 'refused', why: 'full' });
    // Undo is the game's save action alone: an older build never sends it, and the service refuses it.
    expect((await forge(RING, 'undo', f)).status).toBe(400);
  });
});

describe('withTemper still stacks on one line past nothing but the cap', () => {
  test('a line may hold the whole cap', () => {
    expect(withTemper(withTemper(undefined, 'm0'), 'm0')).toEqual({ t: { m0: 2 } });
  });
});
