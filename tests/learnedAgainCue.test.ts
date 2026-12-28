// HOR-2348: a base offered again beside its evolution (HOR-1073, HOR-1448) said nothing of it on its card, and players
// reported it as a bug (HOR-2312, HOR-2333, HOR-1456). Its card now says it in one line; and an evolution whose base
// never comes back (`keeps`: Shout into Battle Orders, HOR-2618) says that on its own card.
import { describe, expect, test } from 'vitest';
// skills.ts first, as the game loads it: the class modules wait on it.
import '../src/game/skills.ts';
import { kitFor, type Kit, type SkillId } from '../src/game/classes/index.ts';
import { describeChoice, newBuild, type Build } from '../src/game/upgrades.ts';
import type { PassiveId } from '../src/game/types.ts';
import { Translator } from '../src/game/lang/translate.ts';
import ko from '../src/game/lang/ko.json';

function build(kit: Kit, skills: Partial<Record<SkillId, number>>, passives: Partial<Record<PassiveId, number>> = {}): Build {
  return { ...newBuild(kit), level: 40, skills: (Object.entries(skills) as [SkillId, number][]).map(([id, level]) => ({ id, level, cooldown: 0 })), passives };
}

const korean = new Translator([ko as Record<string, string>]);

describe("a base's card beside its evolution says it's learned again (HOR-2348)", () => {
  test('Twister beside Tornado, and beside Hurricane, says so; a first Twister says nothing', () => {
    const druid = kitFor('druid')!;
    const again = describeChoice({ type: 'skill', id: 'twister', level: 1 }, build(druid, { tornado: 1 }));
    expect(again.hint).toBe('Learned again, beside Tornado');
    expect(describeChoice({ type: 'skill', id: 'twister', level: 1 }, build(druid, { hurricane: 1 })).hint).toBe('Learned again, beside Hurricane');
    expect(describeChoice({ type: 'skill', id: 'twister', level: 1 }, build(druid, { arcticBlast: 8 })).hint).toBe('');
    expect(korean.translate(again.hint)).toBe('회오리바람 옆에서 다시 배우는 기술');
  });

  test("an evolution whose base never comes back says so on its card", () => {
    const barbarian = kitFor('barbarian')!;
    const card = describeChoice({ type: 'evolve', id: 'battleOrders', from: 'shout', level: 1 }, build(barbarian, { shout: 8 }, { vitality: 5 }));
    expect(card.hint).toBe("Shout won't come back as a new skill");
    expect(korean.translate(card.hint)).toBe('외침: 새로운 기술로 다시 나오지 않습니다');
    // One whose base comes back says nothing of it.
    const druid = kitFor('druid')!;
    expect(describeChoice({ type: 'evolve', id: 'tornado', from: 'twister', level: 1 }, build(druid, { twister: 8 })).hint).toBe('');
  });
});
