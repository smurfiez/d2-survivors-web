// Which hits a critical strike lands with (HOR-528): a Sorceress asked whether Dexterity's +1% helps her spells. Each
// place that shows a critical strike chance says it: weapon skills and some spells, a skill's hover giving its chance.
import { describe, expect, test } from 'vitest';
import { build } from './castWorld.ts';
import { kitFor } from '../src/game/classes/index.ts';
import { heroStats } from '../src/game/heroStats.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { POWER_UPS } from '../src/game/meta.ts';
import { newPlayer } from '../src/game/player.ts';
import { shownDamage } from '../src/game/skillDamage.ts';
import { ATTRIBUTE_DEFS, CLASS_ATTRIBUTES, CRIT_NOTE, describeChoice, newBuild } from '../src/game/upgrades.ts';

const sorceress = () => newPlayer('sorceress', {} as HeroView);

describe('what critical strike chance reaches', () => {
  test('the note is true: a few other skills crit (the Druid\'s Twister), spells of an element never do (HOR-4161)', () => {
    const p = sorceress();
    ATTRIBUTE_DEFS.dexterity.apply(p);
    const learned = build({ fireBolt: 1, iceBlast: 1 });
    expect(shownDamage(p, learned, { id: 'iceBlast', level: 1 })!.crit).toBe(0);
    expect(shownDamage(p, learned, { id: 'fireBolt', level: 1 })!.crit).toBe(0);
    const druid = newPlayer('druid', {} as HeroView);
    ATTRIBUTE_DEFS.dexterity.apply(druid);
    expect(shownDamage(druid, build({ twister: 1 }), { id: 'twister', level: 1 })!.crit).toBeCloseTo(0.01, 9);
  });

  test("the character screen's Dexterity, Deadly Strike and Attack Rating say it", () => {
    const p = sorceress();
    const start = CLASS_ATTRIBUTES.sorceress;
    const gear = [
      { label: 'Deadly Strike', value: '5%' },
      { label: 'Attack Rating', value: '+40' },
    ];
    const stats = heroStats(p, { attributes: start, start, gear, gold: 0 });
    for (const label of ['Dexterity', 'Deadly Strike', 'Attack Rating']) expect(stats.find((s) => s.label === label)?.hint).toContain(CRIT_NOTE);
    // Strength's has nothing to do with it.
    expect(stats.find((s) => s.label === 'Strength')?.hint).not.toContain(CRIT_NOTE);
  });

  test("the level-up's Dexterity card and Charsi's Dexterity say it; Strength's don't", () => {
    const b = newBuild(kitFor('sorceress')!);
    expect(describeChoice({ type: 'attribute', attribute: 'dexterity', points: 5 }, b).hint).toBe(CRIT_NOTE);
    expect(describeChoice({ type: 'attribute', attribute: 'strength', points: 5 }, b).hint).toBe('');
    expect(POWER_UPS.dexterity.note).toBe(CRIT_NOTE);
    expect(POWER_UPS.strength.note).toBeUndefined();
  });
});

describe("Charsi's Damage Reduced (HOR-1016)", () => {
  test("words it as D2's Damage Reduced, physical hits only, as it works since HOR-747", () => {
    expect(POWER_UPS.damageReduced.describe).toBe('Damage Reduced by 2% per rank');
    expect(POWER_UPS.damageReduced.note).toBe('Only physical hits are reduced');
    expect(POWER_UPS.damageReduced.endless).toBe('Damage Reduced by 2%');
  });
});
