/**
 * Watching a Terror tier's field as it plays (HOR-8154, HOR-8215, HOR-8122), one run in Node: monsters held still by
 * the scenery while they chase, the waves' hold and the field as each wave waits, the time from the ninth wave's end to
 * the act boss, and monsters left standing in sight that nothing hurts.
 *
 * Usage:
 *   node tools/harness/probe-field.ts --class druid --tier 96 --act 5 [--seed 1] [--power 1] [--god] [--afk]
 *     [--minutes 12] [--query '&field=light'] [--by-props] [--skills id:level,...] [--passives id:level,...]
 *     [--out file.json]
 *
 * She is her class's fixed Terror hero (tools/harness/heroes/<class>-terror.json) at the tier, its offer the act, as the
 * depth test starts her (depthRows.ts atTier). --afk stands her still from the start, --power makes her kill that many
 * times faster (?power), --god keeps her alive, --by-props sets her down every 30 s beside the biggest group of blocking
 * props near her (with --afk: a player standing among ruins). The record (--out) holds the run's own (job.ts) and `field`: a line a
 * world second, the stuck spells and the monsters standing long in sight.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sourceStamp, type CheckpointFile } from './checkpoints.ts';
import { atTier } from './depthRows.ts';
import { playJob, pageQuery, startRecord, type Job, type Settings } from './job.ts';
import { boot, loader } from './headless/boot.ts';

const args = process.argv.slice(2);
const opt = (name: string, fallback: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : fallback;
};
const flag = (name: string) => args.includes(`--${name}`);
const root = fileURLToPath(new URL('../..', import.meta.url));
const cls = opt('class', 'druid');
const tier = Number(opt('tier', '96'));
const act = Number(opt('act', '5')) - 1;
const seed = Number(opt('seed', '1'));
const power = Number(opt('power', '1'));
const out = opt('out', '');
/** --by-props: every PROP_EVERY world seconds she's set down just past the biggest group of blocking props near her. */
const byProps = flag('by-props');
const PROP_EVERY = 30;

const hero = JSON.parse(readFileSync(join(root, 'tools/harness/heroes', `${cls}-terror.json`), 'utf8')) as CheckpointFile;
const data = atTier(hero, cls, tier, act);
// --skills id:level,... and --passives id:level,... (a report's build): her kept build's, in place of the hero's.
const pairs = (name: string) => opt(name, '').split(',').filter(Boolean).map((p) => p.split(':')).map(([id, l]) => [id, Number(l)] as const);
const build_ = (data.checkpoint as any).heroes[cls].kept.build;
if (opt('skills', '')) build_.skills = pairs('skills').map(([id, level]) => ({ id, level, cooldown: 0 }));
if (opt('passives', '')) build_.passives = Object.fromEntries(pairs('passives'));
const settings: Settings = {
  minutes: Number(opt('minutes', '12')),
  timeout: 30,
  cow: false,
  continueRun: 0,
  savedStarts: 0,
  equip: false,
  afkFrom: flag('afk') ? 1 : 0,
  bare: false,
  carryKit: '',
  replay: '',
  seed,
  trace: 0,
  traceDetail: null,
  pinMath: true,
  fromSave: { point: 'terror', climb: false },
  revives: 99,
  ...(power !== 1 && { power }),
  saveTo: '',
  stamp: sourceStamp(root),
};
const build = opt('build', 'smart');
const job: Job = { id: `probe-${cls}-t${tier}-act${act + 1}-seed${seed}`, cls, build, mode: flag('god') ? 'god' : 'kite', difficulty: 'normal', run: seed, saveAs: build, saved: { file: `${cls}-terror.json`, data, notes: [] } };

/** A monster chasing her that made less than STUCK_GAIN px on her in STUCK_SECONDS, moving less than STUCK_MOVED. */
const STUCK_SECONDS = 4;
const STUCK_GAIN = 12;
const STUCK_MOVED = 24;
/** Past her reach by this much it's still chasing, not swinging. */
const CHASE_MARGIN = 40;

const field: any = { seconds: [], stuck: [], longSighted: [], boss: null, moves: [] };
const started = Date.now();
const record: any = Object.assign(startRecord(job, settings), { headless: true, probeField: true });
const l = await loader(root);
const booted = await boot(l, { query: pageQuery(job, settings) + opt('query', ''), seed, pinMath: true });

function watch(minionsOf: (world: unknown, group?: string) => unknown[]) {
  const w = globalThis as any;
  const game = w.game;
  const tracks = new Map<any, { d: number[]; x: number[]; y: number[]; stuckFor: number; near: number; seenFor: number; life: number; lifeAt: number; spell: any }>();
  let at = -1;
  let doneAt: number | null = null;
  let movedAt = -Infinity;
  /** Sets her down beside the biggest group of blocking props within 900 px: a player standing among ruins. */
  const standByProps = (world: any) => {
    const scenery = game.scenery;
    const obstacles: any[] = (scenery?.obstacles ?? []).filter((o: any) => Math.hypot(o.x - world.player.x, o.y - world.player.y) < 900);
    let best: any = null;
    let most = 1;
    for (const o of obstacles) {
      const group = obstacles.filter((q) => floor(o, q) < o.kind.block + q.kind.block + 30);
      if (group.length > most) {
        most = group.length;
        best = { o, group };
      }
    }
    if (!best) return;
    const cx = best.group.reduce((s: number, q: any) => s + q.x, 0) / best.group.length;
    const cy = best.group.reduce((s: number, q: any) => s + q.y, 0) / best.group.length;
    const reach = Math.max(...best.group.map((q: any) => floor(q, { x: cx, y: cy }) + q.kind.block));
    const side = field.moves.length % 4;
    const at = [{ x: cx + reach + 50, y: cy }, { x: cx, y: cy + (reach + 50) / 2 }, { x: cx - reach - 50, y: cy }, { x: cx, y: cy - (reach + 50) / 2 }][side];
    const spot = scenery.openSpot(at.x, at.y, world.player.radius ?? 16);
    world.player.x = spot.x;
    world.player.y = spot.y;
    field.moves.push({ t: Math.round(world.time), props: best.group.length, x: Math.round(spot.x), y: Math.round(spot.y) });
  };
  const floor = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, (a.y - b.y) * 2);
  const frame = () => {
    const world = game.world;
    if (!world || game.state !== 'playing' || !world.terror) return;
    if (world.time - at < 1) return;
    at = world.time;
    if (byProps && world.time - movedAt >= PROP_EVERY) {
      movedAt = world.time;
      standByProps(world);
    }
    const p = world.player;
    const view = world.view;
    const obstacles: any[] = game.scenery?.obstacles ?? [];
    const director = game.director;
    const waves = director?.waves;
    const live = world.enemies.filter((e: any) => !e.dead && e.rank !== 'breakable');
    let stuck = 0;
    let stuckNear = 0;
    let inSight = 0;
    for (const e of live) {
      let t = tracks.get(e);
      if (!t) tracks.set(e, (t = { d: [], x: [], y: [], stuckFor: 0, near: 0, seenFor: 0, life: e.life, lifeAt: world.time, spell: null }));
      const d = Math.hypot(e.x - p.x, e.y - p.y);
      t.d.push(d);
      t.x.push(e.x);
      t.y.push(e.y);
      if (t.d.length > STUCK_SECONDS + 1) {
        t.d.shift();
        t.x.shift();
        t.y.shift();
      }
      const sighted = Math.abs(e.x - p.x) < view.halfW && Math.abs(e.y - p.y) < view.halfH;
      if (sighted) inSight++;
      if (e.life < t.life - 1e-6) {
        t.life = e.life;
        t.lifeAt = world.time;
      }
      t.seenFor = sighted ? t.seenFor + 1 : 0;
      // Standing in her sight 45 s untouched though she deals damage elsewhere.
      if (t.seenFor >= 45 && world.time - t.lifeAt >= 45 && !t.spell?.long) {
        const entry = { at: Math.round(world.time), kind: e.kind, rank: e.rank, name: e.name ?? null, life: Math.round(e.life), maxLife: Math.round(e.maxLife), ofWave: !!e.ofWave, retiring: !!e.retiring, mods: e.mods, d: Math.round(d) };
        field.longSighted.push(entry);
        t.spell = { ...(t.spell ?? {}), long: true };
      }
      const chasing = !e.retiring && !e.anim && e.speed > 0 && e.rank !== 'actBoss' && !e.heading && !(e.type?.ranged?.length > 0) && !e.fallsAt;
      const reach = (e.radius ?? 16) + (p.radius ?? 16) + CHASE_MARGIN;
      const nearOb = obstacles.reduce((m: number, o: any) => Math.min(m, floor(e, o) - o.kind.block - (e.radius ?? 16) * 0.7), Infinity);
      if (chasing && t.d.length > STUCK_SECONDS && d > reach) {
        const gain = t.d[0] - d;
        const moved = Math.hypot(e.x - t.x[0], e.y - t.y[0]);
        if (gain < STUCK_GAIN && moved < STUCK_MOVED) {
          stuck++;
          const near = nearOb < 12;
          if (near) stuckNear++;
          t.stuckFor++;
          if (t.stuckFor === 1) {
            t.spell = { at: Math.round(world.time), kind: e.kind, rank: e.rank, d: Math.round(d), x: Math.round(e.x), y: Math.round(e.y), px: Math.round(p.x), py: Math.round(p.y), near, nearOb: Math.round(nearOb), seconds: 0, chilled: e.chilledFor > 0, wave: waves?.wave ?? null };
            field.stuck.push(t.spell);
          }
          t.spell.seconds = t.stuckFor + STUCK_SECONDS - 1;
          continue;
        }
      }
      t.stuckFor = 0;
    }
    for (const e of tracks.keys()) if (e.dead) tracks.delete(e);
    if (waves?.done && doneAt === null) doneAt = world.time;
    if (doneAt !== null && !field.boss && world.actBoss) {
      field.boss = { doneAt: Math.round(doneAt * 10) / 10, bossAt: Math.round(world.time * 10) / 10, wait: Math.round((world.time - doneAt) * 10) / 10 };
    }
    const own = live.filter((e: any) => e.ofWave && !e.retiring);
    field.seconds.push({
      t: Math.round(world.time),
      wave: waves ? waves.wave + 1 : null,
      sent: waves?.sent ?? null,
      due: waves ? waves.size + waves.carry : null,
      alive: live.length,
      own: own.length,
      inSight,
      elites: director?.elites ?? null,
      stuck,
      stuckNear,
      kills: world.kills,
      boss: !!world.actBoss,
      zone: director?.here?.name ?? null,
      done: !!waves?.done,
      minions: minionsOf(world).length,
      revives: minionsOf(world, 'revive').length,
      untouched: live.filter((e: any) => world.time - (tracks.get(e)?.lifeAt ?? world.time) >= 30).length,
    });
  };
  // The driver steps the world through game.update (driver.ts): watched after each step.
  const update = game.update;
  game.update = function (this: unknown, dt: number) {
    const r = update.call(this, dt);
    frame();
    return r;
  };
}

try {
  await booted.play(async () => {
    const { minionsOf } = await l.load('/src/game/minions.ts');
    // The page makes its game as the run starts: watched from then, before the driver takes its update.
    const hook = setInterval(() => {
      if (!(globalThis as any).game?.update) return;
      clearInterval(hook);
      watch(minionsOf);
    }, 5);
    await playJob(booted.page, job, settings, record, started);
  });
} catch (e) {
  record.error = String((e as Error)?.stack ?? e);
}
record.realSeconds = Math.round((Date.now() - started) / 100) / 10;
record.field = field;
const spells = field.stuck;
const sum = (xs: any[], f: (x: any) => number) => xs.reduce((s, x) => s + f(x), 0);
const summary = {
  id: job.id,
  error: record.error ? String(record.error).split('\n')[0] : null,
  end: record.end && { reason: record.end.reason, time: Math.round(record.end.time), kills: record.end.kills },
  pace: record.tiers?.[0]?.pace && { waves: record.tiers[0].pace.waves, doneAt: record.tiers[0].pace.doneAt, bossAt: record.tiers[0].pace.bossAt, full: record.tiers[0].pace.full, empty: record.tiers[0].pace.empty, elites: record.tiers[0].pace.elites },
  boss: field.boss,
  monsterSeconds: sum(field.seconds, (s) => s.alive),
  stuckSpells: spells.length,
  stuckSeconds: sum(spells, (s) => s.seconds),
  stuckNearSeconds: sum(spells.filter((s: any) => s.near), (s) => s.seconds),
  longestStuck: spells.reduce((m: any, s: any) => (!m || s.seconds > m.seconds ? s : m), null),
  over10: spells.filter((s: any) => s.seconds >= 10).length,
  over10Near: spells.filter((s: any) => s.seconds >= 10 && s.near).length,
  longSighted: field.longSighted.length,
  moves: field.moves.length,
  propsPerMove: field.moves.length ? Math.round((sum(field.moves, (m) => m.props) / field.moves.length) * 10) / 10 : 0,
};
if (out) writeFileSync(out, JSON.stringify(record));
console.log(JSON.stringify(summary));
process.exit(0);
