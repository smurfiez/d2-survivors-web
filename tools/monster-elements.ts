// monstats.txt's elemental attacks as D2 deals them (HOR-203), apart from extract-monsters.ts so tests can read it
// without the extraction's archives and image code.
import type { ElementalAttack } from '../src/game/catalog.ts';

type Row = Record<string, string>;

/** monstats' and monlvl's column suffix per difficulty. */
const DIFFICULTY_SUFFIX = ['', '(N)', '(H)'];

/**
 * A monster's elemental attacks on difficulty `d` (0-2) as D2 deals them, `levelStats` its monlvl.txt row at its level
 * there (HOR-203). D2Game's MONSTERMODE_SetDamage (D2MOO MonsterMode.cpp) adds El1-El3 to the attack of their mode, on
 * El{i}Pct's share of hits (none when it's blank), through DATATBLS_CalculateMonsterStatsByLevel (MonsterTbls.cpp):
 * - Their damage is a percentage of monlvl's L-DM at the monster's level, as its swing's is (monlvl's L- columns are
 *   LoD's): a Misshapen's 75-110 is 3-4 lightning at its level 5 (L-DM 4), not 75-110.
 * - All three take El1's numbers: the game asks for El{i} with the flags 0x40 + i, which for El2 and El3 are 0x41 and
 *   0x42, El1's bit and the HP's or AC's, never El2's 0x80 or El3's 0x100. A Gloam's bolt (El2: SC, lightning, 5-120)
 *   deals El1's mana-burn numbers, 14-64, as lightning: 1-8 at its level 21. The Tainted's bite (El2: A1, lightning,
 *   no range of its own) bites on Nightmare and Hell with their orb's El1 lightning.
 * - Poison's stats are 10 times that, in 256ths of a point a frame, for twice El1Dur frames (Radament's 181-272 at his
 *   level 19 are 23-34 poison a second for 80 s).
 */
export function elementalOf(stats: Row, levelStats: Row | undefined, d: number): ElementalAttack[] {
  const suffix = DIFFICULTY_SUFFIX[d];
  const num = (column: string) => Number(stats[`${column}${suffix}`]) || 0;
  const damage = Number(levelStats?.[`L-DM${suffix}`]) || 0;
  const ratio = (column: string) => Math.floor((num(column) * damage) / 100);
  return [1, 2, 3].flatMap((i): ElementalAttack[] => {
    const [mode, type] = [stats[`El${i}Mode`], stats[`El${i}Type`]];
    const chance = num(`El${i}Pct`);
    if (!mode || !type || !chance) return [];
    const poison = type === 'pois' ? [10, 2] : [1, 1];
    const [min, max, duration] = [ratio('El1MinD') * poison[0], ratio('El1MaxD') * poison[0], num('El1Dur') * poison[1]];
    if (!max && !duration) return [];
    return [{ mode, type, chance: Math.min(100, chance), min, max, duration }];
  });
}
