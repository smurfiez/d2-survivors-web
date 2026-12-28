// HOR-9238: Bone Wall and Lower Resist multiply the Necromancer's bone and poison spells as Skeleton Mastery multiplies
// his summons (necromancer.ts boneMore, poisonMore): 20% more a level, gear's +skills in. Nothing in it grows with the tier.
import { describe, expect, test } from 'vitest';
import { newPlayer } from '../src/game/player.ts';
import { SKILLS } from '../src/game/skills.ts';
import { PASSIVES, syncPassives } from '../src/game/upgrades.ts';
import type { HeroView } from '../src/game/heroView.ts';
import type { Player } from '../src/game/types.ts';

const necromancer = () => newPlayer('necromancer', {} as HeroView);
const hit = (p: Player, id: keyof typeof SKILLS, level: number) => SKILLS[id].damage!({ player: p, synergy: 1 }, level).min;

describe('Bone Wall and Lower Resist multiply their trees, 20% more a level', () => {
  test.each([
    ['teeth', 8],
    ['boneSpear', 1],
    ['boneSpirit', 1],
  ] as const)("%s: Bone Wall's +10% magic a level in the pool, then 1 + 20%% a level on top", (id, level) => {
    // The same +% magic in the pool with no Bone Wall level: what the hit was before its mastery.
    const pool = necromancer();
    pool.mastery.magic += 0.1 * 40;
    const p = necromancer();
    syncPassives(p, { boneWall: 40 });
    expect(hit(p, id, level)).toBeCloseTo(hit(pool, id, level) * (1 + 0.2 * 40), 0);
  });

  test.each([
    ['poisonDagger', 8],
    ['poisonExplosion', 1],
    ['poisonNova', 1],
  ] as const)("%s's poison: 1 + 20%% a level of Lower Resist", (id, level) => {
    const p = necromancer();
    const bare = hit(p, id, level);
    syncPassives(p, { lowerResist: 12 });
    expect(hit(p, id, level)).toBeCloseTo(bare * (1 + 0.2 * 12), 0);
  });

  test("Lower Resist leaves his bone spells alone, and Bone Wall his poison", () => {
    const p = necromancer();
    const teeth = hit(p, 'teeth', 8);
    const nova = hit(p, 'poisonNova', 1);
    syncPassives(p, { lowerResist: 12 });
    expect(hit(p, 'teeth', 8)).toBeCloseTo(teeth, 6);
    const q = necromancer();
    syncPassives(q, { boneWall: 12 });
    expect(hit(q, 'poisonNova', 1)).toBeCloseTo(nova, 6);
  });

  test('their cards say so, at their own level', () => {
    expect(PASSIVES.boneWall.at!(5)).toContain('Teeth, Bone Spear and Bone Spirit deal 100% more.');
    expect(PASSIVES.boneWall.describe).toContain('deal 20% more');
    expect(PASSIVES.lowerResist.at!(5)).toContain('Poison spells deal 100% more.');
  });
});
