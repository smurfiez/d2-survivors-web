// HOR-5775: the act's red portal blinked while a Hammerdin fought beside it. lighting.ts draws at most 64 lights a frame,
// and the portal's gate is a lasting missile, lit after the fight's projectiles: a screen of Blessed Hammers took them
// all, frame by frame. Like the chests (HOR-388) and the Worldstone Shard (HOR-4928), the portal, the act's way on, is
// lit before the fight's missiles now, so its light holds.
import { Container, Sprite, Texture } from 'pixi.js';
import { expect, test } from 'vitest';
import { Lighting } from '../src/game/lighting.ts';
import type { MissileAnim } from '../src/game/missiles.ts';
import { Portal } from '../src/game/portal.ts';
import type { World } from '../src/game/types.ts';

const RED = 0xff3020;
const anim = (color: number): MissileAnim => ({ frames: [[Texture.WHITE]], directions: 1, framesPerDirection: 1, anchorX: 0.5, anchorY: 0.5, fps: 25, blend: 'normal', loop: [0, 0], explosion: null, overlay: null, light: { radius: 6, color } });

test("the portal's light holds while 80 Blessed Hammers glow on screen", () => {
  const hammer = anim(0xdede7f);
  const world = {
    time: 1,
    act: 2,
    player: { x: 0, y: 0 },
    view: { halfW: 640, halfH: 360 },
    layer: new Container(),
    art: { missiles: { redportal: anim(RED) } },
    pickups: [],
    projectiles: Array.from({ length: 80 }, (_, i) => ({ x: (i % 10) * 20 - 100, y: Math.floor(i / 10) * 20 - 80, anim: { light: hammer.light }, kind: 'blessedHammer', dead: false })),
    zones: [],
    missiles: [],
    enemies: [],
  } as unknown as World;
  new Portal(world, 60, 40, true);
  // Its parts but the canvas-drawn gradients (Node has no canvas), and its map passes (renderMap) left out: what's
  // under test is which lights it places.
  const lighting = Object.create(Lighting.prototype) as Lighting;
  Object.assign(lighting, {
    enabled: true,
    night: false,
    fixed: [],
    setting: null,
    beacons: () => [],
    objects: () => [],
    glow: new Sprite(Texture.WHITE),
    shade: new Sprite(Texture.WHITE),
    glowTexture: Texture.WHITE,
    reachTexture: Texture.WHITE,
    glowWorld: new Container(),
    mapWorld: new Container(),
    glows: [],
    reaches: [],
    used: 0,
    seeds: new WeakMap(),
    angle: 0,
    target: null,
    snap: false,
    eased: [0, 0, 0],
    time: 0,
    renderMap: () => {},
  });
  const camera = new Container();
  camera.position.set(640, 360);
  lighting.render(world, camera, { render: () => {} } as never, 1280, 720);
  const glows = (lighting as unknown as { glows: Sprite[] }).glows.filter((s) => s.visible);
  expect(glows).toHaveLength(64);
  expect(glows.some((s) => s.tint === RED && s.x === 60 && s.y === 40)).toBe(true);
});
