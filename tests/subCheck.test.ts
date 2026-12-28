// A batch's sub-hashes (HOR-8019, src/game/subCheck.ts): each field of the hero and the build hashed alone, so a replay
// that parts in those parts with every number the same names the field. A player's honest Assassin (17 Nov) parted in
// heroes and build alone, every finer number equal: a string, a flag or a key. A run's end batch also hashes the systems,
// the floor by kind, the side and the act (a player's rAb2x changed its world on the win screen, past every number).
import { describe, expect, it } from 'vitest';
import { checkDiffers, differsLine, readCheck, SUB_MOST } from '../online/src/batchCheck.ts';
import { checksum, partsOf, sumStates } from '../src/game/checksum.ts';
import { fineNumbers } from '../src/game/fineCheck.ts';
import { subHashes } from '../src/game/subCheck.ts';
import type { World } from '../src/game/types.ts';
import type { Build } from '../src/game/upgrades.ts';

function world(): World {
  return {
    time: 12.5,
    random: { state: 99 },
    kills: 3,
    act: 1,
    actStart: 0,
    gold: 10,
    player: { x: 1, y: 2, facingX: 1, facingY: 0, life: 50, maxLife: 60, speed: 150, level: 4, revives: 0, stillFor: 0, action: { mode: 'A1', time: 0.1 }, sprite: { drawn: 1 }, animTime: 0.3 },
    enemies: [],
    afflictions: { poison: null },
    projectiles: [],
    hostiles: [],
    zones: [],
    timers: [],
    pickups: [
      { kind: 'gold', x: 5, y: 6, value: 40, dead: false },
      { kind: 'potion', x: 7, y: 8, value: 1, dead: false },
    ],
    corpses: [],
    view: { halfW: 533.33, halfH: 300 },
  } as unknown as World;
}

function build(): Build {
  return {
    level: 4,
    skills: [
      { id: 'infernoSentry', level: 1, cooldown: 0.06 },
      { id: 'dragonClaw', level: 1, cooldown: 0.45 },
    ],
    passives: { frw: 2 },
    banished: new Set<string>(),
    attributes: {},
    trees: [0, 0, 0],
    rerolls: 1,
    skips: 1,
    banishes: 1,
    slots: { skills: 6, passives: 6 },
    unspent: 0,
    history: ['level', 'passive:frw'],
  } as unknown as Build;
}

const growth = { xp: 300, level: 4, pendingLevelUps: 0, pendingChests: [] as boolean[] };

/** The sub-hashes that differ between the world as built and after `change`. */
function named(change: (w: World, b: Build) => void, end = false) {
  const w = world();
  const b = build();
  const before = subHashes(w, { growth, build: b, allies: [] }, end);
  change(w, b);
  const after = subHashes(w, { growth, build: b, allies: [] }, end);
  return checkDiffers({ parts: [], seen: {}, sub: before }, { parts: [], seen: {}, sub: after }).subs ?? [];
}

describe("a batch's sub-hashes (HOR-8019)", () => {
  it("names a hero's string or flag that no number tells apart", () => {
    // The fields' numbers the same: the finer numbers can't tell them apart (a string counted by its length).
    const w = world();
    const before = fineNumbers(w, []);
    (w.player as unknown as { action: { mode: string } }).action.mode = 'A2';
    expect(fineNumbers(w, [])).toEqual(before);
    expect(named((x) => void ((x.player as unknown as { action: { mode: string } }).action.mode = 'A2'))).toEqual(['h.action']);
    expect(named((x) => void ((x.player as unknown as Record<string, unknown>).lastSkill = 'cobraStrike'))).toEqual(['h.lastSkill']);
  });

  it("names the build's skill swapped at the same level (an evolution), and a history step", () => {
    expect(named((_, b) => void (b.skills[1].id = 'dragonFlight' as never))).toEqual(['b.skills', 'b.skillIds']);
    expect(named((_, b) => void (b.history = ['level', 'passive:telekinesis']))).toEqual(['b.history']);
    // A cooldown is the skill's, not its id or level.
    expect(named((_, b) => void (b.skills[0].cooldown = 0.5))).toEqual(['b.skills']);
  });

  it("leaves out what the checksum leaves out: drawing and art", () => {
    const sub = subHashes(world(), { growth, build: build() });
    expect(Object.keys(sub)).not.toContain('h.sprite');
    expect(Object.keys(sub)).not.toContain('h.animTime');
    expect(named((x) => void ((x.player as unknown as { animTime: number }).animTime = 9))).toEqual([]);
  });

  it("hashes the systems, the floor by kind, the side and the act on a run's end batch alone", () => {
    const plain = subHashes(world(), { growth, build: build() });
    expect(Object.keys(plain).filter((k) => !/^(h|b)\./.test(k))).toEqual([]);
    const end = subHashes(world(), { growth, build: build() }, true);
    expect(Object.keys(end)).toEqual(expect.arrayContaining(['fl.gold', 'fl.potion', 'al.merc', 'al.summons', 'c.act', 'c.actStart']));
    expect(named((x) => void (x.pickups[0].value = 41), true)).toEqual(['fl.gold']);
    expect(named((x) => void (x.act = 2), true)).toEqual(['c.act']);
  });

  it('is read alone: it makes no system state and leaves the checksum as it was', () => {
    const w = world();
    const before = checksum(w, { growth, build: build() });
    const states = sumStates(w).map(([name, state]) => [name, state === undefined]);
    subHashes(w, { growth, build: build() }, true);
    expect(sumStates(w).map(([name, state]) => [name, state === undefined])).toEqual(states);
    expect(checksum(w, { growth, build: build() })).toEqual(before);
  });

  it('is compared only where both sides carry it, and the end groups only where the batch does', () => {
    const page = subHashes(world(), { growth, build: build() });
    const replay = subHashes(world(), { growth, build: build() }, true);
    // A batch from a build before them: set against as ever, nothing named.
    expect(checkDiffers({ parts: [], seen: {} }, { parts: [], seen: {}, sub: replay }).subs).toBeUndefined();
    // A batch that isn't the end's: the replay's systems and floor aren't named against it.
    expect(checkDiffers({ parts: [], seen: {}, sub: page }, { parts: [], seen: {}, sub: replay }).subs).toBeUndefined();
    // A hero field one side alone holds is named.
    const more = subHashes(Object.assign(world(), { player: { ...world().player, extra: 'x' } }), { growth, build: build() });
    expect(checkDiffers({ parts: [], seen: {}, sub: page }, { parts: [], seen: {}, sub: more }).subs).toEqual(['h.extra']);
  });

  it('is said in the refusal before the numbers, 20 at most', () => {
    expect(differsLine({ parts: ['heroes', 'build'], seen: [{ key: 'gold', batch: 3, replayed: 4 }], subs: ['h.action', 'b.skillIds'] })).toBe('(heroes, build; fields h.action, b.skillIds, gold 3 sent, 4 replayed)');
    const many = Array.from({ length: 23 }, (_, i) => `h.f${i}`);
    expect(differsLine({ parts: ['heroes'], seen: [], subs: many })).toBe(`(heroes; fields ${many.slice(0, 20).join(', ')} and 3 more)`);
  });

  it('is kept by the server only as 32-bit hashes under keys of its form, and not at all past SUB_MOST', () => {
    const w = world();
    const sum = checksum(w);
    const parts = partsOf(sum);
    const sub = subHashes(w, { growth, build: build() }, true);
    expect(readCheck({ parts, seen: {}, sub }, sum.all)).toEqual({ parts, seen: {}, sub });
    expect(readCheck({ parts, seen: {}, sub: { 'h.action': 5, 'b.history': -1, 'x.y': 3, 'h.bad key': 2, 'sy.gear': 2 ** 32, 'fl.gold': 1.5, 'c.act': 7 } }, sum.all)).toEqual({ parts, seen: {}, sub: { 'h.action': 5, 'c.act': 7 } });
    const many = Object.fromEntries(Array.from({ length: SUB_MOST + 1 }, (_, i) => [`h.f${i}`, i]));
    expect(readCheck({ parts, seen: {}, sub: many }, sum.all)).toEqual({ parts, seen: {} });
    // The parts still have to come to the sum, sub-hashes or not.
    expect(readCheck({ parts: parts.map((p) => p ^ 1), seen: {}, sub }, sum.all)).toBeNull();
  });
});

