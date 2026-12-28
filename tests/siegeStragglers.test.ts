// HOR-8996, HOR-8997: The Siege's field counted every monster standing anywhere, those out of her sight that never came
// to her too (scattered by a blind or a knockback, kept off past the screen's edge, held by the scenery): the room its
// batches wait on and the gate's count (stage.ts Director, SIEGE_RULES.gateFalls) alike. A hero who felled all that
// came to her met thin waves and lost the run to the gate while she walked about looking for monsters (the act ended
// while the hero was still looking for them). A Pit tier's ninth wave already brings what it waits on into her sight once it has
// been out of it a while (Director.bringIn, HOR-3673); The Siege now does so through every wave. The Director is played
// on a stub world as terrorWaves.test.ts plays it: spawns are stood in for and nothing walks, so a monster stays where
// it is put, and the hero fells what's in her sight.
import { describe, expect, test, vi } from 'vitest';
import type { Enemy, World } from '../src/game/types.ts';

vi.mock('../src/game/enemies.ts', async (actual) => ({
  ...(await actual<typeof import('../src/game/enemies.ts')>()),
  spawnEnemy: (world: World, kind: string, x: number, y: number, o: { rank?: Enemy['rank']; name?: string } = {}) => {
    const e = monster(kind === 'barrel' || kind === 'urn' ? 'breakable' : (o.rank ?? 'normal'), x, y, o.name ?? null);
    world.enemies.push(e);
    return e;
  },
  // What comes walks up to her: it comes into her sight at once, and she fells it there.
  offscreenPoint: (world: World) => ({ x: world.player.x + 300, y: world.player.y }),
}));
vi.mock('../src/game/pickups.ts', () => ({
  MAX_ITEM_LEVEL: 99,
  dropItem: () => {},
  dropLoot: () => {},
  dropPotion: () => {},
  spawnGem: () => {},
  spawnPickup: () => {},
  drink: () => {},
  landItems: () => {},
  layItem: () => {},
  updatePickups: () => 0,
}));

const { Director } = await import('../src/game/stage.ts');
const { SIEGE_RULES } = await import('../src/game/siege/siege.ts');
const { WAVES } = await import('../src/game/terrorWaves.ts');

function monster(rank: Enemy['rank'], x: number, y: number, name: string | null = null): Enemy {
  return {
    kind: 'fallen1',
    type: { id: 'fallen1', level: 1, immune: [], name: 'Fallen', art: 'skeleton', melee: [], ranged: [], minions: [], party: [1, 1] },
    rank,
    name,
    mods: [],
    x,
    y,
    radius: 10,
    life: 100,
    maxLife: 100,
    resist: 1,
    xp: 10,
    retiring: false,
    born: 0,
    dead: false,
    sprite: { destroy() {}, alpha: 1, position: { set() {} } },
  } as unknown as Enemy;
}

/** A Hell run's world in Act I at Terror `tier`, a run of The Siege where `siege` (Game.enterSiege), else a Pit tier's. */
function run(tier: number, siege: boolean): World {
  return {
    difficulty: 'hell',
    dealt: { elements: { physical: [{ lowerResist: 0, pierce: 0 }] }, curse: {}, aura: {} },
    element: null,
    time: 0,
    act: 0,
    actStart: 0,
    pastBaal: 2,
    terror: { tier, level: 85 + tier, affixes: [] },
    ...(siege && { siege: { infernal: false, began: 0, jumps: 0, acts: 0, deepest: tier } }),
    kills: 0,
    gold: 0,
    player: { x: 0, y: 0, level: 90, life: 2000, maxLife: 2000, cls: 'assassin' },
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

const inView = (w: World, e: Enemy) => Math.abs(e.x - w.player.x) < w.view.halfW && Math.abs(e.y - w.player.y) < w.view.halfH;

/** The hero fells every monster in her sight, as one who keeps up does: what's out of it she can't reach. */
function fellInView(w: World) {
  for (const e of w.enemies) {
    if (e.dead || e.rank === 'breakable' || e.rank === 'actBoss' || !inView(w, e)) continue;
    e.dead = true;
    w.kills++;
  }
}

/** `n` of the wave's own monsters standing out of her sight, scattered round her past the screen's edge. */
function scatter(w: World, n: number): Enemy[] {
  const out: Enemy[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const e = monster('normal', w.player.x + Math.cos(a) * 700, w.player.y + Math.sin(a) * 700);
    e.ofWave = true;
    w.enemies.push(e);
    out.push(e);
  }
  return out;
}

describe("The Siege's stragglers (HOR-8996, HOR-8997)", () => {
  test('monsters stuck out of her sight are brought into it after a while, so the gate never falls on a hero who fells all that comes', () => {
    const w = run(1, true);
    const director = new Director(w);
    director.ready(w);
    // Into the first wave, then 90 of it are scattered out of her sight: the field stands past its cap of 80 though she
    // fells everything that reaches her, so nothing more comes and the gate counts. Before the fix it fell a minute on,
    // the second wave having sent nothing.
    for (let i = 0; i < 20; i++) {
      w.time += 0.1;
      director.update(w, 0.1);
      fellInView(w);
    }
    const scattered = scatter(w, 90);
    const at = w.time;
    let most = 0;
    while (w.time < at + 120) {
      w.time += 0.1;
      director.update(w, 0.1);
      fellInView(w);
      most = Math.max(most, director.fieldFull);
      // Never before UNSEEN_FOR out of her sight (stage.ts): a monster walking up or turning about is let be.
      if (w.time < at + 9.9) expect(scattered.filter((e) => !e.dead && inView(w, e))).toEqual([]);
    }
    expect(most).toBeLessThan(SIEGE_RULES.gateFalls);
    expect(scattered.every((e) => e.dead)).toBe(true);
    // The waves went on.
    expect(director.waveState!.wave).toBeGreaterThan(3);
  });

  test("a Pit tier's first eight waves are as they were: what stands out of her sight there is left where it is", () => {
    const w = run(1, false);
    const director = new Director(w);
    director.ready(w);
    for (let i = 0; i < 20; i++) {
      w.time += 0.1;
      director.update(w, 0.1);
      fellInView(w);
    }
    const scattered = scatter(w, 90);
    const at = w.time;
    while (w.time < at + 40 && director.waveState!.wave < WAVES) {
      w.time += 0.1;
      director.update(w, 0.1);
      fellInView(w);
    }
    expect(director.waveState!.wave).toBeLessThan(WAVES);
    expect(scattered.every((e) => !e.dead && !inView(w, e))).toBe(true);
  });

  test("Act IV's Infector of Souls standing out of her sight is brought into it: his seal's lull ends and the waves come on to Diablo", () => {
    // While a seal boss stands the field lulls and no wave's batch comes (HOR-210, field.ts lull): the Infector and his
    // Venom Lords off past the screen's edge held the Chaos Sanctuary's waves till he fell.
    const w = run(1, true);
    const director = new Director(w);
    director.ready(w);
    director.nextAct(w, 3);
    let infector: Enemy | undefined;
    let at = Infinity;
    let fell = Infinity;
    while (w.time < 900 && !w.actBoss) {
      w.time += 0.1;
      director.update(w, 0.1);
      if (!infector) {
        infector = w.enemies.find((e) => e.name === 'Infector of Souls');
        if (infector) {
          infector.x = w.player.x - 700;
          at = w.time;
        }
      }
      const was = infector && !infector.dead;
      fellInView(w);
      if (was && infector!.dead) fell = w.time;
      if (infector && !infector.dead && w.time < at + 9.9) expect(inView(w, infector)).toBe(false);
    }
    expect(infector?.dead).toBe(true);
    // Brought in once UNSEEN_FOR out of her sight. Before the fix he stood off there two minutes, two waves passing
    // empty at WAVE_MOST each, till the ninth brought him in.
    expect(fell - at).toBeGreaterThanOrEqual(10);
    expect(fell - at).toBeLessThan(15);
    expect(w.actBoss).not.toBeNull();
  });
});
