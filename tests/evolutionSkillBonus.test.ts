// HOR-9058, the owner, 3 Dec ("Yes, do it"): gear's "+N to <skill>" raises that skill alone, as in D2, where a base and
// the skill above it are both learned. HOR-2069 had an evolution take its base's +N (Hand of Blessed Light's +Holy Bolt
// under Fist of the Heavens), so +3 Glacial Spike went into Blizzard and the gear never cast Glacial Spike: players read
// the line as doing nothing, or as a waste. Now the gear casts the base beside the evolution (gearGrantsSkill.test.ts),
// and the evolution keeps its own +N alone.
import { describe, expect, test } from 'vitest';
import { build, measure } from './castWorld.ts';
import { newPlayer } from '../src/game/player.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { SKILLS, skillLevelBonus } from '../src/game/skills.ts';
import { shownDamage } from '../src/game/skillDamage.ts';

const paladin = (levels: Record<string, number>) => Object.assign(newPlayer('paladin', {} as HeroView), { skillLevels: levels });

describe("an evolution takes its own +N from gear, never its base's (HOR-9058)", () => {
  test('+3 Holy Bolt raises Holy Bolt, not Fist of the Heavens; its own +N still raises it', () => {
    const none = paladin({});
    const bolt = paladin({ holyBolt: 3 });
    const fist = SKILLS.fistOfTheHeavens;
    expect(skillLevelBonus(bolt, fist, 'fistOfTheHeavens')).toBe(skillLevelBonus(none, fist, 'fistOfTheHeavens'));
    expect(skillLevelBonus(bolt, SKILLS.holyBolt, 'holyBolt') - skillLevelBonus(none, SKILLS.holyBolt, 'holyBolt')).toBe(3);
    expect(skillLevelBonus(paladin({ holyBolt: 3, fistOfTheHeavens: 2 }), fist, 'fistOfTheHeavens') - skillLevelBonus(none, fist, 'fistOfTheHeavens')).toBe(2);
    expect(skillLevelBonus(paladin({ fistOfTheHeavens: 2 }), SKILLS.holyBolt, 'holyBolt')).toBe(skillLevelBonus(none, SKILLS.holyBolt, 'holyBolt'));
  });

  test("+Glacial Spike leaves Blizzard as it was, and +Fire Bolt doesn't reach Meteor", () => {
    const sorc = (levels: Record<string, number>) => Object.assign(newPlayer('sorceress', {} as HeroView), { skillLevels: levels });
    expect(skillLevelBonus(sorc({ glacialSpike: 3 }), SKILLS.blizzard, 'blizzard')).toBe(skillLevelBonus(sorc({}), SKILLS.blizzard, 'blizzard'));
    expect(skillLevelBonus(sorc({ fireBolt: 2 }), SKILLS.meteor, 'meteor')).toBe(skillLevelBonus(sorc({}), SKILLS.meteor, 'meteor'));
  });

  test('the card and the cast are the same with or without the base\'s +N', () => {
    const learned = build({ fistOfTheHeavens: 1 });
    const plain = shownDamage(paladin({}), learned, { id: 'fistOfTheHeavens', level: 1 })!;
    const withBase = shownDamage(paladin({ holyBolt: 3 }), learned, { id: 'fistOfTheHeavens', level: 1 })!;
    expect(withBase.level).toBe(plain.level);
    expect(withBase.max).toBe(plain.max);
    const dealt = (levels: Record<string, number>) => measure('paladin', learned, 'fistOfTheHeavens', { player: paladin(levels) }).hits.reduce((a, b) => a + b, 0);
    expect(dealt({ holyBolt: 3 })).toBe(dealt({}));
  });
});
