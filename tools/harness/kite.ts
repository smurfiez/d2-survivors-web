/**
 * A balance harness that plays a run like a person would, without god mode (HOR-140).
 *
 * It opens the dev server's `?class=<id>` in a headless Chrome on a fresh profile (no Charsi upgrades, no gear), stops
 * the game's ticker and steps `game.update(1/30)` itself (driver.ts, the game's tick) while the run is playing, steering every tick through
 * `game.input.moveVector`. It kites: it orbits the horde at `--keep` from its nearest edge (a caster at range, a
 * Barbarian, Paladin or melee build at its edge), backing further off the more it's hurt, stepping sideways out of the
 * line of missiles coming its way, and walking a wide circle when nothing is near. It picks up chests and nearby gems
 * when it's calm, and when hurt goes for potions on the floor or kicks barrels and urns open for them. Each level-up
 * takes the first card, or with `--pick smart` what a player keen on damage would, or with `--pick <build>` what one of
 * the class's builds wants (builds.ts: `--pick blizzard`). The driver it plays with is driver.ts, shared with the
 * balance matrix (matrix.ts). Between acts ('travel') and while the act's monster art is loading, real time passes as a
 * player's would. It stops when the run ends, or at `--minutes`.
 *
 * Per act it reports the minutes spent, hero level in and out, the monstats level of the monsters around, damage taken
 * per minute and in lives (max lives) per minute, potions drunk, the lowest life, kills and kills a minute, the field's
 * average monster life (sampled every second), and the act boss's seconds from its arrival to its death (HOR-144);
 * per minute the field's average monster life and hit and the build; the first 15 s after each act's arrival; and
 * where the run ended with its last hits. The page runs with the balance probe (?probe, src/game/balanceProbe.ts),
 * which reports every hit, so damage is broken down by monster and missile, counted in god mode too, and what the hero
 * deals is counted as well: per minute, per act, and per act over the field's average monster life (dpsPerLife, average
 * monsters' worth of life dealt a second).
 *
 * Usage (one browser at a time; start `npx vite --port 5324` in this checkout first):
 *   node tools/harness/kite.ts --class sorceress [--runs 2] [--god] [--difficulty normal] [--minutes 40]
 *     [--pick first|smart|<build>] [--keep 140] [--out results.json] [--url http://localhost:5324/] [--debug-port 10400]
 *     [--chrome /path/to/chrome-headless-shell (default $CHROME_PATH, else Playwright's)] [--init '<js run before the game loads>'] [--probe '<js run at the end>']
 * Each run prints its JSON on stdout and a one-line summary on stderr.
 *
 * Act-start checkpoints (HOR-216, checkpoints.ts), as matrix.ts has them: a full run saves the run as each act begins to
 * tools/harness/reports/checkpoints/<commit>/<class>-<pick>-<kite|god>-<difficulty>-act<N>-run<i>.json, and
 *   [--from-act N]     starts each run at Act N from its checkpoint (run i's, else another run's), or says there's none
 *                      and plays a full run, saving them; older code's are used with a warning (see checkpoints.ts)
 *   [--to-act N]       stops as the run leaves Act N through its portal
 *   [--fresh]          ignores the checkpoints there are and saves new ones
 *   [--checkpoints d]  loads them from d (default: this checkout's reports/checkpoints, then the main checkout's)
 * --minutes stays world time from Act I's start.
 * On Nightmare and Hell a run starts as a class that finished the difficulty below (?carry, src/game/carryOver.ts:
 * its gear and Charsi's ranks; HOR-178); [--bare] plays a fresh profile instead, [--carry modest] a typical player's kit
 * (HOR-271).
 *   [--equip]          the hero wears what she finds (HOR-282, as matrix.ts --equip has it: driver.ts, gear.ts). Every
 *                      5 s of world time and as each act begins she puts on the carried item that most raises her worn
 *                      set's worth (tools/loot-ladder.ts's weights, attack-only stats left out for a caster) with the
 *                      game's own equip, and drops the rest. Before each act's portal she walks over the floor's gear
 *                      worth wearing, which the way through leaves behind (HOR-1238). Each run's JSON then has `gear`
 *                      (what she wore at each act's start), `equips`, `dropped` and `fetched`, and its act lines her
 *                      gear's worth as the act began; its checkpoints are kept as <pick>+equip's. Off by default.
 */
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { findChrome, platformFlags } from '../video/browser.ts';
import { buildFor, isCaster, KEEP } from './builds.ts';
import { checkpointRoots, findCheckpoint, restoreInPage, sourceStamp, writeCheckpoints } from './checkpoints.ts';
import { driver, leavingAct, type DriverOptions } from './driver.ts';
import { decide } from './picker.ts';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const opt = (name: string, fallback: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : fallback;
};
const flag = (name: string) => args.includes(`--${name}`);

const cls = opt('class', 'sorceress');
const runs = Number(opt('runs', '1'));
const god = flag('god');
const difficulty = opt('difficulty', 'normal');
const maxMinutes = Number(opt('minutes', '40'));
const base = opt('url', 'http://localhost:5324/');
const debugPort = Number(opt('debug-port', '10400'));
const out = opt('out', '');
/** JavaScript evaluated in the page once the run is over, printed: for poking at what happened. */
const probe = opt('probe', '');
/** JavaScript run in the page before the game's own, on every run: for trying a variant behind a dev knob. */
const init = opt('init', '');
/**
 * How far from the horde's nearest edge the hero keeps: a caster stays at range, a melee class fights at its edge, at
 * the tip of its weapon (builds.ts KEEP).
 */
const MELEE = new Set(['barbarian', 'paladin']);
/** --pick smart or a build of the class (builds.ts): take the cards it wants (picker.ts) rather than the first. */
const pick = opt('pick', 'first');
const build = pick === 'first' ? undefined : buildFor(cls, pick);
// A melee build of a ranged class (the Martial Arts Assassin) wades in as a melee class does.
const keep = Number(opt('keep', String(MELEE.has(cls) || build?.melee ? KEEP.melee : KEEP.ranged)));
// Kiting well out past any weapon's reach: the smart pick passes melee skills by (picker.ts Plan.ranged).
// A spell build of a melee class (the Hammerdin) passes them by at its edge too (builds.ts BuildDef.caster).
const plan = build ? { ...build, ranged: keep >= 100 || !!build.caster } : null;
if (pick !== 'first' && !plan) throw new Error(`no build ${pick} for the ${cls}: see tools/harness/builds.ts`);
const chrome = opt('chrome', findChrome());
const root = fileURLToPath(new URL('../..', import.meta.url));
const fromAct = Number(opt('from-act', '1'));
const toAct = Number(opt('to-act', '0')) || undefined;
const fresh = flag('fresh');
const stamp = sourceStamp(root);
const loadFrom = checkpointRoots(root, opt('checkpoints', '') || undefined);
const mode = god ? 'god' : 'kite';
const equip = flag('equip');

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** A minimal Chrome DevTools Protocol client over Node's WebSocket. */
class Cdp {
  private id = 0;
  private waiting = new Map<number, { resolve: (v: any) => void; reject: (e: Error) => void }>();
  private ws: WebSocket;
  private constructor(ws: WebSocket) {
    this.ws = ws;
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(String(ev.data));
      const w = msg.id !== undefined ? this.waiting.get(msg.id) : undefined;
      if (!w) return;
      this.waiting.delete(msg.id);
      if (msg.error) w.reject(new Error(msg.error.message));
      else w.resolve(msg.result);
    });
  }
  static async connect(url: string) {
    const ws = new WebSocket(url);
    await new Promise<void>((resolve, reject) => {
      ws.addEventListener('open', () => resolve());
      ws.addEventListener('error', () => reject(new Error('CDP connection failed')));
    });
    return new Cdp(ws);
  }
  send(method: string, params: object = {}): Promise<any> {
    const id = ++this.id;
    this.ws.send(JSON.stringify({ id, method, params }));
    return new Promise((resolve, reject) => this.waiting.set(id, { resolve, reject }));
  }
  async evaluate(expression: string) {
    const r = await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  }
  close() {
    this.ws.close();
  }
}

async function launch(profile: string) {
  const proc = spawn(
    chrome,
    [
      '--headless=new',
      `--remote-debugging-port=${debugPort}`,
      `--user-data-dir=${profile}`,
      '--window-size=1600,900',
      '--mute-audio',
      '--autoplay-policy=no-user-gesture-required',
      '--enable-unsafe-swiftshader',
      '--no-first-run',
      '--no-default-browser-check',
      ...platformFlags(),
      'about:blank',
    ],
    { stdio: 'ignore' },
  );
  for (let i = 0; i < 100; i++) {
    try {
      const list = (await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json()) as any[];
      const page = list.find((t) => t.type === 'page');
      if (page) return { proc, ws: page.webSocketDebuggerUrl as string };
    } catch {
      // Not up yet.
    }
    await sleep(100);
  }
  proc.kill('SIGKILL');
  throw new Error(`Chrome did not come up (${chrome}): set CHROME_PATH or --chrome, or run npx playwright install chromium`);
}

function summarize(h: any) {
  const gearAt = (act: number) => h.gear?.find((g: any) => g.act === act)?.worth ?? null;
  const acts = h.acts.filter(Boolean).map((a: any) => {
    const minutes = Math.max(1 / 60, (a.end - a.start) / 60);
    const maxLife = a.maxLifeSum / Math.max(1, a.samples);
    const top = Object.entries(a.bySource as Record<string, number>)
      .sort((x, y) => y[1] - x[1])
      .slice(0, 8)
      .map(([k, v]) => `${k} ${Math.round((100 * v) / Math.max(1, a.damage))}%`);
    const mix = Object.entries(a.monsterLevels as Record<string, number>)
      .sort((x, y) => y[1] - x[1])
      .slice(0, 6)
      .map(([k]) => k);
    const monsterLife = a.fieldSamples ? a.fieldLifeSum / a.fieldSamples : 0;
    const dps = a.dealt / (minutes * 60);
    return {
      act: a.act,
      minutes: +minutes.toFixed(1),
      killsPerMinute: Math.round((a.killsOut - a.killsIn) / minutes),
      monsterLife: Math.round(monsterLife),
      dps: Math.round(dps),
      /** What it deals a second over the field's average monster life: monsters' worth of life a second. */
      dpsPerLife: monsterLife ? +(dps / monsterLife).toFixed(2) : null,
      bossSeconds: a.boss?.killed != null ? Math.round(a.boss.killed - a.boss.at) : null,
      boss: a.boss?.name ?? null,
      levelIn: a.levelIn,
      levelOut: a.levelOut,
      monsterLevel: a.monsterSamples ? +(a.monsterLevelSum / a.monsterSamples).toFixed(1) : null,
      maxLife: Math.round(maxLife),
      damagePerMinute: Math.round(a.damage / minutes),
      lifePerMinute: +(a.damage / minutes / maxLife).toFixed(2),
      potions: a.potions,
      lowestLife: +a.lowestLife.toFixed(2),
      kills: a.killsOut - a.killsIn,
      byElement: Object.fromEntries(Object.entries(a.byElement as Record<string, number>).map(([k, v]) => [k, Math.round(v)])),
      topSources: top,
      monsters: mix,
      ...(equip && { gear: gearAt(a.act) }),
    };
  });
  const worn = equip ? { gear: h.gear, equips: h.equips, dropped: h.dropped, fetched: h.fetched } : {};
  return { end: h.end, error: h.error, acts, minutes: h.minutes, arrivals: h.arrivals, lastHits: h.recent.slice(-15), ...worn };
}

async function playOne(run: number) {
  const profile = mkdtempSync(join(tmpdir(), 'd2s-harness-'));
  const { proc, ws } = await launch(profile);
  const cdp = await Cdp.connect(ws);
  const started = Date.now();
  try {
    await cdp.send('Runtime.enable');
    await cdp.send('Page.enable');
    if (init) await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: init });
    const query = new URLSearchParams({ class: cls });
    if (difficulty !== 'normal') query.set('difficulty', difficulty);
    // Nightmare and Hell start as a class that finished the difficulty below (src/game/carryOver.ts), unless --bare.
    const carry = difficulty !== 'normal' && !args.includes('--bare');
    // --carry modest (HOR-271): a typical player's kit (carryOver.ts MODEST).
    const modest = args.includes('--carry') && args[args.indexOf('--carry') + 1] === 'modest';
    const url = `${base}?${query}${god ? '&god' : ''}&probe&checkpoints${carry ? `&carry${modest ? '=modest' : ''}` : ''}`;
    await cdp.send('Page.navigate', { url });
    for (let i = 0; ; i++) {
      // In play, or on its first card, which a run opens with (HOR-420): the driver takes it.
      if (await cdp.evaluate(`!!(window.game && window.game.world && ['playing', 'levelUp'].includes(window.game.state))`).catch(() => false)) break;
      if (i > 1200) throw new Error('the run never started');
      await sleep(250);
    }
    // An --equip run's checkpoints hold the gear she found: kept apart from a gearless run's.
    const key = { cls, build: equip ? `${pick}+equip` : pick, mode, difficulty, run } as const;
    const from = fromAct > 1 && !fresh ? findCheckpoint(loadFrom, { ...key, act: fromAct }, stamp) : null;
    if (fromAct > 1 && !fresh && !from) console.error(`[${cls} #${run}] no Act ${fromAct} checkpoint for ${cls} ${pick} ${mode} ${difficulty}: a full run, saving checkpoints`);
    for (const note of from?.notes ?? []) console.error(`[${cls} #${run}] warning: ${note}`);
    const restored = from ? await restoreInPage((e) => cdp.evaluate(e), from.data.checkpoint) : null;
    if (restored) console.error(`[${cls} #${run}] from Act ${restored.act} (${from!.file})${restored.diff.length ? `; restored stats differ (a buff up at the checkpoint, such as Battle Orders, until it's cast again): ${restored.diff.join(', ')}` : ''}`);
    const options: DriverOptions = { maxMinutes, keep, plan, toAct, ...(equip && { equip, caster: isCaster(cls, plan) }) };
    await cdp.evaluate(`(${driver.toString()})(${JSON.stringify(options)}, ${decide.toString()}, ${leavingAct.toString()})`);
    let last = '';
    while (true) {
      await sleep(3000);
      const s = await cdp.evaluate(
        `(() => { const h = window.__harness, w = window.game.world; return { done: h.done, state: window.game.state, t: Math.round(w.time), act: w.act + 1, level: window.game.level, life: Math.round(w.player.life), maxLife: Math.round(w.player.maxLife), enemies: w.enemies.length }; })()`,
      );
      const line = `[${cls} #${run}] ${s.state} act ${s.act} t=${Math.floor(s.t / 60)}:${String(s.t % 60).padStart(2, '0')} lvl ${s.level} life ${s.life}/${s.maxLife} enemies ${s.enemies}`;
      if (line !== last) console.error(line);
      last = line;
      if (s.done) break;
    }
    if (probe) console.error('[probe]', JSON.stringify(await cdp.evaluate(probe), null, 1));
    const h = await cdp.evaluate('window.__harness');
    // A full run's act starts, for later runs to start from.
    if (!restored) writeCheckpoints(join(root, 'tools/harness/reports/checkpoints'), stamp, key, await cdp.evaluate('window.__checkpoints ? window.__checkpoints.saved : []'), `kite ${cls} ${pick} ${mode} #${run}`);
    return { cls, run, god, difficulty, fromAct: restored?.act ?? 1, restore: restored && { file: from!.file, diff: restored.diff, left: restored.left }, realSeconds: Math.round((Date.now() - started) / 1000), ...summarize(h) };
  } finally {
    cdp.close();
    proc.kill('SIGTERM');
    await sleep(500);
    if (proc.exitCode === null) proc.kill('SIGKILL');
    rmSync(profile, { recursive: true, force: true });
  }
}

/** A run in a line: where it ended and, per act, minutes, levels, monster level, lives lost a minute and kills. */
function oneLine(r: Awaited<ReturnType<typeof playOne>>) {
  const acts = r.acts
    .map(
      (a: any) =>
        `A${a.act} ${a.minutes}m L${a.levelIn}-${a.levelOut} mL${a.monsterLevel} ${a.lifePerMinute} lives/min ${a.killsPerMinute} kills/min life ${a.monsterLife} dps ${a.dps} (${a.dpsPerLife}/s)${a.bossSeconds != null ? ` boss ${a.bossSeconds}s` : ''}${a.gear != null ? ` gear ${a.gear}` : ''}`,
    )
    .join(' | ');
  return `${r.cls} #${r.run}: ${r.end?.reason} in Act ${r.end?.act} at ${r.end?.time}s, level ${r.end?.level} | ${acts}`;
}

const results = [];
for (let run = 1; run <= runs; run++) {
  const result = await playOne(run);
  results.push(result);
  console.log(JSON.stringify(result, null, 1));
  console.error(oneLine(result));
}
if (out) writeFileSync(out, JSON.stringify(results, null, 1));
