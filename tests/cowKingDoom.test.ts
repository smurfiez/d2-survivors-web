// HOR-2152: the Cow tier has no act boss, and no end but its Cow King's death (acts/index.ts COW_TIER, length
// Infinity). He takes an act boss's doom (stage.ts doomBoss): a tier's grace past his coming, then he weakens and ebbs
// away, so a hero who can't kill him isn't left in the farm for good. The Director is played on a stub world, as
// actEnd.test.ts plays it: enemies.ts's spawns are stood in for, every monster too tough to fall to anything but doom
// or the hero's loop, which fells the herd so the tier's waves (HOR-3067) bring him.
import { describe, expect, test, vi } from 'vitest';
import type { Enemy, World } from '../src/game/types.ts';

vi.mock('../src/game/enemies.ts', async (actual) => ({
  ...(await actual<typeof import('../src/game/enemies.ts')>()),
  spawnEnemy: (world: World, kind: string, x: number, y: number, o: { rank?: Enemy['rank']; name?: string } = {}) => {
    const e = monster(kind === 'barrel' || kind === 'urn' ? 'breakable' : (o.rank ?? 'normal'), x, y, o.name ?? null);
    world.enemies.push(e);
    return e;
  },
  offscreenPoint: (world: World) => ({ x: world.player.x + 500, y: world.player.y }),
}));
vi.mock('../src/game/pickups.ts', () => ({
  dropItem: () => {},
  dropLoot: () => {},
  dropPotion: () => {},
  spawnGem: () => {},
  spawnPickup: () => {},
  drink: () => {},
  landItems: () => {},
  layItem: () => {},
  dropTerrorEssences: () => 1,
  updatePickups: () => 0,
}));

const { Director } = await import('../src/game/stage.ts');
const { ACT_LENGTH } = await import('../src/game/acts/index.ts');
const { CONTINUED_BOSS, DIFFICULTY } = await import('../src/game/difficulty.ts');

const LIFE = 1e9;

function monster(rank: Enemy['rank'], x: number, y: number, name: string | null): Enemy {
  return {
    kind: 'hellbovine',
    type: { id: 'hellbovine', level: 1, immune: [], name: 'Hell Bovine', art: 'skeleton', melee: [], ranged: [], minions: [], party: [1, 1] },
    rank,
    name,
    mods: [],
    x,
    y,
    radius: 10,
    life: LIFE,
    maxLife: LIFE,
    resist: 1,
    xp: 10,
    retiring: false,
    born: 0,
    dead: false,
    sprite: { destroy() {}, alpha: 1, position: { set() {} } },
  } as unknown as Enemy;
}

/** A Hell Cow tier's world (Game.startTerror: the farm, the tier, a hero past Baal), its clock at the farm's start. */
function cowTier(): World {
  return {
    difficulty: 'hell',
    element: null,
    time: 0,
    act: 0,
    actStart: 0,
    pastBaal: 2,
    farm: true,
    terror: { tier: 10, act: 0, affixes: [], cow: true },
    kills: 0,
    gold: 0,
    player: { x: 0, y: 0, level: 90, life: 2000, maxLife: 2000, cls: 'barbarian' },
    enemies: [],
    corpses: [],
    remains: [],
    hostiles: [],
    pickups: [],
    events: [],
    timers: [],
    view: { halfW: 400, halfH: 300 },
    art: { anims: {}, missiles: {} },
    monsters: { request() {}, collect() {}, anims: () => ({}), has: () => true, settled: true },
  } as unknown as World;
}

describe("the Cow tier's King weakens and ebbs away as an act boss does (HOR-2152)", () => {
  test('he comes at an act boss\'s time, weakens a tier\'s grace later, and the doom has taken him by its end', () => {
    const w = cowTier();
    const director = new Director(w);
    director.ready(w);
    const dt = 0.1;
    const grace = DIFFICULTY.hell.doomGrace + CONTINUED_BOSS.grace;
    const ebbing = DIFFICULTY.hell.doomEnd - DIFFICULTY.hell.doomGrace;
    let came: number | null = null;
    let weakened: number | null = null;
    let fell: number | null = null;
    while (w.time < ACT_LENGTH + 600 && fell === null) {
      w.time += dt;
      director.update(w, dt);
      // She fells the herd as it comes, never him: his doom alone takes him.
      for (const e of w.enemies) {
        if (e.dead || e.rank === 'breakable' || e === w.cowKing) continue;
        e.dead = true;
        w.kills++;
      }
      if (came === null && w.cowKing) came = w.time;
      if (weakened === null && w.events.some((e) => e.type === 'banner' && 'text' in e && /weakens$/.test(String(e.text)))) weakened = w.time;
      if (w.cowKing?.dead) fell = w.time;
      w.events.length = 0;
    }
    expect(came).not.toBeNull();
    // As the tenth wave, once the nine are in and down: the farm's clock stands at an act boss's time.
    expect(director.waveState?.done).toBe(true);
    expect(came! - w.actStart).toBeGreaterThanOrEqual(ACT_LENGTH - 1);
    // At full strength for the grace an act boss of a tier gets (6:00 + 130 s on Hell), no sooner.
    expect(weakened).not.toBeNull();
    expect(weakened! - came!).toBeCloseTo(grace, 0);
    expect(w.cowKing!.doom ?? 1).toBeGreaterThan(1);
    // And gone by the doom's end: about 3:40 after he came, as an act boss of a tier is.
    expect(fell).not.toBeNull();
    expect(fell! - came!).toBeLessThanOrEqual(grace + ebbing + 1);
    // Taken by the doom, the farm is cleared and the tier ends.
    w.time += dt;
    director.update(w, dt);
    expect(w.events.some((e) => e.type === 'actCleared')).toBe(true);
  });

  test('"The Cow King approaches" is said once, in the frame he comes as the tenth wave, and no other arrival replaces it (HOR-3410)', () => {
    const w = cowTier();
    const director = new Director(w);
    director.ready(w);
    const arrivals: { text: string; at: number; king: boolean }[] = [];
    while (w.time < ACT_LENGTH + 60 && !(w.cowKing && w.time > arrivals[0]?.at + 10)) {
      w.time += 0.1;
      const before = !!w.cowKing;
      director.update(w, 0.1);
      for (const e of w.enemies) {
        if (e.dead || e.rank === 'breakable' || e === w.cowKing) continue;
        e.dead = true;
        w.kills++;
      }
      for (const e of w.events) if (e.type === 'banner' && e.key === 'arrival') arrivals.push({ text: e.text, at: w.time, king: !before && !!w.cowKing });
      w.events.length = 0;
    }
    expect(director.waveState?.done).toBe(true);
    expect(arrivals).toEqual([{ text: 'The Cow King approaches', at: arrivals[0].at, king: true }]);
  });

  test('the Secret Cow Level of a run (no tier) keeps its King at full strength: its farm has its own time limit', () => {
    const w = cowTier();
    delete w.terror;
    const director = new Director(w);
    director.ready(w);
    for (let t = 0; t < 170; t += 0.1) {
      w.time += 0.1;
      director.update(w, 0.1);
    }
    expect(w.cowKing).not.toBeNull();
    expect(w.cowKing!.doom ?? 1).toBe(1);
    expect(w.cowKing!.life).toBe(LIFE);
  });
});
