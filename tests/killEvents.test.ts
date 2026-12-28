// HOR-1196: an item's kill events (Slain Monsters Rest in Peace, Life after each Kill, Mana after each Kill, skill on
// kill) fired on every kill, the summons' too. With Nature's Peace on, a Necromancer's skeletons, mages, golem and
// revives left no corpse, so Revive, Corpse Explosion and Poison Explosion found none. D2 fires an item's kill event on
// the unit that landed the killing blow (D2MOO SUnitDmg.cpp: UNITEVENT_KILL on the attacker), so only the wearer's
// own kills rest in peace or heal. World.ally marks an ally's damage, carried into what it fires, burns and schedules.
import { describe, expect, test, vi } from 'vitest';

vi.mock('../src/game/pickups.ts', async (actual) => ({
  ...(await actual<typeof import('../src/game/pickups.ts')>()),
  dropItem: () => {},
  dropLoot: () => {},
  dropPotion: () => {},
  spawnGem: () => {},
  spawnPickup: () => {},
}));

const { castWorld, dummy } = await import('./castWorld.ts');
const { damageEnemy } = await import('../src/game/combat.ts');
const { spawnMinion, updateMinions } = await import('../src/game/minions.ts');
const { poison, updateAfflictions } = await import('../src/game/afflictions.ts');
const { runTimers, schedule, shoot, updateProjectiles } = await import('../src/game/effects.ts');
type MinionDef = import('../src/game/minions.ts').MinionDef;
type Enemy = import('../src/game/types.ts').Enemy;
type World = import('../src/game/types.ts').World;

/** A monster of 10 life at (x, 0): any blow kills it. */
function frail(x = 30): Enemy {
  const e = dummy(x, 0);
  Object.defineProperty(e, 'life', { value: 10, writable: true });
  return Object.assign(e, { maxLife: 10, type: { ...e.type, behaviour: 'melee' } });
}

/** A Necromancer's world around `e`, wearing Nature's Peace (Rest in Peace) and +10 Life after each Kill, at half life. */
function wearing(e: Enemy) {
  const world = castWorld('necromancer', [e]);
  world.grid.insert(e);
  Object.assign(world.player, { restInPeace: 1, lifeAfterKill: 10, maxLife: 100, life: 50 });
  return world;
}

const skeleton: MinionDef = { group: 'skeleton', anims: null, life: 10, speed: 0, radius: 8, damage: 100, attackRate: 0.2, reach: 60 };

/** Runs the minions for two seconds. */
function fight(world: World) {
  for (let t = 0; t < 2; t += 0.05) {
    world.time += 0.05;
    updateMinions(world, 0.05);
  }
}

describe("an item's kill events fire on the hero's own kills only", () => {
  test('her own blow: the monster rests in peace, and Life after each Kill heals her', () => {
    const e = frail();
    const world = wearing(e);
    damageEnemy(world, e, 100);
    expect(e.dead).toBe(true);
    expect(e.restInPeace).toBe(true);
    expect(world.remains).toHaveLength(0);
    expect(world.player.life).toBe(60);
  });

  test("a skeleton's blow: the monster leaves its corpse, and she doesn't heal", () => {
    const e = frail();
    const world = wearing(e);
    spawnMinion(world, skeleton, 0, 0);
    fight(world);
    expect(e.dead).toBe(true);
    expect(e.restInPeace).toBeFalsy();
    expect(world.remains).toHaveLength(1);
    expect(world.player.life).toBe(50);
    expect(world.kills).toBe(1);
    // And after the minions' frame, what she deals is hers again.
    expect(world.ally).toBeFalsy();
  });

  test("a summon's missile is the summon's kill (a Skeletal Mage's bolt)", () => {
    const e = frail(80);
    const world = wearing(e);
    const mage: MinionDef = {
      ...skeleton,
      group: 'mage',
      reach: 200,
      strike: (w) => {
        shoot(w, 'magebolt', 0, 0, 0, 400, { damage: 100, life: 0.5, radius: 6 });
      },
    };
    spawnMinion(world, mage, 0, 0);
    for (let t = 0; t < 2; t += 0.05) {
      world.time += 0.05;
      updateMinions(world, 0.05);
      updateProjectiles(world, 0.05);
    }
    expect(e.dead).toBe(true);
    expect(e.restInPeace).toBeFalsy();
    expect(world.player.life).toBe(50);
  });

  test("poison an ally laid kills as the ally's; hers as hers", () => {
    for (const ally of [true, false]) {
      const e = frail();
      const world = wearing(e);
      world.ally = ally;
      poison(world, e, 100, 2);
      world.ally = false;
      for (let t = 0; t < 1; t += 0.05) {
        world.time += 0.05;
        updateAfflictions(world, 0.05);
      }
      expect(e.dead).toBe(true);
      expect(!!e.restInPeace).toBe(!ally);
    }
  });

  test("what an ally schedules runs as the ally's (the Valkyrie's frames, a trap's later blast)", () => {
    const e = frail();
    const world = wearing(e);
    world.ally = true;
    schedule(world, 0.1, () => damageEnemy(world, e, 100));
    world.ally = false;
    world.time = 1;
    runTimers(world);
    expect(e.dead).toBe(true);
    expect(e.restInPeace).toBeFalsy();
    expect(world.ally).toBe(false);
  });
});
