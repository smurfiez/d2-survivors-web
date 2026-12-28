// The damage meter's lines as a player reads them (HOR-2583): each source by its D2 name, a skill's own, gear's procs
// by their skill and "(item)" in a magic item's blue, the mercenary and the rest by D2's words. damageMeter.ts counts; this names.
import { kitFor } from './classes/index.ts';
import type { ClassName } from './classes/kit.ts';
import type { SkillPage } from './classes/trees.ts';
import { SKILLS } from './skills.ts';
import type { PassiveId } from './types.ts';
import { PASSIVES, passiveTree } from './upgrades.ts';
import type { MeterLine } from './damageMeter.ts';
import type { TextColor } from './ui.ts';

/**
 * The skills behind a source that isn't a skill's id: each minion group's (minions.ts MinionDef.group), each of the
 * Assassin's traps (`<kind> trap`), and a class's upkeep named for what it runs. The first the build holds names it.
 */
const SKILLS_OF: Record<string, string[]> = {
  skeleton: ['raiseSkeleton'],
  mage: ['raiseSkeletalMage'],
  // A golem deals under its own kind's id since HOR-8543 (MinionDef.meter); this names a line counted before it.
  golem: ['clayGolem', 'bloodGolem', 'ironGolem', 'fireGolem'],
  revive: ['revive'],
  raven: ['raven'],
  spiritWolf: ['summonSpiritWolf'],
  direWolf: ['summonFenris'],
  grizzly: ['summonGrizzly'],
  creeper: ['plaguePoppy', 'vines'],
  shadow: ['shadowMaster', 'shadowWarrior'],
  conversion: ['conversion'],
  'chargedBolt trap': ['chargedBoltSentry'],
  'lightning trap': ['lightningSentry'],
  'death trap': ['deathSentry'],
  'death trap corpse': ['deathSentry'],
  'wake trap': ['wakeOfFireSentry'],
  'inferno trap': ['infernoSentry'],
  'blade trap': ['bladeSentinel'],
  // The Druid's Spirit of Barbs returns what he's dealt. The Necromancer's curses line is what his curses' upkeep deals:
  // Attract's and Confuse's monsters striking each other, Iron Maiden left as the fallback (HOR-6534: Attract's brawls
  // read as Iron Maiden for a hero who had none).
  spirit: ['spiritOfBarbs'],
  curses: ['attract', 'confuse', 'ironMaiden'],
  wereform: ['wearwolf', 'wearbear'],
};

/**
 * Sources the meter names Other that are a skill's all the same, for Cain's One Tree quests (sourceTree): the
 * Necromancer's guarded summons strike back as the Iron Golem's Thorns does (classes/necromancer.ts guardSummon).
 */
const TREE_SKILL_OF: Record<string, string> = { 'summon guard': 'ironGolem' };

/** Sources of no skill, by D2's word for them. */
const WORDS: Record<string, string> = {
  attack: 'Attack',
  merc: 'Mercenary',
  'open wounds': 'Open Wounds',
  'crushing blow': 'Crushing Blow',
  'thorns (gear)': 'Attacker Takes Damage',
  'poison (gear)': 'Poison Damage',
  shrine: 'Shrine',
  other: 'Other',
};

export interface NamedLine extends MeterLine {
  /** Its name, in English: drawn through tr(). */
  name: string;
  color: TextColor;
}

function skillName(id: string) {
  if (Object.hasOwn(SKILLS, id)) return SKILLS[id as keyof typeof SKILLS].name;
  if (Object.hasOwn(PASSIVES, id)) return PASSIVES[id as keyof typeof PASSIVES].name;
  return null;
}

/**
 * A source's name and colour. `holds` says whether the build holds a skill, for the summons whose group several skills
 * raise (the golems). An upkeep (`<name> upkeep`, classes/upkeep.ts) is what a class runs between casts: by its
 * skill where it names one, else Other.
 */
export function nameLine(key: string, holds: (id: string) => boolean = () => false): { name: string; color: TextColor } {
  // "(item)" as well as the blue: a proc of a skill her class has none of read as a mystery by its colour alone.
  if (key.startsWith('gear ')) return { name: `${skillName(key.slice(5)) ?? WORDS.other} (item)`, color: 'blue' };
  const word = WORDS[key];
  if (word) return { name: word, color: 'white' };
  const skills = SKILLS_OF[key];
  if (skills) return { name: skillName(skills.find(holds) ?? skills[0])!, color: 'white' };
  const own = skillName(key.endsWith(' upkeep') ? key.slice(0, -7) : key);
  return { name: own ?? WORDS.other, color: 'white' };
}

/**
 * The lines named, the ones that read the same folded together (two upkeeps of no skill are both Other), the most
 * damage first.
 */
export function namedLines(lines: MeterLine[], holds?: (id: string) => boolean): NamedLine[] {
  const byName = new Map<string, NamedLine>();
  for (const line of lines) {
    const { name, color } = nameLine(line.key, holds);
    const id = `${color}|${name}`;
    const was = byName.get(id);
    if (!was) {
      byName.set(id, { ...line, name, color });
      continue;
    }
    was.damage += line.damage;
    was.share += line.share;
    was.dps += line.dps;
    was.recent += line.recent;
  }
  return [...byName.values()].sort((a, b) => b.damage - a.damage);
}

/**
 * The skill tree `cls`'s source `key` deals its damage from, for Cain's One Tree quests (quests.ts, HOR-2543): a skill
 * or an evolution its own; a summon, a trap, a spirit or a wereform by the skill that made it (the first the build
 * `holds`, as the meter names it); poison and what a skill leaves burning by that skill, as World.source already
 * carries it; an upkeep by the skill it runs for; a passive by its tree (the Paladin's auras, Offensive or Defensive).
 * Null for what no tree of hers deals: gear's procs, the mercenary, a plain attack, Open Wounds, gear's thorns, a
 * shrine, a class's upkeep of no skill and the rest. Crushing Blow's line never asks: its act boss damage goes to the
 * skill whose blow carried it (damageMeter.ts meterDealt).
 */
export function sourceTree(key: string, cls: ClassName, holds: (id: string) => boolean = () => false): SkillPage | null {
  const kit = kitFor(cls);
  if (!kit || key.startsWith('gear ') || WORDS[key]) return null;
  const skills = SKILLS_OF[key];
  const id = TREE_SKILL_OF[key] ?? (skills ? (skills.find(holds) ?? skills[0]) : key.endsWith(' upkeep') ? key.slice(0, -7) : key);
  if (Object.hasOwn(kit.skills, id)) return SKILLS[id as keyof typeof SKILLS].tree as SkillPage;
  return Object.hasOwn(PASSIVES, id) ? passiveTree(cls, id as PassiveId) : null;
}
