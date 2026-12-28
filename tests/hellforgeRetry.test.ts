// HOR-9015 (the owner, 3 Dec: "ok lets do that. lets not brick items and "unbrick" existing items"): a brick still
// takes every temper, but it no longer uses up the item's Hellforge. Tempered back to its cap, the item can go to the
// Hellforge again, as often as it bricks; a god tier closes it while the item holds that doubling, Upgraded or not
// (Cleaned, it goes again since HOR-9247: tests/hellforgeCleanReopens.test.ts). A god tier is marked on
// the Forge state (`g`), as the save can't tell one by counting: HOR-9024 raised crafted items' caps, so a god tier made
// at the old cap may hold no more than the new one. Items from before it are
// marked once as the save comes up to version 23 (meta.ts GOD_TIER_VERSION): `hf` and more than the cap counted from
// their temper lines alone, the one every god tier before HOR-9024 was made at. An item bricked before gets its
// Hellforge back as it stands.
import { describe, expect, test } from 'vitest';
import { itemCapLines, itemTemperLines, markGodTier } from '../src/game/forge.ts';
import { anvilView } from '../src/game/forgeView.ts';
import { describeItem, makeEssence, readItem, TERROR_ESSENCE, type Item } from '../src/game/items.ts';
import { essencesOf } from '../src/game/forgeAnvil.ts';
import { apply } from '../src/game/saveActions.ts';
import { GOD_TIER_VERSION, SAVE_VERSION, type Save } from '../src/game/meta.ts';
import { forgeFault } from '../src/game/online/itemCheck.ts';
import { serverRules } from '../src/game/online/serverRules.ts';
import { cleaned, forgeTry, hellforgeDone, hellforgeOpen, readForge, temperCap, temperLines, temperMost, type ForgeState, type RawLine } from '../src/leaderboard/forge.ts';

const raw = (n: number): RawLine[] => ['strength', 'fcr', 'fireResist', 'coldResist', 'dexterity'].slice(0, n).map((stat, i) => ({ stat, value: 10 + i }));
/** A rare ring's 3 temper lines: its cap is 6, twice it 12 after a god tier. */
const LINES = temperLines(raw(3), false);
const draws = (fate: number, take = 0, pick = 0) => ({ take, pick, fate });

/** A rare ring of 3 temper lines with `forge`. */
function ring(forge?: ForgeState): Item {
  const mods = raw(3).map(({ stat, value }) => ({ stat, value }));
  return { id: 'kring0009015', base: 'Ring', type: 'ring', rarity: 'rare', name: 'Rune Loop', level: 40, mods, ...(forge && { forge }) } as Item;
}

/** `forge` tempered up to the ring's cap of 6, every temper taking (take 0) on the line each pick lands on. */
function temperedToCap(forge: ForgeState | undefined): ForgeState {
  let state = forge;
  for (let i = 0; i < 6; i++) {
    const tried = forgeTry('temper', LINES, state, draws(0, 0, (i % 3) / 3));
    if (!('forge' in tried) || tried.outcome !== 'took') throw new Error(`temper ${i} didn't take: ${JSON.stringify(tried)}`);
    state = tried.forge;
  }
  return state!;
}

/** The Hellforge's try on `forge`, its fate `fate` (under 0.3 a brick, else god tier). */
const hellforge = (forge: ForgeState | undefined, fate: number) => forgeTry('hellforge', LINES, forge, draws(fate));
const forgeOf = (tried: ReturnType<typeof forgeTry>): ForgeState => {
  if (!('forge' in tried)) throw new Error(`refused: ${JSON.stringify(tried)}`);
  return tried.forge;
};

describe('a brick leaves the Hellforge to try again at the cap (HOR-9015)', () => {
  test('a brick takes every temper and the Hellforge opens again once the item is back at its cap', () => {
    const atCap = temperedToCap(undefined);
    expect(hellforgeOpen(atCap, 3)).toBe(true);
    const brick = hellforge(atCap, 0.1);
    expect(brick).toMatchObject({ outcome: 'brick' });
    const bricked = forgeOf(brick);
    expect(bricked).toEqual({ hf: 1 });
    // Under its cap it waits for the cap, as any item does.
    expect(hellforgeOpen(bricked, 3)).toBe(false);
    expect(hellforge(bricked, 0.9)).toEqual({ refused: 'not_yet' });
    expect(hellforge({ t: { m0: 5 }, hf: 1 }, 0.9)).toEqual({ refused: 'not_yet' });
    // Back at its cap: open again, and a second brick is no different.
    const again = temperedToCap(bricked);
    expect(hellforgeOpen(again, 3)).toBe(true);
    expect(hellforgeDone(again, 3)).toBe(false);
    const second = forgeOf(hellforge(again, 0.2));
    expect(second).toEqual({ hf: 1 });
    const third = temperedToCap(second);
    expect(hellforgeOpen(third, 3)).toBe(true);
    // Its god tier at last: every temper doubled, twice its cap the most.
    const god = hellforge(third, 0.9);
    expect(god).toMatchObject({ outcome: 'god' });
    expect(temperMost(forgeOf(god), 3)).toBe(12);
  });

  test('a god tier closes it for good: refused as used, nothing spent, Upgrade keeps it closed', () => {
    const god = forgeOf(hellforge(temperedToCap(undefined), 0.9));
    expect(god).toEqual({ t: { m0: 4, m1: 4, m2: 4 }, hf: 1, g: 1 });
    expect(hellforgeDone(god, 3)).toBe(true);
    expect(hellforgeOpen(god, 3)).toBe(false);
    expect(hellforge(god, 0.9)).toEqual({ refused: 'used' });
    expect(forgeTry('temper', LINES, god, draws(0))).toEqual({ refused: 'full' });
    // An upgrade keeps every temper, so it keeps its god tier and its Hellforge closed.
    expect(hellforge({ ...god, up: 1 }, 0.9)).toEqual({ refused: 'used' });
  });

  test('its mark (`g`) is what closes it: Upgrade keeps it, a save and a record hold it, and Clean takes it off (HOR-9247)', () => {
    const god = forgeOf(hellforge(temperedToCap(undefined), 0.9));
    expect(god.g).toBe(1);
    expect(hellforge({ ...god, up: 1 }, 0.9)).toEqual({ refused: 'used' });
    expect(anvilView(ring(god), 9, 'sorceress', 40).hellforge).toMatchObject({ open: false, used: true });
    // A save and a record hold the mark; nothing but 1 reads.
    expect(readForge({ t: { m0: 4 }, hf: 1, g: 1 })).toEqual({ t: { m0: 4 }, hf: 1, g: 1 });
    expect(readForge({ hf: 1, g: 2 })).toBeNull();
    // Cleaned, the item is as it rolled: its Hellforge opens again at its cap (tests/hellforgeCleanReopens.test.ts).
    expect(forgeOf(forgeTry('clean', LINES, god, draws(0)))).toEqual({});
    expect(cleaned({ t: { m0: 4 }, hf: 1, g: 1 })).toEqual({});
    expect(temperMost(temperedToCap({}), 3)).toBe(6);
  });
});

describe('items bricked before this change get their Hellforge back, with no migration (HOR-9015)', () => {
  test('an old bricked item read from a save: open again at its cap, its box and its anvil saying so', () => {
    // As a save before HOR-9015 holds a brick: `hf` alone, then tempered back up to 2 and to its cap of 6.
    for (const forge of [{ hf: 1 }, { t: { m0: 2 }, hf: 1 }, { t: { m0: 4, m2: 2 }, hf: 1 }]) {
      const item = readItem(JSON.parse(JSON.stringify(ring(forge as ForgeState))))!;
      expect(item.forge).toEqual(forge);
      // The online server's item check takes it as it is: nothing to migrate.
      expect(forgeFault(item)).toBeNull();
    }
    const old = readItem(JSON.parse(JSON.stringify(ring({ t: { m0: 4, m2: 2 }, hf: 1 }))))!;
    const view = anvilView(old, 9, 'sorceress', 40);
    expect(view.hellforge).toMatchObject({ open: true, used: false });
    expect(view.temper).toMatchObject({ open: false, full: true });
    expect(view.most).toBe(6);
    // The try itself: the Hellforge takes it.
    expect(hellforge(old.forge, 0.9)).toMatchObject({ outcome: 'god', forge: { t: { m0: 8, m2: 4 }, hf: 1, g: 1 } });
    // Its box says its tempers and nothing of the brick it had (HOR-9247; "Hellforge Failed" in red until then, HOR-8321).
    expect(describeItem(old, 'sorceress', 40).lines.at(-1)!.text).toBe('Tempered (6/6)');
  });

  test('an old god tier stays closed: marked once, the anvil says it used its Hellforge', () => {
    const old = readItem(JSON.parse(JSON.stringify(ring({ t: { m0: 8, m1: 4 }, hf: 1 }))))!;
    expect(markGodTier(old)).toBe(true);
    expect(old.forge).toEqual({ t: { m0: 8, m1: 4 }, hf: 1, g: 1 });
    expect(markGodTier(old)).toBe(false);
    expect(anvilView(old, 9, 'sorceress', 40).hellforge).toMatchObject({ open: false, used: true });
    expect(hellforge(old.forge, 0.9)).toEqual({ refused: 'used' });
  });
});

/**
 * A crafted ring of `n` temper lines, with or without its socket line and Cannot Be Frozen (HOR-9024 counts both toward
 * its cap), holding `forge`.
 */
function crafted(n: number, sockets: boolean, cbf: boolean, forge?: ForgeState): Item {
  const own = [['strength', 20, 'a:g1:strength'], ['maxhp', 60, 'a:g2:life'], ['item_fastercastrate', 20, 'a:g3:fcr'], ['fireresist', 30, 'a:g4:fireResist']] as const;
  const stats = [...own.slice(0, n).map(([stat, value]) => ({ stat, value })), ...(cbf ? [{ stat: 'item_cannotbefrozen', value: 1 }] : [])];
  const lines: [string, number][] = [...own.slice(0, n).map(([, , key]) => [key, 3] as [string, number]), ...(sockets ? [['s', 3] as [string, number]] : []), ...(cbf ? [['u:item_cannotbefrozen|', 3] as [string, number]] : [])];
  return {
    id: `kcraft00${n}${sockets ? 1 : 0}${cbf ? 1 : 0}`, base: 'Ring', type: 'ring', rarity: 'crafted', name: 'Craft Loop', level: 905, mods: [], stats,
    ...(sockets && { sockets: 2 }),
    craft: { lines, seed: 5 },
    ...(forge && { forge }),
  } as Item;
}

/** God tiers made before HOR-9024 at the cap its temper lines alone gave, now under a cap its socket line or Cannot Be Frozen raised. */
const OLD_GODS = [
  { n: 1, sockets: true, cbf: false },
  { n: 2, sockets: true, cbf: false },
  { n: 3, sockets: true, cbf: false },
  { n: 3, sockets: true, cbf: true },
  { n: 4, sockets: true, cbf: false },
  { n: 4, sockets: true, cbf: true },
].map((shape) => ({ ...shape, name: `${shape.n} lines${shape.sockets ? ' + sockets' : ''}${shape.cbf ? ' + Cannot Be Frozen' : ''}` }));

describe('god tiers made before HOR-9024 raised a crafted item\'s cap stay valid and closed (HOR-9015)', () => {
  test.each(OLD_GODS)('$name: valid online before and after its mark, marked once, not Hellforged again while it holds its doubling', ({ n, sockets, cbf }) => {
    const old = temperCap(n);
    const item = crafted(n, sockets, cbf, { t: { s0: 2 * old }, hf: 1 });
    expect(itemCapLines(item)).toBe(n + (sockets ? 1 : 0) + (cbf ? 1 : 0));
    // Its new cap may hold as much as its doubling, or more: counting can't tell it from a brick.
    expect(temperCap(itemCapLines(item))).toBeGreaterThan(old);
    // The online check takes it as the Forge made it, marked or not (HOR-9024 refused it: "past what the Forge gives").
    expect(forgeFault(item)).toBeNull();
    expect(markGodTier(item)).toBe(true);
    expect(item.forge).toEqual({ t: { s0: 2 * old }, hf: 1, g: 1 });
    expect(markGodTier(item)).toBe(false);
    expect(forgeFault(item)).toBeNull();
    // Closed: the Hellforge refuses it as used, whatever its new cap, and Temper too where it's at or past that cap.
    const lines = itemTemperLines(item);
    expect(forgeTry('hellforge', lines, item.forge, draws(0.9), item.base, item.rarity, undefined, itemCapLines(item))).toEqual({ refused: 'used' });
    expect(anvilView(item, 9, 'sorceress', 40).hellforge).toMatchObject({ open: false, used: true });
    // Cleaned, it is as it rolled, open to the Hellforge again at its cap (HOR-9247).
    const clean = crafted(n, sockets, cbf, cleaned(item.forge));
    expect(clean.forge).toEqual({});
    expect(forgeFault(clean)).toBeNull();
  });

  test('a god tier at twice the new cap passes; one past both caps is still refused', () => {
    const item = crafted(4, true, true, { t: { s0: 20 }, hf: 1, g: 1 });
    expect(forgeFault(item)).toBeNull();
    expect(forgeFault(crafted(2, true, false, { t: { s0: 10 }, hf: 1, g: 1 }))).toMatch(/past what the Forge gives/);
    // A brick (no mark) holds its cap at most.
    expect(forgeFault(crafted(2, true, false, { t: { s0: 7 }, hf: 1 }))).toMatch(/past what the Forge gives/);
  });
});

describe('the save comes up to version 23: every god tier marked once, offline and on the online server (HOR-9015)', () => {
  /** A version 22 save as live's build stored it: an old god tier worn, a brick tempered back, a god tier Cleaned before the mark. */
  function oldSave(): Record<string, unknown> {
    const save = serverRules.freshSave(false, Date.parse('2026-12-03T00:00:00Z')) as unknown as Save;
    save.equippedByClass.sorceress = { ring1: crafted(2, true, false, { t: { s0: 8 }, hf: 1 }), ring2: { ...ring({ t: { m0: 8, m1: 4 }, hf: 1 }), id: 'kring0000012' } };
    save.inventoryByClass.sorceress = [{ ...ring({ t: { m0: 4, m1: 2 }, hf: 1 }), id: 'kring0000006', at: { x: 0, y: 0 } }];
    save.stashTabs.shared1 = [{ ...crafted(4, true, true, { t: { s0: 16 }, hf: 1 }), at: { x: 0, y: 0 } }];
    const raw = JSON.parse(JSON.stringify(save)) as Record<string, unknown>;
    raw.version = 22;
    return raw;
  }

  test("the server's migration marks each god tier, leaves a brick open, and does it once", () => {
    expect(SAVE_VERSION).toBeGreaterThanOrEqual(GOD_TIER_VERSION);
    const up = serverRules.upgrade(oldSave() as never, new Map()) as unknown as Save;
    expect(up.version).toBe(SAVE_VERSION);
    const worn = up.equippedByClass.sorceress!;
    expect(worn.ring1!.forge).toEqual({ t: { s0: 8 }, hf: 1, g: 1 });
    expect(worn.ring2!.forge).toEqual({ t: { m0: 8, m1: 4 }, hf: 1, g: 1 });
    expect(up.stashTabs.shared1![0].forge).toEqual({ t: { s0: 16 }, hf: 1, g: 1 });
    // The brick tempered back to its cap: no mark, its Hellforge open again.
    const brick = up.inventoryByClass.sorceress![0];
    expect(brick.forge).toEqual({ t: { m0: 4, m1: 2 }, hf: 1 });
    expect(anvilView(brick, 9, 'sorceress', 40).hellforge).toMatchObject({ open: true, used: false });
    for (const item of [worn.ring1!, worn.ring2!, up.stashTabs.shared1![0], brick]) expect(forgeFault(item)).toBeNull();
    // Written and read again (at 23): the same save.
    const again = serverRules.upgrade(JSON.parse(JSON.stringify(up)), new Map()) as unknown as Save;
    expect(JSON.parse(JSON.stringify(again))).toEqual(JSON.parse(JSON.stringify(up)));
  });
});

describe('the Forge waits for the save to come up to version 23 (HOR-9015)', () => {
  // Online the server skips the migration while a run is open, after a failed upgrade or without the item tables, and
  // its actions still apply: an unmarked god tier made at a cap HOR-9024 raised would read as a brick and double again.
  // So the Forge refuses every try on a save below GOD_TIER_VERSION, nothing spent; marking unconditionally would take a
  // brick tempered to the new cap (past the old one) for a god tier.
  function oldSave(version: number): Save {
    const save = serverRules.freshSave(false, Date.parse('2026-12-03T00:00:00Z')) as unknown as Save;
    save.equippedByClass.sorceress = { ring1: crafted(1, true, false, { t: { s0: 4 }, hf: 1 }) };
    save.essences = [{ ...makeEssence(40, 20, TERROR_ESSENCE), id: 'kessence0001' }];
    save.version = version;
    return save;
  }
  const hellforgeOn = (save: Save) => apply(save, { kind: 'forge', cls: 'sorceress', item: 'kcraft00110', act: 'hellforge', seed: 7, stamp: 7 });

  test('a version 22 save: every try refused, nothing spent, the item as it was', () => {
    const save = oldSave(22);
    for (const act of ['hellforge', 'temper', 'clean', 'upgrade', 'undo'] as const) {
      const r = apply(save, { kind: 'forge', cls: 'sorceress', item: 'kcraft00110', act, seed: 7, stamp: 7 });
      expect(r).toMatchObject({ ok: false, error: 'shut' });
    }
    expect(save.equippedByClass.sorceress!.ring1!.forge).toEqual({ t: { s0: 4 }, hf: 1 });
    expect(essencesOf(save, 'sorceress')).toBe(20);
  });

  test('brought up to 23, the god tier is marked and the Hellforge refuses it as used', () => {
    const up = serverRules.upgrade(JSON.parse(JSON.stringify(oldSave(22))) as never, new Map()) as unknown as Save;
    expect(up.equippedByClass.sorceress!.ring1!.forge).toEqual({ t: { s0: 4 }, hf: 1, g: 1 });
    expect(hellforgeOn(up)).toMatchObject({ ok: false, error: 'forge:used' });
  });
});
