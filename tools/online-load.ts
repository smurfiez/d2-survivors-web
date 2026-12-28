// The online server's load test (HOR-7539; deploy/online.md, "The load test"): thousands of simulated players against
// STAGING, each a few timers and promises, no browser. Each signs in through the smoke key as its own account
// (`smoke+load<n>@d2survivors.example`, answered its code), knocks at the door (/v1/place) and waits in its queue as the
// waiting page does, loads its save, does the camp's actions (Charsi's window rolled), reads the boards, and plays runs
// as the game sends them: a ticket, a batch of turns every ticket's `every` (60 s, 10 s in Hardcore) with the hero's gains and now and
// then a boss's fall and the next act, and its end. Its runs carry X-D2S-Load, so their ends ask for no replay.
// Every call's latency and answer is counted by route; the gate's count and the alerts' check are read with the admin
// key as it goes, and the Mac's own load is watched (a 1-minute load past 10 or heavy swapping stops the step).
//   node tools/online-load.ts prepare --accounts 5000 [--concurrency 40]   the accounts, signed in once (kept in --state)
//   node tools/online-load.ts step --players 1000 [--ramp 120] [--hold 480] [--from 0]
//   node tools/online-load.ts rush --players 3000 [--over 60] [--hold 300] [--from 0] [--signin]
//   node tools/online-load.ts cleanup                                         every load account deleted (DELETE /v1/me)
//   node tools/online-load.ts stats --report <file> | --since <ISO> [--until <ISO>]
//                                       what Cloudflare saw of staging then (the Worker's CPU, the objects' duration and
//                                       rows, D1's rows, R2), at list prices, added to the report (CLOUDFLARE_API_TOKEN)
// Options: --state <file> (default the git-ignored .load/online-accounts.json), --out <dir> for each run's JSON report,
// --hardcore 0.3 (the share in Hardcore), --short 0.6 (the share of short runs), --connections 256.
// Staging alone: it reads /health and refuses anything that isn't staging. The keys come from the environment or the
// main checkout's .env.deploy (ONLINE_STAGING_SMOKE_KEY, ONLINE_STAGING_ADMIN_KEY), and are never printed.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { loadavg } from 'node:os';
import { dirname, join } from 'node:path';
import { Agent, request } from 'undici';
import { diffSave } from '../src/game/online/runPatch.ts';
import { CLASSES } from '../src/leaderboard/rules.ts';
import { saveHash } from '../online/src/saveHash.ts';

const args = process.argv.slice(2);
const command = args[0];
const option = (name: string, fallback?: string) => {
  const at = args.indexOf(name);
  return at >= 0 ? args[at + 1] : fallback;
};
const number = (name: string, fallback: number) => Number(option(name, String(fallback)));
const BASE = (option('--base') ?? 'https://api-staging.d2survivors.example').replace(/\/$/, '');
const ROOT = join(import.meta.dirname, '..');
const STATE = option('--state') ?? join(ROOT, '.load', 'online-accounts.json');
const OUT = option('--out') ?? join(ROOT, '.load');
const BUILD = 'dev';
const LOCAL = BASE.startsWith('http://127.0.0.1:');
/** The made-up game data the smoke plays (its runs need no sim pack with the smoke key). */
const DATA = '0123abcd';
const HARDCORE = number('--hardcore', 0.3);
const SHORT = number('--short', 0.6);

/** A line of .env.deploy, from this checkout or the main one (a worktree has none of its own). */
function deployValue(name: string): string | undefined {
  if (process.env[name]) return process.env[name];
  const common = execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { cwd: ROOT, encoding: 'utf8' }).trim();
  for (const dir of [ROOT, join(common, '..')]) {
    const file = join(dir, '.env.deploy');
    if (!existsSync(file)) continue;
    const line = readFileSync(file, 'utf8').split('\n').find((text) => text.startsWith(`${name}=`));
    if (line) return line.slice(name.length + 1).trim().replace(/^["']|["']$/g, '');
  }
  return undefined;
}

const SMOKE_KEY = deployValue('ONLINE_STAGING_SMOKE_KEY') ?? '';
const ADMIN_KEY = deployValue('ONLINE_STAGING_ADMIN_KEY') ?? '';
const LOAD_HEADERS = { 'x-d2s-smoke': SMOKE_KEY, 'x-d2s-load': '1' };
const agent = new Agent({ connections: number('--connections', 256), keepAliveTimeout: 60_000, keepAliveMaxTimeout: 600_000, headersTimeout: 90_000, bodyTimeout: 90_000 });

const sleep = (ms: number) => new Promise((done) => setTimeout(done, Math.max(0, ms)));
const pick = <T>(list: readonly T[]) => list[Math.floor(Math.random() * list.length)];
const jitter = (ms: number, part = 0.1) => ms * (1 - part + 2 * part * Math.random());

// ——— What's measured ———

interface Tally {
  ms: number[];
  answers: Map<string, number>;
}
/** By route: the step's whole, and the interval since the last line printed. */
const whole = new Map<string, Tally>();
let interval = new Map<string, Tally>();
const gateSeen: { at: number; online: number; waiting: number; most: number }[] = [];
const macSeen: { at: number; load1: number; swapMB: number }[] = [];
/** Why the server ended a run the player hadn't ended (a run_over's `why`), by count. */
const overs = new Map<string, number>();
const doorAnswers = { in: 0, queued: 0, full: 0, rateLimited: 0, places: [] as number[] };
let stopping = false;
let stopWhy = '';

function tallyOf(map: Map<string, Tally>, route: string) {
  let t = map.get(route);
  if (!t) map.set(route, (t = { ms: [], answers: new Map() }));
  return t;
}
function count(route: string, status: number, error: string | undefined, ms: number) {
  const answer = status >= 200 && status < 300 ? String(status) : `${status} ${error ?? ''}`.trim();
  for (const map of [whole, interval]) {
    const t = tallyOf(map, route);
    t.ms.push(ms);
    t.answers.set(answer, (t.answers.get(answer) ?? 0) + 1);
  }
}
function percentile(sorted: number[], p: number) {
  if (!sorted.length) return 0;
  return sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))];
}
function summary(map: Map<string, Tally>) {
  const rows: Record<string, { n: number; p50: number; p95: number; p99: number; max: number; errors: number; answers: Record<string, number> }> = {};
  for (const [route, t] of [...map].sort(([a], [b]) => a.localeCompare(b))) {
    const sorted = [...t.ms].sort((a, b) => a - b);
    const errors = [...t.answers].filter(([k]) => !k.startsWith('2')).reduce((n, [, v]) => n + v, 0);
    rows[route] = { n: sorted.length, p50: Math.round(percentile(sorted, 50)), p95: Math.round(percentile(sorted, 95)), p99: Math.round(percentile(sorted, 99)), max: Math.round(sorted.at(-1) ?? 0), errors, answers: Object.fromEntries(t.answers) };
  }
  return rows;
}

/** A call to the server: its status and body, counted under `route`. Never throws: a network failure is status 0. */
async function call(method: string, path: string, route: string, options: { body?: unknown; headers?: Record<string, string> } = {}) {
  const headers: Record<string, string> = { 'x-d2s-build': BUILD, ...options.headers };
  // The Worker in Node (localServer.ts) takes its clock from the caller.
  if (LOCAL) headers['x-d2s-now'] = String(Date.now());
  if (options.body !== undefined) headers['content-type'] = 'application/json';
  const started = performance.now();
  try {
    const answer = await request(`${BASE}${path}`, { method: method as 'GET', headers, body: options.body === undefined ? undefined : JSON.stringify(options.body), dispatcher: agent });
    const text = await answer.body.text();
    const ms = performance.now() - started;
    let body: Record<string, any> = {};
    try {
      body = JSON.parse(text);
    } catch {
      body = { error: 'not_json', text: text.slice(0, 200) };
    }
    count(route, answer.statusCode, body.error, ms);
    return { status: answer.statusCode, body };
  } catch (error) {
    const code = (error as { code?: string }).code ?? 'network';
    count(route, 0, code, performance.now() - started);
    return { status: 0, body: { error: code, message: String(error) } as Record<string, any> };
  }
}

// ——— The accounts ———

interface LoadAccount {
  n: number;
  id: string;
  token: string;
}
const addressOf = (n: number) => `smoke+load${n}@d2survivors.example`;
/** A display name of letters alone (D2's rule): `Ld` and n in base 26. */
function nameOf(n: number) {
  let s = '';
  for (let k = n + 26 * 26; k > 0; k = Math.floor(k / 26)) s = String.fromCharCode(97 + (k % 26)) + s;
  return `Ld${s}`.slice(0, 15);
}
function readState(): LoadAccount[] {
  return existsSync(STATE) ? (JSON.parse(readFileSync(STATE, 'utf8')) as LoadAccount[]) : [];
}
function writeState(accounts: LoadAccount[]) {
  mkdirSync(dirname(STATE), { recursive: true });
  writeFileSync(STATE, JSON.stringify(accounts.sort((a, b) => a.n - b.n)));
}

/** Signs account `n` in: a code answered by the smoke key, then checked, a bearer session. */
async function signIn(n: number): Promise<LoadAccount | null> {
  const address = addressOf(n);
  const asked = await call('POST', '/v1/auth/email/code', 'auth/code', { body: { address }, headers: { 'x-d2s-smoke': SMOKE_KEY } });
  if (asked.status !== 202 || !asked.body.code) return null;
  const signed = await call('POST', '/v1/auth/email/verify', 'auth/verify', { body: { address, code: asked.body.code, attempt: asked.body.attempt, session: 'bearer', name: nameOf(n) }, headers: { 'x-d2s-smoke': SMOKE_KEY } });
  if (signed.status !== 200 || !signed.body.session?.token) return null;
  return { n, id: signed.body.account.id, token: signed.body.session.token };
}

/** `work` over `items`, `concurrency` at once. */
async function pool<T>(items: T[], concurrency: number, work: (item: T) => Promise<void>) {
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (next < items.length && !stopping) await work(items[next++]);
  }));
}

// ——— A player ———

type Save = Record<string, any>;

/** `ticks` still ticks as the input log writes them (inputLog.ts TurnWriter: a byte for up to 128 idle ticks), in base64. */
function stillTurns(ticks: number) {
  const bytes: number[] = [];
  for (let left = ticks; left > 0; left -= 128) bytes.push(0x80 | (Math.min(128, left) - 1));
  return Buffer.from(bytes).toString('base64');
}

/** The hero's gains in a batch: a little experience and gold, as a run of hers earns them. */
function gain(save: Save, cls: string, difficulty: string, seconds: number) {
  save.heroes ??= {};
  save.heroes[cls] ??= {};
  save.heroes[cls].run ??= { version: 1, cls, difficulty, act: 1, time: 0, run: { xp: 0, level: 1, pendingLevelUps: 0, pendingChests: [], buildFullAt: null }, hero: { revives: 0 }, world: { kills: 0, belt: null } };
  save.heroes[cls].run.run.xp += Math.round(seconds * 3);
  save.gold = (save.gold ?? 0) + Math.round(seconds);
}

class Player {
  private readonly auth: Record<string, string>;
  private readonly mode: 'softcore' | 'hardcore';
  private cls: string;
  private save: Save = {};
  private version = 0;
  private hash = '';
  runs = 0;
  batches = 0;
  private readonly account: LoadAccount;

  constructor(account: LoadAccount) {
    this.account = account;
    this.auth = { authorization: `Bearer ${account.token}` };
    this.mode = Math.random() < HARDCORE ? 'hardcore' : 'softcore';
    this.cls = pick(CLASSES);
  }

  /** Plays until `until` (ms): arrives, then the camp and runs in turn. `signin`: signs in first, as an arrival does. */
  async live(until: number, signin: boolean) {
    if (signin) {
      const fresh = await signIn(this.account.n);
      if (fresh) this.auth.authorization = `Bearer ${fresh.token}`;
    }
    await call('GET', '/v1/me', 'me', { headers: this.auth });
    if (!(await this.door(until))) return;
    if (!(await this.load())) return;
    await call('GET', `/v1/run/${this.mode}`, 'run/state', { headers: this.auth });
    while (Date.now() < until - 20_000 && !stopping) {
      await this.camp();
      if (Date.now() >= until - 20_000 || stopping) break;
      const short = Math.random() < SHORT;
      const length = short ? jitter(150_000, 0.35) : jitter(600_000, 0.5);
      const ran = await this.run(Math.min(length, until - Date.now() - 5_000));
      if (ran === 'full' && !(await this.door(until))) return;
    }
  }

  /** The door: in, or the queue, asked again after `retryAfter` as the waiting page does, until `until`. */
  private async door(until: number): Promise<boolean> {
    while (Date.now() < until && !stopping) {
      const answer = await call('POST', '/v1/place', 'place', { headers: this.auth });
      if (answer.status === 200 && answer.body.in === true) {
        doorAnswers.in++;
        return true;
      }
      if (answer.status === 200 && answer.body.in === false) {
        doorAnswers.queued++;
        doorAnswers.places.push(answer.body.place);
        await sleep(jitter(answer.body.retryAfter * 1000, 0.05));
        continue;
      }
      if (answer.status === 429) doorAnswers.rateLimited++;
      await sleep(jitter(answer.body.retryAfter ? answer.body.retryAfter * 1000 : 30_000));
    }
    return false;
  }

  private async load(): Promise<boolean> {
    const loaded = await call('GET', `/v1/save/${this.mode}`, 'save/load', { headers: this.auth });
    if (loaded.status === 503 && loaded.body.error === 'full') return false;
    if (loaded.status !== 200) return false;
    this.take(loaded.body);
    return true;
  }

  private take(body: { version?: number; save?: Save; hash?: string }) {
    if (body.save) this.save = body.save;
    if (typeof body.version === 'number') this.version = body.version;
    if (typeof body.hash === 'string') this.hash = body.hash;
  }

  /** The camp between runs: Charsi's window rolled, the save loaded again, the boards read now and then, a pause. */
  private async camp() {
    const acted = await call('POST', `/v1/save/${this.mode}/actions`, 'save/actions', { headers: this.auth, body: { base: this.version, actions: [{ kind: 'shopShown', cls: this.cls, stock: true, imbue: true, gamble: true, akara: false }] } });
    if (acted.status === 200 && acted.body.save) this.take(acted.body);
    await this.load();
    if (Math.random() < 0.3) {
      const hc = this.mode === 'hardcore';
      await call('GET', `/v1/lb/boards/${hc ? 'hc-' : ''}tier-1?class=${this.cls}`, 'lb/board', { headers: { ...this.auth, 'x-d2s-smoke': SMOKE_KEY } });
      await call('GET', hc ? `/v1/lb/hc/ladder?class=${this.cls}` : '/v1/lb/tiers', hc ? 'lb/ladder' : 'lb/tiers', { headers: { ...this.auth, 'x-d2s-smoke': SMOKE_KEY } });
    }
    await sleep(jitter(25_000, 0.6));
  }

  /** A run of about `length` ms, its batches at the ticket's rhythm, ended by Save and Exit. */
  private async run(length: number): Promise<'done' | 'full' | 'refused'> {
    if (length < 20_000) return 'done';
    const ask = { cls: this.cls, kind: 'run', difficulty: 'normal', tier: null, data: DATA, key: Math.random().toString(36).slice(2, 14).padEnd(8, '0') };
    let started = await call('POST', `/v1/run/${this.mode}/start`, 'run/start', { headers: { ...this.auth, ...LOAD_HEADERS }, body: { ...ask, version: this.version, hash: this.hash } });
    if (started.status === 409 && started.body.error === 'differs') {
      this.take(started.body);
      started = await call('POST', `/v1/run/${this.mode}/start`, 'run/start', { headers: { ...this.auth, ...LOAD_HEADERS }, body: { ...ask, version: this.version, hash: this.hash } });
    }
    if (started.status === 503 && started.body.error === 'full') return 'full';
    if (started.status === 423) this.cls = pick(CLASSES);
    if (started.status !== 200) return 'refused';
    this.runs++;
    const t = started.body;
    const begun = Date.now();
    const run = { n: 0, chain: t.chain as string, ticks: 0, act: 1 };
    let last = begun;
    for (;;) {
      await sleep(jitter(t.every, 0.05));
      if (stopping) break;
      const now = Date.now();
      const ending = now - begun >= length;
      // The game's clock never ahead of the server's: half a second's ticks held back.
      const ticks = Math.max(run.ticks, Math.floor(((now - begun - 500) * 30) / 1000));
      const count = ticks - run.ticks;
      const after = structuredClone(this.save);
      gain(after, this.cls, 'normal', (now - last) / 1000);
      last = now;
      // Now and then a boss falls and the portal takes her to the next act.
      const boss = !ending && run.act < 4 && Math.random() < 0.08;
      const body = {
        run: t.run,
        n: run.n + 1,
        prev: run.chain,
        ticks,
        count,
        act: run.act,
        turns: stillTurns(count),
        log: null,
        sum: 0x1234,
        paused: 0,
        loading: 0,
        events: boss ? [{ kind: 'boss', tick: ticks, data: { act: run.act } }] : [],
        patch: { base: this.hash, ops: diffSave(this.save, after) },
        hash: await saveHash(after),
        ...(boss && { next: true }),
        ...(ending && { end: 'quit' }),
      };
      const answer = await call('POST', `/v1/run/${this.mode}/batch`, ending ? 'run/batch-end' : 'run/batch', { headers: this.auth, body });
      this.batches++;
      if (answer.status === 200) {
        run.n = answer.body.n;
        run.chain = answer.body.chain;
        run.ticks = answer.body.ticks;
        this.save = answer.body.save ?? after;
        this.hash = answer.body.hash ?? body.hash;
        if (typeof answer.body.version === 'number') this.version = answer.body.version;
        if (answer.body.next) run.act = answer.body.next.n;
        if (answer.body.ended || ending) break;
        continue;
      }
      if (answer.status === 409 && answer.body.error === 'behind') {
        Object.assign(run, { n: answer.body.n, chain: answer.body.chain, ticks: answer.body.ticks, act: answer.body.act?.n ?? run.act });
        this.take(answer.body);
        continue;
      }
      if (answer.status === 409 && answer.body.error === 'differs') {
        this.take(answer.body);
        continue;
      }
      // run_over, refused, or the network: the run is over for this player.
      if (answer.body.ended && !ending) overs.set(String(answer.body.ended.why ?? answer.body.ended.reason), (overs.get(String(answer.body.ended.why ?? answer.body.ended.reason)) ?? 0) + 1);
      if (answer.body.save) this.take(answer.body);
      break;
    }
    return 'done';
  }
}

// ——— Watching: the gate, the alerts, the Mac ———

const admin = (path: string) => call('GET', `/v1/admin${path}`, `admin${path}`, { headers: { authorization: `Bearer ${ADMIN_KEY}` } });

function swapMB(): number {
  try {
    const text = execFileSync('sysctl', ['-n', 'vm.swapusage'], { encoding: 'utf8' });
    return Number(/used = ([\d.]+)M/.exec(text)?.[1] ?? 0);
  } catch {
    return 0;
  }
}

/** Every 10 s: the gate's count, the Mac's load and swap; a line printed. Stops the step past a 1-minute load of 10. */
function watch(label: string, players: () => number) {
  const swapAtStart = swapMB();
  let lastLine = Date.now();
  const timer = setInterval(async () => {
    const at = Date.now();
    const load1 = loadavg()[0];
    const swap = swapMB();
    macSeen.push({ at, load1, swapMB: swap });
    if (load1 > 10 && !stopping) {
      stopping = true;
      stopWhy = `the Mac's 1-minute load reached ${load1.toFixed(1)}`;
    }
    if (swap - swapAtStart > 2048 && !stopping) {
      stopping = true;
      stopWhy = `the Mac swapped ${Math.round(swap - swapAtStart)} MB more`;
    }
    const gate = await admin('/players');
    if (gate.status === 200) gateSeen.push({ at, online: gate.body.online, waiting: gate.body.waiting, most: gate.body.most });
    const rows = summary(interval);
    interval = new Map();
    const seconds = (at - lastLine) / 1000;
    lastLine = at;
    const total = Object.values(rows).reduce((n, r) => n + r.n, 0);
    const errors = Object.values(rows).reduce((n, r) => n + r.errors, 0);
    const batch = rows['run/batch'];
    console.log(
      `[${label}] ${new Date(at).toISOString().slice(11, 19)} players ${players()} | ${(total / seconds).toFixed(0)} req/s, ${errors} errors | batch p50 ${batch?.p50 ?? '-'} p95 ${batch?.p95 ?? '-'} p99 ${batch?.p99 ?? '-'} ms | gate ${gate.body.online ?? '?'} online, ${gate.body.waiting ?? '?'} waiting | Mac load ${load1.toFixed(1)}, swap ${Math.round(swap)} MB`,
    );
    for (const [route, r] of Object.entries(rows)) if (r.errors) console.log(`    ${route}: ${JSON.stringify(Object.fromEntries(Object.entries(r.answers).filter(([k]) => !k.startsWith('2'))))}`);
  }, 10_000);
  return () => clearInterval(timer);
}

function report(label: string, extra: Record<string, unknown>) {
  const alertsAt = Date.now();
  return admin('/alerts').then((alerts) => {
    const out = {
      label,
      base: BASE,
      ...extra,
      stopped: stopWhy || null,
      routes: summary(whole),
      door: { ...doorAnswers, places: undefined, mostPlace: Math.max(0, ...doorAnswers.places) },
      runsEndedByServer: Object.fromEntries(overs),
      gate: gateSeen,
      mac: { load1Most: Math.max(0, ...macSeen.map((m) => m.load1)), swapMBMost: Math.max(0, ...macSeen.map((m) => m.swapMB)) },
      alerts: { at: alertsAt, status: alerts.status, body: alerts.body },
    };
    mkdirSync(OUT, { recursive: true });
    const file = join(OUT, `online-load-${label}-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
    writeFileSync(file, JSON.stringify(out, null, 1));
    console.log(`\n${label}: ${stopWhy ? `STOPPED: ${stopWhy}` : 'done'}`);
    console.log('route                 n      p50    p95    p99    max  errors');
    for (const [route, r] of Object.entries(out.routes)) console.log(`${route.padEnd(20)} ${String(r.n).padStart(6)} ${String(r.p50).padStart(6)} ${String(r.p95).padStart(6)} ${String(r.p99).padStart(6)} ${String(r.max).padStart(6)} ${String(r.errors).padStart(6)}`);
    console.log(`door: ${JSON.stringify(out.door)}`);
    if (overs.size) console.log(`runs the server ended: ${JSON.stringify(out.runsEndedByServer)}`);
    console.log(`report: ${file}`);
    return out;
  });
}

// ——— The commands ———

async function staging() {
  const health = await call('GET', '/health', 'health');
  // Staging, or the Worker in Node on this Mac as staging (tools/replay/localServer.ts), to try the tool itself.
  if (health.status !== 200 || health.body.environment !== 'staging' || !/^(https:\/\/api-staging\.|http:\/\/127\.0\.0\.1:)/.test(BASE)) {
    throw new Error(`refused: ${BASE} isn't staging (${JSON.stringify(health.body).slice(0, 120)}). The load test runs on staging alone.`);
  }
  if (!SMOKE_KEY) throw new Error('no smoke key: ONLINE_STAGING_SMOKE_KEY in the environment or .env.deploy');
  if (!ADMIN_KEY) throw new Error('no admin key: ONLINE_STAGING_ADMIN_KEY in the environment or .env.deploy');
}

async function prepare() {
  const want = number('--accounts', 100);
  const have = readState();
  const held = new Set(have.map((a) => a.n));
  const missing = Array.from({ length: want }, (_, n) => n).filter((n) => !held.has(n));
  console.log(`${have.length} accounts kept; signing in ${missing.length} more, ${number('--concurrency', 40)} at once`);
  const stop = watch('prepare', () => have.length);
  const began = Date.now();
  const beganAt = new Date(began).toISOString();
  await pool(missing, number('--concurrency', 40), async (n) => {
    const account = await signIn(n);
    if (account) have.push(account);
    if (have.length % 500 === 0) writeState(have);
  });
  stop();
  writeState(have);
  await report('prepare', { began: beganAt, ended: new Date().toISOString(), accounts: have.length, asked: missing.length, seconds: (Date.now() - began) / 1000 });
}

async function play(label: string, players: number, arriveOverMs: number, holdMs: number, signin: boolean) {
  const from = number('--from', 0);
  const accounts = readState().filter((a) => a.n >= from).slice(0, players);
  if (accounts.length < players) throw new Error(`only ${accounts.length} accounts from ${from}: prepare --accounts ${from + players} first`);
  const until = Date.now() + arriveOverMs + holdMs;
  let live = 0;
  const all: Player[] = [];
  const stop = watch(label, () => live);
  const began = Date.now();
  const beganAt = new Date(began).toISOString();
  await Promise.all(
    accounts.map(async (account, i) => {
      await sleep((arriveOverMs * i) / players + Math.random() * (arriveOverMs / players));
      if (stopping) return;
      const player = new Player(account);
      all.push(player);
      live++;
      try {
        await player.live(until, signin);
      } finally {
        live--;
      }
    }),
  );
  stop();
  await report(label, { began: beganAt, ended: new Date().toISOString(), players, arriveOverSeconds: arriveOverMs / 1000, holdSeconds: holdMs / 1000, signin, seconds: (Date.now() - began) / 1000, runs: all.reduce((n, p) => n + p.runs, 0), batches: all.reduce((n, p) => n + p.batches, 0), hardcore: HARDCORE, short: SHORT });
}

/** Staging's D1 database and buckets, as wrangler.toml names them. */
const STAGING = { script: 'd2s-online-staging', d1: '00000000-0000-0000-0000-000000000000', buckets: ['d2s-online-runs-staging', 'd2s-online-tables-staging'] };
/** Cloudflare's list prices (Workers Paid, beyond what the plan includes), for the cost of a window. */
const PRICE = { request: 0.3e-6, cpuMs: 0.02e-6, doRequest: 0.15e-6, gbS: 12.5e-6, doRowWritten: 1e-6, doRowRead: 0.001e-6, d1RowWritten: 1e-6, d1RowRead: 0.001e-6, r2A: 4.5e-6, r2B: 0.36e-6 };

/**
 * What Cloudflare saw of staging between --since and --until (ISO; or a report's `began` and `ended` by --report):
 * the Worker's requests, errors and CPU, the objects' requests, wall time, billed duration and rows, D1's queries and
 * rows, R2's operations, and their cost at list prices. Its analytics lag a few minutes behind.
 */
async function stats() {
  const fromReport = option('--report') ? (JSON.parse(readFileSync(option('--report')!, 'utf8')) as { began: string; ended: string }) : null;
  const since = option('--since') ?? fromReport?.began;
  const until = option('--until') ?? fromReport?.ended ?? new Date().toISOString();
  if (!since) throw new Error('stats needs --since <ISO> or --report <file>');
  const account = deployValue('CLOUDFLARE_ACCOUNT_ID');
  const token = deployValue('CLOUDFLARE_API_TOKEN');
  if (!account || !token) throw new Error('no CLOUDFLARE_ACCOUNT_ID or CLOUDFLARE_API_TOKEN in the environment or .env.deploy');
  const graph = async (query: string, variables: Record<string, unknown>) => {
    const answer = await request('https://api.cloudflare.com/client/v4/graphql', { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify({ query, variables: { a: account, s: since, e: until, ...variables } }) });
    const body = (await answer.body.json()) as { data?: { viewer: { accounts: Record<string, any>[] } }; errors?: { message: string }[] };
    if (body.errors?.length) throw new Error(body.errors.map((e) => e.message).join('; '));
    return body.data!.viewer.accounts[0];
  };
  const worker = await graph(
    `query($a:String!,$s:Time!,$e:Time!,$w:String!){viewer{accounts(filter:{accountTag:$a}){
      w:workersInvocationsAdaptive(limit:20,filter:{datetime_geq:$s,datetime_leq:$e,scriptName:$w}){sum{requests errors cpuTimeUs wallTime subrequests}quantiles{cpuTimeP50 cpuTimeP99 wallTimeP50 wallTimeP99}dimensions{status}}
      o:durableObjectsInvocationsAdaptiveGroups(limit:20,filter:{datetime_geq:$s,datetime_leq:$e,scriptName:$w}){sum{requests errors wallTime}dimensions{namespaceId}}
      d:d1AnalyticsAdaptiveGroups(limit:5,filter:{datetimeMinute_geq:$s,datetimeMinute_leq:$e,databaseId:$d}){sum{readQueries writeQueries rowsRead rowsWritten}quantiles{queryBatchTimeMsP50 queryBatchTimeMsP99}}
      r:r2OperationsAdaptiveGroups(limit:50,filter:{datetime_geq:$s,datetime_leq:$e,bucketName_in:$b}){sum{requests}dimensions{actionType}}
    }}}`.replace('$w:String!)', '$w:String!,$d:String!,$b:[String!])'),
    { w: STAGING.script, d: STAGING.d1, b: STAGING.buckets },
  );
  const namespaces = [...new Set((worker.o as { dimensions: { namespaceId: string } }[]).map((g) => g.dimensions.namespaceId))];
  const periodic = namespaces.length
    ? await graph(`query($a:String!,$s:Time!,$e:Time!,$n:[String!]){viewer{accounts(filter:{accountTag:$a}){p:durableObjectsPeriodicGroups(limit:20,filter:{datetimeMinute_geq:$s,datetimeMinute_leq:$e,namespaceId_in:$n}){sum{activeTime cpuTime duration rowsRead rowsWritten}dimensions{namespaceId}}}}}`, { n: namespaces })
    : { p: [] };
  const add = (rows: { sum: Record<string, number> }[]) => rows.reduce((t, r) => { for (const [k, v] of Object.entries(r.sum)) t[k] = (t[k] ?? 0) + v; return t; }, {} as Record<string, number>);
  const w = add(worker.w);
  const o = add(worker.o);
  const p = add(periodic.p);
  const d = add(worker.d);
  const r2 = Object.fromEntries((worker.r as { sum: { requests: number }; dimensions: { actionType: string } }[]).map((g) => [g.dimensions.actionType, g.sum.requests]));
  const classA = ['PutObject', 'CopyObject', 'CompleteMultipartUpload', 'CreateMultipartUpload', 'UploadPart', 'ListObjects', 'ListObjectsV2', 'ListBuckets', 'PutBucket', 'ListMultipartUploads', 'UploadPartCopy', 'ListParts'];
  const r2A = Object.entries(r2).filter(([k]) => classA.includes(k)).reduce((n, [, v]) => n + v, 0);
  const r2B = Object.entries(r2).filter(([k]) => !classA.includes(k) && k !== 'DeleteObject' && k !== 'DeleteObjects').reduce((n, [, v]) => n + v, 0);
  const cost = {
    workerRequests: (w.requests ?? 0) * PRICE.request,
    workerCpu: ((w.cpuTimeUs ?? 0) / 1000) * PRICE.cpuMs,
    objectRequests: (o.requests ?? 0) * PRICE.doRequest,
    objectDuration: (p.duration ?? 0) * PRICE.gbS,
    objectRows: (p.rowsWritten ?? 0) * PRICE.doRowWritten + (p.rowsRead ?? 0) * PRICE.doRowRead,
    d1Rows: (d.rowsWritten ?? 0) * PRICE.d1RowWritten + (d.rowsRead ?? 0) * PRICE.d1RowRead,
    r2: r2A * PRICE.r2A + r2B * PRICE.r2B,
  };
  const out = {
    since,
    until,
    worker: { ...w, byStatus: Object.fromEntries((worker.w as { sum: { requests: number }; dimensions: { status: string } }[]).map((g) => [g.dimensions.status, g.sum.requests])), cpuMsP50: worker.w[0]?.quantiles.cpuTimeP50 / 1000, cpuMsP99: Math.max(0, ...(worker.w as { quantiles: { cpuTimeP99: number } }[]).map((g) => g.quantiles.cpuTimeP99 / 1000)) },
    objects: { invocations: o, periodic: p },
    d1: { ...d, batchMsP50: worker.d[0]?.quantiles.queryBatchTimeMsP50, batchMsP99: worker.d[0]?.quantiles.queryBatchTimeMsP99 },
    r2,
    cost: { ...cost, total: Object.values(cost).reduce((a, b) => a + b, 0) },
  };
  console.log(JSON.stringify(out, null, 1));
  if (option('--report')) {
    const report = JSON.parse(readFileSync(option('--report')!, 'utf8'));
    writeFileSync(option('--report')!, JSON.stringify({ ...report, cloudflare: out }, null, 1));
  }
}

async function cleanup() {
  const accounts = readState();
  console.log(`deleting ${accounts.length} load accounts`);
  const left: LoadAccount[] = [];
  await pool(accounts, number('--concurrency', 20), async (account) => {
    const gone = await call('DELETE', '/v1/me', 'me/delete', { headers: { authorization: `Bearer ${account.token}` } });
    if (gone.status !== 200 && gone.status !== 401) left.push(account);
  });
  writeState(left);
  console.log(`${accounts.length - left.length} deleted, ${left.length} left (in ${STATE})`);
  await report('cleanup', { deleted: accounts.length - left.length, left: left.length });
}

process.on('SIGINT', () => {
  stopping = true;
  stopWhy = 'stopped by hand (SIGINT)';
});

if (command !== 'stats') await staging();
if (command === 'stats') await stats();
else if (command === 'prepare') await prepare();
else if (command === 'step') await play(`step${number('--players', 100)}`, number('--players', 100), number('--ramp', 120) * 1000, number('--hold', 480) * 1000, false);
else if (command === 'rush') await play(`rush${number('--players', 3000)}`, number('--players', 3000), number('--over', 60) * 1000, number('--hold', 300) * 1000, args.includes('--signin'));
else if (command === 'cleanup') await cleanup();
else console.log('node tools/online-load.ts prepare|step|rush|cleanup (see the top of the file)');
await agent.close();
