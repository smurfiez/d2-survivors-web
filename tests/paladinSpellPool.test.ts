// HOR-9175: the Paladin's spells read the casters' pool (combat.ts elementPool, HOR-7534). Gear's "+% to <Element>
// Skill Damage" (a Jewel of Grace's magic) multiplies Blessed Hammer, Hammer of Zakarum, Holy Bolt and Fist of the
// Heavens apart from his Energy's share, as it does the Sorceress's spells. His weapon skills keep the one sum.
import { describe, expect, test } from 'vitest';
import { elementPool, power } from '../src/game/combat.ts';
import { newPlayer } from '../src/game/player.ts';
import { SKILLS } from '../src/game/skills.ts';
import type { HeroView } from '../src/game/heroView.ts';
import type { Element, Player } from '../src/game/types.ts';

const paladin = () => newPlayer('paladin', {} as HeroView);
/** Gear's +% skill damage of `element`, as items.ts applyGear puts it on: in the element's mastery and its own pool. */
const wear = (p: Player, element: Element, share: number) => {
  p.mastery[element] += share;
  (p.elementOwn ??= {})[element] = (p.elementOwn[element] ?? 0) + share;
};
const hit = (p: Player, id: keyof typeof SKILLS, level: number) => SKILLS[id].damage!({ player: p, synergy: 1 }, level).min;

describe("the Paladin's spells take gear's +% skill damage apart, as the casters' do", () => {
  test.each([
    ['blessedHammer', 8, 'magic'],
    ['hammerOfZakarum', 1, 'magic'],
    ['holyBolt', 8, 'magic'],
  ] as const)("%s at card level %i: +150 percent to Magic Skill Damage multiplies its hit by 2.5, whatever his Energy's share", (id, level, element) => {
    const p = paladin();
    p.mastery.magic += 3; // Energy's and the rest's share
    const bare = hit(p, id, level);
    wear(p, element, 1.5);
    expect(hit(p, id, level)).toBeCloseTo(bare * 2.5, 6);
  });

  test("Fist of the Heavens: its sky bolt by +% to Lightning Skill Damage, its holy bolts by Magic's", () => {
    const p = paladin();
    p.mastery.lightning += 3;
    p.mastery.magic += 3;
    const bare = hit(p, 'fistOfTheHeavens', 1);
    wear(p, 'lightning', 1);
    wear(p, 'magic', 1);
    expect(hit(p, 'fistOfTheHeavens', 1)).toBeCloseTo(bare * 2, 6);
  });

  test('his weapon skills keep the one sum: a magic part of a blow adds gear’s +% to the rest', () => {
    const p = paladin();
    p.mastery.magic += 3;
    wear(p, 'magic', 1.5);
    expect(power({ player: p }, 'magic')).toBeCloseTo(p.might * p.mastery.magic, 9);
    expect(elementPool(p, 'magic')).toBeCloseTo(p.mastery.magic, 9);
    expect(elementPool(p, 'magic', true)).toBeCloseTo((p.mastery.magic - 1.5) * 2.5, 9);
  });

  test("a Barbarian's or an Amazon's spell flag changes nothing: only casters' and the Paladin's spells split", () => {
    for (const cls of ['barbarian', 'amazon'] as const) {
      const p = newPlayer(cls, {} as HeroView);
      wear(p, 'fire', 1);
      expect(elementPool(p, 'fire', true)).toBeCloseTo(p.mastery.fire, 9);
    }
  });
});
