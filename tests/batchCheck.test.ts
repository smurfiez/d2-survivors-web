// What a batch says of its world beside its checksum, and what a replay that parts names from it (HOR-8070,
// online/src/batchCheck.ts). On 16 Nov the unexplained refusals said only "the world's checksum differs from batch N's":
// the page's side was lost, and each took hours of replays to tell apart.
import { describe, expect, it } from 'vitest';
import { checkDiffers, CHECK_PARTS, differsLine, partsSum, readCheck, type BatchCheck } from '../online/src/batchCheck.ts';
import { checksum, partsOf, SECTIONS } from '../src/game/checksum.ts';
import { floorCheck, FLOOR_ITEMS_MOST } from '../src/game/fineCheck.ts';
import type { Item } from '../src/game/items.ts';
import { enterRun, newRunIds } from '../src/game/runIds.ts';
import type { World } from '../src/game/types.ts';

type Check = { tick: number; sum: number; check?: BatchCheck; batch: { n: number } };
type CheckpointsOf = new (checks: readonly Check[]) => {
  pending: Check[];
  meet(tick: number, world: () => number, met: (c: Check) => unknown, look?: () => BatchCheck | null): Promise<Check | null>;
  differs(due: Check): ReturnType<typeof checkDiffers> | null;
};
const { Checkpoints, WINDOW } = (await import('../tools/replay/play.ts' as string)) as { Checkpoints: CheckpointsOf; WINDOW: number };

function world() {
  return {
    time: 12.5,
    random: { state: 99 },
    kills: 3,
    act: 0,
    actStart: 0,
    gold: 10,
    player: { x: 1, y: 2, facingX: 1, facingY: 0, life: 50, maxLife: 60, speed: 150, level: 4, revives: 0, stillFor: 0 },
    enemies: [{ type: { id: 'zombie1' }, rank: 'normal', mode: 'walk', x: 10, y: 20, life: 5, maxLife: 9, dead: false }],
    afflictions: {},
    projectiles: [],
    hostiles: [],
    zones: [],
    timers: [],
    pickups: [{ kind: 'gold', x: 5, y: 5, value: 12, dead: false }],
    corpses: [],
    view: { halfW: 533.33, halfH: 300 },
  } as unknown as World;
}

/** A check as the game takes it of `w` (Game.ts batchCheck), with `seen`. */
const checkOf = (w: World, seen: BatchCheck['seen'] = {}): BatchCheck => ({ parts: partsOf(checksum(w)), seen });

describe("a batch's check", () => {
  it("holds the checksum's parts in its sections' order, which hash to the batch's sum", () => {
    expect([...CHECK_PARTS]).toEqual([...SECTIONS]);
    const sum = checksum(world());
    expect(partsSum(partsOf(sum))).toBe(sum.all);
    const w = world();
    w.gold += 1;
    expect(partsSum(partsOf(checksum(w)))).not.toBe(sum.all);
  });

  it('is kept by the server only where its parts come to the sum; its numbers only where they are plain ones it knows', () => {
    const sum = checksum(world());
    const parts = partsOf(sum);
    expect(readCheck({ parts, seen: { gold: 10, rng: 99, x: 1.5 } }, sum.all)).toEqual({ parts, seen: { gold: 10, rng: 99, x: 1.5 } });
    // Parts that don't come to the batch's sum say nothing a diagnosis could trust: dropped, the batch kept.
    expect(readCheck({ parts: [...parts.slice(0, -1), parts.at(-1)! ^ 1], seen: {} }, sum.all)).toBeNull();
    expect(readCheck({ parts: parts.slice(1), seen: {} }, sum.all)).toBeNull();
    expect(readCheck({ parts: parts.map(String), seen: {} }, sum.all)).toBeNull();
    expect(readCheck(undefined, sum.all)).toBeNull();
    expect(readCheck({ parts, seen: { gold: Infinity, rng: '99', made: 5, kills: 3 } }, sum.all)).toEqual({ parts, seen: { kills: 3 } });
  });

  it('names the parts and numbers that differ, as a refusal says them', () => {
    const page = world();
    const replay = world();
    replay.gold = 9;
    (replay.enemies[0] as { life: number }).life = 4;
    const d = checkDiffers(checkOf(page, { gold: 10, rng: 99, life: 50 }), checkOf(replay, { gold: 9, rng: 99, life: 50 }));
    expect(d).toEqual({ parts: ['clock', 'monsters'], seen: [{ key: 'gold', batch: 10, replayed: 9 }] });
    expect(differsLine(d)).toBe('(clock, monsters; gold 10 sent, 9 replayed)');
    expect(differsLine({ parts: ['heroes'], seen: [{ key: 'x', batch: 1.234567891, replayed: 1 }] })).toBe('(heroes; x 1.23457 sent, 1 replayed)');
    expect(differsLine({ parts: ['allies'], seen: [] })).toBe('(allies)');
  });
});

describe("a replay's parting, named", () => {
  it('names what differed at the moment within its window that came closest to the batch, not the last one', async () => {
    const page = world();
    const batch = checkOf(page, { time: 12.5, gold: 10, monsters: 1 });
    const sum = checksum(page).all;
    const checks = new Checkpoints([{ tick: 100, sum, check: batch, batch: { n: 7 } }]);
    // The replay's world at the checkpoint's tick: its gold alone apart. Ticks later, the clock and the monster too.
    const replay = world();
    replay.gold = 9;
    let seen: BatchCheck = checkOf(replay, { time: 12.5, gold: 9, monsters: 1 });
    expect(await checks.meet(100, () => checksum(replay).all, () => {}, () => seen)).toBeNull();
    for (let t = 101; t < 100 + WINDOW; t++) {
      replay.time += 1 / 30;
      (replay.enemies[0] as { x: number }).x += 1;
      seen = checkOf(replay, { time: replay.time, gold: 9, monsters: 1 });
      expect(await checks.meet(t, () => checksum(replay).all, () => {}, () => seen)).toBeNull();
    }
    const missed = await checks.meet(100 + WINDOW, () => checksum(replay).all, () => {}, () => seen);
    expect(missed).toMatchObject({ batch: { n: 7 } });
    expect(checks.differs(missed!)).toEqual({ parts: ['clock'], seen: [{ key: 'gold', batch: 10, replayed: 9 }] });
  });

  it('reads no check where the world meets the checkpoint, and names nothing for a batch that carried none', async () => {
    const page = world();
    const sum = checksum(page).all;
    let looks = 0;
    const look = () => (looks++, checkOf(page));
    const met = new Checkpoints([{ tick: 10, sum, check: checkOf(page), batch: { n: 1 } }]);
    expect(await met.meet(10, () => sum, () => {}, look)).toBeNull();
    expect(looks).toBe(0);
    const old = new Checkpoints([{ tick: 10, sum: sum ^ 1, batch: { n: 2 } }]);
    const missed = await old.meet(10 + WINDOW, () => sum, () => {}, look);
    expect(missed).toMatchObject({ batch: { n: 2 } });
    expect(looks).toBe(0);
    expect(old.differs(missed!)).toBeNull();
  });
});

describe('the floor at a checked batch (HOR-8849)', () => {
  // On 1 Dec a player's refused run parted at an act boss's fall with every number the same but the floor: 153 pickups
  // sent, 154 replayed, and nothing said which. The floor now names the item one side alone has.
  const item = (name: string) => ({ id: `${name}-own-id`, name, base: 'Amulet', rarity: 'unique' }) as unknown as Item;
  function floored(items: Item[], more: { kind: string; dead?: boolean }[] = []) {
    const w = world();
    w.runIds = newRunIds();
    w.pickups = [
      ...(w.pickups as object[]),
      ...items.map((it) => {
        enterRun(w, it);
        return { kind: 'item', x: 0, y: 0, value: 0, dead: false, item: it };
      }),
      ...more.map(({ kind, dead }) => ({ kind, x: 0, y: 0, value: 1, dead: !!dead })),
    ] as World['pickups'];
    return w;
  }

  it('says the pickups by kind, the taken ones, and each item by its run id and name, and makes no run id', () => {
    const cats = item("The Cat's Eye");
    const pincers = item("Cleglaw's Pincers");
    const w = floored([cats, pincers], [{ kind: 'chest' }, { kind: 'gold', dead: true }]);
    expect(floorCheck(w)).toEqual({ kinds: { gold: 1, item: 2, chest: 1 }, dead: 1, items: [[1, "The Cat's Eye"], [2, "Cleglaw's Pincers"]] });
    // An item that never entered the run is 0: the read gives it no id, as the checksum's doesn't.
    const stray = item('Stray');
    (w.pickups as object[]).push({ kind: 'item', x: 0, y: 0, value: 0, dead: false, item: stray });
    expect(floorCheck(w).items!.at(-1)).toEqual([0, 'Stray']);
    expect(w.runIds.next).toBe(3);
    // A floor past FLOOR_ITEMS_MOST names no item; its kinds still say it.
    const full = floored(Array.from({ length: FLOOR_ITEMS_MOST + 1 }, (_, i) => item(`Ring ${i}`)));
    expect(floorCheck(full)).toEqual({ kinds: { gold: 1, item: FLOOR_ITEMS_MOST + 1 }, dead: 0 });
  });

  it('is kept by the server only in its own form; a check without one (a build before) is read as ever', () => {
    const sum = checksum(world());
    const parts = partsOf(sum);
    const floor = { kinds: { gold: 1, item: 2 }, dead: 1, items: [[1, "The Cat's Eye"], [2, 'Ring']] };
    expect(readCheck({ parts, seen: {}, floor }, sum.all)).toEqual({ parts, seen: {}, floor });
    // The old check, unchanged.
    expect(readCheck({ parts, seen: { gold: 10 } }, sum.all)).toEqual({ parts, seen: { gold: 10 } });
    // Items that don't read drop the items alone; kinds or a dead count that don't, the floor.
    expect(readCheck({ parts, seen: {}, floor: { ...floor, items: [[1, 'x'.repeat(41)]] } }, sum.all)!.floor).toEqual({ kinds: { gold: 1, item: 2 }, dead: 1 });
    expect(readCheck({ parts, seen: {}, floor: { ...floor, items: [['1', 'Ring']] } }, sum.all)!.floor).toEqual({ kinds: { gold: 1, item: 2 }, dead: 1 });
    expect(readCheck({ parts, seen: {}, floor: { ...floor, items: Array.from({ length: FLOOR_ITEMS_MOST + 1 }, (_, i) => [i, 'Ring']) } }, sum.all)!.floor!.items).toBeUndefined();
    expect(readCheck({ parts, seen: {}, floor: { ...floor, kinds: { 'Gold!': 1 } } }, sum.all)!.floor).toBeUndefined();
    expect(readCheck({ parts, seen: {}, floor: { ...floor, kinds: { gold: 1.5 } } }, sum.all)!.floor).toBeUndefined();
    expect(readCheck({ parts, seen: {}, floor: { ...floor, dead: -1 } }, sum.all)!.floor).toBeUndefined();
  });

  it("names the item one side alone has, and its kind's count, as a player's boss's fall would have said", () => {
    const cats = item("The Cat's Eye");
    const pincers = item("Cleglaw's Pincers");
    const page = floored([cats], [{ kind: 'chest' }]);
    const replay = floored([cats, pincers], [{ kind: 'chest' }]);
    const sent: BatchCheck = { ...checkOf(page, { pickups: 3 }), floor: floorCheck(page) };
    const played: BatchCheck = { ...checkOf(replay, { pickups: 4 }), floor: floorCheck(replay) };
    const d = checkDiffers(sent, played);
    expect(d.parts).toEqual(['floor']);
    expect(d.floor).toEqual({ sent: [], replayed: [[2, "Cleglaw's Pincers"]] });
    expect(d.seen).toEqual([
      { key: 'pickups', batch: 3, replayed: 4 },
      { key: 'floor.item', batch: 1, replayed: 2 },
    ]);
    expect(differsLine(d)).toBe("(floor; floor items replayed alone #2 Cleglaw's Pincers, pickups 3 sent, 4 replayed, floor.item 1 sent, 2 replayed)");
    // A different item under the same run id is apart on both sides.
    const swapped = floored([item('Ring')], [{ kind: 'chest' }]);
    expect(checkDiffers(sent, { ...checkOf(swapped), floor: floorCheck(swapped) }).floor).toEqual({ sent: [[1, "The Cat's Eye"]], replayed: [[1, 'Ring']] });
  });

  it('says nothing of the floor where one side carries none (a batch from a build before, or a replay of one)', () => {
    const page = floored([item("The Cat's Eye")]);
    const replay = floored([]);
    const old: BatchCheck = checkOf(page, { pickups: 2 });
    const now: BatchCheck = { ...checkOf(replay, { pickups: 1 }), floor: floorCheck(replay) };
    expect(checkDiffers(old, now)).toEqual({ parts: ['floor'], seen: [{ key: 'pickups', batch: 2, replayed: 1 }] });
    expect(checkDiffers({ ...old, floor: floorCheck(page) }, checkOf(replay, { pickups: 1 })).floor).toBeUndefined();
  });
});
