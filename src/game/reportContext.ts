// What a report (report.ts, HOR-510) says of the run, the build, the worn gear and Charsi's ranks: plain lines a
// triager reads without asking back. The player sees every line under "What's sent" before it goes.
import type { ClassName } from './classes/kit.ts';
import { DIFFICULTY_NAMES, type Difficulty } from './difficulty.ts';
import { formatTime } from './hud.ts';
import { requiredLevel, type EquipSlot, type Item } from './items.ts';
import { POWER_UP_IDS, POWER_UPS, type Equipped, type Save } from './meta.ts';
import { SKILLS } from './skills.ts';
import { tierName } from './terror.ts';
import { passiveSlots, PASSIVES, skillSlots, type Build } from './upgrades.ts';

/** How the run began: a fresh start, CONTINUE's saved run, the hero who beat Baal, or past Baal into this difficulty. */
export type RunStart = 'fresh' | 'resumed' | 'saved hero' | 'continued' | 'terror';

export interface RunFacts {
  cls: string;
  difficulty: Difficulty;
  start: RunStart;
  /** "Act II, Lut Gholein", or the Moo Moo Farm. */
  where: string;
  /** World seconds. */
  time: number;
  level: number;
  state: string;
  /**
   * A Terror tier's run (HOR-558): its tier. CONTINUE's put back as 'resumed' and, a tier's run being a continued one,
   * read "Hell (continued)" without it: HOR-3311 was a tier's ninth wave (HOR-3319) triaged as a plain Hell run.
   */
  tier?: number;
}

/** "Sorceress, Nightmare (saved hero), Act II Far Oasis, 12:30, level 34, playing"; a tier's "Paladin, Terror 12 (resumed), ..." */
export function runContext(run: RunFacts | null): string {
  if (!run) return 'No run (from the menus)';
  // A tier's own start goes without saying: "Terror 12", or "Terror 12 (resumed)".
  const how = run.tier !== undefined && run.start === 'terror' ? '' : ` (${run.start})`;
  return `${run.cls}, ${run.tier !== undefined ? tierName(run.tier) : DIFFICULTY_NAMES[run.difficulty]}${how}, ${run.where}, ${formatTime(run.time)}, level ${run.level}, ${run.state}`;
}

/** The skills and passives with their levels and slots, the evolutions, the attributes picked and points unspent. */
export function buildContext(build: Build): string {
  const skills = build.skills.map((s) => `${SKILLS[s.id].name} ${s.level}${s.banked ? ` (+${s.banked} banked)` : ''}${s.rested ? ' (rested)' : ''}`);
  const passives = Object.entries(build.passives).map(([id, level]) => `${PASSIVES[id as keyof typeof PASSIVES].name} ${level}`);
  const evolved = build.skills.filter((s) => SKILLS[s.id].evolved).map((s) => SKILLS[s.id].name);
  const attributes = Object.entries(build.attributes)
    .filter(([, points]) => points > 0)
    .map(([name, points]) => `${name} +${points}`);
  return [
    `skills (${build.skills.length}/${skillSlots(build)}): ${skills.join(', ') || 'none'}`,
    `passives (${passives.length}/${passiveSlots(build)}): ${passives.join(', ') || 'none'}`,
    `evolutions: ${evolved.join(', ') || 'none'}`,
    `attributes picked: ${attributes.join(', ') || 'none'}${build.unspent ? `; ${build.unspent} unspent` : ''}`,
    `skill trees: +${build.trees.join(' / +')}`,
  ].join('\n');
}

const SLOT_ORDER: EquipSlot[] = ['weapon', 'shield', 'head', 'body', 'gloves', 'belt', 'boots', 'amulet', 'ring1', 'ring2'];

/** The hero's charms (HOR-3454): those in her Charms window, which count, and how many lie in her inventory, which don't. */
export interface CharmFacts {
  window: readonly Item[];
  inventory: number;
}

/**
 * Each worn item by its slot, with its rarity, base and Required Level, RED where the hero is below it (worn but
 * inactive, HOR-451); then how many of them are red, and their share of what's worn. With `charms`, the Charms
 * window's and the inventory's count after (HOR-3454): reports of charms "not working" were ones carried in the bag.
 */
export function gearContext(equipped: Equipped, level: number, cls: ClassName, charms?: CharmFacts): string {
  const lines: string[] = [];
  let red = 0;
  let worn = 0;
  for (const slot of SLOT_ORDER) {
    const item = equipped[slot];
    if (!item) continue;
    worn++;
    const req = requiredLevel(item, cls);
    const inactive = req > level;
    if (inactive) red++;
    lines.push(`${slot}: ${item.name} (${item.rarity} ${item.base}, req ${req})${inactive ? ' RED' : ''}`);
  }
  if (!worn) lines.push('nothing worn');
  else lines.push(`red: ${red} of ${worn} worn (${Math.round((red / worn) * 100)}%) at level ${level}`);
  if (charms) {
    lines.push(`charms window: ${charms.window.map((item) => `${item.name} (${item.rarity} ${item.base})`).join(', ') || 'empty'}`);
    lines.push(`charms in the inventory (counting for nothing): ${charms.inventory}`);
  }
  return lines.join('\n');
}

/** Charsi's ranks bought, with the endless ones past their maximum (HOR-380), and the imbues. */
export function charsiContext(save: Pick<Save, 'ranks' | 'extraRanks' | 'imbues'>): string {
  const ranks = POWER_UP_IDS.filter((id) => (save.ranks[id] ?? 0) > 0 || (save.extraRanks?.[id] ?? 0) > 0).map((id) => {
    const extra = save.extraRanks?.[id] ?? 0;
    return `${POWER_UPS[id].name} ${save.ranks[id] ?? 0}${extra ? ` + ${extra}` : ''}`;
  });
  return [`ranks: ${ranks.join(', ') || 'none'}`, `imbues: ${save.imbues ?? 0}`].join('\n');
}
