// The Christmas event (HOR-9085, the owner's yes on 4 Dec): from 6 December to 1 January, both whole days (the owner,
// 4 Dec: earlier than the first 20 December to 6 January, with the release on 5 Dec or so), snow falls
// in the Rogue Encampment and its tree stands by the waypoint; Krampus, the Stolen Presents, Krampus's Horns and the tree's
// present a day come with it. D2 has no Christmas; the owner chose to add one, drawn from D2's own art.
//
// One rule for the dates (HOR-9086), pure. What is only seen (the camp's snow and tree) goes by the device's own day;
// what the camp asks the server for (the tree's present, Kashya's Frost Grump) by the UTC day, as the server decides it;
// what a run plays or the server keeps goes by the day the run or the server records, never the replaying machine's.

/** The event's first and last day, month 1-12 and day of the month, both whole days: it runs over the new year. */
export const CHRISTMAS = { from: { month: 12, day: 6 }, to: { month: 1, day: 1 } } as const;

/** A calendar day: month 1-12, day 1-31. */
export interface Day {
  month: number;
  day: number;
}

const order = ({ month, day }: Day) => month * 100 + day;

/** Whether the event runs on calendar day `on`: from CHRISTMAS.from to the year's end, or from its start to CHRISTMAS.to. */
export function christmasOn(on: Day) {
  const at = order(on);
  return at >= order(CHRISTMAS.from) || at <= order(CHRISTMAS.to);
}

/** The device's own day now (or at `at`), in its time zone: for what is only seen. */
export const localDay = (at: Date = new Date()): Day => ({ month: at.getMonth() + 1, day: at.getDate() });

/** The UTC day of a stamp in milliseconds: the server's, and a run's recorded day. */
export const utcDay = (stamp: number): Day => {
  const at = new Date(stamp);
  return { month: at.getUTCMonth() + 1, day: at.getUTCDate() };
};

/**
 * Whether the camp looks like Christmas now: by the device's day, or always with `forced` (the ?christmas knob,
 * config.ts). Only seen, so a device's clock is enough.
 */
export const christmasLook = (forced: boolean, at: Date = new Date()) => forced || christmasOn(localDay(at));

/**
 * Whether the camp offers the event's own actions now, the tree's present and Kashya's Frost Grump: by the UTC day, as
 * the server decides them (saveActions.ts christmasGift and hire, by its stamp's), so the camp never offers what the
 * server refuses in the hours a device's day and UTC's differ; or always with `forced` (the ?christmas knob).
 */
export const christmasOpen = (forced: boolean, at: number = Date.now()) => forced || christmasOn(utcDay(at));

/**
 * The day a run with no stamp of its own decides by (offline): the device's, or the one pinned on `__d2sToday` (the
 * tests' and the harness's: null, so their seeded runs never turn Christmas by the calendar, HOR-9086).
 */
export function offlineDay(): Day | null {
  const pinned = (globalThis as { __d2sToday?: Day | null }).__d2sToday;
  return pinned !== undefined ? pinned : localDay();
}

/**
 * Whether a run is a Christmas run, decided once as it first plays and kept with it (resume.ts RunCounters.krampus):
 * online by the UTC day of the server's start stamp (RunTicket.now), which its replay has as the run did; offline by
 * the device's day (offlineDay), or always with `forced` (the ?christmas knob, off online).
 */
export function christmasRun(stamp: number | null, forced: boolean): boolean {
  if (stamp !== null) return christmasOn(utcDay(stamp));
  if (forced) return true;
  const day = offlineDay();
  return !!day && christmasOn(day);
}

/** The first day past the first event, 2 January 2027 (UTC): Krampus's gifts drop from it on (hornsDropRun). */
export const HORNS_DROP_FROM = Date.UTC(2027, 0, 2);

/**
 * Whether a run's drops take Krampus's gifts, the Horns, the Mask, the Lash and the Hide (HOR-9089, the owner, 4 Dec:
 * "when the xmas event is over, add the helm to the drop list with very rare chance. like a soj"; items.ts
 * DropOptions.horns). Either of two (HOR-9455, the owner, 15 Dec: "if player has completed krampus quest during event,
 * or if event has concluded"):
 * - `questDone`, the save has finished The Stolen Presents (quests.ts hideGiven: all four given at the tree, the
 *   Quest Log's "Quest completed."),
 *   on any day, a Christmas run's too, read from the save the run starts from (the tree gives nothing mid-run, so its
 *   replay, from that save, reads it alike);
 * - a run from HORNS_DROP_FROM on that isn't a Christmas run (christmasRun), whose reward the tree gives.
 * Decided as it first plays and kept with it (resume.ts RunCounters.horns): online by the server's start stamp; offline
 * by the device's clock, never by the date in the tests' and the harness's pinned calendar (offlineDay), so their seeded
 * runs drop what they did unless their save has finished the quest.
 */
export function hornsDropRun(stamp: number | null, forced: boolean, questDone: boolean, now: number = Date.now()): boolean {
  if (questDone) return true;
  if (christmasRun(stamp, forced)) return false;
  if (stamp !== null) return stamp >= HORNS_DROP_FROM;
  if ((globalThis as { __d2sToday?: unknown }).__d2sToday !== undefined) return false;
  return now >= HORNS_DROP_FROM;
}

/**
 * A saved run's Krampus and Horns as CONTINUE brings them back (HOR-9118, Game.ts setRun): online, worked out again from
 * this run's own start stamp, the server's (its ticket's `now`, which the replay's stand-in has too, so both decide
 * alike): its Krampus only in a run started inside the event (christmasRun; the server takes no present from any other,
 * runPatch.ts runFault), its Horns as hornsDropRun says, with `questDone` from the save the CONTINUE starts from. Never
 * the saved run's own flags online: a saved run is the account's, which a run writes freely. Offline (no stamp), as the
 * run first played.
 */
export function resumedChristmas<K>(saved: { krampus?: K; horns?: true }, stamp: number | null, questDone: boolean): { krampus: K | undefined; horns: boolean } {
  if (stamp === null) return { krampus: saved.krampus, horns: !!saved.horns };
  return { krampus: christmasRun(stamp, false) ? saved.krampus : undefined, horns: hornsDropRun(stamp, false, questDone) };
}
