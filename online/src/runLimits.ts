// An online run's thresholds (HOR-7089; the design, sections 5 and 7): the server's alone, not in the game.
// Whoever runs a server sets their own. The game is told only how often to send (the run ticket's `every`), how long
// the server waits (`silence`) and the pause cap (`pause`), which it needs to play by the rules. Each number here is a first setting, to tune
// on real devices and real runs; the pause cap is the owner's to set (the design, decision 4).
import { ACT_XP, ACT_XP_TIERS } from '../../src/leaderboard/actXp.ts';
import { ACT_XP_MARGIN } from '../../src/leaderboard/life.ts';
import { clearGoldPaid, GOLD_FIND_MOST, pitGold } from '../../src/leaderboard/find.ts';
import { tierMonsterCount } from '../../src/leaderboard/rules.ts';

/** The game's ticks a second (src/game/config.ts TICK). */
export const TICKS_A_SECOND = 30;

/**
 * How often the game sends a batch, by mode (the design: every 30-60 s, every 10 s in Hardcore), told to it in the run
 * ticket (`every`), which every build since online play began honours (20261120.1, 20261122.1 and 20261124.1 read it
 * and `silence` from the ticket, and cap nothing of their own). Softcore's was 30 s, then 60 s (HOR-8536, 24 Nov);
 * 5 minutes and Hardcore's 30 s since the owner's go to stop the spending (24 Nov): each batch is a request and a row
 * written, which the owner pays. A batch still goes at once for a death, a boss's fall, an act's start and the run's
 * end, and Hardcore's page keeps its tail on the device every second whatever the rhythm (run.ts keepTail), so the
 * tail rule holds as before.
 */
export const BATCH_EVERY_MS = { softcore: 5 * 60_000, hardcore: 30_000 } as const;
/**
 * Silence past this ends the run unranked (the design, section 5.4), by mode, told to the game in the ticket
 * (`silence`): it gives up past it too (run.ts lost). Two of Softcore's batches, so a batch lost on the way (or a
 * hidden tab's timer, which a browser fires once a minute: HOR-7753) is sent again before it; three of Hardcore's
 * (60 s at 10 s batches before), so one lost and its retries (1, 2, 4, 8, 15 s) still land before it.
 */
export const SILENCE_MS = { softcore: 2 * BATCH_EVERY_MS.softcore, hardcore: 3 * BATCH_EVERY_MS.hardcore } as const;
/**
 * The rhythm the game's own thresholds on a run's quiet were set for (src/game/online/run.ts QUIET_ALIVE_MS, 75 s;
 * Game.ts onlineElsewhere, 45 s): Softcore's 30 s batches. The run's state tells its quiet in this rhythm's time
 * (quietOf), so a build of either kind judges a run on a slower rhythm alive as long as its batches allow.
 */
export const QUIET_RHYTHM_MS = 30_000;
/** A run's quiet (ms since its last batch) as the run's state tells it: on QUIET_RHYTHM_MS's scale, never longer. */
export const quietOf = (mode: keyof typeof BATCH_EVERY_MS, ms: number) => Math.round(ms * Math.min(1, QUIET_RHYTHM_MS / BATCH_EVERY_MS[mode]));
/** A Hardcore hero locked this long by the tail rule may be laid to rest by her player (the owner's decision 9, 8 Nov). */
export const REST_AFTER_MS = 24 * 60 * 60_000;
/**
 * A Hardcore hero locked by the tail rule whose tail hasn't come this long after her run's end is settled from what the
 * server holds (HOR-9228, the owner's 15 Dec: the lock left honest players stranded for a day): her run's batches
 * replayed with no tail, as a moderator's `free-locked` does (replays.ts `settleDue`). Long enough for the device that
 * played it to send its tail first: a page still open hears `run_over` at its next batch (Hardcore's every 30 s) and
 * sends it, and a page opening again sends it as it opens.
 */
export const SETTLE_AFTER_MS = 2 * 60_000;
/**
 * A tail come this long after its run was settled without it is still replayed (HOR-9228, replays.ts `lateTail`): the
 * run's state names such runs for the device (`settled`), which sends a tail it still holds for one. A week: a home PC
 * opened again after a trip; the device keeps eight runs' tails at most (run.ts TAILS_ASIDE_MOST).
 */
export const LATE_TAIL_MS = 7 * 24 * 60 * 60_000;
/**
 * A ticket asked for again with its ask's key (HOR-7491): the run that ticket opened is answered again, not ended, while
 * no batch of it has come and it's at most this old. Its answer lost on the way, the game asks again with the same key
 * (run.ts OnlineRun.ticket), at once and as the player presses the start again; ending it as a reload locked an honest
 * Hardcore hero for a run that never began. A Hardcore batch's interval and a little: past it the run began, and the
 * tail rule's lock stands (a run whose every batch was held back can't be started over). 15 s when Hardcore's batches
 * went every 10 s; left there as they went to 30 s (HOR-8536), it was shorter than the game's own next try after a call
 * stalled till the page gives it up (api.ts CALL_WAIT_MS, 20 s, then 1 s): HOR-8929, 2 Dec, a tier's run ended as a
 * reload 21 s old with no batch, its hero locked for a tail no device held. 45 s takes the tries at 21 and 43 s. A
 * run a page began and ended with no batch some other way (the silence, another start) still locks: its page plays
 * from tick 0 on the ticket's seed and sends its first batch 30 s on, so the seconds before it may hold a death.
 */
export const TICKET_AGAIN_MS = BATCH_EVERY_MS.hardcore + 15_000;
/** The alarm that ends a silent run comes this much after its SILENCE_MS: a batch on its way isn't beaten by it. */
export const SILENCE_GRACE_MS = 15_000;

/** Game time ahead of real time by more than this, and this share of it, ends the run (a speed hack). */
export const AHEAD_SLACK_MS = 10_000;
export const AHEAD_SHARE = 0.01;
/**
 * A ranked run's game time keeps up with real time by this share at least, pauses and loads aside, with a minute's
 * slack, the silence's when Softcore's was 60 s; it doesn't grow with Softcore's longer batches (HOR-8536), as the
 * check is the run's whole, never a batch's (HOR-7772, the round-3 soak: at 20 s, an honest page slowed on a loaded machine, its act 8.3 s loading and its
 * first 6 s of play taking 28.5 s, was unranked at its first batch for good; the owner takes slow motion as no issue, so
 * the slack leans to the honest player).
 */
export const KEEP_UP = 0.95;
export const KEEP_UP_SLACK_MS = 60_000;
/**
 * The pauses a ranked run may take in all (the Esc menu, a hidden page, the character screen): decision 4. Told to the
 * game in the run ticket (`pause`), as the Esc menu says what's left (the online screens' decision 8, 8 Nov). The
 * level-up's cards aren't a pause (decision 8): each card the run's turns closed may hold it PICK_A_CARD_MS, and one
 * more for a card still open; past that, a card held counts as a pause.
 */
export const PAUSE_MOST_MS = 10 * 60_000;
/**
 * The short runs an account may start in an hour, in a mode (HOR-7772's red team: thousands of runs a few seconds long
 * each asked a replay in a proven chain). A run that plays a minute or more takes a minute of real time (the clock's
 * check), so only short ones can come faster: one played under SHORT_RUN_TICKS counts, and past SHORT_RUNS_AN_HOUR in the
 * last hour a new start is refused (429 `too_many_runs`). An honest player dying or quitting at once sixty times an hour
 * is none we know of.
 */
export const SHORT_RUN_TICKS = 60 * 30;
export const SHORT_RUNS_AN_HOUR = 60;
/**
 * The refusal's line, with the wait in minutes (the red team's round 3: a run with a last boss's fall doesn't count, and
 * the wait is till the oldest counted run leaves the hour). The game shows its own copy, translated (src/game/online/
 * lines.ts tooManyRuns, the same words: online/test/runs.test.ts holds them so).
 */
export const tooManyRuns = (minutes: number) =>
  minutes === 1 ? 'Too many short runs this hour. Your hero can start a new run in 1 minute.' : `Too many short runs this hour. Your hero can start a new run in ${minutes} minutes.`;
export const PICK_A_CARD_MS = 60_000;
/** The loading screens an act may hold the run for. */
export const LOAD_AN_ACT_MS = 30_000;

/**
 * The most ticks one batch may carry: the game sends no batch past its last confirmed answer and the ticket's silence
 * (or HELD_SILENCE_MS while online is shut, run.ts: never more than the silence), so one carries Softcore's silence and
 * the confirmed batch's answer time (20 s at most, api.ts CALL_WAIT_MS) at worst, with a little over (24 Nov: 150 s for
 * 60 s batches, 660 s for 5-minute ones). A Hardcore tail is held to it too: its 90 s silence fits.
 */
export const BATCH_TICKS_MOST = TICKS_A_SECOND * (SILENCE_MS.softcore / 1000 + 60);
/** The most a batch's body may hold. */
export const BATCH_BODY_MOST = 768 * 1024;
/**
 * The most a Hardcore tail's body may hold (HOR-9443): more than a batch's, since a tail is the one way a locked hero's
 * last seconds reach the server, and it holds whatever her page's last batch couldn't carry. 15 Dec, live: commands
 * piled into one turn while a screen held the run (a KEEP or SELL each carrying the whole LOOT FILTER), the end's batch
 * was past BATCH_BODY_MOST and refused, the server's silence locked her, and her tail, the same turn, was refused too:
 * locked a day, then only LAY TO REST. Its turns are held to the run's room as a batch's are (runs.ts tail), and its
 * row is one value of the object's storage, under Cloudflare's 2 MB with room for its log.
 */
export const TAIL_BODY_MOST = 1536 * 1024;
/** The most events a batch may carry. */
export const EVENTS_MOST = 64;

/**
 * A run's turns (inputLog.ts TurnWriter's bytes, as run_turns and R2 keep them) are held to TURN_BURST_BYTES and
 * TURN_BYTES_A_TICK for each of its ticks, counted over the whole run, so many small batches can't pad it either
 * (HOR-7469: a batch could carry about 750 KB of turns whatever its ticks, and nothing deleted an unproven run's logs).
 *
 * Measured (9 Nov) with TurnWriter: the harness bot's barbarian run (HOR-7090's replay job, 18,037 ticks) wrote 11.0
 * bytes a tick, 15.4 in its fullest 30 s batch. The most a tick's intent can write is 16 bytes (the move, a click and
 * a held button each far from the last, SHOW ITEMS toggled, every tick), 32 with the view resized every tick too.
 * Commands pile into one turn while the character screen or a smith's window holds the run: each gear move is 70 to 90
 * bytes, and lifting and putting down every item the inventory and the four stash tabs hold (some 520 cells) twice
 * over, 2,000 commands, is 175 KB. So the rate is 10 times the worst intent every tick, and the burst three times that
 * whole stash sorted twice; each minute played adds 288 KB of room besides.
 */
export const TURN_BYTES_A_TICK = 160;
export const TURN_BURST_BYTES = 512 * 1024;
/** The most bytes of turns a run of `ticks` may hold. */
export const turnBytesMost = (ticks: number) => TURN_BURST_BYTES + TURN_BYTES_A_TICK * ticks;
/** The bytes base64 text of `chars` characters holds, its padding aside. */
export const base64Bytes = (chars: number) => Math.floor((chars * 3) / 4);

/**
 * How many times real players' 99th percentile of gold an hour GOLD_AN_HOUR_BY_TIER is (HOR-8474, HOR-9217): raised
 * twice, each time after it refused honest play. Honest play past a refused run's part is read at the 99th percentile itself (honestAfter).
 */
export const GOLD_OVER_P99 = 6;
/**
 * Real players' 99th percentile of gold an hour of play, by the deepest Terror tier the band reaches (HOR-7771), from the
 * live leaderboard's wealth record (12 Nov 2026, 35,446 saves; gold held plus Charsi's ranks' cost over the seconds of
 * clears it saw), every class together. Real players' 99.9th percentile is 10 to 60 times their 99th: save edits.
 */
export const GOLD_P99_AN_HOUR_BY_TIER: readonly (readonly [top: number, gold: number])[] = [
  [30, 6_000_000],
  [60, 8_000_000],
  [90, 10_500_000],
  [150, 27_500_000],
  [200, 62_500_000],
  [300, 110_000_000],
  [Infinity, 215_000_000],
];
/**
 * Gold a run may bank an hour of play, by the band of the tier its gold is held to (goldTier): GOLD_OVER_P99 times real
 * players' 99th percentile there. Set from the balance bot before (find.ts goldAnHourMost, 3 times 1,000,000 an hour to
 * tier 90, the bot's best 72,000), it was under the real median from tier 61 to 120, and would have refused honest runs.
 * A flood's bound, not a check of gold: a run's gold is proven by its replay, and save edits stay far past it.
 *
 * Twice the 99th percentile at first, four times since 22 Nov (HOR-8474): a short run's rate swings far past an hour's,
 * and a seller's more. A player's honest T90 run (5 Sell Price ranks and 30 more, the floor sold on most lines) was refused
 * for 1,309,237 gold in 3.4 minutes, 23M an hour against T90's 21M; its replay made 1,309,007.
 *
 * Six times since 7 Dec (HOR-9217): a Barbarian's Find Item finds gold or an item on every kill (barbarian.ts), so his
 * quick clears pass four times a percentile of every class together. Replay-proven and refused at four times: a player's
 * Replay T100, 5,030,693 gold in 2.6 minutes (116M an hour against 110M), and Terror T67, 1,955,507 in 2.3 (51M against
 * 42M); a player's Replay T10, 1,370,520 in 3.3 (24.9M against 24M).
 */
export const GOLD_AN_HOUR_BY_TIER: readonly (readonly [top: number, gold: number])[] = GOLD_P99_AN_HOUR_BY_TIER.map(([top, gold]) => [top, gold * GOLD_OVER_P99] as const);
/** Real players' 99th percentile of gold an hour at Terror `tier` (0 or null: Normal to Hell, the first band). */
export const goldP99AnHour = (tier: number | null): number => (GOLD_P99_AN_HOUR_BY_TIER.find(([top]) => (tier ?? 0) <= top) ?? GOLD_P99_AN_HOUR_BY_TIER[GOLD_P99_AN_HOUR_BY_TIER.length - 1])[1];
/** The gold an hour a run at Terror `tier` may bank (0 or null: Normal to Hell, the first band). */
export const goldAnHour = (tier: number | null): number => (GOLD_AN_HOUR_BY_TIER.find(([top]) => (tier ?? 0) <= top) ?? GOLD_AN_HOUR_BY_TIER[GOLD_AN_HOUR_BY_TIER.length - 1])[1];
/** And a floor, a share of it in a run's first minute (FIRST_SHARE_LEAST): a short honest run's first finds. */
export const GOLD_FLOOR = 50_000;
/**
 * Items a run may add: a floor, and so many a minute of play. A flood's bound, not a find rate's: every item is held to
 * the online item check and the replays. 20 a minute refused honest Terror tiers (HOR-7457: the fixed Barbarian picked up
 * 27-30 a minute at tier 1, and the bot kills at about 0.37 of live Barbarians' pace, so a live one reaches about 80).
 *
 * 250 since HOR-9721: 100 refused honest Barbarians deep in Terror, each proven by its replay after. The most a
 * proven run found was 176 a minute, and a refused run is cut at the bound, so honest play's top is higher than that.
 * The flag for items near the cap (replayRules.ts FLAGS.gainsShare) reads this bound, so it rose with it. The essences'
 * bound doesn't: it has its own items a minute (itemCheck.ts STRAY_ITEMS_A_MINUTE).
 */
export const ITEMS_FLOOR = 40;
export const ITEMS_A_MINUTE = 250;
/** An act's experience counts only once the run has played this long a begun act. */
export const ACT_MINUTES = 1;

/** The most experience one act of `difficulty` (or Terror tier `tier`) gave in the balance harness (actXp.ts), with its margin. */
export function actXpMost(difficulty: string, tier: number | null): number {
  if (tier !== null) {
    let most = ACT_XP_TIERS[0][1];
    for (const [t, xp] of ACT_XP_TIERS) if (t <= tier) most = xp;
    // Past the last measured tier, the last's (actXp.ts); past tier 100, as many times more as the tier holds monsters
    // more (HOR-8136: rules.ts tierMonsterCount), each a kill's experience.
    return most * ACT_XP_MARGIN * (tierMonsterCount(tier) / tierMonsterCount(tier, false));
  }
  let most = 0;
  for (const [where, xp] of Object.entries(ACT_XP)) if (where.startsWith(`${difficulty}:`)) most = Math.max(most, xp);
  return (most || ACT_XP['hell:5']) * ACT_XP_MARGIN;
}

/** The least share of the floors a run that played at all has (HOR-7484). */
export const FIRST_SHARE_LEAST = 0.25;

/**
 * What a run of `minutes` with `acts` begun may gain in all, at its depth. The floors come with its first minute
 * (HOR-7484): a run of no time had a whole minute's, 50,000 gold and 40 items, run after run; a run that played nothing
 * gains nothing, one that played a few seconds a quarter of a minute's. Past its first minute, as before.
 */
const DIFFICULTY_ORDER = ['normal', 'nightmare', 'hell'];

/**
 * The deepest difficulty a run has reached, for its bound on gains: its ticket's, and one past it for each last boss
 * fallen, as a run goes on past Baal on the same ticket (Game.ts continueRunTo; HOR-7709: bounded by the ticket's,
 * Normal's most an act for Hell's acts, an honest run on past two Baals was refused by Hell's first act).
 */
export function reachedDifficulty(difficulty: string, lastBosses: number): string {
  return DIFFICULTY_ORDER[Math.min(DIFFICULTY_ORDER.length - 1, Math.max(0, DIFFICULTY_ORDER.indexOf(difficulty)) + Math.max(0, lastBosses))];
}

/**
 * How many times more monsters a Terror tier holds than its slow climb (HOR-8136, rules.ts tierMonsterCount): 1 to tier
 * 100, 1.19 at 300, 1.5 at 700. A run killing as fast as the waves come finds that many more gold and items a minute, so
 * the bounds a batch is refused past (runs.ts) grow with it, as an act's experience does (actXpMost).
 */
export const tierCountShare = (tier: number | null) => (tier === null || tier <= 100 ? 1 : tierMonsterCount(tier) / tierMonsterCount(tier, false));

/** The least time a refused run's gains past its replay's are read over (HOR-9072): a few seconds, a pile picked up as it parted. */
export const SOFT_TAIL_LEAST_MINUTES = 5 / 60;
/**
 * How far each of what a hero reaches (runPatch.ts progressOf) may rise in a last boss's fall (HOR-9072): the Terror
 * ladder as a clear moves it (runPatch.ts reachFault: the tier open up to three past, its best and cleared two), any
 * other one step (a difficulty opened, Baal slain, the wings, a Codex). Her level and her build's points rise with her
 * experience, held by it and by the batches' build check: none here. Shards, quests and tomes go by what honest play can
 * do in the acts after the part, bounded by the ticket (`reachMostAfter`).
 */
export const REACH_A_BOSS: Readonly<Record<string, number>> = { open: 3, best: 2, cleared: 2 };
export const REACH_BY_EXPERIENCE: readonly string[] = ['level', 'stats', 'skills'];
/**
 * The most of Cain's quests one act completes on one tier's table (quests.ts QUESTS, HOR-1609): Act I's Search for
 * Cain, its named monsters, its boss at full strength and its boss's least share of damage. A quest done on a harder tier
 * completes every easier tier's version with it, so an act completes up to this many on each tier its ticket counts on.
 */
export const QUESTS_AN_ACT = 4;
/** The quests a tier's table holds (quests.ts QUESTS: N1-N6, M1-M6, H1-H6, T1-T6). */
export const QUESTS_A_TIER = 6;

/**
 * The most `key` may rise after a refused run's replay parted (HOR-9072): `bosses` the last bosses it can have felled,
 * `acts` begun from the act it parted in, at `difficulty` (its ticket's, past each boss its replay saw fall), a Terror
 * tier's ticket when `terror`. A Worldstone Shard lies one at a time, the next alone on any map (shards.ts): one an act.
 * A stolen present comes with Krampus, once a run (krampus.ts): one.
 * Cain's quests: QUESTS_AN_ACT an act on each tier's table the ticket counts on (Normal one, Nightmare two, Hell three, a
 * Terror tier four), never more than those tables hold. Lam Esen's Tomes stand at the difficulty and one past Act II or
 * in Terror (meta.ts tomesAt): one a boss, and one more for an act past Act II.
 */
export function reachMostAfter(key: string, { bosses, acts, difficulty, terror }: { bosses: number; acts: number; difficulty: string; terror: boolean }): number {
  if (key === 'shards') return Math.max(1, acts);
  // Krampus comes once a run, wherever it parted (HOR-9088, krampus.ts): one present.
  if (key === 'presents') return 1;
  if (key === 'quests') {
    const tiers = terror ? 4 : Math.max(0, DIFFICULTY_ORDER.indexOf(difficulty)) + 1;
    return Math.min(QUESTS_A_TIER * tiers, QUESTS_AN_ACT * tiers * Math.max(1, acts));
  }
  if (key === 'tomes') return bosses + 1;
  return (REACH_A_BOSS[key] ?? 1) * bosses;
}

/**
 * The shortest act honest play takes (HOR-9072): a Terror tier's clear at the waves' floor, 2:14 at T100 and 3:02 at
 * T1,000 on the deep tops' heroes (docs/balance/2026-11-27-terror-tier-curve.md), the harness's careers' acts longer.
 */
export const HONEST_ACT_MINUTES = 2;

/**
 * What a refused run may have gained in honest play past what its replay made (HOR-9072, replays.ts judgeSoft), over the
 * `minutes` from the last moment its replay's world and the page's agreed (SOFT_TAIL_LEAST_MINUTES at least) with `acts`
 * begun from the act it parted in, at its depth:
 * gold at real players' 99th percentile an hour at the tier (GOLD_P99_AN_HOUR_BY_TIER; the batches'
 * flood bound is GOLD_OVER_P99 times it), its deep tier's added monsters counted as the batches count them; experience at the
 * richest act the balance harness measured at its depth (actXp.ts, without the ladder's ACT_XP_MARGIN) over the shortest
 * act honest play takes (HONEST_ACT_MINUTES), a quarter of the batches' bound, and never more than its acts
 * give with the margin; and the last bosses it can have felled, one a begun act played ACT_MINUTES. What the replay
 * played before the part is the replay's own: it needs no bound.
 */
export function honestAfter(difficulty: string, tier: number | null, minutes: number, acts: number) {
  const played = Math.max(SOFT_TAIL_LEAST_MINUTES, minutes);
  const begun = Math.max(1, acts);
  const act = actXpMost(difficulty, tier);
  return {
    gold: Math.round(goldP99AnHour(tier) * tierCountShare(tier) * (played / 60)),
    xp: Math.min(act * begun, (act / ACT_XP_MARGIN) * (played / HONEST_ACT_MINUTES)),
    bosses: Math.min(begun, 1 + Math.floor(played / ACT_MINUTES)),
  };
}

/**
 * The tier a run's gold is held to: its ticket's, or the deepest tier `best` any of the account's heroes has cleared
 * where that's deeper, every kind of run. Her gold comes from Gold Find and Sell Price, her gear's and Charsi's ranks,
 * which the account's heroes share through the stash and the bank; a tier's rate is its own players'. So a deep account
 * on a shallow ticket banks at its own depth's, whichever hero plays (rules.ts deepTier).
 * Tools of the Trade first (HOR-8931): always Terror 100, played only past it; an honest deep Terror Barbarian was refused
 * for his sales, and the replay made that gold exactly. Every kind since then (HOR-9217): an honest deep Terror
 * Barbarian was held to Normal to Hell's band on his Nightmare runs, and refused.
 * The account's deepest last (HOR-9725), the played hero's own before: honest new Barbarians on accounts deep in Terror
 * were held to the lowest band and refused.
 */
export const goldTier = (tier: number | null, best: number): number | null => (best > (tier ?? 0) ? best : tier);

/** The most a run may gain over `minutes`; its gold at `goldAt`'s rate (goldTier), its ticket's tier unless said. */
export function gainsMost(difficulty: string, tier: number | null, minutes: number, acts: number, goldAt: number | null = tier) {
  const played = Math.max(0, minutes);
  // A run that played at all has a quarter of a minute's at least: a short honest run's first finds.
  const first = played > 0 ? Math.min(1, Math.max(FIRST_SHARE_LEAST, played)) : 0;
  const share = tierCountShare(tier);
  return {
    // By the minutes played, not a whole one at least (HOR-7771): a run of a few seconds banked a minute's gold, run after run.
    gold: Math.round(GOLD_FLOOR * first + goldAnHour(goldAt) * tierCountShare(goldAt) * (played / 60)),
    xp: played > 0 ? actXpMost(difficulty, tier) * Math.max(1, Math.min(acts, 1 + Math.floor(played / ACT_MINUTES))) : 0,
    items: Math.round(ITEMS_FLOOR * first + ITEMS_A_MINUTE * share * played),
  };
}

// ——— The Pit (HOR-8179) ———
//
// A Terror tier's run (rules.ts pitRun: not the Cow tier, an Uber level or Uber Tristram) finds no item, essence or gold
// before its boss falls (pit.ts pitTier): its potions, keys, quest items and a walking Diablo Clone's Annihilus
// alone. Its boss pays it all as he falls, from the run's seed, so its replay makes it exactly; the batches hold a
// claim to it before any replay (runs.ts): loot, an essence or gold before his fall is refused, and after it no more
// than he pays at the tier.

/** The most one item the boss pays sells for in a run (AUTO SELL): a unique at the deepest price level, its jewels, Charsi's ranks; over 10 times it. */
export const PIT_SALE_MOST = 25_000;
/** An act boss's chest's gold before Gold Find (upgrades.ts openChest: 25 to 50). */
export const PIT_CHEST_GOLD = 50;

/**
 * The most gold a Pit tier's run banks, all of it at and after its boss's fall: his pile (find.ts pitGold) and his
 * chest's, at the most Gold Find a sheet may show (GOLD_FIND_MOST) and the tier's gold, and `items` of his sold.
 */
export function pitGoldMost(tier: number, items: number) {
  const multiplier = 1 + GOLD_FIND_MOST / 100 + clearGoldPaid(tier).tierGold;
  return Math.ceil((pitGold(tier) + PIT_CHEST_GOLD) * multiplier + Math.max(0, items) * PIT_SALE_MOST);
}
