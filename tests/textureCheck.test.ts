// ?texturecheck (HOR-523): every free notes its stack, and a sprite on stage drawing a freed texture is reported once,
// with what in the world holds it and the stack that freed it.
import { Container, Sprite, Texture } from 'pixi.js';
import { describe, expect, test, vi } from 'vitest';
import { checkStage, ownerOf, recordFrees, textureCheck } from '../src/game/textureCheck.ts';

/** Frees a texture, as an unload would: the stack it's found by. */
function unloadBarrel(texture: Texture) {
  texture.destroy(true);
}

describe('?texturecheck', () => {
  test('a sprite drawing a freed texture is reported once, with its owner and the stack that freed it', () => {
    recordFrees();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const stage = new Container();
    const layer = stage.addChild(new Container());
    const texture = new Texture();
    const sprite = layer.addChild(new Sprite(texture));
    const world = { layer, enemies: [{ type: 'barrel', sprite }] };
    expect(checkStage(stage, world)).toEqual([]);

    unloadBarrel(texture);
    const found = checkStage(stage, world);
    expect(found).toHaveLength(1);
    expect(found[0].path).toBe('/0:Container/0:Sprite');
    expect(found[0].owner).toBe('world.enemies[0].sprite barrel');
    expect(found[0].freed).toContain('unloadBarrel');
    expect(console.error).toHaveBeenCalledTimes(1);
    // Once only, however many frames it's drawn.
    expect(checkStage(stage, world)).toEqual([]);
    expect(textureCheck.found.length).toBeGreaterThanOrEqual(1);
  });

  test("what isn't drawn (hidden, or culled) isn't reported", () => {
    recordFrees();
    const stage = new Container();
    const hidden = stage.addChild(new Sprite(new Texture()));
    hidden.visible = false;
    const culled = stage.addChild(new Sprite(new Texture()));
    culled.renderable = false;
    hidden.texture.destroy(true);
    culled.texture.destroy(true);
    expect(checkStage(stage)).toEqual([]);
  });

  test('an owner is found by any field of an item in any of the world lists', () => {
    const glow = new Sprite();
    expect(ownerOf(glow, { corpses: [], pickups: [{ kind: 'gold' }, { kind: 'chest', glow }] })).toBe('world.pickups[1].glow chest');
    expect(ownerOf(glow, null)).toBe('');
  });
});

