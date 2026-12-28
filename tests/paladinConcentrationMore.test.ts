// HOR-9203: Concentration multiplies the Paladin's hammers and Fist of the Heavens as the Sorceress's masteries multiply
// her trees (paladin.ts spellMore): 8% more a level, gear's +skills in. Nothing in it grows with the tier.
import { describe, expect, test } from 'vitest';
import { newPlayer } from '../src/game/player.ts';
import { SKILLS } from '../src/game/skills.ts';
import { PASSIVES } from '../src/game/upgrades.ts';
import { CONCENTRATION_HAMMER, concentrationDamage } from '../src/game/classes/paladin.ts';
import type { HeroView } from '../src/game/heroView.ts';
import type { Player } from '../src/game/types.ts';

const paladin = () => newPlayer('paladin', {} as HeroView);
const hit = (p: Player, id: keyof typeof SKILLS, level: number) => SKILLS[id].damage!({ player: p, synergy: 1 }, level).min;
/** Concentration taken to `to` levels, as the build applies it (gear's +skills in its level). */
const learn = (p: Player, to: number, from = 0) => PASSIVES.concentration.apply(p, to, from);

describe("Concentration multiplies his hammers and Fist of the Heavens, 8% more a level", () => {
  test('Fist of the Heavens: 1 + 8% a level, on nothing else of Concentration (D2 gives it none)', () => {
    const p = paladin();
    const bare = hit(p, 'fistOfTheHeavens', 1);
    learn(p, 40);
    expect(hit(p, 'fistOfTheHeavens', 1)).toBeCloseTo(bare * (1 + 0.08 * 40), 0);
  });

  test.each([
    ['blessedHammer', 8],
    ['hammerOfZakarum', 1],
  ] as const)("%s: D2's half of Concentration's bonus, then 1 + 8%% a level on top", (id, level) => {
    const p = paladin();
    const bare = hit(p, id, level);
    learn(p, 40);
    expect(hit(p, id, level)).toBeCloseTo(bare * (1 + CONCENTRATION_HAMMER * concentrationDamage(40)) * (1 + 0.08 * 40), 0);
  });

  test('Holy Bolt is left alone, as Concentration leaves it in Diablo II', () => {
    const p = paladin();
    const bare = hit(p, 'holyBolt', 8);
    learn(p, 40);
    expect(hit(p, 'holyBolt', 8)).toBeCloseTo(bare, 6);
  });

  test('its card says so, at its own level', () => {
    expect(PASSIVES.concentration.at!(5)).toContain('Your hammers and Fist of the Heavens deal 40% more.');
    expect(PASSIVES.concentration.describe).toContain('deal 8% more');
  });
});
