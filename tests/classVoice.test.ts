// HOR-5041: an Amazon wearing Call to Arms yelled the Barbarian's Battle Orders and Battle Cry. Their cast sound is
// skills.txt's stsoundclass, the class's own voice, which D2 1.14d plays only for a hero of the skill's class; gear's
// skills on another class cast without it, and the Barbarian keeps his.
import { afterEach, describe, expect, test, vi } from 'vitest';

const cast: { key: string; own: boolean }[] = [];
vi.mock('../src/game/audio.ts', async (actual) => {
  const real = await actual<typeof import('../src/game/audio.ts')>();
  return { ...real, skillCast: (key: string, own = true) => cast.push({ key, own }) };
});

const { build, castFor, castWorld, dummy } = await import('./castWorld.ts');
const { updateGearSkills } = await import('../src/game/gearSkills.ts');
const { syncPassives } = await import('../src/game/upgrades.ts');
const { CLASS_VOICED, skillCastSounds } = await import('../src/game/audio.ts');

const DT = 1 / 60;
const SHOUTS = ['battleCommand', 'battleOrders', 'battleCry'];

/** The shouts a `cls` hero wearing a Call to Arms casts in 10 s, and whether each was her own class's. */
function wear(cls: 'amazon' | 'barbarian', skills: Parameters<typeof build>[0]) {
  cast.length = 0;
  const world = castWorld(cls, [dummy(30, 0), dummy(-30, 0)]);
  // The runeword's oskills: another class's cast as charges, the Barbarian's own as levels (gearSkills.ts).
  world.player.gearSkills = { 'oskill:battleCommand': 6, 'oskill:battleOrders': 6, 'oskill:battleCry': 4 };
  if (cls === 'barbarian') world.player.skillLevels = { battleCommand: 6, battleOrders: 6, battleCry: 4 };
  castFor(world, build(skills), 10, (w) => {
    updateGearSkills(w, DT);
    syncPassives(w.player, {});
  });
  return cast.filter((c) => SHOUTS.includes(c.key));
}

afterEach(() => {
  cast.length = 0;
});

describe("a skill's class voice is its own class's alone (HOR-5041)", () => {
  test("Call to Arms' shouts on an Amazon cast as hers, not the Barbarian's", () => {
    const shouts = wear('amazon', { magicArrow: 5 });
    expect(new Set(shouts.map((c) => c.key))).toEqual(new Set(SHOUTS));
    expect(shouts.every((c) => !c.own)).toBe(true);
  });

  test('on a Barbarian they keep his voice', () => {
    const shouts = wear('barbarian', { doubleSwing: 5 });
    expect(shouts.length).toBeGreaterThan(0);
    expect(shouts.every((c) => c.own)).toBe(true);
  });

  test("a class voice plays only for its own class; another skill's cast sound plays for anyone", () => {
    for (const key of SHOUTS) expect(CLASS_VOICED.has(key)).toBe(true);
    expect(skillCastSounds('battleOrders', false)).toEqual(['battleOrders.do', 'battleOrders.travel']);
    expect(skillCastSounds('battleOrders', true)).toEqual(['battleOrders.cast', 'battleOrders.do', 'battleOrders.travel']);
    // Enigma's Teleport, a stsound: every class hears it.
    expect(skillCastSounds('teleport', false)).toEqual(['teleport.cast', 'teleport.do', 'teleport.travel']);
  });
});
