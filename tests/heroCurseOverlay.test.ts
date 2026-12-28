// HOR-3978: a monster's curse on the hero showed on her debuff row but not over her. An Oblivion Knight's Decrepify drew
// the monsters' pack's `cursedecrepify`, which is D2's Decrepify cast (missiles.txt's, the CurseArea: 16 directions of a
// small swirl, over her feet for a moment), never overlay.txt's CurseDecrepifyEffect over her head; and a monster's
// Conviction drew nothing on her, where D2 draws its target state's overlay (states.txt conviction's convictionback).
// These hold that her curse's overlay is the classes' sheet (missiles.json), whatever the monsters' pack holds under its
// name, and that Conviction's lies under her while she stands in one.
import { describe, expect, test, vi } from 'vitest';
import { Sprite, Texture } from 'pixi.js';
import type { MissileAnim } from '../src/game/missiles.ts';

/** The classes' overlay sheets as this game loads them for the act (monsterBank.ts classMissile), stubbed. */
const sheets = new Map<string, MissileAnim>();
vi.mock('../src/game/monsterBank.ts', async (load) => ({
  ...(await load<typeof import('../src/game/monsterBank.ts')>()),
  classMissile: (name: string) => sheets.get(name) ?? null,
}));

const { castWorld } = await import('./castWorld.ts');
const { cursePlayer, clearAfflictions, HERO_OVERLAY_SHEETS, updatePlayerAfflictions } = await import('../src/game/playerAfflictions.ts');
const { updateMissiles } = await import('../src/game/effects.ts');

/** A sheet of `frames` textures, each owned by `name`, as an overlay's art: its frames name it when drawn. */
function sheet(name: string, owner: Map<Texture, string>, directions = 1, frames = 24): MissileAnim {
  const rows = Array.from({ length: directions }, () => Array.from({ length: frames }, () => new Texture()));
  for (const row of rows) for (const t of row) owner.set(t, name);
  return { frames: rows, anchorX: 0.5, anchorY: 1.8, blend: 'add', framesPerDirection: frames, fps: 25, directions } as unknown as MissileAnim;
}

function world() {
  const owner = new Map<Texture, string>();
  sheets.clear();
  for (const name of HERO_OVERLAY_SHEETS) sheets.set(name, sheet(name, owner));
  const w = castWorld('barbarian', []);
  // The monsters' pack: Decrepify's cast under the overlay's name (an Oblivion Knight brought it), and D2's flash.
  w.art.missiles.cursedecrepify = sheet('decrepify cast', owner, 16, 20);
  w.art.missiles.curse_hit = sheet('curse_hit', owner, 1, 10);
  return { w, owner };
}

/** Plays `seconds` of her afflictions and the world's missiles, as a run's tick does. */
function play(w: ReturnType<typeof castWorld>, seconds: number) {
  const dt = 1 / 25;
  for (let t = 0; t < seconds; t += dt) {
    updatePlayerAfflictions(w, dt);
    updateMissiles(w, dt);
  }
}

/** The overlays drawn now, by name, with their draw order against her. */
function drawn(w: ReturnType<typeof castWorld>, owner: Map<Texture, string>) {
  return (w.layer.children.filter((c) => c instanceof Sprite && !c.destroyed && owner.has(c.texture)) as Sprite[]).map((s) => ({ name: owner.get(s.texture)!, z: s.zIndex - w.player.y }));
}

describe("a monster's curse on the hero (HOR-3978)", () => {
  test("an Oblivion Knight's Decrepify draws its overlay over her for as long as it lasts, never its cast", () => {
    const { w, owner } = world();
    cursePlayer(w, 'decrepify');
    play(w, 2.5);
    expect(drawn(w, owner).map((d) => d.name)).toEqual(['cursedecrepify']);
    play(w, 3);
    expect(drawn(w, owner)).toEqual([]);
  });

  test("a Cursed monster's Amplify Damage draws its overlay, D2's flash first, and a Decrepify after replaces it", () => {
    const { w, owner } = world();
    cursePlayer(w, 'amplify');
    play(w, 0.04);
    expect(drawn(w, owner).map((d) => d.name).sort()).toEqual(['curse_hit', 'curseamplifydamage']);
    play(w, 1);
    expect(drawn(w, owner).map((d) => d.name)).toEqual(['curseamplifydamage']);
    cursePlayer(w, 'decrepify');
    play(w, 0.5);
    expect(drawn(w, owner).map((d) => d.name)).not.toContain('curseamplifydamage');
    expect(drawn(w, owner).map((d) => d.name)).toContain('cursedecrepify');
  });

  test("standing in a monster's Conviction draws its overlay under her, gone once she's out of it", () => {
    const { w, owner } = world();
    w.afflictions.conviction = 30;
    w.afflictions.convictionLeft = 0.5;
    play(w, 0.2);
    const conviction = drawn(w, owner).find((d) => d.name === 'convictionback');
    expect(conviction?.z).toBeLessThan(0);
    play(w, 0.5);
    expect(drawn(w, owner)).toEqual([]);
  });

  test('a Resurrect lifts the overlay with the curse', () => {
    const { w, owner } = world();
    cursePlayer(w, 'decrepify');
    play(w, 0.5);
    clearAfflictions(w);
    play(w, 0.1);
    expect(drawn(w, owner)).toEqual([]);
  });

  test("the overlay is drawn only: the afflictions the checksum hashes hold no trace of it", () => {
    const { w } = world();
    cursePlayer(w, 'amplify');
    play(w, 0.5);
    expect(Object.values(w.afflictions).some((v) => typeof v === 'object' && v !== null && 'sprite' in v)).toBe(false);
  });
});
