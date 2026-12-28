// HOR-9247 (the owner, 8 Dec, on a doubled item Cleaned: "yes", to "Allow the Hellforge again: Clean takes all 20
// tempers off, so the item can only climb back to 20, on different lines, paying the essences again. It never goes past
// one doubling ... Items players already Cleaned would reopen too"; and on the red line, "this", to "Remove it: the
// item shows nothing after a failure"). Clean takes the doubling's mark (`g`) off with its tempers, so the item goes to
// the Hellforge again at its cap; one that still holds its doubling stays closed. Items Cleaned before it are unmarked
// once as the save comes up to version 25. And an item whose Hellforge failed says nothing of it: no red line in its
// box, nothing on the anvil but the tempers it needs.
import { describe, expect, test } from 'vitest';
import * as gameForge from '../src/game/forge.ts';
import { itemCapLines, itemTemperLines, reopenCleaned } from '../src/game/forge.ts';
import { anvilView } from '../src/game/forgeView.ts';
import { essencesOf } from '../src/game/forgeAnvil.ts';
import * as items from '../src/game/items.ts';
import { describeItem, makeEssence, TERROR_ESSENCE, type Item } from '../src/game/items.ts';
import { HELLFORGE_CLEAN_VERSION, readSaveCode, SAVE_VERSION, type Save } from '../src/game/meta.ts';
import { forgeFault } from '../src/game/online/itemCheck.ts';
import { serverRules } from '../src/game/online/serverRules.ts';
import { commit } from '../src/game/saveActions.ts';
import { cleaned, forgeTry, hellforgeDone, hellforgeOpen, temperCap, temperLines, temperMost, type ForgeState, type RawLine } from '../src/leaderboard/forge.ts';
import ko from '../src/game/lang/ko.json';
import zh from '../src/game/lang/zh.json';
import zhTW from '../src/game/lang/zh-TW.json';

const raw = (n: number): RawLine[] => ['strength', 'fcr', 'fireResist', 'coldResist', 'dexterity'].slice(0, n).map((stat, i) => ({ stat, value: 10 + i }));
/** A rare ring's 3 temper lines: its cap is 6, twice it 12 after a god tier. */
const LINES = temperLines(raw(3), false);
const draws = (fate: number, take = 0, pick = 0) => ({ take, pick, fate });

/** A rare ring of 3 temper lines with `forge`. */
function ring(forge?: ForgeState, id = 'kring0009247'): Item {
  const mods = raw(3).map(({ stat, value }) => ({ stat, value }));
  return { id, base: 'Ring', type: 'ring', rarity: 'rare', name: 'Rune Loop', level: 40, mods, ...(forge && { forge }) } as Item;
}

/** A crafted ring of `n` temper lines, with or without its socket line and Cannot Be Frozen (both count toward its cap, HOR-9024). */
function crafted(n: number, sockets: boolean, cbf: boolean, forge?: ForgeState): Item {
  const own = [['strength', 20, 'a:g1:strength'], ['maxhp', 60, 'a:g2:life'], ['item_fastercastrate', 20, 'a:g3:fcr'], ['fireresist', 30, 'a:g4:fireResist']] as const;
  const stats = [...own.slice(0, n).map(([stat, value]) => ({ stat, value })), ...(cbf ? [{ stat: 'item_cannotbefrozen', value: 1 }] : [])];
  const lines: [string, number][] = [...own.slice(0, n).map(([, , key]) => [key, 3] as [string, number]), ...(sockets ? [['s', 3] as [string, number]] : []), ...(cbf ? [['u:item_cannotbefrozen|', 3] as [string, number]] : [])];
  return {
    id: `kcraft25${n}${sockets ? 1 : 0}${cbf ? 1 : 0}`, base: 'Ring', type: 'ring', rarity: 'crafted', name: 'Craft Loop', level: 905, mods: [], stats,
    ...(sockets && { sockets: 2 }),
    craft: { lines, seed: 5 },
    ...(forge && { forge }),
  } as Item;
}

const forgeOf = (tried: ReturnType<typeof forgeTry>): ForgeState => {
  if (!('forge' in tried)) throw new Error(`refused: ${JSON.stringify(tried)}`);
  return tried.forge;
};
/** `forge` tempered up to the ring's cap of 6, every temper taking, two a line. */
function temperedToCap(forge: ForgeState | undefined): ForgeState {
  let state = forge;
  for (let i = 0; i < 6; i++) state = forgeOf(forgeTry('temper', LINES, state, draws(0, 0, (i % 3) / 3)));
  return state!;
}
const hellforge = (forge: ForgeState | undefined, fate: number) => forgeTry('hellforge', LINES, forge, draws(fate));
/** The ring's god tier: its 6 tempers doubled to 12. */
const god = () => forgeOf(hellforge(temperedToCap(undefined), 0.9));

describe('a doubled item Cleaned goes to the Hellforge again (HOR-9247)', () => {
  test("Clean takes the doubling's mark with its tempers: the item as it rolled, its upgrade kept", () => {
    expect(god()).toEqual({ t: { m0: 4, m1: 4, m2: 4 }, hf: 1, g: 1 });
    expect(forgeOf(forgeTry('clean', LINES, god(), draws(0)))).toEqual({});
    expect(cleaned({ t: { m0: 4 }, hf: 1, g: 1, up: 1, h: 'head' })).toEqual({ up: 1, h: 'head' });
    // A failed one tempered back and Cleaned: the same.
    expect(cleaned({ t: { m0: 2 }, hf: 1 })).toEqual({});
  });

  test('Cleaned, tempered back to its cap, it doubles again: twice its cap, never more', () => {
    const clean = forgeOf(forgeTry('clean', LINES, god(), draws(0)));
    expect(hellforgeDone(clean, 3)).toBe(false);
    // Under its cap it waits for it, as any item.
    expect(hellforge(clean, 0.9)).toEqual({ refused: 'not_yet' });
    const again = temperedToCap(clean);
    expect(hellforgeOpen(again, 3)).toBe(true);
    const second = forgeOf(hellforge(again, 0.9));
    expect(second).toEqual({ t: { m0: 4, m1: 4, m2: 4 }, hf: 1, g: 1 });
    expect(temperMost(second, 3)).toBe(12);
    // Doubled again, it is closed again, till the next Clean.
    expect(hellforge(second, 0.9)).toEqual({ refused: 'used' });
    expect(forgeTry('temper', LINES, second, draws(0))).toEqual({ refused: 'full' });
    expect(forgeFault(ring(second))).toBeNull();
  });

  test('an item that still holds its doubling stays closed: only Clean opens it, never Upgrade', () => {
    const doubled = god();
    expect(hellforgeDone(doubled, 3)).toBe(true);
    expect(hellforge(doubled, 0.9)).toEqual({ refused: 'used' });
    expect(hellforge({ ...doubled, up: 1 }, 0.9)).toEqual({ refused: 'used' });
    expect(anvilView(ring(doubled), 9, 'sorceress', 40).hellforge).toMatchObject({ open: false, used: true });
  });

  test('through the save action: doubled, Cleaned, tempered back, Hellforged again, the essences paid each time', () => {
    const save = serverRules.freshSave(false, Date.parse('2026-12-08T00:00:00Z')) as unknown as Save;
    save.equippedByClass.sorceress = { ring1: ring(god()) };
    save.essences = [{ ...makeEssence(40, 60, TERROR_ESSENCE), id: 'kessence9247' }];
    const worn = () => save.equippedByClass.sorceress!.ring1!;
    let seed = 1;
    const act = (kind: 'temper' | 'clean' | 'hellforge') => commit(save, { kind: 'forge', cls: 'sorceress', item: 'kring0009247', act: kind, seed: seed++, stamp: seed });
    expect(act('hellforge')).toMatchObject({ ok: false, error: 'forge:used' });
    expect(act('clean')).toMatchObject({ ok: true });
    expect(worn().forge).toBeUndefined();
    for (let tries = 0; tries < 400 && !anvilView(worn(), 9, 'sorceress', 40).hellforge.open; tries++) act('temper');
    expect(anvilView(worn(), 9, 'sorceress', 40).hellforge).toMatchObject({ open: true, used: false });
    const before = essencesOf(save, 'sorceress');
    // Till it doubles: a failure takes its tempers and leaves it to go again (HOR-9015).
    for (let tries = 0; tries < 40 && !worn().forge?.g; tries++) {
      for (let t = 0; t < 400 && !anvilView(worn(), 9, 'sorceress', 40).hellforge.open; t++) act('temper');
      expect(act('hellforge')).toMatchObject({ ok: true });
    }
    expect(worn().forge).toMatchObject({ hf: 1, g: 1 });
    expect(Object.values(worn().forge!.t!).reduce((sum, n) => sum + n, 0)).toBe(12);
    expect(essencesOf(save, 'sorceress')).toBeLessThan(before);
    expect(forgeFault(worn())).toBeNull();
    expect(act('hellforge')).toMatchObject({ ok: false, error: 'forge:used' });
  });
});

describe('items Cleaned before this change reopen as the save comes up to version 25 (HOR-9247)', () => {
  test('a doubled item Cleaned, bare or tempered back: unmarked once, open at its cap', () => {
    for (const forge of [{ hf: 1, g: 1 }, { t: { m0: 2 }, hf: 1, g: 1 }, { t: { m0: 4, m1: 2 }, hf: 1, g: 1, h: 'head' }] as ForgeState[]) {
      const item = ring(forge);
      expect(reopenCleaned(item)).toBe(true);
      // As a Clean leaves it now: no mark of the Hellforge, its tempers and the rest of its state as they were.
      expect(item.forge).toEqual(forge.t ? { t: forge.t, ...(forge.h && { h: forge.h }) } : undefined);
      expect(reopenCleaned(item)).toBe(false);
      expect(hellforgeDone(item.forge, itemCapLines(item))).toBe(false);
      expect(forgeFault(item)).toBeNull();
    }
    const atCap = ring({ t: { m0: 4, m1: 2 }, hf: 1, g: 1 });
    reopenCleaned(atCap);
    expect(anvilView(atCap, 9, 'sorceress', 40).hellforge).toMatchObject({ open: true, used: false });
  });

  test('one that still holds its doubling keeps its mark, and so does a failed one or an untouched one', () => {
    for (const forge of [{ t: { m0: 8, m1: 4 }, hf: 1, g: 1 }, { t: { m0: 4, m1: 2 }, hf: 1 }, { hf: 1 }, { t: { m0: 3 } }, undefined] as (ForgeState | undefined)[]) {
      const item = ring(forge);
      expect(reopenCleaned(item)).toBe(false);
      expect(item.forge).toEqual(forge);
    }
  });

  // A doubling made before HOR-9024 raised a crafted item's cap holds twice its old cap, which may be no more than the
  // new one: it still holds its doubling, and stays closed (HOR-9015).
  test.each([
    { n: 1, sockets: true, cbf: false },
    { n: 1, sockets: true, cbf: true },
    { n: 2, sockets: true, cbf: false },
    { n: 2, sockets: true, cbf: true },
    { n: 3, sockets: true, cbf: true },
    { n: 4, sockets: true, cbf: true },
  ])('a crafted item of $n lines doubled at its old cap stays closed (sockets $sockets, Cannot Be Frozen $cbf)', ({ n, sockets, cbf }) => {
    const item = crafted(n, sockets, cbf, { t: { s0: 2 * temperCap(n) }, hf: 1, g: 1 });
    expect(reopenCleaned(item)).toBe(false);
    expect(forgeTry('hellforge', itemTemperLines(item), item.forge, draws(0.9), item.base, item.rarity, undefined, itemCapLines(item))).toEqual({ refused: 'used' });
    // Cleaned since (bare, or tempered back to anything but that doubling), it reopens.
    const bare = crafted(n, sockets, cbf, { hf: 1, g: 1 });
    expect(reopenCleaned(bare)).toBe(true);
    expect(bare.forge).toBeUndefined();
    const back = crafted(n, sockets, cbf, { t: { s0: 1 }, hf: 1, g: 1 });
    expect(reopenCleaned(back)).toBe(true);
    expect(back.forge).toEqual({ t: { s0: 1 } });
  });

  /** A version 24 save as live's 20261207.1 stored it: a doubled ring worn, one Cleaned and tempered back, one Cleaned bare, a failed one. */
  function liveSave(): Record<string, unknown> {
    const save = serverRules.freshSave(false, Date.parse('2026-12-08T00:00:00Z')) as unknown as Save;
    save.equippedByClass.sorceress = { ring1: ring({ t: { m0: 8, m1: 4 }, hf: 1, g: 1 }, 'kring0000012'), ring2: ring({ t: { m0: 4, m1: 2 }, hf: 1, g: 1 }, 'kring0000006') };
    save.inventoryByClass.sorceress = [{ ...ring({ hf: 1, g: 1 }, 'kring0000000'), at: { x: 0, y: 0 } }];
    save.stashTabs.shared1 = [{ ...ring({ t: { m0: 2 }, hf: 1 }, 'kring0000002'), at: { x: 0, y: 0 } }];
    const stored = JSON.parse(JSON.stringify(save)) as Record<string, unknown>;
    stored.version = 24;
    return stored;
  }

  test("the server's migration reopens each Cleaned item, keeps a doubling closed, and does it once", () => {
    expect(HELLFORGE_CLEAN_VERSION).toBe(25);
    expect(SAVE_VERSION).toBeGreaterThanOrEqual(HELLFORGE_CLEAN_VERSION);
    const up = serverRules.upgrade(liveSave() as never, new Map()) as unknown as Save;
    expect(up.version).toBe(SAVE_VERSION);
    const worn = up.equippedByClass.sorceress!;
    expect(worn.ring1!.forge).toEqual({ t: { m0: 8, m1: 4 }, hf: 1, g: 1 });
    expect(worn.ring2!.forge).toEqual({ t: { m0: 4, m1: 2 } });
    expect(up.inventoryByClass.sorceress![0].forge).toBeUndefined();
    expect(up.stashTabs.shared1![0].forge).toEqual({ t: { m0: 2 }, hf: 1 });
    expect(anvilView(worn.ring1!, 9, 'sorceress', 40).hellforge).toMatchObject({ open: false, used: true });
    expect(anvilView(worn.ring2!, 9, 'sorceress', 40).hellforge).toMatchObject({ open: true, used: false });
    for (const item of [worn.ring1!, worn.ring2!, up.inventoryByClass.sorceress![0], up.stashTabs.shared1![0]]) expect(forgeFault(item)).toBeNull();
    // Written and read again (at 25): the same save, so an item doubled at a cap raised later is never unmarked.
    const again = serverRules.upgrade(JSON.parse(JSON.stringify(up)), new Map()) as unknown as Save;
    expect(JSON.parse(JSON.stringify(again))).toEqual(JSON.parse(JSON.stringify(up)));
  });

  test('a save code made before it reopens them as it is imported, and one made after is read as it is', async () => {
    /** A code of `text` as saveCode packs one. */
    const codeOf = async (text: string) => {
      const deflated = await new Response(new Blob([text]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer();
      let binary = '';
      for (const byte of new Uint8Array(deflated)) binary += String.fromCharCode(byte);
      return `D2S1:${btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')}`;
    };
    const read = async (version: number) => {
      const got = await readSaveCode(await codeOf(JSON.stringify({ ...liveSave(), version })));
      if (!('save' in got)) throw new Error(got.error);
      return got.save;
    };
    const old = await read(24);
    expect(old.equippedByClass.sorceress!.ring1!.forge).toEqual({ t: { m0: 8, m1: 4 }, hf: 1, g: 1 });
    expect(old.equippedByClass.sorceress!.ring2!.forge).toEqual({ t: { m0: 4, m1: 2 } });
    expect(old.inventoryByClass.sorceress![0].forge).toBeUndefined();
    expect(old.stashTabs.shared1![0].forge).toEqual({ t: { m0: 2 }, hf: 1 });
    // A code this version made holds no such item (Clean took its marks): its states are read as they are.
    const now = await read(SAVE_VERSION);
    expect(now.equippedByClass.sorceress!.ring2!.forge).toEqual({ t: { m0: 4, m1: 2 }, hf: 1, g: 1 });
  });
});

describe('an item whose Hellforge failed says nothing of it (HOR-9247)', () => {
  const texts = (item: Item) => describeItem(item, 'sorceress', 40).lines.map((line) => line.text);

  test('no line in its box: bare, tempered again, or back at its cap', () => {
    expect(texts(ring({ hf: 1 })).some((text) => /hellforge/i.test(text))).toBe(false);
    expect(texts(ring({ hf: 1 }))).toEqual(texts(ring()));
    expect(texts(ring({ t: { m0: 2 }, hf: 1 })).at(-1)).toBe('Tempered (2/6)');
    expect(texts(ring({ t: { m0: 6 }, hf: 1 })).at(-1)).toBe('Tempered (6/6)');
    // A doubled one says its tempers alone, as before.
    expect(texts(ring(god())).at(-1)).toBe('Tempered (12/12)');
  });

  test("the anvil's view tells no failure: the Hellforge needs its tempers, then opens", () => {
    const under = anvilView(ring({ t: { m0: 2 }, hf: 1 }), 9, 'sorceress', 40).hellforge;
    expect(under).toMatchObject({ open: false, used: false });
    expect(under).not.toHaveProperty('failed');
    expect(anvilView(ring({ t: { m0: 6 }, hf: 1 }), 9, 'sorceress', 40).hellforge).toMatchObject({ open: true, used: false });
  });

  test('its line, its rule and its words are gone from the game and its languages', () => {
    expect(items).not.toHaveProperty('HELLFORGE_FAILED');
    expect(gameForge).not.toHaveProperty('hellforgeFailed');
    expect(gameForge).not.toHaveProperty('itemHellforgeFailed');
    for (const table of [ko, zh, zhTW] as Record<string, string>[]) {
      expect(table['Hellforge Failed']).toBeUndefined();
      expect(table['The Hellforge failed: it opens again at # tempers']).toBeUndefined();
      // What the Hellforge's button says of a doubling reads in every language.
      expect(table['Once doubled, Clean it to go again']).toBeTruthy();
      expect(table['Once doubled, never again']).toBeUndefined();
    }
  });
});
