// What gets replayed, and how soon (HOR-7090; the design, sections 6 and 7). Server-side alone: the game never reads
// these, so nobody can tune a cheat against them. The sample rates are the cost's dials, server settings the owner turns
// with no deploy (replayCost.ts; the design: 15-60 CPU-hours a day), and the tier 2 thresholds are first settings to
// tune on real runs.

/** Why an act is replayed, each with its priority: higher goes first. */
/**
 * The most a moderator's ask may go at (HOR-7856): `replay-again` and `replay-run` ask jobs at their own priority but
 * never at a place's, so a bulk ask never sits ahead of a player's fresh clear (13 Nov: a player's 83 jobs held five players'
 * places 40 minutes).
 */
export const MODERATOR_MOST = 499;

/**
 * A job below a place's priority steps aside while placing work waits (HOR-7856, replayer.ts replayOne): parked in D1
 * this many seconds (HOR-8473; its message sent again this many seconds on before), so the place meets the slot first. Half
 * a minute (HOR-7982): at 5 minutes, every job below a place that a consumer met while one place's message waited to be
 * taken went 5 minutes off, though the place was taken seconds later, and once the places played the box stood idle
 * till they came back (15 Nov: the box idle with jobs queued). A step aside is a D1 read and a send, and a job goes
 * behind the place it steps aside for, so it steps aside about once a place's wait.
 */
export const YIELD_SECONDS = 30;
/** Placing work counts as waiting where its message went this recently (a lost one never holds the rest for good). */
export const PLACING_FRESH_MS = 15 * 60_000;

export const REASONS = {
  /** A Hardcore hero locked by the tail rule: her player waits on it. */
  tail: 1000,
  /**
   * A run that would place in a board's top 10 (the design §6.1; HOR-8305): highest place first, so its place and tier
   * add to this. Places 11 to 100 go in spare room, SPARE_PLACE.
   */
  place: 500,
  /**
   * A new placing hero's runs since her last proven one (HOR-7467): her first placing run ranks only once they're
   * replayed, so they go before the rest.
   */
  backlog: 400,
  /**
   * The account's runs since its last proven point, every class and life (HOR-7772): every place that would improve on a
   * board counts only once each is proven, so they go with it, before the rest.
   */
  chain: 400,
  /** The act behind an item a placing hero wears (§6.2). */
  item: 300,
  /**
   * A place outside the headline set, on its board before its replay (HOR-8399, the `headline` dial): its audit, after
   * its row shows. Under a headline place's gear acts, over a climb.
   */
  audit: 260,
  /** A run that opened Nightmare, Hell or Terror (HOR-7467): always replayed, three a hero. */
  climb: 250,
  /**
   * A run of Tools of the Trade (HOR-8727, the owner's 28 Nov: its crafted items must be proven legitimate): always
   * replayed, though it's on no board, and its item waits with Charsi till it is. Over every place, under a tail
   * (HOR-8811, the owner's 30 Nov: at 250 a crafted item waited about 45 minutes behind the release's top 10 places): the
   * box and the PC take it first, and players' apps never (playersMay), whose two leases take longer than the box's one.
   */
  craft: 950,
  /** Everything a hero has, once one of her acts failed or tier 2 flagged her strongly (§7, tier 4). */
  full: 200,
  /** Tier 2 flagged the run (§7). */
  flagged: 150,
  /** A sample of a placing hero's other acts (§6.3). */
  hero: 100,
  /** The random sample of every run, by trust (§6.4). */
  sample: 10,
  /**
   * The background (HOR-7772, the owner's 12 Nov: a run's logs go only once it's proven): the account's unproven runs
   * after its proven point, oldest first, one at a time, with the replay box's spare room alone (never Containers).
   */
  background: 5,
} as const;
export type Reason = keyof typeof REASONS;

/**
 * A proven chain's rounds after its first (HOR-7772's red team, round 3): below a flagged run, above the samples, in
 * Containers' low share. The first goes with its place (`holdPriority(REASONS.chain, row)`, replays.ts chainRound).
 */
export const CHAIN_LATER = 140;
/**
 * The jobs of later chain rounds an account asks for in a day at CHAIN_LATER, its share: past them, its chains' rest go
 * at CHAIN_PAST_SHARE, so one account can't fill the band. Never skipped, and its place counts all the same once its
 * chain is proven. Only the day's first `chain-runs` first-round jobs go with their place (HOR-7769, the red team's
 * round 4: each new place lifted the account's next ten waiting jobs back to a place's priority, past the share): a
 * later place's first round takes the share as any later round (replays.ts chainRound, `chain_asks`).
 */
export const CHAIN_SHARE_A_DAY = 40;
/**
 * A chain's jobs past the account's day share (HOR-7769, the red team's round 4): the samples' priority, behind every
 * other job, in the box's queue and Containers' low share within its ceiling. At the background's (the box's spare room
 * alone), an honest heavy player's place sat "being checked" for as long as the box was never idle.
 */
export const CHAIN_PAST_SHARE = REASONS.sample;
/** The background's next is asked for this long after a background verdict, by the object's alarm (never at once). */
export const BACKGROUND_GAP_MS = 2 * 60_000;

/** A board's most rows (boards.ts BOARD_MOST): a run places in its class's top this many. */
export const PLACES = 100;
/**
 * The rows proven first (HOR-7528, the owner's 9 Nov): each board's and the ladder's top this many. Since HOR-8305 (the
 * owner's 19 Nov, "go with option 1": the replay box can't replay every placing run at once at live's volume) the only
 * places at a place's priority.
 */
export const TOP_PLACES = 10;

/**
 * A place 11 to 100 (HOR-8305): replayed in spare room, never ahead of a top 10 one. Its band, SPARE_PLACE to under
 * CHAIN_LATER: below a place's (so it steps aside while a top 10 place waits, takes Containers' low share alone, and is
 * parked for the hourly sweep where no place has room: replayer.ts), below the flagged runs, climbs and a refused
 * hero's `full` (a cheat's signs go first), above a placing hero's sample and the random one. A flagged or climbing
 * run that places there goes at least at its flag's or climb's (replays.ts `standing`). The Siege's board goes as a
 * Terror board's (HOR-8155): its top 10 at a place's priority, its places 11 to 100 here.
 */
export const SPARE_PLACE = 110;

/**
 * The box's audit of a run two players' apps proved, its place counted at once (HOR-9052, the `player-audit-async`
 * dial; the owner's 3 Dec: "server should never be the bottleneck"): under every place, 11 to 100 too (`SPARE_PLACE`),
 * the chains' later rounds and a flagged run; over a placing hero's sample and the random one. Spare room's work: an
 * audit never holds a place, so it waits as long as the box has better to do.
 */
export const PLAYER_AUDIT_AFTER = 105;

/** How long after its last refusal an account's new places wait in spare room (HOR-8977, the `refused-later` dial). */
export const REFUSED_LATER_MS = 24 * 3600_000;

/**
 * A new place's priority for an account refused in the last REFUSED_LATER_MS (HOR-8977, the `refused-later` dial on):
 * the foot of a place 11 to 100's band (SPARE_PLACE), under every ordinary player's place, so it's checked in spare room
 * after theirs, and never under what its flags or a climb alone would ask (`least`). Like any place 11 to 100, the hourly
 * sweep lifts it to a place's foot once it has waited SPARE_WAIT_MOST_MS (replayCost.ts shelveLost): still under every
 * ordinary top 10 place, and never left "being checked" for good. A place already lower stays where it is.
 */
export const refusedLater = (priority: number, least = 0) => Math.max(least, Math.min(priority, SPARE_PLACE));

/**
 * Which standing a placing run proves: a Terror tier's board, Hardcore's ladder (HOR-7528), or The Siege's board
 * (HOR-8155: boards.ts siegePlaceOf), which goes as a Terror board does.
 */
export type PlaceBoard = 'tier' | 'ladder' | 'siege';

/** Whether a board ranks as a Terror board in the queue: a tier's, or The Siege's (HOR-8155). */
export const boardOfTerror = (board: PlaceBoard) => board === 'tier' || board === 'siege';

/**
 * A placing run's priority beside its reason's (the design §6.1; HOR-7528, the owner's 9 Nov: "prove by visibility"):
 * the rows most seen first. A board's top 10 at a place's priority, the ladder's top 10 a hundred under it (HOR-7528);
 * places 11 to 100 in spare room (HOR-8305, SPARE_PLACE), a Terror board's ten points over the ladder's. The Siege's
 * board goes as a Terror board's (HOR-8155), by the tier it reached. Within one, the higher place first, then the
 * deeper tier (under a step, so it never passes a place). Always under a tail's.
 */
export function placePriority(place: number, board: PlaceBoard, tier = 0): number {
  const p = Math.min(Math.max(Math.round(place), 1), PLACES);
  const deep = Math.min(Math.max(tier, 0), 250) / 1000;
  const terror = boardOfTerror(board);
  if (p > TOP_PLACES) return SPARE_PLACE + (terror ? 10 : 0) + (PLACES + 1 - p) / 10 + deep / 10;
  return REASONS.place + 100 * (2 + (terror ? 1 : 0)) + (PLACES + 1 - p) + deep;
}

/**
 * The most a place 11 to 100 waits in spare room (HOR-8305): its job asked this long ago and parked, the hourly sweep
 * lifts it to the foot of a place's priority (REASONS.place, under every top 10 place: replayCost.ts shelveLost), so
 * spare room that never comes (launch week's evenings) never leaves it "being checked" for good: from then on a pull
 * sends it as a place's, it takes Containers' whole day, and the `place-waiting` alert counts it. The `checking` alert counts its
 * row from then too (opsCheck.ts).
 */
export const SPARE_WAIT_MOST_MS = 12 * 3600_000;

/**
 * The top of the band the hourly sweep lifts a place 11 to 100's held jobs from (HOR-9367; replayCost.ts shelveLost): a
 * climb's priority, the most such a row goes at (replays.ts `standing`'s `least`: a flag's or a climb's), so every job it
 * waits on (`holdPriority`, under the row) is under it. A place outside the headline set's gear (REASONS.item, `gearBehind`:
 * its row shows already) and an audit stay over it, never lifted.
 */
export const SPARE_HOLD_MOST = REASONS.climb;

/**
 * The runs a gear run said unplayable for its start's re-draft is read on its evidence for (HOR-9367, replays.ts
 * `judgeUnplayable`): ticketed before 12 Dec 2026 00:00 UTC, before that read was written, so none was played to aim at
 * it. Its review's point: the read bounds gold, experience and reach but no item's roll, so a run ticketed after it, its
 * held re-draft not noted (runs.ts `redraft_held` NULL: before the deploy), waits as it did before, for a moderator.
 */
export const UNPLAYABLE_READ_BEFORE = Date.UTC(2026, 11, 12);

/** Whether a placing run's row priority is a place 11 to 100's (HOR-8305): its jobs in spare room. */
export const spareRow = (row: number) => row < REASONS.place;

/**
 * A job a placing run's row waits for (its backlog or chain, the acts behind her gear: HOR-7467, HOR-7772, HOR-7484) goes with the row,
 * just after the run's own job (HOR-7528): a row is proven only once they're done. A top 10 row's never under its own
 * reason's; a place 11 to 100's (HOR-8305) in spare room with its row, never over it, so no place there lifts its
 * account's runs ahead of anyone's flagged run or a top 10 place.
 */
export function holdPriority(reason: number, row: number): number {
  return spareRow(row) ? Math.min(reason, row - 0.5) : Math.max(reason, row - 0.5);
}

/**
 * The least priority of a top 10 place's work (HOR-8633): a board's or the ladder's top 10 place (`placePriority`, the
 * ladder's 10th the lowest) and the jobs its row waits for, just under it (`holdPriority`). From there down to a place's
 * foot (REASONS.place) waits only what the hourly sweep lifted there, a place 11 to 100 and its row's jobs past their
 * wait in spare room (replayCost.ts shelveLost); a locked Hardcore hero's tail (REASONS.tail) is over it.
 */
export const TOP_PLACE_LEAST = holdPriority(REASONS.backlog, placePriority(TOP_PLACES, 'ladder'));
/**
 * Whether players' desktop apps may replay a job at `priority` (playerReplays.ts; HOR-8633, the owner's 25 Nov: "they
 * should be doing most of the job now"): anything under a top 10 place's work. Each board's and the ladder's top 10
 * stay the box's and the owner's PC's; a place 11 to 100 is the players' too, lifted to a place's foot or not. With
 * `topPlaces` (the `player-top-places` dial, HOR-8811) a Terror board's or The Siege's top 10 is theirs too. A
 * Hardcore tail is never theirs (its job's id says it: playerReplays.ts, replays.ts `playerJob`), nor a craft.
 */
export const playersMay = (priority: number, topPlaces = false, topApps = false) =>
  priority < TOP_PLACE_LEAST || (topPlaces && priority >= TERROR_TOP_LEAST && priority < REASONS.craft) || (topApps && priority < REASONS.craft);
/**
 * The least priority of a Terror board's or The Siege's top 10 place's work (HOR-8811): its 10th place, and the jobs its
 * row waits for just under it. With the `player-top-places` dial on, players' apps may replay from here up to a craft's
 * (playersMay), and lease it before anything else (PLAYER_TOP_BAND); the ladder's top 10, a craft and a tail stay the
 * box's and the PC's.
 */
export const TERROR_TOP_LEAST = holdPriority(REASONS.backlog, placePriority(TOP_PLACES, 'tier'));
/** A Terror board's or The Siege's top 10 place's work, as players' apps lease it with the dial on: [least, under). */
export const PLAYER_TOP_BAND: readonly [number, number] = [TERROR_TOP_LEAST, REASONS.craft];
/**
 * Every top 10 place's work, the ladder's too (HOR-9052, decision 2 of the plan; the owner's 3 Dec): with the
 * `player-top-apps` dial at 3, players' apps may replay from the ladder's 10th place up to a craft's (`playersMay`), three
 * established apps a job (playerReplays.ts `needNow`), leased before anything else; a craft and a tail stay the box's.
 */
export const PLAYER_TOP_APPS_BAND: readonly [number, number] = [TOP_PLACE_LEAST, REASONS.craft];
/**
 * The box's audit of a top 10 place three apps proved, its row on its board at once (HOR-9052, the `top-audit` dial):
 * an audit's priority (REASONS.audit), over a climb and every place 11 to 100, under a place's own work, so it comes
 * within the plan's half hour while the box isn't swamped.
 */
export const TOP_AUDIT_AFTER = REASONS.audit;
/**
 * The box's audit of a run players' apps refused (HOR-9052, the `player-refuse-audit` dial), the refusal held meanwhile:
 * an audit's priority, as a top 10 place's, since a refused run holds its account's later places.
 */
export const PLAYER_REFUSE_AUDIT = REASONS.audit;
/**
 * The priorities of a place 11 to 100's work, which players' apps lease before anything else (the owner's 28 Nov: the
 * players check every board's top 100, so no row there shows "being checked" for good): lifted to a place's foot past
 * its wait (REASONS.place up to TOP_PLACE_LEAST), or still in spare room, its row's jobs with it (SPARE_PLACE - 1 up to
 * CHAIN_LATER, as replayCost.ts shelveLost lifts them). Each [least, under). A flagged or climbing run placing there
 * waits at its flag's or climb's (replays.ts `standing`) and goes in its turn with those till it's lifted.
 */
export const PLAYER_PLACE_BANDS: readonly (readonly [number, number])[] = [
  [REASONS.place, TOP_PLACE_LEAST],
  [SPARE_PLACE - 1, CHAIN_LATER],
];

/**
 * The share of runs sampled at random (§6.4), by trust: an account with no proven act at `sampleNew`, each TRUST_HALF
 * acts proven halving the way down to `sampleLeast`; one flagged or refused at `sampleFlagged` (§7: earned slowly, lost
 * at once). The rates are the owner's dials (replayCost.ts).
 */
export const TRUST_HALF = 10;
export function sampleRate(proven: number, flags: number, dials: { sampleLeast: number; sampleNew: number; sampleFlagged: number }): number {
  if (flags > 0) return dials.sampleFlagged;
  return dials.sampleLeast + Math.max(0, dials.sampleNew - dials.sampleLeast) * 0.5 ** (proven / TRUST_HALF);
}

/**
 * A placing hero's sample of her other acts (§6.3): `heroActs` while none of hers is proven, halving every HERO_HALF of
 * her acts proven, so a hero proven often is sampled little. Less the acts of hers already waiting.
 */
export const HERO_HALF = 30;
export function heroSample(heroActs: number, proven: number, waiting: number): number {
  return Math.max(0, Math.round(heroActs * 0.5 ** (proven / HERO_HALF)) - waiting);
}

/**
 * How long a background job the replay box stopped for another (or no place took) waits parked before a pull may send
 * it again (HOR-8473; HOR-8142 sent its message again this long on, every background job without room: on 17 Nov, when
 * the hourly sweep alone sent it again, six accounts' backlogs stood 3-4 hours behind a box with three of four slots
 * idle). One with no room as it comes waits for the pull alone, unbuilt, its log unread.
 */
export const BACKGROUND_WAIT_S = 300;

/**
 * How long a job no place took waits parked before a pull may send it (replayer.ts, HOR-8473): a top 10 placing run (a
 * place 11 to 100 once the sweep lifts it, HOR-8305) and a locked Hardcore hero a minute, so the boards' "being checked"
 * clears first; the background BACKGROUND_WAIT_S; null for every other, which a pull may send as soon as there's room
 * for it. A parked job costs nothing while it waits.
 */
export function waitSeconds(priority: number): number | null {
  return priority >= REASONS.place ? 60 : priority < REASONS.sample ? BACKGROUND_WAIT_S : null;
}

/**
 * A replay that couldn't run (its build gone, the service down) is tried again this many times, later each time. Past
 * them it's left as `error`, and the account is flagged for a moderator (HOR-7464): never refused or hidden for it,
 * since an error can be our own bug.
 */
export const REPLAY_TRIES = 6;
/**
 * A job whose replay's process dies this many tries in a row (HOR-8330: the verdict's `crashed`, out of its heap) is left
 * as `error` at once, as one past REPLAY_TRIES is: a moderator's, asked again by `replay-again` once the place can hold
 * it. On 20 Nov a 17-act run's replay ran the box's 3 GB heap out on each of its 6 tries, a slot held about 9 minutes
 * each time over an hour, the player's later clears waiting behind it.
 */
export const REPLAY_DEATHS = 2;
export const RETRY_DELAY_S = 60;
/**
 * Where those tries go (HOR-7769): the first BOX_TRIES on the replay box as ever, the rest on Containers first while its
 * day's ceiling allows (replayer.ts `play`; the box after it where it's spent), so a box that can't play a job (too
 * slow for it, a broken process) never holds an honest account for a moderator by itself.
 */
export const BOX_TRIES = 2;

/**
 * A job's time to play (HOR-7769): its ticks at the slowest an honest replay is taken to go, REPLAY_SLOWEST_TPS (a wide
 * margin: hour-long runs replayed untraced at 222 to 287 ticks a second on the owner's Mac on 12 Nov, and a Barbarian's
 * under a loaded Mac ran past the flat 600 s), never under REPLAY_TIMEOUT_LEAST_MS and never past REPLAY_LONG_MOST_MS.
 *
 * A job the Worker waits on (one call, its answer the verdict) is played in REPLAY_TIMEOUT_MOST_MS at most (`waitedTimeout`),
 * which keeps that wait (the job's time and replayer.ts PLAY_SLACK_MS) under the queue consumer's 15 minutes: an hour's
 * run of 108,000 ticks fits where the place replays it at 139 ticks a second or more. A job past it (`longJob`, HOR-8168:
 * a player's 17-act run of 172,563 ticks, 5 tries "the replay took too long", four clears held behind it) goes to the
 * replay box by collect instead: the box takes it and answers at once, and the Worker asks for its verdict every
 * COLLECT_EVERY_S till it's played (replayer.ts `collect`), so nothing waits on it but the box's own slot.
 */
export const REPLAY_SLOWEST_TPS = 60;
export const REPLAY_TIMEOUT_LEAST_MS = 600_000;
export const REPLAY_TIMEOUT_MOST_MS = 780_000;
/**
 * The most a long job plays on the box (HOR-8168): 4 hours, a run of 864,000 ticks (8 hours of play) at the slowest. A
 * run longer than that still errs, a moderator's (the replay is only stopped so a runaway can't hold a slot for good).
 */
export const REPLAY_LONG_MOST_MS = 4 * 3600_000;
export function replayTimeout(ticks: number): number {
  return Math.min(REPLAY_LONG_MOST_MS, Math.max(REPLAY_TIMEOUT_LEAST_MS, Math.ceil((Math.max(0, ticks) / REPLAY_SLOWEST_TPS) * 1000)));
}
/** Whether a job's time is past what the Worker can wait on (HOR-8168): played by collect on the box. */
export const longJob = (job: { timeout?: number }) => (job.timeout ?? 0) > REPLAY_TIMEOUT_MOST_MS;
/** A job's time where the Worker waits on its answer: its own, never past REPLAY_TIMEOUT_MOST_MS. */
export const waitedTimeout = (timeout: number | undefined) => Math.min(timeout ?? REPLAY_TIMEOUT_LEAST_MS, REPLAY_TIMEOUT_MOST_MS);
/**
 * A long job's verdict is asked of the box this often while it waits for a slot and plays (HOR-8168): a GET the box
 * answers at once, a queue message a minute a job.
 */
export const COLLECT_EVERY_S = 60;
/**
 * A box that hasn't answered about a long job for this long has lost it to the Worker (down, its address changed): the
 * job's error there, an outage's (`infra`), asked again by the account object's rules without spending a try.
 */
export const COLLECT_LOST_MS = 30 * 60_000;
/**
 * An outage's error (the service down or unanswered, a container that failed: a verdict's `infra`) spends none of
 * those tries (HOR-7484): it's tried again every OUTAGE_RETRY_S, so an outage of hours left no job `error`, no placing run
 * "being checked" for good, no Hardcore hero locked and no honest account on the flagged list. A job still failing so
 * OUTAGE_MOST_MS after it was asked for spends its tries again, so one the places can never take ends.
 */
export const OUTAGE_RETRY_S = 300;
export const OUTAGE_MOST_MS = 3 * 24 * 3600_000;

/** The next ban wave after `now` (§7: waves a week or so apart, never right after the run that tripped them): Mondays. */
export function nextBanWave(now: number): string {
  const day = new Date(now);
  const days = ((8 - day.getUTCDay()) % 7) + 7;
  day.setUTCDate(day.getUTCDate() + days);
  return day.toISOString().slice(0, 10);
}

// ——— Tier 2: the run's statistics (§7), each a cheap reading of what the server already holds ———

/** A run's statistics, worked out as it ends (replays.ts runStats). */
export interface RunStats {
  /** World minutes played. */
  minutes: number;
  /** Actions a minute (a click, a button pressed or let go, a command: turnStats.ts actionTicks). */
  inputs: number;
  /** How regular the gaps between actions are: their spread over their mean (a person's are uneven, a script's even). */
  regularity: number;
  /** The shortest gap between two actions, in ticks. */
  fastest: number;
  /** Gold and experience a minute, and items a minute. */
  gold: number;
  xp: number;
  items: number;
  /**
   * Rare and better items found, against what an honest run finds (luck): outside Terror, those a minute over what her
   * Magic Find gives a minute (RARE_A_MINUTE); in a Terror tier, those of the whole run over what a whole tier gives at
   * her Magic Find (tierRares, HOR-8158).
   */
  luck: number;
  /** The rare and better items the run kept (HOR-8158; none in statistics read before it). */
  rare?: number;
  /** In a Terror tier, what a whole tier gives of them at her Magic Find on average (tierRares); null outside. */
  tierRares?: number | null;
  /** The account's hours played in the last 24 without a break of an hour. */
  session: number;
}

/** The thresholds a run's statistics are read against: past any, the run is flagged and replayed sooner. */
export const FLAGS = {
  /** Actions this even (their gaps' spread under their mean × this) over 3+ minutes and 30+ actions: a script's timing. */
  regularityBelow: 0.15,
  /** Actions a minute past this: faster than hands click (a person's bursts stay well under it over a run). */
  inputsAbove: 600,
  /** Gold, experience or items a minute past these shares of the run's own cap (runLimits.ts gainsMost). */
  gainsShare: 0.8,
  /**
   * In a Terror tier (HOR-8158): rare drops past the most an honest run finds (luckMost), the count an honest whole
   * tier (tierRares, TIER_SPREAD) passes with this chance or less: 1 in 500, under the 1 in 200 honest runs the flag may
   * catch with room for a spread wider than measured.
   */
  luckChance: 0.002,
  /** Hours in a day without a break. */
  sessionAbove: 16,
} as const;

/**
 * Rare-or-better items a minute a hero finds outside Terror with no Magic Find, by difficulty (luck): tier 2's first
 * setting, raised by her Magic Find as 1 + MF / 250 (HOR-7925).
 */
export const RARE_A_MINUTE: Record<string, number> = { normal: 0.15, nightmare: 0.25, hell: 0.4 };

/** What a run outside Terror finds of rare and better items a minute at `magicFind` (her save's), on average. */
export const rareAMinute = (difficulty: string, magicFind: number) => (RARE_A_MINUTE[difficulty] ?? RARE_A_MINUTE.hell) * (1 + magicFind / 250);

/**
 * A Terror tier's rare and better items (HOR-8158): what a whole tier drops on average, [tier, for a hero whose own
 * Magic Find is 0, at 600], as tools/harness/luck.ts measured them on batch/next of 17 Nov: every class's first
 * archetype in the depth test's kit, 174 whole clears, 9 to 35 a cell (×100 damage in god mode past T50's: a tier's
 * monsters are counted, so T1's and T50's came out the same at the kit's own pace). T1 9.0, T50 26.1, T150 57.8 and T300
 * 105.3 at 50 Magic Find (her gear's), 13.4, 29.7, 59.2 and 107.2 at 600: it climbs with the tier's item pay and
 * monsters (terrorAffixes.ts tierPay, terrorWaves.ts tierMonsters), and her Magic Find counts for less the deeper she
 * goes (+63% at T1 from none to 600, +2% at T150), as the tier's own Magic Find and D2's floors on each quality's chance (items.ts
 * qualityChance) take over. The old reading's minute's baseline, 0.4 in Hell raised by 1 + MF / 250, read every Terror
 * run as lucky: a T50 clear finds 26 in 3 to 10 minutes.
 */
export const TIER_RARES: readonly (readonly [tier: number, none: number, mf600: number])[] = [
  [1, 8.2, 13.4],
  [50, 25.4, 29.7],
  [150, 57.5, 59.2],
  [300, 105, 107.2],
];

/**
 * How far an honest whole tier's finds spread past its average besides chance (HOR-8158): its class and act, the elites
 * and chests it met, the thief. A log-normal spread of the average, this its standard deviation: the measure's clears
 * spread 0.12 to 0.23, the richest at 1.62 times its cell's average (a Barbarian's).
 */
export const TIER_SPREAD = 0.25;

/** D2's diminishing returns on Magic Find for rares (items.ts diminishedMagicFind, MF_FACTOR.rare). */
const rareMagicFind = (magicFind: number) => (Math.max(0, magicFind) * 600) / (Math.max(0, magicFind) + 600);

/**
 * The rare and better items a whole Terror tier `tier` drops on average for a hero of `magicFind` (her save's; the
 * tier's own is in TIER_RARES): each column on the line between its two tiers round it (past the last, its last two's
 * line on; below the first, the first's), her Magic Find between them as D2 diminishes it for rares (past 600, on up the
 * same curve, at most twice 600's rise).
 */
export function tierRares(tier: number, magicFind: number): number {
  const t = Math.max(TIER_RARES[0][0], tier);
  let i = 1;
  while (i < TIER_RARES.length - 1 && TIER_RARES[i][0] < t) i++;
  const [a, b] = [TIER_RARES[i - 1], TIER_RARES[i]];
  const at = (column: 1 | 2) => a[column] + ((b[column] - a[column]) * (t - a[0])) / (b[0] - a[0]);
  return at(1) + ((at(2) - at(1)) * rareMagicFind(magicFind)) / rareMagicFind(600);
}

/** The chance a Poisson count of mean `m` passes `n`, its terms taken relative to the likeliest, so none underflows. */
export function poissonAbove(n: number, m: number): number {
  if (m <= 0) return n < 0 ? 1 : 0;
  const mode = Math.floor(m);
  let total = 0;
  let above = 0;
  for (let k = mode, r = 1; r > 1e-17; r *= m / ++k) {
    total += r;
    if (k > n) above += r;
  }
  for (let k = mode, r = 1; k > 0 && r > 1e-17; ) {
    r *= k / m;
    k--;
    total += r;
    if (k > n) above += r;
  }
  return above / total;
}

/** Gauss-Hermite's 9 points for a normal spread (probabilists'), their weights summing to 1. */
const SPREAD_POINTS = [-4.512745863, -3.205429003, -2.076847979, -1.023255664, 0, 1.023255664, 2.076847979, 3.205429003, 4.512745863];
const SPREAD_WEIGHTS = [2.2345844e-5, 0.00278914132, 0.0499164068, 0.244097503, 0.406349206, 0.244097503, 0.0499164068, 0.00278914132, 2.2345844e-5];

/** The chance an honest whole tier of average `mean` finds more than `n`: Poisson's at TIER_SPREAD's spread of it. */
export function honestAbove(n: number, mean: number): number {
  let p = 0;
  for (let i = 0; i < SPREAD_POINTS.length; i++) p += SPREAD_WEIGHTS[i] * poissonAbove(n, mean * Math.exp(TIER_SPREAD * SPREAD_POINTS[i] - (TIER_SPREAD * TIER_SPREAD) / 2));
  return p;
}

/**
 * The most rare and better items an honest Terror run finds (HOR-8158) where a whole tier drops `mean` on average: the
 * least count an honest whole tier passes with FLAGS.luckChance or less. A run past it is flagged. A run that didn't
 * clear its tier found less, so it's held to the whole tier's all the same.
 */
export function luckMost(mean: number): number {
  if (!(mean > 0)) return 0;
  let lo = 0;
  let hi = Math.ceil(4 * mean + 20 * Math.sqrt(mean) + 20);
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (honestAbove(mid, mean) < FLAGS.luckChance) hi = mid;
    else lo = mid + 1;
  }
  return lo;
}

/**
 * The flags that are no evidence alone (HOR-8412, HOR-8434), in the order `flagsOf` raises them: luck, which honest players
 * pass too, and a session past `sessionAbove` hours, which an AFK player reaches (19 accounts on launch day, none ever
 * refused). Kept in the run's statistics and logged for a moderator as any flag, and the run they flag still replayed;
 * but an account flagged for these alone doesn't have every place audited (replays.ts alwaysAudit).
 */
export const SOFT_FLAGS = ['luck', 'session length'] as const;

/** Every run_stats.flags a run flagged for soft flags alone keeps (none at all too): each set in `flagsOf`'s order, as JSON. */
export const SOFT_FLAG_SETS: readonly string[] = SOFT_FLAGS.reduce<string[][]>((sets, flag) => [...sets, ...sets.map((set) => [...set, flag])], [[]]).map((set) => JSON.stringify(set));

/** The flags a run's statistics raise (empty: none), against its cap's per-minute gains. */
export function flagsOf(stats: RunStats, cap: { gold: number; xp: number; items: number }): string[] {
  const flags: string[] = [];
  if (stats.minutes >= 3 && stats.inputs * stats.minutes >= 30 && stats.regularity < FLAGS.regularityBelow) flags.push('regular inputs');
  if (stats.minutes >= 1 && stats.inputs > FLAGS.inputsAbove) flags.push('actions faster than hands');
  if (cap.gold > 0 && stats.gold > cap.gold * FLAGS.gainsShare) flags.push('gold near the cap');
  if (cap.xp > 0 && stats.xp > cap.xp * FLAGS.gainsShare) flags.push('experience near the cap');
  if (cap.items > 0 && stats.items > cap.items * FLAGS.gainsShare) flags.push('items near the cap');
  // Luck in a Terror tier alone, against a whole tier's calibrated odds (HOR-8412): outside Terror the minute's baseline
  // (RARE_A_MINUTE, the bot's) read honest campaign runs as lucky, 1,211 of launch day's 1,298 luck flags, 489 accounts.
  // Its reading is kept in the run's statistics (`luck`), flagging nothing.
  if (stats.tierRares != null && (stats.rare ?? 0) > luckMost(stats.tierRares)) flags.push('luck');
  if (stats.session > FLAGS.sessionAbove) flags.push('session length');
  return flags;
}

// ——— Hardcore's silent ends (the design §5.4, HOR-7465) ———

/** Her life at the last checkpoint below this share of its most: a silent end at low life. */
export const LOW_LIFE = 0.3;
/**
 * A tail is much shorter than the time the server waited when it covers less than this share of the wait and misses
 * at least SHORT_TAIL_MISSING_MS of it. An honest page that lost the network plays on through the silence and keeps
 * its turns, so its tail covers it (run.ts keepTail); one whose player cut the line and hid a death sends less.
 */
export const SHORT_TAIL_SHARE = 0.5;
export const SHORT_TAIL_MISSING_MS = 20_000;
/**
 * A last batch with fewer ticks than this share of the mode's rhythm (BATCH_EVERY_MS) was sent off its rhythm: a page
 * hiding sends its batch at once and stands still (run.ts hidden), as a phone switching apps or a laptop shut does, so
 * the silence after it has no turns to keep and its empty tail is honest. Only a tail after a batch on the rhythm is
 * held to the wait; a silent end at low life is counted either way.
 */
export const ON_RHYTHM = 2 / 3;

/** What a Hardcore run's silent end looked like, as its tail's replay settles her alive. */
export interface SilentEnd {
  /** How the run ended: the server's silence, or a page reloaded (a reload's gap is the device's, not a wait). */
  reason: string;
  /** Her life at the last checkpoint the replay met, a share of its most (the verdict's `life`); unknown before it. */
  life: number | null;
  /** The tail's world time, and the time the server waited for a batch (its last batch to the run's end), ms. */
  tailMs: number;
  waitMs: number;
  /** Whether the run's last batch carried the mode's rhythm of ticks (ON_RHYTHM). */
  onRhythm: boolean;
  /**
   * Settled with no tail at all (HOR-9228, replays.ts `settleDue`): the batches the server held, played with nothing of
   * the seconds after them; and how many batches it held.
   */
  noTail?: { batches: number };
}

/**
 * Why a run settled with no tail is counted (HOR-9228): nothing shows its last seconds held no death. A tail its device
 * sends later that shows her alive takes it back (replays.ts `lateTail`).
 */
export const NO_TAIL = 'no tail: settled from the batches the server held';

/**
 * Why a silent end is counted against her (HOR-7465), or null: at low life, a tail much shorter than the wait, or no tail
 * at all (HOR-9228).
 */
export function silentEndWhy(end: SilentEnd): string | null {
  if (end.life !== null && end.life < LOW_LIFE) return `silent at ${Math.round(end.life * 100)}% life`;
  // Settled with no tail (HOR-9228): counted wherever the run sent a batch, its silence or its reload alike (a modified
  // game that hides a death and starts again at once ends its run `reload`, a short wait). A run that sent none (its
  // start's answer lost on the way, HOR-9228's first case) shows nothing either way, and costs a cheater the whole run.
  if (end.noTail) return end.noTail.batches > 0 ? NO_TAIL : null;
  if (end.reason !== 'silence' || !end.onRhythm) return null;
  if (end.tailMs < end.waitMs * SHORT_TAIL_SHARE && end.waitMs - end.tailMs >= SHORT_TAIL_MISSING_MS) {
    return `a tail of ${Math.round(end.tailMs / 1000)} s after ${Math.round(end.waitMs / 1000)} s of silence`;
  }
  return null;
}

/**
 * Whether a dial's count is reached (HOR-7465, HOR-7468): `count` at `most` or past it, a `most` of 0 being off (no
 * count ever hides).
 */
export const reached = (count: number, most: number) => most > 0 && count >= most;
