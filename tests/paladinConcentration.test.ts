// HOR-1389: a Holy Bolt beside Concentration dealt 25k a second, four times the Fist of the Heavens it evolves into.
// HOR-1155 had put Concentration's whole +% damage on the Paladin's magic, so Holy Bolt, Fist of the Heavens' holy bolts,
// Zakarum's Hand and the holy blasts all took it, and gear's +skills raise the aura's level. D2's Concentration is
// damagepercent, on his blows; its magic reaches Blessed Hammer alone (D2MOO SKILLS_GetConcentrationDamageBonus, read
// by SrvDo073 BlessedHammer only), at skills.txt's Param1 "Concentration influence in 8ths", 4: half, as the hammers
// take it here since HOR-5324 put the aura on D2's whole curve (paladin.ts CONCENTRATION_HAMMER, AURA_DAMAGE).
import { describe, expect, test } from 'vitest';
// skills.ts first, as the game loads it: the class modules wait on it.
import { SKILLS, type Learned } from '../src/game/skills.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { newPlayer } from '../src/game/player.ts';
import { shownDamage } from '../src/game/skillDamage.ts';
import { syncPassives } from '../src/game/upgrades.ts';
import type { SkillId } from '../src/game/classes/index.ts';
import { CONCENTRATION_MORE } from '../src/game/classes/paladin.ts';

/** A level-1 Paladin, with Concentration at `level` (0: none). */
function paladin(level: number) {
  const player = newPlayer('paladin', {} as HeroView);
  syncPassives(player, level ? { concentration: level } : {});
  return player;
}

/** A hit of `id` at its max level, on the character screen, with and without Concentration at 5. */
function hits(id: SkillId) {
  const level = SKILLS[id].evolved ? 1 : SKILLS[id].maxLevel;
  const learned: Learned = { skills: [{ id, level }], passives: {} };
  const at = (p: ReturnType<typeof paladin>) => shownDamage(p, learned, { id, level })!.min;
  return { without: at(paladin(0)), with: at(paladin(5)) };
}

describe("Concentration's +% damage reaches his blows and Blessed Hammer only, as D2's (HOR-1389)", () => {
  test('Holy Bolt and Exile take none of it', () => {
    for (const id of ['holyBolt', 'exile'] as SkillId[]) {
      const { without, with: held } = hits(id);
      expect(held, id).toBeCloseTo(without, 6);
    }
  });

  test("Fist of the Heavens takes none of D2's +%, only HOR-9203's 8% more a level", () => {
    const { without, with: held } = hits('fistOfTheHeavens');
    expect(held / without).toBeCloseTo(1 + CONCENTRATION_MORE * 5, 6);
  });

  test("Blessed Hammer and Zakarum's Hand take it, multiplying the magic pool as D2's missile does (HOR-8669)", () => {
    // Concentration 5 is D2's ln34 +345%, the hammers' half of it +172.5% (HOR-5324), on a plain hero's pool of 1;
    // HOR-9203's 8% more a level (×1.4 at 5) on top.
    const more = 1 + CONCENTRATION_MORE * 5;
    for (const id of ['blessedHammer', 'hammerOfZakarum'] as SkillId[]) {
      const { without, with: held } = hits(id);
      expect(held / without / more, id).toBeCloseTo(2.725, 2);
    }
    // On a pool of 2 (his magic doubled) the hammers' ×2.725 holds: multiplied, where added it was (2 + 1.725) / 2.
    const doubled = (level: number) => {
      const p = paladin(level);
      p.mastery.magic *= 2;
      const learned: Learned = { skills: [{ id: 'blessedHammer', level: 8 }], passives: {} };
      return shownDamage(p, learned, { id: 'blessedHammer', level: 8 })!.min;
    };
    expect(doubled(5) / doubled(0) / more).toBeCloseTo(2.725, 2);
  });

  test('his blows take all of it: Smite', () => {
    const { without, with: held } = hits('smite');
    expect(held).toBeGreaterThan(without * 1.5);
  });
});
