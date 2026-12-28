// A Terror tier's ways on (HOR-558): its portals after its clear (HOR-8286: the blue one home, red ones into the next
// tier by each of its offers, HOR-9240, and this one again), and its end screen after a death or the time limit in it.
// HOR-2527, the players' most-asked idea: the tier just played again in one press, REPLAY TERROR N, as D2 farms a
// reached area again from its waypoint. It starts as the waypoint's replay row does (Game.ts startAt), so it shows only
// where that row would take the tier (`replayable`): a cleared tier, a hero to play it, a page that may start a run. A
// replay's ways (HOR-1333) lead with it, so replays chain; a climb's have it after its next tier's.
import type { EndingWay, GameOverView } from './hud.ts';
import { ACTS } from './acts/index.ts';
import { TERROR_OFFERS, tierName } from './terror.ts';

/** What the waypoint's replay row needs to start tier `tier` (Game.ts waypointView's `replay`, startReplay). */
export interface ReplayFacts {
  /** The class's Terror record's highest tier cleared on her climb (terror.ts TerrorRecord.cleared), null without one. */
  cleared: number | null;
  /** She has a hero to play it: her bank, a saved tier run banked over it (meta.ts standingBank). None once Hardcore buried her. */
  hero: boolean;
  /** Why this page may start no run (modeSwitch.ts hardcoreRunRefusal), null where it may. */
  refused: string | null;
}

/**
 * Whether REPLAY TERROR `tier` shows (HOR-2527): only where the waypoint's replay row would start it, a tier 1 to the
 * highest cleared (terror.ts beginReplay), a hero for it, and no refusal; never a tier past those.
 */
export function replayable(tier: number, facts: ReplayFacts): boolean {
  return facts.hero && facts.refused === null && facts.cleared !== null && Number.isInteger(tier) && tier >= 1 && tier <= facts.cleared;
}

/** Where a portal at a tier's end leads (HOR-8286): the blue one home, a red one into the next tier or this one again. */
export type TierExit = 'home' | 'next' | 'replay';

/** A red portal at a tier's end: where it leads and its label; a "Terror N+1" one the waypoint's row it starts. */
export interface TierRed {
  way: Exclude<TierExit, 'home'>;
  label: string;
  row?: number;
}

/** The most red portals a tier's end opens: a "Terror N+1" for each of the three offers and "Replay Terror N". */
export const TIER_REDS = TERROR_OFFERS + 1;

/** A "Terror N+1" portal's offer: the waypoint's row it starts and the act that row plays, where it's known. */
export interface NextRed {
  row: number;
  act?: number;
}

/**
 * The red portals at a tier's end (HOR-8286, the owner's 19 Nov), its clear screen's ways as portals by the boss: a
 * "Terror N+1" for each plain offer at the tier the clear opened (HOR-9240, the owner's 7 Dec: three, as The Siege's
 * doors, where one took the lowest act and never Act IV or V), each named by its act ("Terror 104 · Act III",
 * HOR-8740) in the waypoint's order (`next`, nextTierRows: none where a start may not begin; after a replay, HOR-1333,
 * the tier open), and "Replay Terror N" where the tier may be replayed (`replay`, HOR-2527); a replay's own first, so
 * replays chain. The blue Town Portal home stands beside them always (exitPortals.ts).
 */
export function tierReds(done: { tier: number; open: number; replay?: true }, replay: boolean, next: readonly NextRed[]): TierRed[] {
  const on = next.map(({ row, act }): TierRed => ({ way: 'next', label: act !== undefined && ACTS[act] ? `${tierName(done.open)} · Act ${ACTS[act].numeral}` : tierName(done.open), row }));
  if (!replay) return on;
  const again: TierRed = { way: 'replay', label: `Replay ${tierName(done.tier)}` };
  return done.replay ? [again, ...on] : [...on, again];
}

/**
 * The waypoint's rows the "Terror N+1" portals start (HOR-8286, HOR-9240): each of the three offers as the waypoint
 * shows them (cowLevel.ts offersShown, in the acts' order) that plays a plain act, so its act and affixes are the
 * offers' own draw, and no key set, organ set or Wirt's Leg is spent by a portal: the Moo Moo Farm a leg made of an
 * offer, a Pandemonium level or Uber Tristram stay on the waypoint for her to choose. Empty with none (she goes to the
 * camp's waypoint instead).
 */
export function nextTierRows(shown: readonly { row: number; offer: { cow?: unknown; uber?: unknown; finale?: unknown } }[], offers: number): number[] {
  return shown.filter(({ row, offer }) => row < offers && !offer.cow && !offer.uber && !offer.finale).map(({ row }) => row);
}

/** The way that plays tier `tier` again (Game.ts replayTier): R takes it. */
const replayWay = (tier: number, run: () => void): EndingWay => ({ label: `REPLAY TERROR ${tier}`, run, key: 'again' });

/** The ways on a tier's death screen take. */
export interface TierDeathGo {
  terror: () => void;
  replay: () => void;
  town: () => void;
  menu: () => void;
}

/**
 * The death screen's ways in a tier run (a death, or its time up): back to the waypoint's TERROR (`label`, its offers;
 * `open` the tier open, for the hint), CHARSI'S WARES and MAIN MENU, with REPLAY TERROR N where the tier played
 * (`run`) is `replay`able: a replay's first, a climb's after TERROR.
 */
export function tierDeathWays(label: string, open: number | null, run: { tier: number; replay: boolean }, replay: boolean, go: TierDeathGo): Pick<GameOverView, 'ways' | 'hint'> {
  const terror: EndingWay = { label, run: go.terror };
  const rest: EndingWay[] = [
    { label: "CHARSI'S WARES", run: go.town, key: 'town' },
    { label: 'MAIN MENU', run: go.menu, key: 'menu' },
  ];
  const terrorHint = open === null ? 'Terror' : tierName(open);
  if (!replay) return { ways: [terror, ...rest], hint: `Enter: ${terrorHint} - T: Charsi's wares - Esc: main menu` };
  const again = replayWay(run.tier, go.replay);
  if (run.replay) return { ways: [again, terror, ...rest], hint: `Enter: replay ${tierName(run.tier)} - T: Charsi's wares - Esc: main menu` };
  return { ways: [terror, again, ...rest], hint: `Enter: ${terrorHint} - R: replay ${tierName(run.tier)} - T: Charsi's wares - Esc: main menu` };
}
