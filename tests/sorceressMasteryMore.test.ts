// HOR-9182: Cold Mastery and Lightning Mastery multiply their own trees as Enchant multiplies fire (sorceress.ts
// coldPower, lightningPower): 8% a level, gear's +skills in. Nothing in it grows with the tier.
import { describe, expect, test } from 'vitest';
import { power } from '../src/game/combat.ts';
import { newPlayer } from '../src/game/player.ts';
import { SKILLS } from '../src/game/skills.ts';
import { PASSIVES } from '../src/game/upgrades.ts';
import type { HeroView } from '../src/game/heroView.ts';
import type { Player } from '../src/game/types.ts';

const sorceress = () => newPlayer('sorceress', {} as HeroView);
const hit = (p: Player, id: keyof typeof SKILLS, level: number) => SKILLS[id].damage!({ player: p, synergy: 1 }, level).min;
/** A passive taken from `from` to `to` levels, as the build applies it (gear's +skills in its level). */
const learn = (p: Player, id: keyof typeof PASSIVES, to: number, from = 0) => PASSIVES[id].apply(p, to, from);

describe('Cold and Lightning Mastery multiply their trees as Enchant does fire', () => {
  test.each([
    ['coldMastery', 'cold', 'iceBolt', 8],
    ['coldMastery', 'cold', 'blizzard', 1],
    ['coldMastery', 'cold', 'frozenOrb', 1],
    ['lightningMastery', 'lightning', 'chainLightning', 1],
    ['lightningMastery', 'lightning', 'lightning', 8],
    ['lightningMastery', 'lightning', 'nova', 8],
  ] as const)('%s at 40 levels multiplies %s skill %s by 1 + 8%% a level, past its +%% damage', (mastery, element, id, level) => {
    const p = sorceress();
    const bare = hit(p, id, level);
    const pool = power({ player: p }, element);
    learn(p, mastery, 40);
    const pooled = power({ player: p }, element) / pool;
    expect(hit(p, id, level)).toBeCloseTo(bare * pooled * (1 + 0.08 * 40), 0);
  });

  test("Fire Mastery stays a +% alone: fire's multiplier is Enchant", () => {
    const p = sorceress();
    const bare = hit(p, 'fireBolt', 8);
    const pool = power({ player: p }, 'fire');
    learn(p, 'fireMastery', 40);
    expect(hit(p, 'fireBolt', 8)).toBeCloseTo((bare * power({ player: p }, 'fire')) / pool, 0);
  });

  test("a mastery multiplies only its own tree: Cold Mastery leaves her lightning, Lightning Mastery her cold", () => {
    const p = sorceress();
    const lightning = hit(p, 'chainLightning', 1);
    const cold = hit(p, 'blizzard', 1);
    learn(p, 'coldMastery', 40);
    expect(hit(p, 'chainLightning', 1)).toBeCloseTo(lightning, 6);
    learn(p, 'coldMastery', 0, 40);
    learn(p, 'lightningMastery', 40);
    expect(hit(p, 'blizzard', 1)).toBeCloseTo(cold, 6);
  });

  test('its card says so, at its own level', () => {
    expect(PASSIVES.coldMastery.at!(5)).toContain('then 40% more');
    expect(PASSIVES.lightningMastery.at!(3)).toContain('then 24% more');
  });
});
