/**
 * The pacing check (HOR-447, npm run balance:pacing): plays the balance gate's arms (targets.ts GATE_ARMS) or those
 * named (ARMS, CAIN_ARMS: matrix.ts runs of the 7 classes' smart builds) and prints each of its targets (targets.ts TARGETS) with the value the runs give and PASS,
 * WARN or FAIL, beside main's from the committed baseline (targets.ts BASELINE). It's the yardstick of the pace overhaul
 * (HOR-446): no pacing change merges without its numbers.
 *
 * Usage:
 *   node tools/harness/pacing-check.ts [--quick | --arms a,b] [--out dir] [--workers N] [--max-load 16] [--report]
 *     [--baseline dir] [--strict] [--runs 2] [--parity | --no-parity] [--browser [--port-from 16600] [--url …]]
 *   --quick     the fresh Normal arm alone, one run a class: the targets it can judge, for iterating on a ticket
 *   --arms      those arms alone, as the full check plays them (targets.ts ARMS ids, e.g. --arms
 *               fresh-nightmare,fresh-hell: HOR-483's fresh Nightmare and Hell, 28 runs), and the targets they judge
 *   --out       where the arms' runs go, a folder each (default tools/harness/reports/<date>-pacing, or -pacing-quick).
 *               Runs already there are kept, as matrix.ts keeps them, so an interrupted check picks up where it stopped
 *   --report    plays nothing: judges the runs already in --out (the arms that have a folder there)
 *   --baseline  main's runs, for the Main column (default targets.ts BASELINE; none when it's --out itself);
 *               --no-baseline leaves the column out. The report gives the baseline's commit and age, and warns when it
 *               isn't an ancestor of HEAD or is provenance.ts STALE_MERGES or more game merges behind (HOR-1145)
 *   --paired    the gate's paired step (HOR-1145, HOR-2215, docs/release.md): the merge base's runs of the same arms
 *               from the same heroes (its folder of a check played with --checkpoints <the merge base's
 *               checkpoints>/<commit>), set run by run against these: each arm's deaths, P/T, AFK seconds and a
 *               climb's tiers reached, batch over base, with a sign test
 *   --checkpoints  the folder the arms from act-start checkpoints load them from (default this checkout's
 *               reports/checkpoints), or one commit's folder of it, which starts every run as that commit's heroes
 *   --twins     the rewarded twins' pairs (HOR-1638, targets.ts CAIN_ARMS): the folder with each twin's pair arm
 *               (CAIN_PAIRS: the same arm without Cain's gifts, from the same heroes), default --out itself. Each twin
 *               played is set run by run against its pair, as --paired sets a batch against its base, with the
 *               climbs' tiers reached too. Every check also gives each of Cain's quests' completion rate by arm (the
 *               report-only engine's, record.quests) and the clocks of its windowed quests (record.questTimes)
 *   --strict    exits 1 when a target FAILs, as it always does when a run errored
 *   --runs      every arm at that many runs a class, in place of its own (a ticket's targeted check: --arms … --runs 2)
 *   --parity    first plays the parity check (headless/parity.ts: a few seeded cells in Chrome and in Node, which must
 *               write the same records) into <out>/parity; the full check does unless --no-parity. A failed parity
 *               fails the check: Node's numbers can't be trusted until it's understood.
 *   --browser   plays the arms in headless Chrome (matrix.ts --browser), as before HOR-515, at --workers 3 unless given
 *   --merc      every arm with that hireling fighting (matrix.ts --merc rogue, HOR-1680; desert:jab,holyFreeze with his
 *               picks, HOR-1683; rotate, the four types rotating over the classes, HOR-1686): the AFK gate with a merc
 * The arms play in Node by default (matrix.ts, HOR-515), on matrix.ts's workers (the cores, as memory allows).
 * --workers, --max-load, --max-memory, --runs-per-process and --mod-points (HOR-2581: the career's skill modifier points
 * and a climb's, matrix.ts) go to every arm's matrix.ts, and with --browser
 * --port-from and --url: then the check starts Vite on --url's port if nothing answers there, once for all the arms,
 * and stops it after. With no --arms it plays the balance gate's arms (targets.ts GATE_ARMS, HOR-2215: the career, the
 * Terror push, standing still in Hell and Terror tier 1), which gate.ts plays on the merge base and the batch with
 * one verdict; the full check's arms before it (ARMS, 385 runs) and the twins are named with --arms.
 *
 * It writes <out>/pacing-check.md (the table and its notes) and <out>/pacing-check.json (every value and verdict).
 *
 * Where the runs came from (HOR-1145, provenance.ts): the report names the commits each arm's runs were played on (each
 * record's `source`), and only invocations that played runs; it warns at its top when an arm's runs mix commits, weren't
 * played on HEAD's source, or carry no stamp, and it leaves out runs that were to start from a checkpoint and played a
 * full run instead (19 Oct: 4 of pace-main's 14 continued runs had no Act V checkpoint; 3 of them died in Normal and
 * counted as continued runs that lived).
 */
import { execSync, spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { actPace, stood, type CurveRun } from './curves.ts';
import { sourceStamp } from './checkpoints.ts';
import { baselineWarnings, fromActOf, PAIRED_P, pairArm, pairedTable, provenance, provenanceWarnings, sourcesText, type ArmProvenance, type BaselineInfo, type Invocation, type PairedArm } from './provenance.ts';
import { fieldLines, median } from './summary.ts';
import { ALL_ARMS, ARM_ARGS, ARMS, armsNamed, GATE_ARMS, BASELINE, CAIN_PAIRS, evaluate, PT_ANCHOR, QUICK, table, TARGETS, type Arm, type ArmId, type ArmRuns, type CainArmId, type Judged } from './targets.ts';
import { oneTreeTable, questRates, questTable, tierPairs, twinKey, windowTable } from './cain.ts';
import { ensureVite } from './vite.ts';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const opt = (name: string, fallback: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : fallback;
};
const flag = (name: string) => args.includes(`--${name}`);

const root = fileURLToPath(new URL('../..', import.meta.url));
const today = new Date().toLocaleDateString('sv');
const quick = flag('quick');
const named = opt('arms', '').split(',').filter(Boolean);
const arms = named.length ? armsNamed(named) : quick ? QUICK : GATE_ARMS;
const out = resolve(opt('out', join(root, 'tools/harness/reports', `${today}-pacing${quick ? '-quick' : named.length ? `-${named.join('+')}` : ''}`)));
const url = opt('url', 'http://localhost:5354/');
// --runs: every arm at that many runs a class, as a ticket's targeted check plays its arms (docs/release.md: 2).
const runsEach = Math.max(0, Math.floor(Number(opt('runs', '0')))) || null;
const browser = flag('browser');
// What goes to every arm's matrix.ts: what was given, else Chrome's defaults as before (Node's workers are matrix.ts's).
const defaults: Record<string, string> = browser ? { workers: '3', 'max-load': '16', 'port-from': '16600' } : { 'max-load': '16' };
const pass = ['workers', 'max-load', 'port-from', 'max-memory', 'runs-per-process', 'mod-points'].flatMap((name) => (opt(name, defaults[name] ?? '') ? [`--${name}`, opt(name, defaults[name] ?? '')] : []));
if (browser) pass.push('--browser', '--url', url);
// --merc rogue (HOR-1680): every arm with a hireling, as the gate is to hold with one.
if (opt('merc', '')) pass.push('--merc', opt('merc', ''));
const parity = !flag('no-parity') && (flag('parity') || (!quick && !named.length));
const checkpoints = resolve(opt('checkpoints', join(root, 'tools/harness/reports/checkpoints')));

let child: ChildProcess | null = null;
let vite: ChildProcess | null = null;
const stop = () => {
  child?.kill('SIGTERM');
  vite?.kill('SIGTERM');
  process.exit(130);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);

/** Plays one arm into its folder of --out (matrix.ts), resolving with matrix.ts's exit code. */
function play(arm: Arm): Promise<number> {
  const runs = runsEach ?? arm.runs;
  const argv = [join(root, 'tools/harness/matrix.ts'), ...ARM_ARGS, '--runs', String(runs), ...arm.args, '--out', join(out, arm.id), ...pass];
  // The arms from act-start checkpoints read this checkout's alone: the fresh arm's, saved as it played; or --checkpoints's
  // (the paired gate's: the merge base's heroes).
  argv.push('--checkpoints', checkpoints);
  console.error(`[pacing] ${arm.id}: ${arm.what}, ${runs} run${runs > 1 ? 's' : ''} a class`);
  const proc = (child = spawn(process.execPath, argv, { stdio: 'inherit' }));
  return new Promise((done) => proc.on('exit', (code) => done(code ?? 1)));
}

/** What an arm's folder holds: its runs (errored ones apart), where they came from, and the wall time they took. */
interface ArmFolder {
  runs: CurveRun[];
  errored: number;
  /** The commits of the invocations that played runs into it. */
  commits: string[];
  wallMinutes: number;
  /** What played its runs: 'node' or 'browser' (matrix.ts before HOR-515 wrote none: Chrome). */
  engines: string[];
  /** Its runs by the source they were played on, and the ones left out for missing their checkpoint (HOR-1145). */
  prov: ArmProvenance<CurveRun>;
}

/** Each arm's folder under `dir` that exists. */
function readArms(dir: string): Partial<Record<ArmId, ArmFolder>> {
  const found: Partial<Record<ArmId, ArmFolder>> = {};
  for (const arm of ALL_ARMS) {
    const folder = join(dir, arm.id);
    if (!existsSync(folder)) continue;
    const all = readdirSync(folder)
      .filter((f) => f.endsWith('.json') && !f.startsWith('summary') && f !== 'matrix.json')
      .map((f) => JSON.parse(readFileSync(join(folder, f), 'utf8')) as CurveRun);
    const log = join(folder, 'matrix.json');
    const matrix = existsSync(log) ? JSON.parse(readFileSync(log, 'utf8')) : null;
    const invocations: Invocation[] = matrix ? (matrix.invocations ?? [matrix]) : [];
    const prov = provenance(all, invocations, fromActOf(arm.args));
    found[arm.id] = {
      runs: prov.runs.filter((r) => !r.error && r.probe),
      errored: prov.runs.filter((r) => r.error).length,
      commits: prov.playedOn,
      wallMinutes: invocations.reduce((s, i) => s + (i.wallMinutes ?? 0), 0),
      engines: [...new Set(invocations.map((i) => i.engine ?? 'browser'))],
      prov,
    };
  }
  return found;
}

/** A path as the report prints it: under the checkout, from its root. */
const shown = (path: string) => (path.startsWith(root) ? relative(root, path) || '.' : path);

const runsOf = (folders: Partial<Record<ArmId, ArmFolder>>): ArmRuns => Object.fromEntries(Object.entries(folders).map(([id, f]) => [id, f!.runs]));

if (!flag('report')) {
  const started = Date.now();
  vite = browser ? await ensureVite(root, url) : null;
  try {
    if (parity) {
      // Chrome and Node on the same seeds first (its Chrome runs on --url's Vite, started here if it isn't up).
      vite ??= await ensureVite(root, url);
      console.error('[pacing] parity: seeded cells in Chrome and in Node (headless/parity.ts)');
      const proc = (child = spawn(process.execPath, [join(root, 'tools/harness/headless/parity.ts'), '--out', join(out, 'parity'), '--url', url, '--port-from', opt('port-from', '16600')], { stdio: ['ignore', 'ignore', 'inherit'] }));
      await new Promise((done) => proc.on('exit', done));
      if (!browser) {
        vite?.kill('SIGTERM');
        vite = null;
      }
    }
    for (const arm of arms) {
      const at = Date.now();
      const code = await play(arm);
      console.error(`[pacing] ${arm.id}: done in ${((Date.now() - at) / 60_000).toFixed(1)} minutes${code ? ` (matrix.ts exited ${code})` : ''}`);
    }
  } finally {
    vite?.kill('SIGTERM');
    vite = child = null;
  }
  console.error(`[pacing] played in ${((Date.now() - started) / 60_000).toFixed(1)} minutes -> ${out}`);
}

const git = (cmd: string) => {
  try {
    return execSync(`git ${cmd}`, { cwd: root, encoding: 'utf8' }).trim();
  } catch {
    return '';
  }
};
const commit = git('rev-parse --short HEAD') || 'unknown';
const dirty = !!git('status --porcelain --untracked-files=no');
const head = sourceStamp(root);

// Only the arms this check plays: a quick check's folder judged without --quick has the fresh arm alone anyway.
const folders = Object.fromEntries(Object.entries(readArms(out)).filter(([id]) => arms.some((a) => a.id === id))) as Partial<Record<ArmId, ArmFolder>>;
const now = runsOf(folders);
const judged = evaluate(now, PT_ANCHOR);

const baselineDir = !flag('no-baseline') && opt('baseline', BASELINE) ? resolve(root, opt('baseline', BASELINE)) : '';
const mainFolders = baselineDir && baselineDir !== out && existsSync(baselineDir) ? readArms(baselineDir) : null;
const main: Judged[] | undefined = mainFolders ? evaluate(runsOf(mainFolders), PT_ANCHOR) : undefined;

// HEAD's merge base with main: a batch's own baseline is it (the paired gate), and its paired base's runs should be.
const mergeBase = git('merge-base HEAD main').slice(0, 8);
// Where the runs came from (HOR-1145): each arm's, against HEAD's source; the baseline's, against itself.
const warnings = arms.filter((a) => folders[a.id]).flatMap((a) => provenanceWarnings(a.id, folders[a.id]!.prov, head, fromActOf(a.args)));
const baseline = mainFolders ? baselineOf(baselineDir, mainFolders) : null;
if (mainFolders) {
  // The baseline's: what's wrong within each arm, and its unstamped runs (all of an older baseline's) in one line.
  const own = ARMS.filter((a) => mainFolders[a.id]);
  for (const a of own) warnings.push(...provenanceWarnings(`Main's ${a.id}`, { ...mainFolders[a.id]!.prov, unstamped: 0 }, null, fromActOf(a.args)));
  const unstamped = own.reduce((n, a) => n + mainFolders[a.id]!.prov.unstamped, 0);
  if (unstamped) warnings.push(`Main: ${unstamped} runs in ${own.filter((a) => mainFolders[a.id]!.prov.unstamped).length} arms carry no source stamp (written before HOR-1145): their code is matrix.json's word alone`);
}
if (baseline) warnings.push(...baseline.warnings);

/** The baseline's commit (its runs' most common, else its invocations', its own check's, or its folder's name) and age. */
function baselineOf(dir: string, found: Partial<Record<ArmId, ArmFolder>>) {
  const folders = Object.values(found) as ArmFolder[];
  const counts = new Map<string, number>();
  for (const f of folders) for (const s of f.prov.sources) counts.set(s.commit, (counts.get(s.commit) ?? 0) + s.runs);
  const own = existsSync(join(dir, 'pacing-check.json')) ? (JSON.parse(readFileSync(join(dir, 'pacing-check.json'), 'utf8')) as { commit?: string; date?: string }) : null;
  const named = /([0-9a-f]{7,40})\/?$/.exec(dir)?.[1];
  const c = [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? folders.flatMap((f) => f.prov.playedOn)[0] ?? own?.commit ?? named ?? null;
  const playedAt = folders.map((f) => f.prov.playedAt).filter((d): d is string => !!d).sort().at(-1) ?? (own?.date ? `${own.date}T00:00:00Z` : null);
  const known = !!c && !!git(`rev-parse --verify --quiet ${c}^{commit}`);
  let ancestor: boolean | null = null;
  if (known) {
    try {
      execSync(`git merge-base --is-ancestor ${c} HEAD`, { cwd: root, stdio: 'ignore' });
      ancestor = true;
    } catch {
      ancestor = false;
    }
  }
  const info: BaselineInfo = {
    commit: c,
    playedAt,
    ageHours: playedAt ? (Date.now() - Date.parse(playedAt)) / 3_600_000 : null,
    ancestor,
    merges: known && ancestor ? Number(git(`rev-list --count --first-parent --merges ${c}..HEAD -- src/game tools/harness`)) : null,
    mergeBase: known && !!mergeBase && git(`rev-parse ${c}`) === git(`rev-parse ${mergeBase}`),
  };
  return { info, ...baselineWarnings(info) };
}

// The paired batch gate (HOR-1145, docs/release.md): --paired's runs of the same arms from the same heroes, run by run.
const pairedDir = opt('paired', '') ? resolve(opt('paired', '')) : '';
const pairedFolders = pairedDir && existsSync(pairedDir) ? readArms(pairedDir) : null;
const paired: (PairedArm & { tiers?: ReturnType<typeof tierPairs> })[] = [];
if (pairedFolders) {
  // The gate's arms from a career's saves (HOR-2215): deaths, an AFK arm's time to death, and a climb's tiers reached.
  for (const a of arms.filter((a) => folders[a.id] && pairedFolders[a.id] && a.args.includes('--from-save'))) {
    const afk = a.args.includes('--afk');
    const row = pairArm(a.id, pairedFolders[a.id]!.runs, folders[a.id]!.runs, (r) => r.end?.reason === 'died', () => NaN, [], afk ? (r) => stood(r)?.diedAfter ?? NaN : undefined);
    const tiers = a.args.includes('--climb') ? tierPairs(pairedFolders[a.id]!.runs, folders[a.id]!.runs) : undefined;
    paired.push({ ...row, ...(tiers && { tiers, moves: row.moves || tiers.p < PAIRED_P }) });
    warnings.push(...provenanceWarnings(`paired base's ${a.id}`, pairedFolders[a.id]!.prov, null, 1));
  }
  for (const a of arms.filter((a) => folders[a.id] && pairedFolders[a.id] && fromActOf(a.args) > 1)) {
    const from = fromActOf(a.args);
    // A continued or saved hero's deaths are past Normal (as targets.ts counts them); an AFK arm's, her time to death.
    const past = a.args.includes('--continue') || a.args.includes('--saved');
    const died = (r: CurveRun) => r.end?.reason === 'died' && (!past || (r.probe?.deaths.at(-1)?.act ?? 0) >= 6);
    const afk = a.args.includes('--afk') || a.args.includes('--afk-from');
    const acts = Array.from({ length: (past ? 15 : 5) - from + 1 }, (_, i) => from + i).filter((act) => !past || act >= 6);
    paired.push(pairArm(a.id, pairedFolders[a.id]!.runs, folders[a.id]!.runs, died, (r, act) => actPace(r, act)?.pt ?? NaN, acts, afk ? (r) => stood(r)?.diedAfter ?? NaN : undefined));
    const base = pairedFolders[a.id]!.prov;
    const batch = folders[a.id]!.prov;
    warnings.push(...provenanceWarnings(`paired base's ${a.id}`, base, null, from));
    const baseCommits = new Set(base.sources.map((s) => s.commit));
    if (mergeBase && baseCommits.size && ![...baseCommits].some((c) => mergeBase.startsWith(c) || c.startsWith(mergeBase))) warnings.push(`paired ${a.id}: the base's runs were played on ${sourcesText(base)}, not on the merge base with main \`${mergeBase}\``);
    if (base.playedAt && batch.playedAt && Math.abs(Date.parse(base.playedAt) - Date.parse(batch.playedAt)) > 24 * 3_600_000) warnings.push(`paired ${a.id}: the base was played ${base.playedAt.slice(0, 10)} and the batch ${batch.playedAt.slice(0, 10)}: play both the same day`);
  }
  if (!paired.length) warnings.push(`--paired ${shown(pairedDir)}: no arm from act-start checkpoints in both folders to pair`);
}

// The rewarded twins (HOR-1638): each twin played against its pair (CAIN_PAIRS), run by run on the same heroes.
const twinsDir = resolve(opt('twins', out));
const twinFolders = existsSync(twinsDir) ? (twinsDir === out ? readArms(out) : readArms(twinsDir)) : null;
const twins: (PairedArm & { tiers?: ReturnType<typeof tierPairs> })[] = [];
for (const a of arms.filter((a) => folders[a.id] && a.id in CAIN_PAIRS)) {
  const pair = CAIN_PAIRS[a.id as CainArmId];
  const base = twinFolders?.[pair];
  if (!base) {
    warnings.push(`twin ${a.id}: no ${pair} runs in ${shown(twinsDir)} to pair it with`);
    continue;
  }
  const from = fromActOf(a.args);
  const past = a.args.includes('--continue') || a.args.includes('--saved');
  const died = (r: CurveRun) => r.end?.reason === 'died' && (!past || (r.probe?.deaths.at(-1)?.act ?? 0) >= 6);
  const afk = a.args.includes('--afk') || a.args.includes('--afk-from');
  const acts = Array.from({ length: (past ? 15 : 5) - from + 1 }, (_, i) => from + i).filter((act) => !past || act >= 6);
  const row = pairArm(a.id, base.runs, folders[a.id]!.runs, died, (r, act) => actPace(r, act)?.pt ?? NaN, acts, afk ? (r) => stood(r)?.diedAfter ?? NaN : undefined, twinKey);
  twins.push({ ...row, arm: `${a.id} / ${pair}`, ...(a.args.includes('--climb') && { tiers: tierPairs(base.runs, folders[a.id]!.runs) }) });
}

// Cain's quests (HOR-1638): each one's completion rate by arm, and its windowed quests' clocks.
const rates = Object.fromEntries(arms.filter((a) => folders[a.id]).map((a) => [a.id, questRates(folders[a.id]!.runs)]));

const count = (v: string) => judged.filter((j) => j.verdict === v).length;
const gates = judged.filter((j) => j.target.gate);
const all = Object.values(folders).reduce((n, f) => n + f!.runs.length, 0);
const errored = Object.values(folders).reduce((n, f) => n + f!.errored, 0);
const wall = Object.values(folders).reduce((n, f) => n + f!.wallMinutes, 0);
// Only the invocations that played runs (HOR-1145: one that played none named its commit all the same).
const playedOn = [...new Set(Object.values(folders).flatMap((f) => f!.commits))];
const fresh = now.fresh ?? [];
// This check's own fresh Normal Act I, raw, against the anchor the table reads P/T on.
const ownAnchor = median(fresh.map((r) => actPace(r, 1)?.pt ?? NaN));
// The field at its busiest act (summary.ts fieldLines: an act's census at its 90th percentile), the median fresh run's.
const busiest = [1, 2, 3, 4, 5]
  .map((act) => ({ act, alive: median(fresh.map((r) => fieldLines(r.probe?.census ?? []).find((l) => l.act === act)?.alive ?? NaN)) }))
  .filter((b) => Number.isFinite(b.alive))
  .sort((a, b) => b.alive - a.alive)[0];
const left = TARGETS.filter((t) => !judged.some((j) => j.target === t));

// The parity check's verdict, if it played into this folder (headless/parity.ts).
const parityFile = join(out, 'parity', 'parity.md');
const parityMatch = existsSync(parityFile) ? /(\d+) of (\d+) runs the same/.exec(readFileSync(parityFile, 'utf8')) : null;
const parityResult = parityMatch ? { same: Number(parityMatch[1]), total: Number(parityMatch[2]) } : null;
const parityFailed = !!parityResult && (!parityResult.total || parityResult.same < parityResult.total);
const engines = [...new Set(Object.values(folders).flatMap((f) => f!.engines))];

const lines = [
  `# Pacing check${quick ? ' (quick)' : named.length ? ` (${arms.map((a) => a.id).join(', ')})` : ''}, ${today}`,
  '',
  `On \`${commit}\`${dirty ? ' with uncommitted changes' : ''}${playedOn.length ? `; runs played by invocations on ${playedOn.map((c) => `\`${c}\``).join(', ')}` : ''}. ${all} runs in \`${shown(out)}\`${errored ? `, ${errored} errored and left out` : ''}${wall ? `, ${wall.toFixed(1)} minutes of wall time` : ''}.`,
  '',
  ...(warnings.length ? ['**Where the runs came from: read these before the table** (HOR-1145).', '', ...warnings.map((w) => `- **WARNING** ${w}`), ''] : []),
  table(judged, main),
  '',
  `${count('PASS')} PASS, ${count('WARN')} WARN, ${count('FAIL')} FAIL. An act's value in bold is outside its target. A WARN is outside it by no more than the measure's noise (targets.ts \`near\`).`,
  ...(gates.length ? ['', `The hard gate (the user's 18 Oct goal: standing still from an act's start, dead within its limit; targets.ts \`gate\`): ${gates.map((j) => `${j.target.id} ${j.verdict}`).join(', ')}.`] : []),
  '',
  ...arms.filter((a) => folders[a.id]).map((a) => `- **${a.id}** (${folders[a.id]!.runs.length} runs${folders[a.id]!.errored ? `, ${folders[a.id]!.errored} errored` : ''}${folders[a.id]!.prov.missed ? `, ${folders[a.id]!.prov.missed} left out: no checkpoint` : ''}, played on ${sourcesText(folders[a.id]!.prov) || 'nothing'}): ${a.what}.`),
  `- P/T is against ${PT_ANCHOR} raw (targets.ts PT_ANCHOR). This check's own fresh Normal Act I is ${Number.isFinite(ownAnchor) ? `${ownAnchor.toFixed(1)} raw, ${(ownAnchor / PT_ANCHOR).toFixed(2)} on that scale` : 'not measured'}.`,
  `- Not measured: frame time at the field's peak. The matrix steps the world with the ticker stopped, so it draws no frames, on SwiftShader; npm run perf:long measures frames.${busiest ? ` The field at its busiest: ${Math.round(busiest.alive)} alive in Act ${['I', 'II', 'III', 'IV', 'V'][busiest.act - 1]} (its census's 90th percentile, the median fresh run).` : ''}`,
  ...(left.length ? [`- Not judged (their arms weren't played${quick ? ': --quick plays the fresh arm alone' : named.length ? ': --arms played the others alone' : ''}): ${left.map((t) => t.measure).join('; ')}.`] : []),
  ...(engines.length ? [`- Played in ${engines.map((e) => (e === 'node' ? 'Node (headless/worker.ts)' : 'headless Chrome')).join(' and ')}.`] : []),
  ...(parityResult ? [`- Parity (Chrome against Node, seeded and pinned, \`${shown(parityFile)}\`): ${parityResult.same} of ${parityResult.total} runs the same to the bit${parityFailed ? '. **FAILED**: a run in Node no longer plays as in Chrome; its numbers here are suspect until that is understood' : ''}.`] : []),
  ...(mainFolders ? [`- Main: \`${shown(baselineDir)}\` (${Object.values(mainFolders).reduce((n, f) => n + f!.runs.length, 0)} runs), ${baseline!.line}, judged the same way.`] : []),
  ...(paired.length
    ? [
        '',
        `## The paired gate, against \`${shown(pairedDir)}\``,
        '',
        `Each run here against the run of the same id there, which started as the same hero (its checkpoint). Deaths are a continued or saved hero's past Normal; P/T is this run's over that one's, the median of the pairs (×1 is no change), with the pairs lower and higher; AFK is seconds from the act she stood still from to her death. A sign test on the pairs that differ: **MOVES** is p < 0.05 on any of them.${mergeBase ? ` The merge base with main is \`${mergeBase}\`.` : ''}`,
        '',
        pairedTable(paired),
        ...paired.filter((t) => t.tiers).map((t) => `\n${t.arm}: the tier reached, base → batch: median ${t.tiers!.base} → ${t.tiers!.twin} over ${t.tiers!.pairs} pairs (higher ${t.tiers!.higher} / lower ${t.tiers!.lower}, p ${t.tiers!.p.toFixed(3)})${t.tiers!.p < PAIRED_P ? ': **MOVES**' : ''}.`),
      ]
    : []),
  ...(twins.length
    ? [
        '',
        `## Cain's rewarded twins, against \`${shown(twinsDir)}\``,
        '',
        "Each twin's run (the veteran with every one of Cain's gifts used: targets.ts CAIN_ARMS) against its pair's run of the same hero without them, as the paired gate sets them. The twin is the batch here: P/T over ×1 and AFK later are the gifts' ease. **MOVES** is p < 0.05 on any of them.",
        '',
        pairedTable(twins),
        ...twins.filter((t) => t.tiers).map((t) => `\n${t.arm}: the climb's tier reached, pair → twin: median ${t.tiers!.base} → ${t.tiers!.twin} over ${t.tiers!.pairs} pairs (higher ${t.tiers!.higher} / lower ${t.tiers!.lower}, p ${t.tiers!.p.toFixed(3)}); the best tenth of the twin's ${t.tiers!.best}.`),
      ]
    : []),
  ...(Object.keys(rates).length
    ? ['', "## Cain's quests", '', "Each quest's completion rate by arm: the share of its runs the report-only engine (src/game/quests.ts) says would have completed it. The gate to Cain's being freed is ignored, so each is the quest's own rate.", '', questTable(rates, Object.fromEntries(arms.filter((a) => folders[a.id]).map((a) => [a.id, folders[a.id]!.runs.length]))), '', windowTable(Object.fromEntries(arms.filter((a) => folders[a.id]).map((a) => [a.id, folders[a.id]!.runs]))), '', oneTreeTable(Object.fromEntries(arms.filter((a) => folders[a.id]).map((a) => [a.id, folders[a.id]!.runs])))]
    : []),
];
const md = lines.join('\n');
mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'pacing-check.md'), md + '\n');
writeFileSync(
  join(out, 'pacing-check.json'),
  JSON.stringify(
    {
      date: today,
      commit,
      dirty,
      playedOn,
      anchor: PT_ANCHOR,
      ownAnchor,
      arms: Object.fromEntries(Object.entries(folders).map(([id, f]) => [id, { runs: f!.runs.length, errored: f!.errored, commits: f!.commits, missed: f!.prov.missed, sources: f!.prov.sources, unstamped: f!.prov.unstamped, wallMinutes: f!.wallMinutes }])),
      warnings,
      ...(baseline && { baseline: { dir: shown(baselineDir), ...baseline.info } }),
      ...(paired.length && { paired: { dir: shown(pairedDir), mergeBase, arms: paired } }),
      ...(twins.length && { twins: { dir: shown(twinsDir), arms: twins } }),
      quests: rates,
      ...(parityResult && { parity: parityResult }),
      engines,
      targets: judged.map((j) => ({ id: j.target.id, measure: j.target.measure, arms: j.target.arms, band: j.target.band, near: j.target.near, unit: j.target.unit, verdict: j.verdict, value: j.value, parts: j.parts })),
      ...(main && { main: main.map((j) => ({ id: j.target.id, verdict: j.verdict, value: j.value, parts: j.parts })) }),
    },
    null,
    1,
  ),
);
console.log(md);
process.exit(errored || parityFailed || (flag('strict') && count('FAIL')) ? 1 : 0);
