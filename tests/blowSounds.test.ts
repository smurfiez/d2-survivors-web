// HOR-768: the Barbarian's blows (and every hero's weapon blows) played no swing and no impact. Each blow now swings in
// D2's sound for the weapon in hand and lands with its impact, both by weapons.txt's hit class, as D2 1.14 picks them.
import { beforeEach, describe, expect, test, vi } from 'vitest';
import type { AudioManifest } from '../src/game/audio.ts';
import type { Enemy, World } from '../src/game/types.ts';

const played: { key: string; delay?: number }[] = [];
const loaded: string[][] = [];
vi.mock('../src/game/audio.ts', async (actual) => {
  const real = await actual<typeof import('../src/game/audio.ts')>();
  return {
    ...real,
    play: (key: string, options?: { delay?: number }) => played.push({ key, delay: options?.delay }),
    loadSounds: (wanted: (key: string) => boolean) => loaded.push(['swing.hth', 'impact.hth', 'swing.1hsl', 'impact.1hsl', 'swing.staf', 'impact.staf'].filter(wanted)),
  };
});

const { heroHitClass } = await import('../src/game/attack.ts');
const { initAudio } = await import('../src/game/audio.ts');
const { heroBlowLands, heroBlowSounds } = await import('../src/game/blowSounds.ts');
const { BLOW_SOUNDS, HIT_CLASSES } = await import('../src/game/hitClass.ts');

const DT = 1 / 60;

function world(): World {
  return { player: { x: 0, y: 0, radius: 12, action: null } } as unknown as World;
}
const monster = (x: number) => ({ x, y: 0, radius: 10 }) as Enemy;

beforeEach(() => {
  played.length = 0;
  loaded.length = 0;
});

describe("a weapon blow's swing and impact (HOR-768)", () => {
  test('a blow that has just begun swings D2 frames into it, and lands once on a monster in reach', () => {
    const w = world();
    heroBlowSounds(w, '1hsl', DT);
    expect(loaded).toEqual([['swing.1hsl', 'impact.1hsl']]);
    w.player.action = { mode: 'A1', time: DT, duration: 0.64 };
    heroBlowSounds(w, '1hsl', DT);
    expect(played).toEqual([{ key: 'swing.1hsl', delay: 6 / 25 }]);
    heroBlowLands(w, monster(500)); // out of reach: a summon's, or a spell's
    heroBlowLands(w, monster(30));
    heroBlowLands(w, monster(30));
    expect(played.map((p) => p.key)).toEqual(['swing.1hsl', 'impact.1hsl']);
    // The same blow going on swings no more.
    w.player.action.time += DT;
    heroBlowSounds(w, '1hsl', DT);
    expect(played).toHaveLength(2);
  });

  test('a quick blow swings no later than halfway through it; a two-handed one later than a one-handed', () => {
    const w = world();
    w.player.action = { mode: 'A2', time: DT, duration: 0.2 };
    heroBlowSounds(w, '1hsl', DT);
    expect(played[0].delay).toBeCloseTo(0.1);
    expect(BLOW_SOUNDS['2hsl'].delay).toBeGreaterThan(BLOW_SOUNDS['1hsl'].delay);
  });

  test("a whirl's swing set partway, a cast, a wereform's or a bow's blow swings silent", () => {
    const w = world();
    w.player.action = { mode: 'A1', time: 0.3, duration: 0.6 };
    heroBlowSounds(w, '1hsl', DT);
    w.player.action = { mode: 'SC', time: DT, duration: 0.6 };
    heroBlowSounds(w, '1hsl', DT);
    w.player.action = { mode: 'A1', time: DT, duration: 0.6 };
    heroBlowSounds(w, '1hsl', DT, true);
    w.player.action = { mode: 'A1', time: DT, duration: 0.6 };
    heroBlowSounds(w, 'bow', DT);
    heroBlowLands(w, monster(20));
    expect(played).toEqual([]);
  });

  test('every hit class D2 swings with sounds through a swing and an impact of its own', () => {
    for (const hitClass of HIT_CLASSES) {
      const { swing, impact } = BLOW_SOUNDS[hitClass];
      expect(impact).toMatch(/^impact_\w+_1$/);
      if (swing) expect(swing).toMatch(/^weapon_\w+_1$/);
    }
    expect(HIT_CLASSES.filter((h) => !BLOW_SOUNDS[h].swing)).toEqual(['bow', 'xbow', 'claw']);
  });
});

describe('the hit class of the weapon in hand', () => {
  test("weapons.txt's by the weapon's name, else the starting weapon's", () => {
    vi.stubGlobal('addEventListener', () => {});
    initAudio({ sounds: {}, music: {}, drops: {}, weapons: { 'war staff': 'staf', 'hand axe': '1hsl' } } satisfies AudioManifest);
    const item = (base: string) => ({ base }) as never;
    expect(heroHitClass('sorceress', { weapon: item('War Staff') })).toBe('staf');
    // Her Short Staff swings as a club does, and the Barbarian's Hand Axes as a sword (weapons.txt hit class).
    expect(heroHitClass('sorceress', {})).toBe('club');
    expect(heroHitClass('barbarian', {})).toBe('1hsl');
    // A weapon the extraction doesn't know: the starting weapon's, as it's drawn.
    expect(heroHitClass('necromancer', { weapon: item('Mystery Wand') })).toBe('1hss');
  });
});
