// The balance harness's act-start checkpoints (HOR-216): a run as it stands the moment an act begins out of the loading
// screen, saved so a later run can start there instead of playing Acts I-III again (tools/harness/matrix.ts and
// kite.ts --from-act). Dev builds only: Game.ts imports this module behind import.meta.env.DEV, so production never
// carries it. The page keeps the act starts it saw on window.__checkpoints.saved (with ?checkpoints in the URL), and
// window.__checkpoints.restore(checkpoint) starts the run over from one.
//
// A checkpoint is the player's saved run (resume.ts, HOR-314: captureRun and restoreRun, which production has too) and
// what only the harness puts back as it was: life as a share of the maximum, where she stood, gold, worn gear and the
// inventory. The saved run keeps the class, difficulty, act and the world time it began at; the hero's level and
// experience; the build (skills with their levels and banked levels, evolutions as the skills they became, passives and
// their catalysts, attribute and tree picks, rerolls, skips and banishes left, the banished cards); the level-ups and
// chests still to come; revives and kills; the belt. The hero's stats aren't copied but replayed (resume.ts
// replayHero): the level-ups and the passive, attribute and tree picks again in the order the run took them
// (Build.history), as some depend on what came before (the Barbarian's Increased Stamina regenerates a share of his life).
// The run then travels into the act the way a portal takes it (Game.travel: Director.nextAct), so the act's spawner,
// scripted events and timers start as a natural run's do.
//
// Not restored: what the hero's skills keep running in the world (summons and minions, a Druid's form and spirit, the
// Sorceress's armor, sentries and traps), a shrine's buff, monsters' afflictions on her, and pending world timers. They
// come back as the skills cast again. A checkpoint lists the minions it left behind (`left`), and restore says which of
// the hero's stats came out different from the run's (`diff`): a skill's buff up at the time shows there until the
// skill casts again (Battle Orders as the Barbarian's maximum life and damage taken, Holy Shield as the Paladin's
// block and damage taken, a Druid's wereform). What the build gives comes back exactly, the Barbarian's Strength too
// (HOR-385: it was put back a frame late, after the diff, which read as lost masteries).
import { minionsOf } from './minions.ts';
import type { Item } from './items.ts';
import type { Equipped } from './meta.ts';
import { captureRun, restoreRun, type RunHost, type SavedRun } from './resume.ts';
import type { Player } from './types.ts';

export type { RunCounters } from './resume.ts';

export interface Checkpoint extends Omit<SavedRun, 'hero' | 'world'> {
  hero: SavedRun['hero'] & { life: number; x: number; y: number };
  world: SavedRun['world'] & { gold: number };
  gear: { equipped: Equipped; inventory: Item[] };
  /** The hero's stats as the run had them (playerStats), to check the replay against. */
  stats: Record<string, unknown>;
  /** What the run had going that a restore leaves behind: its minions by group. */
  left: Record<string, number>;
}

/** What Game hands the checkpoints: the run's host (resume.ts), its gear, and the harness's own hooks. */
export interface CheckpointHost extends RunHost {
  readonly state: string;
  gear(): { equipped: Equipped; inventory: Item[] };
  setGear(equipped: Equipped, inventory: Item[]): void;
  stopTicker(): void;
  onActStart(hook: () => void): void;
}

/** Fields of the hero that change frame to frame or with what she's doing, not with the build. */
const TRANSIENT = new Set(['x', 'y', 'life', 'hurtFlash', 'facingX', 'facingY', 'steerX', 'steerY', 'stillFor', 'animTime', 'stride', 'action', 'blockFrames', 'getHitFrames', 'sprite']);

const clone = <T>(value: T): T => (value === undefined ? value : JSON.parse(JSON.stringify(value)));

/** The hero's build-given stats as plain data: numbers (Infinity as a string), records of them, and '<fn>' for a hook. */
export function playerStats(player: Player): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const plain = (v: unknown): unknown => {
    if (typeof v === 'function') return '<fn>';
    if (typeof v === 'number') return Number.isFinite(v) ? v : String(v);
    if (Array.isArray(v)) return v.map(plain);
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, plain(x)]));
    return v;
  };
  for (const [key, value] of Object.entries(player)) {
    if (TRANSIENT.has(key) || value === undefined) continue;
    out[key] = plain(value);
  }
  return out;
}

/** Where two stat snapshots differ, as 'path: was → now' (numbers within a millionth count as the same). */
export function diffStats(was: Record<string, unknown>, now: Record<string, unknown>): string[] {
  const out: string[] = [];
  const walk = (a: unknown, b: unknown, path: string) => {
    if (typeof a === 'number' && typeof b === 'number') {
      if (Math.abs(a - b) > 1e-6 * Math.max(1, Math.abs(a), Math.abs(b))) out.push(`${path}: ${+a.toFixed(4)} → ${+b.toFixed(4)}`);
      return;
    }
    if (a && b && typeof a === 'object' && typeof b === 'object') {
      for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) walk((a as any)[key], (b as any)[key], path ? `${path}.${key}` : key);
      return;
    }
    // A record that's missing on one side counts as all zeros on it (gear's resist, absorb...).
    if (a === undefined && b && typeof b === 'object') return walk({}, b, path);
    if (b === undefined && a && typeof a === 'object') return walk(a, {}, path);
    if ((a === undefined && b === 0) || (b === undefined && a === 0)) return;
    if (a !== b) out.push(`${path}: ${JSON.stringify(a)} → ${JSON.stringify(b)}`);
  };
  walk(was, now, '');
  return out;
}

/** The run as it stands: called the moment an act begins out of the loading screen. */
export function capture(host: CheckpointHost): Checkpoint {
  const { world } = host;
  const { player } = world;
  const left: Record<string, number> = {};
  for (const m of minionsOf(world)) left[m.def.group] = (left[m.def.group] ?? 0) + 1;
  const gear = host.gear();
  const saved = captureRun(host);
  return {
    ...saved,
    hero: { ...saved.hero, life: player.maxLife > 0 ? player.life / player.maxLife : 1, x: player.x, y: player.y },
    world: { ...saved.world, gold: world.gold },
    gear: { equipped: clone(gear.equipped), inventory: clone(gear.inventory) },
    stats: playerStats(player),
    left,
  };
}

export interface RestoreResult {
  act: number;
  time: number;
  level: number;
  /** The hero's stats that came out different from the run's (playerStats), as 'path: was → now'. */
  diff: string[];
  /** What the run had that the restore left behind (Checkpoint.left). */
  left: Record<string, number>;
}

/**
 * Starts the run over from `cp` (resume.ts restoreRun), its gear, gold, life and place put back as they were. Resolves
 * once the act is in play; with `hold`, the ticker is stopped then, so nothing moves before the harness's driver takes
 * over (as it holds a natural run between its frames).
 */
export async function restore(host: CheckpointHost, cp: Checkpoint, { hold = false } = {}): Promise<RestoreResult> {
  if (cp.version !== 1) throw new Error(`checkpoint: version ${cp.version} is not one this build reads`);
  if (cp.cls !== host.cls()) throw new Error(`checkpoint: a ${cp.cls}'s, not the ${host.cls()} playing`);
  if (cp.difficulty !== host.difficulty()) throw new Error(`checkpoint: ${cp.difficulty}, not the ${host.difficulty()} playing`);
  if (!(cp.act >= 2 && cp.act <= 5)) throw new Error(`checkpoint: act ${cp.act} is not one a run travels into`);
  // The gear first: the new run's hero puts it on as a run's does.
  host.setGear(clone(cp.gear.equipped), clone(cp.gear.inventory));
  let diff: string[] = [];
  const result = await restoreRun(host, cp, {
    prepare: () => {
      const { world } = host;
      const { player } = world;
      player.life = Math.max(1, cp.hero.life * player.maxLife);
      player.x = cp.hero.x;
      player.y = cp.hero.y;
      world.gold = cp.world.gold;
      diff = diffStats(cp.stats, playerStats(player));
    },
  });
  if (hold) host.stopTicker();
  return { ...result, diff, left: cp.left };
}

/**
 * Puts the checkpoints on window.__checkpoints: `saved`, every act start the run reaches (with ?checkpoints in the URL),
 * and `restore(checkpoint, { hold })`.
 */
export function installCheckpoints(host: CheckpointHost) {
  const saved: Checkpoint[] = [];
  if (new URLSearchParams(location.search).has('checkpoints')) host.onActStart(() => saved.push(capture(host)));
  Object.assign(window, { __checkpoints: { saved, restore: (cp: Checkpoint, opts?: { hold?: boolean }) => restore(host, cp, opts) } });
}
