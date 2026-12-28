/**
 * The pacing targets (HOR-447): the pace review's "How we'll know it works" as data
 * (docs/design/2026-10-17-pacing-review.md), for the pacing check (pacing-check.ts, npm run balance:pacing). Later
 * tickets tune the bands here, in one place.
 *
 * ARMS are what the check plays: matrix.ts runs of the 7 classes' smart builds, kiting unless they stand still. TARGETS
 * are what it judges: each reads the runs of its arms and gives one value, or one an act. A value inside its band is a
 * PASS; outside it by no more than `near` (about the measure's noise between two samples of the same code) a WARN; past
 * that, or with nothing to measure, a FAIL. A row is as good as its worst value. Values are judged as they're printed
 * (rounded to their unit), so the verdict never disagrees with the number beside it.
 *
 * Power over threat (P/T, curves.ts actPace) is given against PT_ANCHOR, the raw P/T of fresh Normal's Act I on main at
 * the baseline, so a ticket's numbers read on main's scale: 1 is main's Act I, whatever the ticket did to its own.
 *
 * The bands past Normal are the user's goal of 18 Oct 2026, 20:07 (HOR-1145), as docs/balance/2026-10-18-balance-batch.md
 * ("Goal 2 (18 Oct, 20:07): harder, and AFK-proof") records it:
 *
 *   "The user: players find the game far too easy and most builds can stand still and win. Keep every combat fix; D2's
 *   damage jump back to at least 0.5 / 0.35 (fresh Nightmare / Hell) and in full continued, never lowered to fix a
 *   band. The gate: standing still from a fresh or continued Nightmare or Hell act's start she dies within 1:30, from
 *   Normal's Acts II and V within 3:00. The kiting bot plays worse than a person: its limits are fresh Normal ≤ 40%,
 *   continued ≤ 40%, fresh Nightmare and Hell ≤ 50%. Gearless is reported only (HOR-659)."
 *
 * So the AFK rows are the hard gate (`gate`), and the bot's death rates are limits it must finish runs under, not
 * targets: the bands that said a run was too hard for the bot (deaths over 25-30%, P/T under 1.0 past Normal) are the
 * goal's limits now, or gone where the goal set none (the veteran P/T's floor: the shipped batch's continued Nightmare
 * measured 0.63-0.98, f3, which the goal took). Their other ends stay: a run the bot never dies in (under 10%), or a
 * veteran's P/T over 1.6, is still too easy. Gearless and the naked fresh starts are reported (HOR-659). The bands the
 * goal didn't speak to stay as they were: Normal's pace rows (the pace review, HOR-447), the act bosses' fights
 * (HOR-530) and the Terror tiers' (HOR-836, the spec's §5).
 *
 * The balance gate (HOR-2215, the user's 22 Oct) played the path players take instead, until the balance check
 * (check.ts, HOR-2673, docs/release.md "The balance check") took its place before releases: GATE_ARMS, the career from
 * Normal's Act I to Hell's Baal with her merc, Cain's quests and Charsi's ranks on, the Terror push and standing still
 * in Hell and Terror tier 1 as its heroes, and their rows (GATE_TARGETS), which the pacing check plays with no --arms.
 * Their hard rows are still-hell and still-terror, with the 18 Oct goal's 1:30; the push's band and each class's
 * spread are PUSH_BAND and PUSH_SPREAD. The full check's arms (ARMS) and the twins (the returning player's, Cain's) are out
 * of it, and stay for a ticket that names them with --arms: their rows are judged when they're played.
 *
 * The review's last row, frame time at the field's peak, isn't here: the matrix steps the world with the ticker stopped,
 * so no frame is drawn while it plays, and its Chromes run WebGL on SwiftShader, three at once. tools/perf/longrun.ts
 * (npm run perf:long) measures frames; the check prints the field's busiest act beside the table for it.
 */
import { playedClasses } from './builds.ts';
import { CAREER_SYSTEMS } from './career.ts';
import { actHits, actLife, actPace, bossLevel, buildFull, evolutions, fieldHit, levelAt, levelReached, stood, type CurveRun, type Stood } from './curves.ts';

/** The arms the check plays, by the folder each writes in the check's --out. */
export type ArmId =
  | 'fresh'
  | 'gearless'
  | 'replay'
  | 'continued'
  | 'terror-1'
  | 'terror-4'
  | 'terror-4-worst'
  | 'terror-climb'
  | 'terror-cow'
  | 'afk-1'
  | 'afk-2'
  | 'afk-5'
  | 'afk-hell'
  | 'afk-nightmare'
  | 'afk-fresh-nightmare'
  | 'afk-fresh-hell'
  | 'saved-hero'
  | 'fresh-nightmare'
  | 'fresh-hell'
  | 'fresh-nightmare-naked'
  | 'fresh-hell-naked'
  | 'fresh-hell-endgame'
  | ReturningArmId
  | CainArmId
  | GateArmId;

/** The gate's arms (HOR-2215): the career, and the arms that start as its heroes. */
export type GateArmId = 'career' | 'terror-push' | 'still-hell' | 'still-terror';

/** The returning player's arms (HOR-1318): an arm from act-start checkpoints played with RETURNING_RANKS. */
export type ReturningArmId = 'continued-returning' | 'afk-2-returning' | 'afk-5-returning' | 'afk-nightmare-returning' | 'afk-hell-returning';

/**
 * The rewarded twins (HOR-1638): an arm played again as the veteran with every one of Cain's gifts used (--cain full,
 * cain.ts), each against its pair (CAIN_PAIRS) on the same heroes.
 */
export type CainArmId = 'fresh-cain' | 'continued-cain' | 'terror-1-cain' | 'terror-climb-cain' | 'afk-hell-cain' | 'afk-1-cain' | 'afk-2-cain' | 'afk-5-cain' | 'afk-nightmare-cain';

export interface Arm {
  id: ArmId;
  /** What it plays, as the report says it. */
  what: string;
  /** Runs a class (7 classes). */
  runs: number;
  /** matrix.ts's options for it, past ARM_ARGS, --runs and the check's workers, ports and folders. */
  args: string[];
}

/** Every arm's matrix.ts options: the smart builds of all 7 classes, kiting (the AFK arms stand still on top of it). */
export const ARM_ARGS = ['--builds', 'smart', '--modes', 'kite'];

/** Fresh Normal, as a player who wears what she finds plays it: the reference arm, and --quick's only one. */
const FRESH: Arm = { id: 'fresh', what: 'fresh Normal, kiting, wearing what she finds (--equip)', runs: 3, args: ['--difficulties', 'normal', '--equip'] };

/** How a fresh Nightmare or Hell arm's hero comes in (HOR-483). */
type HardKit = 'replay' | 'naked' | 'endgame';

const KIT_ARGS: Record<HardKit, string[]> = { replay: ['--carry', 'replay'], naked: ['--bare'], endgame: ['--carry', 'endgame'] };
const KIT_WHAT: Record<HardKit, string> = {
  replay: "with a finished Normal's gear and Charsi's ranks (--carry replay)",
  naked: 'naked: no carried gear and no Charsi ranks (--bare)',
  endgame: "with a finished Hell's gear, asking levels in the 60s-80s, and a finished Normal's Charsi ranks (--carry endgame)",
};

/**
 * A fresh Nightmare or Hell run (HOR-483), as a player starts one from the menu: level 1, one skill, kiting, wearing
 * what she finds (--equip), full runs from Act I (no checkpoints of the fresh arm). Three heroes: the returning player
 * (--replay's kit: a finished Normal's gear and Charsi's ranks), a naked one (no gear, no ranks), and one in a finished
 * Hell's gear, which works from its Required Level (HOR-451) and so stays red for most of the run.
 */
const freshHard = (d: 'nightmare' | 'hell', kit: HardKit): Arm => ({
  id: `fresh-${d}${kit === 'replay' ? '' : `-${kit}`}` as ArmId,
  what: `fresh ${d === 'hell' ? 'Hell' : 'Nightmare'} from level 1, kiting, wearing what she finds, ${KIT_WHAT[kit]}`,
  runs: 2,
  args: ['--difficulties', d, '--equip', ...KIT_ARGS[kit]],
});

/**
 * The Terror tiers' affixes the tier arms play (HOR-836, terrorAffixes.ts ids), fixed so every run of an arm meets the
 * same. Decided (the spec's §5 leaves the roll to the harness): a typical roll is one mod every elite takes and one
 * Enchanted, neither of the hardest kinds; the worst case at tier 4 is the two that raise every elite's damage most,
 * Extra Strong and a Might Aura on every unique (its level's +damage is the auras' largest: monsterAuras.ts).
 */
export const TERROR_AFFIXES = { 'terror-1': ['fire'], 'terror-4': ['fast', 'fire'], 'terror-4-worst': ['strong', 'might'], 'terror-cow': ['fire'] } as const;

/**
 * A Terror tier arm (HOR-836): tier `tier` as the hero who killed Hell's Baal in the continued arm's runs (their
 * checkpoints, matrix.ts --terror), 2 runs a class, the act rotating by class and run, until its boss or her death.
 */
const terrorArm = (id: keyof typeof TERROR_AFFIXES, tier: number, what: string): Arm => ({
  id,
  what: `Terror tier ${tier} (${TERROR_AFFIXES[id].join(', ')}) as the continued arm's hero who killed Hell's Baal, the act rotating; ${what}`,
  runs: 2,
  args: ['--difficulties', 'hell', '--equip', '--terror', String(tier), '--affixes', TERROR_AFFIXES[id].join(','), '--minutes', '20', '--timeout', '30'],
});

const CONTINUED: Arm = {
  id: 'continued',
  what: "continued Nightmare and Hell: the fresh arm's Act V, then on past Baal twice (--continue 2)",
  runs: 2,
  args: ['--difficulties', 'normal', '--equip', '--from-act', '5', '--continue', '2', '--minutes', '150', '--timeout', '60'],
};
const AFK_HELL: Arm = {
  id: 'afk-hell',
  what: "the fresh arm's Act V and a continued Nightmare kited, then standing still from Hell's Act I (--afk-from 11)",
  runs: 2,
  args: ['--difficulties', 'normal', '--equip', '--from-act', '5', '--continue', '2', '--minutes', '150', '--afk-from', '11', '--timeout', '60'],
};
const AFK_2: Arm = { id: 'afk-2', what: "standing still from Normal's Act II, from the fresh arm's checkpoints", runs: 2, args: ['--difficulties', 'normal', '--equip', '--afk', '--from-act', '2'] };
const AFK_5: Arm = { id: 'afk-5', what: "standing still from Normal's Act V, from the fresh arm's checkpoints", runs: 2, args: ['--difficulties', 'normal', '--equip', '--afk', '--from-act', '5'] };
const AFK_NIGHTMARE: Arm = {
  id: 'afk-nightmare',
  what: "the fresh arm's Act V kited, then standing still from a continued Nightmare's Act I (--afk-from 6)",
  runs: 2,
  args: ['--difficulties', 'normal', '--equip', '--from-act', '5', '--continue', '1', '--minutes', '60', '--afk-from', '6', '--timeout', '30'],
};

/**
 * A typical returning save's Charsi ranks (HOR-1318), for the returning player's arms: per ware, the median of the 84
 * saves whose report (the REPORT form's ranks line, 16-20 Oct) came from a Hell or Terror run, the players who reach
 * the AFK gate's Hell. Every rank at its maximum and a few past it; of the 164 saves past Normal, 115 have some past
 * a maximum, most 1-5. HOR-980's reporter (Dexterity 10 + 9, Vitality 10 + 8) is a heavy one. A Nightmare save has
 * fewer (its median Strength 3, Vitality 4): this is the gate's harder case. HOR-1269's ten wares, newer than any
 * report, at their maximum: a returning player who has bought them all; and HOR-2544's three for the mercenary the
 * same, which only a run with one reads.
 */
export const RETURNING_RANKS =
  'strength=10,dexterity=10,vitality=10+1,energy=10+1,goldFind=10+1,magicFind=10+3,damageReduced=5+2,replenish=5+1,rerolls=3,skips=3,banishes=3,resurrect=2,' +
  'frw=5,fcr=5,sellPrice=5,potions=5,experience=5,firePierce=5,coldPierce=5,lightningPierce=5,poisonPierce=5,physicalPierce=5,' +
  'mercLife=5,mercResist=5,mercDefense=5';

/**
 * An arm from the fresh arm's act-start checkpoints played again as a returning player (HOR-1318): the same runs with
 * RETURNING_RANKS on the save as each is restored (matrix.ts --ranks), her Resurrects and allowance a run's that began
 * with them. The pacing arms otherwise play a fresh profile's hero, who has bought nothing.
 */
const returning = (arm: Arm): Arm => ({
  id: `${arm.id}-returning` as ReturningArmId,
  what: `${arm.what}, as a returning player with a typical save's Charsi ranks (RETURNING_RANKS)`,
  runs: arm.runs,
  args: [...arm.args, '--ranks', RETURNING_RANKS],
});

/**
 * In the order they're played: the fresh Normal arm first, as the continued and AFK arms start from its act-start
 * checkpoints (matrix.ts --from-act), then the longest runs.
 */
export const ARMS: Arm[] = [
  FRESH,
  CONTINUED,
  // The Terror tiers (HOR-836), from the continued arm's heroes as Hell's Baal fell.
  terrorArm('terror-1', 1, 'a typical roll'),
  terrorArm('terror-4', 4, 'a typical roll'),
  terrorArm('terror-4-worst', 4, 'the worst-case roll'),
  // The Cow tier (HOR-872: the user found it the hardest), tier 1's, its numbers under Act I.
  { ...terrorArm('terror-cow', 1, 'the Cow tier, its numbers under Act I'), args: [...terrorArm('terror-cow', 1, '').args, '--terror-cow'] },
  {
    id: 'terror-climb',
    what: "the Terror climb: tier 1 (fire) as the continued arm's hero, then NEXT TIER into an offer of each tier opened (the game's own affixes) until she dies",
    runs: 1,
    args: ['--difficulties', 'hell', '--equip', '--terror', '1', '--affixes', 'fire', '--climb', '--minutes', '300', '--timeout', '120', '--max-memory', '6144'],
  },
  AFK_HELL,
  {
    id: 'saved-hero',
    what: "the saved hero (HOR-465): the fresh arm's Act V, then the menu's Nightmare start as the hero who beat Baal, and on its Baal Hell's (--saved 2)",
    runs: 2,
    args: ['--difficulties', 'normal', '--equip', '--from-act', '5', '--saved', '2', '--minutes', '150', '--timeout', '60'],
  },
  freshHard('nightmare', 'replay'),
  freshHard('hell', 'replay'),
  freshHard('nightmare', 'naked'),
  freshHard('hell', 'naked'),
  freshHard('hell', 'endgame'),
  { id: 'gearless', what: 'the first run: fresh Normal, kiting, no gear and no Charsi ranks', runs: 3, args: ['--difficulties', 'normal'] },
  { id: 'replay', what: "the returning player: Normal with a finished Normal's gear and Charsi's ranks (--replay)", runs: 2, args: ['--difficulties', 'normal', '--equip', '--replay'] },
  { id: 'afk-1', what: "standing still from Normal's Act I (--afk)", runs: 2, args: ['--difficulties', 'normal', '--equip', '--afk'] },
  AFK_2,
  AFK_5,
  // The balance batch's AFK gate (HOR-446, 18 Oct): standing still from a Nightmare or Hell act's start, fresh or continued.
  AFK_NIGHTMARE,
  { id: 'afk-fresh-nightmare', what: "standing still from a fresh Nightmare's Act I, with a finished Normal's kit (--afk --carry replay)", runs: 2, args: ['--difficulties', 'nightmare', '--equip', '--carry', 'replay', '--afk'] },
  { id: 'afk-fresh-hell', what: "standing still from a fresh Hell's Act I, with a finished Normal's kit (--afk --carry replay)", runs: 2, args: ['--difficulties', 'hell', '--equip', '--carry', 'replay', '--afk'] },
  // The returning player (HOR-1318): the continued arm and the AFK arms from checkpoints, with a typical save's ranks.
  ...[CONTINUED, AFK_HELL, AFK_NIGHTMARE, AFK_2, AFK_5].map(returning),
];

/**
 * The rewarded twins (HOR-1638, docs/design/2026-10-21-cain-challenges.md §11): the veteran with everything, an arm's
 * runs again with --cain full and, where they start from act-start checkpoints, RETURNING_RANKS (the returning player's
 * arm with Cain's gifts on top); a full run or a tier's takes the gifts alone (its hero's ranks are its own). Each twin's
 * pair (CAIN_PAIRS) is the same arm without the gifts, on the same heroes: run by run, the difference is Cain's. They
 * aren't in the full check (ARMS): a ticket that moves the gifts or the threat they answer names them (--arms).
 */
const cainTwin = (arm: Arm, id: CainArmId, pair: ArmId): Arm & { pair: ArmId } => ({
  id,
  what: `${arm.what}, as the veteran with every one of Cain's gifts used (--cain full${arm.args.includes('--from-act') ? ' and RETURNING_RANKS' : ''})`,
  runs: arm.runs,
  args: [...arm.args, ...(arm.args.includes('--from-act') ? ['--ranks', RETURNING_RANKS] : []), '--cain', 'full'],
  pair,
});
const byId = (id: ArmId) => ARMS.find((a) => a.id === id)!;
export const CAIN_ARMS: (Arm & { pair: ArmId })[] = [
  cainTwin(FRESH, 'fresh-cain', 'fresh'),
  cainTwin(CONTINUED, 'continued-cain', 'continued-returning'),
  cainTwin(byId('terror-1'), 'terror-1-cain', 'terror-1'),
  cainTwin(byId('terror-climb'), 'terror-climb-cain', 'terror-climb'),
  cainTwin(AFK_HELL, 'afk-hell-cain', 'afk-hell-returning'),
  cainTwin(byId('afk-1'), 'afk-1-cain', 'afk-1'),
  cainTwin(AFK_2, 'afk-2-cain', 'afk-2-returning'),
  cainTwin(AFK_5, 'afk-5-cain', 'afk-5-returning'),
  cainTwin(AFK_NIGHTMARE, 'afk-nightmare-cain', 'afk-nightmare-returning'),
];
/** Each twin's pair: the arm it's measured against, run by run. */
export const CAIN_PAIRS = Object.fromEntries(CAIN_ARMS.map((a) => [a.id, a.pair])) as Record<CainArmId, ArmId>;

/**
 * The career (HOR-2215, the user's 22 Oct): one kept hero a run, from Normal's Act I to Hell's Baal, as players carry
 * theirs, through the camp between runs: each run's end banks its gold, then Akara, Deckard Cain and his rewards used,
 * a mercenary hired or resurrected (MERC_ROTATION's type for the class and run, the Rogue till his opens), Charsi's
 * cheapest rank while the gold lasts (driver.ts camp), and on by the waypoint's own start: the next difficulty as the
 * hero Baal kept, or after a death the same one again. Its runs count for Cain's quests, earned in play. Up to 240
 * world minutes, and 3 deaths on one difficulty, a run. Its saves as Hell first starts and as Hell's Baal fell are the
 * other gate arms' heroes; a class none of whose runs reached them starts those arms as a god-mode career's hero
 * (`--modes god`, the gate plays one), flagged.
 */
const CAREER: Arm = {
  id: 'career',
  what: "the career: one kept hero from Normal's Act I to Hell's Baal through the camp (merc, Cain's quests, Charsi's ranks), dying and going again as a player does",
  runs: 3,
  args: ['--difficulties', 'normal', '--equip', '--career', '--minutes', '240', '--career-deaths', '3', '--timeout', '100'],
};

/** The gate's arms (HOR-2215), in the order they're played: the career first, as the rest start as its heroes. */
export const GATE_ARMS: Arm[] = [
  CAREER,
  {
    id: 'terror-push',
    what: "the Terror push: the career's hero as Hell's Baal fell takes the tiers' first offer, then NEXT TIER (the camp between, the game's own offers) until she dies, or 120 world minutes",
    runs: 2,
    args: ['--difficulties', 'normal', '--equip', '--from-save', 'terror', '--climb', '--minutes', '120', '--timeout', '60', '--max-memory', '6144'],
  },
  {
    id: 'still-hell',
    what: "standing still from Hell's Act I as the career's hero, Nightmare's Baal behind her (her save as Hell first started)",
    runs: 2,
    args: ['--difficulties', 'normal', '--equip', '--from-save', 'hell', '--afk', '--minutes', '10', '--timeout', '15'],
  },
  {
    id: 'still-terror',
    what: "standing still in Terror tier 1 (the tiers' first offer) as the career's hero as Hell's Baal fell",
    runs: 2,
    args: ['--difficulties', 'normal', '--equip', '--from-save', 'terror', '--afk', '--minutes', '10', '--timeout', '15'],
  },
];

/** Every arm the check knows: the gate's, the arms of the full check before it (HOR-2215: --arms only), then the twins. */
export const ALL_ARMS: Arm[] = [...GATE_ARMS, ...ARMS, ...CAIN_ARMS];

/** --quick: the fresh Normal arm alone, one run a class, for iterating on a ticket. */
export const QUICK: Arm[] = [{ ...FRESH, runs: 1 }];

/** --arms a,b: those arms alone, as the check plays them (HOR-483: `--arms fresh-nightmare,fresh-hell`), in ALL_ARMS's order. */
export function armsNamed(ids: string[]): Arm[] {
  const unknown = ids.filter((id) => !ALL_ARMS.some((a) => a.id === id));
  if (unknown.length) throw new Error(`no such arm: ${unknown.join(', ')} (the arms: ${ALL_ARMS.map((a) => a.id).join(', ')})`);
  return ALL_ARMS.filter((a) => ids.includes(a.id));
}

/**
 * The raw P/T of fresh Normal's Act I (kiting, --equip) that P/T is given against: main's at the baseline (3b4b4f1,
 * BASELINE, 21 runs: 19.15), so main's Act I is 1. HOR-394's numbers (docs/balance/2026-10-17-pacing-today.md) were on
 * hor414's 16.7 (1df05ff): theirs read 0.87 times as much on this scale.
 */
export const PT_ANCHOR = 19.2;

/**
 * The committed baseline the check prints main's values from (its Main column), under the checkout: the check on main
 * 3b4b4f1 (docs/balance/2026-10-17-pacing-baseline.md), 17 Oct, before the balance batch (cbda5741, live since
 * 20261019.1): the check warns that it's 100-odd game merges behind HEAD (HOR-1145). To refresh it: on a clean main,
 * `npm run balance:pacing -- --out tools/harness/reports/baseline/pacing-main-<commit>` (a fresh folder: its runs are
 * stamped with their source, so the check can tell its commit and age), then point this at that folder. PT_ANCHOR is
 * the P/T scale, not the baseline: keep it (the check prints each folder's own Act I against it) unless a ticket
 * re-anchors the scale on purpose.
 */
export const BASELINE = 'tools/harness/reports/baseline/pacing-main-3b4b4f1';

/** A target's band: inside it is a PASS. Either end may be open. */
export interface Band {
  min?: number;
  max?: number;
}

/** How a value prints, and the decimals it's judged at. */
export type Unit = 'level' | 'gap' | 'clock' | 'pt' | 'diff' | 'share' | 'seconds' | 'count' | 'act' | 'lives' | 'kills' | 'times' | 'change';

/** One value of a target: an act's, or the whole measure's; how many runs gave it; what else to say of it. */
export interface Part {
  /** The act (I-V), or '' for a measure's one value. */
  label: string;
  value: number;
  runs: number;
  note?: string;
}

/** The runs of each arm the check played (an arm it didn't play is missing, and the targets reading it are left out). */
export type ArmRuns = Partial<Record<ArmId, CurveRun[]>>;

export interface Target {
  id: string;
  /** What it measures, as the table says it. */
  measure: string;
  /** The arms whose runs it reads: it's judged when every one was played. */
  arms: ArmId[];
  band: Band;
  /** How far outside the band still reads as a WARN, in the value's own units. */
  near: number;
  unit: Unit;
  /** The target in words, where the band alone would read badly. */
  text?: string;
  /**
   * Part of the user's hard gate (18 Oct, 20:07, HOR-1145): standing still from an act's start she dies within its
   * limit. The check lists the gate's rows apart, and --strict fails on them as on any FAIL.
   */
  gate?: true;
  /** Its value or values from the arms' runs, P/T against `anchor`. */
  parts: (runs: ArmRuns, anchor: number) => Part[];
}

const ROMAN = ['I', 'II', 'III', 'IV', 'V'];

/** The median of the values that aren't NaN, Infinity kept (a build that never filled is later than any). */
export function medianOf(values: number[]) {
  const v = values.filter((x) => !Number.isNaN(x)).sort((a, b) => a - b);
  if (!v.length) return NaN;
  const m = v.length >> 1;
  return v.length % 2 ? v[m] : v[m - 1] === v[m] ? v[m] : (v[m - 1] + v[m]) / 2;
}

/** World seconds as m:ss; Infinity as never. */
export function clock(s: number) {
  if (s === Infinity) return 'never';
  if (!Number.isFinite(s)) return '-';
  const t = Math.round(s);
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
}

/** A part of the runs' values: their median, and how many runs gave one. */
function part(label: string, values: number[], note?: string): Part {
  const kept = values.filter((v) => !Number.isNaN(v));
  return { label, value: medianOf(kept), runs: kept.length, ...(note && { note }) };
}

/** One part an act, of run acts `first` to `first + 4` (a continued Nightmare's are 6-10, its Hell's 11-15). */
function byAct(runs: CurveRun[], f: (r: CurveRun, act: number) => number, acts = [1, 2, 3, 4, 5], first = 1): Part[] {
  return acts.map((a) => part(ROMAN[a - 1], runs.map((r) => f(r, first + a - 1))));
}

/** A run's P/T in run act `act` against `anchor`; NaN where it can't be told (no damage taken, no arrivals). */
const ptOf = (anchor: number) => (r: CurveRun, act: number) => {
  const pt = actPace(r, act)?.pt ?? NaN;
  return Number.isFinite(pt) ? pt / anchor : NaN;
};

/** The share of `runs` that `f` holds for, with the count. */
function share(label: string, runs: CurveRun[], f: (r: CurveRun) => boolean): Part {
  const n = runs.filter(f).length;
  return { label, value: runs.length ? n / runs.length : NaN, runs: runs.length, note: `${n} of ${runs.length}` };
}

/** Of the runs that reached the act she stood still from, the share dead within `limit` seconds of its start. */
function deadWithin(label: string, runs: CurveRun[], limit: number): Part {
  const stands = runs.map(stood).filter((s): s is Stood => !!s);
  const dead = stands.filter((s) => s.diedAfter <= limit).length;
  const lived = stands.filter((s) => !s.death).length;
  const note = `${dead} of ${stands.length}, median ${clock(medianOf(stands.map((s) => s.diedAfter)))}${lived ? `, ${lived} stood to the end` : ''}`;
  return { label, value: stands.length ? dead / stands.length : NaN, runs: stands.length, note };
}

/** Melee blows' share of the monsters' damage to her in run act `act`, summed over the runs (pacing.ts --hits). */
function meleeShare(runs: CurveRun[], act: number): Part {
  let melee = 0;
  let total = 0;
  let n = 0;
  for (const r of runs) {
    const h = actHits(r, act);
    if (!h || !(h.total > 0)) continue;
    melee += h.kind.melee ?? 0;
    total += h.total;
    n++;
  }
  return { label: ROMAN[act - 1], value: total > 0 ? melee / total : NaN, runs: n };
}

/** Her runs of an arm, or none (a target is only judged when its arms were played). */
const of = (runs: ArmRuns, arm: ArmId) => runs[arm] ?? [];

/** Her level `t` world seconds into the run, or NaN for a run that had ended by then. */
const levelBy = (r: CurveRun, t: number) => ((r.end?.time ?? Infinity) < t ? NaN : levelAt(r, t));

/** An item worn from the run's first seconds (the carried kit) waited from no later than this. */
const CARRIED_BY = 10;

/**
 * The carried gear's wait for her level (HOR-451's `waited`, HOR-483): each item worn from the run's start, from then
 * to the level-up that switched it on, pooled over the runs. One never on by the run's end counts as later than any;
 * one taken off still waiting is left out. Runs where nothing waited give no items, and with none at all it's 0.
 */
function carriedWait(runs: CurveRun[]): Part {
  const played = runs.filter((r) => r.waited);
  const waits = played.flatMap((r) => r.waited!.filter((w) => w.from <= CARRIED_BY).map((w) => (w.on !== null ? w.on - w.from : w.off !== null ? NaN : Infinity)));
  const never = waits.filter((w) => w === Infinity).length;
  const note = `${waits.filter((w) => !Number.isNaN(w)).length} items in ${played.length} runs${never ? `, ${never} never on` : ''}`;
  return { label: '', value: played.length ? (waits.length ? medianOf(waits) : 0) : NaN, runs: played.length, note };
}

/**
 * The geared veteran's bands (HOR-530, HOR-446's yardstick): Nightmare for a hero with Normal's gear, Hell for one with
 * Nightmare's, hard but beatable. Power over threat in every act, the runs that die, the act bosses' fights.
 *
 * Since the user's 20:07 goal (18 Oct, HOR-1145; above): P/T at most 1.6 (was 1.0-1.6: the goal took the shipped batch's
 * 0.6-0.98), continued and saved heroes' deaths 10-40% (was 10-25%: "continued ≤ 40%"), the fresh Nightmare and Hell
 * returning player's 10-50% (was 10-25%: "fresh Nightmare and Hell ≤ 50%"). The bosses' 30-90 s is HOR-530's still.
 */
const VETERAN_PT: Band = { max: 1.6 };
const VETERAN_DEATHS: Band = { min: 0.1, max: 0.4 };
const FRESH_HARD_DEATHS: Band = { min: 0.1, max: 0.5 };
const VETERAN_BOSS: Band = { min: 30, max: 90 };

/**
 * A continued or saved hero's rows past Normal (HOR-530): P/T and act boss fights in each act of Nightmare (run acts
 * 6-10) and Hell (11-15), and the runs that die. The continued arm keeps its old ids (pt-nightmare, pt-hell); the
 * returning player's (HOR-1318) are the continued arm's with her ranks.
 */
function veteranTargets(arm: 'continued' | 'saved-hero' | 'continued-returning' | 'continued-cain', name: string): Target[] {
  const id = (base: string) => (arm === 'continued' ? base : `${base}-${arm}`);
  return (
    [
      ['nightmare', 'Nightmare', 6],
      ['hell', 'Hell', 11],
    ] as const
  ).flatMap(([d, label, first]): Target[] => [
    { id: id(`pt-${d}`), measure: `${name} ${label}: power over threat, by act`, arms: [arm], band: VETERAN_PT, near: 0.1, unit: 'pt', parts: (runs, anchor) => byAct(of(runs, arm), ptOf(anchor), undefined, first) },
    { id: id(`boss-${d}`), measure: `${name} ${label}: act boss fight, seconds, by act`, arms: [arm], band: VETERAN_BOSS, near: 5, unit: 'seconds', parts: (runs) => byAct(of(runs, arm), (r, act) => actPace(r, act)?.boss ?? NaN, undefined, first) },
  ]).concat([{ id: `deaths-${arm}`, measure: `${name}: runs that die past Normal`, arms: [arm], band: VETERAN_DEATHS, near: 0.05, unit: 'share', parts: (runs) => [share('', of(runs, arm), (r) => r.end?.reason === 'died' && (r.probe?.deaths.at(-1)?.act ?? 0) >= 6)] }]);
}

/**
 * A fresh Nightmare or Hell arm's rows (HOR-483): P/T by act, deaths, her level at 3, 6 and 12 minutes, and (but for the
 * naked arms, which carry nothing) her carried gear's wait.
 */
function freshHardTargets(d: 'nightmare' | 'hell', kit: HardKit): Target[] {
  const arm = `fresh-${d}${kit === 'replay' ? '' : `-${kit}`}` as ArmId;
  const name = `${d === 'hell' ? 'Fresh Hell' : 'Fresh Nightmare'}${kit === 'replay' ? '' : `, ${kit}`}`;
  // The geared veteran's (HOR-530): a hero with a finished Normal's kit finds Nightmare and Hell hard but beatable. The
  // naked start is reported (HOR-659: the 20:07 goal reports gearless runs only); the endgame kit is a fresh Hell run,
  // at its limit, and at most 2.0's P/T as before (its old 0.8 floor was a too-hard bound the goal dropped).
  const veteran = kit === 'replay';
  const naked = kit === 'naked';
  const reported = { band: {}, near: 0, text: 'reported' };
  const rows: Target[] = [
    { id: `pt-${arm}`, measure: `${name}: power over threat, by act`, arms: [arm], ...(naked ? reported : { band: veteran ? VETERAN_PT : { max: 2 }, near: 0.1 }), unit: 'pt', parts: (runs, anchor) => byAct(of(runs, arm), ptOf(anchor)) },
    { id: `deaths-${arm}`, measure: `${name}: runs that die, with gear`, arms: [arm], ...(naked ? reported : { band: FRESH_HARD_DEATHS, near: 0.05 }), unit: 'share', parts: (runs) => [share('', of(runs, arm), (r) => r.end?.reason === 'died')] },
    {
      id: `levels-${arm}`,
      measure: `${name}: her level at 3:00, 6:00 and 12:00 (runs still playing)`,
      arms: [arm],
      band: {},
      near: 0,
      unit: 'level',
      text: 'reported',
      parts: (runs) => [3, 6, 12].map((m) => part(clock(m * 60), of(runs, arm).map((r) => levelBy(r, m * 60)))),
    },
    {
      id: `gear-wait-${arm}`,
      measure: `${name}: her carried gear's wait for her level (median of the items; never on counts as later)`,
      arms: [arm],
      band: { max: 6 * 60 },
      near: 30,
      unit: 'clock',
      text: 'at most 6:00',
      parts: (runs) => [carriedWait(of(runs, arm))],
    },
  ];
  return kit === 'naked' ? rows.filter((t) => !t.id.startsWith('gear-wait')) : rows;
}

/** A tier run's act (1-5), the record's (matrix.ts --terror), or NaN for a run of another arm. */
const tierActOf = (r: CurveRun) => r.terror?.act ?? NaN;

/** One part an act of a tier arm's runs (each played one act: the run act it ended in, as the probe numbers it). */
function byTierAct(runs: CurveRun[], f: (r: CurveRun, act: number) => number): Part[] {
  return [1, 2, 3, 4, 5].map((a) => part(ROMAN[a - 1], runs.filter((r) => tierActOf(r) === a).map((r) => (r.end ? f(r, r.end.act) : NaN))));
}

/**
 * A Terror tier arm's rows (HOR-836, the spec's §5): the runs that die, and by act power over threat, kills a minute
 * and the boss's fight. Tier 1 has the spec's bands (deaths 10-25%, P/T 0.9-1.4); tier 4's are reported, as the spec
 * reads tiers 1-10 as a trend. Kills a minute keep to 200-800 while she lives, and bosses to 30-90 s, at any tier to 7.
 */
function terrorTargets(arm: 'terror-1' | 'terror-4' | 'terror-4-worst' | 'terror-cow', name: string, banded: boolean): Target[] {
  return [
    { id: `deaths-${arm}`, measure: `${name}: runs that die`, arms: [arm], band: banded ? { min: 0.1, max: 0.25 } : {}, near: banded ? 0.05 : 0, unit: 'share', ...(!banded && { text: 'reported' }), parts: (runs) => [share('', of(runs, arm), (r) => r.end?.reason === 'died')] },
    { id: `pt-${arm}`, measure: `${name}: power over threat, by act`, arms: [arm], band: banded ? { min: 0.9, max: 1.4 } : {}, near: banded ? 0.1 : 0, unit: 'pt', ...(!banded && { text: 'reported' }), parts: (runs, anchor) => byTierAct(of(runs, arm), ptOf(anchor)) },
    { id: `kills-${arm}`, measure: `${name}: kills a minute, by act`, arms: [arm], band: { min: 200, max: 800 }, near: 20, unit: 'kills', parts: (runs) => byTierAct(of(runs, arm), (r, act) => actPace(r, act)?.kills ?? NaN) },
    { id: `boss-${arm}`, measure: `${name}: act boss fight, seconds, by act`, arms: [arm], band: VETERAN_BOSS, near: 5, unit: 'seconds', parts: (runs) => byTierAct(of(runs, arm), (r, act) => actPace(r, act)?.boss ?? NaN) },
  ];
}

/** The tier a climb's run reached: the one she died on (or was in at the time limit). */
const tierReached = (r: CurveRun) => r.end?.tier ?? NaN;

/** The 7 classes, as BUILDS lists them: the gate's Terror rows list every one (HOR-2215). */
export const CLASSES = playedClasses();

const DIFFICULTY_ROWS = [
  ['normal', 'Normal'],
  ['nightmare', 'Nightmare'],
  ['hell', 'Hell'],
] as const;

/** A career's runs on difficulty `d` (record.career.attempts). */
const attemptsOn = (r: CurveRun, d: string) => r.career?.attempts.filter((a) => a.difficulty === d) ?? [];
/** Whether a career's Baal fell on `d`. */
const wonOn = (r: CurveRun, d: string) => attemptsOn(r, d).some((a) => a.outcome === 'won');

/**
 * The Terror push's band (HOR-2215): the tier reached, the median of every class's runs. The terror spec's 4-10 (the
 * climb's before it, HOR-836); live's two baselines of 22 Oct read 4 and 6 (docs/balance/2026-10-22-new-gate.md).
 */
export const PUSH_BAND: Band = { min: 4, max: 10 };

/**
 * Each class's spread on the push (HOR-2215): the lowest to the highest tier its 4 runs reached on live's two
 * baselines of 22 Oct (48049c7, build 20261022.1's game), a tier of noise either side (docs/balance/2026-10-22-new-gate.md).
 * Reported, no longer judged (the user, 23 Oct): a class's tier reached is too noisy to judge it by (on 20261023.1 the
 * Necromancer's 4 runs read 17, 4, 14 and 8, so a median of 4 moves about ±7 tiers on the same code, and live failed
 * these spreads).
 */
export const PUSH_SPREAD: Record<string, Band> = {
  sorceress: { min: 1, max: 3 },
  necromancer: { min: 1, max: 17 },
  paladin: { min: 2, max: 6 },
  barbarian: { min: 1, max: 17 },
  amazon: { min: 4, max: 12 },
  assassin: { min: 1, max: 6 },
  druid: { min: 1, max: 18 },
};

/** The tier a push's run reached: the one she died on, or was in when its time ran out. */
const pushTier = (r: CurveRun) => r.end?.tier ?? NaN;

/** The gate's rows (HOR-2215): the career, standing still as its heroes, and their Terror push. */
const GATE_TARGETS: Target[] = [
  {
    id: 'career-reached',
    measure: "Career: the runs whose hero killed each difficulty's Baal",
    arms: ['career'],
    band: {},
    near: 0,
    unit: 'share',
    text: 'reported',
    parts: (runs) => DIFFICULTY_ROWS.map(([d, label]) => share(label, of(runs, 'career'), (r) => wonOn(r, d))),
  },
  {
    id: 'career-minutes',
    measure: "Career: world minutes on each difficulty to its Baal, deaths and second tries in (median of the runs that killed him)",
    arms: ['career'],
    band: {},
    near: 0,
    unit: 'clock',
    text: 'reported',
    parts: (runs) => DIFFICULTY_ROWS.map(([d, label]) => part(label, of(runs, 'career').filter((r) => wonOn(r, d)).map((r) => attemptsOn(r, d).reduce((s, a) => s + a.seconds, 0)))),
  },
  {
    id: 'career-deaths',
    measure: 'Career: deaths on each difficulty, a run (mean of the runs that played it)',
    arms: ['career'],
    band: {},
    near: 0,
    unit: 'lives',
    text: 'reported',
    parts: (runs) =>
      DIFFICULTY_ROWS.map(([d, label]) => {
        const played = of(runs, 'career').filter((r) => attemptsOn(r, d).length);
        const deaths = played.map((r) => attemptsOn(r, d).filter((a) => a.outcome === 'died').length);
        return { label, value: played.length ? deaths.reduce((s, n) => s + n, 0) / played.length : NaN, runs: played.length, note: `${deaths.reduce((s, n) => s + n, 0)} in ${played.length}` };
      }),
  },
  {
    id: 'career-classes',
    measure: "Career: each class's runs that killed Hell's Baal (a class with none starts the push and Terror tier 1 as a god-mode career's hero, flagged)",
    arms: ['career'],
    band: {},
    near: 0,
    unit: 'count',
    text: 'reported',
    parts: (runs) =>
      CLASSES.map((cls) => {
        const own = of(runs, 'career').filter((r) => r.cls === cls);
        const won = own.filter((r) => wonOn(r, 'hell')).length;
        return { label: cls.slice(0, 3), value: own.length ? won : NaN, runs: own.length, note: `of ${own.length}` };
      }),
  },
  {
    // The systems a career must have on (HOR-2215, career.ts CAREER_SYSTEMS): a merc hired, Cain's quests earned, and
    // Charsi's ranks bought. A system a run never turned on is the harness's loss, not the game's.
    id: 'career-systems',
    measure: "Career: the runs with each system on by their end: a mercenary hired, Cain's quests earned, Charsi's ranks bought",
    arms: ['career'],
    band: { min: 0.01 },
    near: 0,
    unit: 'share',
    text: 'some run each',
    parts: (runs) => CAREER_SYSTEMS.map((sys) => share(sys.id, of(runs, 'career'), sys.on)),
  },
  {
    id: 'still-hell',
    gate: true,
    measure: "Standing still from Hell's Act I as the career's hero: dead within 1:30",
    arms: ['still-hell'],
    band: { min: 1 },
    near: 0.15,
    unit: 'share',
    text: 'all',
    parts: (runs) => [deadWithin('', of(runs, 'still-hell'), 90)],
  },
  {
    id: 'still-terror',
    gate: true,
    measure: "Standing still in Terror tier 1 as the career's hero: dead within 1:30",
    arms: ['still-terror'],
    band: { min: 1 },
    near: 0.15,
    unit: 'share',
    text: 'all',
    parts: (runs) => [deadWithin('', of(runs, 'still-terror'), 90)],
  },
  {
    id: 'push-tier',
    measure: 'Terror push: the tier reached, where she died (median of every run; each class beside it)',
    arms: ['terror-push'],
    band: PUSH_BAND,
    near: 1,
    unit: 'level',
    parts: (runs) => {
      const push = of(runs, 'terror-push');
      const by = CLASSES.map((cls) => `${cls.slice(0, 3)} ${textOf('level', medianOf(push.filter((r) => r.cls === cls).map(pushTier)))}`);
      return [part('', push.map(pushTier), by.join(', '))];
    },
  },
  {
    id: 'push-classes',
    measure: "Terror push: each class's tier reached (median of its runs), against its spread on live (targets.ts PUSH_SPREAD)",
    arms: ['terror-push'],
    band: {},
    near: 0,
    unit: 'level',
    text: 'reported; a class outside its spread fails the gate',
    parts: (runs) =>
      CLASSES.map((cls) => {
        const own = of(runs, 'terror-push').filter((r) => r.cls === cls);
        const spread = PUSH_SPREAD[cls];
        const god = own.some((r) => r.fromSave?.notes.some((n) => n.startsWith('GOD-MODE')));
        const notes = [own.map((r) => textOf('level', pushTier(r))).join('/'), spread ? `spread ${spread.min}-${spread.max}` : '', god ? 'GOD-MODE hero' : ''].filter(Boolean);
        return { ...part(cls.slice(0, 3), own.map(pushTier)), note: notes.join('; ') };
      }),
  },
  {
    id: 'push-spread',
    measure: 'Terror push: classes whose median tier is outside their spread on live (reported, not judged)',
    arms: ['terror-push'],
    band: {},
    near: 0,
    unit: 'count',
    text: 'reported',
    parts: (runs) => {
      const outside = CLASSES.filter((cls) => {
        const spread = PUSH_SPREAD[cls];
        const tier = medianOf(of(runs, 'terror-push').filter((r) => r.cls === cls).map(pushTier));
        return spread && Number.isFinite(tier) && judge(rounded('level', tier), spread, 0) !== 'PASS';
      });
      return [{ label: '', value: outside.length, runs: of(runs, 'terror-push').length, note: outside.join(', ') || (Object.keys(PUSH_SPREAD).length ? 'every class within' : 'no spreads set') }];
    },
  },
  {
    id: 'push-minutes',
    measure: 'Terror push: world minutes a tier cleared (median of the tiers), by tier',
    arms: ['terror-push'],
    band: {},
    near: 0,
    unit: 'clock',
    text: 'reported',
    parts: (runs) => {
      const cleared = of(runs, 'terror-push').flatMap((r) => (r.tiers ?? []).filter((t) => t.outcome === 'cleared'));
      return [
        part('all', cleared.map((t) => t.end - t.start)),
        ...TIER_BUCKETS.map(([label, lo, hi]) => part(label, cleared.filter((t) => t.tier >= lo && t.tier <= hi).map((t) => t.end - t.start))),
      ].filter((p) => p.runs);
    },
  },
  {
    id: 'push-deaths',
    measure: 'Terror push: the runs that died, by the tier they died on',
    arms: ['terror-push'],
    band: {},
    near: 0,
    unit: 'count',
    text: 'reported',
    parts: (runs) => {
      const died = of(runs, 'terror-push').filter((r) => r.end?.reason === 'died');
      return TIER_BUCKETS.map(([label, lo, hi]) => ({ label, value: died.filter((r) => pushTier(r) >= lo && pushTier(r) <= hi).length, runs: died.length }));
    },
  },
  {
    id: 'push-kills',
    measure: 'Terror push: kills a minute over its tiers',
    arms: ['terror-push'],
    band: { min: 200, max: 800 },
    near: 20,
    unit: 'kills',
    parts: (runs) => [part('', of(runs, 'terror-push').map(tierKills))],
  },
];

/** The push's tiers in fives (the rows of its deaths and minutes). */
const TIER_BUCKETS = [
  ['1-5', 1, 5],
  ['6-10', 6, 10],
  ['11-15', 11, 15],
  ['16-20', 16, 20],
  ['21+', 21, Infinity],
] as const;

/** A climb's kills a minute over the tiers it played (NaN under half a minute). */
function tierKills(r: CurveRun) {
  const tiers = r.tiers ?? [];
  const minutes = tiers.reduce((m, t) => m + (t.end - t.start) / 60, 0);
  return minutes > 0.5 ? tiers.reduce((k, t) => k + t.kills, 0) / minutes : NaN;
}

export const TARGETS: Target[] = [
  ...GATE_TARGETS,
  {
    id: 'andariel',
    measure: 'Level at Andariel, as she arrives',
    arms: ['fresh'],
    band: { min: 18, max: 22 },
    near: 1,
    unit: 'level',
    parts: (runs) => [part('', of(runs, 'fresh').map((r) => bossLevel(r, 1)))],
  },
  {
    id: 'baal',
    measure: 'Level at Baal, as he arrives',
    arms: ['fresh'],
    band: { min: 45, max: 52 },
    near: 1,
    unit: 'level',
    parts: (runs) => [part('', of(runs, 'fresh').map((r) => bossLevel(r, 5)))],
  },
  {
    id: 'over-field',
    // Over the act's minutes, not as it ends: Act V ends on Baal's Throne, whose waves swing its last minute (curves.ts).
    measure: "Her level minus her monsters', each act's median minute",
    arms: ['fresh'],
    band: { max: 8 },
    near: 1,
    unit: 'gap',
    parts: (runs) => byAct(of(runs, 'fresh'), (r, act) => actLife(r, act)?.midGap ?? NaN),
  },
  {
    id: 'level-10',
    measure: 'Level 10 at',
    arms: ['fresh'],
    band: { min: 90, max: 180 },
    near: 10,
    unit: 'clock',
    parts: (runs) => [part('', of(runs, 'fresh').map((r) => levelReached(r, 10)))],
  },
  {
    id: 'build-full',
    measure: 'The build full (median; killing Baal without it counts as later)',
    arms: ['fresh'],
    band: { min: 26 * 60, max: 33 * 60 },
    near: 90,
    unit: 'clock',
    parts: (runs) => {
      const fresh = of(runs, 'fresh');
      const filled = fresh.filter((r) => Number.isFinite(buildFull(r))).length;
      return [part('', fresh.map(buildFull), `${filled} of ${fresh.length} filled`)];
    },
  },
  {
    id: 'first-evolution',
    measure: 'The first evolution (a run without one counts as later)',
    arms: ['fresh'],
    band: { min: 10 * 60 },
    near: 30,
    unit: 'clock',
    text: 'from 10:00',
    parts: (runs) =>
      [part('', of(runs, 'fresh').map((r) => {
        const e = evolutions(r);
        return e === null ? NaN : e.length ? e[0].t : Infinity;
      }))],
  },
  {
    id: 'last-evolution',
    measure: "The last evolution's act",
    arms: ['fresh'],
    band: { min: 4 },
    near: 0,
    unit: 'act',
    text: 'Act IV or later',
    parts: (runs) =>
      [part('', of(runs, 'fresh').map((r) => {
        const e = evolutions(r);
        return e?.length ? e[e.length - 1].act : NaN;
      }))],
  },
  {
    id: 'pt-fresh',
    measure: 'Power over threat, by act',
    arms: ['fresh'],
    band: { min: 0.8, max: 2 },
    near: 0.1,
    unit: 'pt',
    parts: (runs, anchor) => byAct(of(runs, 'fresh'), ptOf(anchor)),
  },
  {
    id: 'pt-gearless',
    measure: 'Power over threat without gear, by act',
    arms: ['gearless'],
    // Reported (the 20:07 goal, HOR-659); it was 0.7-1.6.
    band: {},
    near: 0,
    unit: 'pt',
    text: 'reported',
    parts: (runs, anchor) => byAct(of(runs, 'gearless'), ptOf(anchor)),
  },
  {
    id: 'lives',
    measure: 'Lives lost a minute, Acts II-V',
    arms: ['fresh'],
    band: { min: 0.15, max: 0.4 },
    near: 0.02,
    unit: 'lives',
    parts: (runs) => byAct(of(runs, 'fresh'), (r, act) => actPace(r, act)?.lives ?? NaN, [2, 3, 4, 5]),
  },
  {
    id: 'deaths',
    measure: 'Runs that die, with gear',
    arms: ['fresh'],
    // The 20:07 goal's "fresh Normal ≤ 40%" (it was 10-30%).
    band: { min: 0.1, max: 0.4 },
    near: 0.05,
    unit: 'share',
    parts: (runs) => [share('', of(runs, 'fresh'), (r) => r.end?.reason === 'died')],
  },
  {
    id: 'deaths-gearless',
    measure: 'Runs that die, without gear',
    arms: ['gearless'],
    // Reported (the 20:07 goal: "Gearless is reported only (HOR-659)"); it was 30-50%.
    band: {},
    near: 0,
    unit: 'share',
    text: 'reported',
    parts: (runs) => [share('', of(runs, 'gearless'), (r) => r.end?.reason === 'died')],
  },
  {
    id: 'early-deaths',
    measure: 'Deaths in the first 3 minutes, with gear and without (when played)',
    arms: ['fresh'],
    band: { max: 0 },
    near: 0,
    unit: 'count',
    text: 'none',
    parts: (runs) => {
      const all = [...of(runs, 'fresh'), ...of(runs, 'gearless')];
      const early = all.filter((r) => (r.probe?.deaths ?? []).some((d) => d.t < 180)).length;
      return [{ label: '', value: all.length ? early : NaN, runs: all.length, note: `of ${all.length} runs` }];
    },
  },
  {
    id: 'afk-start',
    measure: "Standing still from Act I's start: seconds to her death (median)",
    arms: ['afk-1'],
    band: { min: 60 },
    near: 5,
    unit: 'seconds',
    parts: (runs) => {
      const stands = of(runs, 'afk-1').map(stood).filter((s): s is Stood => !!s);
      const lived = stands.filter((s) => !s.death).length;
      return [part('', stands.map((s) => s.diedAfter), `${stands.filter((s) => s.diedAfter > 60).length} of ${stands.length} past 60 s${lived ? `, ${lived} stood to the end` : ''}`)];
    },
  },
  {
    id: 'afk-normal',
    gate: true,
    measure: "Standing still from Normal's Acts II and V: dead within 3:00",
    arms: ['afk-2', 'afk-5'],
    band: { min: 1 },
    near: 0.15,
    unit: 'share',
    text: 'all',
    parts: (runs) => [deadWithin('II', of(runs, 'afk-2'), 180), deadWithin('V', of(runs, 'afk-5'), 180)],
  },
  {
    id: 'afk-hell',
    gate: true,
    measure: "Standing still from a continued Hell's Act I: dead within 1:30",
    arms: ['afk-hell'],
    band: { min: 1 },
    near: 0.15,
    unit: 'share',
    text: 'all',
    parts: (runs) => [deadWithin('', of(runs, 'afk-hell'), 90)],
  },
  {
    id: 'afk-hard',
    gate: true,
    measure: "Standing still from a fresh or continued Nightmare's or a fresh Hell's Act I: dead within 1:30",
    arms: ['afk-nightmare', 'afk-fresh-nightmare', 'afk-fresh-hell'],
    band: { min: 1 },
    near: 0.15,
    unit: 'share',
    text: 'all',
    parts: (runs) => [deadWithin('NM', of(runs, 'afk-nightmare'), 90), deadWithin('fresh NM', of(runs, 'afk-fresh-nightmare'), 90), deadWithin('fresh Hell', of(runs, 'afk-fresh-hell'), 90)],
  },
  {
    // HOR-1318: the gate's own limits for the players who stand still with Charsi's ranks bought (RETURNING_RANKS).
    id: 'afk-returning',
    gate: true,
    measure: "A returning player standing still: dead within 3:00 from Normal's Acts II and V, within 1:30 from a continued Nightmare's and Hell's Act I",
    arms: ['afk-2-returning', 'afk-5-returning', 'afk-nightmare-returning', 'afk-hell-returning'],
    band: { min: 1 },
    near: 0.15,
    unit: 'share',
    text: 'all',
    parts: (runs) => [
      deadWithin('II', of(runs, 'afk-2-returning'), 180),
      deadWithin('V', of(runs, 'afk-5-returning'), 180),
      deadWithin('NM', of(runs, 'afk-nightmare-returning'), 90),
      deadWithin('Hell', of(runs, 'afk-hell-returning'), 90),
    ],
  },
  {
    // HOR-1638: the returning player's limits for the veteran who has used every one of Cain's gifts as well.
    id: 'afk-cain',
    gate: true,
    measure: "The veteran with Cain's gifts standing still: dead within 3:00 from Normal's Acts II and V, within 1:30 from a continued Nightmare's and Hell's Act I",
    arms: ['afk-2-cain', 'afk-5-cain', 'afk-nightmare-cain', 'afk-hell-cain'],
    band: { min: 1 },
    near: 0.15,
    unit: 'share',
    text: 'all',
    parts: (runs) => [
      deadWithin('II', of(runs, 'afk-2-cain'), 180),
      deadWithin('V', of(runs, 'afk-5-cain'), 180),
      deadWithin('NM', of(runs, 'afk-nightmare-cain'), 90),
      deadWithin('Hell', of(runs, 'afk-hell-cain'), 90),
    ],
  },
  {
    id: 'melee',
    measure: "Melee's share of the damage she takes, by act",
    arms: ['fresh'],
    band: { min: 0.25, max: 0.5 },
    near: 0.03,
    unit: 'share',
    parts: (runs) => [1, 2, 3, 4, 5].map((act) => meleeShare(of(runs, 'fresh'), act)),
  },
  {
    id: 'hit-growth',
    measure: "The field's hit, Act I to Act V",
    arms: ['fresh'],
    band: { min: 3 },
    near: 0.2,
    unit: 'times',
    text: '×3 or more',
    parts: (runs) => {
      const fresh = of(runs, 'fresh');
      const first = medianOf(fresh.map((r) => fieldHit(r, 1)));
      const last = medianOf(fresh.map((r) => fieldHit(r, 5)));
      const n = fresh.filter((r) => Number.isFinite(fieldHit(r, 1)) && Number.isFinite(fieldHit(r, 5))).length;
      return [{ label: '', value: last / first, runs: n, note: `${Math.round(first)} → ${Math.round(last)}` }];
    },
  },
  {
    id: 'kills',
    measure: 'Kills a minute, by act',
    arms: ['fresh'],
    band: { min: 200, max: 800 },
    near: 20,
    unit: 'kills',
    parts: (runs) => byAct(of(runs, 'fresh'), (r, act) => actPace(r, act)?.kills ?? NaN),
  },
  {
    id: 'boss',
    measure: 'Act boss fight, seconds, by act',
    arms: ['fresh'],
    band: { min: 30, max: 90 },
    near: 5,
    unit: 'seconds',
    parts: (runs) => byAct(of(runs, 'fresh'), (r, act) => actPace(r, act)?.boss ?? NaN),
  },
  ...veteranTargets('continued', 'Continued'),
  ...veteranTargets('saved-hero', 'Saved hero'),
  ...veteranTargets('continued-returning', 'Returning player, continued'),
  // HOR-1638: the veteran with every one of Cain's gifts, continued (the design's §11: P/T at most 1.6).
  ...veteranTargets('continued-cain', "Cain's rewarded veteran, continued"),
  {
    id: 'terror-hero',
    measure: "Continued: her level as Hell's Baal fell, the Terror tiers' hero (median)",
    arms: ['continued'],
    band: {},
    near: 0,
    unit: 'level',
    text: 'reported',
    parts: (runs) => {
      const kept = of(runs, 'continued').filter((r) => r.terrorHero);
      return [part('', kept.map((r) => r.terrorHero!.level), `${kept.length} of ${of(runs, 'continued').length} runs killed him`)];
    },
  },
  ...terrorTargets('terror-1', 'Terror 1, typical', true),
  ...terrorTargets('terror-4', 'Terror 4, typical', false),
  ...terrorTargets('terror-4-worst', 'Terror 4, worst case', false),
  ...terrorTargets('terror-cow', 'Terror 1, the Cow tier', true),
  {
    id: 'climb-tier',
    measure: 'Terror climb: the tier reached, where she died (median)',
    arms: ['terror-climb'],
    band: { min: 4, max: 10 },
    near: 1,
    unit: 'level',
    text: 'tiers 4-10',
    parts: (runs) => {
      const climb = of(runs, 'terror-climb');
      return [part('', climb.map(tierReached), climb.map((r) => `${r.cls.slice(0, 3)} ${textOf('level', tierReached(r))}`).join(', '))];
    },
  },
  {
    // HOR-1638: the rewarded climb keeps to the climb's band (the design's §11).
    id: 'climb-tier-cain',
    measure: "Terror climb with Cain's gifts: the tier reached, where she died (median)",
    arms: ['terror-climb-cain'],
    band: { min: 4, max: 10 },
    near: 1,
    unit: 'level',
    text: 'tiers 4-10',
    parts: (runs) => {
      const climb = of(runs, 'terror-climb-cain');
      return [part('', climb.map(tierReached), climb.map((r) => `${r.cls.slice(0, 3)} ${textOf('level', tierReached(r))}`).join(', '))];
    },
  },
  {
    id: 'climb-kills',
    measure: 'Terror climb: kills a minute over its tiers',
    arms: ['terror-climb'],
    band: { min: 200, max: 800 },
    near: 20,
    unit: 'kills',
    parts: (runs) => [part('', of(runs, 'terror-climb').map(tierKills))],
  },
  {
    id: 'first-act-hardest',
    measure: "Continued: each difficulty's first act its hardest (its P/T less the lowest of Acts II-V)",
    arms: ['continued'],
    band: { max: 0 },
    near: 0.1,
    unit: 'diff',
    text: 'at most 0: Act I the lowest',
    parts: (runs, anchor) =>
      (
        [
          ['Nightmare', 6],
          ['Hell', 11],
        ] as const
      ).map(([label, first]) => {
        const acts = byAct(of(runs, 'continued'), ptOf(anchor), undefined, first);
        const rest = acts.slice(1).filter((a) => Number.isFinite(a.value));
        const lowest = rest.reduce((low, a) => (a.value < low.value ? a : low), rest[0] ?? { label: '-', value: NaN, runs: 0 });
        return { label, value: acts[0].value - lowest.value, runs: acts[0].runs, note: `I ${textOf('pt', acts[0].value)}, ${lowest.label} ${textOf('pt', lowest.value)}` };
      }),
  },
  {
    id: 'replay',
    measure: "The returning player's power over threat against a fresh hero's, by act",
    arms: ['replay', 'fresh'],
    band: { min: -0.25, max: 0.25 },
    near: 0.05,
    unit: 'change',
    text: 'within 25%',
    parts: (runs, anchor) => {
      const fresh = byAct(of(runs, 'fresh'), ptOf(anchor));
      return byAct(of(runs, 'replay'), ptOf(anchor)).map((back, i) => ({ ...back, value: back.value / fresh[i].value - 1 }));
    },
  },
  ...freshHardTargets('nightmare', 'replay'),
  ...freshHardTargets('hell', 'replay'),
  ...freshHardTargets('nightmare', 'naked'),
  ...freshHardTargets('hell', 'naked'),
  ...freshHardTargets('hell', 'endgame'),
];

const UNITS: Record<Unit, { digits: number; text: (v: number) => string }> = {
  level: { digits: 0, text: (v) => String(v) },
  gap: { digits: 0, text: (v) => (v > 0 ? `+${v}` : String(v)) },
  clock: { digits: 0, text: clock },
  pt: { digits: 2, text: (v) => v.toFixed(2) },
  diff: { digits: 2, text: (v) => `${v > 0 ? '+' : ''}${v.toFixed(2)}` },
  share: { digits: 2, text: (v) => `${Math.round(v * 100)}%` },
  seconds: { digits: 0, text: (v) => (v === Infinity ? 'never' : `${v} s`) },
  count: { digits: 0, text: (v) => String(v) },
  act: { digits: 0, text: (v) => `Act ${ROMAN[v - 1] ?? v}` },
  lives: { digits: 2, text: (v) => v.toFixed(2) },
  kills: { digits: 0, text: (v) => String(v) },
  times: { digits: 1, text: (v) => `×${v.toFixed(1)}` },
  change: { digits: 2, text: (v) => `${v > 0 ? '+' : ''}${Math.round(v * 100)}%` },
};

/** `v` as it prints in `unit`: rounded to its decimals (Infinity and NaN as they are). */
export function rounded(unit: Unit, v: number) {
  if (!Number.isFinite(v)) return v;
  const f = 10 ** UNITS[unit].digits;
  return Math.round(v * f) / f + 0;
}

/** `v` in `unit`'s words: '1:29', '+18', '0.85', '14%', 'Act IV', or '-' for nothing measured. */
export function textOf(unit: Unit, v: number) {
  return Number.isNaN(v) ? '-' : UNITS[unit].text(v);
}

export type Verdict = 'PASS' | 'WARN' | 'FAIL';

/** A value against its band: inside, a PASS; outside by `near` or less, a WARN; past that, or NaN, a FAIL. */
export function judge(value: number, band: Band, near: number): Verdict {
  if (Number.isNaN(value)) return 'FAIL';
  const off = Math.max(0, band.min !== undefined ? band.min - value : 0, band.max !== undefined ? value - band.max : 0);
  return off === 0 ? 'PASS' : off <= near + 1e-9 ? 'WARN' : 'FAIL';
}

/** The band in words: '18-22', 'at most +8', 'at least 3:00', or the target's own text. */
export function bandText(t: Target) {
  if (t.text) return t.text;
  // P/T as the review writes it (0.8-2.0); seconds once for both ends.
  const f = (v: number) => (t.unit === 'pt' ? v.toFixed(Number.isInteger(v * 10) ? 1 : 2) : t.unit === 'seconds' ? String(v) : textOf(t.unit, v));
  const s = t.unit === 'seconds' ? ' s' : '';
  const { min, max } = t.band;
  if (min !== undefined && max !== undefined) return `${f(min)}-${f(max)}${s}`;
  return max !== undefined ? `at most ${f(max)}${s}` : min !== undefined ? `at least ${f(min)}${s}` : 'any';
}

const RANK: Record<Verdict, number> = { PASS: 0, WARN: 1, FAIL: 2 };

/** A part as judged: its value rounded as it prints, the words for it, and its verdict. */
export type JudgedPart = Part & { text: string; verdict: Verdict };

/** A target as judged: its parts, its verdict (its worst part's), its value and its band in words. */
export interface Judged {
  target: Target;
  parts: JudgedPart[];
  verdict: Verdict;
  /** Its value or values as the table prints them: an act's that isn't a PASS in bold. */
  value: string;
  band: string;
  /** How many runs of its first arm it read. */
  runs: number;
}

/** Each target whose arms were played (`runs`), judged; P/T against `anchor`. */
export function evaluate(runs: ArmRuns, anchor = PT_ANCHOR, targets = TARGETS): Judged[] {
  return targets
    .filter((t) => t.arms.every((arm) => runs[arm]))
    .map((t) => {
      const parts = t.parts(runs, anchor).map((p) => {
        const value = rounded(t.unit, p.value);
        return { ...p, value, text: textOf(t.unit, value), verdict: judge(value, t.band, t.near) };
      });
      const verdict = parts.reduce<Verdict>((worst, p) => (RANK[p.verdict] > RANK[worst] ? p.verdict : worst), parts.length ? 'PASS' : 'FAIL');
      const value = parts
        .map((p) => {
          const words = `${p.label ? `${p.label} ` : ''}${p.text}${p.note ? ` (${p.note})` : ''}`;
          return parts.length > 1 && p.verdict !== 'PASS' ? `**${words}**` : words;
        })
        .join(', ');
      return { target: t, parts, verdict, value, band: bandText(t), runs: of(runs, t.arms[0]).length };
    });
}

/**
 * The check's table in Markdown: each target judged, with main's value beside it (`main`, the baseline's judged the
 * same way) when there is one.
 */
export function table(judged: Judged[], main?: Judged[]) {
  const mainOf = new Map((main ?? []).map((j) => [j.target.id, j]));
  const lines = [
    `| Measure | Arm | Runs | Now |${main ? ' Main |' : ''} Target | Verdict |`,
    `|---|---|---|---|${main ? '---|' : ''}---|---|`,
  ];
  for (const j of judged) {
    const m = mainOf.get(j.target.id);
    lines.push(`| ${j.target.measure} | ${j.target.arms.join(', ')} | ${j.runs} | ${j.value} |${main ? ` ${m ? `${m.value.replace(/\*\*/g, '')} (${m.verdict})` : '-'} |` : ''} ${j.band} | ${j.verdict} |`);
  }
  return lines.join('\n');
}
