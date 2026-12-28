// The leaderboard's integrity checks (HOR-2716, docs/design/2026-10-24-leaderboards.md): what a run's record says about
// a hero who has more than she should. The game runs them as it makes the record, with what only it knows besides
// (src/game/leaderboard.ts: gear she can't wear, a skill not of her class), and the server runs these again from the
// record alone; the union is kept. A flag marks a run, it never refuses one.
import { FINALE_ACT_NAME, FLAGS, SWAP_SLOTS, type Flag, type RunRecord } from './record.ts';
import {
  ATTRIBUTE_POINTS,
  ATTRS,
  legitStatPoints,
  MAX_LEVEL,
  MAX_MERC_LEVEL,
  MERC_AURAS,
  MERC_HIRE_LEVEL,
  MERC_LEFT_HAND,
  MERC_PICKS,
  MERC_POOL,
  MERC_SLOTS,
  SLOTS,
  timeFloor,
  xpForLevel,
} from './rules.ts';

/** Some slack for sums of Charsi's part ranks (a fifth of a rank is 1 point). */
const EPSILON = 1e-6;

/** Her levels' and chests' stat points as her history has them (upgrades.ts statPoints): five a card, one a point, the unspent. */
export function historyPoints(points: RunRecord['hero']['points']) {
  let total = points.unspent;
  for (const a of ATTRS) total += ATTRIBUTE_POINTS * points.cards[a] + points.spent[a];
  return total;
}

/**
 * `points`: more stat points than D2 gives at her level (HOR-1487's ceiling, d2StatPointsAtClear), past 20 points'
 * grace (legitStatPoints, HOR-4068). A hero from before the chest cap carries them, as does an altered save, until
 * Akara's re-draft gives her a legit hero's (HOR-2926).
 * Charsi's ranks and Cain's Tomes are on top, as the game counts.
 */
export function overPoints(record: Pick<RunRecord, 'hero'>) {
  return historyPoints(record.hero.points) > legitStatPoints(record.hero.level);
}

/** `attributes`: each attribute as allocated against Charsi's ranks for it and the cards and points spent on it. */
export function attributesAddUp(hero: RunRecord['hero']) {
  return ATTRS.every((a) => Math.abs(hero.attributes[a] - (hero.points.charsi[a] + ATTRIBUTE_POINTS * hero.points.cards[a] + hero.points.spent[a])) < EPSILON + 1e-9 * hero.attributes[a]);
}

/** `level`: a level D2 has, and experience towards the next within what the level needs (at 99 the bar stays full). */
export function levelFits(hero: Pick<RunRecord['hero'], 'level' | 'xp'>) {
  if (!Number.isInteger(hero.level) || hero.level < 1 || hero.level > MAX_LEVEL) return false;
  return hero.xp >= 0 && hero.xp <= xpForLevel(hero.level) + 1;
}

/** `time`: no faster than the bosses come (a difficulty's five acts of 6:00, a tier's one, Uber Tristram's none). */
export const timeFits = (record: Pick<RunRecord, 'board' | 'time' | 'act'>) => record.time >= timeFloor(record.board.kind === 'tier', record.act === FINALE_ACT_NAME);

/** `skills`: no more skills or passives than her slots, no skill twice. */
export function skillsFit(hero: RunRecord['hero']) {
  const ids = hero.skills.map((s) => s.id);
  const passives = hero.passives.map((p) => p.id);
  return hero.skills.length <= hero.slots && hero.passives.length <= hero.slots && new Set(ids).size === ids.length && new Set(passives).size === passives.length;
}

/** `gear`: one item a slot, in a slot that exists; the weapon set put away (HOR-5670) in a weapon set's slots, once each. */
export function gearFits(hero: RunRecord['hero']) {
  const slots = hero.gear.map((g) => g.slot);
  const swap = (hero.swap ?? []).map((g) => g.slot);
  return slots.every((s) => (SLOTS as readonly string[]).includes(s)) && new Set(slots).size === slots.length && swap.every((s) => SWAP_SLOTS.includes(s)) && new Set(swap).size === swap.length;
}

/**
 * `merc`: a mercenary no hire can be, as the record tells. His level the hero's, to D2's 98, from his type's hire
 * level (he isn't in a run below it); his picks two of his type's pool at most, different, one aura at most; his gear
 * in his slots (D2's four, an amulet and two rings since HOR-8679), one item a slot, a left hand only for the Rogue (HOR-9426),
 * the Iron Wolf, the Barbarian and the Frost Grump (HOR-9179, rules.ts MERC_LEFT_HAND).
 */
export function mercFits(record: Pick<RunRecord, 'hero' | 'merc'>) {
  const merc = record.merc;
  if (!merc) return true;
  const level = merc.level >= MERC_HIRE_LEVEL[merc.type] && merc.level <= Math.min(MAX_MERC_LEVEL, record.hero.level);
  const ids = merc.picks.map((p) => p.id);
  const picks =
    ids.length <= MERC_PICKS && new Set(ids).size === ids.length && ids.every((id) => MERC_POOL[merc.type].includes(id)) && ids.filter((id) => MERC_AURAS.includes(id)).length <= 1;
  const slots = merc.gear.map((g) => g.slot);
  const gear =
    slots.every((s) => (MERC_SLOTS as readonly string[]).includes(s) && (s !== 'shield' || MERC_LEFT_HAND.includes(merc.type))) && new Set(slots).size === slots.length;
  return level && picks && gear;
}

/** The flags the record alone shows, in FLAGS' order. */
export function recordFlags(record: Pick<RunRecord, 'board' | 'hero' | 'time' | 'merc' | 'act'>): Flag[] {
  const flags: Flag[] = [];
  if (overPoints(record)) flags.push('points');
  if (!attributesAddUp(record.hero)) flags.push('attributes');
  if (!levelFits(record.hero)) flags.push('level');
  if (!timeFits(record)) flags.push('time');
  if (!gearFits(record.hero)) flags.push('gear');
  if (!skillsFit(record.hero)) flags.push('skills');
  if (!mercFits(record)) flags.push('merc');
  return flags;
}

/** The game's flags and the record's together, in FLAGS' order. */
/**
 * The flags a record came with, as the service takes them: an Uber Tristram clear's `time` dropped (HOR-6643), which
 * builds before it set by a tier's floor. The service judges the time itself (recordFlags).
 */
export const sentFlags = (record: Pick<RunRecord, 'flags' | 'act'>): Flag[] => (record.act === FINALE_ACT_NAME ? record.flags.filter((f) => f !== 'time') : record.flags);

export function unionFlags(...lists: readonly Flag[][]): Flag[] {
  const all = new Set(lists.flat());
  return FLAGS.filter((f) => all.has(f));
}

/** Each flag in a player's words, for the inspect panel and the website (the game translates them). */
export const FLAG_TEXT: Record<Flag, string> = {
  points: "More stat points than D2 gives at the hero's level (a hero from before the chest cap, or an altered save)",
  attributes: "Attributes that don't add up to the hero's points and Charsi's ranks",
  level: 'A level or experience no hero can have',
  time: 'Faster than the bosses come',
  gear: "Gear this hero can't wear",
  skills: "Skills this hero can't have",
  merc: 'A mercenary no hire can be: his level, his skills or his gear',
};
