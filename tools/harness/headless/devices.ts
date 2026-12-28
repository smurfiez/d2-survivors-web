/**
 * The device-independence check (HOR-1655): one run's input log played on three machines, which must write the same
 * world, second by second. The desktop plays the run and records its turns (each tick's intent, and its screen's view
 * in it whenever that changes, HOR-1650); the others replay that log from the run's start (its seed, its field policy
 * and lockstep, ?field=light&lockstep, and its starting view), whatever their own screens. Each boots the game in Node
 * (boot.ts) and feeds the game's own tick() frames of its own length, while every file it fetches arrives after a
 * random delay of its own:
 *   1. a desktop at 1280×720, 16 ms frames;
 *   2. a laptop at 1366×768, 33 ms frames;
 *   3. an ultrawide at 3440×1440, 7 ms frames.
 * A seeded Normal Assassin under ?god stands in Act I's horde with a trap kit; no level-up or chest screen holds the
 * run. At every second each writes the world's checksum by section (src/game/checksum.ts: the clock and
 * generator, the hero, the monsters, the missiles, the floor, the field), and the first second where a machine parts
 * from the desktop names the sections that did, with both sides' counts.
 *
 * Usage:
 *   node tools/harness/headless/devices.ts [--seconds 120] [--seed 1] [--t 120] [--latency 400] [--only laptop,...]
 *     [--frame-ms 16]  every machine at one frame length;  [--screen 1280x720]  every machine at one screen
 *     [--play --class sorceress]  a class from level 1, walking the input log's course and taking each level-up's
 *     first card, in place of the standing Assassin
 *     [--dump]  at the first second a machine parts, the first monster that differs, both sides' values
 * Exits 1 when a machine parts.
 */
import { boot, loader } from './boot.ts';

const args = process.argv.slice(2);
const opt = (name: string, fallback: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : fallback;
};
const root = decodeURIComponent(new URL('../../..', import.meta.url).pathname);
const seconds = Number(opt('seconds', '120'));
const seed = Number(opt('seed', '1'));
const start = Number(opt('t', '120'));
const latency = Number(opt('latency', '400'));
/** The hero: a trap Assassin standing in the horde (the default), or with --play a class walking the input log's course. */
const cls = opt('class', 'assassin');
const playing = args.includes('--play');
/** --dump: at the first second a machine parts, the first monster that differs, both sides' values. */
const dump = args.includes('--dump');
const only = opt('only', '').split(',').filter(Boolean);
/** Every machine at one frame length, to tell a screen's parting from a frame rate's. */
const frameAll = Number(opt('frame-ms', '0'));
/** Every machine at one screen, WxH, to tell the two runs apart from the screen (a check of the check). */
const screenAll = opt('screen', '').split('x').map(Number).filter((n) => n > 0);
/** The run's own, which a replay is told: a light field (HOR-1650) and lockstep, never waiting on this machine's art. */
const ROOM = '&field=light&lockstep';

type View = { halfW: number; halfH: number };
/** The desktop's run as a replay takes it: its starting view and every tick's intent, in order. */
let log: { start: View; turns: unknown[] } | null = null;

interface Machine {
  name: string;
  width: number;
  height: number;
  query: string;
  frameMs: number;
}

const MACHINES: Machine[] = [
  { name: 'desktop', width: 1280, height: 720, query: '', frameMs: 16 },
  { name: 'laptop', width: 1366, height: 768, query: '', frameMs: 33 },
  { name: 'ultrawide', width: 3440, height: 1440, query: '', frameMs: 7 },
];

const SKILLS: [string, number][] = [
  ['infernoSentry', 1],
  ['bladeShield', 1],
  ['chargedBoltSentry', 4],
  ['psychicHammer', 4],
];

/** mulberry32, for each machine's own file delays. */
function delays(from: number) {
  let state = from >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** What a section's values were, for the report. */
function detail(world: any) {
  return { time: world.time, kills: world.kills, level: world.player.level, enemies: world.enemies.length, hostiles: world.hostiles.length, projectiles: world.projectiles.length, zones: world.zones.length, timers: world.timers.length, pickups: world.pickups.length, hero: [world.player.x, world.player.y, world.player.life] };
}

const l = await loader(root);

async function play(m: Machine, index: number, playFor = seconds) {
  const [width, height] = screenAll.length === 2 ? screenAll : [m.width, m.height];
  const booted = await boot(l, { query: `?class=${cls}&god${playing ? '' : `&t=${start}`}&slots=6${ROOM}${m.query}`, seed, width, height });
  const { page } = booted;
  const g = globalThis as any;
  // Every file it fetches from now on arrives after a delay of its own, on the page's clock: art can come at any time.
  const next = delays(seed * 7919 + index);
  const fetchNow = g.fetch;
  let late = 0;
  g.fetch = async (input: unknown) => {
    late++;
    await new Promise((done) => setTimeout(done, next() * latency));
    return fetchNow(input);
  };
  return booted.play(async () => {
    for (let i = 0; ; i++) {
      if (await page.evaluate(`!!(window.game && window.game.world && ['playing', 'levelUp'].includes(window.game.state))`)) break;
      if (i > 2400) throw new Error('the run never started');
      await page.sleep(250);
    }
    const game = g.game;
    game.app.ticker.stop();
    // A chest's screen would hold the run on a frame, which the machines don't share: the chests stay shut. With --play
    // the level-ups come and the first card is taken, as the harness's driver presses 1; without, none comes.
    if (!playing) game.offerLevelUp = () => {};
    game.openChest = () => {};
    // Node's stand-in DOM has no class list to say the Quest Log is shut (framerate.ts).
    Object.defineProperty(game.hud, 'questLogOpen', { get: () => false });
    if (!playing) {
      game.pendingLevelUps = 0;
      game.slotPicks = [];
      game.state = 'playing';
    }
    if (!playing) game.build.skills = SKILLS.map(([id, level]) => ({ id, level, cooldown: 0 }));
    const world = game.world;
    // The input log (design §1.5): the direction each tick of the run, the same on every machine. She walks two
    // seconds in each eight, round a wide circle a step at a time, and fights where she stands the other six.
    if (playing) {
      game.input.moveVector = () => {
        const tick = Math.round(world.time * 30);
        if (tick % 240 >= 60) return { x: 0, y: 0 };
        const a = (tick / 1200) * 2 * Math.PI;
        return { x: Math.cos(a), y: Math.sin(a) };
      };
    }
    // The act's first tick waits on the loading screen, not in the run.
    for (let i = 0; !game.director.ready(world); i++) {
      if (i > 2400) throw new Error("the act's first monsters never came");
      await page.sleep(250);
    }
    const from = world.time;
    if (m.name === 'desktop') {
      // The run the others replay: its starting view, and every turn's intent as the game samples it.
      const sample = game.sampleIntent.bind(game);
      log = { start: { halfW: world.view.halfW, halfH: world.view.halfH }, turns: [] };
      const turns = log.turns;
      game.sampleIntent = () => {
        const intent = sample();
        turns.push(intent);
        return intent;
      };
    } else if (m.name !== 'warm-up') {
      // A replay: the desktop's starting view and its turns, one a tick, whatever this machine's screen shows.
      if (!log) throw new Error('no desktop run to replay');
      Object.assign(world.view, log.start);
      const turns = log.turns;
      let i = 0;
      game.sampleIntent = () => {
        if (i >= turns.length) throw new Error(`the replay ran past the desktop's ${turns.length} turns`);
        return turns[i++];
      };
    }
    const seen: { at: number; s: Record<string, number>; d: ReturnType<typeof detail>; m?: unknown[][] }[] = [];
    let mark = 1;
    const update = game.update.bind(game);
    game.update = (dt: number) => {
      update(dt);
      while (world.time - from >= mark - 1e-6) {
        seen.push({ at: mark, s: game.worldSum(world), d: detail(world), ...(dump && { m: world.enemies.map((e: any) => [e.type?.id, e.rank, e.mode, e.modeTime, e.frame, e.x, e.y, e.life, e.dead, e.look ?? null, !!e.anims]) }) });
        mark++;
      }
    };
    let frames = 0;
    while (world.time - from < playFor) {
      game.tick((frameAll || m.frameMs) / 1000);
      // A level-up's screen holds the run as a solo hero's does; its first card, as the driver takes it.
      if (game.state === 'levelUp') document.dispatchEvent(new KeyboardEvent('keydown', { key: '1', code: 'Digit1', bubbles: true, cancelable: true }));
      else if (game.state !== 'playing') throw new Error(`the run left play (${game.state})`);
      // The page's waits (the files arriving) play out on its clock as the frames go by: a frame's worth each.
      await page.sleep(frameAll || m.frameMs);
      if (++frames > playFor * 400) throw new Error(`the run's clock stands at ${world.time - from} s`);
    }
    if (m.name !== 'warm-up') console.log(`${m.name}: ${late} files fetched late, up to ${latency} ms each`);
    if (m.name === 'desktop' && log) console.log(`desktop: ${log.turns.length} turns, the view changed in ${log.turns.filter((t) => (t as { view?: View }).view).length} of them`);
    if (m.name !== 'warm-up' && playing) console.log(`${m.name}: her skills at the end ${game.build.skills.map((k: { id: string; level: number }) => `${k.id} ${k.level}`).join(', ') || 'none'}`);
    return seen.slice(0, playFor);
  });
}

const machines = MACHINES.filter((m, i) => i === 0 || !only.length || only.includes(m.name));
// A first page loads the game's modules from disk, real I/O a later page doesn't wait for: one it plays mid-run (a
// dynamic import) lands at another tick than on the pages after. A short warm-up page goes first, and is set aside.
await play({ ...MACHINES[0], name: 'warm-up' }, 99, 2);
const runs = [];
for (const [i, m] of machines.entries()) runs.push(await play(m, i));
const [desktop] = runs;
let parted = false;
for (const [i, m] of machines.entries()) {
  if (i === 0) {
    console.log(`desktop: ${desktop.length} seconds, ${desktop.at(-1)?.d.kills} kills, level ${desktop.at(-1)?.d.level}, ${desktop.at(-1)?.d.enemies} monsters at the end`);
    continue;
  }
  const run = runs[i];
  const at = run.findIndex((r, k) => JSON.stringify(r.s) !== JSON.stringify(desktop[k]?.s));
  if (at < 0 && run.length === desktop.length) {
    console.log(`${m.name}: the same as the desktop, every second of ${run.length}`);
    continue;
  }
  parted = true;
  const ours = run[at];
  const theirs = desktop[at];
  const which = Object.keys(ours.s).filter((k) => k !== 'all' && ours.s[k] !== theirs?.s[k]);
  console.log(`${m.name}: parts from the desktop at second ${ours.at}, in ${which.join(', ')}`);
  console.log(`  desktop: ${JSON.stringify(theirs?.d)}`);
  console.log(`  ${m.name}: ${JSON.stringify(ours.d)}`);
  if (dump && ours.m && theirs?.m) {
    const i = ours.m.findIndex((row, k) => JSON.stringify(row) !== JSON.stringify(theirs.m![k]));
    console.log(`  monster ${i}: desktop ${JSON.stringify(theirs.m[i])}, ${m.name} ${JSON.stringify(ours.m[i])}`);
  }
}
process.exit(parted ? 1 : 0);
