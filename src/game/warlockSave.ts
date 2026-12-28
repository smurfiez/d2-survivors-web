// HOR-4429. A save that holds D2R's Warlock, read by a game without the Warlock (an extraction from classic Diablo II):
// that game reads only the seven classes and the items it knows, so a save it wrote would lose the Warlock's hero,
// records and items. So it plays the save and never writes it (meta.ts loadSave, writeSave; saveTrouble.ts
// holdForWarlock), and refuses a save code or an online copy that holds the Warlock. This module says what in a save's
// JSON is the Warlock's.
import { CLASS_PASSIVES, CLASS_SKILLS } from '../leaderboard/rules.ts';
import { D2R_UNIQUES, GRIMOIRE_UNIQUES, GRIMOIRES, WARLOCK_RUNEWORDS, WARLOCK_SET_ITEMS } from './classes/warlockItems.ts';

/** His class, everywhere a save keys or names a class. */
export const WARLOCK = 'warlock';

/**
 * His items' names and bases (the grimoires, their uniques, Horazon's Splendor, his runewords) and D2R's other new
 * drops (HOR-9458): a game without the Warlock knows none of them either.
 */
const HIS_NAMES = new Set([...GRIMOIRES, ...GRIMOIRE_UNIQUES, ...WARLOCK_SET_ITEMS, ...WARLOCK_RUNEWORDS, ...D2R_UNIQUES].map((item) => item.name));

/** His skills and passives: an item's "+N to <his skill>" line is `skill:<id>` or `oskill:<id>`. */
const HIS_SKILLS = new Set([...Object.keys(CLASS_SKILLS.warlock ?? {}), ...Object.keys(CLASS_PASSIVES.warlock ?? {})]);

/** His gear stats (trees.ts classSkillStat, treeStat: his place is the eighth, 7). */
const HIS_STATS = new Set(['classskills7', 'skilltab21', 'skilltab22', 'skilltab23']);

/** D2's stats of his on an item (itemStats.ts): +Warlock skills (param 7) and his three trees (tabs 21 to 23). */
const hisD2Stat = (stat: Record<string, unknown>) =>
  (stat.stat === 'item_addclassskills' && stat.param === 7) || (stat.stat === 'item_addskill_tab' && typeof stat.param === 'number' && stat.param >= 21 && stat.param <= 23);

/** Whether a string in a save is his: his class, a stat of his or a skill line of his. */
function hisString(text: string): boolean {
  if (text === WARLOCK || HIS_STATS.has(text)) return true;
  const line = /^o?skill:(.+)$/.exec(text);
  return !!line && HIS_SKILLS.has(line[1]);
}

/** Whether `value`, a save's JSON or any part of it (an item), holds anything of the Warlock's. */
export function hasWarlock(value: unknown): boolean {
  // A stack, not recursion: a save code nested past any real save's depth reaches its own refusal (meta.ts), never a
  // stack overflow here.
  const stack: unknown[] = [value];
  while (stack.length) {
    const next = stack.pop();
    if (typeof next === 'string') {
      if (hisString(next)) return true;
    } else if (Array.isArray(next)) {
      for (const entry of next) stack.push(entry);
    } else if (next !== null && typeof next === 'object') {
      const record = next as Record<string, unknown>;
      if (hisD2Stat(record)) return true;
      // An item's name or base of his ("Tome" and "Codex" are grimoires: only as an item's, never any string).
      if ((typeof record.base === 'string' && HIS_NAMES.has(record.base)) || (typeof record.name === 'string' && typeof record.base === 'string' && HIS_NAMES.has(record.name))) return true;
      for (const [key, entry] of Object.entries(record)) {
        if (key === WARLOCK) return true;
        // A name is a player's own text (the leaderboard's, a fallen hero's), never the class: a player named "warlock"
        // isn't the Warlock (Codex review 5). An item's name of the Warlock's is the check above, with its base.
        if (key === 'name' && typeof entry === 'string') continue;
        stack.push(entry);
      }
    }
  }
  return false;
}
