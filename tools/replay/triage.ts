/**
 * A refused run triaged with no one looking (HOR-8182): its job replayed as the box plays it (the run's build, the sim
 * pack of its game data), then again with its art changed, and what it found set against the known causes' shapes
 * (signatures.ts), so a refusal of a known cause is labelled with its ticket and only the rest are traced by hand
 * (docs/runbooks/moderation.md).
 *
 *   node tools/replay/triage.ts <job.json> [--refusal "<the refusal's reason>"] [--verdict <the box's verdict.json>]
 *     [--claims <claims.json>] [--guard <guard.json | look.json>] [--build-root <dir>] [--probes withheld,late|none]
 *     [--late-ms 3000] [--full] [--keep <dir>] [--json <out.json>] [--any-data]
 *
 * - `<job.json>`: the run's job as the box was handed it (online/src/replayJob.ts ReplayJob: check.ts keeps them with
 *   D2S_KEEP_JOBS, the box's replayer sends them).
 * - `--refusal` / `--verdict`: what refused it, as the moderation log or the box's verdict says (`parted.why`, or the
 *   account object's judgment: "item X was never made as claimed"). Without either, this replay's own parting.
 * - `--claims`: what the run claimed (replayJob.ts RunClaims): its verdict judged as the account object judges it, and a
 *   claimed item's version set against her start save's.
 * - `--guard`: the page's guard failures (HOR-8129): a batch's `guardFails` ({count, first}), or `online-mod look`'s
 *   answer, whose row for this run is read.
 * - `--build-root`: the run's build, a checkout of its commit (the box's `builds/<id>`); this checkout unless said.
 * - The game data: this checkout's extraction's sim pack, or `D2S_SIM_PACK=<file>` (the box's `packs/<hash>`, its
 *   `sim/<hash>.pack.gz`). A job on other data stops it (simPack.ts wrongData) unless `--any-data`.
 * - `--probes`: the replays played again with the art changed (`withheld`: no picture of D2's, env.ts D2S_ART_WITHHELD;
 *   `late`: every file `--late-ms` late, D2S_FILE_LATE). `withheld` unless said; `none` for the box's replay alone.
 * - `--full`: every replay traced in full (D2S_TRACE_FULL), so a split names its first field. Slower.
 *
 * Prints the report, and exits 0 for a known cause or a mode's rule (signatures.ts `rule`), 2 for unknown, 3 where the replay couldn't run, 1 on its own failure.
 * Each replay is a worker process of its own (worker.ts), one at a time: what one replay costs, times the probes.
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { itemHash, judge, type ReplayJob, type ReplayVerdict, type RunClaims } from '../../online/src/replayJob.ts';
import { readTurns, type LoggedTurn } from '../../src/game/inputLog.ts';
import type { Command } from '../../src/game/commands.ts';
import { tempDir } from '../tempDir.ts';
import { isReady, link, unpack, type Bundle } from './format.ts';
import { actsOf } from './play.ts';
import { localPack, packFrom, wrongData } from './simPack.ts';
import { findingOf, matchAll, type CommandName, type Evidence, type Finding, type Match, type Outcome, type PartingBatch } from './signatures.ts';
import { firstField, readTrace } from './trace.ts';
import { readWhy, type Why } from './why.ts';

const root = fileURLToPath(new URL('../..', import.meta.url));

/** The ticks before a parting whose commands the evidence keeps (5 s), beside its batch's own. */
export const BEFORE_TICKS = 150;

// ——— Reading a job ———

/** A command as the evidence says it: `game.stop(pause)`, `gear.sell`. */
export function commandName(c: Command | unknown): CommandName {
  const x = c as { screen?: string; game?: string; call?: string; args?: unknown[] };
  if (x.game) return `game.${x.game}${x.game === 'stop' ? `(${(x.args ?? []).map(String).join(',')})` : ''}`;
  if (x.screen) return `${x.screen}.${x.call ?? '?'}`;
  return '?';
}

/** The page's platform family its act headers name (platform.ts, Game.ts beginActLog), or null. */
export function platformOf(job: Pick<ReplayJob, 'acts'>): string | null {
  for (const a of job.acts) {
    const p = (a.header as { platform?: unknown } | null)?.platform;
    if (typeof p === 'string' && p) return p;
  }
  return null;
}

/** Each act's ticks in the order a replay plays (and traces) them: the trace's line i is `ticks[i]`'s world. */
export function traceTicks(job: ReplayJob, read = readTurns): { act: number; tick: number }[] {
  const got = actsOf(job, read);
  if (!('acts' in got)) return [];
  const out: { act: number; tick: number }[] = [];
  let run = 0;
  for (const [n, act] of [...got.acts.entries()].sort((a, b) => a[0] - b[0])) {
    const from = act.from < 0 ? run : act.from;
    for (let t = 0; t < act.turns.length; t++) out.push({ act: n, tick: from + t });
    run = from + act.turns.length;
  }
  return out;
}

/** The batch a parting names, as the job holds it, with where it stands in its act. */
export function partingBatch(job: ReplayJob, n: number | null, act: number | null): PartingBatch | null {
  if (n === null) return null;
  const at = job.batches.findIndex((b) => b.n === n && (act === null || b.act === act));
  if (at < 0) return null;
  const b = job.batches[at];
  const mine = job.batches.filter((x) => x.act === b.act);
  const before = job.batches.slice(0, at).reverse().find((x) => x.act === b.act && x.sum !== null);
  const last = mine.reduce((m, x) => Math.max(m, x.from + x.count), 0);
  const lastAct = Math.max(...job.batches.filter((x) => x.sum !== null).map((x) => x.act));
  const counted = mine.filter((x) => x.sum !== null);
  return {
    n: b.n,
    act: b.act,
    from: b.from,
    count: b.count,
    sameSumAsBefore: !!before && before.sum !== null && b.sum !== null && before.sum >>> 0 === b.sum >>> 0,
    atActEnd: b.from + b.count === last && (b.count === 0 || mine.filter((x) => x.count > 0).at(-1) === b),
    lastAct: b.act === lastAct,
    ordinal: counted.indexOf(b) + 1,
  };
}

/** The commands logged from `from` to `to` (run ticks) in act `act`. */
export function commandsIn(job: ReplayJob, act: number, from: number, to: number, read = readTurns): CommandName[] {
  const got = actsOf(job, read);
  if (!('acts' in got)) return [];
  const a = got.acts.get(act);
  if (!a || a.from < 0) return [];
  const out: CommandName[] = [];
  a.turns.forEach((turn: LoggedTurn, t) => {
    const tick = a.from + t;
    if (tick >= from && tick <= to) for (const c of turn.commands ?? []) out.push(commandName(c));
  });
  return out;
}

/** A save action's kind, from its key (stable JSON of actionCheck.ts readAction). */
export function actionKind(key: string): string {
  try {
    const k = (JSON.parse(key) as { kind?: unknown }).kind;
    return typeof k === 'string' ? k : '?';
  } catch {
    return '?';
  }
}

/** The item a save holds by `id`, wherever it lies (as runPatch.ts itemsOf walks it), or null. */
export function itemIn(save: unknown, id: string): Record<string, unknown> | null {
  if (Array.isArray(save)) {
    for (const v of save) {
      const f = itemIn(v, id);
      if (f) return f;
    }
    return null;
  }
  if (!save || typeof save !== 'object') return null;
  const r = save as Record<string, unknown>;
  if (r.id === id && typeof r.base === 'string') return r;
  for (const v of Object.values(r)) {
    const f = itemIn(v, id);
    if (f) return f;
  }
  return null;
}

/** The page's guard failures for `run` from a batch's `guardFails` or `online-mod look`'s answer, or null. */
export function guardOf(raw: unknown, run: string): Evidence['guard'] {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, any>;
  if (typeof r.count === 'number') return { count: r.count, first: r.first ?? null };
  for (const a of r.accounts ?? []) {
    for (const g of a.guardFails ?? []) {
      if (g.run !== run) continue;
      return { count: g.count, first: g.first_where ? { where: g.first_where, act: g.first_act, tick: g.first_tick } : null };
    }
  }
  return null;
}

/** A verdict as the evidence reads it. */
export function outcomeOf(v: ReplayVerdict): Outcome {
  return {
    parted: v.parted ? { act: v.parted.act, tick: v.parted.tick, why: readWhy(v.parted.why), ...(v.parted.steps && { steps: v.parted.steps }) } : null,
    agreed: v.agreed ?? [],
    error: v.error ?? null,
    unplayable: v.unplayable ?? null,
    lastBosses: v.lastBosses ?? [],
    end: v.end ?? null,
  };
}

/** Where two traces' worlds first part (their checksums), as a run's act and tick, and the first field there. */
export function splitOf(a: string, b: string, ticks: { act: number; tick: number }[]): { act: number; tick: number; field: string | null } | null {
  const x = readTrace(a);
  const y = readTrace(b);
  const n = Math.min(x.length, y.length);
  for (let i = 0; i < n; i++) {
    if (x[i].all === y[i].all) continue;
    const at = ticks[i] ?? { act: -1, tick: i };
    const field = x[i].detail && y[i].detail ? firstField(x[i].detail!, y[i].detail!) : null;
    return { ...at, field };
  }
  return null;
}

/** What the job, the replays and what was said of the run come to: the evidence the signatures read. */
export async function evidenceOf(
  job: ReplayJob,
  replay: { verdict: ReplayVerdict; trace: string | null },
  probes: { probe: 'withheld' | 'late'; verdict: ReplayVerdict; trace: string | null }[],
  said: { refusal?: string | null; claims?: RunClaims | null; guard?: unknown } = {},
): Promise<Evidence> {
  const start = JSON.parse(job.start) as Record<string, any>;
  const ticks = probes.length ? traceTicks(job) : [];
  const box = outcomeOf(replay.verdict);
  // The refusal: as said, else the account object's judgment of this replay against the claims, else none.
  let refusal: Why | null = said.refusal ? readWhy(said.refusal) : null;
  if (!refusal && said.claims) {
    const j = judge(replay.verdict, said.claims);
    if (j.kind === 'refused') refusal = readWhy(`act ${j.act}: ${j.why}`);
  }
  const reason = refusal ?? box.parted?.why ?? null;
  const partAct = refusal?.act ?? box.parted?.act ?? null;
  const batch = partingBatch(job, reason?.batch ?? null, partAct);
  const tick = box.parted?.tick ?? (batch ? batch.from + batch.count : null);
  const act = batch?.act ?? partAct;
  const commandsBefore = act !== null && tick !== null ? commandsIn(job, act, Math.min(batch?.from ?? tick, tick - BEFORE_TICKS), tick) : [];
  const tail = act !== null ? (job.acts.find((a) => a.n === act)?.tail ?? []).map(commandName) : [];
  const ev: Evidence = {
    run: job.run,
    cls: job.cls,
    kind: job.kind,
    mode: job.mode,
    build: job.build,
    platform: platformOf(job),
    guard: guardOf(said.guard, job.run),
    refusal,
    replay: box,
    art: probes.map((p) => ({ probe: p.probe, outcome: outcomeOf(p.verdict), split: replay.trace && p.trace ? splitOf(replay.trace, p.trace, ticks) : null })),
    batch,
    commandsBefore,
    tail,
    actions: (job.actions ?? []).map((a) => actionKind(a.key)),
    hireling: !!(start.mercs?.[job.cls] as { active?: string } | undefined)?.active,
  };
  if (reason?.kind === 'item' && reason.detail) {
    const item = itemIn(start, reason.detail);
    const claim = said.claims?.items.find((i) => i.id === reason.detail);
    ev.claimedItem = { inStart: !!item, stack: !!item && typeof item.count === 'number', claimedIsStart: item && claim ? (await itemHash(item)) === claim.hash : null };
  }
  return ev;
}

// ——— Playing it ———

/** The public folder a job's page reads, as the service lays it out (service.ts publicFor): the build's files and the pack's d2/. */
function publicFolder(pack: Bundle, buildRoot: string, work: string): string {
  unpack(pack, join(work, 'pack'));
  const pub = join(work, 'public');
  mkdirSync(pub, { recursive: true });
  const own = join(buildRoot, 'public');
  if (existsSync(own)) for (const name of readdirSync(own)) if (name !== 'd2') link(join(own, name), join(pub, name));
  link(join(work, 'pack', 'd2'), join(pub, 'd2'));
  return pub;
}

/** `job` played once by the build's worker (worker.ts), traced into `trace` where given: its verdict and trace. */
async function playOnce(job: ReplayJob, buildRoot: string, publicDir: string, env: NodeJS.ProcessEnv, trace: string | null): Promise<{ verdict: ReplayVerdict; trace: string | null }> {
  const child = spawn(process.execPath, ['--max-old-space-size=3072', join(buildRoot, 'tools/replay/worker.ts'), '--build', 'dev'], {
    cwd: buildRoot,
    env: { ...env, ...(trace && { D2S_TRACE_SUMS: trace }) },
    stdio: ['pipe', 'pipe', 'inherit'],
  });
  const lines = createInterface({ input: child.stdout! })[Symbol.asyncIterator]();
  child.stdin!.write(`${JSON.stringify({ job, publicDir })}\n`);
  let verdict: ReplayVerdict | null = null;
  for (;;) {
    const { value, done } = await lines.next();
    if (done) break;
    if (isReady(value)) continue;
    try {
      verdict = (JSON.parse(value) as { verdict?: ReplayVerdict }).verdict ?? null;
    } catch {
      continue;
    }
    if (verdict) break;
  }
  child.stdin!.end();
  await new Promise((done) => child.on('exit', done));
  if (!verdict) throw new Error('the worker ended with no verdict');
  const file = trace ? `${trace}-${job.run}-replay.json` : null;
  return { verdict, trace: file && existsSync(file) ? readFileSync(file, 'utf8') : null };
}

/** The whole triage of one job: its replays, the evidence, the matches and the finding. */
export async function triage(
  job: ReplayJob,
  opts: { buildRoot?: string; pack: Bundle; probes?: ('withheld' | 'late')[]; lateMs?: number; full?: boolean; keep?: string | null; refusal?: string | null; claims?: RunClaims | null; guard?: unknown },
): Promise<{ evidence: Evidence; matches: Match[]; finding: Finding }> {
  const buildRoot = resolve(opts.buildRoot ?? root);
  const work = opts.keep ? (mkdirSync(opts.keep, { recursive: true }), opts.keep) : tempDir('replay-triage');
  const publicDir = publicFolder(opts.pack, buildRoot, mkdirSyncP(join(work, 'files')));
  // The worker's own: no job written, no parting kept, no full-art public folder (a diagnosis that isn't the box's).
  const { D2S_KEEP_JOBS: _k, D2S_KEEP_ALL: _a, D2S_REPLAY_FULL_ART: _f, D2S_ART_WITHHELD: _w, D2S_FILE_LATE: _l, D2S_TRACE_SUMS: _t, ...base } = process.env;
  const env: NodeJS.ProcessEnv = { ...base, D2S_TRACE_FLOOR: '1', ...(opts.full && { D2S_TRACE_FULL: '1' }) };
  const probes = opts.probes ?? ['withheld'];
  const replay = await playOnce(job, buildRoot, publicDir, env, join(work, 'box'));
  const played: { probe: 'withheld' | 'late'; verdict: ReplayVerdict; trace: string | null }[] = [];
  // A replay that couldn't start has nothing to set its art against.
  if (!replay.verdict.unplayable && !(replay.verdict.error && !replay.verdict.parted)) {
    for (const probe of probes) {
      const extra = probe === 'withheld' ? { D2S_ART_WITHHELD: '1' } : { D2S_FILE_LATE: String(opts.lateMs ?? 3000) };
      played.push({ probe, ...(await playOnce(job, buildRoot, publicDir, { ...env, ...extra }, join(work, probe))) });
    }
  }
  const evidence = await evidenceOf(job, replay, played, { refusal: opts.refusal, claims: opts.claims, guard: opts.guard });
  const matches = matchAll(evidence);
  return { evidence, matches, finding: findingOf(evidence, matches) };
}

function mkdirSyncP(dir: string) {
  mkdirSync(dir, { recursive: true });
  return dir;
}

// ——— The report ———

/** The report as a moderator reads it: the first parting, the page's side, the art probes, the matches, the verdict. */
export function reportOf(e: Evidence, matches: Match[], f: Finding): string {
  const lines: string[] = [];
  const said = (w: Why | null) => (w ? `${w.kind}${w.batch !== null ? `, batch ${w.batch}` : ''}${w.parts.length ? `, parts ${w.parts.join(', ')}` : ''}${w.subs.length ? `, fields ${w.subs.join(', ')}` : ''}${w.numbers.length ? `, ${w.numbers.map((n) => `${n.key} ${n.sent}/${n.replayed}`).join(', ')}` : ''}${w.detail ? `: ${w.detail}` : ''}${w.apart ? `, the worlds already apart between ticks ${w.apart[0]} and ${w.apart[1]}` : ''}` : 'none');
  lines.push(`run ${e.run} (${e.cls}, ${e.mode}, ${e.kind}), page ${e.platform ?? 'platform unknown'}`);
  lines.push(`refusal: ${e.refusal ? e.refusal.text : '(none given)'}`);
  const p = e.replay.parted;
  lines.push(`replay as the box: ${e.replay.unplayable ? `unplayable (${e.replay.unplayable})` : p ? `parts at act ${p.act} tick ${p.tick}: ${said(p.why)}` : e.replay.error ? `error: ${e.replay.error}` : `agreed (acts ${e.replay.agreed.join(', ')})`}`);
  // The act's opening steps (HOR-9268): each step compared, the run's tick and the parts apart there ("-": agreed, "all":
  // every one of the nine).
  if (p?.steps) lines.push(`  the act's opening steps: first apart at tick ${p.steps.tick} in ${p.steps.parts.join(', ')}; ${p.steps.steps.map(([t, parts]) => `${t} ${parts.length === 9 ? 'all' : parts.length ? parts.join('+') : '-'}`).join(', ')}`);
  if (e.batch) lines.push(`  batch ${e.batch.n}: act ${e.batch.act}, ticks ${e.batch.from}+${e.batch.count}, checked batch ${e.batch.ordinal} of its act${e.batch.atActEnd ? ', at its end' : ''}${e.batch.sameSumAsBefore ? ', the checksum of the batch before it' : ''}${e.batch.lastAct ? ', the last act' : ''}`);
  if (e.commandsBefore.length) lines.push(`  commands before it: ${e.commandsBefore.slice(-12).join(', ')}`);
  if (e.tail.length) lines.push(`  the act's tail: ${e.tail.slice(-12).join(', ')}`);
  lines.push(`guard failures: ${e.guard ? `${e.guard.count}${e.guard.first ? `, first ${e.guard.first.where} at act ${e.guard.first.act} tick ${e.guard.first.tick}` : ''}` : 'none said'}`);
  for (const a of e.art ?? []) lines.push(`art ${a.probe}: ${a.outcome.parted ? `parts at act ${a.outcome.parted.act} tick ${a.outcome.parted.tick}` : a.outcome.error ? `error: ${a.outcome.error}` : 'agrees'}; ${a.split ? `its world parts from the box's at act ${a.split.act} tick ${a.split.tick}${a.split.field ? ` (${a.split.field})` : ''}` : 'the same world at every tick'}`);
  for (const m of matches) lines.push(`match ${m.confidence}: ${m.ticket} ${m.id}: ${m.why}`);
  if (f.verdict === 'known') lines.push(`VERDICT: ${f.ticket} (${f.confidence}): ${f.cause}`);
  else if (f.verdict === 'rule') lines.push(`VERDICT: the rule's (${f.ticket}, ${f.confidence}): ${f.cause}`);
  else lines.push(`VERDICT: ${f.verdict}: ${f.why}`);
  return lines.join('\n');
}

/** The finding as one line for the moderation log's reason (500 characters at most there). */
export function lineOf(f: Finding): string {
  const text = f.verdict === 'known' ? `triage: ${f.ticket} ${f.id} (${f.confidence}): ${f.why}` : f.verdict === 'rule' ? `triage: rule ${f.ticket} ${f.id} (${f.confidence}): ${f.why}` : f.verdict === 'unknown' ? `triage: unknown: ${f.why}${f.leads.length ? `; leads ${f.leads.map((l) => `${l.ticket} ${l.id} (${l.confidence})`).join(', ')}` : ''}` : `triage: ${f.verdict}: ${f.why}`;
  return text.slice(0, 500);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const valued = new Set(['refusal', 'verdict', 'claims', 'guard', 'build-root', 'probes', 'late-ms', 'json', 'keep']);
  const opt = (name: string) => {
    const i = args.indexOf(`--${name}`);
    return i >= 0 ? args[i + 1] : undefined;
  };
  const file = args.find((a, i) => !a.startsWith('--') && !(i > 0 && args[i - 1].startsWith('--') && valued.has(args[i - 1].slice(2))));
  if (!file) throw new Error('name a job file: node tools/replay/triage.ts <job.json>');
  const job = JSON.parse(readFileSync(file, 'utf8')) as ReplayJob;
  const readJson = (p?: string) => (p ? JSON.parse(existsSync(p) ? readFileSync(p, 'utf8') : p) : null);
  const boxVerdict = readJson(opt('verdict')) as ReplayVerdict | null;
  const refusal = opt('refusal') ?? (boxVerdict?.parted ? `act ${boxVerdict.parted.act}: ${boxVerdict.parted.why}` : null);
  const { makePack } = await import('./bundle.ts');
  const pack = localPack(makePack);
  const wrong = wrongData([job], pack.id, packFrom());
  if (wrong && !args.includes('--any-data')) throw new Error(wrong);
  const probes = (opt('probes') ?? 'withheld').split(',').filter((p) => p === 'withheld' || p === 'late') as ('withheld' | 'late')[];
  try {
    const { evidence, matches, finding } = await triage(job, {
      buildRoot: opt('build-root'),
      pack,
      probes,
      lateMs: Number(opt('late-ms') ?? 3000),
      full: args.includes('--full'),
      keep: opt('keep') ?? null,
      refusal,
      claims: readJson(opt('claims')) as RunClaims | null,
      guard: readJson(opt('guard')),
    });
    console.log(reportOf(evidence, matches, finding));
    if (opt('json')) writeFileSync(opt('json')!, JSON.stringify({ evidence, matches, finding, line: lineOf(finding) }, null, 1));
    process.exitCode = finding.verdict === 'known' || finding.verdict === 'rule' ? 0 : finding.verdict === 'error' ? 3 : finding.verdict === 'proven' ? 0 : 2;
  } catch (error) {
    console.error(`triage failed: ${(error as Error).message}`);
    process.exitCode = 1;
  }
}
