// HOR-7962: Energy Shield showed nothing on her. D2's state energyshield wears overlay.txt's energyshield
// (ManaShieldBall), the orb floating over the Sorceress's head while the shield is up; the extraction has it, but
// nothing drew it. It rides on her now while she has the passive, and goes when she falls. Drawn only: it moves nothing
// the run plays.
import { Texture } from 'pixi.js';
import { describe, expect, test } from 'vitest';
// skills.ts first, as the game loads it: the class modules wait on it.
import '../src/game/skills.ts';
import { castWorld } from './castWorld.ts';
import { syncPassives } from '../src/game/upgrades.ts';
import { sorceress } from '../src/game/classes/sorceress.ts';
import { checksum } from '../src/game/checksum.ts';
import type { World } from '../src/game/types.ts';

const ORB = new Texture({ source: Texture.WHITE.source });
const orbArt = { frames: [[ORB, ORB]], directions: 1, framesPerDirection: 2, anchorX: 0.5, anchorY: 1, fps: 8, blend: 'normal', loop: null, explosion: null, overlay: null, light: null };

function sorceressWith(energyShield: number) {
  const world = castWorld('sorceress', []);
  (world.art.missiles as Record<string, unknown>).energyshield = orbArt;
  syncPassives(world.player, { energyShield });
  return world;
}

const orbs = (world: World) => world.layer.children.filter((c) => 'texture' in c && c.texture === ORB && c.visible);

describe("Energy Shield's orb over her head (HOR-7962)", () => {
  test('rides on her while she has Energy Shield, and not without it', () => {
    const shielded = sorceressWith(1);
    sorceress.update!(shielded, 1 / 60);
    expect(orbs(shielded)).toHaveLength(1);
    shielded.player.x = 50;
    sorceress.update!(shielded, 1 / 60);
    expect(orbs(shielded)[0].position.x).toBe(50);

    const plain = sorceressWith(0);
    sorceress.update!(plain, 1 / 60);
    expect(orbs(plain)).toHaveLength(0);
  });

  test('goes when she falls', () => {
    const world = sorceressWith(3);
    sorceress.update!(world, 1 / 60);
    world.player.life = 0;
    sorceress.update!(world, 1 / 60);
    expect(orbs(world)).toHaveLength(0);
  });

  test('drawing it changes nothing the run plays', () => {
    const drawn = sorceressWith(5);
    const bare = sorceressWith(5);
    delete (bare.art.missiles as Record<string, unknown>).energyshield;
    for (let i = 0; i < 30; i++) {
      sorceress.update!(drawn, 1 / 60);
      sorceress.update!(bare, 1 / 60);
    }
    expect(orbs(drawn)).toHaveLength(1);
    expect(checksum(drawn)).toEqual(checksum(bare));
  });
});
