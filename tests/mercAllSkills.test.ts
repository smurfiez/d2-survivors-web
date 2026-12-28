// HOR-2706: a mercenary's gear "+N to All Skills" did nothing (a Desert Mercenary in +2 armour kept his aura at 5). D2
// adds a hireling's item +skills to his skills, and here they count as the hero's do (skills.ts skillLevelBonus,
// upgrades.ts passiveBonus): each +1 a level of this game's, on what he casts, the aura he bears, and his panel's picks.
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { bringMerc, mercPicks, mercStats, updateMerc } from '../src/game/merc.ts';
import { desertAura } from '../src/game/mercs/desert.ts';
import { mercRows } from '../src/game/mercView.ts';
import { runTimers } from '../src/game/effects.ts';
import type { HeroView } from '../src/game/heroView.ts';
import type { Item } from '../src/game/items.ts';
import { newPlayer } from '../src/game/player.ts';
import { syncPassives } from '../src/game/upgrades.ts';
import { castWorld } from './castWorld.ts';

/** Armour of +`n` to All Skills, which any hireling's body slot takes. */
const allSkills = (n: number): Item => ({ id: 'a', base: 'Quilted Armor', type: 'body', rarity: 'magic', name: 'a', level: 1, mods: [{ stat: 'allSkills', value: n }] });

/** A Desert Mercenary with Might by a level-90 Sorceress, wearing `worn`; his aura lifts her after a few frames. */
function mightBy(worn: Record<string, Item>) {
  const hero = newPlayer('sorceress', {} as HeroView);
  hero.level = 90;
  const world = castWorld('sorceress', [], hero);
  const merc = bringMerc(world, { type: 'desert', name: 0, picks: ['jab', 'might'], worn, onDeath: () => {} })!;
  for (let t = 0; t < 0.2; t += 1 / 60) {
    updateMerc(world, 1 / 60);
    world.time += 1 / 60;
    runTimers(world);
    syncPassives(hero, {});
  }
  return { hero, merc };
}

describe("a mercenary's gear +to All Skills raises his skills (HOR-2706)", () => {
  test('his Might lifts the hero two levels higher in +2 armour: 7 where it was 5', () => {
    expect(mightBy({}).hero.passiveLevels?.might).toBe(5);
    const { hero, merc } = mightBy({ body: allSkills(2) });
    expect(merc.player.allSkills).toBe(2);
    expect(hero.passiveLevels?.might).toBe(7);
    expect(desertAura(merc)?.level).toBe(7);
  });

  test('what he casts is raised the same, and a pick not yet open stays shut', () => {
    const stats = mercStats('desert', 60);
    const [plain] = mercPicks('desert', ['jab'], stats);
    const [raised] = mercPicks('desert', ['jab'], stats, 2);
    expect(raised.level).toBe(plain.level + 2);
    expect(raised.d2Level).toBe(plain.d2Level + 2);
    expect(mercPicks('desert', ['holyFreeze'], mercStats('desert', 12), 2)).toEqual([]);
  });

  const HIRELINGS = 'public/d2/hirelings.json';
  test.skipIf(!existsSync(HIRELINGS))('his panel shows the level he bears and casts at', () => {
    const info = JSON.parse(readFileSync(HIRELINGS, 'utf8')).types.desert;
    const pool = { life: 100, maxLife: 100 };
    const plain = mercRows('desert', info, { name: 0, picks: ['jab', 'might'] }, 90, 0, pool);
    const worn = mercRows('desert', info, { name: 0, picks: ['jab', 'might'], worn: { body: allSkills(2) } }, 90, 0, pool);
    expect(worn.picks.map((p) => p.level)).toEqual(plain.picks.map((p) => p.level + 2));
  });
});
