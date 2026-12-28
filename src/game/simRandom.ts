// The simulation's random numbers (HOR-1647): every draw that changes what plays (a roll, a spread, a spawn) comes from
// the generator its world owns, so the same seed and the same inputs play the same run on any machine, as lockstep
// co-op needs (docs/design/2026-10-21-online-coop.md §1.2). mulberry32, as the harness's has always been. What is only
// heard or seen draws from cosmeticRandom.ts instead, so drawing more or less never moves the run's numbers.
//
// The world's generator is seeded from the run's seed as it starts (newWorld), and again at each act's start from a hash
// of the run's seed, the act and how many times that act began (actBegan): an act's numbers are its own, whatever came
// before it. In play the run's seed is drawn fresh; under the balance harness it's --seed (tools/harness/seed.ts sets
// __d2sSeed before the game's modules load).

/** mulberry32 from `seed`, its state kept where the world can hold it. */
export class SimRandom {
  readonly seed: number;
  state: number;
  /** How many times each act began this run (actBegan). */
  readonly begun = new Map<number, number>();

  constructor(seed: number) {
    this.seed = seed >>> 0;
    this.state = this.seed;
  }

  next(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = this.state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** A number from the run's seed and `salt` alone, never drawn from the stream: a seed of the run's own (the Shattered Light's). */
  apart(salt: number): () => number {
    const other = new SimRandom(mix(this.seed ^ mix(salt >>> 0)));
    return () => other.next();
  }

  /**
   * Act `act` begins: its numbers from the run's seed, the act and how many times it began before. An online run's
   * act (HOR-7089) mixes in `given`, the act's seed the server hands out only as the act begins, in the run's seed's
   * place: what the act draws can't be known before it.
   */
  actBegan(act: number, given?: number) {
    const times = this.begun.get(act) ?? 0;
    this.begun.set(act, times + 1);
    const from = given === undefined ? this.seed : given >>> 0;
    this.state = mix(from ^ mix(Math.imul(act + 1, 0x9e3779b1) ^ mix(Math.imul(times + 1, 0x7feb352d))));
  }
}

/** murmur3's finaliser: every bit of `h` moves every bit out. */
function mix(h: number) {
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

/** The harness's --seed (seed.ts), if it set one; the harness learns the game took it. */
const fixed = (globalThis as { __d2sSeed?: number }).__d2sSeed;
(globalThis as { __d2sSeedTaken?: boolean }).__d2sSeedTaken = true;

/** A run's seed: the harness's, else a fresh one. */
export function runSeed(): number {
  return fixed !== undefined ? fixed >>> 0 : crypto.getRandomValues(new Uint32Array(1))[0];
}

/** A generator of `seed`'s own (mulberry32, as the run's): for offer rolls seeded by a server offer seed. */
export function seededRandom(seed: number): () => number {
  const r = new SimRandom(seed);
  return () => r.next();
}

// Before any world: what's drawn before the first run (a carried kit's gear, ?carry and ?replay), from a stream of its
// own, apart from the run's (HOR-515).
const ID_SALT = 0x1d5eed;
let current = new SimRandom(fixed !== undefined ? (fixed ^ 0x5bd1e995) >>> 0 : runSeed());
/** Items' save ids' own stream (idRandom): the run's seed's, apart from its numbers. */
let ids = current.apart(ID_SALT);
/** Tests' stand-in for the generator (drawWith). */
let stand: (() => number) | null = null;

/** A number in [0, 1) from the simulation's generator: Math.random's place in everything that plays. */
export function simRandom(): number {
  return stand ? stand() : current.next();
}

/** The generator simRandom draws from from now on: a new world's (Game.newWorld). */
export function useSimRandom(random: SimRandom) {
  current = random;
  ids = random.apart(ID_SALT);
}

/**
 * A number in [0, 1) for an item's save id (items.ts newId, HOR-7085): from a stream of the run's own, apart from
 * simRandom's, so an id made by the interface (a split stack, a buy, a stash move) never moves what plays.
 */
export function idRandom(): number {
  return stand ? stand() : ids();
}

/** `roll` with every simRandom draw from `draw`, then the generator as it was: an item's roll from its own seed (items.ts). */
export function drawingFrom<T>(draw: () => number, roll: () => T): T {
  const was = stand;
  stand = draw;
  try {
    return roll();
  } finally {
    stand = was;
  }
}

/** For tests: simRandom answers from `draw` (null puts the generator back), as they once stubbed Math.random. */
export function drawWith(draw: (() => number) | null) {
  stand = draw;
}
