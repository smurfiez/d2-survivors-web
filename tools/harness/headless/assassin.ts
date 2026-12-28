/**
 * How long the game's step takes for a trap Assassin (HOR-919): the game booted in Node with nothing drawn (boot.ts), a
 * seeded Normal Assassin in Act IV at the reporting player's 29 minutes, under ?god, with her kit: Wake of Inferno,
 * Blade Shield, Shock Web 2, Cloak of Shadows 4, Psychic Hammer 8 and Charged Bolt Sentry 4, and Faster Cast Rate 5,
 * Telekinesis 3, Burst of Speed 5, Replenish Life 4, Vitality 1 and Fade 3. She stands in the horde and her skills
 * fire as they recharge. Each frame's whole step (Game.update) is timed on the real clock, and what's alive counted.
 *
 * Usage:
 *   node tools/harness/headless/assassin.ts [--warm 1200] [--frames 1800] [--seed 1] [--pin-math] [--t 1750] [--out f.json]
 *
 * As arrows.ts: the step's own timing is all that's measured, and Node's --cpu-prof on this script shows where it goes.
 * `signature` (the world's state when it ends) says whether two checkouts played the same game.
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
const warm = Number(opt('warm', '1200'));
const frames = Number(opt('frames', '1800'));
const seed = Number(opt('seed', '1'));
const start = Number(opt('t', '1750'));
const pinMath = args.includes('--pin-math');
const out = opt('out', '');

// The player's report (HOR-919): skill levels, passives.
const SKILLS: [string, number][] = [
  ['infernoSentry', 1],
  ['bladeShield', 1],
  ['shockField', 2],
  ['cloakOfShadows', 4],
  ['psychicHammer', 8],
  ['chargedBoltSentry', 4],
];
const PASSIVES = { fcr: 5, telekinesis: 3, quickness: 5, replenish: 4, vitality: 1, fade: 3 };

const l = await loader(root);
const booted = await boot(l, { query: `?class=assassin&god&t=${start}&slots=6`, seed, pinMath });
const { page } = booted;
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
  game.pendingLevelUps = 0;
  game.slotPicks = [];
  game.state = 'playing';
  game.app.ticker.stop();
  const times: number[] = [];
  const counts: Record<string, number[]> = {};
  const LISTS = ['enemies', 'projectiles', 'rings', 'zones', 'flashes', 'missiles', 'hostiles', 'timers', 'minions', 'corpses', 'remains', 'pickups'];
  for (let frame = 0; frame < warm + frames; ) {
    for (let i = 0; i < 30 && frame < warm + frames; i++, frame++) {
      game.pendingLevelUps = 0;
      game.slotPicks = [];
      game.state = 'playing';
      const timed = frame >= warm;
      measuring = timed;
      const t0 = process.hrtime.bigint();
      game.update(1 / 30); // the game's tick (src/game/config.ts TICK, HOR-1649)
      const t1 = process.hrtime.bigint();
      if (timed) {
        times.push(Number(t1 - t0) / 1e6);
        for (const key of LISTS) if (Array.isArray(world[key])) (counts[key] ??= []).push(world[key].length);
        (counts.layer ??= []).push(world.layer.children.length);
      }
    }
    await page.sleep(0);
    if (args.includes('--verbose') && frame % 300 === 0) console.error(`[assassin] frame ${frame}: ${LISTS.map((k) => `${k} ${world[k]?.length}`).join(', ')}, layer ${world.layer.children.length}`);
  }
  measuring = false;
  const sorted = [...times].sort((a, b) => a - b);
  const at = (q: number) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
  const mean = (a: number[]) => a.reduce((s, v) => s + v, 0) / a.length;
  const r2 = (v: number) => Math.round(v * 1000) / 1000;
  const p = world.player;
  return {
    frames: times.length,
    meanMs: r2(mean(times)),
    p50Ms: r2(at(0.5)),
    p95Ms: r2(at(0.95)),
    maxMs: r2(sorted[sorted.length - 1]),
    gcMs: r2(gcMs),
    gcs,
    alive: Object.fromEntries(Object.entries(counts).map(([k, v]) => [k, [Math.round(mean(v)), Math.max(...v)]])),
    signature: { time: world.time, kills: world.kills, xp: p.xp, life: p.life, x: p.x, y: p.y, enemies: world.enemies.map((e: any) => [e.x, e.y, e.life]) },
  };
});
const { signature, ...rest } = result;
if (out) writeFileSync(out, JSON.stringify(result));
console.log(JSON.stringify(rest));
process.exit(0);
