// HOR-698: an act's start holds the run for its art only so long, and an act boss who came before his art (the white orb
// Andariel, the star Diablo players met on 20261018.1) takes it once it's in. The Director plays here on a stub world.
import { afterEach, describe, expect, test, vi } from 'vitest';
import type { AnimSet } from '../src/game/sprites.ts';
import type { Enemy, World } from '../src/game/types.ts';

vi.mock('../src/game/enemies.ts', async (actual) => ({
  ...(await actual<typeof import('../src/game/enemies.ts')>()),
  // The Director's props at its start: stood in for, so no art is needed.
  spawnEnemy: () => ({ dead: true }),
}));

const { Director, START_HOLD_LIMIT } = await import('../src/game/stage.ts');
const { dress, dressed } = await import('../src/game/enemies.ts');

afterEach(() => vi.restoreAllMocks());

function stubWorld(settled: () => boolean, anims: () => AnimSet | null = () => null): World {
  return {
    difficulty: 'normal',
    time: 0,
    act: 1,
    actStart: 0,
    kills: 0,
    player: { x: 0, y: 0, level: 20 },
    enemies: [],
    corpses: [],
    remains: [],
    hostiles: [],
    pickups: [],
    events: [],
    timers: [],
    view: { halfW: 400, halfH: 300 },
    art: { anims: {} },
    actBoss: null,
    monsters: {
      request() {},
      collect() {},
      anims,
      has: () => false,
      get settled() {
        return settled();
      },
    },
  } as unknown as World;
}

describe("an act's start holds the run for its art only so long (HOR-698)", () => {
  test('a load that never settles holds it START_HOLD_LIMIT seconds, then the act starts', () => {
    let clock = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => clock);
    const w = stubWorld(() => false);
    const director = new Director(w);
    expect(director.ready(w)).toBe(false);
    clock += (START_HOLD_LIMIT - 1) * 1000;
    expect(director.ready(w)).toBe(false);
    clock += 2000;
    expect(director.ready(w)).toBe(true);
    // The next act holds again, from its own start.
    director.nextAct(w);
    expect(director.ready(w)).toBe(false);
  });

  test('art that comes in time starts it at once, as before', () => {
    let settled = false;
    const w = stubWorld(() => settled);
    const director = new Director(w);
    expect(director.ready(w)).toBe(false);
    settled = true;
    expect(director.ready(w)).toBe(true);
  });
});

/** An act boss that came as his placeholder shape: no look of his own drawn. */
function placeholderBoss(): Enemy {
  return {
    type: { look: 'andariel' },
    rank: 'actBoss',
    look: null,
    anims: null,
    tint: 0xeeeeee,
    dead: false,
    direction: 3,
    mode: 'walk',
    sprite: { texture: null, tint: 0xeeeeee, anchor: { set(x: number, y: number) { Object.assign(this, { x, y }); } } },
  } as unknown as Enemy;
}

const pose = () => ({ frames: [[{ id: 'wl' }]], directions: 1, framesPerDirection: 1, anchorX: 0.5, anchorY: 0.9 });

describe('an act boss who came before his art takes it once it is in (HOR-698)', () => {
  test('dress puts him in his own look, and leaves him be while it is still loading', () => {
    let set: AnimSet | null = null;
    const w = stubWorld(() => true, () => set);
    const boss = placeholderBoss();
    expect(dressed(boss)).toBe(false);
    expect(dress(w, boss)).toBe(false);
    expect(boss.look).toBeNull();
    // A look whose every mode failed is no art yet.
    set = {};
    expect(dress(w, boss)).toBe(false);
    set = { WL: pose() as never };
    expect(dress(w, boss)).toBe(true);
    expect(boss.look).toBe('andariel');
    expect(boss.anims).toBe(set);
    expect(boss.sprite.texture).toBe(set.WL!.frames[0][0]);
    expect(boss.sprite.tint).toBe(0xffffff);
    expect(dressed(boss)).toBe(true);
  });

  test('the Director dresses the act boss on its next look at the act', () => {
    const set = { WL: pose() as never };
    const w = stubWorld(() => true, () => set);
    const director = new Director(w);
    director.ready(w);
    const boss = placeholderBoss();
    w.actBoss = boss;
    director.update(w, 1.1);
    expect(boss.look).toBe('andariel');
  });

  test('so does any monster that came as its white placeholder shape, once its look is in (HOR-913)', () => {
    let set: AnimSet | null = null;
    const w = stubWorld(() => true, () => set);
    const director = new Director(w);
    director.ready(w);
    const orb = { ...placeholderBoss(), rank: 'normal', type: { look: 'fallen1' } } as unknown as Enemy;
    w.enemies.push(orb);
    director.update(w, 1.1);
    expect(dressed(orb)).toBe(false);
    set = { WL: pose() as never };
    director.update(w, 1.1);
    expect(orb.look).toBe('fallen1');
    expect(dressed(orb)).toBe(true);
  });
});
