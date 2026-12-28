// Bone Spirit clears a horde at least as well as the Bone Spear it evolves from, and stays ahead on one monster
// (HOR-1072). Bone Spear's three spears each pierce every monster in their line; Bone Spirit's spirits each hunt one of
// the nearest monsters down and hit it alone, as D2's, so it sends more of them a cast. Measured over a fight: every
// cast as its recharge lets it, on monsters that never fall.
import { describe, expect, test } from 'vitest';
import { build, castFor, castOnce, castWorld, dummy, type Dummy } from './castWorld.ts';
import { seedRandom } from './random.ts';
import type { SkillId } from '../src/game/classes/index.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { newPlayer } from '../src/game/player.ts';
import { simRandom } from '../src/game/simRandom.ts';

const FIGHT = 12;
const PLUS = [0, 3, 6];

/**
 * A mid-run field around the hero: 90 monsters (field.ts FLOORS, an act's floor at its peak) within 320 px of her, the
 * view's half height and a little more, none closer than 34 px to another or 50 to her.
 */
function field(): Dummy[] {
  seedRandom(11);
  const out: Dummy[] = [];
  while (out.length < 90) {
    const a = simRandom() * Math.PI * 2;
    const r = 50 + Math.sqrt(simRandom()) * 270;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (out.every((d) => (d.x - x) ** 2 + (d.y - y) ** 2 >= 34 * 34)) out.push(dummy(x, y));
  }
  return out;
}

/** HOR-391's pack: 81 still monsters 30 px apart in front of the hero. */
function pack(): Dummy[] {
  const out = [];
  for (let i = 0; i < 9; i++) for (let j = 0; j < 9; j++) out.push(dummy(60 + i * 30, -120 + j * 30));
  return out;
}

/** What `id` at `level` deals a second to `them` over the fight, with +`plus` to all skills. */
function perSecond(id: SkillId, level: number, plus: number, them: Dummy[]) {
  seedRandom(7);
  const player = newPlayer('necromancer', {} as HeroView);
  player.allSkills = plus;
  castFor(castWorld('necromancer', them, player), build({ [id]: level }), FIGHT);
  return them.reduce((sum, d) => sum + d.hits.reduce((a, b) => a + b, 0), 0) / FIGHT;
}

const lone = () => [dummy(120, 0)];

describe('Bone Spirit against the Bone Spear it evolves from (HOR-1072)', () => {
  // With three spirits a cast: 635 a second here against Bone Spear's 1,308 at +0.
  test.each(PLUS)('it clears a mid-run field at least as fast, at +%i', (plus) => {
    expect(perSecond('boneSpirit', 1, plus, field())).toBeGreaterThanOrEqual(perSecond('boneSpear', 1, plus, field()));
  });

  // A spear pierces nine of the wall of 81, where a spirit never pierces (D2's): there it keeps to half the spears' pace
  // or more, where three spirits made a fifth.
  test.each(PLUS)("it keeps half the spears' pace or more in HOR-391's packed 81, at +%i", (plus) => {
    expect(perSecond('boneSpirit', 1, plus, pack())).toBeGreaterThanOrEqual(0.5 * perSecond('boneSpear', 1, plus, pack()));
  });

  // One spirit flies at a lone monster, as one spear does.
  test.each(PLUS)('it stays ahead on one monster, at +%i', (plus) => {
    expect(perSecond('boneSpirit', 1, plus, lone())).toBeGreaterThan(1.5 * perSecond('boneSpear', 1, plus, lone()));
  });

  test('a cast sends eight spirits, and each strikes one monster, never piercing on', () => {
    const them = field();
    seedRandom(7);
    castOnce(castWorld('necromancer', them), build({ boneSpirit: 1 }), 'boneSpirit', 4);
    const hits = them.flatMap((d) => d.hits);
    expect(hits).toHaveLength(8);
    // On its way to its monster a spirit can burst on another in the way (seek), so two may strike one monster.
    expect(them.filter((d) => d.hits.length > 0).length).toBeGreaterThanOrEqual(5);
  });
});
