// A batch's finer numbers (HOR-8019, src/game/fineCheck.ts): inside the parts that parted on the unexplained refusals,
// each number a replay names where it differs. A difference forced into the world in each one is named by its key; the
// numbers are read alone (a page that takes a batch plays on as one that doesn't); the server keeps only plain ones.
import { describe, expect, it } from 'vitest';
import { checkDiffers, differsLine, FINE_MOST, readCheck, type BatchCheck } from '../online/src/batchCheck.ts';
import { blind, curse, freeze, poison, scare, slow } from '../src/game/afflictions.ts';
import { checksum, partsOf, sumStates } from '../src/game/checksum.ts';
import { fineNumbers } from '../src/game/fineCheck.ts';
import type { Enemy, World } from '../src/game/types.ts';

function monster(over: Partial<Enemy> = {}): Enemy {
  return {
    type: { id: 'zombie1', resists: {} },
    rank: 'normal',
    mode: 'walk',
    mods: [],
    x: 10,
    y: 20,
    life: 5,
    maxLife: 9,
    modeTime: 0.25,
    attackCooldown: 0.5,
    skillCooldown: 1,
    speed: 40,
    haste: 1,
    might: 1,
    chilledFor: 0,
    dead: false,
    ...over,
  } as unknown as Enemy;
}

function world(): World {
  return {
    time: 12.5,
    random: { state: 99 },
    kills: 3,
    act: 0,
    actStart: 0,
    gold: 10,
    player: { x: 1, y: 2, facingX: 1, facingY: 0, life: 50, maxLife: 60, speed: 150, level: 4, revives: 0, stillFor: 0, damageTaken: 1 },
    enemies: [monster(), monster({ x: 30, y: 5, life: 7 })],
    afflictions: { poison: null },
    projectiles: [],
    hostiles: [],
    zones: [],
    timers: [],
    pickups: [],
    corpses: [],
    view: { halfW: 533.33, halfH: 300 },
  } as unknown as World;
}

const ally = () => ({ x: 3, y: 4, life: 20 });

/** The keys a forced difference names between `w` as it stands and after `change`. */
function named(change: (w: World, allies: { x: number; y: number; life: number }[]) => void, merc = false) {
  const w = world();
  if (merc) (w as { merc: unknown }).merc = { standing: true, player: { x: 2, y: 2, life: 30, maxLife: 30 } };
  const allies = [ally()];
  const before = fineNumbers(w, allies);
  change(w, allies);
  const after = fineNumbers(w, allies);
  return checkDiffers({ parts: [], seen: {}, fine: before }, { parts: [], seen: {}, fine: after }).seen.map((s) => s.key);
}

const e0 = (w: World) => w.enemies[0];

describe("a batch's finer numbers (HOR-8019)", () => {
  it('names a difference forced into each of them', () => {
    const forced: [string, (w: World, allies: { x: number; y: number; life: number }[]) => void, boolean?][] = [
      ['m.life', (w) => void (e0(w).life -= 1)],
      ['m.x', (w) => void (e0(w).x += 1)],
      ['m.y', (w) => void (e0(w).y += 1)],
      ['m.dead', (w) => void (e0(w).dead = true)],
      ['m.walk', (w) => void (e0(w).mode = 'attack')],
      ['m.idle', (w) => void (e0(w).mode = 'idle')],
      ['m.attack', (w) => void (e0(w).mode = 'attack')],
      ['m.cast', (w) => void (e0(w).mode = 'cast')],
      ['m.hit', (w) => void (e0(w).mode = 'hit')],
      ['m.rise', (w) => void (e0(w).mode = 'rise')],
      ['m.cursed', (w) => curse(w, e0(w), 0.5, 5)],
      ['m.slowed', (w) => slow(w, e0(w), 0.25, 3)],
      ['m.chilled', (w) => void (e0(w).chilledFor = 2)],
      ['m.frozen', (w) => freeze(w, e0(w), 1)],
      ['m.blind', (w) => blind(w, e0(w), 2)],
      ['m.fleeing', (w) => scare(w, e0(w), { x: 0, y: 0 }, 2)],
      ['m.poisoned', (w) => poison(w, e0(w), 3, 2)],
      ['m.aura', (w) => void ((e0(w) as { aura?: unknown }).aura = 'might')],
      ['m.modeTime', (w) => void (e0(w).modeTime += 1 / 30)],
      ['m.cd', (w) => void (e0(w).attackCooldown -= 0.1)],
      ['m.skillCd', (w) => void (e0(w).skillCooldown -= 0.1)],
      ['m.speed', (w) => void (e0(w).speed *= 0.75)],
      ['m.might', (w) => void (e0(w).might = 1.5)],
      ['m.taken', (w) => void (e0(w).damageTaken = 1.5)],
      ['h.mana', (w) => void ((w as { mana?: unknown }).mana = { mana: 40 })],
      ['h.shield', (w) => void (w.shield = { mana: 12, max: 50 })],
      ['h.fields', (w) => void (w.player.speed += 1)],
      ['h.ails', (w) => void ((w.afflictions as unknown as { chill: number }).chill = 2)],
      ['merc.life', (w) => void (w.merc!.player.life -= 1), true],
      ['merc.x', (w) => void (w.merc!.player.x += 1), true],
      ['merc.y', (w) => void (w.merc!.player.y += 1), true],
      ['merc.fields', (w) => void ((w.merc!.player as { speed?: number }).speed = 9), true],
      ['a.n', (_w, allies) => void allies.push(ally())],
      ['a.life', (_w, allies) => void (allies[0].life -= 1)],
      ['a.x', (_w, allies) => void (allies[0].x += 1)],
      ['a.y', (_w, allies) => void (allies[0].y += 1)],
      // A system's state: the curses the afflictions keep (sumState 'curses'), set where the world had none.
      ['s.curses', (w) => curse(w, e0(w), 0.5, 5)],
    ];
    const keys = Object.keys(fineNumbers(world(), [ally()]));
    // Every number the world gives has its forced difference here (the systems' by one: each is its state's sum alike).
    for (const key of keys) expect(forced.map(([k]) => k), key).toContain(key);
    for (const [key, change, merc] of forced) expect(named(change, merc), key).toContain(key);
  });

  it('a system set on one side only is named, the side without it at 0, as each number a side leaves out', () => {
    const page = world();
    const replay = world();
    curse(page, e0(page), 0.5, 5);
    const d = checkDiffers({ parts: [], seen: {}, fine: fineNumbers(page, []) }, { parts: [], seen: {}, fine: fineNumbers(replay, []) });
    // The curse lowers its guard too (damageTaken), and the afflictions' state is set on the page alone.
    expect(d.seen.map((s) => s.key)).toEqual(['m.cursed', 'm.taken', 's.curses']);
    expect(differsLine(d)).toMatch(/^\(m\.cursed 1 sent, 0 replayed, m\.taken 2\.5 sent, 2 replayed, s\.curses \d+(\.\d+)? sent, 0 replayed\)$/);
    // Its zeros are left out (the replay's 'm.cursed', 's.curses'), and read as 0.
    expect(fineNumbers(replay, [])).not.toHaveProperty('m.cursed');
    expect(fineNumbers(replay, [])).not.toHaveProperty('s.curses');
  });

  it('is read alone: it makes no system state and leaves the checksum as it was', () => {
    const w = world();
    const before = checksum(w);
    const states = sumStates(w).map(([name, state]) => [name, state === undefined]);
    fineNumbers(w, [ally()]);
    expect(sumStates(w).map(([name, state]) => [name, state === undefined])).toEqual(states);
    expect(checksum(w)).toEqual(before);
  });

  it('says how far apart two numbers are where their six digits read the same', () => {
    expect(differsLine({ parts: ['monsters'], seen: [{ key: 'm.life', batch: 1234.5, replayed: 1234.5000000000002 }] })).toBe('(monsters; m.life 1234.5 sent, 1234.5 replayed (by 2.27e-13))');
  });

  it('is kept by the server only as plain numbers under keys of its form, and not at all past FINE_MOST', () => {
    const sum = checksum(world());
    const parts = partsOf(sum);
    const fine = fineNumbers(world(), [ally()]);
    expect(readCheck({ parts, seen: {}, fine }, sum.all)).toEqual({ parts, seen: {}, fine });
    expect(readCheck({ parts, seen: {}, fine: { 'm.life': 3, 'x.y': 1, 'm.bad key': 2, 'h.mana': Infinity, 's.gear': '4', __proto__: 1 } }, sum.all)).toEqual({ parts, seen: {}, fine: { 'm.life': 3 } });
    expect(readCheck({ parts, seen: {}, fine: [1, 2] }, sum.all)).toEqual({ parts, seen: {} });
    const many = Object.fromEntries(Array.from({ length: FINE_MOST + 1 }, (_, i) => [`s.n${i}`, i]));
    expect(readCheck({ parts, seen: {}, fine: many }, sum.all)).toEqual({ parts, seen: {} });
  });

  it('a batch from a build before them is set against by its plain numbers alone', () => {
    const page: BatchCheck = { parts: [], seen: { gold: 10 } };
    const replay: BatchCheck = { parts: [], seen: { gold: 10 }, fine: fineNumbers(world(), []) };
    expect(checkDiffers(page, replay).seen).toEqual([]);
  });
});
