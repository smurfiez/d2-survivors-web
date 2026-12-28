// HOR-6231: Attract's Lure stood its totem as a flat cream rectangle in every game, the stand-in Bone Prison draws only
// where its art isn't extracted. The totem is one of D2's bone-wall pieces now (monstats boneprison1, the Necromancer's
// Bone Prison unit): rising, standing for the Lure's time (lure.ts lureTime, 3.5 s at Attract's level 1), then crumbling. The rectangle stays for a game without it.
import { Graphics, Sprite, Texture } from 'pixi.js';
import { describe, expect, test } from 'vitest';
import { build, castOnce, castWorld, dummy } from './castWorld.ts';
import { CLASS_ART } from '../src/game/classes/skillArt.ts';
import { lureTime } from '../src/game/classes/lure.ts';
import type { AnimSet } from '../src/game/sprites.ts';

/** `n` frames in one direction, each a texture of its own, to tell which is drawn. */
const sheet = (n: number) => ({
  frames: [Array.from({ length: n }, () => new Texture({ source: Texture.WHITE.source }))],
  directions: 1,
  framesPerDirection: n,
  anchorX: 0.5,
  anchorY: 1,
});
/** A bone-wall piece's three modes: rising (S1), standing (NU), crumbling (DT). */
const bone = (): AnimSet => ({ S1: sheet(5), NU: sheet(1), DT: sheet(5) });

/** One Lure cast at a monster 230 px off, played `seconds`, with the bone-wall art or without. */
function lure(seconds: number, withArt: boolean) {
  const world = castWorld('necromancer', [dummy(0, 230)]);
  const piece = bone();
  if (withArt) world.art.summons = { bonePrison1: piece, bonePrison2: bone(), bonePrison3: bone(), bonePrison4: bone() };
  world.player.skillMods = { attract: 'lure' };
  castOnce(world, build({ attract: 1 }), 'attract', seconds);
  const textures = new Set([...piece.S1!.frames[0], ...piece.NU!.frames[0], ...piece.DT!.frames[0]]);
  const sprites = world.layer.children.filter((c): c is Sprite => c instanceof Sprite && !c.destroyed && textures.has(c.texture));
  const rectangles = world.flashes.filter((f) => !f.dead && f.maxLife === lureTime(1));
  return { world, piece, sprites, rectangles };
}

describe("Attract's Lure stands D2's bone as its totem (HOR-6231)", () => {
  test('with the art, the totem is a bone-wall piece at the monster, standing, and no rectangle', () => {
    const { piece, sprites, rectangles } = lure(1, true);
    expect(rectangles).toHaveLength(0);
    expect(sprites).toHaveLength(1);
    expect(sprites[0].position.x).toBe(0);
    expect(sprites[0].position.y).toBe(230);
    expect(sprites[0].texture).toBe(piece.NU!.frames[0][0]);
  });

  test('it rises first, and is gone once the Lure ends and it has crumbled', () => {
    const { piece, sprites } = lure(0.05, true);
    expect(sprites).toHaveLength(1);
    expect(piece.S1!.frames[0]).toContain(sprites[0].texture);
    expect(lure(5, true).sprites).toHaveLength(0);
  });

  test("Attract loads that piece itself, so a Necromancer without Bone Prison has it", () => {
    expect(CLASS_ART.necromancer.skills.attract?.units).toContain('bonePrison1');
    expect(CLASS_ART.necromancer.skills.attract?.lent).toContain('cursecast');
  });

  test('without the art, it stays the rectangle it was', () => {
    const { sprites, rectangles } = lure(1, false);
    expect(sprites).toHaveLength(0);
    expect(rectangles).toHaveLength(1);
    expect(rectangles[0].gfx).toBeInstanceOf(Graphics);
  });
});
