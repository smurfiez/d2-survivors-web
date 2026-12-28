/**
 * The desktop app against the website on one machine (HOR-466). Players on Windows reported the frame rate falling to
 * a few frames as bosses come and the ground changes, in the desktop app alone, and memory that grew until Act II was unplayable in a window. One run played in real time by the balance harness's driver
 * (tools/harness/driver.ts: god mode, kiting, the build's cards), from Act I to Baal, in one of:
 *
 *   app      the desktop app (desktop/dist) on a data folder (--data, its D2S_USER_DATA with d2/ extracted): the files
 *            through app:// (desktop/main.ts serve), PNGs, the folder's audio (AAC as a Mac writes it, WAV as Windows)
 *   shell    the website in the same Electron, window and switches (web-shell.cjs): over HTTPS from serve.ts with its
 *            WebP twins, hashed URLs and the browser's cache, so only how the files come differs from `app`
 *   chrome   the website in headless Chrome (tools/video/browser.ts), as the other perf tools measure it
 *
 * The page is a build with the dev build's window.game hook (as longrun.ts builds it): the website's with public/d2's
 * hashes and WebP twins, the app's without (D2_HASHES=off, as desktop/build.ts builds it), written over
 * desktop/dist/web.
 *
 * It records every frame (the gap since the last, and the ticker's work), the moments that load the most (each act's
 * travel, the act boss's arrival and death, a super unique's, each area's border opening and the hero crossing it), and
 * every `--every` seconds the page's JS heap, Pixi's textures, the MonsterBank, the files fetched, and each process's
 * memory (ps RSS; on a Mac also phys_footprint, which counts what the GPU holds in unified memory) and CPU by its type
 * (main or browser, renderer, GPU, utilities); for `app` also the main process's V8 heap and external memory (through
 * its Node inspector) and its open files (lsof).
 *
 *   node tools/perf/desktop.ts --target app|shell|chrome [--data <folder>] [--class sorceress] [--pick smart]
 *     [--to-act 5] [--minutes 45] [--size 1280x800@1 | --native] [--every 10] [--json out.json] [--port 24920]
 *     [--site-port 24990] [--inspect 24921] [--query 't=300'] [--seed 7] [--no-build] [--rebuild-app]
 *
 * One browser or Electron at a time, muted (--mute-audio), niced. The run ends with Baal (or --to-act), or after
 * --minutes of real time.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build } from 'vite';
import { buildFor } from '../harness/builds.ts';
import { driver, leavingAct } from '../harness/driver.ts';
import { decide } from '../harness/picker.ts';
import { launch, sleep, type Cdp } from '../video/browser.ts';
import { launchApp } from './electron.ts';
import { serveSite } from './serve.ts';
import { firstQuery } from '../first-skill.ts';

const ROOT = join(import.meta.dirname, '..', '..');
const args = process.argv.slice(2);
const opt = (name: string, fallback: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] !== undefined && !args[i + 1].startsWith('--') ? args[i + 1] : fallback;
};
const target = opt('target', 'app') as 'app' | 'shell' | 'chrome';
const data = opt('data', '');
const cls = opt('class', 'sorceress');
const pick = opt('pick', 'smart');
const toAct = Number(opt('to-act', '5'));
const minutes = Number(opt('minutes', '45'));
const every = Number(opt('every', '10'));
const port = Number(opt('port', '24920'));
const sitePort = Number(opt('site-port', '24990'));
const inspectPort = Number(opt('inspect', '24921'));
const seed = Number(opt('seed', '7'));
const query = opt('query', '');
const native = args.includes('--native');
const [, sw, sh, sdpr] = /^(\d+)x(\d+)@([\d.]+)$/.exec(opt('size', '1280x800@1'))!;
const size = { width: Number(sw), height: Number(sh), dpr: Number(sdpr) };
if (target === 'app' && !data) throw new Error('--target app needs --data <folder> (a D2S_USER_DATA with d2/ extracted)');

const buildDef = pick === 'first' ? undefined : buildFor(cls, pick);
const plan = buildDef ? { ...buildDef, ranged: !buildDef.melee || !!buildDef.caster } : null;
const keep = buildDef?.melee || cls === 'barbarian' || cls === 'paladin' ? 25 : 140;

/** The game with the dev build's window.game hook: with public/d2's hashes (the website's) or without (the app's). */
async function buildGame(outDir: string, hashes: boolean, emptyOutDir: boolean) {
  const before = process.env.D2_HASHES;
  if (hashes) delete process.env.D2_HASHES;
  else process.env.D2_HASHES = 'off';
  try {
    await build({ root: ROOT, logLevel: 'warn', define: { 'import.meta.env.DEV': 'true' }, build: { outDir, emptyOutDir, copyPublicDir: false } });
  } finally {
    if (before === undefined) delete process.env.D2_HASHES;
    else process.env.D2_HASHES = before;
  }
}

/** Seeds the page's Math.random (mulberry32), as longrun.ts does. */
function seededRandom(value: number) {
  let state = value >>> 0;
  Math.random = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * In the page from its first script on: every frame's gap and work (wrapping the ticker's update, as longrun.ts does)
 * into a preallocated array, so recording doesn't grow the heap it measures; the moments that load; the files fetched.
 * Self-contained: it's sent as source.
 */
function recorder() {
  const w = window as any;
  const CAP = 600_000;
  const R: any = (w.__rec = { frames: new Float64Array(CAP * 3), n: 0, last: 0, events: [] as any[], fetched: { count: 0, bytes: 0, slow: 0, longest: 0 }, seen: new WeakSet() });
  const note = (kind: string, at: number, detail?: unknown) => R.events.push([kind, +at.toFixed(1), detail ?? null]);
  // Every fetch the page makes (main.ts's d2/ wrapper calls through this one; Resource Timing leaves app:// out): how
  // many, their bytes by Content-Length (app:// and serve.ts both send it), and how long each took to answer.
  const original = window.fetch.bind(window);
  window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    const t0 = performance.now();
    R.fetched.count++;
    return original(input, init).then((response) => {
      const took = performance.now() - t0;
      R.fetched.bytes += Number(response.headers.get('content-length')) || 0;
      if (took > 1000) R.fetched.slow++;
      R.fetched.longest = Math.max(R.fetched.longest, took);
      return response;
    });
  };
  let state: string | null = null;
  let act = -1;
  let boss: unknown = null;
  let bossDead = false;
  let area: string | null = null;
  let border = false;
  let frame = 0;
  const watch = (game: any, at: number) => {
    if (game.state !== state) note('state', at, (state = game.state));
    const world = game.world;
    if (!world) return;
    if (world.act !== act) note('act', at, (act = world.act) + 1);
    if (world.actBoss && world.actBoss !== boss) {
      boss = world.actBoss;
      bossDead = false;
      note('boss', at, world.actBoss.name);
    }
    if (boss && !bossDead && (boss as any).dead) {
      bossDead = true;
      note('bossDead', at);
    }
    const terrain = game.terrainState?.();
    if (terrain) {
      if (terrain.here !== area) note('area', at, (area = terrain.here));
      const open = terrain.radius !== null;
      if (open && !border) note('border', at, terrain.name);
      border = open;
    }
    // Super uniques and uniques coming in (rank 'boss'), every 15 frames.
    if (++frame % 15 === 0) {
      for (const e of world.enemies) {
        if (e.rank !== 'boss' || e.dead || R.seen.has(e)) continue;
        R.seen.add(e);
        note('elite', at, e.name ?? null);
      }
    }
  };
  const hook = () => {
    const game = w.game;
    if (!game?.app?.ticker) return void setTimeout(hook, 20);
    const ticker = game.app.ticker;
    const update = ticker.update.bind(ticker);
    ticker.update = (time: number) => {
      const t = performance.now();
      update(time);
      const work = performance.now() - t;
      if (R.last && R.n < CAP) {
        const i = R.n++ * 3;
        R.frames[i] = t - R.last;
        R.frames[i + 1] = work;
        R.frames[i + 2] = t;
      }
      R.last = t;
      try {
        watch(game, t);
      } catch {
        // A world mid-swap: next frame.
      }
    };
  };
  hook();
}

/** What the page holds now, cheaply (no walk of the stage). */
const census = `(() => {
  const w = game.world;
  const textures = game.app.renderer.texture.managedTextures.filter(Boolean);
  let gpu = 0;
  for (const t of textures) gpu += (t.pixelWidth || 0) * (t.pixelHeight || 0) * 4;
  const heap = performance.memory;
  return {
    at: Math.round(performance.now()), time: w ? Math.round(w.time) : null, act: w ? w.act + 1 : null, state: game.state, level: game.level,
    enemies: w ? w.enemies.filter((e) => !e.dead).length : 0,
    heapMB: heap ? +(heap.usedJSHeapSize / 1048576).toFixed(1) : null, heapTotalMB: heap ? +(heap.totalJSHeapSize / 1048576).toFixed(1) : null,
    textures: textures.length, textureMB: +(gpu / 1048576).toFixed(1),
    bankMB: +((game.bank.bytes ?? 0) / 1048576).toFixed(1), bankPeakMB: +((game.bank.peak ?? 0) / 1048576).toFixed(1),
    fetched: window.__rec.fetched.count, fetchedMB: +(window.__rec.fetched.bytes / 1048576).toFixed(1), slowFetches: window.__rec.fetched.slow, longestFetchMs: Math.round(window.__rec.fetched.longest),
    dom: document.getElementsByTagName('*').length, resolution: game.app.renderer.resolution,
  };
})()`;

interface Proc {
  pid: number;
  ppid: number;
  rss: number;
  cpu: number;
  type: string;
}

/** Every process under `root` (the launched app or browser) with its type: main, renderer, gpu-process, utility:<kind>. */
function processes(root: number): Proc[] {
  const rows = execFileSync('ps', ['-A', '-o', 'pid=,ppid=,rss=,time=,command='], { encoding: 'utf8', maxBuffer: 1 << 26 })
    .split('\n')
    .filter(Boolean)
    .flatMap((line) => {
      const m = /^\s*(\d+)\s+(\d+)\s+(\d+)\s+(\S+)\s+(.*)$/.exec(line);
      if (!m) return [];
      const [, pid, ppid, rss, time, command] = m;
      // [[hh:]mm:]ss.cc
      const parts = time.split(':').map(Number);
      const cpu = parts.reduce((total, part) => total * 60 + part, 0);
      const type = /--type=(\S+)/.exec(command)?.[1] ?? 'main';
      const sub = /--utility-sub-type=(\S+)/.exec(command)?.[1]?.replace(/\.mojom\.\w+$/, '');
      return [{ pid: +pid, ppid: +ppid, rss: +rss / 1024, cpu, type: sub ? `${type}:${sub}` : type, command }];
    });
  const mine = new Set([root]);
  for (let grew = true; grew; ) {
    grew = false;
    for (const r of rows) if (!mine.has(r.pid) && mine.has(r.ppid)) (mine.add(r.pid), (grew = true));
  }
  return rows.filter((r) => mine.has(r.pid) && !/crashpad/.test(r.command)).map(({ command: _, ...r }) => r);
}

/** macOS's phys_footprint of each pid, MB (what Activity Monitor shows; a GPU process's unified memory included). */
function footprints(pids: number[]): Map<number, number> {
  const out = new Map<number, number>();
  if (process.platform !== 'darwin' || !pids.length) return out;
  try {
    const text = execFileSync('footprint', ['--noCategories', '-f', 'bytes', ...pids.map(String)], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    for (const [, pid, bytes] of text.matchAll(/\[(\d+)\]: \d+-bit\s+Footprint: (\d+) B/g)) out.set(+pid, +bytes / 1048576);
  } catch {
    // A process gone meanwhile: the next sample has it.
  }
  return out;
}

/** Open files of a process (lsof), or null where lsof isn't. */
function openFiles(pid: number) {
  try {
    return execFileSync('lsof', ['-p', String(pid)], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 1 << 26 }).split('\n').length - 2;
  } catch {
    return null;
  }
}

const percentile = (sorted: number[], p: number) => sorted[Math.min(sorted.length - 1, Math.floor((sorted.length * p) / 100))] ?? 0;
/** A stretch of frames' gaps: count, fps, p50/p95/p99/max, and how many ran past 33, 50, 100 and 250 ms. */
function frameStats(gaps: number[]) {
  const sorted = [...gaps].sort((a, b) => a - b);
  const total = gaps.reduce((a, b) => a + b, 0);
  return {
    frames: gaps.length,
    fps: total ? +((gaps.length * 1000) / total).toFixed(1) : 0,
    p50: +percentile(sorted, 50).toFixed(1),
    p95: +percentile(sorted, 95).toFixed(1),
    p99: +percentile(sorted, 99).toFixed(1),
    max: +(sorted.at(-1) ?? 0).toFixed(1),
    over33: gaps.filter((g) => g > 33.4).length,
    over50: gaps.filter((g) => g > 50).length,
    over100: gaps.filter((g) => g > 100).length,
    over250: gaps.filter((g) => g > 250).length,
  };
}

// ---- Build and launch ----

const work = mkdtempSync(join(tmpdir(), 'd2s-desktop-perf-'));
let site: Awaited<ReturnType<typeof serveSite>> | null = null;
let cdp: Cdp;
let root: number;
let mainCdp: Cdp | null = null;
let closeTarget: () => Promise<void>;

if (target === 'app') {
  if (args.includes('--rebuild-app') || !existsSync(join(ROOT, 'desktop', 'dist', 'main.cjs'))) {
    execFileSync(process.execPath, [join(ROOT, 'desktop', 'build.ts')], { cwd: ROOT, stdio: 'inherit' });
  }
  if (!args.includes('--no-build')) await buildGame(join(ROOT, 'desktop', 'dist', 'web'), false, false);
} else {
  const dist = join(ROOT, 'node_modules', '.cache', 'd2-perf-desktop', 'web');
  if (!args.includes('--no-build') || !existsSync(join(dist, 'index.html'))) await buildGame(dist, true, true);
  site = await serveSite({ dist, d2: join(ROOT, 'public', 'd2'), port: sitePort, caddyfile: join(ROOT, 'deploy', 'Caddyfile.d2survivors') });
}
const gameQuery = `class=${cls}&god${firstQuery(cls)}${query ? `&${query}` : ''}`;
const seedScript = `(${seededRandom.toString()})(${seed})`;
const recordScript = `(${recorder.toString()})()`;

if (target === 'chrome') {
  const browser = await launch({ port, width: size.width, height: size.height, scale: size.dpr, gpu: true, args: [...site!.chromeArgs, '--enable-precise-memory-info'], name: 'desktop-perf' });
  cdp = browser.cdp;
  root = browser.proc.pid!;
  closeTarget = () => browser.close();
} else {
  const userData = target === 'app' ? data : join(work, 'shell');
  const app = await launchApp({
    userData,
    port,
    inspect: target === 'app' ? inspectPort : undefined,
    query: target === 'app' ? gameQuery : undefined,
    entry: target === 'shell' ? join(import.meta.dirname, 'web-shell.cjs') : undefined,
    env: target === 'shell' ? { D2S_URL: 'about:blank' } : {},
    args: ['--enable-precise-memory-info'],
  });
  cdp = await app.page(target === 'app' ? /^app:\/\/game\// : /^about:blank/);
  mainCdp = await app.main();
  root = app.proc.pid!;
  closeTarget = () => app.close();
}
const evaluate = <T = any>(expression: string) => cdp.evaluate<T>(expression);
async function until(expression: string, timeout = 180_000) {
  const t0 = Date.now();
  for (;;) {
    const value = await evaluate(expression).catch(() => null);
    if (value) return value;
    if (Date.now() - t0 > timeout) throw new Error(`Timed out waiting for ${expression}`);
    await sleep(200);
  }
}

const samples: any[] = [];
let summary: any = null;
const started = Date.now();
try {
  if (!native) await cdp.send('Emulation.setDeviceMetricsOverride', { width: size.width, height: size.height, deviceScaleFactor: size.dpr, mobile: false });
  await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: seedScript });
  await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: recordScript });
  if (target === 'app') await cdp.send('Page.reload', { ignoreCache: true });
  else await cdp.send('Page.navigate', { url: `${site!.game}?${gameQuery}` });
  await until(`window.game?.state === 'playing' && game.world?.monsters?.settled`);
  const pageStart = await evaluate<number>('performance.now()');
  await evaluate(`(${driver.toString()})(${JSON.stringify({ maxMinutes: 1e9, keep, plan, toAct, realTime: true })}, ${decide.toString()}, ${leavingAct.toString()})`);
  console.error(`${target}: playing (${gameQuery}), sampling every ${every} s`);
  let lastFiles = 0;
  let files: number | null = null;
  for (;;) {
    await sleep(every * 1000);
    const page = await evaluate(census).catch(() => null);
    const procs = processes(root);
    const fp = footprints(procs.map((p) => p.pid));
    const byType: Record<string, { rss: number; footprint: number; cpu: number; n: number }> = {};
    for (const p of procs) {
      const t = (byType[p.type] ??= { rss: 0, footprint: 0, cpu: 0, n: 0 });
      t.rss += p.rss;
      t.footprint += fp.get(p.pid) ?? 0;
      t.cpu += p.cpu;
      t.n++;
    }
    let main: any = null;
    if (mainCdp) {
      const heap = await mainCdp.send('Runtime.getHeapUsage').catch(() => null);
      const usage = await mainCdp.evaluate<string>('JSON.stringify(process.memoryUsage())').catch(() => null);
      main = { heapMB: heap ? +(heap.usedSize / 1048576).toFixed(1) : null, ...(usage ? JSON.parse(usage) : {}) };
      for (const k of ['rss', 'heapTotal', 'heapUsed', 'external', 'arrayBuffers']) if (typeof main[k] === 'number') main[k] = +(main[k] / 1048576).toFixed(1);
    }
    // Open files of the app's main process every 30 s (lsof is slow).
    if (target === 'app' && Date.now() - lastFiles >= 30_000) {
      lastFiles = Date.now();
      files = openFiles(root);
    }
    const real = Math.round((Date.now() - started) / 1000);
    const row = { real, ...page, procs: Object.fromEntries(Object.entries(byType).map(([k, v]) => [k, { rss: Math.round(v.rss), footprint: Math.round(v.footprint), cpu: +v.cpu.toFixed(1), n: v.n }])), main, files };
    samples.push(row);
    const pr = row.procs;
    const total = Object.values(pr).reduce((sum: number, v: any) => sum + v.footprint, 0);
    console.error(
      `${String(real).padStart(5)}s act ${page?.act ?? '?'} ${page?.state ?? '?'} t=${page?.time ?? '?'} L${page?.level ?? '?'} | heap ${page?.heapMB} MB, tex ${page?.textureMB} MB, bank ${page?.bankMB} (peak ${page?.bankPeakMB}) | fetched ${page?.fetched} (${page?.fetchedMB} MB, ${page?.slowFetches} slow) | footprint ${Math.round(total)} MB: ${Object.entries(pr)
        .map(([k, v]: [string, any]) => `${k} ${v.footprint || v.rss}`)
        .join(', ')}${main ? ` | main heap ${main.heapMB} ext ${main.external}` : ''}${files !== null ? ` | files ${files}` : ''}`,
    );
    const over = await evaluate<boolean>(`window.__harness?.done || ['dead', 'select', 'town'].includes(game.state)`).catch(() => false);
    if (over || Date.now() - started > minutes * 60_000) break;
  }
  const end = await evaluate(`({ end: window.__harness.end, error: window.__harness.error })`).catch(() => null);
  console.error('end:', JSON.stringify(end));

  // ---- What it measured ----
  const raw = await evaluate<{ frames: number[]; events: any[] }>(`(() => { const R = window.__rec; return { frames: Array.from(R.frames.subarray(0, R.n * 3), (v) => +v.toFixed(2)), events: R.events }; })()`);
  const frames: { gap: number; work: number; at: number }[] = [];
  for (let i = 0; i < raw.frames.length; i += 3) if (raw.frames[i + 2] >= pageStart) frames.push({ gap: raw.frames[i], work: raw.frames[i + 1], at: raw.frames[i + 2] });
  const events = raw.events.map(([kind, at, detail]) => ({ kind, at, detail }));
  const between = (from: number, to: number) => frames.filter((f) => f.at > from && f.at <= to);
  // The act each frame was in, by the act events; travel frames apart.
  const travels: { from: number; to: number; act: number }[] = [];
  let travelFrom: number | null = null;
  for (const e of events) {
    if (e.kind !== 'state') continue;
    if (e.detail === 'travel') travelFrom = e.at;
    else if (travelFrom !== null) {
      const act = [...events].reverse().find((x) => x.kind === 'act' && x.at <= e.at)?.detail ?? null;
      travels.push({ from: travelFrom, to: e.at, act });
      travelFrom = null;
    }
  }
  const acts: Record<string, any> = {};
  const actAt = (at: number) => {
    if (travels.some((t) => at > t.from && at <= t.to)) return 'travel';
    return `act ${[...events].reverse().find((x) => x.kind === 'act' && x.at <= at)?.detail ?? '?'}`;
  };
  const grouped = new Map<string, number[]>();
  for (const f of frames) {
    const k = actAt(f.at);
    (grouped.get(k) ?? grouped.set(k, []).get(k)!).push(f.gap);
  }
  for (const [k, gaps] of grouped) acts[k] = frameStats(gaps);
  const works = frames.map((f) => f.work).sort((a, b) => a - b);
  const moments = events
    .filter((e) => ['boss', 'bossDead', 'elite', 'border', 'area'].includes(e.kind))
    .map((e) => ({ ...e, t: +((e.at - pageStart) / 1000).toFixed(1), ...frameStats(between(e.at, e.at + 8000).map((f) => f.gap)) }));
  const travelRows = travels.map((t) => ({
    act: t.act,
    t: +((t.from - pageStart) / 1000).toFixed(1),
    seconds: +((t.to - t.from) / 1000).toFixed(2),
    during: frameStats(between(t.from, t.to).map((f) => f.gap)),
    after: frameStats(between(t.to, t.to + 8000).map((f) => f.gap)),
  }));
  summary = {
    target,
    data: target === 'app' ? data : 'public/d2 (website)',
    query: gameQuery,
    size: native ? 'native' : size,
    end,
    overall: { ...frameStats(frames.map((f) => f.gap)), workP50: +percentile(works, 50).toFixed(2), workP95: +percentile(works, 95).toFixed(2), workMax: +(works.at(-1) ?? 0).toFixed(1) },
    acts,
    travels: travelRows,
    moments,
  };
  console.log(`\n${target} overall: ${JSON.stringify(summary.overall)}`);
  for (const [k, v] of Object.entries(acts)) console.log(`  ${k.padEnd(7)} ${JSON.stringify(v)}`);
  console.log('travels:');
  for (const t of travelRows) console.log(`  into act ${t.act} at ${t.t}s: ${t.seconds}s, during max ${t.during.max} (${t.during.over100} >100ms), after 8s max ${t.after.max} (${t.after.over50} >50ms, ${t.after.over100} >100ms)`);
  console.log('moments (8 s after):');
  for (const m of moments.filter((m) => m.kind !== 'area')) console.log(`  ${m.kind.padEnd(8)} ${String(m.detail ?? '').padEnd(28)} at ${m.t}s: max ${m.max} ms, p95 ${m.p95}, ${m.over50} >50ms, ${m.over100} >100ms`);
  const json = opt('json', '');
  if (json) {
    mkdirSync(join(json, '..'), { recursive: true });
    writeFileSync(json, JSON.stringify({ summary, samples, events, frames: frames.length }, null, 1));
  }
} finally {
  await closeTarget!();
  await site?.close();
  rmSync(work, { recursive: true, force: true });
}
