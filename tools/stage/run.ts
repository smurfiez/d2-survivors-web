/**
 * The stage's moving parts (HOR-7871, deploy/stage.md): a checkout of each commit, the online server of one (server.ts)
 * on a stage's storage, the replay box of one (that commit's own tools/replay/service.ts), the bundles an update puts in
 * R2, and what each commit's update does (`updateOf`), read from that commit's own files.
 */
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { createWriteStream, existsSync, lstatSync, mkdirSync, readFileSync, readlinkSync, realpathSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { createServer as createHttpServer, request as httpRequest } from 'node:http';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { setTimeout as sleep } from 'node:timers/promises';
import { encodeBundle, FORMAT, type Bundle } from '../replay/format.ts';
import { dataHashOf, makePack } from '../replay/bundle.ts';
import { writeFileMade } from './stores.ts';

/** This checkout: the stage's own code. */
export const ROOT = resolve(import.meta.dirname, '../..');
/**
 * Where the stage's worktrees go: D2S_WORKTREES (a disk with room), else the git-ignored .stage/worktrees.
 */
export const WORKTREES = process.env.D2S_WORKTREES ?? join(ROOT, '.stage', 'worktrees');

export const git = (args: string[], cwd = ROOT) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
export const fullCommit = (ref: string) => git(['rev-parse', '--verify', `${ref}^{commit}`]);
export const short = (commit: string) => commit.slice(0, 9);

/** The extraction the stage plays by default: this checkout's public/d2, followed to its folder. */
export const extraction = () => realpathSync(join(ROOT, 'public/d2'));

/** `link` a symlink to `target`, made or pointed again. */
function linkTo(link: string, target: string) {
  if (existsSync(link) || (() => {
    try {
      return lstatSync(link).isSymbolicLink();
    } catch {
      return false;
    }
  })()) {
    if (lstatSync(link).isSymbolicLink() && readlinkSync(link) === target) return;
    if (!lstatSync(link).isSymbolicLink()) throw new Error(`${link} is a real folder, not the stage's link`);
    unlinkSync(link);
  }
  symlinkSync(target, link);
}

/**
 * A worktree of `commit` in WORKTREES (`stage-<9 hex>`), its node_modules this checkout's and its public/d2 `d2`: what the
 * stage plays that commit's pages, server and box from. Made once and kept for the next run (`removeCheckouts` clears
 * them).
 */
export function checkoutOf(commit: string, d2 = extraction()): string {
  const dir = join(WORKTREES, `stage-${short(commit)}`);
  if (!existsSync(join(dir, '.git'))) {
    mkdirSync(WORKTREES, { recursive: true });
    git(['worktree', 'add', '--detach', '--force', dir, commit]);
  } else if (git(['rev-parse', 'HEAD'], dir) !== commit) git(['checkout', '--detach', '--force', commit], dir);
  linkTo(join(dir, 'node_modules'), realpathSync(join(ROOT, 'node_modules')));
  mkdirSync(join(dir, 'public'), { recursive: true });
  linkTo(join(dir, 'public/d2'), d2);
  return dir;
}

/** Every stage worktree removed (`git worktree remove`), as the owner's clean-disk rule wants once a stage is done. */
export function removeCheckouts(commits: string[]) {
  for (const commit of new Set(commits)) {
    const dir = join(WORKTREES, `stage-${short(commit)}`);
    if (!existsSync(dir)) continue;
    for (const link of ['node_modules', 'public/d2']) {
      try {
        unlinkSync(join(dir, link));
      } catch {
        // Gone already.
      }
    }
    try {
      git(['worktree', 'remove', '--force', dir]);
    } catch {
      rmSync(dir, { recursive: true, force: true });
      git(['worktree', 'prune']);
    }
  }
}

/** Whether `file` in `checkout` holds `text`: how the stage reads what a commit's update does. */
const holds = (checkout: string, file: string, text: string) => existsSync(join(checkout, file)) && readFileSync(join(checkout, file), 'utf8').includes(text);

/**
 * What a commit's beta update does beside deploying its Worker (deploy/beta.sh, tools/replay/bundle.ts at that commit):
 * - `commitSims`: puts its simulation under its commit too (HOR-7841, replayer.ts `commitKey`), so runs replay on their own;
 * - `keepsBefore`: puts the build before it under that build's commit (beta.sh gate 4, `--commit-only`);
 * - `rebuildsBox`: rebuilds the replay box's service where it isn't this commit's (HOR-7845, format.ts `serviceSource`).
 */
export function updateOf(checkout: string) {
  return {
    commitSims: holds(checkout, 'online/src/replayer.ts', 'commitKey'),
    keepsBefore: holds(checkout, 'deploy/beta.sh', '--commit-only'),
    rebuildsBox: holds(checkout, 'tools/replay/bundle.ts', 'serviceSource'),
  };
}

// ——— Processes ———

export interface Started {
  child: ChildProcess;
  port: number;
  line: Record<string, unknown>;
}

const children = new Set<ChildProcess>();
process.on('exit', () => {
  for (const c of children) c.kill('SIGKILL');
});

/** A node script that says its port as a JSON line once it listens; its output kept in `log`. */
export function startNode(script: string, argv: string[], { cwd, log, env = process.env }: { cwd: string; log: string; env?: NodeJS.ProcessEnv }): Promise<Started> {
  mkdirSync(resolve(log, '..'), { recursive: true });
  const out = createWriteStream(log, { flags: 'a' });
  const child = spawn(process.execPath, [script, ...argv], { cwd, stdio: ['ignore', 'pipe', 'pipe'], env });
  children.add(child);
  child.on('exit', () => children.delete(child));
  child.stderr!.pipe(out);
  return new Promise((done, fail) => {
    let listening = false;
    createInterface({ input: child.stdout! }).on('line', (text) => {
      out.write(`${text}\n`);
      if (listening) return;
      try {
        const line = JSON.parse(text) as Record<string, unknown>;
        if (line.listening) {
          listening = true;
          done({ child, port: Number(line.listening), line });
        }
      } catch {
        // Its own log lines.
      }
    });
    child.on('exit', (code) => {
      if (!listening) fail(new Error(`${script} ended (${code}) before it listened: see ${log}`));
    });
  });
}

/** A child stopped, and waited for. */
export async function stopChild(child: ChildProcess, signal: NodeJS.Signals = 'SIGTERM') {
  if (child.exitCode !== null || child.signalCode !== null) return;
  const gone = new Promise<void>((done) => child.once('exit', () => done()));
  child.kill(signal);
  await Promise.race([gone, sleep(15_000).then(() => child.kill('SIGKILL'))]);
  await gone;
}

/** A call's answer: status and JSON body (or the text, where it isn't JSON). */
export async function call(base: string, method: string, path: string, options: { body?: unknown; headers?: Record<string, string> } = {}): Promise<{ status: number; body: Record<string, any> }> {
  const headers: Record<string, string> = { 'x-d2s-build': 'dev', ...options.headers };
  if (options.body !== undefined) headers['content-type'] = 'application/json';
  const answer = await fetch(`${base}${path}`, { method, headers, ...(options.body !== undefined && { body: JSON.stringify(options.body) }) });
  const text = await answer.text();
  try {
    return { status: answer.status, body: JSON.parse(text) as Record<string, any> };
  } catch {
    return { status: answer.status, body: { text: text.slice(0, 500) } };
  }
}

// ——— The server ———

export class Server {
  readonly base: string;
  readonly adminKey: string;
  readonly smokeKey: string;
  readonly commit: string;
  readonly applied: string[];
  readonly started: Started;
  readonly root: string;
  readonly state: string;
  private constructor(started: Started, root: string, state: string) {
    this.started = started;
    this.root = root;
    this.state = state;
    this.base = `http://127.0.0.1:${started.port}`;
    this.adminKey = String(started.line.adminKey);
    this.smokeKey = String(started.line.smokeKey);
    this.commit = String(started.line.commit);
    this.applied = (started.line.applied as string[]) ?? [];
  }

  /** `root`'s server on `state`, the box at `replayUrl`: on `port` where said (an update keeps the address pages call). */
  static async start(root: string, state: string, replayUrl: string, { port = 0, hold = false, sample = '', log, vars = {}, env }: { port?: number; hold?: boolean; sample?: string; log: string; vars?: Record<string, string>; env?: string }) {
    const argv = ['--root', root, '--state', state, '--replay-url', replayUrl, '--port', String(port), ...(hold ? ['--hold'] : []), ...(sample ? ['--sample', sample] : []), ...(env ? ['--env', env] : [])];
    for (const [k, v] of Object.entries(vars)) argv.push('--var', `${k}=${v}`);
    const started = await startNode(join(ROOT, 'tools/stage/server.ts'), argv, { cwd: ROOT, log });
    return new Server(started, root, state);
  }

  get port() {
    return this.started.port;
  }

  call(method: string, path: string, options: { body?: unknown; headers?: Record<string, string> } = {}) {
    return call(this.base, method, path, options);
  }
  /** A moderator's call (the stage's admin key). */
  admin(method: 'GET' | 'POST', path: string, body?: Record<string, unknown>) {
    return this.call(method, `/v1/admin${path}`, { headers: { authorization: `Bearer ${this.adminKey}` }, ...(body && { body: { actor: 'stage', reason: 'the stage', ...body } }) });
  }
  async local(method: 'GET' | 'POST', path: string, body?: unknown) {
    return (await this.call(method, `/local/${path}`, body === undefined ? {} : { body })).body;
  }
  async clock(): Promise<number> {
    return (await this.local('GET', 'state')).clock as number;
  }
  async advance(ms: number) {
    return (await this.local('POST', 'clock', { advance: ms })).clock as number;
  }
  async to(when: number) {
    return (await this.local('POST', 'clock', { to: when })).clock as number;
  }
  /** A bearer session for an account (the checkout's own startSession). */
  async session(id: string): Promise<string> {
    return (await this.local('POST', 'session', { id })).token as string;
  }
  /** Stopped, its queue, alarms and clock written for the next server. */
  async stop() {
    await this.call('POST', '/local/stop').catch(() => undefined);
    await stopChild(this.started.child);
  }
}

// ——— The box ———

export class Box {
  readonly started: Started;
  readonly root: string;
  readonly data: string;
  private constructor(started: Started, root: string, data: string) {
    this.started = started;
    this.root = root;
    this.data = data;
  }
  /** `root`'s replay service on `data` (the box's disk, kept across an update as the real box's volume is). */
  static async start(root: string, data: string, { workers = 2, queue = 2, log, env = {}, port = 0 }: { workers?: number; queue?: number; log: string; env?: Record<string, string>; port?: number }) {
    const started = await startNode(join(root, 'tools/replay/service.ts'), ['--port', String(port), '--data', data, '--workers', String(workers), '--queue', String(queue), '--no-key', '--node-modules', realpathSync(join(ROOT, 'node_modules'))], { cwd: root, log, env: { ...process.env, ...env } });
    return new Box(started, root, data);
  }
  get url() {
    return `http://127.0.0.1:${this.started.port}`;
  }
  async health() {
    return (await call(this.url, 'GET', '/health')).body;
  }
  async stop() {
    await stopChild(this.started.child);
  }
}

// ——— The front: one address across an update ———

/**
 * The address the pages call (the stage's api-staging.d2survivors.example): each call passed to the server running now. An
 * update holds the calls that come while one server stops and the next starts, then passes them on, as Cloudflare
 * swaps a Worker under its route with no call refused.
 */
export class Front {
  private server: import('node:http').Server;
  private target = '';
  private held: (() => void)[] | null = null;
  port = 0;
  constructor() {
    this.server = createHttpServer(async (req, res) => {
      if (this.held) await new Promise<void>((done) => this.held!.push(done));
      const chunks: Buffer[] = [];
      for await (const c of req) chunks.push(c as Buffer);
      const body = Buffer.concat(chunks);
      const out = httpRequest(`${this.target}${req.url}`, { method: req.method, headers: { ...req.headers, 'content-length': String(body.length) } }, (answer) => {
        res.writeHead(answer.statusCode ?? 502, answer.headers);
        answer.pipe(res);
      });
      out.on('error', (e) => {
        if (!res.headersSent) res.writeHead(502, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ error: 'front', message: e.message }));
      });
      out.end(body);
    });
  }
  async listen() {
    await new Promise<void>((done) => this.server.listen(0, '127.0.0.1', done));
    this.port = (this.server.address() as { port: number }).port;
    return this;
  }
  get url() {
    return `http://127.0.0.1:${this.port}`;
  }
  to(target: string) {
    this.target = target;
  }
  hold() {
    this.held ??= [];
  }
  release() {
    const waiting = this.held ?? [];
    this.held = null;
    for (const go of waiting) go();
  }
  close() {
    this.server.close();
  }
}

// ——— Bundles and the update's puts ———

/** A checkout's simulation, made by that checkout's own bundle.ts (what its update puts in R2). */
export function buildBundle(checkout: string, out: string): string {
  if (!existsSync(out)) {
    mkdirSync(resolve(out, '..'), { recursive: true });
    execFileSync(process.execPath, [join(checkout, 'tools/replay/bundle.ts'), 'build', '--out', out], { cwd: checkout, stdio: ['ignore', 'pipe', 'pipe'] });
  }
  return out;
}

/** The sim pack of `d2` and its data hash (what the update puts in TABLES). */
export function packBundle(d2: string, out: string): { file: string; data: string } {
  const data = dataHashOf(d2);
  if (!existsSync(out)) writeFileMade(out, encodeBundle(makePack(d2)));
  return { file: out, data };
}

/**
 * The stand-in simulation (the heavy scenario): a build whose worker answers each job after `D2S_STAGE_PLAN`'s delay
 * with a verdict it scripts: proven on every act it was asked, or an error where the plan names its run (`err`) or the
 * build its page played (`deadCommits`, its act header's commit). The box that
 * plays it is the real service, its slots, its spare room and its 503s; only the replay is a stand-in.
 */
export function standInBuild(): Bundle {
  const worker = `// The stage's stand-in replay (tools/stage/run.ts standInBuild): scripted verdicts, never a game.
import { createInterface } from 'node:readline';
import { existsSync, readFileSync } from 'node:fs';
const plan = () => (process.env.D2S_STAGE_PLAN && existsSync(process.env.D2S_STAGE_PLAN) ? JSON.parse(readFileSync(process.env.D2S_STAGE_PLAN, 'utf8')) : {});
process.stdout.write(JSON.stringify({ ready: true, build: 'dev' }) + '\\n');
let played = 0;
for await (const line of createInterface({ input: process.stdin })) {
  if (!line.trim()) continue;
  const { job } = JSON.parse(line);
  const p = plan();
  await new Promise((done) => setTimeout(done, Number(p.delayMs ?? 300)));
  const base = { v: 1, id: job.id, parted: null, agreed: [], died: null, items: {}, gold: 1e12, xp: 1e12, ticks: 1, seconds: Number(p.delayMs ?? 300) / 1000, bootSeconds: 0, maxRssMB: 1 };
  // The commit its page played (its first act header's build label): a "dead" build's runs err, as a player's older builds' did.
  const header = (job.acts ?? []).find((a) => a.header)?.header;
  const commit = /·([0-9a-f]{7,40})/.exec(String(header?.build ?? ''))?.[1] ?? '';
  const dead = (p.deadCommits ?? []).some((c) => commit && (commit.startsWith(c) || c.startsWith(commit)));
  const err = (p.err ?? {})[job.run] ?? (dead ? 'the replay crashed: the stage says commit ' + commit + ' is dead' : null);
  const verdict = err ? { ...base, gold: 0, xp: 0, error: err, ...((p.unplayable ?? []).includes(job.run) && { unplayable: 'build' }) } : { ...base, agreed: Array.from({ length: job.upTo }, (_, i) => i + 1) };
  process.stdout.write(JSON.stringify({ verdict }) + '\\n');
  if (++played >= 50) break;
}
process.exit(0);
`;
  return { format: FORMAT, kind: 'build', id: 'dev', files: { 'tools/replay/worker.ts': Buffer.from(worker).toString('base64'), 'package.json': Buffer.from('{"type":"module"}').toString('base64') } };
}

/** A stand-in sim pack for game data `data` (the smoke's made-up data, the heavy scenario's runs). */
export const standInPack = (data: string): Bundle => ({ format: FORMAT, kind: 'pack', id: data, files: { 'd2/stand-in.json': Buffer.from('{}').toString('base64') } });

/** An object put into a stage's bucket folder (stores.ts dirBucket's file), no server running. */
export function putObject(state: string, bucket: string, key: string, bytes: Uint8Array | string) {
  writeFileMade(join(state, 'r2', bucket, encodeURIComponent(key)), typeof bytes === 'string' ? bytes : Buffer.from(bytes));
}

/** What `online/tables.ts staging` puts from an extraction: its item tables and hirelings'. */
export function putTables(state: string, d2: string) {
  for (const name of ['itemstats.json', 'hirelings.json']) if (existsSync(join(d2, name))) putObject(state, 'TABLES', name, readFileSync(join(d2, name)));
}

/** A file's bytes. */
export const bytes = (file: string) => new Uint8Array(readFileSync(file));

/** Writes a JSON file. */
export const writeJson = (file: string, value: unknown) => writeFileMade(file, JSON.stringify(value, null, 1));

/**
 * The stage's clock moved on `stepMs` every `realMs` while `test` doesn't hold, up to `mostStageMs` of it: whether it
 * came to hold. Real replays take real time, so a step's size says how much stage time a real second stands for.
 */
export async function pumpUntil(server: Server, test: () => Promise<boolean>, { stepMs = 10_000, realMs = 1000, mostStageMs = 3600_000, mostRealMs = 30 * 60_000 } = {}): Promise<boolean> {
  const until = (await server.clock()) + mostStageMs;
  const since = Date.now();
  for (;;) {
    if (await test()) return true;
    const now = await server.advance(stepMs);
    if (now >= until || Date.now() - since > mostRealMs) return test();
    await sleep(realMs);
  }
}

/** Whether the server's queue has nothing waiting or under way. */
export async function queueIdle(server: Server): Promise<boolean> {
  const q = (await server.local('GET', 'state')).queue as { waiting: number; busy: number };
  return q.waiting === 0 && q.busy === 0;
}

/** Waits for `test` to hold, every `every` ms, up to `most` ms: whether it did. */
export async function until(test: () => Promise<boolean>, most: number, every = 500): Promise<boolean> {
  const since = Date.now();
  while (Date.now() - since < most) {
    if (await test()) return true;
    await sleep(every);
  }
  return test();
}

export { writeFileSync };
