// HOR-6667's cap, end to end on real items (the owner, 5 Nov: "tested with several items that had more than 10 tempers
// ... without breaking the item or the game? what if it was hellforged?"): a unique, a set item, a runeword, a rare and
// an upgraded magic item, each tempered past 10 before the cap as 20261105.1's service let it (some through one or two
// god tiers), held by the service as it held them, then read by the service of the cap: the look the camp makes, the
// game putting the answer on the item, and the item then saved, read, worn, drawn, packed for a run, ranked and tried
// at the Forge again. Needs D2's tables (public/d2), as the other item tests.
import { existsSync, readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { leaderboardHandler, type LbRequest } from '../server/leaderboard.ts';
import { Checks } from '../server/leaderboardChecks.ts';
import { forgeFaults, forgeHead, forgeKey, forgePrint } from '../server/leaderboardForge.ts';
import type { RunStore } from '../server/leaderboardStore.ts';
import { forgeable, itemTemperLines, itemTempers, temperedItem } from '../src/game/forge.ts';
import { readForgeReply, takeForge } from './oldBuild/forgeSend.ts';
import { anvilView } from '../src/game/forgeView.ts';
import { statMods, useItemStats, type ItemStatData } from '../src/game/itemStats.ts';
import { describeItem, gearTotals, makeRuneword, makeSetItem, makeUnique, readItem, rollBase, runewordBaseNames, setItemList, type Item } from '../src/game/items.ts';
import { RUNEWORDS } from '../src/game/runewordList.ts';
import { TEMPER_MOST, TEMPER_STEP, temperCap, temperedList, trimmedTempers, type ForgeState } from '../src/leaderboard/forge.ts';
import { temperedDamageScale } from '../src/leaderboard/legit.ts';
import { packItem, readPacked, temperedPacked } from '../src/leaderboard/pack.ts';
import { publicId } from '../src/leaderboard/record.ts';
import { fresh, storeKind, STORES } from './leaderboardStores.ts';

const TABLES = 'public/d2/itemstats.json';
const tables = existsSync(TABLES) ? (JSON.parse(new TextDecoder().decode(readFileSync(TABLES))) as ItemStatData) : null;
const PLAYER = 'forge_cap_player_000001';
const NOW = Date.parse('2026-11-06T12:00:00Z');
const sum = (f: ForgeState | undefined) => Object.values(f?.t ?? {}).reduce((a, b) => a + b, 0);

function body(text: string): AsyncIterable<Uint8Array> {
  return (async function* () {
    yield new TextEncoder().encode(text);
  })();
}

function service(draws: number[] = []) {
  const store: RunStore = fresh();
  const logs: string[] = [];
  const handle = leaderboardHandler({ origins: ['https://d2survivors.example'], acceptDev: false }, { store, now: () => NOW, log: (l) => logs.push(l), checks: new Checks(store.checks), forgeDraw: () => draws.shift() ?? 0 });
  const call = async (item: Item, act: string, v = 2) => {
    const r = await handle({
      method: 'POST',
      url: '/api/leaderboard/forge',
      address: '203.0.113.7',
      headers: { contentType: 'application/json', origin: 'https://d2survivors.example', fetchSite: 'same-origin' },
      body: body(JSON.stringify({ v, player: PLAYER, act, item: packItem(item) })),
    } satisfies LbRequest);
    return readForgeReply(r.status, r.body);
  };
  return { store, logs, call };
}

/** `item` with `counts` tempers on its first temper lines, in order: the state an old service could have made. */
function tempered(item: Item, counts: number[]): ForgeState {
  const lines = itemTemperLines(item);
  expect(lines.length).toBeGreaterThanOrEqual(counts.length);
  return { t: Object.fromEntries(counts.map((n, i) => [lines[i].key, n])) };
}

/** The item as the old service left it: its record (seen a day ago, `tries` tries) and the save's copy naming its head. */
async function legacy(store: RunStore, item: Item, state: ForgeState, tries = 40): Promise<Item> {
  const key = forgeKey(await publicId(PLAYER), false);
  const forge: ForgeState = { ...state, h: forgeHead(key, item.id, tries, state) };
  const packed = packItem(item)!;
  store.forge.set(key, item.id, { print: forgePrint(packed), forge, tries, seen: NOW - 86_400_000, spent: tries });
  return { ...item, forge };
}

/** A save's round trip: written as JSON, read back as the game reads a save (items.ts readItem). */
const saved = (item: Item) => readItem(JSON.parse(JSON.stringify(item)))!;

describe.skipIf(!tables).each(STORES)('the cap on items tempered past 10 before it, on %s (HOR-6667)', (_name, kind) => {
  beforeAll(() => useItemStats(tables));
  afterAll(() => useItemStats(null));
  beforeEach(() => storeKind(kind));

  const shako = () => ({ ...makeUnique({ name: 'Harlequin Crest', base: 'Shako' }, 99, 99), id: 'kcap1shako0a' });
  const talAmulet = () => ({ ...makeSetItem(setItemList().find((s) => s.name === "Tal Rasha's Adjudication")!, 80, 85), id: 'kcap2talamu0' });
  const enigma = () => {
    const def = RUNEWORDS.find((d) => d.name === 'Enigma')!;
    return { ...makeRuneword(def, runewordBaseNames('Enigma', 99, 99)[0], false, 99, 99), id: 'kcap3enigma0' };
  };
  const rare = (): Item => ({ id: 'kcap4rare000', base: 'Ring', type: 'ring', rarity: 'rare', name: 'Rune Loop', level: 40, mods: [{ stat: 'strength', value: 15 }, { stat: 'fcr', value: 10 }, { stat: 'lifeLeech', value: 6 }] });
  /** A rare ring of 5 temper lines: its cap is 10 (HOR-7782), as every item's was. */
  const rare5 = (id: string): Item => ({ ...rare(), id, mods: [...rare().mods, { stat: 'dexterity', value: 8 }, { stat: 'fireResist', value: 20 }] });

  // What each old state comes back as under HOR-6667's cap: its total, and whether its one Hellforge is counted used.
  // Then HOR-7782's own cap of the item (2 a temper line) cuts it further where it has fewer than 5 lines, as the
  // 3-line rare ring: 6, or 12 with a god tier, the trimmed tempers owed back.
  const CASES: { name: string; make: () => Item; counts: number[]; up?: number; total: number; hf: boolean }[] = [
    { name: 'Harlequin Crest at 11, one line', make: shako, counts: [11], total: 10, hf: false },
    { name: 'Harlequin Crest at 19 on three lines', make: shako, counts: [9, 6, 4], total: 10, hf: false },
    { name: "Tal Rasha's Adjudication at 15", make: talAmulet, counts: [8, 7], total: 10, hf: false },
    { name: 'Enigma doubled once from 12 (24)', make: enigma, counts: [12, 8, 4], total: 20, hf: true },
    { name: 'Enigma doubled twice (40)', make: enigma, counts: [24, 16], total: 20, hf: true },
    { name: 'a rare ring doubled three times (80)', make: rare, counts: [40, 24, 16], total: 20, hf: true },
    { name: 'a rare ring doubled once then tempered on (23)', make: rare, counts: [13, 6, 4], total: 20, hf: true },
  ];

  test.each(CASES)('$name: cut back by share, and the item reads, wears, draws, packs, ranks and forges after', async ({ make, counts, total, hf }) => {
    // Every draw 0.9: a Hellforge's fate is god tier (a refused try uses its draws too).
    const { store, logs, call } = service(Array(60).fill(0.9));
    const item = make();
    const old = tempered(item, counts);
    const cap = temperCap(itemTemperLines(item).length);
    // HOR-7782: the item's own cap, or twice it with its Hellforge counted used.
    const want = Math.min(total, hf ? 2 * cap : cap);
    const refund = trimmedTempers(old, itemTemperLines(item).length)?.refund ?? 0;
    expect(refund > 0).toBe(want < total);
    const before = await legacy(store, item, old);
    // The old item reads and draws as it did: nothing about it is broken before the service touches it.
    expect(saved(before).forge).toEqual(before.forge);
    // Its box says its tempers against the most it holds (HOR-7784): a pre-cap state past it reads so until trimmed.
    expect(describeItem(temperedItem(before), 'sorceress', 99).lines.at(-1)!.text).toMatch(new RegExp(`^Tempered \\(${sum(old)}/\\d+\\)$`));

    // The camp's look (Game.ts syncForge): the service's trimmed state, which the game puts on the item.
    const look = await call(before, 'look');
    expect(look.kind).toBe('done');
    const state = (look as { forge: ForgeState }).forge;
    expect(sum(state)).toBe(want);
    expect(!!state.hf).toBe(hf);
    expect(state.h).toMatch(/^[0-9a-f]{16}$/);
    expect(state.h).not.toBe(before.forge!.h);
    expect(logs.filter((l) => l.includes('trimmed to the cap'))).toHaveLength(1);
    // Each line keeps its share: never more than it held, the larger lines no smaller than the smaller ones.
    const kept = Object.entries(state.t!);
    for (const [key, n] of kept) expect(n).toBeLessThanOrEqual(old.t![key]);
    const order = Object.entries(old.t!).sort(([, a], [, b]) => b - a).map(([key]) => state.t![key] ?? 0);
    expect(order).toEqual([...order].sort((a, b) => b - a));
    const after: Item = structuredClone(before);
    takeForge(after, state);

    // Saved and read back as the game reads a save, the same item with the trimmed state.
    const back = saved(after);
    expect(back).toEqual(after);
    expect(back.forge).toEqual(state);
    expect(itemTempers(back)).toBe(want);
    expect(forgeable(back)).toBe(true);

    // Worn: each tempered line at its roll plus its tempers' share, as temperedList raises it; its box draws them.
    const raised = temperedItem(back);
    if (back.stats) {
      const line = itemTemperLines(back).find((l) => state.t![l.key])!;
      const lone = temperedList(back.stats, true, state);
      for (const at of line.at) expect(raised.stats![at].value).toBe(lone[at].value);
      expect(raised.stats![line.at[0]].value).toBeGreaterThan(back.stats[line.at[0]].value);
      expect(statMods(raised.stats!).length).toBeGreaterThan(0);
    } else {
      const lone = temperedList(back.mods, false, state);
      expect(raised.mods).toEqual(lone);
    }
    const box = describeItem(raised, 'sorceress', 99).lines.map((l) => l.text);
    expect(box.at(-1)).toBe(`Tempered (${want}/${hf ? 2 * cap : cap})`);
    expect(box.every((text) => typeof text === 'string' && text.length > 0 && !text.includes('NaN') && !text.includes('undefined'))).toBe(true);
    const totals = gearTotals({ [back.type === 'ring' ? 'ring1' : back.type]: back });
    expect(Object.keys(totals).length).toBeGreaterThan(0);
    expect(Object.values(totals).every((v) => typeof v !== 'number' || Number.isFinite(v))).toBe(true);

    // The anvil: Temper shut at its most; the Hellforge shut too where its one is counted used.
    const anvil = anvilView(back, 5, 'sorceress', 99);
    expect(anvil.held).toBe(want);
    expect(anvil.temper).toMatchObject({ open: false, full: true });
    expect(anvil.hellforge).toMatchObject({ open: !hf, used: hf });
    expect(anvil.lines.filter((l) => l.held).map((l) => l.held).reduce((a, b) => a + b, 0)).toBe(want);

    // Packed for a run as the game sends it, read as the service reads it, raised for its ceilings, and ranked.
    const packed = readPacked(JSON.parse(JSON.stringify(packItem(back))))!;
    expect(packed.f).toEqual(state);
    expect(temperedPacked(packed)).toBeTruthy();
    expect(temperedDamageScale({ gear: [{ slot: 'head', item: packed }] } as never)).toBe(1 + want * TEMPER_STEP);
    const key = forgeKey(await publicId(PLAYER), false);
    const worn = (f: ForgeState) => ({ hero: { gear: [{ slot: 'head', item: { ...packItem(back)!, f } }] } });
    expect(forgeFaults(store.forge, key, worn(state), NOW, NOW)).toEqual([]);
    // A run played in the old state, waiting in the game's queue: it ranks, its checkpoints seen or not.
    expect(forgeFaults(store.forge, key, worn(before.forge!), NOW - 3_600_000, NOW)).toEqual([]);
    expect(forgeFaults(store.forge, key, worn(before.forge!), undefined, NOW)).toEqual([]);
    // Played after the trim, by a player who went on from tier to tier without the camp's look: it ranks too.
    expect(forgeFaults(store.forge, key, worn(before.forge!), NOW + 3_600_000, NOW + 7_200_000)).toEqual([]);
    // Not past the queue's month, and not a state the record never held.
    expect(forgeFaults(store.forge, key, worn(before.forge!), undefined, NOW + 40 * 86_400_000)).toHaveLength(1);
    expect(forgeFaults(store.forge, key, worn({ ...state, t: { ...state.t, zz: 1 } as never }), NOW, NOW)).toHaveLength(1);

    // Read again, the record stays as it is: trimmed once.
    expect(await call(back, 'look')).toEqual({ kind: 'done', outcome: 'look', forge: state });
    expect(logs.filter((l) => l.includes('trimmed to the cap'))).toHaveLength(1);

    // At the Forge: the old copy (its old head) is stale and gets the trimmed state back; Temper is refused, nothing spent.
    expect(await call(before, 'temper')).toEqual({ kind: 'stale', forge: state });
    expect(await call(back, 'temper')).toEqual({ kind: 'refused', why: 'full' });
    // What HOR-7782's trim owes back comes off what the item's tries cost.
    expect(store.forge.spentBy(key)).toBe(40 - refund);
    if (hf) {
      // Its one Hellforge counted used: refused too.
      expect(await call(back, 'hellforge')).toEqual({ kind: 'refused', why: 'used' });
      // Clean still takes it to none, and its Hellforge's mark with them (HOR-9247: a Cleaned item goes again at its cap).
      const clean = await call(back, 'clean');
      expect(clean).toMatchObject({ kind: 'done', outcome: 'cleaned' });
      expect((clean as { forge: ForgeState }).forge.hf).toBeUndefined();
      expect(sum((clean as { forge: ForgeState }).forge)).toBe(0);
    } else {
      // At its cap its Hellforge is open, once: a god tier (draw 0.9) to twice it, then neither Temper nor the Hellforge.
      const god = await call(back, 'hellforge');
      expect(god).toMatchObject({ kind: 'done', outcome: 'god' });
      const doubled: Item = structuredClone(back);
      takeForge(doubled, (god as { forge: ForgeState }).forge);
      expect(sum(doubled.forge)).toBe(2 * cap);
      expect(doubled.forge!.hf).toBe(1);
      expect(saved(doubled)).toEqual(doubled);
      expect(await call(doubled, 'hellforge')).toEqual({ kind: 'refused', why: 'used' });
      expect(await call(doubled, 'temper')).toEqual({ kind: 'refused', why: 'full' });
      // And the service never trims a state its own rules made.
      expect(await call(doubled, 'look')).toMatchObject({ kind: 'done', forge: doubled.forge });
      expect(logs.filter((l) => l.includes('trimmed to the cap'))).toHaveLength(1);
    }
  });

  test("20261105.1's game (a version 1 call) gets every state without `hf`, takes it, and its runs rank", async () => {
    const { store, call } = service(Array(60).fill(0.9));
    const item = { ...makeUnique({ name: 'Harlequin Crest', base: 'Shako' }, 99, 99), id: 'kcap7oldgame' };
    const before = await legacy(store, item, tempered(item, [16, 8]));
    // Its look: 24 trimmed to 20, its Hellforge used on the record, left out of the answer the old game reads.
    const look = await call(before, 'look', 1);
    expect(look.kind).toBe('done');
    const old = (look as { forge: ForgeState }).forge;
    expect(sum(old)).toBe(20);
    expect(old.hf).toBeUndefined();
    expect((await call(before, 'look', 2)) as { forge: ForgeState }).toMatchObject({ forge: { ...old, hf: 1 } });
    const after: Item = structuredClone(before);
    takeForge(after, old);
    // Its tries name the head it took: refused as the record says, nothing rolled, never stale.
    expect(await call(after, 'temper', 1)).toEqual({ kind: 'refused', why: 'full' });
    expect(await call(after, 'hellforge', 1)).toEqual({ kind: 'refused', why: 'used' });
    // Its runs, in the state it holds (no `hf`), rank.
    const key = forgeKey(await publicId(PLAYER), false);
    expect(forgeFaults(store.forge, key, { hero: { gear: [{ slot: 'head', item: packItem(after)! }] } }, NOW, NOW)).toEqual([]);
    // A Hellforge it makes: the answer without `hf`, the record with it.
    const ten = await legacy(store, rare5('kcap8rare500'), { t: { m0: 6, m1: 4 } }, 12);
    const fate = await call(ten, 'hellforge', 1);
    expect(fate).toMatchObject({ kind: 'done', outcome: 'god' });
    expect((fate as { forge: ForgeState }).forge.hf).toBeUndefined();
    expect(store.forge.get(key, ten.id)!.forge.hf).toBe(1);
    const doubled: Item = structuredClone(ten);
    takeForge(doubled, (fate as { forge: ForgeState }).forge);
    expect(await call(doubled, 'hellforge', 1)).toEqual({ kind: 'refused', why: 'used' });
    expect(forgeFaults(store.forge, key, { hero: { gear: [{ slot: 'ring1', item: packItem(doubled)! }] } }, NOW, NOW)).toEqual([]);
    // A version the service doesn't know is refused.
    expect(await call(ten, 'look', 3)).toEqual({ kind: 'refused', why: 'version' });
  });

  test('an upgraded magic armour is reset to its upgrade alone (HOR-6743), and an item at 10 or fewer is left exactly as it was', async () => {
    const { store, logs, call } = service();
    // Rolled until it holds a line a temper raises: a roll with none failed a run now and then.
    let armour: Item = { ...rollBase('Leather Armor', 'magic', 0, 99, 'barbarian'), id: 'kcap5armour0' };
    for (let k = 0; k < 50 && !itemTemperLines(armour).length; k++) armour = { ...rollBase('Leather Armor', 'magic', 0, 99, 'barbarian'), id: 'kcap5armour0' };
    const lines = itemTemperLines(armour);
    expect(lines.length).toBeGreaterThan(0);
    const old: ForgeState = { t: { [lines[0].key]: 14 }, up: 1 };
    const before = await legacy(store, armour, old);
    const state = ((await call(before, 'look')) as { forge: ForgeState }).forge;
    // Magic: Temper no longer takes it, so its tempers come off, its upgrade kept.
    expect(state).toMatchObject({ up: 1 });
    expect(state.t).toBeUndefined();
    expect(state.hf).toBeUndefined();
    expect(logs.filter((l) => l.includes('magic item'))).toHaveLength(1);
    const after = structuredClone(before);
    takeForge(after, state);
    expect(saved(after)).toEqual(after);

    const ten = await legacy(store, rare5('kcap6ring000'), { t: { m0: 6, m1: 4 } }, 12);
    expect(await call(ten, 'look')).toEqual({ kind: 'done', outcome: 'look', forge: ten.forge });
    // The armour's 14 trimmed to its cap first (cappedRow), then reset: the 5-line ring at 10 is left as it is.
    expect(logs.filter((l) => l.includes('trimmed'))).toHaveLength(1);
    expect(temperCap(itemTemperLines(ten).length)).toBe(TEMPER_MOST);
  });
});
