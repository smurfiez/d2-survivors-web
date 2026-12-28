/**
 * How long the game's step takes with a bow Amazon's arrows in the air (HOR-527): the game booted in Node with nothing
 * drawn (boot.ts), a seeded Hell Amazon with the reporting player's bow kit (Strafe, Widowmaker, Magic, Fire, Freezing
 * and Immolation Arrow, Critical Strike 5 and Pierce 5) standing in the act's horde under ?god. Her own skills shoot,
 * and more of her arrows are loosed at the horde until `--arrows` are in flight every frame. Each frame's whole step
 * (Game.update: monsters, skills, projectiles, the rest) is timed on the real clock.
 *
 * Usage:
 *   node tools/harness/headless/arrows.ts [--arrows 50] [--warm 1200] [--frames 900] [--seed 1] [--pin-math] [--out f.json]
 *
 * The step's own timing is all that's measured: Pixi draws nothing here, so what the browser spends drawing the sprites
 * (or waiting on the GPU) is not in it. Node's --cpu-prof on this script shows where the step's time goes. With the
 * same seed and --pin-math the scenario is the same from run to run, so two checkouts' times compare like for like,
 * and `signature` (the world's state when it ends) says whether they played the same game.
 */
import { writeFileSync } from 'node:fs';
import { PerformanceObserver } from 'node:perf_hooks';
import { boot, loader } from './boot.ts';

const args = process.argv.slice(2);
const opt = (name: string, fallback: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : fallback;
};
const root = decodeURIComponent(new URL('../../..', import.meta.url).pathname);
const arrows = Number(opt('arrows', '50'));
const warm = Number(opt('warm', '1200'));
const frames = Number(opt('frames', '900'));
const seed = Number(opt('seed', '1'));
const pinMath = args.includes('--pin-math');
const out = opt('out', '');

// The player's report (HOR-527): skill levels, passives.
const SKILLS: [string, number][] = [
  ['magicArrow', 8],
  ['fireArrow', 8],
  ['freezingArrow', 1],
  ['immolationArrow', 1],
  ['strafe', 1],
  ['seekerArrow', 1],
];
const PASSIVES = { criticalStrike: 5, pierce: 5, slowMissiles: 2, dodge: 5, penetrate: 3, innerSight: 2 };

const l = await loader(root);
const booted = await boot(l, { query: '?class=amazon&difficulty=hell&god&carry=endgame&t=1080&slots=10', seed, pinMath });
const { page } = booted;
const { fire } = await l.load('/src/game/strikes.ts');
const { nearestEnemies } = await l.load('/src/game/combat.ts');
const { rotateVelocity } = await l.load('/src/game/effects.ts');
const { syncPassives } = await l.load('/src/game/upgrades.ts');

let gcMs = 0;
let gcs = 0;
let measuring = false;
new PerformanceObserver((list) => {
  if (!measuring) return;
  for (const e of list.getEntries()) {
    gcMs += e.duration;
    gcs++;
  }
}).observe({ entryTypes: ['gc'] });

/** Guided Arrow's steering (amazon.ts homing), for the arrows loosed here. */
function homing(first: any, turn: number) {
  let target: any = first;
  return (world: any, p: any, dt: number) => {
    if (!target || target.dead || p.hits.has(target)) target = nearestEnemies(world, 1, 360, p, p.hits)[0] ?? null;
    if (!target) return;
    let delta = Math.atan2(target.y - p.y, target.x - p.x) - Math.atan2(p.vy, p.vx);
    delta = Math.atan2(Math.sin(delta), Math.cos(delta));
    const max = turn * dt;
    rotateVelocity(p, Math.max(-max, Math.min(max, delta)));
  };
}

/** One more of her arrows at the horde, as her skills loose them: Strafe's, Widowmaker's or Magic Arrow's. */
function loose(world: any, i: number) {
  const { player } = world;
  const near = nearestEnemies(world, 8, 600);
  // Aimed by the run's numbers (its world's generator, HOR-1647), so --seed looses the same arrows each time.
  const random = () => world.random.next();
  const t = near.length ? near[Math.floor(random() * near.length)] : null;
  const angle = t ? Math.atan2(t.y - player.y, t.x - player.x) + (random() - 0.5) * 0.3 : random() * Math.PI * 2;
  const was = world.element;
  world.element = i % 3 === 2 ? 'magic' : 'physical';
  if (i % 3 === 0) fire(world, 'strafe', player.x, player.y, angle, 680, { damage: 400, life: 0.9, radius: 5, missile: 'strafearrow' });
  else if (i % 3 === 1) fire(world, 'seekerArrow', player.x, player.y, angle, 460, { damage: 600, life: 2.2, radius: 6, pierce: 5, missile: 'guidedarrow', onFly: t ? homing(t, 12) : undefined });
  else fire(world, 'magicArrow', player.x, player.y, angle, 520, { damage: 300, life: 1.1, radius: 6, missile: 'magicarrow' });
  world.element = was;
}

const result = await booted.play(async () => {
  for (let i = 0; ; i++) {
    if (await page.evaluate(`!!(window.game && window.game.world && ['playing', 'levelUp'].includes(window.game.state))`)) break;
    if (i > 600) throw new Error('the run never started');
    await page.sleep(250);
  }
  const game = (globalThis as any).game;
  const world = game.world;
  const build = game.build;
  build.skills = SKILLS.map(([id, level]) => ({ id, level, cooldown: 0 }));
  Object.assign(build.passives, PASSIVES);
  syncPassives(world.player, build.passives);
  // The run's opening card, and any after: the kit is set, so they're shut and the run plays on.
  game.pendingLevelUps = 0;
  game.slotPicks = [];
  game.state = 'playing';
  // Stepped as the harness's driver steps it (driver.ts): the ticker stopped, 30 frames of 1/60 s at a time.
  game.app.ticker.stop();
  const times: number[] = [];
  const flying: number[] = [];
  const horde: number[] = [];
  let loosed = 0;
  for (let frame = 0; frame < warm + frames; ) {
    for (let i = 0; i < 30 && frame < warm + frames; i++, frame++) {
      // The run's cards are shut: the kit is set.
      game.pendingLevelUps = 0;
      game.slotPicks = [];
      game.state = 'playing';
      const timed = frame >= warm;
      measuring = timed;
      // Topped up before the step, so the step moves `arrows` of them (the ones her skills loose this frame on top).
      let live = 0;
      for (const p of world.projectiles) if (!p.dead) live++;
      for (let n = live; n < arrows; n++) loose(world, loosed++);
      const t0 = process.hrtime.bigint();
      game.update(1 / 30); // the game's tick (src/game/config.ts TICK, HOR-1649)
      const t1 = process.hrtime.bigint();
      if (timed) {
        times.push(Number(t1 - t0) / 1e6);
        flying.push(world.projectiles.length);
        horde.push(world.enemies.length);
      }
    }
    await page.sleep(0);
    if (args.includes('--verbose') && frame % 300 === 0) console.error(`[arrows] frame ${frame}, ${world.projectiles.length} flying, ${world.enemies.length} monsters`);
  }
  measuring = false;
  const sorted = [...times].sort((a, b) => a - b);
  const at = (q: number) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
  const mean = (a: number[]) => a.reduce((s, v) => s + v, 0) / a.length;
  const r2 = (v: number) => Math.round(v * 1000) / 1000;
  const p = world.player;
  return {
    arrows,
    frames: times.length,
    meanMs: r2(mean(times)),
    p50Ms: r2(at(0.5)),
    p95Ms: r2(at(0.95)),
    maxMs: r2(sorted[sorted.length - 1]),
    gcMs: r2(gcMs),
    gcs,
    flying: Math.round(mean(flying)),
    monsters: Math.round(mean(horde)),
    // The world as the measure ends: equal on two checkouts with the same seed and --pin-math, they played the same game.
    signature: { time: world.time, kills: world.kills, xp: p.xp, life: p.life, x: p.x, y: p.y, enemies: world.enemies.map((e: any) => [e.x, e.y, e.life]), projectiles: world.projectiles.map((q: any) => [q.x, q.y, q.life, q.pierce]) },
  };
});
const { signature, ...times } = result;
const json = JSON.stringify(result);
if (out) writeFileSync(out, json);
console.log(JSON.stringify(times));
process.exit(0);
