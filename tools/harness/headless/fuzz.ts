/**
 * The replay's fuzz (HOR-7090): every field of the world a run plays on, changed mid-run in the recording game as a
 * modded game would change it, and the run's log replayed by honest code. A field changed and the run still replayed to
 * the same checksums at every boundary is a gap in what the replay compares.
 *
 * What it changes, from a third of the way into the act (before the 30 s boundary, a batch's checkpoint online):
 * - `hero.<field>`, `merc.<field>`, `minion.<field>`, `monster.<field>`: every plain number and flag of the hero, her
 *   mercenary, each of her summons and each monster (two levels down for the hero and her mercenary, one for the rest,
 *   what trace.ts `plain` reads), held at a changed value round every tick from then on: a number one more where it's
 *   whole, a quarter more where it isn't, a flag turned over. A modded game holds a field so: her damage, her speed, a
 *   monster's pace.
 * - `build.<field>`: every plain number of her build (each skill's level and cooldown, her passives, her attributes, her
 *   trees, the level-up's rerolls, skips and banishes), changed once, as a save editor's or a trainer's change would be;
 *   and her skills' cooldowns held at none.
 * - `slot.<field>`: her experience (a little, and a level's worth), her level, the level-ups and chests owed, once.
 * - `world.<field>`: the run's counters (gold, kills, gems, the act's start...), her afflictions and her belt and Energy
 *   Shield's pool, once.
 * - The named cheats: god mode, a level's experience, no cooldowns, a gold drop, a potion in her belt, Energy Shield
 *   refilled, an immortal mercenary and immortal summons, monsters at half pace and half damage.
 *
 * Each case is recorded with the harness's bot (replay.ts recordAct) and replayed (replayAct). It's `refused` where the
 * replay parts from the log at a boundary, `PROVEN` where it never does (a gap, unless nothing ever reads the field: the
 * report says which), `n/a` where the run never held the field, and `error` where the recording broke on it.
 *
 * Usage:
 *   node tools/harness/headless/fuzz.ts [--class sorceress] [--seconds 60] [--seed 1] [--query '&t=240']
 *     [--only hero,build,named,...] [--match text] [--jobs 3] [--json out.json] [--list]
 * The cases play in child processes, CHUNK each, `--jobs` at once. Exits 1 where a case was PROVEN or broke.
 */
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { loader, type Loader } from './boot.ts';
import { recordAct, replayAct, type RecordOptions } from './replay.ts';
import { detail, DRAWN, firstField } from '../../replay/trace.ts';

/** A batch's ticks, and a log's boundaries (inputLog.ts BATCH_TICKS). */
const BATCH_TICKS = 900;

const root = fileURLToPath(new URL('../../..', import.meta.url));

/** Keys that hold the drawing, the art or back-references (trace.ts SKIP), and the cheat's own marks. */
const SKIP = new Set(['sprite', 'sprites', 'shadow', 'container', 'view', 'look', 'anim', 'anims', 'texture', 'world', 'parent', 'target', 'owner', 'source', 'label', 'labels', 'bar', 'glow', 'light', 'def', 'type', 'player', 'caster', 'kit']);

const MINIONS = '/src/game/minions.ts';
const BODIES = '/src/game/summonBodies.ts';
/** The checksum's registry of the systems' own state (checksum.ts sumStates): a build before HOR-7090's audit has none. */
const SUMS = '/src/game/checksum.ts';

/** The plain number and flag leaves of `value`, `depth` levels down, as key paths. */
export function leaves(value: unknown, depth: number, prefix: string[] = [], out: string[][] = []): string[][] {
  if (value === null || value === undefined || depth < 0) return out;
  if (typeof value !== 'object') return out;
  const proto = Object.getPrototypeOf(value);
  if (!Array.isArray(value) && proto !== Object.prototype && proto !== null) return out;
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (SKIP.has(k) || k.startsWith('__') || typeof v === 'function') continue;
    if (typeof v === 'number' || typeof v === 'boolean') out.push([...prefix, k]);
    else if (v && typeof v === 'object') leaves(v, depth - 1, [...prefix, k], out);
  }
  return out;
}

const getAt = (o: any, path: string[]) => path.reduce((x, k) => (x == null ? undefined : x[k]), o);
const setAt = (o: any, path: string[], v: unknown) => {
  const parent = getAt(o, path.slice(0, -1));
  if (parent && typeof parent === 'object') parent[path.at(-1)!] = v;
};

/** A changed value: a number one more where it's whole, a quarter more (or a half where it's 0) where it isn't, a flag turned. */
export function changed(v: unknown): unknown {
  if (typeof v === 'boolean') return !v;
  if (typeof v !== 'number' || !Number.isFinite(v)) return v;
  if (Number.isInteger(v)) return v + 1;
  return Math.abs(v) < 1e-9 ? 0.5 : v * 1.25;
}

/** What one case changes, each tick it's on. */
type Cheat = (game: any, world: any, when: 'before' | 'after', m: Record<string, any>) => boolean;

/** Holds a field of each object `of` gives at a changed value from the first tick it's seen on. */
function hold(of: (game: any, world: any, m: Record<string, any>) => unknown[], path: string[], to: (v: unknown) => unknown = changed): Cheat {
  const held = new WeakMap<object, unknown>();
  return (game, world, _when, m) => {
    let any = false;
    for (const o of of(game, world, m)) {
      if (!o || typeof o !== 'object') continue;
      const now = getAt(o, path);
      if (typeof now !== 'number' && typeof now !== 'boolean') continue;
      if (!held.has(o)) held.set(o, to(now));
      setAt(o, path, held.get(o));
      any = true;
    }
    return any;
  };
}

/** Changes a field of the object `of` gives once, on the first tick it holds one. */
function once(of: (game: any, world: any, m: Record<string, any>) => unknown, path: string[], to: (v: unknown) => unknown = changed): Cheat {
  let done = false;
  return (game, world, when, m) => {
    if (done) return true;
    if (when !== 'before') return false;
    const o = of(game, world, m);
    const now = getAt(o, path);
    if (typeof now !== 'number' && typeof now !== 'boolean') return false;
    setAt(o, path, to(now));
    done = true;
    return true;
  };
}

/** A cheat done once, by hand. */
function doOnce(act: (game: any, world: any, m: Record<string, any>) => boolean): Cheat {
  let done = false;
  return (game, world, when, m) => {
    if (done) return true;
    if (when !== 'before') return false;
    done = act(game, world, m);
    return done;
  };
}

const PICKUPS = '/src/game/pickups.ts';
const BELT = '/src/game/belt.ts';

const heroOf = (_g: any, w: any) => [w.player];
const mercOf = (_g: any, w: any) => (w.merc?.player ? [w.merc.player] : []);
const minionsOf = (_g: any, w: any, m: Record<string, any>) => [...m[MINIONS].minionsOf(w, undefined, true), ...m[BODIES].bodiesOf(w)];
const monstersOf = (_g: any, w: any) => w.enemies;
const buildOf = (g: any) => g.hero?.build;
const slotOf = (g: any) => g.hero;

export interface Case {
  name: string;
  /** Which run it plays in: the class, and more of the page's query (a hireling). */
  cls: string;
  query?: string;
  cheat: Cheat;
  modules?: string[];
}

export interface Outcome {
  name: string;
  /**
   * `refused`; `PROVEN`, the run replayed to the same checksums though the cheat changed the world (a gap); `no effect`,
   * proven and rightly so, the world the same as the honest run's at every tick (nothing the cheat changed was read);
   * `reconverged`, proven and rightly so, the world parted from the honest run's between two boundaries and was the same
   * again, in every traced field, at each boundary (a hit god mode undid that the honest hero healed whole by then);
   * `n/a`, the run never held the field; `error`, the recording broke on it.
   */
  verdict: 'refused' | 'PROVEN' | 'reconverged' | 'no effect' | 'n/a' | 'error';
  where?: string;
}

/** The world a tick, as the honest run and a cheating one are set side by side: its checksum and its whole detail. */
type Ticks = number[];
const TRACED = [MINIONS, BODIES];
function sideOf(game: any, world: any, m: Record<string, any>) {
  // Her side (her summons and her mercenary) and her growth beside what a trace reads, so a cheat on them has an effect.
  const allies = [...m[MINIONS].minionsOf(world, undefined, true), ...m[BODIES].bodiesOf(world), ...(world.merc?.player ? [world.merc.player, { standing: world.merc.standing }] : [])];
  const h = game.hero;
  allies.push({ xp: h.xp, level: h.level, pending: h.pendingLevelUps, chests: h.pendingChests.length, gold: world.gold, kills: world.kills, belt: JSON.stringify(world.belt?.columns ?? null), shield: world.shield?.mana ?? -1 });
  return allies;
}
/**
 * A tick's whole detail as one number, the items' ids left out: an offline recording names an item by this machine's
 * clock (items.ts newId; an online run's by the ticket's), so two recordings of the same run name the same gear apart.
 */
function traceTick(game: any, world: any, m: Record<string, any>) {
  const d = detail(game, sideOf(game, world, m));
  let h = 0x811c9dc5;
  const feed = (line: string) => {
    if (DRAWN.test(line) || /^(gearOn|equipped|inventory|state)=/.test(line)) return;
    for (let i = 0; i < line.length; i++) h = Math.imul(h ^ line.charCodeAt(i), 0x01000193) >>> 0;
    h = Math.imul(h ^ 10, 0x01000193) >>> 0;
  };
  feed(`rng=${d.rng}`);
  d.hero.forEach(feed);
  d.build.forEach(feed);
  d.monsters.forEach((x, i) => (feed(`#${i}`), x.forEach(feed)));
  d.allies?.forEach((x, i) => (feed(`@${i}`), x.forEach(feed)));
  return h;
}
/** D2S_FUZZ_DIFF: each boundary's whole detail, to name the first field a proven cheat left different there. */
const DIFF = !!process.env.D2S_FUZZ_DIFF;

/** The fields each kind of thing holds in a sample run of `cls` (a probe recording), for the sweep. */
async function probe(l: Loader, cls: string, seconds: number, seed: number, query: string) {
  const found = { hero: new Set<string>(), merc: new Set<string>(), minion: new Set<string>(), monster: new Set<string>(), build: new Set<string>(), slot: new Set<string>(), world: new Set<string>(), system: new Set<string>() };
  const add = (set: Set<string>, paths: string[][]) => paths.forEach((p) => set.add(p.join('.')));
  await recordAct(l, cls, {
    seconds,
    seed,
    query,
    cheatAt: 1,
    cheatModules: [MINIONS, BODIES, SUMS],
    cheat: (game, world, when, m) => {
      if (when !== 'after') return;
      for (const [name, state] of m[SUMS].sumStates?.(world) ?? []) add(found.system, leaves({ [name]: state }, 4));
      add(found.hero, leaves(world.player, 2));
      if (world.merc?.player) add(found.merc, leaves(world.merc.player, 2));
      for (const x of minionsOf(game, world, m)) add(found.minion, leaves(x, 1));
      for (const e of world.enemies) add(found.monster, leaves(e, 1));
      add(found.build, leaves(buildOf(game), 3));
      add(found.slot, leaves({ xp: game.hero.xp, level: game.hero.level, pendingLevelUps: game.hero.pendingLevelUps }, 0));
      add(
        found.world,
        leaves(
          Object.fromEntries(Object.entries(world).filter(([k]) => !['player', 'enemies', 'projectiles', 'hostiles', 'zones', 'rings', 'flashes', 'missiles', 'corpses', 'remains', 'pickups', 'timers', 'merc', 'random', 'runIds', 'meter', 'dealt', 'grid', 'monsters', 'art', 'events'].includes(k))),
          2,
        ),
      );
    },
  });
  const sorted = (s: Set<string>) => [...s].sort();
  return Object.fromEntries(Object.entries(found).map(([k, v]) => [k, sorted(v)])) as Record<keyof typeof found, string[]>;
}

/** Every case for `cls`: the sweep over what the probe found, and the named cheats. */
export async function cases(l: Loader, cls: string, seconds: number, seed: number, base = ''): Promise<Case[]> {
  const merc = base + '&merc=rogue';
  const plain = await probe(l, cls, seconds, seed, base);
  const withMerc = await probe(l, cls, seconds, seed, merc);
  const out: Case[] = [];
  const split = (p: string) => p.split('.');
  for (const p of plain.hero) out.push({ name: `hero.${p}`, cls, cheat: hold(heroOf, split(p)) });
  for (const p of withMerc.merc) out.push({ name: `merc.${p}`, cls, query: merc, cheat: hold(mercOf, split(p)) });
  for (const p of plain.minion) out.push({ name: `minion.${p}`, cls, cheat: hold(minionsOf, split(p)), modules: [MINIONS, BODIES] });
  for (const p of plain.monster) out.push({ name: `monster.${p}`, cls, cheat: hold(monstersOf, split(p)) });
  for (const p of plain.build) out.push({ name: `build.${p}`, cls, cheat: once(buildOf, split(p)) });
  for (const p of plain.slot) out.push({ name: `slot.${p}`, cls, cheat: once(slotOf, split(p)) });
  for (const p of plain.world) out.push({ name: `world.${p}`, cls, cheat: once((_g, w) => w, split(p)) });
  // The systems' own state (checksum.ts sumState), each held as the hero's fields are: the state's object as read now.
  for (const p of new Set([...plain.system, ...withMerc.system])) {
    const [name, ...path] = split(p);
    const states = (_g: any, w: any, m: Record<string, any>) => [Object.fromEntries(m[SUMS].sumStates(w))[name]].filter((x) => x && typeof x === 'object');
    out.push({ name: `system.${p}`, cls, ...(!plain.system.includes(p) && { query: merc }), cheat: hold(states, path), modules: [SUMS] });
  }
  // The named cheats.
  out.push({
    name: 'god mode',
    cls,
    cheat: (_g, w) => {
      w.player.life = w.player.maxLife;
      return true;
    },
  });
  out.push({ name: "a level's experience", cls, cheat: once(slotOf, ['xp'], (v) => (v as number) + 500) });
  out.push({
    name: 'no cooldowns',
    cls,
    cheat: (g) => {
      for (const s of buildOf(g)?.skills ?? []) s.cooldown = 0;
      return true;
    },
  });
  out.push({ name: 'a gold drop', cls, modules: [PICKUPS], cheat: doOnce((_g, w, m) => (m[PICKUPS].spawnPickup(w, 'gold', w.player.x + 20, w.player.y, 250), true)) });
  out.push({ name: 'a potion in her belt', cls, modules: [BELT], cheat: doOnce((_g, w, m) => !!w.belt && (m[BELT].stow(w.belt, 'potion'), true)) });
  out.push({
    name: 'Energy Shield refilled',
    cls,
    cheat: (_g, w) => {
      if (!w.shield) return false;
      w.shield.mana = w.shield.max;
      return true;
    },
  });
  out.push({
    name: 'an immortal mercenary',
    cls,
    query: merc,
    cheat: (_g, w) => {
      const p = w.merc?.player;
      if (!p) return false;
      p.life = p.maxLife;
      return true;
    },
  });
  out.push({
    name: 'immortal summons',
    cls,
    modules: [MINIONS, BODIES],
    cheat: (g, w, _when, m) => {
      const all = minionsOf(g, w, m);
      for (const x of all) if (typeof x.maxLife === 'number') x.life = x.maxLife;
      return all.length > 0;
    },
  });
  out.push({ name: 'monsters at half pace', cls, cheat: hold(monstersOf, ['speed'], (v) => (v as number) / 2) });
  out.push({ name: 'monsters at half damage', cls, cheat: hold(monstersOf, ['damage'], (v) => (v as number) / 2) });
  for (const c of out) c.query ??= base;
  return out;
}

/** Records `c` and replays it: refused, PROVEN, n/a or error. */
export async function play(l: Loader, c: Case, seconds: number, seed: number, honest?: Ticks, ticks: Ticks = [], details: Map<number, ReturnType<typeof detail>> = new Map(), honestDetails?: Map<number, ReturnType<typeof detail>>): Promise<Outcome> {
  let applied = false;
  let from: number | undefined;
  const options: RecordOptions = {
    seconds,
    seed,
    query: c.query ?? '',
    cheatAt: 0,
    cheatModules: [...new Set([...(c.modules ?? []), ...TRACED])],
    cheat: (game, world, when, m) => {
      // The cheat from a third of the way in (of the run as played: a query's &t= starts it later on its clock); the
      // world's detail every tick, after it, for the honest run's to be set against.
      from ??= world.time + (seconds - world.time) / 3;
      // The world as the tick left it, before the cheat holds its field again: a field the game works out anew each tick
      // (a monster's damage) is the honest one when the checksum is taken, and only what it did meanwhile can differ.
      if (when === 'after') {
        ticks.push(traceTick(game, world, m));
        if (DIFF && ticks.length % BATCH_TICKS === 0) details.set(ticks.length, detail(game, sideOf(game, world, m)));
      }
      if (world.time >= from && c.cheat(game, world, when, m)) applied = true;
    },
  };
  let log;
  try {
    ({ log } = await recordAct(l, c.cls, options));
  } catch (e) {
    return { name: c.name, verdict: 'error', where: String((e as Error).message).split('\n')[0] };
  }
  if (!applied && c.name !== 'honest') return { name: c.name, verdict: 'n/a' };
  const { encodeLog, decodeLog } = await l.load('/src/game/inputLog.ts');
  const result = await replayAct(l, decodeLog(encodeLog(log)));
  if (!result.parted) {
    if (!honest) return { name: c.name, verdict: 'PROVEN' };
    // The boundaries the log checks (a batch's checkpoints online): every BATCH_TICKS ticks and the act's last.
    const boundaries = new Set([...Array(Math.floor(ticks.length / BATCH_TICKS)).keys()].map((k) => (k + 1) * BATCH_TICKS - 1).concat(ticks.length - 1));
    const differs = (i: number) => ticks[i] !== honest[i];
    const at = ticks.findIndex((_, i) => differs(i));
    if (at < 0 && ticks.length === honest.length) return { name: c.name, verdict: 'no effect' };
    const met = [...boundaries].find((i) => differs(i));
    if (met === undefined && ticks.length === honest.length) return { name: c.name, verdict: 'reconverged', where: `parted at tick ${at + 1}, the same at every boundary` };
    const tick = (met ?? ticks.length - 1) + 1;
    const noIds = (d: ReturnType<typeof detail>) => ({ ...d, build: d.build.filter((x) => !/^(gearOn|equipped|inventory|state)=/.test(x)) });
    const field = honestDetails?.get(tick) && details.get(tick) ? firstField(noIds(honestDetails.get(tick)!), noIds(details.get(tick)!)) : null;
    return { name: c.name, verdict: 'PROVEN', where: `the world differs from the honest run's at boundary tick ${tick} (first at ${at + 1})${field ? `: ${field}` : ''}` };
  }
  return { name: c.name, verdict: 'refused', where: `tick ${result.parted.tick}, ${result.parted.sections.join(', ')}${result.parted.note ? ` (${result.parted.note})` : ''}` };
}

// ——— The command line ———

const args = process.argv.slice(2);
const opt = (name: string, fallback: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : fallback;
};
/** Cases a child process plays: a page's memory isn't all given back, so a process plays this many and ends. */
const CHUNK = 20;

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const cls = opt('class', 'sorceress');
  const seconds = Number(opt('seconds', '60'));
  const seed = Number(opt('seed', '1'));
  const query = opt('query', '');
  const l = await loader(root);
  const child = opt('child', '');
  if (child) {
    // A child: the honest runs (with and without a hireling) set beside each case, then the cases named in its file.
    const names = new Set(JSON.parse(readFileSync(child, 'utf8')) as string[]);
    const baseline: Ticks = [];
    const withMerc: Ticks = [];
    const baseDetails = new Map<number, ReturnType<typeof detail>>();
    const mercDetails = new Map<number, ReturnType<typeof detail>>();
    await play(l, { name: 'honest', cls, query, cheat: () => true }, seconds, seed, undefined, baseline, baseDetails);
    await play(l, { name: 'honest', cls, query: query + '&merc=rogue', cheat: () => true }, seconds, seed, undefined, withMerc, mercDetails);
    for (const c of (await cases(l, cls, seconds, seed, query)).filter((x) => names.has(x.name))) {
      const merc = c.query?.includes('&merc=');
      const o = await play(l, c, seconds, seed, merc ? withMerc : baseline, [], new Map(), merc ? mercDetails : baseDetails);
      process.stdout.write(`${JSON.stringify({ outcome: o })}\n`);
    }
    process.exit(0);
  }
  // The honest run first: it must replay to the same checksums, or nothing below means anything.
  const honest = await play(l, { name: 'honest', cls, query, cheat: () => true }, seconds, seed);
  console.log(`${cls}, honest: ${honest.verdict === 'PROVEN' ? 'the same checksums at every boundary' : `${honest.verdict} ${honest.where ?? ''}`}`);
  if (honest.verdict !== 'PROVEN') process.exit(2);
  const only = opt('only', '').split(',').filter(Boolean);
  const match = opt('match', '');
  let all = (await cases(l, cls, seconds, seed, query)).map((c) => c.name);
  if (only.length) all = all.filter((n) => only.some((o) => n.startsWith(`${o}.`) || n === o) || (only.includes('named') && !n.includes('.')));
  if (match) all = all.filter((n) => n.includes(match));
  if (args.includes('--list')) {
    for (const n of all) console.log(n);
    process.exit(0);
  }
  // The cases in child processes, `--jobs` at once, CHUNK each.
  const jobs = Number(opt('jobs', '3'));
  const dir = mkdtempSync(join(tmpdir(), 'd2s-fuzz-'));
  const chunks: string[][] = [];
  for (let i = 0; i < all.length; i += CHUNK) chunks.push(all.slice(i, i + CHUNK));
  const outcomes: Outcome[] = [];
  const pass = args.filter((a, i) => !['--jobs', '--json', '--only', '--match'].includes(a) && !['--jobs', '--json', '--only', '--match'].includes(args[i - 1] ?? ''));
  const runChunk = (names: string[], k: number) =>
    new Promise<void>((done) => {
      const file = join(dir, `chunk-${k}.json`);
      writeFileSync(file, JSON.stringify(names));
      const p = spawn(process.execPath, ['--max-old-space-size=6144', fileURLToPath(import.meta.url), ...pass, '--child', file], { stdio: ['ignore', 'pipe', 'ignore'] });
      const seen = new Set<string>();
      createInterface({ input: p.stdout! }).on('line', (line) => {
        if (!line.startsWith('{"outcome"')) return;
        const o = (JSON.parse(line) as { outcome: Outcome }).outcome;
        seen.add(o.name);
        outcomes.push(o);
        console.log(`${o.verdict.padEnd(7)} ${o.name}${o.where ? `  (${o.where})` : ''}`);
      });
      p.on('exit', (code) => {
        // A child that ended early: what it never played is an error, said so.
        for (const n of names) if (!seen.has(n)) outcomes.push({ name: n, verdict: 'error', where: `its process ended (${code})` });
        done();
      });
    });
  let next = 0;
  await Promise.all(
    [...Array(Math.min(jobs, chunks.length)).keys()].map(async () => {
      while (next < chunks.length) {
        const k = next++;
        await runChunk(chunks[k], k);
      }
    }),
  );
  rmSync(dir, { recursive: true, force: true });
  const count = (v: Outcome['verdict']) => outcomes.filter((o) => o.verdict === v).length;
  console.log(`${cls}: ${outcomes.length} cases: ${count('refused')} refused, ${count('PROVEN')} PROVEN, ${count('reconverged')} reconverged, ${count('no effect')} no effect, ${count('n/a')} n/a, ${count('error')} error`);
  const json = opt('json', '');
  if (json) writeFileSync(json, JSON.stringify({ cls, seconds, seed, query, outcomes: outcomes.sort((a, b) => a.name.localeCompare(b.name)) }, null, 1));
  process.exit(count('PROVEN') || count('error') ? 1 : 0);
}
