/**
 * The state of the game's balance (HOR-2954): npm run balance:state reads every source, and writes the report
 * (state-model.ts analyze) as JSON and Markdown. A source that's down or empty is written down as such, never fatal.
 *
 * Sources:
 *   - the live leaderboard's statistics, overall and by board (--api, default https://d2survivors.example/api/leaderboard);
 *   - product analytics: src/ and play/index.html searched for a client and for events it sends;
 *   - the gate's Terror push: the newest tools/harness/reports/baseline/push-*.json (--push <file>);
 *   - bot careers: the newest folder of matrix.ts --career runs under tools/harness/reports, here or in the main
 *     checkout (--career <dir>);
 *   - the ladder: tools/harness/reports/ladder's archetypes-<stage>.json and skills-<stage>.json, here or in the main
 *     checkout (--ladder <dir>), written by npm run balance:ladder and npm run balance:ladder -- skills;
 *   - Linear: open D2 Survivors issues and the last 14 days' [Balance] reports, through LINEAR_API_KEY, or a file of
 *     { source, fetchedAt, issues: [{ id, title, status, statusType, createdAt, labels }] } (--linear <file>), such as
 *     an agent writes from the Linear MCP;
 *   - the kits: src/game/classes/<class>.ts's skills (their damage lines and constants) and src/game/life.ts CHARSTATS.
 *
 * Writes (never over a dated snapshot: a second run the same day is <date>-state-2):
 *   docs/balance/<date>-state.json and .md   the dated snapshot, a record
 *   docs/balance/state-latest.json           the newest snapshot's JSON, at a path that doesn't move
 *   docs/balance-state.md                    the living page: the newest report
 *
 * Usage: npm run balance:state [-- --linear <file>] [--career <dir>] [--push <file>] [--ladder <dir>] [--api <url>]
 *   [--offline] [--date YYYY-MM-DD] [--dry]
 *   --offline  reads no network (the leaderboard and Linear's API are down for the report)
 *   --dry      prints the Markdown and writes nothing
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, relative, resolve } from 'node:path';
import {
  analyze,
  CLASSES,
  renderMarkdown,
  scanKit,
  scanLife,
  type ArchetypeRow,
  type CareerInput,
  type CareerRun,
  type Inputs,
  type LadderInput,
  type LinearInput,
  type LiveStats,
  type PushInput,
  type SkillLadderRow,
} from './state-model.ts';

const args = process.argv.slice(2);
const opt = (name: string) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : undefined);
const flag = (name: string) => args.includes(`--${name}`);
const offline = flag('offline');
const API = opt('api') ?? 'https://d2survivors.example/api/leaderboard';
const SITE = new URL(API).origin;
const ROOT = resolve(dirname(new URL(import.meta.url).pathname), '../..');
const git = (...a: string[]) => {
  try {
    return execFileSync('git', a, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return '';
  }
};
/** The main checkout, where git-ignored harness reports live when this runs in a worktree. */
const MAIN = (() => {
  const common = git('rev-parse', '--path-format=absolute', '--git-common-dir');
  return common ? dirname(common) : ROOT;
})();
const roots = [...new Set([ROOT, MAIN])];
/** A path as the report names it: relative to its checkout, said which when it's the main one seen from a worktree. */
const shown = (p: string) => (p.startsWith(ROOT + '/') ? relative(ROOT, p) : p.startsWith(MAIN + '/') ? `main checkout: ${relative(MAIN, p)}` : basename(p));
const readJson = <T>(file: string): T => JSON.parse(readFileSync(file, 'utf8')) as T;

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { signal: AbortSignal.timeout(20_000), headers: { accept: 'application/json' } });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return (await res.json()) as T;
}

async function readLive(): Promise<Inputs['live']> {
  const live: Inputs['live'] = { api: API, overall: null, boards: {}, error: null };
  if (offline) return { ...live, error: 'offline' };
  try {
    live.overall = await getJson<LiveStats>(`${API}/stats`);
  } catch (e) {
    return { ...live, error: String(e) };
  }
  for (const b of ['normal', 'nightmare', 'hell', 'tier-1', 'tier-5', 'tier-10', 'tier-20']) {
    try {
      live.boards[b] = await getJson<LiveStats>(`${API}/stats?board=${b}`);
    } catch (e) {
      live.boards[b] = null;
      live.error = `${live.error ? `${live.error}; ` : ''}${b}: ${String(e)}`;
    }
  }
  return live;
}

async function readBuild(): Promise<string | null> {
  if (!offline)
    try {
      return (await getJson<{ build: string }[]>(`${SITE}/changelog.json`))[0]?.build ?? null;
    } catch {
      /* the repo's below */
    }
  try {
    return readJson<{ build: string }[]>(join(ROOT, 'public/changelog.json'))[0]?.build ?? null;
  } catch {
    return null;
  }
}

function readPush(): PushInput | null {
  const given = opt('push');
  const dir = join(ROOT, 'tools/harness/reports/baseline');
  const file = given ? resolve(given) : existsSync(dir) ? readdirSync(dir).filter((f) => /^push-.*\.json$/.test(f)).sort().map((f) => join(dir, f)).at(-1) : undefined;
  if (!file || !existsSync(file)) return null;
  const p = readJson<Omit<PushInput, 'file'>>(file);
  return { file: shown(file), build: p.build, commit: p.commit, made: p.made, classes: p.classes };
}

/** Folders under tools/harness/reports (to depth 4) that hold matrix.ts --career runs, the newest first. */
function careerDirs(): string[] {
  const found: { dir: string; time: number }[] = [];
  const walk = (dir: string, depth: number) => {
    let entries: string[];
    try {
      entries = readdirSync(dir);
    } catch {
      return;
    }
    const runs = entries.filter((f) => f.includes('-career-') && f.endsWith('.json'));
    if (runs.length) found.push({ dir, time: Math.max(...runs.map((f) => statSync(join(dir, f)).mtimeMs)) });
    if (depth < 4) for (const e of entries) if (!e.includes('.') && statSync(join(dir, e), { throwIfNoEntry: false })?.isDirectory()) walk(join(dir, e), depth + 1);
  };
  for (const r of roots) walk(join(r, 'tools/harness/reports'), 0);
  return found.sort((a, b) => b.time - a.time).map((f) => f.dir);
}

function readCareer(): CareerInput | null {
  const given = opt('career');
  const candidates = given ? [resolve(given)] : careerDirs();
  for (const dir of candidates) {
    const runs: CareerRun[] = [];
    for (const f of readdirSync(dir).filter((x) => x.includes('-career-') && x.endsWith('.json'))) {
      try {
        const r = readJson<{ cls: string; build: string; career?: { attempts?: CareerRun['attempts'] } }>(join(dir, f));
        if (r.career?.attempts) runs.push({ cls: r.cls, build: r.build, attempts: r.career.attempts.map((a) => ({ difficulty: a.difficulty, outcome: a.outcome, seconds: a.seconds })) });
      } catch {
        /* a run cut off mid-write */
      }
    }
    // A folder with every class's smart career, or the one asked for.
    if (!given && new Set(runs.filter((r) => r.build === 'smart').map((r) => r.cls)).size < CLASSES.length) continue;
    let commit: string | null = null;
    let finished: string | null = null;
    try {
      const m = readJson<{ invocations: { commit?: string; finished?: string }[] }>(join(dir, 'matrix.json'));
      commit = m.invocations.at(-1)?.commit ?? null;
      finished = m.invocations.at(-1)?.finished ?? null;
    } catch {
      finished = new Date(statSync(dir).mtimeMs).toISOString();
    }
    return { dir: shown(dir), commit, finished, runs };
  }
  return null;
}

function readLadder(): LadderInput | null {
  const given = opt('ladder');
  const dirs = (given ? [resolve(given)] : roots.map((r) => join(r, 'tools/harness/reports/ladder'))).filter((d) => existsSync(d));
  const files = (dir: string) => readdirSync(dir).filter((f) => /^(archetypes|skills)-[\w]+\.json$/.test(f));
  const newest = dirs.filter((d) => files(d).length).sort((a, b) => Math.max(...files(b).map((f) => statSync(join(b, f)).mtimeMs)) - Math.max(...files(a).map((f) => statSync(join(a, f)).mtimeMs)))[0];
  if (!newest) return null;
  const archetypes: ArchetypeRow[] = [];
  const skills: SkillLadderRow[] = [];
  let time = 0;
  for (const f of files(newest)) {
    time = Math.max(time, statSync(join(newest, f)).mtimeMs);
    const rows = readJson<Record<string, unknown>[]>(join(newest, f));
    if (f.startsWith('archetypes-')) archetypes.push(...(rows as unknown as ArchetypeRow[]));
    else skills.push(...(rows as unknown as SkillLadderRow[]));
  }
  return { dir: shown(newest), date: new Date(time).toISOString(), archetypes, skills };
}

async function readLinear(): Promise<{ linear: LinearInput | null; error: string | null }> {
  const given = opt('linear');
  if (given) {
    try {
      return { linear: readJson<LinearInput>(resolve(given)), error: null };
    } catch (e) {
      return { linear: null, error: `--linear ${given}: ${String(e)}` };
    }
  }
  const key = process.env.LINEAR_API_KEY;
  if (!key || offline) return { linear: null, error: offline ? 'offline' : 'no LINEAR_API_KEY and no --linear <file>' };
  const query = `query($since: DateTimeOrDuration!) {
    open: issues(first: 250, filter: { project: { name: { eq: "D2 Survivors" } }, state: { type: { nin: ["completed", "canceled"] } } }) { nodes { identifier title createdAt state { name type } labels { nodes { name } } } }
    recent: issues(first: 250, filter: { project: { name: { eq: "D2 Survivors" } }, title: { startsWith: "[Balance]" }, createdAt: { gt: $since } }) { nodes { identifier title createdAt state { name type } labels { nodes { name } } } }
  }`;
  type Node = { identifier: string; title: string; createdAt: string; state: { name: string; type: string }; labels: { nodes: { name: string }[] } };
  try {
    const res = await fetch('https://api.linear.app/graphql', {
      method: 'POST',
      signal: AbortSignal.timeout(20_000),
      headers: { 'content-type': 'application/json', authorization: key },
      body: JSON.stringify({ query, variables: { since: '-P14D' } }),
    });
    const body = (await res.json()) as { data?: { open: { nodes: Node[] }; recent: { nodes: Node[] } }; errors?: unknown };
    if (!body.data) throw new Error(JSON.stringify(body.errors ?? res.status));
    const seen = new Set<string>();
    const issues = [...body.data.open.nodes, ...body.data.recent.nodes]
      .filter((n) => !seen.has(n.identifier) && seen.add(n.identifier))
      .map((n) => ({ id: n.identifier, title: n.title, status: n.state.name, statusType: n.state.type, createdAt: n.createdAt, labels: n.labels.nodes.map((l) => l.name) }));
    return { linear: { source: 'Linear API (LINEAR_API_KEY): open issues and the last 14 days\' [Balance] reports', fetchedAt: new Date().toISOString(), issues }, error: null };
  } catch (e) {
    return { linear: null, error: String(e) };
  }
}

function findAnalytics(): Inputs['analytics'] {
  const client = /posthog|plausible|umami|gtag\(|google-analytics|mixpanel|@amplitude|amplitude\.com|segment\.com/i;
  const event = /umami\.track|posthog\.capture|plausible\(|gtag\(\s*['"]event|mixpanel\.track|analytics\.track/;
  const out: Inputs['analytics'] = { clients: [], events: [] };
  const look = (p: string) => {
    const text = readFileSync(p, 'utf8');
    if (client.test(text)) out.clients.push(relative(ROOT, p));
    if (event.test(text)) out.events.push(relative(ROOT, p));
  };
  const walk = (dir: string) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (/\.(ts|tsx|js|html)$/.test(e.name)) look(p);
    }
  };
  walk(join(ROOT, 'src'));
  for (const page of ['play/index.html', 'index.html']) if (existsSync(join(ROOT, page))) look(join(ROOT, page));
  return out;
}

async function main() {
  const now = new Date().toISOString();
  const date = opt('date') ?? now.slice(0, 10);
  const kits = CLASSES.flatMap((c) => {
    const file = `src/game/classes/${c}.ts`;
    return scanKit(c, readFileSync(join(ROOT, file), 'utf8'), file);
  });
  const [live, build, lin] = await Promise.all([readLive(), readBuild(), readLinear()]);
  const inputs: Inputs = {
    now,
    commit: git('rev-parse', '--short', 'HEAD'),
    build,
    live,
    push: readPush(),
    career: readCareer(),
    ladder: readLadder(),
    linear: lin.linear,
    linearError: lin.error,
    kits,
    life: scanLife(readFileSync(join(ROOT, 'src/game/life.ts'), 'utf8')),
    analytics: findAnalytics(),
  };
  const report = { ...analyze(inputs), date };
  const balance = join(ROOT, 'docs/balance');
  let name = `${date}-state`;
  for (let n = 2; existsSync(join(balance, `${name}.json`)) || existsSync(join(balance, `${name}.md`)); n++) name = `${date}-state-${n}`;
  const regen = 'Regenerate: `npm run balance:state` (Linear through `LINEAR_API_KEY`, or `-- --linear <file>` written from the Linear MCP; see `tools/balance/state.ts`).';
  const snapshot = renderMarkdown(report, { json: `${name}.json`, title: `Balance state, ${date}` });
  const living = renderMarkdown(report, {
    json: 'balance/state-latest.json',
    title: 'The state of the balance',
    preface: [
      '<!-- covers:\n  tools/balance/state*.ts\n-->',
      '',
      `The newest balance report: every source by class and skill, the classes ranked, and buff proposals (HOR-2954). Written by \`npm run balance:state\`; the snapshot of this run is [${name}.md](balance/${name}.md), the data [balance/state-latest.json](balance/state-latest.json). ${regen}`,
    ],
  });
  if (flag('dry')) {
    console.log(living);
    return;
  }
  const json = JSON.stringify(report, null, 1) + '\n';
  writeFileSync(join(balance, `${name}.json`), json);
  writeFileSync(join(balance, `${name}.md`), snapshot + '\n');
  writeFileSync(join(balance, 'state-latest.json'), json);
  writeFileSync(join(ROOT, 'docs/balance-state.md'), living + '\n');
  for (const s of report.sources) console.log(`${s.id.padEnd(11)} ${s.status.padEnd(6)} ${s.trust.padEnd(14)} ${Object.entries(s.n).map(([k, v]) => `${k}=${v}`).join(' ')}`);
  console.log(`classes: ${[...report.classes].sort((a, b) => a.rank - b.rank).map((c) => `${c.id} ${c.liveIndex ?? '-'}`).join(', ')}`);
  console.log(`${report.proposals.length} proposals; wrote docs/balance/${name}.md and .json, docs/balance/state-latest.json, docs/balance-state.md`);
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(new URL(import.meta.url).pathname)) await main();
