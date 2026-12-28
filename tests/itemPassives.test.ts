// HOR-3626: a Druid with +2 to his skills read his Spirit Keeper held at 5 / 5 after Akara's re-draft as a bug. It's by
// design: Ravenlore and Spirit Keeper are his D2 class pelts, items on his Summoning tree, which no +skills reach
// (HOR-2253: gear's +12 had a Spirit Keeper at 17), and the re-draft leaves nothing that pins them. What was missing is
// the box saying so, and the character screen's Summoning line promised gear's levels to "every skill and passive".
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import '../src/game/skills.ts';
import { heroStats } from '../src/game/heroStats.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { newPlayer } from '../src/game/player.ts';
import { CLASS_ATTRIBUTES, ITEM_PASSIVE_LINE, passiveBonus, PASSIVES, syncPassives } from '../src/game/upgrades.ts';

test("+2 to a Druid's skills raise his own passives and not his pelts, whatever re-drafted them", () => {
  const p = newPlayer('druid', {} as HeroView);
  // +2 to Druid Skill Levels, as a Jalal's Mane's.
  p.allSkills = 2;
  // A re-drafted build: the pelts and a passive of his own, each at its maximum.
  syncPassives(p, { spiritKeeper: 5, ravenlore: 5, feralRage: 5 });
  expect(p.passiveLevels).toMatchObject({ spiritKeeper: 5, ravenlore: 5, feralRage: 7 });
  expect([passiveBonus(p, 'spiritKeeper'), passiveBonus(p, 'ravenlore'), passiveBonus(p, 'feralRage')]).toEqual([0, 0, 2]);
});

test('their box says gear\'s +skills don\'t raise them, and the Summoning line promises its levels to his skills alone', () => {
  expect(PASSIVES.spiritKeeper.item && PASSIVES.ravenlore.item).toBe(true);
  expect(ITEM_PASSIVE_LINE).toBe("An item in Diablo II, not a skill: gear's +skills don't raise it");
  const hud = new TextDecoder().decode(readFileSync('src/game/d2hud.ts'));
  expect(hud).toContain("...(def.item ? [{ text: ITEM_PASSIVE_LINE, color: 'grey' as const }] : []),");
  const p = newPlayer('druid', {} as HeroView);
  p.allSkills = 2;
  const start = CLASS_ATTRIBUTES.druid;
  const summoning = heroStats(p, { attributes: start, start, gear: [], gold: 0 }).find((s) => s.label === 'Summoning Skills')!;
  expect(summoning.hint![0]).toBe('Levels gear adds to every Summoning skill');
});
