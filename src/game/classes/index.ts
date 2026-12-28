import { installedClasses, warlockInstalled } from './warlockInstalled.ts';
// The class registry: every D2 class for the character select, the playable kits (classes/kits.ts), and the
// skill and passive id unions derived from them.
import { SHARED_PASSIVE_IDS, type ClassName, type PassiveDef, type SharedPassiveId, type SkillDef } from './kit.ts';
import * as KITS from './kits.ts';

type Kits = typeof KITS;
/** A playable class: one with a kit in classes/kits.ts. */
export type ClassId = keyof Kits;
/** The kit of a playable class. */
export type Kit = Kits[ClassId];
/** Every class's skills; ids are unique across classes (camelCased skills.txt names). */
export type SkillId = { [C in ClassId]: keyof Kits[C]['skills'] & string }[ClassId];
/** The shared passives plus every class's own. */
export type PassiveId = SharedPassiveId | { [C in ClassId]: keyof Kits[C]['passives'] & string }[ClassId];

export type { ClassName };

export interface ClassEntry {
  /** plrtype.txt name, lowercased: the classes.json unit. */
  id: ClassName;
  name: string;
  blurb: string;
}

/** All seven D2 classes in the order LoD's character select shows them. Those without a kit are "coming soon". */
export const ROSTER: ClassEntry[] = [
  { id: 'amazon', name: 'Amazon', blurb: 'Bows, javelins and a warrior’s reflexes' },
  { id: 'assassin', name: 'Assassin', blurb: 'Martial arts, traps and shadow disciplines' },
  { id: 'necromancer', name: 'Necromancer', blurb: 'Bone, poison, curses and the raised dead' },
  { id: 'barbarian', name: 'Barbarian', blurb: 'Weapon masteries, war cries and Whirlwind' },
  { id: 'paladin', name: 'Paladin', blurb: 'Holy auras, combat skills and the Blessed Hammer' },
  { id: 'sorceress', name: 'Sorceress', blurb: 'Fire, cold and lightning' },
  { id: 'druid', name: 'Druid', blurb: 'Elemental storms, summoned beasts and shape shifting' },
];

// The preview server supplies the local HD render. No ordinary client can select or restore this kit.
if (warlockInstalled) ROSTER.push({ id: 'warlock', name: 'Warlock', blurb: 'Bound demons, levitating blades and chaos magic' });

const installed = installedClasses(KITS);
const kits = installed as Record<string, Kit | undefined>;

/** The playable kit of a class, or null for one that's still to come (or no class: "constructor" isn't one). */
export function kitFor(id: string): Kit | null {
  return Object.hasOwn(kits, id) ? (kits[id] ?? null) : null;
}

/** Every playable class's skills in one lookup, for code that only has an id (HUD, level-up cards, chests). */
export const ALL_SKILLS = Object.assign({}, ...Object.values(installed).map((kit) => kit.skills)) as Record<SkillId, SkillDef<SkillId, PassiveId>>;

/** Every playable class's own passives in one lookup; upgrades.ts adds the shared ones. */
export const CLASS_PASSIVES = Object.assign({}, ...Object.values(installed).map((kit) => kit.passives)) as Record<
  Exclude<PassiveId, SharedPassiveId>,
  PassiveDef
>;

/** A class's base skills: the ones level-ups offer. */
export function baseSkills(kit: Kit): SkillId[] {
  return (Object.keys(kit.skills) as SkillId[]).filter((id) => !ALL_SKILLS[id].evolved);
}

/** A class's own passives (not the shared ones). */
export function classPassives(kit: Kit) {
  return Object.keys(kit.passives) as PassiveId[];
}

// Catch the easy mistakes of a new class module early, in development builds.
if (import.meta.env.DEV) {
  const seen = new Map<string, string>(SHARED_PASSIVE_IDS.map((id) => [id, 'the shared passives']));
  for (const [name, kit] of Object.entries(kits)) {
    if (!kit) continue;
    if (kit.id !== name) console.error(`classes/kits.ts exports ${name} but its id is ${kit.id}`);
    if (!ROSTER.some((c) => c.id === kit.id)) console.error(`${kit.id} is not a D2 class in ROSTER`);
    for (const id of [...Object.keys(kit.skills), ...Object.keys(kit.passives)]) {
      if (seen.has(id)) console.error(`${kit.id} and ${seen.get(id)} both define ${id}; skill and passive ids must be unique`);
      seen.set(id, kit.id);
    }
  }
}
