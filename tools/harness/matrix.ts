/**
 * The balance matrix (HOR-193): runs of every class × build × difficulty × mode (kite, god), several at once, with the
 * balance probe on (?probe, src/game/balanceProbe.ts). Each run plays as kite.ts's do (driver.ts), picking its cards by
 * the build's plan (builds.ts, picker.ts), and is written as JSON to
 * tools/harness/reports/<date>/<class>-<build>-<difficulty>-<mode>-<n>.json (gitignored). A matrix run again picks up
 * where it stopped: runs already written on this source are kept, errored ones are played again. report.ts makes the
 * report of them.
 *
 * Each run's record names the source it was played on (`source`: the commit, checkpoints.ts's hero and world hashes,
 * uncommitted changes, when; HOR-1145). A run already written is kept only when it was played on the source checked out
 * now (provenance.ts reuseOf): the same hashes, and the same commit or one with no change to src or tools/harness since.
 * Any other is played again, as one written before the stamp was. --reuse-stale keeps them all the same, and says so
 * at the start, in matrix.json and in the pacing check. (19 Oct: a re-run on 537db5a9 into a folder played on 105c3f7
 * played nothing, and the check judged the batch against the 18 Oct code.)
 *
 * Where a run plays (HOR-515): by default in Node, the game's own modules stepped with nothing drawn (headless/worker.ts,
 * boot.ts), a worker process playing several runs one after another. --browser plays each in its own headless Chrome
 * instead, as before. Both go through job.ts's playJob and write the same record: seeded and pinned (--seed N
 * --pin-math), the same to the bit, which headless/parity.ts checks. In Node a run takes a core and up to ~1.5 GB and
 * no browser, so --workers defaults to the cores (as memory allows, 2 GB a worker) where Chrome's is a quarter of them.
 *
 * Usage:
 *   node tools/harness/matrix.ts [--classes sorceress,paladin] [--builds all|smart|blizzard,...] [--modes kite,god]
 *     [--difficulties normal] [--runs 2] [--minutes 60] [--workers N] [--out dir] [--timeout 25] [--max-load 16]
 *     [--max-memory 4096] [--runs-per-process 8] [--browser [--url http://localhost:5354/] [--port-from 16600]]
 *     [--reuse-stale]
 *     [--mana [--mana-cost 0.25] [--mana-regen 1] [--mana-throttle 0.1]] [--mana-kit fcr|stacked]
 *   --builds takes a class's build alone as class:id (necromancer:summon, not the Druid's summon too): the builds
 *   axis's (axis.ts)
 *   --timeout N: a run in which nothing moves for N real minutes (its world clock, state, tiers, camps, career runs and
 *   picks: job.ts) is given up as stuck, and one past STUCK_CAP × N all the same; a worker that stops its heartbeat
 *   for N is killed. Until 22 Oct it was N in all, which a long climb on a busy machine passed while still climbing.
 *   node tools/harness/matrix.ts --quick   (npm run balance:quick: 7 classes × smart × Normal kite, 3 runs each of 12
 *                                           minutes, then the report's check: it fails if a class leaves the band in an
 *                                           act or a run errors)
 * In Node: --max-memory is a run's heap cap in MB (past it the run errors and the matrix goes on), and
 * --runs-per-process the runs a worker's process plays before another is forked (its first loads the game's modules,
 * 5-7 s; the rest evaluate them again in well under a second). --headless, the default, is accepted and changes nothing.
 * With --browser it starts its own Vite on --url's port if nothing answers there, and stops it after; each worker's
 * Chrome takes its own debugging port from --port-from's thousand (16600-17599). Two matrices at once (another
 * worktree's) need ranges of their own: each takes the first port nothing answers on, and both can take the same one
 * between runs, driving one browser (HOR-205). A new run waits while the 1-minute load average is over --max-load.
 *
 * Act-start checkpoints (HOR-216, checkpoints.ts, src/game/checkpoint.ts): every full run saves the run as each act
 * begins to tools/harness/reports/checkpoints/<commit>/<class>-<build>-<mode>-<difficulty>-act<N>-run<i>.json.
 *   --from-act N   starts each run at Act N from its checkpoint (run i's, else another run's of the same class, build,
 *                  mode and difficulty), the hero, build and belt restored and the act entered as its portal enters it,
 *                  and plays on from there. A combination with no checkpoint says so and plays a full run instead,
 *                  saving checkpoints as it goes; its record says so (`missingCheckpoint`), and the pacing check leaves
 *                  it out of its arm (HOR-1145: a continued run from Act I that died in Normal counted as one that lived
 *                  through Nightmare). Checkpoints from older code are used with a warning: from an older
 *                  hero side (classes, skills, builds) they're stale for class changes, fine for monster/act ones.
 *                  The runs' files end in -from<N>; the report shows the act each started at.
 *   --to-act N     stops each run as it leaves Act N through its portal: with --from-act N, an Act N-only check.
 *   --fresh        ignores the checkpoints there are: full runs, saving new ones.
 *   --checkpoints  the folder to load them from (default: this checkout's reports/checkpoints, then the main checkout's),
 *                  or one commit's folder of it (reports/checkpoints/<commit>), to start every run from that commit's
 *                  heroes: the paired batch gate's (docs/release.md).
 *   --cow          the Secret Cow Level (HOR-375, ?cow): the cow portal opens where Griswold falls (Act I, 4:45)
 *                  whether or not the hero carries Wirt's Leg, and she walks in as it opens. The farm's visit is in
 *                  the record's `farms`; the run goes on in Act I after it. Its files end in -cow.
 *   --continue N   goes on past Baal N times (HOR-375): CONTINUE TO NIGHTMARE, then Hell, the same run, with its
 *                  +2/+2 slots. Its acts on a continued difficulty are numbered on: Nightmare's Act I is act 6,
 *                  Hell's act 11. Its files end in -cont<N>. With --from-act 5 it starts from Normal's Act V.
 *   --saved N      goes on past Baal N times as HOR-465's saved hero (HOR-530): END THE RUN at Baal's screen, then the
 *                  menu's start of the next difficulty, the hero as Baal fell with Charsi's Resurrects again. Acts are
 *                  numbered as --continue's. Its files end in -saved<N>.
 * --minutes stays world time from the run's start (Act I's), so a run from Act IV stops where a full one would.
 *
 * Nightmare and Hell (HOR-178): a run on them starts as a class that has finished the difficulty below would start it
 * (?carry, src/game/carryOver.ts): at level 1, as every run does, but with that difficulty's gear worn and Charsi's
 * ranks bought. --bare plays them on a fresh profile instead, and --carry modest (HOR-271) with a typical player's kit
 * (carryOver.ts MODEST: magic gear, three slots empty, fewer ranks); its checkpoints are kept as <build>+modest's.
 * --carry replay (HOR-483) plays them with the returning player's kit (--replay's: a finished Normal's gear and Charsi's
 * ranks) on either, as the pacing check's fresh Nightmare and Hell arms do; kept as <build>+replay's. --carry
 * endgame a finished Hell's gear (carryOver.ts ENDGAME) with a finished Normal's ranks.
 *
 * --afk (the pacing review, HOR-394): she stands still from the first act she plays (Act I, or --from-act's), as an
 * idle player does: no steering, no drinking from the belt, no walk into the act's portal, which takes her once its
 * wait runs out (driver.ts afkFrom). Her cards are still picked by the build's plan. --afk-from N stands her still from
 * the run's act N on instead (6 for a continued Nightmare's Act I, 11 its Hell's, as the record numbers them), so a run
 * from Normal's Act V checkpoints can kite to Baal and stand in the next difficulty. Its files end in -afk or -afk<N>;
 * it loads the checkpoints a kiting run saved and saves none of its own.
 *
 * --equip (HOR-282): the hero wears what she finds. Every 5 s of world time, and as each act begins, she puts on the
 * carried item that most raises her worn set's worth, by tools/loot-ladder.ts's weights (attack-only stats left out for
 * a caster build: gear.ts), with the game's own equip, and drops the rest at her feet (driver.ts). Off by default: a run
 * without it never equips anything, so it plays a gearless hero on Normal. Its files end in -equip, its checkpoints are
 * kept apart (build <build>+equip) and the report gives its rows their own line, with the worth she wore at each act's
 * start (Gear I-V). Each run's record has `gear` (what she wore at each act's start: base, rarity, key stats, worth),
 * `equips` (each swap), `dropped`, and `waited` (each worn item that waited for her level to reach its Required Level,
 * HOR-451).
 *
 * --replay (HOR-416): a Normal run as a returning player starts it (?replay, carryOver.ts replayNormal): the gear and
 * Charsi's ranks of a class that has finished Normal (--replay modest: a typical player's). Its files end in -replay.
 * Each run's record also has `chests`: every chest opened, its time, level, act and what it gave (an evolution too).
 *
 * --ranks dexterity=10+9,vitality=10+8,replenish=1 (HOR-980), with --from-act: Charsi's ranks, whole and past her
 * maximum, on the save before each run's checkpoint is restored, so the run plays as a hero who bought them, as a
 * player's CONTINUE takes the ranks bought since. Resurrect, Reroll, Skip and Banish in it (HOR-1318) are a run's that
 * began with them, as the pacing check's returning player (targets.ts RETURNING_RANKS): the restored hero's revives,
 * and the level-up allowance on top of what the checkpoint left. Its files end in -ranks-dex10p9-vit10p8-rep1; it
 * starts from the plain build's checkpoints.
 *
 * --merc rogue (HOR-1680): every run with that hireling fighting for the class (?merc=rogue, hire.ts debugHire), from
 * the plain build's checkpoints; its record's `mercFell` is the world time he fell, or null. Its files end in
 * -merc-rogue, and it writes no checkpoints of its own, so the arms keep starting from runs without one. With his two
 * picks, --merc desert:jab,holyFreeze (HOR-1683, hire.ts readMercSpec: ?mercpicks), its files end in
 * -merc-desert-jab-holyFreeze. --merc rotate (HOR-1686): the four types rotating over the classes, each class's runs
 * taking MERC_ROTATION's loadouts in turn (the game as played with a merc), each file ending in its run's loadout.
 * --merc-ranks N (HOR-2544) with it: Charsi's three wares for him (life, resistances, Defense) at N ranks each, past 5
 * as ranks past the maximum (?mercranks); its files end in -mranks<N>.
 *
 * --gear-kit own|poor|typical|best (HOR-2215, axis.ts gear): with --from-save, she wears that fixed kit (harnessHand.ts
 * wearKit: a typical player's Normal magic, Hell's magic, ENDGAME's Hell rares; own keeps hers) and never swaps it for
 * what she finds. Its files end in -gear-<kit>.
 *
 * --cain full|normal|nightmare|hell (HOR-1638): the class's Cain record, every gift used, on the save once the run's
 * hero stands, as a player who has done those quests and used their rewards plays (cain.ts cainMarks): Normal's set, Normal
 * and Nightmare's, D2's three difficulties', or those and Terror's. The Books go to the build's damage tree first, the
 * Tomes to AUTO STATS's damage attribute. The gifts aren't in the build, so a full run takes it as well as one from a
 * checkpoint or a tier's (--ranks needs --from-act; this doesn't). Its files end in -cain-<set>; it saves no
 * checkpoints and no Hell's Baal hero, so it starts from the plain build's and writes nothing others start from.
 *
 * --terror N (HOR-836): each run a Terror tier N run (HOR-558, the spec's §5), as the campfire's TERROR starts one:
 * the hero who killed Hell's Baal in a continued run (--continue 2 writes her to the checkpoints, as
 * <class>-<build>-<mode>-hell-actbaal-run<i>.json: checkpoints.ts TerrorHero; run i's, else another run's, else a
 * god-mode continued run's when no run of the mode killed him: --modes god --continue 2), the gear
 * she wore and carried and Charsi's ranks, on tier N with --affixes a,b (terrorAffixes.ts ids; none without it). Its
 * act rotates by class and run, (class's index × 2 + run - 1) mod 5, so 2 runs a class play each act 2-3 times. --climb
 * goes on from tier to tier on NEXT TIER until she dies (the game's own offers and affixes from the second tier on).
 * --minutes counts from the tier's start. Its files end in -terror<N>-act<A>-<affixes>, and -climb. --terror-cow plays
 * the Cow tier (cowTier.ts) instead, its offer the first, as Act I's; its files end in -farm.
 *
 * --career (HOR-2215, the balance gate's): each run one kept hero from Normal's Act I to Hell's Baal through the camp
 * between runs (driver.ts DriverOptions.career): her merc hired and his picks (MERC_ROTATION's for the class and run),
 * Cain's quests earned in play and his rewards used, Charsi's ranks bought with her gold, and on by the waypoint's
 * own start, a death going again on the same difficulty. --minutes caps its world minutes in all, --career-deaths N
 * (3) its deaths on one difficulty. Its whole save as Hell first starts and as Hell's Baal fell is written beside the
 * checkpoints (checkpoints.ts writeCareerSave); it writes no act starts. Its files end in -career; its record's
 * `career` has each run, each camp and the Search for Cain as she played it.
 * --from-save hell|terror (HOR-2215): each run starts as a career's hero, her whole save loaded (run i's, else another
 * run's of the class, else a god-mode career's: --modes god --career, noted GOD-MODE): Hell's Act I as Nightmare's
 * Baal kept her, or the Terror tiers' first offer as Hell's Baal did. With --afk she stands still from its start; with
 * --climb she goes on by NEXT TIER, the camp between, until she dies. --minutes counts from its start. Its files end
 * in -fromhell or -fromterror (and -climb).
 * Skill modifiers (HOR-2581): a career's hero, and a climb's, reads each Horadric Codex she finds and spends her
 * points on the skills she holds as she drafts them, each skill's best option in Hell by the mods ladder first
 * (modPlan.ts, driver.ts ModPlan). --mod-points N tops her points up to N from the start, as if read from Codexes (a
 * ticket's measure of the modifiers at full points); a kept hero standing still (--from-save --afk) spends them at its
 * start. Its files are named as without it: give it its own --out.
 *
 * --seed N (HOR-513): seeded runs (seed.ts), run i from seed N + i - 1, so the same seed, class, build and difficulty
 * play the same run in Chrome and in Node. Its files end in -seed<N>. --pin-math pins Math.sin, cos, atan, atan2, exp,
 * log, pow and hypot (seed.ts), which V8 versions differ on by an ulp, so the two are the same to the bit (HOR-1167); --trace N and --trace-detail t0-t1 keep the
 * draws and frames, to find where two runs part (docs/perf/2026-10-17-headless-harness.md).
 *
 * --viewport WxH (HOR-3421): the page's size in CSS pixels, 1280x720 unset: a small laptop's (1366x768), a 4:3 screen's
 * (1024x768) or an ultrawide's (3440x1440), for what the screen's shape does to a run. Node only. Its files are named as without
 * it: give it its own --out.
 */
import { execSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { cpus, loadavg, totalmem } from 'node:os';
import { join } from 'node:path';
import { launch, sleep, type Browser } from '../video/browser.ts';
import { BUILDS, playedClasses } from './builds.ts';
import { CAIN_SPECS, type CainSpec } from './cain.ts';
import { checkpointRoots, findCheckpoint, sourceStamp } from './checkpoints.ts';
import { reuseOf, type Reuse } from './provenance.ts';
import { driver, hitContext, leavingAct, standsStill } from './driver.ts';
import { pageQuery, playJob, seedOf, startRecord, type Job, type Page, type Settings } from './job.ts';
import { children, NodeWorker } from './headless/pool.ts';
import { modPlanFor } from './modPlan.ts';
import { decide } from './picker.ts';
import { fdlibm } from '../../src/game/simMath.ts';
import { seedRuns } from './seed.ts';
import type { RunRecord } from './summary.ts';
import { answers, ensureVite } from './vite.ts';
import { readMercSpec } from '../../src/game/hire.ts';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const opt = (name: string, fallback: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : fallback;
};
const flag = (name: string) => args.includes(`--${name}`);
const list = (name: string, fallback: string) => opt(name, fallback).split(',').filter(Boolean);

const quick = flag('quick');
const root = fileURLToPath(new URL('../..', import.meta.url));
const today = new Date().toLocaleDateString('sv');
const classes = list('classes', playedClasses().join(','));
const buildIds = list('builds', quick ? 'smart' : 'all');
const modes = list('modes', quick ? 'kite' : 'kite,god') as ('kite' | 'god')[];
const difficulties = list('difficulties', 'normal');
const runs = Number(opt('runs', quick ? '3' : '1'));
const minutes = Number(opt('minutes', quick ? '12' : '60'));
// --browser (HOR-515): each run in its own headless Chrome, as before. Without it each run is a Node process stepping
// the game with nothing drawn (headless/worker.ts): the same record, to the bit with --seed and --pin-math.
const browser = flag('browser');
// --max-memory MB: a Node run's heap cap (a whole run to Baal peaks near 1.4 GB of memory in all); past it the run
// errors and the matrix goes on.
const maxMemory = Number(opt('max-memory', '4096'));
// --runs-per-process N: the runs a Node process plays before the next is forked. Its first run loads the game's modules
// (6-7 s), the rest evaluate them again (well under 1 s); 1 gives every run a process of its own.
const runsPerProcess = Math.max(1, Number(opt('runs-per-process', '8')));
// A Node run takes a core and up to ~2 GB, a Chrome run several processes: a quarter of the cores.
const workers = Math.max(1, Number(opt('workers', String(browser ? Math.floor(cpus().length / 4) : Math.min(cpus().length, Math.floor(totalmem() / 2 ** 31)))) || 1));
const base = opt('url', 'http://localhost:5354/');
const out = opt('out', join(root, 'tools/harness/reports', quick ? `${today}-quick` : today));
/** Real minutes a run may take before it's given up as stuck. */
const timeout = Number(opt('timeout', '25'));
const maxLoad = Number(opt('max-load', '16'));
const portFrom = Number(opt('port-from', '16600'));
const cow = flag('cow');
const continueRun = Number(opt('continue', '0'));
// --saved N (HOR-530): past Baal N times as HOR-465's saved hero, the menu's start of the next difficulty.
const savedStarts = Number(opt('saved', '0'));
const fromAct = Number(opt('from-act', '1'));
const toAct = Number(opt('to-act', '0')) || undefined;
const fresh = flag('fresh');
const bare = flag('bare');
// --carry modest (HOR-271): a typical player's kit (carryOver.ts MODEST) in place of the finished difficulty's; --carry
// replay (HOR-483): a finished Normal's on Nightmare or Hell, as the returning player (--replay) carries it; --carry
// endgame: a finished Hell's gear (carryOver.ts ENDGAME), which asks levels a fresh run barely reaches.
const carryKit = ['modest', 'replay', 'endgame'].includes(opt('carry', '')) ? opt('carry', '') : '';
const equip = flag('equip');
// --afk, --afk-from N (HOR-394): the run act she stands still from (1-15), or 0 for a run that never does.
const afkFrom = flag('afk-from') ? Number(opt('afk-from', '0')) : flag('afk') ? fromAct : 0;
// --replay [modest] (HOR-416): a Normal run as a returning player plays it (?replay: carryOver.ts replayNormal), the kit
// of a class that has finished Normal worn and its ranks bought.
const replay = flag('replay') ? (opt('replay', '') === 'modest' ? 'modest' : 'finished') : '';
// --seed N (HOR-513): run i plays from seed N + i - 1.
const seed = flag('seed') ? Number(opt('seed', '1')) : null;
// --trace N (with --seed): the run's first N draws by call site and its first N frames, in the record's `trace`.
const trace = Number(opt('trace', '0'));
// --pin-math (with --seed): the Math functions play uses pinned to the same in any engine (seed.ts), for a run that's
// the same to the bit in Node.
const pinMath = flag('pin-math');
// --mana (HOR-570): overdrive mana on (?mana); --mana-kit fcr|stacked the harness's builds for tuning it (?manakit),
// with or without --mana. Their files end in -mana and -kit<name>.
const mana = flag('mana');
const manaKit = ['fcr', 'stacked'].includes(opt('mana-kit', '')) ? opt('mana-kit', '') : '';
// HOR-993's loot measure: --power 3 makes monsters take 3 times the damage (a faster player), --mf 150 adds Magic Find.
const power = Math.max(0.1, Number(opt('power', '1')) || 1);
const mf = Math.max(0, Number(opt('mf', '0')) || 0);
// --thief chase (HOR-2552): a treasure thief in every run, a minute into its first act (?thief=60), and the bot chases
// him (driver.ts chaseThief): the arm that measures the risk of leaving the kite for him. Its files end in -thief.
const thief = opt('thief', '') === 'chase' ? ('chase' as const) : undefined;
// --viewport WxH (HOR-3421): the page's size, in Node only (Chrome's window stays 1280×720).
const viewport = opt('viewport', '') ? (opt('viewport', '').split('x').map(Number) as [number, number]) : undefined;
if (viewport && (viewport.length !== 2 || !viewport.every((n) => n > 0))) throw new Error('--viewport: WxH, as 1024x768');
if (viewport && browser) throw new Error('--viewport plays in Node only');
if (opt('thief', '') && !thief) throw new Error('--thief takes chase');
// --autosell magic|rare|both (HOR-1265): Options' AUTO SELL on (?autosell), what the bot walks over sold for gold rather
// than carried; its gold per run against the same arm without. Its files end in -sell<setting>.
const autoSell = ['magic', 'rare', 'both'].includes(opt('autosell', '')) ? opt('autosell', '') : '';
// --ranks dexterity=10+9,vitality=10+8,replenish=1 (HOR-980): Charsi's ranks, whole and past the maximum, on the save
// before each run's checkpoint is restored (job.ts), so it needs --from-act. Its files end in -ranks-dex10p9-vit10p8-rep1.
const ranksSpec = opt('ranks', '');
// --merc rogue (HOR-1680): every run with that hireling fighting for the class (?merc=rogue). Its files end in -merc-rogue.
// --merc desert:jab,holyFreeze (HOR-1683): with those picks.
// --merc rotate (HOR-1686): the four types rotating over the classes, as the gates play the game with a merc: each
// class's runs take MERC_ROTATION's loadouts in turn from its place in BUILDS (2 runs a class play two types). Its files
// end in -merc-<the run's loadout>.
const MERC_ROTATION = ['rogue:innerSight,explodingArrow', 'desert:jab,might', 'ironWolf:fireBall,enchant', 'barbarian:frenzy,battleCry'];
const rotate = opt('merc', '') === 'rotate';
const merc = rotate ? 'rotate' : readMercSpec(opt('merc', '')) ? opt('merc', '') : '';
/** The loadout a run of `cls` plays with under --merc rotate. */
const rotated = (cls: string, run: number) => MERC_ROTATION[(Object.keys(BUILDS).indexOf(cls) * 2 + run - 1) % MERC_ROTATION.length];
// --merc-ranks N (HOR-2544), with --merc: Charsi's three wares for him at N ranks (?mercranks=N; past 5, ranks past the
// maximum). Its files end in -merc-<loadout>-mranks<N>.
const mercRanks = Math.max(0, Math.floor(Number(opt('merc-ranks', '0')) || 0));
// --merc-gear endgame (HOR-2609), with --merc: him dressed in mercKit.ts's uniques for the Terror tiers (?mercgear).
// Its files end in -mgear.
const mercGear = opt('merc-gear', '') === 'endgame' ? ('endgame' as const) : undefined;
const ranks = ranksSpec ? parseRanks(ranksSpec) : undefined;
if (ranks && fromAct <= 1) throw new Error('--ranks sets the ranks a checkpoint is restored with: give --from-act too');

/** `id=whole[+extra],…` as Save.ranks and Save.extraRanks. */
function parseRanks(spec: string) {
  const whole: Record<string, number> = {};
  const extra: Record<string, number> = {};
  for (const part of spec.split(',').filter(Boolean)) {
    const m = /^([a-zA-Z]+)=(\d+)(?:\+(\d+))?$/.exec(part);
    if (!m) throw new Error(`--ranks: ${part} is not id=whole or id=whole+extra`);
    whole[m[1]] = Number(m[2]);
    if (m[3]) extra[m[1]] = Number(m[3]);
  }
  return { whole, extra };
}
// --cain full|normal|nightmare|hell (HOR-1638): Cain's gifts on the save (job.ts giveCain). Its files end in -cain-<set>.
const cainSpec = opt('cain', '');
if (cainSpec && !(CAIN_SPECS as readonly string[]).includes(cainSpec)) throw new Error(`--cain: ${cainSpec} is not one of ${CAIN_SPECS.join(', ')}`);
const cain = (cainSpec || undefined) as CainSpec | undefined;
const ranksSuffix = ranks ? `-ranks-${Object.entries(ranks.whole).map(([id, n]) => `${id.slice(0, 3).toLowerCase()}${n}${ranks.extra[id] ? `p${ranks.extra[id]}` : ''}`).join('-')}` : '';
// --mana-cost, --mana-regen, --mana-throttle: overdrive.ts OVERDRIVE's scales for the runs (tuning; the files don't say).
const manaScales = { cost: Number(opt('mana-cost', '0')) || undefined, regen: Number(opt('mana-regen', '0')) || undefined, throttle: Number(opt('mana-throttle', '0')) || undefined };
// --terror N, --affixes a,b, --climb (HOR-836): Terror tier runs as the hero who killed Hell's Baal.
const terrorTier = Math.max(0, Math.floor(Number(opt('terror', '0')))) || 0;
const terror = terrorTier ? { tier: terrorTier, affixes: list('affixes', ''), climb: flag('climb'), ...(flag('terror-cow') && { cow: true }) } : undefined;
// --career (HOR-2215): each run one kept hero from Normal's Act I to Hell's Baal, through the camp; --minutes its world
// minutes in all, --career-deaths the deaths on one difficulty it gives up at.
const career = flag('career') ? { minutes, deaths: Math.max(1, Number(opt('career-deaths', '3'))) } : undefined;
// --from-save hell|terror (HOR-2215): each run as a career's hero, from its save; --climb on through the tiers.
const savePoint = opt('from-save', '');
if (savePoint && savePoint !== 'hell' && savePoint !== 'terror') throw new Error(`--from-save: ${savePoint} is not hell or terror`);
const fromSave = savePoint ? { point: savePoint as 'hell' | 'terror', climb: flag('climb') } : undefined;
// --gear-kit own|poor|typical|best (HOR-2215, the gear axis): with --from-save, she wears that fixed kit (harnessHand.ts
// wearKit; own keeps hers) and never swaps it. Its files end in -gear-<kit>.
const gearKit = opt('gear-kit', '') as 'own' | 'poor' | 'typical' | 'best' | '';
// --gear-resists (HOR-2215): with --equip, she weighs resistances by the life they're worth on the difficulty (gear.ts
// ResistContext), where the loot ladder counts a point as a point of life. Its files end in -res and its heroes are
// kept as <build>+equip+res's, apart from the ladder's.
const gearResists = flag('gear-resists');
if (gearResists && !flag('equip')) throw new Error('--gear-resists weighs what --equip wears: give both');
if (gearKit && !['own', 'poor', 'typical', 'best'].includes(gearKit)) throw new Error(`--gear-kit: ${gearKit} is not own, poor, typical or best`);
if (gearKit && !fromSave) throw new Error('--gear-kit needs --from-save: it dresses a career\'s hero');
// Skill modifiers (HOR-2581): the options a career's or a climb's hero takes (modPlan.ts); --mod-points N her points
// from the start.
const modPlan = modPlanFor(root, Math.min(10, Math.max(0, Math.floor(Number(opt('mod-points', '0'))) || 0)));
if (career && (fromAct > 1 || terror || fromSave || continueRun || savedStarts)) throw new Error('--career plays from Normal Act I alone: no --from-act, --terror, --from-save, --continue or --saved');
const stamp = sourceStamp(root);
// --reuse-stale: keep runs already written on other code (HOR-1145), said loudly; without it they're played again.
const reuseStale = flag('reuse-stale');
const dirty = (() => {
  try {
    return !!execSync('git status --porcelain --untracked-files=no -- src tools/harness', { cwd: root, encoding: 'utf8' }).trim();
  } catch {
    return false;
  }
})();
/** The checkout's code now: HEAD and its changes to src and tools/harness, to tell one changed under the matrix. */
function codeNow() {
  try {
    const git = (cmd: string) => execSync(`git ${cmd}`, { cwd: root, encoding: 'utf8' }).trim();
    return `${git('rev-parse --short HEAD')} ${git('status --porcelain --untracked-files=no -- src tools/harness').replace(/\s+/g, ' ')}`.trim();
  } catch {
    return '';
  }
}
const codeAtStart = codeNow();
/** What the checkout changed to under the matrix, once it has: it starts no more runs. */
let changedTo: string | null = null;
const saveTo = join(root, 'tools/harness/reports/checkpoints');
const loadFrom = checkpointRoots(root, opt('checkpoints', '') || undefined);
const PORTS = { from: portFrom, to: portFrom + 999 };
const settings: Settings = {
  minutes,
  toAct,
  timeout,
  cow,
  continueRun,
  savedStarts,
  equip,
  afkFrom,
  bare,
  carryKit,
  replay,
  seed,
  trace,
  traceDetail: opt('trace-detail', '') ? (opt('trace-detail', '').split('-').map(Number) as [number, number]) : null,
  pinMath,
  ...(mana && { mana }),
  ...(manaKit && { manaKit }),
  ...(power !== 1 && { power }),
  ...(mf && { mf }),
  ...(thief && { thief }),
  ...(viewport && { viewport }),
  ...(autoSell && { autoSell }),
  ...(ranks && { ranks }),
  ...(merc && { merc }),
  ...(merc && mercRanks && { mercRanks }),
  ...(merc && mercGear && { mercGear }),
  ...(cain && { cain }),
  ...(mana && Object.values(manaScales).some(Boolean) && { manaScales }),
  ...(terror && { terror }),
  ...(career && { career }),
  ...(fromSave && { fromSave }),
  ...(gearKit && { gearKit }),
  ...(gearResists && { gearResists }),
  saveTo,
  stamp,
};

/** A tier run's act (1-5): each class's 2 runs take two acts, and the classes' pairs go round the five (BUILDS's order). */
const terrorAct = (cls: string, run: number) => ((Object.keys(BUILDS).indexOf(cls) * 2 + run - 1) % 5) + 1;

function jobs(): Job[] {
  const all: Job[] = [];
  for (const difficulty of difficulties) {
    for (const mode of modes) {
      for (const cls of classes) {
        const builds = BUILDS[cls];
        if (!builds) throw new Error(`no builds for ${cls}: see tools/harness/builds.ts`);
        for (const build of builds) {
          if (!buildIds.includes('all') && !buildIds.includes(build.id) && !buildIds.includes(`${cls}:${build.id}`)) continue;
          for (let run = 1; run <= runs; run++) {
            const act = terror ? terrorAct(cls, run) : 0;
            const runMerc = rotate ? rotated(cls, run) : merc;
            const careerSuffix = career ? '-career' : fromSave ? `-from${fromSave.point}${fromSave.climb ? '-climb' : ''}` : '';
            const terrorSuffix = terror ? `-terror${terror.tier}-act${act}-${terror.affixes.join('+') || 'none'}${terror.climb ? '-climb' : ''}${terror.cow ? '-farm' : ''}` : '';
            const suffix = careerSuffix + terrorSuffix + (cow ? '-cow' : '') + (continueRun ? `-cont${continueRun}` : '') + (savedStarts ? `-saved${savedStarts}` : '') + (fromAct > 1 ? `-from${fromAct}` : '') + (equip ? '-equip' : '') + (gearResists ? '-res' : '') + (afkFrom ? (afkFrom === fromAct ? '-afk' : `-afk${afkFrom}`) : '') + (replay && difficulty === 'normal' ? `-replay${replay === 'modest' ? '-modest' : ''}` : '') + (mana ? '-mana' : '') + (manaKit ? `-kit${manaKit}` : '') + (power !== 1 ? `-pow${power}` : '') + (mf ? `-mf${mf}` : '') + (autoSell ? `-sell${autoSell}` : '') + (thief ? '-thief' : '') + ranksSuffix + (cain ? `-cain-${cain}` : '') + (gearKit ? `-gear-${gearKit}` : '') + (runMerc ? `-merc-${runMerc.replace(/[:,]/g, '-')}${mercRanks ? `-mranks${mercRanks}` : ''}${mercGear ? '-mgear' : ''}` : '') + (seed !== null ? `-seed${seed + run - 1}` : '');
            all.push({ id: `${cls}-${build.id}-${difficulty}-${mode}-${run}${suffix}`, cls, build: build.id, saveAs: `${build.id}${equip ? '+equip' : ''}${gearResists ? '+res' : ''}${carryKit && difficulty !== 'normal' ? `+${carryKit}` : ''}${replay && difficulty === 'normal' ? `+replay${replay === 'modest' ? '-modest' : ''}` : ''}${mana ? '+mana' : ''}${manaKit ? `+kit${manaKit}` : ''}${power !== 1 ? `+pow${power}` : ''}`, mode, difficulty, run, ...(terror && { terrorAct: act }), ...(rotate && { merc: runMerc }), ...((career || fromSave?.climb) && { camp: { merc: rotated(cls, run), mods: modPlan } }), ...(fromSave && !fromSave.climb && { mods: modPlan }) });
          }
        }
      }
    }
  }
  return all;
}

/** Whether nothing that plays a run changed from `commit` to HEAD (a doc-only commit): git's word, once a commit. */
const sameCodeSeen = new Map<string, boolean>();
function sameCode(commit: string) {
  if (!sameCodeSeen.has(commit)) {
    let same = false;
    try {
      execSync(`git diff --quiet ${commit} HEAD -- src tools/harness package-lock.json`, { cwd: root, stdio: 'ignore' });
      same = true;
    } catch {
      // A change, or a commit this checkout doesn't have.
    }
    sameCodeSeen.set(commit, same);
  }
  return sameCodeSeen.get(commit)!;
}

/** A run already written: kept when it was played on this source and didn't error (provenance.ts reuseOf), else null. */
function written(job: Job): Reuse | null {
  const file = join(out, `${job.id}.json`);
  if (!existsSync(file)) return null;
  let record = null;
  try {
    record = JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    // Played again.
  }
  return reuseOf(record, stamp, sameCode);
}

/** A debugging port nothing else is on, from the range, one per worker. */
const taken = new Set<number>();
async function freePort() {
  for (let port = PORTS.from; port <= PORTS.to; port++) {
    if (taken.has(port)) continue;
    taken.add(port);
    if (!(await answers(`http://127.0.0.1:${port}/json/version`))) return port;
  }
  throw new Error(`no free debugging port in ${PORTS.from}-${PORTS.to}`);
}

/** The browsers open now: an interrupted matrix closes them (and their profiles) before it goes. */
const open = new Set<Browser>();

/** A run in its own headless Chrome (--browser). */
async function playInBrowser(job: Job, port: number): Promise<RunRecord> {
  const started = Date.now();
  const record = startRecord(job, settings);
  let chrome: Browser | null = null;
  try {
    chrome = await launch({ port, width: 1280, height: 720, scale: 1, gpu: false, name: 'harness' });
    open.add(chrome);
    const { cdp } = chrome;
    const runSeed = seedOf(job, settings);
    if (runSeed !== null) await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: `{ const fdlibm = ${fdlibm.toString()}; (${seedRuns.toString()})(${runSeed}, ${trace}, ${JSON.stringify(settings.traceDetail)}, ${pinMath}); }` });
    await cdp.send('Page.navigate', { url: `${base}${pageQuery(job, settings)}` });
    const page: Page = {
      evaluate: (e) => cdp.evaluate(e),
      driver: (options) => cdp.evaluate(`(${driver.toString()})(${JSON.stringify(options)}, ${decide.toString()}, ${leavingAct.toString()}, ${standsStill.toString()}, ${hitContext.toString()}, (${fdlibm.toString()})())`),
      sleep,
    };
    await playJob(page, job, settings, record, started);
  } catch (e) {
    record.error = String((e as Error)?.stack ?? e);
  } finally {
    if (chrome) {
      open.delete(chrome);
      await chrome.close();
    }
  }
  record.realSeconds = Math.round((Date.now() - started) / 1000);
  return record;
}

/** Waits while the machine is busier than --max-load (other agents' work too). */
async function waitForLoad() {
  for (let waited = 0; loadavg()[0] > maxLoad && waited < 600; waited += 10) await sleep(10_000);
}

const all = jobs();
// Each run already written: kept, played again (errored, or written on other code), or kept stale (--reuse-stale).
const why = new Map<string, number>();
let reused = 0;
let keptStale = 0;
const queue = all.filter((job) => {
  const w = written(job);
  if (!w) return true;
  if (w.keep) {
    reused++;
    return false;
  }
  if (w.why !== 'errored' && reuseStale) {
    keptStale++;
    return false;
  }
  why.set(w.why, (why.get(w.why) ?? 0) + 1);
  return true;
});
const replayed = [...why].filter(([w]) => w !== 'errored').reduce((n, [, c]) => n + c, 0);
for (const [w, count] of why) if (w !== 'errored') console.error(`[matrix] ${count} runs already written are played again: ${w}`);
if (keptStale) console.error(`[matrix] WARNING --reuse-stale: ${keptStale} runs written on other code than ${stamp.commit} are KEPT; their numbers are not this code's`);
const total = all.length;
if (fromAct > 1) {
  // Each run's checkpoint, and what's said of them: once per combination without one, once per note.
  const missing = new Set<string>();
  const notes = new Map<string, number>();
  for (const job of queue) {
    const found = fresh ? null : findCheckpoint(loadFrom, { cls: job.cls, build: job.saveAs, mode: job.mode, difficulty: job.difficulty, act: fromAct, run: job.run }, stamp);
    if (found) {
      job.from = found;
      for (const note of found.notes.filter((n) => !n.startsWith('run '))) notes.set(note, (notes.get(note) ?? 0) + 1);
      for (const note of found.notes.filter((n) => n.startsWith('run '))) console.error(`[matrix] ${job.id}: ${note}`);
    } else missing.add(`${job.cls} ${job.saveAs} ${job.mode} ${job.difficulty}`);
  }
  if (fresh) console.error(`[matrix] --fresh: full runs, saving new checkpoints`);
  else console.error(`[matrix] ${queue.filter((j) => j.from).length} of ${queue.length} runs start at Act ${fromAct} from checkpoints (${loadFrom.join(', ')})`);
  for (const combination of missing) if (!fresh) console.error(`[matrix] no Act ${fromAct} checkpoint for ${combination}: full runs, saving checkpoints`);
  for (const [note, count] of notes) console.error(`[matrix] warning (${count} runs): ${note}`);
}
if (terror) {
  // Each tier run's hero: the one who killed Hell's Baal in the continued arm's run i, else another of its runs.
  const missing = new Set<string>();
  for (const job of queue) {
    const key = { cls: job.cls, build: job.saveAs, mode: job.mode, difficulty: 'hell', act: 'baal' as const, run: job.run };
    job.hero = findCheckpoint(loadFrom, key, stamp);
    // No kiting run of the class killed Hell's Baal: a god-mode continued run's hero (the same build and gear, played
    // by the same driver, who couldn't die), said in the record's notes.
    if (!job.hero && job.mode !== 'god') {
      const god = findCheckpoint(loadFrom, { ...key, mode: 'god' }, stamp);
      if (god) job.hero = { ...god, notes: [`no ${job.mode} run killed Hell's Baal: a god-mode continued run's hero`, ...god.notes] };
    }
    if (!job.hero) missing.add(`${job.cls} ${job.saveAs} ${job.mode}`);
    else for (const note of job.hero.notes) console.error(`[matrix] ${job.id}: ${note}`);
  }
  for (const combination of missing) console.error(`[matrix] no Hell's Baal hero for ${combination}: its runs error (play the continued arm first)`);
}
if (fromSave) {
  // Each run's career save (HOR-2215): run i's, else another run's of the class; a god-mode career's when no run of the
  // mode reached it (the bot couldn't carry the class there), which the record notes.
  // A career's save is the whole save of the code that played it, so this checkout's alone unless --checkpoints names
  // a folder: the main checkout's, which act checkpoints fall back to, can be another branch's (23 Oct: the batch's
  // Lightning Sorceress started as live's version-9 save before her own god-mode career's, and never started).
  const saveRoots = opt('checkpoints', '') ? loadFrom : loadFrom.slice(0, 1);
  const missing = new Set<string>();
  for (const job of queue) {
    const key = { cls: job.cls, build: job.saveAs, mode: job.mode, difficulty: 'career', act: fromSave.point, run: job.run };
    job.saved = findCheckpoint(saveRoots, key, stamp);
    if (!job.saved && job.mode !== 'god') {
      const god = findCheckpoint(saveRoots, { ...key, mode: 'god' }, stamp);
      if (god) job.saved = { ...god, notes: [`GOD-MODE: no ${job.mode} career reached ${fromSave.point === 'hell' ? "Hell" : "Hell's Baal"}: a god-mode career's hero`, ...god.notes] };
    }
    if (!job.saved) missing.add(`${job.cls} ${job.saveAs} ${job.mode}`);
    else for (const note of job.saved.notes) console.error(`[matrix] ${job.id}: ${note}`);
  }
  for (const combination of missing) console.error(`[matrix] no career save at ${fromSave.point} for ${combination}: its runs error (play the career arm first)`);
}
const toPlay = queue.length;
mkdirSync(out, { recursive: true });
console.error(`[matrix] ${total} runs, ${reused} already written on this source${keptStale ? `, ${keptStale} STALE kept` : ''}, ${queue.length} to play on ${workers} ${browser ? 'Chrome' : 'Node'} workers (${stamp.commit}${dirty ? ' with uncommitted changes' : ''}) -> ${out}`);
// Chrome's: Vite on the --url's port, unless something already answers there (pacing-check.ts's, or a dev server). A
// Node run loads the game's modules itself.
const vite = browser && queue.length ? await ensureVite(root, base) : null;
const wallStart = Date.now();
let failed = 0;
const stop = async () => {
  await Promise.all([...open].map((b) => b.close()));
  for (const child of children) child.kill('SIGKILL');
  vite?.kill('SIGTERM');
  process.exit(130);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);

async function worker() {
  const port = browser ? await freePort() : 0;
  const node = browser ? null : new NodeWorker({ root, maxMemory, runsPerProcess, timeout });
  while (queue.length) {
    // A checkout changed under the matrix (an edit, a merge) would mix code across its runs, and its workers' Vite can
    // hang on the change (23 Oct: six careers errored at once, "transport invoke timed out"): no more runs start.
    if (!changedTo && codeNow() !== codeAtStart) changedTo = codeNow();
    if (changedTo) break;
    const job = queue.shift()!;
    await waitForLoad();
    // A tier run with no hero to start as (HOR-836) isn't played: its record says why, and a later matrix plays it.
    const record = terror && !job.hero ? { ...startRecord(job, settings), error: `no Hell's Baal hero for ${job.cls} ${job.saveAs}: play the continued arm first` } : fromSave && !job.saved ? { ...startRecord(job, settings), error: `no career save at ${fromSave.point} for ${job.cls} ${job.saveAs}: play the career arm first` } : node ? await node.play(job, settings) : await playInBrowser(job, port);
    // Where it was played (HOR-1145), and a run that was to start from a checkpoint it had none of.
    record.source = { ...stamp, dirty, playedAt: new Date().toISOString() };
    if (fromAct > 1 && !job.from) record.missingCheckpoint = fromAct;
    writeFileSync(join(out, `${job.id}.json`), JSON.stringify(record));
    if (record.error) failed++;
    const end = record.end;
    console.error(
      `[matrix] ${job.id}: ${record.error ? `ERROR ${record.error.split('\n')[0]}` : `${record.fromAct && record.fromAct > 1 ? `from Act ${record.fromAct}, ` : ''}${end?.reason} in Act ${end?.act} at ${Math.round((end?.time ?? 0) / 60)}m, level ${end?.level}, ${end?.kills} kills`} (${record.realSeconds}s; ${queue.length} left)`,
    );
  }
}

await Promise.all(Array.from({ length: Math.min(workers, queue.length) }, () => worker()));
for (const child of children) child.kill('SIGTERM');
const wallMinutes = Math.round((Date.now() - wallStart) / 600) / 100;
// Each matrix run into the directory is kept (a kite run and a god run, a resumed one), for the report's header.
const log = join(out, 'matrix.json');
const before = existsSync(log) ? JSON.parse(readFileSync(log, 'utf8')) : null;
const invocations = before ? (before.invocations ?? [before]) : [];
// The commit and source the runs played (checkpoints.ts sourceStamp), for the reports that read them (pacing-check.ts).
// `played` is what it played (the pacing check names only the commits of invocations that played any), `reused` the runs
// it kept as written on this source, `replayed` those written on other code it played again, `keptStale` those it kept
// all the same (--reuse-stale).
invocations.push({ args, engine: browser ? 'browser' : 'node', workers, wallMinutes, played: toPlay, reused, replayed, keptStale, finished: new Date().toISOString(), commit: stamp.commit, hero: stamp.hero, world: stamp.world, ...(dirty && { dirty }), ...(changedTo && { stopped: `the checkout changed under it: ${codeAtStart} → ${changedTo}`, unplayed: queue.length }) });
writeFileSync(log, JSON.stringify({ invocations }));
if (changedTo) console.error(`[matrix] WARNING the checkout changed under this matrix (${codeAtStart} → ${changedTo}): ${queue.length} runs not started. Play it again to go on: the runs written are kept`);
console.error(`[matrix] done in ${wallMinutes} minutes, ${failed} errored${changedTo ? `, ${queue.length} not started` : ''}`);
vite?.kill('SIGTERM');

if (quick) {
  // The quick check: the report of what was just played, failing on anything out of the band.
  const report = spawn(process.execPath, [join(root, 'tools/harness/report.ts'), '--dir', out, '--check'], { stdio: 'inherit' });
  const code: number = await new Promise((resolve) => report.on('exit', (c) => resolve(c ?? 1)));
  process.exit(code || (failed ? 1 : 0));
}
process.exit(failed ? 1 : 0);
