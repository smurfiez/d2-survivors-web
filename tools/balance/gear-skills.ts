// What the gear's "+N to <skill>" lines cast, by the class that wears them (HOR-4792): each D2 item with another
// class's skill (an oskill: Trang-Oul's +18 Fire Ball, Dragonscale's +10 Hydra), worn by heroes who don't hold the
// skill, beside a hero of the skill's own class who has it learned (the reference). Each plays SECONDS against a still
// pack and reports the level the skill casts at and the damage it deals a second. Played through Vitest
// (tests/gearSkillsRun.test.ts), before and after a change, on the same day:
//   GEAR_SKILLS=1 npx vitest run tests/gearSkillsRun.test.ts --silent=false
//   GEAR_SKILLS_JSON=<file> saves the rows; GEAR_SKILLS_BEFORE=<file> adds a column with that file's damage.
// A hero here is level 1 with no other gear: the damage is to compare arms with each other, not with a run's.
import type { ClassName } from '../../src/game/classes/kit.ts';
import type { SkillId } from '../../src/game/classes/index.ts';

/** Seconds each arm plays. */
export const SECONDS = 20;

export interface GearSkillArm {
  /** The item and its line, as the item box shows it. */
  item: string;
  skill: SkillId;
  /** The line's +N (its D2 roll, the top of its range). */
  value: number;
  cls: ClassName;
  /** +all skills from her other gear. */
  allSkills: number;
  /** The skill learned at this level; with `value` 0 the reference: the skill's own class, no item worn. */
  learned?: number;
}

/**
 * Every D2 item whose oskill deals damage, on classes that don't hold it, and its own class with it learned. Harmony's
 * Valkyrie is left out: a summon deals nothing here without its art.
 */
export const ARMS: GearSkillArm[] = [
  ...(['necromancer', 'barbarian', 'sorceress'] as const).flatMap((cls) =>
    ([['fireBall', 18], ['fireWall', 13], ['meteor', 10]] as const).flatMap(([skill, value]) =>
      [0, 9].map((allSkills) => ({ item: "Trang-Oul's set", skill, value, cls, allSkills })),
    ),
  ),
  ...(['fireBall', 'fireWall', 'meteor'] as const).map((skill) => ({ item: 'none (reference)', skill, value: 0, cls: 'sorceress' as const, allSkills: 9, learned: 1 })),
  ...(['barbarian', 'sorceress'] as const).map((cls) => ({ item: 'Dragonscale', skill: 'hydra' as const, value: 10, cls, allSkills: 9 })),
  { item: 'none (reference)', skill: 'hydra', value: 0, cls: 'sorceress', allSkills: 9, learned: 8 },
  ...(['barbarian', 'sorceress'] as const).map((cls) => ({ item: 'Flamebellow', skill: 'inferno' as const, value: 18, cls, allSkills: 9 })),
  { item: 'none (reference)', skill: 'inferno', value: 0, cls: 'sorceress', allSkills: 9, learned: 8 },
  ...(['sorceress', 'druid'] as const).map((cls) => ({ item: 'Frostwind', skill: 'arcticBlast' as const, value: 14, cls, allSkills: 9 })),
  { item: 'none (reference)', skill: 'arcticBlast', value: 0, cls: 'druid', allSkills: 9, learned: 8 },
  ...(['barbarian', 'amazon'] as const).map((cls) => ({ item: 'Widowmaker', skill: 'guidedArrow' as const, value: 5, cls, allSkills: 9 })),
  { item: 'none (reference)', skill: 'guidedArrow', value: 0, cls: 'amazon', allSkills: 9, learned: 8 },
  { item: 'Chaos', skill: 'whirlwind', value: 1, cls: 'sorceress', allSkills: 9 },
  { item: 'none (reference)', skill: 'whirlwind', value: 0, cls: 'barbarian', allSkills: 9, learned: 1 },
  { item: 'Passion', skill: 'zeal', value: 1, cls: 'sorceress', allSkills: 9 },
  { item: 'none (reference)', skill: 'zeal', value: 0, cls: 'paladin', allSkills: 9, learned: 1 },
  { item: 'Kingslayer', skill: 'vengeance', value: 1, cls: 'sorceress', allSkills: 9 },
  { item: 'none (reference)', skill: 'vengeance', value: 0, cls: 'paladin', allSkills: 9, learned: 1 },
  // The report's Sorceress (HOR-4792): Fire Ball learned, the set worn, her own class's.
  { item: "Trang-Oul's set", skill: 'fireBall', value: 18, cls: 'sorceress', allSkills: 9, learned: 1 },
];

export interface GearSkillRow extends GearSkillArm {
  /** The level it cast at, the most of its casts, her +all skills in. */
  level: number;
  casts: number;
  /** What the pack took a second. */
  dps: number;
}

/** The key that matches a row with the same arm in another file. */
export const armKey = (a: GearSkillArm) => `${a.item}|${a.skill}|${a.cls}|${a.allSkills}|${a.learned ?? ''}`;

/** The rows as a table: each arm's level and damage a second, and the change from `before`'s where it has the arm. */
export function gearSkillsReport(rows: GearSkillRow[], before?: GearSkillRow[]) {
  const was = new Map(before?.map((r) => [armKey(r), r]));
  const head = ['item', 'skill', 'hero', '+all', 'level', 'dps', ...(before ? ['level before', 'dps before', 'x'] : [])];
  const body = rows.map((r) => {
    const b = was.get(armKey(r));
    const hero = r.learned ? `${r.cls} (learned ${r.learned})` : r.cls;
    const line = r.value ? `${r.item} +${r.value}` : r.item;
    return [line, r.skill, hero, `${r.allSkills}`, `${r.level}`, `${Math.round(r.dps)}`, ...(before ? [`${b?.level ?? ''}`, b ? `${Math.round(b.dps)}` : '', b?.dps ? (r.dps / b.dps).toFixed(2) : ''] : [])];
  });
  const widths = head.map((h, i) => Math.max(h.length, ...body.map((row) => row[i].length)));
  const fmt = (row: string[]) => row.map((c, i) => c.padEnd(widths[i])).join('  ');
  return [fmt(head), ...body.map(fmt)].join('\n');
}

// ——— The leaderboard's heroes (HOR-4792) ———
// Level 99 heroes taken from the leaderboard (GET /api/leaderboard/runs/<id>: her skills and their modifiers, passives,
// attributes, tree picks, worn gear and charms), each played in a Terror horde at her tier for HORDE_SECONDS: as she
// wore it, and with Trang-Oul's three lines on her amulet, as if she wore the set too; her monsters' life is her run's.
// The heroes' file stays out of the repo (players' names): GEAR_SKILLS_HEROES=<file> plays it, GEAR_SKILLS_BOARD_JSON
// saves the rows and GEAR_SKILLS_BOARD_BEFORE adds a column with that file's.

/** Seconds each leaderboard hero plays the horde. */
export const HORDE_SECONDS = 20;

/** Trang-Oul's set's three skill lines, the report's (HOR-4792). */
export const TRANG_LINES = [
  ['fireBall', 18],
  ['fireWall', 13],
  ['meteor', 10],
] as const;

/** A hero as the heroes' file keeps her: her tier, class and the record's hero (src/leaderboard/record.ts HeroRecord). */
export interface BoardHero {
  tier: number;
  name: string | null;
  cls: ClassName;
  /** Her run's kills and damage (record.ts Pace): her monsters' life in the horde is what she dealt a kill. */
  pace?: { kills: number; damage: number };
  hero: {
    level: number;
    skills: { id: string; level: number; mod?: string }[];
    passives: { id: string; level: number }[];
    attributes: Record<string, number>;
    trees: number[];
    gear: { slot: string; item: unknown }[];
    charms: { item: unknown }[];
  };
}

export interface BoardRow {
  hero: string;
  cls: ClassName;
  tier: number;
  /** The horde's life lost a second, as she wears her gear. */
  worn: number;
  /** The same with Trang-Oul's three lines on her too. */
  trang: number;
  /** What the three skills from the gear dealt a second of it. */
  trangSkills: number;
  /** Her biggest source as worn: its key (a skill's id, `gear <id>`, a summon's group). */
  main: string;
}

/** The leaderboard rows as a table, and the change from `before`'s where it has the hero. */
export function boardReport(rows: BoardRow[], before?: BoardRow[]) {
  const was = new Map(before?.map((r) => [`${r.hero}|${r.tier}`, r]));
  const k = (n: number) => `${Math.round(n / 1000)}k`;
  const head = ['hero', 'tier', 'main', 'dps worn', 'dps + Trang', 'Trang skills', ...(before ? ['before: + Trang', 'Trang skills'] : [])];
  const body = rows.map((r) => {
    const b = was.get(`${r.hero}|${r.tier}`);
    return [r.hero, `${r.tier}`, r.main, k(r.worn), `${k(r.trang)} (${(r.trang / r.worn).toFixed(2)}x)`, k(r.trangSkills), ...(before ? [b ? `${k(b.trang)} (${(b.trang / b.worn).toFixed(2)}x)` : '', b ? k(b.trangSkills) : ''] : [])];
  });
  const widths = head.map((h, i) => Math.max(h.length, ...body.map((row) => row[i].length)));
  const fmt = (row: string[]) => row.map((c, i) => c.padEnd(widths[i])).join('  ');
  return [fmt(head), ...body.map(fmt)].join('\n');
}
