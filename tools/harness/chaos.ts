/**
 * The chaos harness (HOR-8181): honest online runs played in a real headless Chrome under a page's kind of trouble,
 * each replayed in Node on the replay box's own path, so a page/replay divergence is found here before a player's run
 * is refused for it. Every cause found before was page-only state reaching the simulation (art loaded or not, state
 * kept between runs, previews, real-time waits, drop art: docs/audits/2026-11-17-replay-determinism.md); this plays the
 * page the way players' browsers do and sets each run against its replay.
 *
 * What runs: the replay service (tools/replay/service.ts, this checkout as build "dev"), the Worker's own code in Node
 * (tools/replay/localServer.ts --wall, a browser's origin allowed), this checkout's Vite dev server pointed at it
 * (VITE_ONLINE_API), and one Chrome at a time. Each page is a player's online tab (PLAY ONLINE's camp, a bearer
 * session in its sessionStorage); the harness's bot (driver.ts, through job.ts playJob as matrix.ts --browser plays it)
 * plays each run from the camp's waypoint (Game.startAt) and leaves it as a player does (SAVE AND EXIT, or her death).
 * The server sends each run's replay job to the service; the run's proof is read back as staging's smoke reads it. The
 * page's world checksum is traced at every tick (OnlineRun.turn, as onlinePlay.ts's D2S_TRACE_SUMS) and set beside the
 * replay's trace, so a divergence is named by its first parted checkpoint (batch, tick, sections and sub-hashes, from
 * the verdict: batchCheck.ts differsLine) and its first parted tick and sections (the traces).
 *
 * The stresses, each a switch (--stress a,b,... | all | none; a page draws a seeded few of those given):
 *   art-late    every d2/ file 1.5-6 s late (a slow line)
 *   art-order   every d2/ file 0-3 s late, each its own: art arrives in a random order
 *   art-never   a seeded fifth of the pictures and the monster looks' sheets never come (refused at every try), but
 *               the menus', the HUD's and the camp's (without the camp's pictures the campfire stands in, and the
 *               bot starts its runs from the camp's waypoint: HOR-8196)
 *   hide        the tab hidden mid-run (visibilitychange, then its main thread stalled) for 2-20 s, then shown and resumed
 *   slow        the CPU throttled 3-6x for stretches (Emulation.setCPUThrottlingRate)
 *   skip        frames skipped: the main thread stalled 0.3-2.5 s at a time (the debugger paused)
 *   screens     mid-run: the character screen (C) with every bag item previewed, the mercenary's panel (O), the skill
 *               tree (T), the Esc menu, each by its real key
 *   pages       several runs on one page: another class after the first (a hero switch), PLAY AGAIN after a death
 *   continue    the first run left by SAVE AND EXIT, then CONTINUE on the same page
 *   replay      a Terror tier's REPLAY of a cleared tier (Terror pages)
 *   input       a desktop's clicks and held button (mouse) on the field mid-run
 * Every page is a desktop's (mouse).
 *
 * The endgame's modes (HOR-8155, HOR-8179, HOR-8111) are tiers of their own in --tiers: a number is a Terror tier, which
 * plays as the Pit (no loot till its boss, pit.ts pitTier); `siege` is The Siege from the waypoint (its act bosses'
 * portals taken by the bot, driver.ts endPortal, its run levels' boon cards as the level-up's), `infernal` The Infernal
 * Siege (her record opened), `craft` Tools of the Trade from Charsi's menu (its wave-end picks pressed by their keys).
 * CONTINUE, a second run (`pages`) and every stress play on them as on a tier; a REPLAY on Terror tiers alone.
 *
 *   node tools/harness/chaos.ts [--classes all|a,b] [--tiers normal,1,50,150,siege,infernal,craft] [--runs 2] [--seconds 75]
 *     [--stress all] [--per-page 3] [--seed 1] [--out dir] [--keep]
 *     [--from N]      the sweep from its Nth page, the plan the same (a sweep cut short, resumed)
 *     [--short]       the suite's: one page, a Sorceress on Normal, ~1 minute, art-order, hide, skip, screens, input
 *     [--no-trace]    no per-tick trace on either side (the verdict's checkpoint alone)
 *     [--detail]      every tick's full detail on both sides (trace.ts D2S_TRACE_FULL): a parting names its first field
 *                     (each monster, the hero, her build, each system), at a cost to the page's frames
 *     [--port N]      Vite's port (a free one unless said)
 *
 * Writes <out>/report.md (each run: its page, device, start, stresses and what they did, its verdict and where it parted),
 * <out>/runs.jsonl, and for each divergence its job and both traces in <out>/parted/. Exits 1 on any divergence (a run
 * refused by its replay, or whose traces part), or when no run was proven at all. Needs public/d2 and a Chrome.
 * One heavy job: run it alone (docs/cloud.md). Commit nothing while it runs: its replays play the checkout's HEAD, and a
 * page built before a commit is another build to them (it stops, saying so).
 */
import { execSync, spawn, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer, request as httpRequest } from 'node:http';
import { createServer as netServer } from 'node:net';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { launch, sleep, type Browser, type Cdp } from '../video/browser.ts';
import { encodeBundle, makePack } from '../replay/bundle.ts';
import { call as net, json } from '../replay/net.ts';
import { readTrace } from '../replay/trace.ts';
import { smokeSession } from '../replay/onlinePlay.ts';
import { removeTempDir, sweepTemp, tempDir } from '../tempDir.ts';
import { driver, hitContext, leavingAct, standsStill } from './driver.ts';
import { playJob, startRecord, type Job, type Page, type Settings } from './job.ts';
import { decide } from './picker.ts';
import { fdlibm } from '../../src/game/simMath.ts';
import { DATA_FILES } from '../../src/game/dataHash.ts';
import { CLASSES, fileDraw, isEndgameMode, partedTick, planSweep, readTier, report, seeded, startLabel, STRESSES, type PagePlan, type RunPlan, type RunResult, type Start, type Stress, type Tier } from './chaosPlan.ts';

/** The tier a craft page's hero has cleared: past Tools of the Trade's unlock (craft.ts CRAFT_UNLOCK, 100). */
const CRAFT_TIER = 101;
/** The tier an Infernal page's hero has cleared at least: The Infernal Siege's unlock (siege.ts INFERNAL_UNLOCK, HOR-8728). */
const INFERNAL_UNLOCK = 300;

export { CLASSES, STRESSES };

const args = process.argv.slice(2);
const opt = (name: string, fallback: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : fallback;
};
const flag = (name: string) => args.includes(`--${name}`);
const root = fileURLToPath(new URL('../..', import.meta.url));

// ---------------------------------------------------------------------------------------------------------------------

async function main() {
  const short = flag('short');
  const classes = short ? ['sorceress'] : opt('classes', 'all') === 'all' ? [...CLASSES] : opt('classes', '').split(',').filter(Boolean);
  const tiers: Tier[] = (short ? 'normal' : opt('tiers', 'normal,1,50,150')).split(',').map(readTier);
  const runs = short ? 1 : Number(opt('runs', '2'));
  const seconds = Number(opt('seconds', short ? '50' : '75'));
  const stressArg = short ? 'art-order,hide,skip,screens,input' : opt('stress', 'all');
  const stresses = (stressArg === 'all' ? [...STRESSES] : stressArg === 'none' ? [] : stressArg.split(',')) as Stress[];
  for (const s of stresses) if (!STRESSES.includes(s)) throw new Error(`no stress "${s}" (${STRESSES.join(', ')})`);
  const perPage = short ? stresses.length : Number(opt('per-page', '3'));
  const seed = Number(opt('seed', '1'));
  const trace = !flag('no-trace');
  const detail = trace && flag('detail');
  const commit = (() => {
    try {
      return execSync('git rev-parse --short HEAD', { cwd: root, encoding: 'utf8' }).trim();
    } catch {
      return '';
    }
  })();
  const out = opt('out', join(root, 'tools/harness/reports', `chaos-${Date.now()}`));
  mkdirSync(join(out, 'parted'), { recursive: true });
  // --from N: the sweep from its Nth page (1 the first), the plan the same, so a sweep cut short goes on where it stopped.
  const from = Math.max(1, Number(opt('from', '1')));
  const plan = planSweep({ classes, tiers, runs, seconds, stresses, perPage, seed }).slice(from - 1);
  console.log(`[chaos] ${plan.length} pages, ${plan.reduce((n, p) => n + p.runs.length, 0)} runs -> ${out}`);

  sweepTemp();
  const work = tempDir('chaos', flag('keep'));
  const children: ChildProcess[] = [];
  const stop = () => children.forEach((c) => c.kill('SIGKILL'));
  process.on('exit', stop);
  process.on('SIGINT', () => process.exit(130));
  process.on('SIGTERM', () => process.exit(143));
  const start = (script: string, argv: string[], env: NodeJS.ProcessEnv = process.env) => {
    const child = spawn(process.execPath, [join(root, script), ...argv], { cwd: root, stdio: ['ignore', 'pipe', 'inherit'], env });
    children.push(child);
    return new Promise<{ port: number; line: Record<string, unknown> }>((done, fail) => {
      createInterface({ input: child.stdout! }).on('line', (text) => {
        try {
          const line = JSON.parse(text);
          if (line.listening) done({ port: line.listening, line });
        } catch {
          // Its own log lines.
        }
      });
      child.on('exit', (code) => fail(new Error(`${script} ended (${code}) before it listened`)));
    });
  };

  // The replay service: this checkout as build "dev", as check.ts runs it, every replay traced tick by tick.
  const traceDir = join(work, 'trace');
  mkdirSync(traceDir, { recursive: true });
  // A data file missing from public/d2 hashes as missing in Node's pack but as the dev server's HTML fallback in Chrome:
  // every ticket would be refused `no_simulation`. Mirror the extraction the code plays (the beta's /next/ for batch/next).
  const missing = DATA_FILES.filter((f) => !existsSync(join(root, 'public/d2', f)));
  if (missing.length) throw new Error(`public/d2 lacks ${missing.join(', ')}: npm run fetch-d2 -- --base-url https://d2survivors.example/next/`);
  const pack = makePack();
  if (process.env.D2S_DEBUG) console.error(`[chaos] the sim pack's data: ${pack.id}`);
  const packFile = join(work, 'pack.gz');
  writeFileSync(packFile, encodeBundle(pack));
  const buildFile = join(work, 'build.gz');
  const standIn = 'stand-in: the service plays dev from its build root';
  writeFileSync(buildFile, standIn);
  const served = `dev.${createHash('md5').update(standIn).digest('hex').slice(0, 12)}`;
  const { D2S_FILE_REFUSED: _r, D2S_FILE_LATE: _l, ...clean } = process.env;
  const service = await start('tools/replay/service.ts', ['--port', '0', '--data', join(work, 'service'), '--workers', '1', '--build-root', `dev=${root}`, '--build-root', `${served}=${root}`, '--no-key'], {
    ...clean,
    ...(trace && { D2S_TRACE_SUMS: join(traceDir, 't') }),
    ...(detail && { D2S_TRACE_FULL: '1' }),
  });
  const serviceDirect = `http://127.0.0.1:${service.port}`;
  // Between the server and the service: every job kept by its run, to keep a divergence's job.
  const jobs = new Map<string, string>();
  const relay = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c)).on('end', () => {
      const body = Buffer.concat(chunks);
      if (req.method === 'POST' && req.url === '/replay') {
        try {
          jobs.set(JSON.parse(body.toString('utf8')).run, body.toString('utf8'));
        } catch {
          // Not a job: the service says so.
        }
      }
      const fwd = httpRequest(`${serviceDirect}${req.url}`, { method: req.method, headers: { ...req.headers, 'content-length': String(body.length) } }, (answer) => {
        res.writeHead(answer.statusCode ?? 502, answer.headers);
        answer.pipe(res);
      });
      fwd.on('error', () => res.writeHead(502).end());
      fwd.end(body);
    });
  });
  await new Promise<void>((done) => relay.listen(0, '127.0.0.1', done));
  const relayUrl = `http://127.0.0.1:${(relay.address() as { port: number }).port}`;

  // The page: this checkout's dev server, its online play pointed at the local Worker. A page on localhost calling
  // 127.0.0.1 is another site, so the game keeps its session as a bearer token in the tab (api.ts webTransport).
  const vitePort = Number(opt('port', String(await freePort())));
  const origin = `http://localhost:${vitePort}`;
  const server = await start('tools/replay/localServer.ts', ['--port', '0', '--replay-url', relayUrl, '--sample', 'all', '--pack', packFile, '--pack-id', pack.id, '--build', buildFile, '--build-id', 'dev', '--wall', '--origin', origin]);
  const base = `http://127.0.0.1:${server.port}`;
  const smokeKey = String(server.line.smokeKey);
  const vite = spawn(join(root, 'node_modules/.bin/vite'), ['--port', String(vitePort), '--strictPort', '--host', '127.0.0.1'], { cwd: root, stdio: 'ignore', env: { ...process.env, VITE_ONLINE_API: base } });
  children.push(vite);
  for (let i = 0; ; i++) {
    try {
      if ((await fetch(`http://127.0.0.1:${vitePort}/`)).ok) break;
    } catch {
      // Not up yet.
    }
    if (i > 240) throw new Error('Vite never came up');
    await sleep(500);
  }

  const results: RunResult[] = [];
  const say = (r: RunResult) => {
    results.push(r);
    appendFileSync(join(out, 'runs.jsonl'), `${JSON.stringify(r)}\n`);
    console.log(`${r.divergent ? 'PART' : r.truth === 'proven' ? 'ok  ' : 'ERR '} ${r.page} ${r.cls} ${r.start} [${r.stresses.join(',')}]: ${r.truth}${r.parted ? ` at act ${r.parted.act} tick ${r.parted.tick}: ${r.parted.why}` : ''}; ${r.traced}${r.error ? `; ${r.error}` : ''}`);
  };

  // The service replays build "dev" as the checkout's HEAD stands at each job, the pages as Vite named it as it started:
  // a commit made meanwhile has every later run refused as another build's (start.ts otherBuild). Stopped, said.
  const headAt = () => execSync('git rev-parse HEAD', { cwd: root, encoding: 'utf8' }).trim();
  const head = headAt();
  for (const page of plan) {
    if (headAt() !== head) {
      console.log(`[chaos] the checkout's HEAD moved from ${head.slice(0, 9)} to ${headAt().slice(0, 9)} under the sweep: its replays would play another build. Stopped before ${page.id}.`);
      break;
    }
    // Each page its own account (a fresh save on Normal; on a tier, the class's hero who beat Hell's Baal).
    // The smoke key answers the load test's +load<n> addresses (emailCode.ts smokeAddress), each an account of its own.
    const token = await smokeSession(base, smokeKey, 'dev', {}, `smoke+load${810000 + from - 1 + plan.indexOf(page)}@d2survivors.example`, `Chaos_${letters(from - 1 + plan.indexOf(page))}`);
    if (page.tier !== 'normal') await heroSave(base, token, page.runs[0].cls, page.tier);
    if (process.env.D2S_DEBUG && isEndgameMode(page.tier)) debug(`${page.id}: the ${page.tier} hero's save in`);
    try {
      await playPage(page, { detail, origin, token, base, smokeKey, trace, traceDir, jobs, out, say });
    } catch (error) {
      say({ page: page.id, device: page.device, tier: page.tier, cls: page.runs[0].cls, start: '-', stresses: page.stresses, did: [], run: null, ended: null, died: false, ticks: 0, truth: 'unplayed', verdict: '', parted: null, traced: '', divergent: false, error: String((error as Error)?.stack ?? error).slice(0, 1500), pageErrors: [] });
    }
  }

  writeFileSync(join(out, 'report.md'), report(results, { plan, commit, seconds, stresses, seed }));
  relay.close();
  vite.kill('SIGTERM');
  if (!flag('keep')) removeTempDir(work);
  const parted = results.filter((r) => r.divergent).length;
  const proven = results.filter((r) => r.truth === 'proven').length;
  console.log(`CHAOS ${JSON.stringify({ runs: results.length, proven, parted, unplayed: results.filter((r) => r.truth !== 'proven' && !r.divergent).length, report: join(out, 'report.md') })}`);
  process.exit(parted || !proven ? 1 : 0);
}

/** `promise`, or a rejection after `ms`: a page call that never answers (a stalled page) doesn't hold the harness. */
const within = <T>(promise: Promise<T>, ms: number) => Promise.race([promise, new Promise<never>((_, no) => setTimeout(() => no(new Error(`no answer in ${ms} ms`)), ms))]);

/** A progress line under D2S_DEBUG. */
const debug = (line: string) => process.env.D2S_DEBUG && console.error(`[chaos ${new Date().toISOString().slice(11, 19)}] ${line}`);

/** A name's letters for page `n` (a player's name takes no digits): a, b, ... z, ba, bb... */
const letters = (n: number): string => (n >= 26 ? letters(Math.floor(n / 26)) : '') + String.fromCharCode(97 + (n % 26));

const freePort = () =>
  new Promise<number>((resolve) => {
    const s = netServer();
    s.listen(0, () => {
      const p = (s.address() as { port: number }).port;
      s.close(() => resolve(p));
    });
  });

/**
 * The class's hero who beat Hell's Baal (tools/harness/heroes/<class>-terror.json, check.ts's) as the account's save, then
 * her Terror opened at `tier` with the server's own fresh offers and `tier` her best, so a REPLAY may play it
 * (localServer.ts /local/terror: the smoke key's smoke-terror past its cap of 50). The server's own save: every run of it
 * is honest.
 */
async function heroSave(base: string, token: string, cls: string, page: Tier) {
  const save = JSON.parse(readFileSync(join(root, 'tools/harness/heroes', `${cls}-terror.json`), 'utf8')).checkpoint as Record<string, any>;
  delete save.mode;
  // The endgame's modes (HOR-8155, HOR-8111): The Siege needs only her Terror hero; The Infernal Siege Terror 300 cleared
  // (HOR-8728, siege.ts infernalOpen); the craft a tier past CRAFT_UNLOCK cleared (craftSave.ts craftUnlocked).
  if (page === 'infernal') save.terror = { ...save.terror, [cls]: { ...save.terror?.[cls], best: Math.max(save.terror?.[cls]?.best ?? 0, INFERNAL_UNLOCK) } };
  // The Infernal Siege's hero holds INFERNAL_UNLOCK as her best (HOR-8766: /local/terror below wrote her best back to
  // tier 1, so infernalOpen said no and no Infernal page ever began since HOR-8728).
  const tier = page === 'craft' ? CRAFT_TIER : page === 'infernal' ? INFERNAL_UNLOCK : typeof page === 'number' ? page : 1;
  await net(`${base}/v1/save/softcore`, { headers: { 'x-d2s-build': 'dev', authorization: `Bearer ${token}` } });
  const put = json(await net(`${base}/local/save`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ mode: 'softcore', save }) }));
  if (!put.given) throw new Error(`the hero's save never went in (${JSON.stringify(put)})`);
  // Loaded once now, so the server brings it up to this version and writes it back (meta.ts upgradeSave): the tiers set
  // below are then never boxed after (HOR-8337's boxTiers on a save from before TIER_BOX_VERSION took the Infernal
  // hero's Terror 300 back to 249, and the Infernal Siege never opened, HOR-8766).
  await net(`${base}/v1/save/softcore`, { headers: { 'x-d2s-build': 'dev', authorization: `Bearer ${token}` } });
  const opened = json(await net(`${base}/local/terror`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ mode: 'softcore', cls, open: tier, best: tier }) }));
  if (!opened.opened) throw new Error(`Terror ${tier} never opened (${JSON.stringify(opened)})`);
}

interface PageEnv {
  /** --detail: every tick's full detail on both sides (trace.ts D2S_TRACE_FULL), so a parting names its first field. */
  detail: boolean;
  origin: string;
  token: string;
  base: string;
  smokeKey: string;
  trace: boolean;
  traceDir: string;
  jobs: Map<string, string>;
  out: string;
  say: (r: RunResult) => void;
}

/** Plays a page's runs in one Chrome, its stresses on, each run's proof read back and set against its replay. */
async function playPage(page: PagePlan, env: PageEnv) {
  const rand = seeded(page.seed);
  const has = (s: Stress) => page.stresses.includes(s);
  // A desktop: 1280 by 720, a mouse.
  const chrome: Browser = await launch({ port: await freePort(), width: 1280, height: 720, scale: 1, gpu: false, name: 'chaos' });
  const { cdp } = chrome;
  const pageErrors: string[] = [];
  try {
    // The tab's online camp and session, the page's errors kept.
    await cdp.send('Page.addScriptToEvaluateOnNewDocument', {
      // The site's hosted d2/ chosen, as a returning player's browser keeps it (ownFiles/choice.ts): a desktop page goes to
      // the setup page without it.
      source: `try { localStorage.setItem('d2s:files', 'hosted'); sessionStorage.setItem('d2s:online', 'softcore'); sessionStorage.setItem('d2s:camp-after-reload', 'softcore'); sessionStorage.setItem('d2s:online-session', ${JSON.stringify(env.token)}); } catch {}
        window.__refused = []; const f = window.fetch; window.fetch = async (...a) => { const r = await f(...a); try { const u = String(a[0]?.url ?? a[0]); if (!r.ok && u.includes('/v1/')) window.__refused.push(r.status + ' ' + u.slice(u.indexOf('/v1/')) + ' ' + String(a[1]?.body ?? '').replace(/"(version|hash|key|data)":"?[^,]*,?/g, '').slice(0, 200) + ' -> ' + (await r.clone().text()).slice(0, 300)); } catch {} return r; };
        window.__errs = []; addEventListener('error', (e) => window.__errs.push(String(e.message))); addEventListener('unhandledrejection', (e) => window.__errs.push(String(e.reason && e.reason.stack || e.reason)));`,
    });
    const art = artPolicy(page, rand);
    if (art) await interceptArt(cdp, art);
    await cdp.send('Page.navigate', { url: `${env.origin}/play/` });
    await waitCamp(cdp, 'the online camp never opened', true);
    await cdp.evaluate(INSTALL.replace('__DETAIL__', String(env.detail)));
    if (art) console.log(`  ${page.id}: ${page.device}, art ${art.label}`);
    let lastDied = false;
    for (let k = 0; k < page.runs.length; k++) {
      const plan = page.runs[k];
      const did: string[] = [];
      let runId: string | null = null;
      let error: string | undefined;
      const errsBefore = Number(await cdp.evaluate('window.__errs.length').catch(() => 0));
      try {
        if (k > 0 && !(plan.start.kind === 'again' && lastDied)) await waitCamp(cdp, `the camp never opened again after run ${k}`);
        // A hero switch, or PLAY AGAIN from her death's screen.
        let start: Start = plan.start;
        if (start.kind === 'again') {
          if (lastDied && plan.cls === page.runs[k - 1].cls) did.push('PLAY AGAIN after her death');
          else {
            start = { kind: 'new', difficulty: 'normal' };
            did.push(lastDied ? `a hero switch to ${plan.cls} after her death` : `a hero switch to ${plan.cls}`);
          }
        }
        runId = await beginRun(cdp, plan.cls, start, lastDied && plan.start.kind === 'again' && start.kind === 'again', did);
        if (!runId) throw new Error('no run began');
        debug(`${page.id} run ${k + 1}: ${runId} began (${JSON.stringify(start)})`);
        const stresser = stressRun(cdp, page, rand, did);
        const watch = process.env.D2S_DEBUG ? setInterval(() => void within(cdp.evaluate(`JSON.stringify({ state: window.game.state, time: Math.round(window.game.world?.time ?? -1), batches: window.game.onlineRun?.ticks ?? null, done: window.__harness?.done ?? null, err: window.__harness?.error ?? null })`), 10_000).then((at) => debug(`${page.id} run ${k + 1}: ${at}; ${did.at(-1) ?? ''}`)).catch(() => {}), 30_000) : null;
        const ended = await drive(cdp, plan).finally(() => watch && clearInterval(watch));
        await stresser.stop();
        debug(`${page.id} run ${k + 1}: the bot is done (${ended.died ? 'died' : 'alive'}), leaving`);
        did.push(...ended.did);
        // How far the endgame's run went (HOR-8155, HOR-8179, HOR-8111), so the report says what of its mode was played.
        const reached = String(await within(cdp.evaluate(MODE_LINE), 10_000).catch(() => ''));
        if (reached) did.unshift(reached);
        lastDied = ended.died;
        // Left as a player leaves it: SAVE AND EXIT for what follows; a death's screen stays for PLAY AGAIN, else the menu.
        const left = await leave(cdp, plan, page.runs[k + 1]);
        if (left) did.push(left);
      } catch (e) {
        error = String((e as Error)?.message ?? e).slice(0, 1500);
        // The page as it stood: its run abandoned as a closed tab's; the next run on a fresh look of the camp.
        await cdp.evaluate('(async () => { const r = window.game?.onlineRun; if (r && !r.over) await r.finish("quit"); })()').catch(() => {});
        lastDied = false;
      }
      runId ??= await cdp.evaluate('window.__chaos?.runs.at(-1) ?? null').catch(() => null);
      debug(`${page.id} run ${k + 1}: left${error ? ` (${error})` : ''}; its proof...`);
      const errs: string[] = await cdp.evaluate(`window.__errs.slice(${errsBefore})`).catch(() => []);
      pageErrors.push(...errs);
      env.say(await judge(cdp, env, page, plan, runId, did, error, errs));
    }
  } finally {
    await chrome.close();
  }
}

/** Waits for the game in its camp, ready for the waypoint (real time: a Chrome page). */
async function waitCamp(cdp: Cdp, why: string, boot = false) {
  const since = Date.now();
  let reopened = 0;
  for (;;) {
    const at = await cdp
      .evaluate(`JSON.stringify({ href: location.href, state: window.game?.state ?? null, camp: !!window.game?.camp, run: !!window.game?.onlineRun, text: (document.body?.innerText ?? '').replace(/\\s+/g, ' ').slice(0, 200), errs: (window.__errs ?? []).slice(-3) })`)
      .then(JSON.parse)
      .catch(() => null);
    if (process.env.D2S_DEBUG && Math.round((Date.now() - since) / 500) % 60 === 0) console.error(`[chaos] waiting for the camp: ${JSON.stringify(at)}`);
    if (at?.camp && at.state === 'camp' && !at.run) return;
    // The dev server restarts once as it first bundles the game's dependencies: a page opened then is Chrome's error page.
    if (boot && String(at?.href ?? '').startsWith('chrome-error') && reopened++ < 5) {
      await sleep(3000);
      await cdp.send('Page.reload');
    }
    if (Date.now() - since > (boot ? 300_000 : 180_000)) {
      // The game's own last notes (diagnostics.ts), as boot.ts says a Node page's.
      const notes = await within(cdp.evaluate(`(async () => (await import('/src/game/diagnostics.ts')).diagnostics.log.entries.slice(-5).map((e) => e.level + ': ' + String(e.text).slice(0, 200)))()`), 10_000).catch(() => []);
      throw new Error(`${why} (${JSON.stringify({ ...at, notes })})`);
    }
    await sleep(500);
  }
}

/**
 * Installed once a page: each run's id as it begins, its death, and with tracing the world's checksum before every
 * tick its run logs (OnlineRun.turn, where onlinePlay.ts traces a Node page's), to set beside its replay's trace.
 */
const INSTALL = `(async () => {
  if (window.__chaos) return true;
  const { OnlineRun } = await import('/src/game/online/run.ts');
  const { lineOf } = await import('/tools/replay/traceDetail.ts');
  const { minionsOf } = await import('/src/game/minions.ts');
  const { bodiesOf } = await import('/src/game/summonBodies.ts');
  const { sumStates } = await import('/src/game/checksum.ts');
  const c = (window.__chaos = { runs: [], died: {}, traces: {}, trace: true, detail: __DETAIL__ });
  const begin = OnlineRun.prototype.begin;
  OnlineRun.prototype.begin = function (...a) { if (!c.runs.includes(this.ticket.run)) c.runs.push(this.ticket.run); return begin.apply(this, a); };
  const turn = OnlineRun.prototype.turn;
  OnlineRun.prototype.turn = function (...a) {
    const g = window.game, w = g && g.world;
    // With --detail, the replay's own full line (trace.ts traceLine under D2S_TRACE_FULL), so a parting names its field.
    if (c.trace && w && !this.over) (c.traces[this.ticket.run] ??= []).push(c.detail ? lineOf(g, g.worldSum(w), a, [...minionsOf(w, undefined, true), ...bodiesOf(w)], sumStates(w), { full: true }) : JSON.stringify({ ...g.worldSum(w), state: g.state }));
    return turn.apply(this, a);
  };
  const finish = OnlineRun.prototype.finish;
  OnlineRun.prototype.finish = function (end, ...m) { if (end === 'death') c.died[this.ticket.run] = true; return finish.call(this, end, ...m); };
  // What online play says in D2's popup over the camp (drawn, never in the page's text): kept to say it.
  c.notes = [];
  const say = window.game.onlineSay;
  window.game.onlineSay = function (note, ...a) { c.notes.push(String(note?.text ?? note).slice(0, 160)); return say.call(this, note, ...a); };
  return true;
})()`;

/** Where a run of the endgame's modes stands as it's left: The Siege's acts and boons, the craft's waves, the Pit's tier. */
const MODE_LINE = `(() => {
  const g = window.game, w = g && g.world;
  if (!w) return '';
  if (w.siege) { const b = w.siege.boons; return (w.siege.infernal ? 'The Infernal Siege' : 'The Siege') + ': ' + w.siege.acts + ' acts behind her, Terror ' + (w.terror ? w.terror.tier : '?') + ', run level ' + (b ? b.level : 0) + ', ' + (b ? b.picks.length : 0) + ' boons'; }
  if (w.craft) return 'Tools of the Trade: wave ' + (w.craft.wave + 1) + ', ' + ((w.craft.state && w.craft.state.picks) ? w.craft.state.picks.length : 0) + ' picks' + (w.craft.final ? ', the final fight' : '') + (w.craft.won ? ', won' : '');
  if (w.terror) return 'the Pit: Terror ' + w.terror.tier + ', ' + w.kills + ' kills';
  return '';
})()`;

/** The run started from the camp's waypoint (or PLAY AGAIN on her death's screen): its id once it has its ticket. */
async function beginRun(cdp: Cdp, cls: string, start: Start, again: boolean, did: string[]): Promise<string | null> {
  const before: string[] = await cdp.evaluate('window.__chaos.runs.slice()');
  // A popup of online play's over the camp takes the keys till it's answered: its OK pressed, as a player presses it.
  for (let i = 0; i < 20 && (await cdp.evaluate('!!window.game.onlinePopupUp')); i++) {
    if (i === 0) did.push(`the camp's popup answered: ${JSON.stringify(await cdp.evaluate('window.__chaos.notes.slice(-2)'))}`);
    await key(cdp, 'Enter', 'Enter');
    await sleep(700);
  }
  await cdp.evaluate(`(async () => {
    const g = window.game;
    // The harness's bot doesn't call on the smith as it walks by: set before the run, as onlinePlay.ts does.
    delete g.walkUpTrade; g.walkUpTrade = false;
    ${again ? 'g.playAgain();' : `const { kitFor } = await import('/src/game/classes/index.ts'); g.startAt(kitFor(${JSON.stringify(cls)}), ${JSON.stringify(start)});`}
  })()`);
  for (let i = 0, since = Date.now(); Date.now() - since < 180_000; i++) {
    const runs: string[] = await cdp.evaluate('window.__chaos.runs.slice()').catch(() => before);
    const fresh = runs.find((r) => !before.includes(r));
    if (fresh) return fresh;
    await sleep(500);
  }
  const at = await cdp.evaluate(`(async () => JSON.stringify({ data: await (await import('/src/game/dataHash.ts')).dataHash(), build: (await import('/src/game/online/config.ts')).onlineBuild(), state: window.game.state, camp: !!window.game.camp, popup: !!window.game.onlinePopupUp, run: window.game.onlineRun?.ticket?.run ?? null, notes: window.__chaos.notes.slice(-3), refused: (window.__refused ?? []).slice(-3), terror: window.game.save?.terror?.[${JSON.stringify(cls)}] ?? null, errs: (window.__errs ?? []).slice(-3) }))()`).catch((e) => String(e));
  throw new Error(`no run began from ${JSON.stringify(start)}: ${at}`);
}

/** The bot plays the run (job.ts playJob, the driver in the page) till its seconds are up or she dies. */
async function drive(cdp: Cdp, plan: RunPlan): Promise<{ died: boolean; did: string[] }> {
  const settings = { minutes: plan.seconds / 60, timeout: 20, cow: false, continueRun: 0, savedStarts: 0, fromStart: true, equip: true, afkFrom: 0, realTime: true, bare: false, carryKit: '', replay: '', seed: null, trace: 0, traceDetail: null, pinMath: false, saveTo: '', stamp: { commit: '', hero: '', world: '' } } as Settings;
  const job: Job = { id: `${plan.cls}-chaos`, cls: plan.cls, build: 'smart', mode: 'kite', difficulty: 'normal', run: 1, saveAs: 'smart' };
  const page: Page = {
    evaluate: (e) => cdp.evaluate(e),
    driver: (options) => cdp.evaluate(`(${driver.toString()})(${JSON.stringify(options)}, ${decide.toString()}, ${leavingAct.toString()}, ${standsStill.toString()}, ${hitContext.toString()}, (${fdlibm.toString()})())`),
    sleep: (ms) => sleep(ms).then(() => {}),
  };
  const record = startRecord(job, settings);
  await playJob(page, job, settings, record, Date.now());
  const died = await cdp.evaluate(`!!(window.game?.onlineRun ? window.__chaos.died[window.game.onlineRun.ticket.run] : window.game?.state === 'dead')`).catch(() => false);
  // A hand up before the bot was (HOR-8303: CONTINUE into an owed boon hand or level-up), which it read off the screen.
  const unhooked: { t: number; kind: string; cards: number }[] = await cdp.evaluate('window.__harness?.unhooked ?? []').catch(() => []);
  const did = unhooked.map((u) => `the bot took over on an open ${u.kind === 'boons' ? 'boon hand' : 'level-up'} (${u.cards} cards, ${u.t} s)`);
  return { died, did: [...did, ...(record.error ? [`the bot: ${String(record.error).slice(0, 200)}`] : [])] };
}

/** How the run is left (onlinePlay.ts's way): each level-up's hand taken by its key, then SAVE AND EXIT or her death's screen. */
async function leave(cdp: Cdp, plan: RunPlan, next: RunPlan | undefined): Promise<string> {
  for (let i = 0; i < 100 && (await cdp.evaluate('window.game.state')) === 'levelUp'; i++) {
    await key(cdp, 'Digit1', '1');
    await sleep(150);
  }
  const playAgain = next?.start.kind === 'again' && next.cls === plan.cls;
  return cdp.evaluate(`(async () => {
    const g = window.game;
    const run = g.onlineRun;
    const was = g.state;
    if (g.state === 'paused') g.resume();
    if (g.state === 'playing' || g.state === 'town') { g.pause(); g.leaveRun(); }
    else if (g.state === 'dead' && !${playAgain}) g.toMenu();
    // Her stick let go (driver.ts steers through input.moveVector): a held stick walked her on into the camp.
    delete g.input.moveVector; g.input.release();
    for (let i = 0; run && !run.over && i < 240; i++) await new Promise((r) => setTimeout(r, 250));
    // How it went, said where its end never came: the state it left from, and the run's end as the server answered it.
    return run && !run.over ? 'left from ' + was + ' (now ' + g.state + '), its end never answered: ' + JSON.stringify({ sent: run.ticks, turns: run.turns?.length ?? null, stopped: !!run.stopped, refused: (window.__refused ?? []).slice(-2) }) : '';
  })()`);
}

const VK: Record<string, number> = { Enter: 13, Escape: 27, KeyC: 67, KeyO: 79, KeyT: 84, KeyP: 80, Digit1: 49 };
/** A key pressed and let go as a keyboard sends it (Input.dispatchKeyEvent), so the page's own handlers take it. */
async function key(cdp: Cdp, code: string, k: string) {
  const vk = VK[code] ?? 0;
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', code, key: k, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, ...(k.length === 1 && { text: k }) });
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', code, key: k, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk });
}

// --- the art ----------------------------------------------------------------------------------------------------------

interface ArtPolicy {
  label: string;
  /** ms late, per file. */
  late: (path: string) => number;
  /** Never comes. */
  refused: (path: string) => boolean;
}

/** The page's art stress: late, in a random order, or never (a seeded fifth of the pictures and monster looks' sheets). */
function artPolicy(page: PagePlan, rand: () => number): ArtPolicy | null {
  const late = page.stresses.includes('art-late');
  const order = page.stresses.includes('art-order');
  const never = page.stresses.includes('art-never');
  if (!late && !order && !never) return null;
  const lateBase = late ? 1500 + rand() * 1500 : 0;
  return {
    label: [late && `late ${Math.round(lateBase)}-6000 ms`, order && 'in a random order', never && 'a fifth never'].filter(Boolean).join(', '),
    late: (path) => (late ? lateBase + fileDraw(`late:${path}`, page.seed) * (6000 - lateBase) : 0) + (order ? fileDraw(`order:${path}`, page.seed) * 3000 : 0),
    // Pictures and a monster look's own sheets, never the tables (a page without items.json, gear.json or the like is
    // one no player plays: the audit's "unsure").
    // Nor D2's menus, the HUD's frame or the camp (frontend/, ui/, town/). A camp picture that never comes has the campfire
    // stand in (Game.ts enterCamp, HOR-8196), and the bot starts its runs from the camp's waypoint, so no run would play.
    // Without the menus' or the HUD's pictures the camp still opens (HOR-8196 found it so), but they stay spared here.
    refused: (path) => never && !/\/d2\/(frontend|ui|town)\//.test(path) && (/\.(png|webp|bin)$/.test(path) || /\/sprites\/monsters\/[^/]+\.json$/.test(path)) && fileDraw(`never:${path}`, page.seed) < 0.2,
  };
}

/** Every d2/ request held or refused by the page's art policy (the DevTools protocol's Fetch domain). */
async function interceptArt(cdp: Cdp, art: ArtPolicy) {
  cdp.on('Fetch.requestPaused', (e: { requestId: string; request: { url: string } }) => {
    const path = new URL(e.request.url).pathname;
    if (art.refused(path)) {
      void cdp.send('Fetch.failRequest', { requestId: e.requestId, errorReason: 'Failed' }).catch(() => {});
      return;
    }
    setTimeout(() => void cdp.send('Fetch.continueRequest', { requestId: e.requestId }).catch(() => {}), art.late(path));
  });
  await cdp.send('Fetch.enable', { patterns: [{ urlPattern: '*/d2/*', requestStage: 'Request' }] });
}

/**
 * The page's main thread stalled for `ms` (the debugger paused at its next statement, a frame's or a timer's, then let
 * go): no frame drawn, no timer fired, as a long stall or a frozen background tab. Frames pile up and the game's
 * catch-up takes them (config.ts MAX_DT).
 */
async function freeze(cdp: Cdp, ms: number) {
  await cdp.send('Debugger.enable').catch(() => {});
  await cdp.send('Debugger.pause').catch(() => {});
  await sleep(ms);
  await cdp.send('Debugger.resume').catch(() => {});
}

// --- stresses within a run --------------------------------------------------------------------------------------------

/**
 * The run's own stresses, at seeded moments while the bot plays: hidden and shown, the CPU throttled, frames skipped,
 * screens opened, the field tapped or clicked. Each says what it did in `did`. Stopped (and undone) as the run ends.
 */
function stressRun(cdp: Cdp, page: PagePlan, rand: () => number, did: string[]) {
  const has = (s: Stress) => page.stresses.includes(s);
  let stopped = false;
  const started = Date.now();
  const at = () => Math.round((Date.now() - started) / 1000);
  const playing = () => within(cdp.evaluate(`window.game?.state === 'playing' && !!window.game.onlineRun && !window.game.onlineRun.over`), 10_000).catch(() => false);
  const kinds: (() => Promise<void>)[] = [];
  if (has('hide'))
    kinds.push(async () => {
      const seconds = 2 + Math.round(rand() * 18);
      did.push(`hidden ${seconds} s at ${at()} s`);
      await cdp.evaluate(`(() => { for (const [k, v] of [['visibilityState', 'hidden'], ['hidden', true]]) Object.defineProperty(document, k, { configurable: true, get: () => v }); document.dispatchEvent(new Event('visibilitychange', { bubbles: true })); })()`);
      // Backgrounded: no frame, no timer, as a browser freezes a hidden tab.
      await freeze(cdp, seconds * 1000);
      await cdp.evaluate(`(() => { for (const [k, v] of [['visibilityState', 'visible'], ['hidden', false]]) Object.defineProperty(document, k, { configurable: true, get: () => v }); document.dispatchEvent(new Event('visibilitychange', { bubbles: true })); })()`);
      // Back on the run: the pause the hide put it in, left by Esc as a player leaves it.
      await sleep(400);
      if ((await cdp.evaluate('window.game.state')) === 'paused') await key(cdp, 'Escape', 'Escape');
      await sleep(400);
      if ((await cdp.evaluate('window.game.state')) === 'paused') await cdp.evaluate('window.game.resume()');
    });
  if (has('slow'))
    kinds.push(async () => {
      const rate = 3 + Math.round(rand() * 3);
      const seconds = 4 + Math.round(rand() * 10);
      did.push(`CPU ${rate}x slower for ${seconds} s at ${at()} s`);
      await cdp.send('Emulation.setCPUThrottlingRate', { rate });
      await sleep(seconds * 1000);
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    });
  if (has('skip'))
    kinds.push(async () => {
      const times = 2 + Math.floor(rand() * 4);
      const lengths: number[] = [];
      for (let i = 0; i < times; i++) {
        const ms = 300 + Math.round(rand() * 2200);
        lengths.push(ms);
        await freeze(cdp, ms);
        await sleep(200 + rand() * 800);
      }
      did.push(`frames skipped ${lengths.join('/')} ms at ${at()} s`);
    });
  if (has('screens'))
    kinds.push(async () => {
      const which = ['character', 'merc', 'skills', 'menu'][Math.floor(rand() * 4)];
      const hold = 800 + Math.round(rand() * 3000);
      if (which === 'character') {
        // Every bag item and worn piece previewed as a hover does (character.ts previews), the screen open.
        await cdp.evaluate(`(() => { const h = window.game.hud; if (!h.__chaosShow) { h.__chaosShow = h.showCharacter; h.showCharacter = function (view, ...a) { window.__chaos.view = view; return h.__chaosShow.call(this, view, ...a); }; } })()`);
        await key(cdp, 'KeyC', 'c');
        await sleep(300);
        const seen = await cdp.evaluate(`(() => { const v = window.__chaos.view; if (!v?.preview) return -1; let n = 0; for (const p of v.inventory ?? []) { try { v.preview(p.item); n++; } catch {} } return n; })()`).catch(() => -2);
        await sleep(hold);
        await key(cdp, 'KeyC', 'c');
        did.push(`character screen ${hold} ms at ${at()} s, ${seen} items previewed`);
      } else if (which === 'merc') {
        await key(cdp, 'KeyO', 'o');
        await sleep(hold);
        await key(cdp, 'KeyO', 'o');
        did.push(`mercenary's panel ${hold} ms at ${at()} s`);
      } else if (which === 'skills') {
        await key(cdp, 'KeyT', 't');
        await sleep(hold);
        await key(cdp, 'KeyT', 't');
        did.push(`skill tree ${hold} ms at ${at()} s`);
      } else {
        await key(cdp, 'Escape', 'Escape');
        await sleep(hold);
        await key(cdp, 'Escape', 'Escape');
        did.push(`Esc menu ${hold} ms at ${at()} s`);
      }
      // Whatever stayed up, shut as a player shuts it.
      await sleep(300);
      const state = await cdp.evaluate('window.game.state');
      if (state === 'paused') await cdp.evaluate('window.game.resume()');
      else if (state !== 'playing' && state !== 'levelUp' && state !== 'dead') await key(cdp, 'Escape', 'Escape');
    });
  if (has('input'))
    kinds.push(async () => {
      const taps = 2 + Math.floor(rand() * 5);
      const size = await cdp.evaluate('({ w: innerWidth, h: innerHeight })');
      for (let i = 0; i < taps; i++) {
        const x = Math.round(size.w * (0.2 + rand() * 0.6));
        const y = Math.round(size.h * (0.25 + rand() * 0.45));
        const hold = 60 + Math.round(rand() * 900);
        await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
        await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
        await sleep(hold);
        await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
        await sleep(150 + rand() * 600);
      }
      did.push(`${taps} clicks on the field at ${at()} s`);
    });
  const loop = (async () => {
    if (!kinds.length) return;
    await sleep(6000 + rand() * 6000);
    while (!stopped) {
      if (await playing()) {
        const act = kinds[Math.floor(rand() * kinds.length)];
        await within(act(), 90_000).catch((e) => did.push(`(a stress failed: ${String((e as Error)?.message ?? e).slice(0, 120)})`));
      }
      await sleep(5000 + rand() * 10_000);
    }
  })();
  return {
    async stop() {
      stopped = true;
      await loop;
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 }).catch(() => {});
      await cdp.send('Debugger.resume').catch(() => {});
    },
  };
}

// --- the verdict ------------------------------------------------------------------------------------------------------

/** The run's proof once every replay of it is done (check.ts settled), as staging's smoke reads it. */
async function settled(env: PageEnv, run: string, wait = 900) {
  const since = Date.now();
  for (;;) {
    const proof = json(await net(`${env.base}/v1/run/softcore/${run}`, { headers: { 'x-d2s-build': 'dev', authorization: `Bearer ${env.token}`, 'x-d2s-smoke': env.smokeKey } }));
    const jobs = (proof.jobs ?? []) as { state: string }[];
    if (jobs.length && jobs.every((j) => j.state !== 'queued') && proof.truth !== 'checking') return proof;
    if (proof.truth === null && !jobs.length && proof.replay !== 'tail' && proof.replay !== 'waiting' && Date.now() - since > 15_000) return proof;
    if (Date.now() - since > wait * 1000) return proof;
    await sleep(1000);
  }
}

/**
 * A run's trace off its page, a slice at a time: a full one (--detail) runs to hundreds of MB (a Terror Druid's, 250),
 * past what one DevTools answer carries, and the harness waited on it for good. Then dropped from the page.
 */
async function pageTrace(cdp: Cdp, run: string): Promise<string[]> {
  const at = `window.__chaos.traces[${JSON.stringify(run)}]`;
  const lines: string[] = [];
  try {
    const n = Number(await within(cdp.evaluate(`(${at} ?? []).length`), 30_000));
    for (let i = 0; i < n; ) {
      // About 4 MB a slice, whatever a line's size.
      const slice: string[] = await within(cdp.evaluate(`(() => { const t = ${at}; const out = []; let size = 0; for (let k = ${i}; k < t.length && (size < 4e6 || !out.length); k++) { out.push(t[k]); size += t[k].length; } return out; })()`), 60_000);
      lines.push(...slice);
      i += slice.length;
    }
  } catch {
    // A page that stopped answering: what came, came.
  }
  await within(cdp.evaluate(`delete ${at}`), 30_000).catch(() => {});
  return lines;
}

async function judge(cdp: Cdp, env: PageEnv, page: PagePlan, plan: RunPlan, run: string | null, did: string[], error: string | undefined, pageErrors: string[]): Promise<RunResult> {
  const result: RunResult = { page: page.id, device: page.device, tier: page.tier, cls: plan.cls, start: startLabel(plan.start), stresses: page.stresses, did, run, ended: null, died: false, ticks: 0, truth: 'no run', verdict: '', parted: null, traced: '', divergent: false, ...(error && { error }), pageErrors };
  if (!run) return result;
  const live: string[] = env.trace ? await pageTrace(cdp, run) : [];
  result.died = !!(await within(cdp.evaluate(`!!window.__chaos.died[${JSON.stringify(run)}]`), 30_000).catch(() => false));
  const proof = await settled(env, run);
  const v = (proof.jobs ?? []).at(-1)?.verdict;
  const j = v?.judged;
  result.truth = String(proof.truth ?? 'none');
  result.ended = proof.end ?? proof.ended ?? null;
  result.ticks = Number(v?.ticks ?? proof.ticks ?? 0);
  result.verdict = !v ? `no verdict (${proof.truth ?? 'none'})` : j?.kind === 'refused' ? `refused at act ${j.act} tick ${j.tick}: ${j.why}` : j?.kind === 'proven' ? `proven, acts ${j.acts.join(',')}` : `${j?.kind}: ${j?.why ?? v.error}`;
  // The Pit pays at its boss's fall (HOR-8179): the replay's last bosses say whether the run reached it.
  if (typeof page.tier === 'number' && Array.isArray(v?.lastBosses)) did.push(`${v.lastBosses.length ? "the tier's boss fell (its pay proven with the run)" : "the tier's boss never fell"}`);
  if (v?.parted) result.parted = { act: v.parted.act, tick: v.parted.tick, why: v.parted.why };
  else if (j?.kind === 'refused') result.parted = { act: j.act, tick: j.tick, why: j.why };
  if (env.trace) {
    const file = join(env.traceDir, `t-${run}-replay.json`);
    const replayed = existsSync(file) ? readTrace(readFileSync(file, 'utf8')) : [];
    const played = live.map((l) => JSON.parse(l));
    if (played.length && replayed.length) {
      const p = partedTick(played, replayed as never);
      result.traced = p.text;
      if (p.tick >= 0) result.divergent = true;
    } else result.traced = `no trace (${played.length} played, ${replayed.length} replayed)`;
    if (result.divergent || result.truth === 'refused') {
      writeFileSync(join(env.out, 'parted', `${run}-play.json`), live.join('\n'));
      if (existsSync(file)) writeFileSync(join(env.out, 'parted', `${run}-replay.json`), readFileSync(file));
    }
  }
  if (result.truth === 'refused' && j?.kind === 'refused') result.divergent = true;
  if (result.divergent && env.jobs.has(run)) writeFileSync(join(env.out, 'parted', `${run}-job.json`), env.jobs.get(run)!);
  return result;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) await main();
