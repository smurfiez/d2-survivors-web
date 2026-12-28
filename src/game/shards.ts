// The Shattered Light's rules (HOR-3194), pure: where the next Worldstone Shard can lie, placed by the run's seed, and
// what's said as each is found. A departure from D2 the owner chose (docs/working.md): D2 has no such quest. Ten
// shards are found one at a time, only the next on any map; the save keeps how many (quests.ts LightRecord), and with
// all ten Tyrael waits by Baal's portal with his wings (tyrael.ts). shardView.ts lays one on the field and picks it up.
//
// - Shard 1: Act I on any difficulty, or any Terror tier, about 1.5 screens off, every run until found.
// - Shards 2-5: Acts II, III, IV and V in turn on any difficulty, or any Terror tier, 3-5 screens off, every run.
// - Shards 6-10: any act on Nightmare or Hell, or any Terror tier, 3-5 screens off as 2-5 are, guarded by a champion
//   pack, every run (the owner, 26 Oct; they lay 6-8 screens off, 1 act or tier in 5, before).
//
// A shard lies at a moment of its act (SHARD_WINDOW), so far off from where the hero stands then, in a direction, all
// from the run's seed (RunCounters.light): a Save and Exit and CONTINUE lays the same, so a replay can't fish for one.
import { SimMath } from './simMath.ts';
import { simRandom } from './simRandom.ts';
import type { Difficulty } from './difficulty.ts';

/** Ten shards in all. */
export const SHARD_COUNT = 10;

/**
 * A screen, in world units: D2's own 800 × 600 view, the same on every device, so a shard is as far off on a phone as
 * on a wide monitor. A distance "in screens" runs 800 units across and 600 down (`along`).
 */
export const SCREEN = { width: 800, height: 600 };

/** How far off and how likely a shard is, by its number. */
export interface ShardBand {
  /** Screens off from where the hero stands as it's laid. */
  min: number;
  max: number;
  /** Its chance in an act or tier where it can lie (1 for every shard today; the plan still rolls it). */
  chance: number;
  /** Guarded by a champion pack (shardView.ts). */
  guarded: boolean;
}

/** Shard `n`'s band (1-10). */
export function shardBand(n: number): ShardBand {
  if (n <= 1) return { min: 1.3, max: 1.7, chance: 1, guarded: false };
  if (n <= 5) return { min: 3, max: 5, chance: 1, guarded: false };
  return { min: 3, max: 5, chance: 1, guarded: true };
}

/** Where a run is: its act (0-4), difficulty and Terror tier (0 for none). The farm and Tristram have no shard. */
export interface ShardPlace {
  act: number;
  difficulty: Difficulty;
  tier: number;
}

/** The shard after `found`, or null with all ten found. */
export const nextShard = (found: number) => (found >= SHARD_COUNT ? null : Math.max(0, Math.floor(found)) + 1);

/** Whether shard `n` can lie in `place`: its act, its difficulties, or any Terror tier. */
export function shardCanLie(n: number, place: ShardPlace): boolean {
  if (n < 1 || n > SHARD_COUNT) return false;
  if (place.tier > 0) return true;
  if (n === 1) return place.act === 0;
  if (n <= 5) return place.act === n - 1;
  return place.difficulty !== 'normal';
}

/**
 * The act's seconds a shard lies from: past Act I's gentle start (field.ts), and well before its boss comes at 6:00, so
 * there's time to go and look.
 */
export const SHARD_WINDOW: readonly [number, number] = [25, 200];

/** Where and when a shard lies: `at` the act's seconds, `angle` from the hero on the screen, `screens` off. */
export interface ShardPlan {
  shard: number;
  at: number;
  angle: number;
  screens: number;
  guarded: boolean;
}

/** A 32-bit seed for a run (RunCounters.light), rolled as it starts. */
export const rollSeed = (random: () => number = simRandom) => Math.floor(random() * 2 ** 32) >>> 0;

/** Whether `value` is a seed a saved run may carry. */
export const isSeed = (value: unknown): value is number => Number.isInteger(value) && (value as number) >= 0 && (value as number) < 2 ** 32;

/** `parts` hashed into 32 bits (FNV-1a with murmur's finish over each), the same everywhere. */
function mix(...parts: number[]) {
  let h = 2166136261;
  for (const part of parts) {
    h ^= part >>> 0;
    h = Math.imul(h, 16777619);
    h ^= h >>> 13;
    h = Math.imul(h, 0x5bd1e995);
    h ^= h >>> 15;
  }
  return h >>> 0;
}

/** Numbers 0-1 from `seed` (mulberry32). */
function draws(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

/**
 * The next shard's plan in `place` for a run seeded `seed`, with `found` shards found, or null: none left, none can lie
 * here, or this act or tier didn't roll it (a band's chance under 1). Its own for each act, tier and shard, so the same run lays
 * the same shard the same way however often its act is played.
 */
export function shardPlan(seed: number, place: ShardPlace, found: number): ShardPlan | null {
  const shard = nextShard(found);
  if (shard === null || !shardCanLie(shard, place)) return null;
  const band = shardBand(shard);
  const random = draws(mix(seed, place.act, place.tier, shard, place.difficulty === 'normal' ? 0 : place.difficulty === 'nightmare' ? 1 : 2));
  if (random() >= band.chance) return null;
  const at = SHARD_WINDOW[0] + random() * (SHARD_WINDOW[1] - SHARD_WINDOW[0]);
  const angle = random() * Math.PI * 2;
  const screens = band.min + random() * (band.max - band.min);
  return { shard, at, angle, screens, guarded: band.guarded };
}

/** A plan's spot from where the hero stands (`from`): its screens off at its angle, 800 units across a screen, 600 down. */
export function along(from: { x: number; y: number }, plan: Pick<ShardPlan, 'angle' | 'screens'>) {
  return { x: from.x + SimMath.cos(plan.angle) * plan.screens * SCREEN.width, y: from.y + SimMath.sin(plan.angle) * plan.screens * SCREEN.height };
}

/** How many screens off `a` lies from `b`, as `along` counts them. */
export const screensOff = (a: { x: number; y: number }, b: { x: number; y: number }) => SimMath.hypot((a.x - b.x) / SCREEN.width, (a.y - b.y) / SCREEN.height);

/** What's said over the hero as she takes each shard (1-10), in D2's font. */
export const SHARD_LINES: readonly string[] = [
  'A shard of pale light, warm as a living thing. It hums of something vast, and broken. There are others; you can feel them, far across Sanctuary.',
  'The two shards sing to each other, faintly.',
  'Three. The light within them stirs, restless, as if it remembers a shape.',
  'Four shards. In their glow, for a moment, you glimpse a mountain crowned in fire.',
  'Half the light is gathered. It grows heavier in your hands, longing for its home.',
  "The shards whisper of Arreat, of a stone that held the world's heart.",
  'Seven. Something watches from beyond the Heavens.',
  'The light burns brighter in the dark places. It does not fear them.',
  'Nine. One shard more; the others tremble at its absence.',
  "The ten shards blaze as one. They would return to the place where the world's heart was broken.",
];

/** Shard `n`'s line (1-10). */
export const shardLine = (n: number) => SHARD_LINES[Math.min(SHARD_COUNT, Math.max(1, n)) - 1];

/** Seconds a line stays up: long enough to read it, a little more for a long one. */
export const lineSeconds = (text: string) => Math.min(12, 3 + text.length * 0.05);
