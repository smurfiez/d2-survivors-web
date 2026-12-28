// HOR-8781: the character screen's Attack Damage hover for the weapon classes. Since HOR-8656 gear's own elements on a
// weapon skill are D2's, flat (weaponRecipe.ts gearElements); Attack Damage raises only what skills add (the holy auras,
// Enchant, Fire Claws). The hover said it raised the elements "your gear and auras add".
import { describe, expect, test } from 'vitest';
import '../src/game/skills.ts';
import { heroStats } from '../src/game/heroStats.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { newPlayer } from '../src/game/player.ts';
import { d2Recipe } from '../src/game/weaponRecipe.ts';

const sheet = { attributes: { strength: 20, dexterity: 20, vitality: 20, energy: 25 }, start: { strength: 20, dexterity: 20, vitality: 20, energy: 25 }, gear: [], gold: 0 };
const hint = (cls: Parameters<typeof newPlayer>[0]) => heroStats(newPlayer(cls, {} as HeroView), sheet).find((s) => s.label === 'Attack Damage')?.hint ?? [];

describe("Attack Damage's hover (HOR-8781)", () => {
  test.each(['amazon', 'assassin', 'barbarian', 'druid', 'paladin'] as const)('a %s is told it raises what skills add, not gear', (cls) => {
    expect(d2Recipe(newPlayer(cls, {} as HeroView))).toBe(true);
    const lines = hint(cls);
    expect(lines[0]).toBe("Raises the fire, cold, lightning and magic that auras, Enchant and Fire Claws add to weapon skills, not your gear's own");
    expect(lines.join(' ')).not.toMatch(/your gear and auras add/);
  });
});
