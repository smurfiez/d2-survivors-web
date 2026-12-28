// A Terror tier clear's record on the online boards (HOR-7091; the design, section 8), read on the server against the
// save its account object holds. The game sends the record it would have sent the old leaderboard (leaderboard.ts
// makeRecord) with the batch its win ends (online/run.ts finish). The record is the run's page: her build, skills, the
// character screen's rows. The server trusts none of it blindly:
//
// - **Its shape:** the leaderboard's own reader (record.ts validateRecord), and her class and tier the run's.
// - **Her worn gear, weapon set put away and charms are the save's,** packed by the server (leaderboard.ts gearRecord,
//   charmRecord): a record wearing anything else is at fault, and the page shows what the save holds. Each of them
//   held to the online item check (itemCheck.ts, HOR-7090): the game's whole item check and the Forge's. Her
//   mercenary's gear too (HOR-7090): the save's, his who fights for her; a record naming another type is at fault.
// - **The legit rules** (legit.ts breaches) on the rest: her points, attributes, skills, stats, mercenary, pace. Not the
//   offline rules the server makes moot (the build, a dev page, an edited save's marks, the time, Charsi's ranks), since
//   the server owns the save and times the run itself.
// - **The time is the server's:** the run's own ticks to its boss's fall (HOR-7926), and a fall past the tier's limit,
//   which the game's own clock never lets come (tierClock.ts), is at fault: offline's pastTimeLimit, made moot with the time.
//
// A record at fault is kept, and its row shown to its own player alone (shadow hiding): the answer never tells.
import type { ClassName } from '../classes/kit.ts';
import { itemTables } from '../itemStats.ts';
import { CHARMS, settle } from '../itemGrid.ts';
import type { EquipSlot, Item } from '../items.ts';
import { MERC_SLOTS, type MercSlot } from '../hire.ts';
import { charmRecord, gearRecord } from '../leaderboard.ts';
import { gridItems, heroOf, type Save } from '../meta.ts';
import { putAway } from '../weaponSwap.ts';
import { breaches, type Reason } from '../../leaderboard/legit.ts';
import { validateRecord, type RunRecord } from '../../leaderboard/record.ts';
import { SLOTS, TIER_TIME_LIMIT } from '../../leaderboard/rules.ts';
import { onlineItemFault } from './itemCheck.ts';

/** The legit rules the server makes moot online: its own save, its own clock, no build to trust or distrust. */
export const MOOT: readonly Reason[] = ['build', 'debug', 'patched', 'edited', 'time', 'ranks'];

/** What the run is, as the account object knows it. */
export interface BoardRun {
  cls: string;
  tier: number;
  /** The run's own time to its boss's fall, from its ticks (seconds). */
  seconds: number;
}

/** What the server keeps: the record as its page shows it, and why it doesn't hold (null where it does). */
export interface BoardRecord {
  record: RunRecord;
  fault: string | null;
}

const ids = (list: readonly { slot?: string; at?: readonly number[]; item: { i: string } }[] | undefined) =>
  (list ?? []).map((g) => `${g.slot ?? (g.at ?? []).join(',')}:${g.item.i}`).sort().join('|');

/** The most of her level, experience and each skill's level her saved run and her bank hold (resume.ts SavedRun). */
function savedReach(save: Save, cls: ClassName): { level: number; xp: number; skills: Map<string, number> } {
  const hero = heroOf(save, cls);
  const out = { level: 0, xp: 0, skills: new Map<string, number>() };
  for (const self of [hero?.run, hero?.kept]) {
    if (!self) continue;
    out.level = Math.max(out.level, self.run?.level ?? 0, self.build?.level ?? 0);
    out.xp = Math.max(out.xp, self.run?.xp ?? 0);
    for (const s of self.build?.skills ?? []) out.skills.set(s.id, Math.max(out.skills.get(s.id) ?? 0, s.level));
  }
  return out;
}

/** `raw` read against `save` for `run`; null where it isn't a record at all. */
const isRecordObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

export function readBoardRecord(save: Save, raw: unknown, run: BoardRun, now = Date.now()): BoardRecord | null {
  // The build's name is one of the checks online leaves out (MOOT): the server's ticket knows the run's build. A beta
  // build is named "preview <branch>" (deploy.sh --preview), and its "/" broke the old service's pattern, so every
  // beta Terror clear lost its record and never placed (HOR-7806, 12 Nov). Cleaned to the pattern before checking.
  const cleaned = isRecordObject(raw) && typeof raw.build === 'string' ? { ...raw, build: raw.build.replace(/[^A-Za-z0-9.+_\- ·]/g, '-').slice(0, 40) || '-' } : raw;
  const valid = validateRecord(cleaned);
  if ('error' in valid) return null;
  const record = valid;
  const faults: string[] = [];
  const cls = run.cls as ClassName;
  if (record.hero.class !== run.cls) faults.push('class');
  if (record.board.kind !== 'tier' || record.board.tier !== run.tier) faults.push('tier');
  if (record.mode || record.life) faults.push('mode');

  // Her gear, her weapon set put away and her charms: the save's, as the server packs them.
  const worn = (save.equippedByClass?.[cls] ?? {}) as Partial<Record<EquipSlot, Item>>;
  const gear = SLOTS.flatMap((slot) => (worn[slot] ? [gearRecord(slot, worn[slot]!)] : []));
  const away = putAway(save, cls);
  const swap = (['weapon', 'shield'] as const).flatMap((slot) => (away[slot] ? [gearRecord(slot, away[slot]!)] : []));
  const charms = settle(gridItems(save, cls, 'charms'), CHARMS).placements.map((p) => charmRecord(p.item));
  // Each held to the online item check (HOR-7090, itemCheck.ts): the game's whole check and the Forge's, past the
  // rolls the legit rules hold the packed items to.
  const held: [string, Item][] = [
    ...SLOTS.flatMap((slot): [string, Item][] => (worn[slot] ? [[slot, worn[slot]!]] : [])),
    ...(['weapon', 'shield'] as const).flatMap((slot): [string, Item][] => (away[slot] ? [[`swap ${slot}`, away[slot]!]] : [])),
    ...settle(gridItems(save, cls, 'charms'), CHARMS).placements.map((p): [string, Item] => ['charms', p.item]),
  ];
  // Her mercenary's gear (HOR-7090): the save's, his who fights for her, as hers is; the record's own never kept.
  const mercs = save.mercs?.[cls];
  const fighting = mercs?.active ? mercs.hired[mercs.active] : undefined;
  const mercWorn = (fighting?.worn ?? {}) as Partial<Record<MercSlot, Item>>;
  const mercGear = MERC_SLOTS.flatMap((slot) => (mercWorn[slot] ? [gearRecord(slot, mercWorn[slot]!)] : []));
  held.push(...MERC_SLOTS.flatMap((slot): [string, Item][] => (mercWorn[slot] ? [[`merc ${slot}`, mercWorn[slot]!]] : [])));
  for (const [where, item] of held) {
    const why = onlineItemFault(item);
    if (why) faults.push(`item (${where}: ${why})`);
  }
  // A record names him only once he has joined her run; when it does, he's the one the save has fighting for her.
  if (record.merc) {
    if (record.merc.type !== mercs?.active) faults.push('merc');
    if (ids(record.merc.gear) !== ids(mercGear)) faults.push('merc gear');
    record.merc.gear = mercGear;
  }
  if (ids(record.hero.gear) !== ids(gear)) faults.push('gear');
  if (ids(record.hero.swap) !== ids(swap)) faults.push('swap');
  if (ids(record.hero.charms) !== ids(charms)) faults.push('charms');
  record.hero.gear = gear;
  if (swap.length) record.hero.swap = swap;
  else delete record.hero.swap;
  if (charms.length) record.hero.charms = charms;
  else delete record.hero.charms;

  record.time = Math.round(run.seconds * 10) / 10;
  if (record.time > TIER_TIME_LIMIT + 1) faults.push("time (past the tier's limit)");
  for (const breach of breaches(record, { releases: null, tables: itemTables(), now, acceptDev: true, online: true })) {
    if (!MOOT.includes(breach.reason)) faults.push(breach.detail ? `${breach.reason} (${breach.detail})` : breach.reason);
  }
  // Her level, experience and skills shown no further than the save holds them (HOR-7484): the row and page showed the
  // record's, the game's word, and the level breaks a tie. Capped, never at fault: the save's copy is the run's as the
  // win was sent, its bank taken as the boss fell, so an honest hero a level past it shows the bank's; a forged one
  // shows nothing it claimed. After the legit rules above, which read the record as the game made it.
  const reach = savedReach(save, cls);
  if (reach.level > 0) {
    record.hero.level = Math.min(record.hero.level, reach.level);
    record.hero.xp = Math.min(record.hero.xp, reach.xp);
    record.hero.skills = record.hero.skills.flatMap((s) => {
      const level = Math.min(s.level, reach.skills.get(s.id) ?? 0);
      return level > 0 ? [{ ...s, level }] : [];
    });
  }
  // Never kept: the old service's chains, the save's gold, the offline marks.
  delete record.climb;
  delete record.chase;
  delete record.checks;
  delete record.hero.gold;
  record.flags = [];
  record.notes = [];
  return { record, fault: faults.length ? [...new Set(faults)].join('; ') : null };
}
