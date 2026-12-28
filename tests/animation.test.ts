// Animation follow-ups to the HOR-195 review (HOR-199): the hero's get-hit, each class's run stride, summons' walks,
// corpses lying on the floor, and skills playing skills.txt's modes and overlays.
import { Container, Texture } from 'pixi.js';
import { describe, expect, test } from 'vitest';
// skills.ts first, as the game loads it: the class modules wait on it.
import { SKILLS } from '../src/game/skills.ts';
import { blockHit, hitRecovery } from '../src/game/combat.ts';
import { GROUND_Z } from '../src/game/config.ts';
import { bodyZ, CORPSE_FRESH, fresh, MAX_CORPSES, spawnCorpse, updateCorpses } from '../src/game/effects.ts';
import { RUN_STRIDE, runFrames } from '../src/game/heroView.ts';
import { walkRate, type Anim } from '../src/game/sprites.ts';
import type { Corpse, Enemy, Player, World } from '../src/game/types.ts';
import { drawFrom } from './random.ts';

/** D2's run, 9 subtiles a second, straight across the screen (a subtile is 16√2 px across). */
const D2_RUN_ACROSS = 9 * 16 * Math.SQRT2;

describe("the hero's get-hit (D2's hit recovery, as a flinch)", () => {
  const hero = (frames?: number) => ({ maxLife: 120, getHitFrames: frames, action: null }) as unknown as Player;

  test('a hit of a twelfth of her life or more plays her GH for 2·frames − 1 of D2’s 25 a second', () => {
    const sorceress = hero(8);
    expect(hitRecovery(sorceress, 9.9)).toBe(false);
    expect(sorceress.action).toBeNull();
    expect(hitRecovery(sorceress, 10)).toBe(true);
    // D2's 0% Faster Hit Recovery: a Sorceress's 15 frames, a Barbarian's 9.
    expect(sorceress.action).toEqual({ mode: 'GH', time: 0, duration: 15 / 25 });
    const barbarian = hero(5);
    hitRecovery(barbarian, 60);
    expect(barbarian.action?.duration).toBeCloseTo(9 / 25);
  });

  test("it cuts a plain cast short, but no skill's own animation, nor starts again under itself; a block takes over", () => {
    const casting = hero(8);
    casting.action = { mode: 'SC', time: 0.1, duration: 0.4, cast: true };
    expect(hitRecovery(casting, 100)).toBe(true);
    expect(casting.action.mode).toBe('GH');
    const whirling = hero(8);
    whirling.action = { mode: 'A1', time: 0.1, duration: 0.4 };
    expect(hitRecovery(whirling, 100)).toBe(false);
    expect(whirling.action.mode).toBe('A1');
    const flinching = hero(8);
    hitRecovery(flinching, 100);
    flinching.action!.time = 0.3;
    expect(hitRecovery(flinching, 100)).toBe(false);
    expect(flinching.action!.time).toBe(0.3);
    // Without her GH (an older extract) she just takes it.
    expect(hitRecovery(hero(), 100)).toBe(false);

    const paladin = { ...hero(5), block: 75, dexterity: 1000, level: 1, stillFor: 1, cls: 'paladin' } as unknown as Player;
    hitRecovery(paladin, 100);
    const world = { player: paladin, time: 0 } as unknown as World;
    drawFrom(() => 0);
    expect(blockHit(world)).toBe(true);
    expect(paladin.action?.mode).toBe('BL');
  });
});

describe('each run by its own stride', () => {
  test("at D2's run velocity the Sorceress cycles at 16 frames a second, the Barbarian at 19, the Paladin at 13", () => {
    expect(runFrames(D2_RUN_ACROSS, 0, 1, RUN_STRIDE.sorceress)).toBeCloseTo(16, 0);
    expect(runFrames(D2_RUN_ACROSS, 0, 1, RUN_STRIDE.barbarian)).toBeCloseTo(19.4, 1);
    expect(runFrames(D2_RUN_ACROSS, 0, 1, RUN_STRIDE.paladin)).toBeCloseTo(12.7, 1);
    // An unmeasured sheet runs as the Sorceress's.
    expect(runFrames(D2_RUN_ACROSS, 0, 1)).toBeCloseTo(runFrames(D2_RUN_ACROSS, 0, 1, RUN_STRIDE.sorceress));
  });

  test('the wereforms have strides of their own, and straight down the screen covers twice the floor', () => {
    expect(RUN_STRIDE.werewolf).toBeGreaterThan(0);
    expect(RUN_STRIDE.werebear).toBeGreaterThan(0);
    expect(runFrames(0, 150, 1, RUN_STRIDE.druid)).toBeCloseTo(2 * runFrames(150, 0, 1, RUN_STRIDE.druid));
    // A frame step is a step: half the time, half the frames.
    expect(runFrames(150, 0, 0.5, 13)).toBeCloseTo(runFrames(150, 0, 1, 13) / 2);
  });
});

describe("summons walk at their sheets' animdata.d2 rates", () => {
  const sheet = (fps?: number, velocity?: number) => ({ frames: [], directions: 8, framesPerDirection: 8, anchorX: 0.5, anchorY: 0.5, fps, velocity }) as Anim;

  test('at the D2 velocity a rate belongs to, by the floor covered', () => {
    // A Spirit Wolf's walk: 11.7 frames a second at monstats Velocity 5.
    const wolf = sheet(11.71875, 5);
    expect(walkRate(wolf, 5 * 16 * Math.SQRT2, 0)).toBeCloseTo(11.72, 1);
    expect(walkRate(wolf, 4 * 16 * Math.SQRT2, 0)).toBeCloseTo(11.71875 * 0.8, 1);
    // Never under 8 nor over twice its rate, as the monsters' walks (enemies.ts walkFps).
    expect(walkRate(wolf, 20, 0)).toBe(8);
    expect(walkRate(wolf, 2000, 0)).toBeCloseTo(23.4375);
  });

  test('a velocity given for a borrowed monster sheet wins; without one, its rate as it stands; without that, the fallback', () => {
    expect(walkRate(sheet(12.5, 13), 6.5 * 16 * Math.SQRT2, 0, 6.5)).toBeCloseTo(12.5);
    expect(walkRate(sheet(12.5), 300, 0)).toBe(12.5);
    expect(walkRate(sheet(), 300, 0, undefined, 14)).toBe(14);
  });
});

describe('bodies lie on the floor, as D2 leaves its dead', () => {
  const anim: Anim = { frames: [[Texture.EMPTY, Texture.EMPTY, Texture.EMPTY, Texture.EMPTY, Texture.EMPTY]], directions: 1, framesPerDirection: 5, anchorX: 0.5, anchorY: 1, fps: 25 };
  const played = 5 / 25;
  const world = () => ({ corpses: [] as Corpse[], player: { x: 0, y: 0 }, view: { halfW: 400, halfH: 300 }, layer: new Container() }) as unknown as World;
  const monster = (x: number, y: number) => ({ anims: { DT: anim }, type: { art: 'x' }, rank: 'normal', direction: 0, sprite: { scale: { x: 1, y: 1 } }, tint: 0xffffff, x, y }) as unknown as Enemy;

  test("once its death has played it lies in D2's dead mode, DD, where its art has it (HOR-3018)", () => {
    // A ghost's DT ends on a tall column of mist; its DD is a small remnant, on a sheet of its own with its own anchor.
    const column = new Texture();
    const remnant = [new Texture(), new Texture()];
    const dt: Anim = { ...anim, frames: [[Texture.EMPTY, Texture.EMPTY, Texture.EMPTY, Texture.EMPTY, column], [Texture.EMPTY, Texture.EMPTY, Texture.EMPTY, Texture.EMPTY, column]], directions: 2 };
    const dd: Anim = { frames: [[remnant[0]], [remnant[1]]], directions: 2, framesPerDirection: 1, anchorX: 0.4, anchorY: 0.7 };
    const w = world();
    const ghost = Object.assign(monster(0, 0), { anims: { DT: dt, DD: dd }, direction: 1 });
    const c = spawnCorpse(w, ghost)!;
    updateCorpses(w, played * 0.5);
    expect(c.sprite.texture).not.toBe(remnant[1]);
    updateCorpses(w, played);
    expect(c.sprite.texture).toBe(remnant[1]);
    expect([c.sprite.anchor.x, c.sprite.anchor.y]).toEqual([0.4, 0.7]);
    updateCorpses(w, 10);
    expect(c.sprite.texture).toBe(remnant[1]);
    // Without a DD (an older extraction), DT's last frame, as before.
    const old = spawnCorpse(w, Object.assign(monster(0, 0), { anims: { DT: dt }, direction: 1 }))!;
    updateCorpses(w, played + 1);
    expect(old.sprite.texture).toBe(column);
  });

  test('it falls among the living, then lies under them; bodies sort among themselves by their feet', () => {
    const w = world();
    const c = spawnCorpse(w, monster(0, 50))!;
    expect(c.sprite.zIndex).toBe(49);
    updateCorpses(w, played);
    expect(c.sprite.zIndex).toBe(bodyZ(50));
    expect(bodyZ(-1e6)).toBeGreaterThan(GROUND_Z + 4);
    expect(bodyZ(1e6)).toBeLessThan(GROUND_Z + 10);
    expect(bodyZ(51)).toBeGreaterThan(bodyZ(50));
    // Under any living thing standing anywhere a run can take it.
    expect(bodyZ(1e6)).toBeLessThan(-1e5 + 10);
  });

  test("it's a corpse to the game's rules for as long as bodies lay before; it lies on until left behind or 30 s", () => {
    const w = world();
    const c = spawnCorpse(w, monster(0, 0))!;
    updateCorpses(w, played + CORPSE_FRESH - 0.01);
    expect(fresh(c)).toBe(true);
    updateCorpses(w, 0.02);
    expect(fresh(c)).toBe(false);
    expect(c.dead).toBe(false);
    for (let t = 0; t < 27; t += 1) updateCorpses(w, 1);
    expect(c.dead).toBe(false);
    expect(c.sprite.alpha).toBe(1);
    for (let t = 0; t < 2; t += 0.25) updateCorpses(w, 0.25);
    expect(c.dead).toBe(true);

    const far = world();
    const left = spawnCorpse(far, monster(2000, 0))!;
    updateCorpses(far, played);
    expect(left.fadeFrom).toBeDefined();
    updateCorpses(far, 1);
    expect(left.dead).toBe(true);
  });

  test('past MAX_CORPSES the oldest fades to make room, and every death still plays', () => {
    const w = world();
    const first = spawnCorpse(w, monster(0, 0))!;
    for (let i = 1; i < MAX_CORPSES; i++) spawnCorpse(w, monster(i, 0));
    expect(first.fadeFrom).toBeUndefined();
    expect(spawnCorpse(w, monster(0, 1))).not.toBeNull();
    expect(first.fadeFrom).toBeDefined();
    expect(fresh(first)).toBe(false);
  });

  test('a body something took goes at once', () => {
    const w = world();
    const c = spawnCorpse(w, monster(0, 0))!;
    c.time = Infinity;
    updateCorpses(w, 0.016);
    expect(c.dead).toBe(true);
  });
});

describe("skills play skills.txt's anim and castoverlay", () => {
  test('Holy Shield and Exile cast with SC, Blade Fury throws with A1, War Cry flares WarcryHit on the hero', () => {
    expect(SKILLS.holyShield.mode).toBeUndefined();
    expect(SKILLS.exile.mode).toBeUndefined();
    expect(SKILLS.bladeFury.mode).toBe('A1');
    expect(SKILLS.warCry.castOverlay).toBe('warcry');
  });
});
