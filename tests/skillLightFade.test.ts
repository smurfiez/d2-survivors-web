// HOR-4732 (a player couldn't see the hero for her spells' light, with SKILL EFFECTS at 50%): VIDEO OPTIONS' SKILL EFFECTS (HOR-842) faded the hero's
// spells but not the coloured light they cast on the floor, which lighting.ts drew at full strength whatever the slider.
// The slider's hint is "Fades your own skills only": a hero's missile, projectile or fire now lights the floor at the
// same opacity as it draws; a monster's always in full, and at 100% every light stays D2's.
import { Container, Sprite, Texture } from 'pixi.js';
import { afterEach, describe, expect, test } from 'vitest';
import { shoot, spawnMissile } from '../src/game/effects.ts';
import { effectOpacity, reloadEffectSetting, setEffectSlider } from '../src/game/effectOpacity.ts';
import { Lighting } from '../src/game/lighting.ts';
import type { MissileAnim } from '../src/game/missiles.ts';
import type { World } from '../src/game/types.ts';

const HERO = 0xff8000;
const FOE = 0x2040ff;
const anim = (color: number): MissileAnim => ({ frames: [[Texture.WHITE]], directions: 1, framesPerDirection: 1, anchorX: 0.5, anchorY: 0.5, fps: 25, blend: 'normal', loop: [0, 0], explosion: null, overlay: null, light: { radius: 6, color } });

function world() {
  return {
    time: 1,
    act: 2,
    player: { x: 0, y: 0, skills: [] },
    view: { halfW: 640, halfH: 360 },
    layer: new Container(),
    art: { missiles: { firebolt: anim(HERO), blizzard: anim(HERO), frostbolt: anim(FOE) }, projectiles: {} },
    pickups: [],
    projectiles: [],
    zones: [],
    missiles: [],
    enemies: [],
  } as unknown as World & { source?: string };
}

/** The colours and strengths lighting.ts places this frame (its glow sprites), its canvas-drawn parts left out. */
function lights(w: World) {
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
  lighting.render(w, camera, { render: () => {} } as never, 1280, 720);
  const { glows, reaches } = lighting as unknown as { glows: Sprite[]; reaches: Sprite[] };
  // The first is the hero's own glow, never faded.
  return glows.slice(1).filter((s) => s.visible).map((s, i) => ({ color: s.tint, glow: s.alpha, reach: reaches[i + 1].alpha }));
}

/** A hero's Fire Bolt flying, her Blizzard's shard falling, and a monster's Frost Bolt bursting, lit at `slider`. */
function fight(slider: number) {
  setEffectSlider(slider);
  const w = world();
  w.source = 'fireBolt';
  shoot(w, 'fireBolt', 100, 0, 0, 300, { damage: 1, life: 1, radius: 8, missile: 'firebolt' });
  spawnMissile(w, 'blizzard', 0, 100, { duration: 10 });
  w.source = undefined;
  spawnMissile(w, 'frostbolt', -100, 0, { duration: 10 });
  return lights(w);
}

afterEach(() => {
  setEffectSlider(1);
  reloadEffectSetting();
});

describe("SKILL EFFECTS fades the hero's skill lights on the floor too (HOR-4732)", () => {
  test("at 50% the hero's missile and projectile lights dim to the slider's opacity; a monster's stays whole", () => {
    const shown = fight(0.5);
    const faded = effectOpacity();
    expect(faded).toBeLessThan(1);
    const hero = shown.filter((l) => l.color === HERO);
    expect(hero).toHaveLength(2);
    for (const l of hero) {
      expect(l.glow).toBeCloseTo(faded);
      expect(l.reach).toBeCloseTo(faded);
    }
    expect(shown.filter((l) => l.color === FOE)).toEqual([{ color: FOE, glow: 1, reach: 1 }]);
  });

  test('at 100% every light is D2\'s, in full', () => {
    const shown = fight(1);
    expect(shown).toHaveLength(3);
    for (const l of shown) expect([l.glow, l.reach]).toEqual([1, 1]);
  });

  test("a hero's fire on the floor dims with the same opacity it draws at (Zone.alpha)", () => {
    setEffectSlider(0);
    const w = world();
    w.zones.push({ x: 0, y: 0, radius: 40, life: 5, dead: false, anim: anim(HERO), alpha: effectOpacity() } as never);
    w.zones.push({ x: 60, y: 0, radius: 40, life: 5, dead: false, anim: anim(FOE) } as never);
    const shown = lights(w);
    expect(shown.find((l) => l.color === HERO)?.glow).toBeCloseTo(effectOpacity());
    expect(shown.find((l) => l.color === FOE)?.glow).toBe(1);
  });
});
