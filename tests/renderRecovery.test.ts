// A dark box over the field for the rest of a long session (HOR-994). A frame that drew a freed texture under the
// hero's shadow (AlphaFilter) threw between Pixi's filter push and pop, and Pixi never resets its filter stack: every
// filter after was laid out against the leaked entry, and the shadow drew as a dark square. display.ts closes what a
// failed draw left open; the art banks check the whole stage, every kind of holder, before they free a sheet; and the
// shadows' spare sprites let go of their frames.
import { Container, Graphics, Particle, ParticleContainer, Sprite, Texture, TexturePool } from 'pixi.js';
import { describe, expect, test, vi } from 'vitest';
import { recoverRenderer } from '../src/game/display.ts';
import { Shadows } from '../src/game/shadows.ts';
import { heldTextures, texturesOf } from '../src/game/textureHolders.ts';
import type { Art } from '../src/game/art.ts';
import type { World } from '../src/game/types.ts';

const texture = () => new Texture({ source: Texture.WHITE.source });

describe('a draw that failed half way (display.ts recoverRenderer)', () => {
  test('closes the filters it left open and gives their textures back', () => {
    const back = vi.spyOn(TexturePool, 'returnTexture').mockImplementation(() => {});
    const a = texture();
    const b = texture();
    const filter = { _filterStack: [{ skip: false, inputTexture: a }, { skip: false, inputTexture: b }, { skip: false, inputTexture: texture() }], _filterStackIndex: 2, _activeFilterData: {} };
    recoverRenderer({ filter });
    expect(filter._filterStackIndex).toBe(0);
    expect(filter._activeFilterData).toBeNull();
    expect(back.mock.calls.map(([t]) => t)).toEqual([a, b]);
    // Nothing left open: nothing to do.
    recoverRenderer({ filter });
    expect(back).toHaveBeenCalledTimes(2);
    recoverRenderer({});
  });
});

describe('what the stage draws (textureHolders.ts)', () => {
  test('a sprite’s texture, a graphics’ fills and images, a particle container’s particles', () => {
    const sprite = new Sprite(texture());
    const cel = texture();
    const fill = texture();
    const graphics = new Graphics().texture(cel, 0xffffff, 0, 0, 4, 4).rect(0, 0, 8, 8).fill({ texture: fill });
    const particle = texture();
    const particles = new ParticleContainer();
    particles.addParticle(new Particle({ texture: particle }));
    expect(texturesOf(sprite)).toEqual([sprite.texture]);
    expect(texturesOf(graphics)).toEqual(expect.arrayContaining([cel, fill]));
    expect(texturesOf(particles)).toEqual([particle]);
    const stage = new Container();
    const deep = new Container();
    deep.addChild(graphics);
    stage.addChild(sprite, deep, particles);
    const held = heldTextures(stage);
    for (const t of [sprite.texture, cel, fill, particle]) expect(held.has(t)).toBe(true);
  });

  test('hidden nodes count: one may show again with what it holds', () => {
    const sprite = new Sprite(texture());
    sprite.visible = false;
    const stage = new Container();
    stage.addChild(sprite);
    expect(heldTextures(stage).has(sprite.texture)).toBe(true);
  });
});

describe('the shadows’ spare sprites', () => {
  test('let go of the frames they showed, so a unit’s sheets can go', () => {
    const art = { player: texture(), enemies: {}, pickups: { chest: texture() } } as unknown as Art;
    const shadows = new Shadows(art);
    const frame = texture();
    const unit = new Sprite(frame);
    const hero = Object.assign(new Container(), { shadow: new Container() });
    const world = { player: { x: 0, y: 0, sprite: hero }, view: { halfW: 400, halfH: 300 }, corpses: [], pickups: [], enemies: [{ dead: false, sprite: unit }] } as unknown as World;
    // Its shadow already cast (its AlphaFilter wants a GL context, which Node hasn't got).
    shadows.view.addChild(hero.shadow);
    const camera = new Container();
    shadows.render(world, camera);
    expect(heldTextures(shadows.view).has(frame)).toBe(true);
    // The unit gone: its shadow's sprite holds nothing of it.
    (world.enemies as unknown[]).length = 0;
    shadows.render(world, camera);
    expect(heldTextures(shadows.view).has(frame)).toBe(false);
  });
});
