// HOR-7351: bright skill effects washed the play area white. Since HOR-9296 a "+N to Static Field" line casts on its own
// recharge, several times a second with Faster Cast Rate, and in a late Terror horde every cast put a fresh additive
// shock, lit white, on each monster in reach, on top of the last cast's, laid its pale reach disc over the last, and with
// Static Ground laid its additive field under her again and again. D2 1.14d's Static Field has no missile to leave a
// shock: it draws a victim's lightning hit only as the monster flinches (its client's hit-mode overlay, here combat.ts
// damageEnemy and cosmetics.ts hitOverlay). And D2 puts an overlay on a unit one at a time (GFX_AddOverlayToUnit takes
// the same overlay off first, Bone Armor's and Hand of God's aside), so ours are drawn one at a time too. What any of it
// does to the monsters is unchanged.
import { Texture } from 'pixi.js';
import { describe, expect, test } from 'vitest';
import { castWorld, dummy } from './castWorld.ts';
import { SKILLS } from '../src/game/skills.ts';
import { spawnMissile, updateFlashes, updateMissiles, updateZones } from '../src/game/effects.ts';
import type { MissileAnim } from '../src/game/missiles.ts';
import type { Enemy, World } from '../src/game/types.ts';

const DT = 1 / 60;
/** A 20-frame additive overlay at 25 fps (D2's shock hit, `lightning`, plays 0.8 s). */
const art = (): MissileAnim => ({
  frames: [Array.from({ length: 20 }, () => Texture.WHITE)],
  directions: 1,
  framesPerDirection: 20,
  anchorX: 0.5,
  anchorY: 0.9,
  fps: 25,
  blend: 'add',
  loop: null,
  explosion: null,
  overlay: null,
  light: null,
});
/** The ground's field, looping as an aura's (Static Ground's Shock Web field). */
const ground = (): MissileAnim => ({ ...art(), loop: [0, 19] });

/** A Sorceress amid a horde of `count` on Normal (its floor leaves them a life: every cast hurts each), with D2's art. */
function horde(count: number) {
  const enemies = Array.from({ length: count }, (_, i) => {
    const angle = (i / count) * Math.PI * 2;
    const e = dummy(Math.cos(angle) * (60 + (i % 3) * 30), Math.sin(angle) * (60 + (i % 3) * 30));
    e.maxLife = 1e7;
    return e;
  });
  const world = castWorld('sorceress', enemies);
  Object.assign(world.art.missiles, { lightning: art(), light_cast_1: art(), 'shock field on ground': ground(), bonearmor_front: art() });
  for (const e of enemies) world.grid.insert(e);
  return { world, enemies };
}

/** What's done is let go each frame, as Game's frame lets it go (Game.ts compact). */
function compact(world: World) {
  for (const list of [world.missiles, world.flashes, world.zones] as { dead: boolean }[][]) {
    const live = list.filter((x) => !x.dead);
    list.length = 0;
    list.push(...live);
  }
}

/** Static Field cast every `every` seconds for `seconds`, the world drawn on between casts. */
function castEvery(world: World, every: number, seconds: number) {
  let next = 0;
  for (let t = 0; t < seconds; t += DT) {
    if (t >= next) {
      world.element = 'lightning';
      SKILLS.staticField.cast(world, 4);
      world.element = null;
      next += every;
    }
    updateMissiles(world, DT);
    updateFlashes(world, DT);
    updateZones(world, DT);
    compact(world);
    world.time += DT;
  }
}

/** The overlays showing on `unit` now in `anim`. */
const riding = (world: World, unit: object, anim: MissileAnim) =>
  world.missiles.filter((m) => m.follow === unit && m.anim === anim && !m.dead && m.time >= 0 && m.time < m.duration && m.sprite.visible !== false);

describe('a gear line casting Static Field several times a second no longer piles its art up (HOR-7351)', () => {
  test('no shock of its own on the horde, the hero one cast overlay, and every monster hurt at every cast', () => {
    const { world, enemies } = horde(40);
    castEvery(world, 0.2, 3);
    const shock = world.art.missiles.lightning;
    for (const e of enemies) expect(riding(world, e, shock)).toHaveLength(0);
    expect(riding(world, world.player, world.art.missiles.light_cast_1)).toHaveLength(1);
    // Every monster still lost life at each cast: only the drawing changed. Its last hit is lightning, which D2 draws
    // as it flinches (cosmetics.ts hitOverlay).
    for (const e of enemies) {
      expect((e as Enemy & { hits: number[] }).hits.length).toBe(15);
      expect(e.lastHit).toBe('lightning');
    }
  });

  test("a missile's shock on a monster it hits again is the one shock, started over (D2's ProgOverlay)", () => {
    const { world, enemies } = horde(1);
    const [e] = enemies;
    spawnMissile(world, 'lightning', e.x, e.y, { follow: e });
    updateMissiles(world, 0.3);
    spawnMissile(world, 'lightning', e.x, e.y, { follow: e });
    const shown = riding(world, e, world.art.missiles.lightning);
    expect(shown).toHaveLength(1);
    expect(shown[0].time).toBeCloseTo(0);
  });

  test('its reach circle shows once, the newest', () => {
    const { world } = horde(10);
    castEvery(world, 0.1, 1);
    const shown = world.flashes.filter((f) => !f.dead && f.life > 0 && f.gfx.visible);
    expect(shown).toHaveLength(1);
  });

  test("Static Ground's field riding on her is drawn once, though every cast's still touches", () => {
    const { world } = horde(10);
    world.player.skillMods = { staticField: 'staticGround' };
    castEvery(world, 0.5, 2);
    const fields = world.zones.filter((z) => !z.dead && z.follow === world.player);
    expect(fields.length).toBeGreaterThanOrEqual(4);
    expect(fields.filter((z) => z.gfx.visible)).toHaveLength(1);
    expect(fields.at(-1)!.gfx.visible).toBe(true);
    // As the newest burns out first (a shorter one), the next newest shows in its place.
    const newest = fields.at(-1)!;
    newest.life = DT / 2;
    updateZones(world, DT);
    expect(fields.filter((z) => !z.dead && z.gfx.visible)).toHaveLength(1);
    expect(fields.at(-2)!.gfx.visible).toBe(true);
  });

  test("one cast is drawn as D2's: its cast overlay on her, and its reach", () => {
    const { world, enemies } = horde(12);
    castEvery(world, 10, DT);
    for (const e of enemies) expect(riding(world, e, world.art.missiles.lightning)).toHaveLength(0);
    expect(riding(world, world.player, world.art.missiles.light_cast_1)).toHaveLength(1);
    expect(world.flashes.filter((f) => !f.dead)).toHaveLength(1);
  });

  test("D2's own exceptions still stack (Bone Armor's overlays), and an overlay laid on the floor is never ended", () => {
    const { world, enemies } = horde(1);
    const [e] = enemies;
    spawnMissile(world, 'bonearmor_front', e.x, e.y, { follow: e });
    spawnMissile(world, 'bonearmor_front', e.x, e.y, { follow: e });
    expect(riding(world, e, world.art.missiles.bonearmor_front)).toHaveLength(2);
    spawnMissile(world, 'lightning', 10, 10);
    spawnMissile(world, 'lightning', 10, 10);
    expect(world.missiles.filter((m) => m.anim === world.art.missiles.lightning && m.time < m.duration)).toHaveLength(2);
  });
});
