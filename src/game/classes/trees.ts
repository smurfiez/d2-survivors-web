import { installedClasses, warlockInstalled } from './warlockInstalled.ts';
// The skill trees of the classes this game plays, and gear's +tree and +class skill stats. Every class's trees, as data
// alone, are everyClassTrees.ts's (HOR-9496).
import type { ClassName } from './kit.ts';
import { EVERY_CLASS_TREES, type SkillPage } from './everyClassTrees.ts';

export { EVERY_CLASS_TREES, type ClassTrees, type SkillPage, type SkillTree } from './everyClassTrees.ts';

/** The trees of the classes this game plays: the Warlock's only where the extraction has him. */
export const CLASS_TREES = installedClasses(EVERY_CLASS_TREES);

/** D2's class order, as the skilltab param counts it. */
export const SKILLTAB_ORDER: ClassName[] = ['amazon', 'sorceress', 'necromancer', 'paladin', 'barbarian', 'druid', 'assassin'];
if (warlockInstalled) SKILLTAB_ORDER.push('warlock');

/** A gear stat for "+N to one class's skill tree", by magicprefix.txt's skilltab param (0-20). */
export type TreeStat = `skilltab${number}`;

export function treeStat(cls: ClassName, page: SkillPage): TreeStat {
  return `skilltab${SKILLTAB_ORDER.indexOf(cls) * 3 + page - 1}`;
}

/** The class and tree a skilltab stat raises, or null for any other stat. */
export function treeOfStat(stat: string): { cls: ClassName; page: SkillPage } | null {
  const match = /^skilltab(\d+)$/.exec(stat);
  const tab = match ? Number(match[1]) : -1;
  const cls = SKILLTAB_ORDER[Math.floor(tab / 3)];
  return cls ? { cls, page: ((tab % 3) + 1) as SkillPage } : null;
}

/**
 * A gear stat for "+N to <Class> Skill Levels" (D2's item_addclassskills, its param the class in SKILLTAB_ORDER):
 * every one of the class's skills, as if each of its trees had the bonus.
 */
export type ClassSkillStat = `classskills${number}`;

export function classSkillStat(cls: ClassName): ClassSkillStat {
  return `classskills${SKILLTAB_ORDER.indexOf(cls)}`;
}

/** The class a classskills stat raises, or null for any other stat. */
export function classOfStat(stat: string): ClassName | null {
  const match = /^classskills(\d)$/.exec(stat);
  return (match && SKILLTAB_ORDER[Number(match[1])]) || null;
}

export const SKILL_PAGES: SkillPage[] = [1, 2, 3];

/**
 * The installed classes in the order the save's per-class readers walk them, by name: the classic seven as they always
 * were, and the Warlock last in his playtest (HOR-4429). A reader with its own list of seven dropped his part of a save.
 */
export const SAVE_CLASSES = Object.keys(CLASS_TREES).sort() as readonly ClassName[];
