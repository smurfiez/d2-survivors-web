/**
 * The fixed tick's check (HOR-1649, src/game/config.ts TICK): the game booted in Node with nothing drawn (boot.ts),
 * fed frames of 7, 16 and 33 ms through its own `tick()` as a 144, 60 and 30 Hz screen feeds it, and once stepped
 * `update(TICK)` by hand. A seeded Normal Assassin under ?god stands in Act I's horde with her trap kit. At every second
 * of simulation time each writes a signature of the world (the clock, kills, experience, life, every monster's place
 * and life, the missiles, the generator's state); all four must be the same, second by second. Only how many frames
 * drew them differs.
 *
 * Usage:
 *   node tools/harness/headless/framerate.ts [--seconds 60] [--seed 1] [--t 120] [--frames 7,16,33]
 * Exits 1 at the first second that parts, naming it.
 */
import { boot, loader } from './boot.ts';

const args = process.argv.slice(2);
const opt = (name: string, fallback: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : fallback;
};
const root = decodeURIComponent(new URL('../../..', import.meta.url).pathname);
const seconds = Number(opt('seconds', '60'));
const seed = Number(opt('seed', '1'));
const start = Number(opt('t', '120'));
const frameMs = opt('frames', '7,16,33').split(',').map(Number);

const SKILLS: [string, number][] = [
  ['infernoSentry', 1],
  ['bladeShield', 1],
  ['chargedBoltSentry', 4],
  ['psychicHammer', 4],
];

/** FNV-1a over the float64 bits of `values`. */
function hash(values: number[]) {
  const view = new DataView(new ArrayBuffer(8));
  let h = 0x811c9dc5;
  for (const v of values) {
    view.setFloat64(0, v);
    for (let i = 0; i < 8; i++) h = Math.imul(h ^ view.getUint8(i), 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

/** The world at a second: what the simulation holds, none of what's drawn. */
function signature(world: any) {
  const p = world.player;
  return {
    time: Math.round(world.time * 1000) / 1000,
    kills: world.kills,
    life: p.life,
    xp: p.xp,
    hero: [p.x, p.y],
    enemies: world.enemies.length,
    monsters: hash(world.enemies.flatMap((e: any) => [e.x, e.y, e.life])),
    missiles: hash([...world.projectiles, ...world.hostiles].flatMap((m: any) => [m.x, m.y])),
    random: world.random.state,
  };
}

const l = await loader(root);

/** One run: `ms` frames through tick(), or `null` for update(TICK) by hand. Its signature at every second. */
async function play(ms: number | null) {
  const booted = await boot(l, { query: `?class=assassin&god&t=${start}&slots=6`, seed });
  const { page } = booted;
  const { TICK } = await l.load('/src/game/config.ts');
  return booted.play(async () => {
    for (let i = 0; ; i++) {
      if (await page.evaluate(`!!(window.game && window.game.world && ['playing', 'levelUp'].includes(window.game.state))`)) break;
      if (i > 600) throw new Error('the run never started');
      await page.sleep(250);
    }
    const game = (globalThis as any).game;
    game.app.ticker.stop();
    // No level-up or chest's screen holds the run: its ticks would wait on a frame, and the frames differ.
    game.offerLevelUp = () => {};
    game.openChest = () => {};
    // Node's stand-in DOM (env.ts) has no class list to say the Quest Log is shut, so its HUD reads it open, which holds
    // the run in tick() (the harness's driver calls update() itself and never meets it).
    Object.defineProperty(game.hud, 'questLogOpen', { get: () => false });
    game.pendingLevelUps = 0;
    game.slotPicks = [];
    game.state = 'playing';
    game.build.skills = SKILLS.map(([id, level]) => ({ id, level, cooldown: 0 }));
    const world = game.world;
    // Its first monsters in: until then a tick holds the run (Game.update), on the page's clock, not the frames'.
    for (let i = 0; !game.director.ready(world); i++) {
      if (i > 600) throw new Error("the act's first monsters never came");
      await page.sleep(250);
    }
    const from = world.time;
    const seen: ReturnType<typeof signature>[] = [];
    let next = 1;
    let frames = 0;
    const note = () => {
      while (world.time - from >= next - 1e-6) {
        seen.push(signature(world));
        next++;
      }
    };
    while (world.time - from < seconds) {
      if (ms === null) game.update(TICK);
      else {
        // A frame's ticks, each noted as the clock crosses a second: a frame of several ticks passes it inside.
        const update = game.update.bind(game);
        game.update = (dt: number) => {
          update(dt);
          note();
        };
        game.tick(ms / 1000);
        game.update = update;
      }
      note();
      if (game.state !== 'playing') throw new Error(`the run left play (${game.state})`);
      // The page's waits (the art it fetches) play out on its clock now and then, as the driver lets them.
      if (++frames % 60 === 0) await page.sleep(0);
      if (frames > seconds * 400) throw new Error(`the run's clock stands at ${world.time - from} s`);
    }
    return seen.slice(0, seconds);
  });
}

const reference = await play(null);
let parted = false;
for (const ms of frameMs) {
  const run = await play(ms);
  const at = run.findIndex((s, i) => JSON.stringify(s) !== JSON.stringify(reference[i]));
  if (at >= 0 || run.length !== reference.length) {
    parted = true;
    console.log(`${ms} ms frames: part at second ${at + 1}`);
    console.log(`  by hand: ${JSON.stringify(reference[at])}`);
    console.log(`  ${ms} ms:  ${JSON.stringify(run[at])}`);
  } else console.log(`${ms} ms frames: the same as update(TICK) by hand, every second of ${run.length} (${run.at(-1)?.kills} kills, ${run.at(-1)?.enemies} monsters at the end)`);
}
process.exit(parted ? 1 : 0);
