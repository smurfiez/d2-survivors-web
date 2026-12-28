// HOR-5980: "The curse is not visible ... even though it has been cast (Act IV, Decrepify)", "Amplify works fine, but
// Decrepify not". Each curse held on a monster beside his others (HOR-1110), only the newest laid showed its overlay,
// and renewing an older one never brought it back: a Necromancer holding Decrepify, Weaken, Life Tap and Iron Maiden
// showed Iron Maiden's over every monster, the other three held and never seen. Now each curse a monster holds shows
// its own D2 overlay in turn, one loop of it at a time, whoever laid it: the hero, or gear on her mercenary (his Lower
// Resist's too, which showed none). These hold each overlay over the monster while its curse holds, and none after.
import { describe, expect, test } from 'vitest';
import { Sprite, Texture } from 'pixi.js';
import { castWorld, dummy, SKILLS } from './castWorld.ts';
import { curse, isCursed, updateAfflictions } from '../src/game/afflictions.ts';
import { kitFor, type SkillId } from '../src/game/classes/index.ts';
import { resistance } from '../src/game/combat.ts';
import { runTimers } from '../src/game/effects.ts';
import { rollProcs } from '../src/game/gearHooks.ts';
import { castMercProcs, gearCurseArt, updateGearSkills } from '../src/game/gearSkills.ts';
import type { HeroView } from '../src/game/heroView.ts';
import type { Item } from '../src/game/items.ts';
import { actAs, bringMerc } from '../src/game/merc.ts';
import type { MissileAnim } from '../src/game/missiles.ts';
import { newPlayer } from '../src/game/player.ts';
import type { Enemy, World } from '../src/game/types.ts';

const DT = 1 / 60;

/** Each of the Necromancer's curses and its overlay.txt overlay (necromancer.ts CURSES). */
const CURSES: [SkillId, string][] = [
  ['amplifyDamage', 'curseamplifydamage'],
  ['weaken', 'curseweaken'],
  ['dimVision', 'cursedimvision'],
  ['ironMaiden', 'curseironmaiden'],
  ['terror', 'curseterror'],
  ['lifeTap', 'cursereversevampire'],
  ['decrepify', 'cursedecrepify'],
  ['confuse', 'curseconfuse'],
  ['attract', 'curseattract'],
];
const OVERLAYS = [...CURSES.map(([, overlay]) => overlay), 'curselowerresist'];

/** D2's curse overlays as this game holds them: 24 frames at 25 a second, each frame a texture of its own. */
function lendArt(world: World) {
  const owner = new Map<Texture, string>();
  for (const name of OVERLAYS) {
    const frames = Array.from({ length: 24 }, () => new Texture());
    for (const t of frames) owner.set(t, name);
    world.art.missiles[name] = { frames: [frames], anchorX: 0.5, anchorY: 1.8, blend: 'add', framesPerDirection: 24, fps: 25, directions: 1 } as unknown as MissileAnim;
  }
  return owner;
}

/** The curse overlays drawn over the monsters now. */
function shown(world: World, owner: Map<Texture, string>) {
  return (world.layer.children.filter((c) => c instanceof Sprite && owner.has(c.texture)) as Sprite[]).map((s) => owner.get(s.texture)!);
}

/** Plays `seconds` as a run does: the class's upkeep (the Necromancer's curses run out there), gear's, the afflictions. */
function play(world: World, seconds: number, each?: () => void) {
  const update = kitFor(world.player.cls)?.update;
  for (let t = 0; t < seconds; t += DT) {
    world.grid.clear();
    for (const e of world.enemies) if (!e.dead) world.grid.insert(e);
    update?.(world, DT);
    updateGearSkills(world, DT);
    updateAfflictions(world, DT);
    world.time += DT;
    runTimers(world);
    each?.();
  }
}

/**
 * Plays until the monster's curses have all run out (90 s: an item's level 15 Attract holds 62), checking `overlay`
 * over it while one holds.
 */
function holdsThenLifts(world: World, e: Enemy, owner: Map<Texture, string>, overlay: string) {
  let held = 0;
  play(world, 90, () => {
    if (!isCursed(world, e)) return;
    held++;
    expect(shown(world, owner)).toEqual([overlay]);
  });
  expect(held).toBeGreaterThan(30);
  expect(isCursed(world, e)).toBe(false);
  expect(shown(world, owner)).toEqual([]);
}

describe("each curse shows its own overlay over the monster while it holds, and none after (HOR-5980)", () => {
  test.each(CURSES)("the Necromancer's %s: %s", (id, overlay) => {
    const e = dummy(80, 0);
    const world = castWorld('necromancer', [e]);
    const owner = lendArt(world);
    world.grid.insert(e);
    expect(SKILLS[id].cast(world, 1)).toBe(true);
    expect(isCursed(world, e)).toBe(true);
    holdsThenLifts(world, e, owner, overlay);
  });

  /** An Assassin whose Desert Mercenary wears `mods`, standing beside her, and a monster he strikes. */
  function mercWorld(mods: Item['mods']) {
    const hero = newPlayer('assassin', {} as HeroView);
    hero.level = 60;
    const e = dummy(60, 0);
    const world = castWorld('assassin', [e], hero);
    const owner = lendArt(world);
    world.grid.insert(e);
    const weapon: Item = { id: 'w', base: 'Thresher', type: 'weapon', rarity: 'unique', name: 'Test', level: 75, mods };
    const merc = bringMerc(world, { type: 'desert', name: 0, worn: { weapon }, onDeath: () => {} })!;
    merc.body.standing = true;
    actAs(world, merc.player, () => {
      rollProcs(world, 'hit', e);
      castMercProcs(world);
    });
    return { world, e, owner };
  }

  test.each(CURSES)("%s from gear on the mercenary, on another class's hero: %s", (id, overlay) => {
    const { world, e, owner } = mercWorld([{ stat: `proc:hit:${id}:15`, value: 100 }]);
    expect(isCursed(world, e)).toBe(true);
    holdsThenLifts(world, e, owner, overlay);
  });

  test("the mercenary's Lower Resist from gear (Medusa's Gaze's) shows D2's Lower Resist overlay, its art lent to the run", () => {
    const { world, e, owner } = mercWorld([{ stat: 'proc:hit:lowerResist:7', value: 100 }]);
    expect(resistance(world, e, 'fire')).toBeLessThan(0);
    holdsThenLifts(world, e, owner, 'curselowerresist');
    expect(gearCurseArt({ 'proc:gethit:lowerResist:7': 10 })).toEqual(['curselowerresist']);
    expect(gearCurseArt({ 'proc:hit:decrepify:1': 33 })).toEqual([]);
  });
});

describe('curses stacked on one monster (HOR-1110) each show their overlay in turn (HOR-5980)', () => {
  test('Decrepify, Weaken, Life Tap and Iron Maiden: one overlay at a time, the newest first, each in turn every loop', () => {
    const e = dummy(80, 0);
    const world = castWorld('necromancer', [e]);
    const owner = lendArt(world);
    world.grid.insert(e);
    for (const id of ['decrepify', 'weaken', 'lifeTap', 'ironMaiden'] as SkillId[]) expect(SKILLS[id].cast(world, 1)).toBe(true);
    // The one laid last shows as it lands.
    expect(shown(world, owner)).toEqual(['curseironmaiden']);
    const seen = new Set<string>();
    play(world, 4.5, () => {
      const now = shown(world, owner);
      expect(now.length).toBeLessThanOrEqual(1);
      for (const name of now) seen.add(name);
      // Renewed all along, as a build's casts keep them: before, only the newest ever showed.
      if (world.time % 1 < DT) for (const id of ['decrepify', 'weaken', 'lifeTap', 'ironMaiden'] as SkillId[]) SKILLS[id].cast(world, 1);
    });
    expect([...seen].sort()).toEqual(['curseironmaiden', 'cursedecrepify', 'cursereversevampire', 'curseweaken'].sort());
    // Decrepify still lands among the others: its physical resistance down and its pace slowed.
    expect(resistance(world, e, 'physical')).toBe(-50);
    expect(e.haste).toBeLessThan(1);
  });

  test("a curse laid before its overlay's art is in shows once the art comes (a gear proc's first cast)", () => {
    const e = dummy(60, 0);
    const world = castWorld('assassin', [e]);
    world.grid.insert(e);
    curse(world, e, 0, 5, 'cursedecrepify');
    play(world, 0.5);
    expect(world.layer.children.filter((c) => c instanceof Sprite)).toHaveLength(0);
    const owner = lendArt(world);
    play(world, DT);
    expect(shown(world, owner)).toEqual(['cursedecrepify']);
    play(world, 5);
    expect(shown(world, owner)).toEqual([]);
  });
});
