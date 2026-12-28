// HOR-3433: a monster left far behind comes back at a random point round the hero, as a new pack comes, not mirrored
// onto her path: a hero who held one direction had every monster she left behind stacked in one line ahead of her.
import { describe, expect, test } from 'vitest';
import { castWorld, dummy } from './castWorld.ts';
import { updateEnemies } from '../src/game/enemies.ts';
import { GATHER, LEFT_BEHIND } from '../src/game/field.ts';
import { fieldRadius } from '../src/game/reach.ts';
import { seedRandom } from './random.ts';

describe('where a monster left behind comes back (HOR-3433)', () => {
  test('forty left far behind her come back all round her, not on one spot ahead', () => {
    seedRandom(7);
    const world = castWorld('barbarian', []);
    const view = Math.hypot(world.view.halfW, world.view.halfH);
    const { x, y } = world.player;
    // All of them far to her left, as behind a hero running right.
    const left = Array.from({ length: 40 }, (_, i) => dummy(x - view * (LEFT_BEHIND + 0.5), y + (i - 20) * 4));
    world.enemies.push(...left);
    updateEnemies(world, 1 / 60);
    const angles = left.map((e) => Math.atan2(e.y - y, e.x - x));
    // Each came back just out of view...
    for (const e of left) expect(Math.hypot(e.x - x, e.y - y)).toBeLessThan(view * LEFT_BEHIND);
    // ...on every side of her: some behind (left), some ahead (right), above and below, not one line to her right.
    const quarters = new Set(angles.map((a) => Math.floor(((a + Math.PI * 2) % (Math.PI * 2)) / (Math.PI / 2))));
    expect(quarters.size).toBe(4);
    const ahead = angles.filter((a) => Math.abs(a) < Math.PI / 8).length;
    expect(ahead).toBeLessThan(20);
  });

  test("while a tier's boss waits on the ninth's last few (World.gather), one GATHER view radii off comes back near her (HOR-3529)", () => {
    seedRandom(8);
    const world = castWorld('barbarian', []);
    const view = fieldRadius(world.view);
    const { x, y } = world.player;
    const far = (LEFT_BEHIND + GATHER) / 2;
    const e = dummy(x - view * far, y);
    world.enemies.push(e);
    updateEnemies(world, 1 / 60);
    // Short of LEFT_BEHIND, it walks on from where it stood.
    expect(Math.hypot(e.x - x, e.y - y)).toBeGreaterThan(view * GATHER);
    world.gather = true;
    updateEnemies(world, 1 / 60);
    // Gathering, it comes back just out of view.
    expect(Math.hypot(e.x - x, e.y - y)).toBeLessThan(view * GATHER);
  });
});
