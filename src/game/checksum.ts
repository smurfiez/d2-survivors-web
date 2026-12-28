// The world's checksum (HOR-1655, the co-op design's §1.5): an FNV-1a over the float64 bits of what the simulation
// holds, in array order, a hash a section, so two machines whose worlds part can say which system parted. It reads the
// world and never writes it, and leaves out what's only drawn or heard: sprites, textures, the bank, labels, sound.
//
// An online run's replay proves the run by it (HOR-7090), so what it leaves out is what a cheat could change unseen:
// the hero, her build and her side are hashed whole (every plain field, `plainFields`), the monsters by the fields that
// time and end them. The fuzz (tools/harness/headless/fuzz.ts) changes every field mid-run and checks the replay parts.
import type { Build } from './upgrades.ts';
import type { World } from './types.ts';
import { runIdOf } from './runIds.ts';
import { partsSum } from '../../online/src/batchCheck.ts';

/** The sections, in the order they're hashed. */
export const SECTIONS = ['clock', 'heroes', 'build', 'allies', 'systems', 'monsters', 'missiles', 'floor', 'field'] as const;
export type Section = (typeof SECTIONS)[number];
export type Checksum = Record<Section, number> & { all: number };

/** FNV-1a, fed numbers as their float64 bits and strings by their UTF-16 units. */
class Fnv {
  h = 0x811c9dc5;
  private readonly view = new DataView(new ArrayBuffer(8));
  num(v: number | boolean | undefined | null) {
    this.view.setFloat64(0, typeof v === 'number' ? v : v ? 1 : 0);
    for (let i = 0; i < 8; i++) this.h = Math.imul(this.h ^ this.view.getUint8(i), 0x01000193) >>> 0;
  }
  str(s: string | undefined | null) {
    const t = s ?? '';
    for (let i = 0; i < t.length; i++) this.h = Math.imul(this.h ^ (t.charCodeAt(i) & 0xff), 0x01000193) >>> 0;
    this.num(t.length);
  }
}

/**
 * Keys never hashed with a thing's plain fields: its drawing, its art, references to other things (each hashed where it
 * lives, or not at all), and what the harness marks it with.
 */
// And a body's dead pose (HOR-7724, types.ts Corpse `lying`, and `played`, which it sets as it takes that pose): D2's DD
// art, there only once a page has loaded it, so a browser that got it later parted from its replay at every body a
// summon's system keeps (`fallen`). Its death's time counts the same with it or without.
const SKIP = new Set(['leader', 'dressAs', 'sprite', 'sprites', 'shadow', 'container', 'view', 'look', 'anim', 'anims', 'texture', 'world', 'parent', 'target', 'owner', 'source', 'label', 'labels', 'bar', 'glow', 'light', 'def', 'kit', 'caster', 'player', 'struck', 'lying', 'played']);

/** Fields only drawn: the walk cycle's phase, a flash, the sprite's sway and facing in its art's directions (trace.ts DRAWN). */
// And a cursed monster's overlay taking its turn (HOR-5980, afflictions.ts `shown`, `showing`): played by its art's loop,
// which a page without that art never plays, so drawn alone.
// And the run and walk cycles' frame count of the mercenary and the summons (HOR-7724, merc.ts and minions.ts
// `walkFrames`): it runs only while his run art is loaded, which a browser gets later than a replay (and again each time
// his gear changes), so honest runs with a hireling parted from their replays.
// And the Druid's stun overlays over the monsters he stuns (HOR-7987, druid.ts `stunMarks`): put there only where D2's
// stun art is in, and never read by what plays (his `stunned` holds them), so a page without it parted from its replay.
const DRAWN = new Set(['animTime', 'flash', 'hitFlash', 'blink', 'bob', 'sway', 'tint', 'alpha', 'frameTime', 'direction', 'shown', 'showing', 'walkFrames', 'stunMarks']);

/**
 * Every plain number, flag and string of `value`, `depth` levels down, into `f`: its keys sorted (the order a field was
 * first set in can differ between two machines, its value can't), a nested object's or array's under its key, a Set's
 * members sorted. What a trace compares a tick (tools/replay/trace.ts `plain`), which an honest run and its replay
 * agreed on at every tick in the campaign's 132 runs (HOR-7090).
 */
export function plainFields(f: { num(v: number | boolean | undefined | null): void; str(s: string | undefined | null): void }, value: unknown, depth: number) {
  if (value === null || value === undefined) return f.num(-1);
  if (typeof value === 'number' || typeof value === 'boolean') return f.num(value);
  if (typeof value === 'string') return f.str(value);
  if (typeof value !== 'object' || depth < 0) return f.num(-2);
  if (value instanceof Set) {
    const members = [...value].map(String).sort();
    f.num(members.length);
    for (const m of members) f.str(m);
    return;
  }
  // A Map: by its keys, sorted, where they're plain; by the order its entries came in where they're things (a monster),
  // the simulation's own order on both machines.
  if (value instanceof Map) {
    const entries = [...value.entries()];
    const plainKeys = entries.every(([k]) => k === null || typeof k !== 'object');
    if (plainKeys) entries.sort(([a], [b]) => (String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0));
    f.num(entries.length);
    for (const [k, v] of entries) {
      if (plainKeys) f.str(String(k));
      if (typeof v !== 'function') plainFields(f, v, depth - 1);
    }
    return;
  }
  const proto = Object.getPrototypeOf(value);
  if (!Array.isArray(value) && proto !== Object.prototype && proto !== null) return f.num(-3);
  // An object's key set to undefined is left out, as JSON leaves it out (HOR-8454): the page's save in memory can hold one
  // the server's copy, its replay's start, never has. An array's undefined stays, as JSON's null.
  const keys = Object.keys(value as object).filter((k) => {
    const v = (value as Record<string, unknown>)[k];
    return !SKIP.has(k) && !DRAWN.has(k) && !k.startsWith('__') && typeof v !== 'function' && (v !== undefined || Array.isArray(value));
  });
  if (!Array.isArray(value)) keys.sort();
  f.num(keys.length);
  for (const k of keys) {
    f.str(k);
    plainFields(f, (value as Record<string, unknown>)[k], depth - 1);
  }
}

/**
 * State a system of the game keeps by the world rather than on it, that plays (HOR-7090): registered by its module as
 * it loads (`sumState`), each read as the checksum is taken and hashed in the 'systems' section by its name. A gear
 * skill's charges spent and procs' recharge, Bone Armor's and Cyclone Armor's pools, each class's skills' own (a
 * warcry's length, Frenzy's stacks, Holy Shield, the frozen), the buffs kept up, the curses on monsters, her blow's and
 * her block's recharge, the mercenary's AI. One read as undefined (the system never ran this run) is left out.
 */
const kept = new Map<string, (world: World) => unknown>();
export function sumState(name: string, read: (world: World) => unknown) {
  kept.set(name, read);
}
/** The systems' state as the checksum reads it (fuzz.ts holds its fields). */
export const sumStates = (world: World) => [...kept.keys()].sort().map((name) => [name, kept.get(name)!(world)] as const);

/**
 * What the checksum reads beside the world (Game.ts `worldSum`): the hero's growth and build, which her slot holds, not
 * the world, and her summons, which minions.ts and summonBodies.ts keep by the world.
 */
export interface SumBeside {
  /** Her experience, her level and the level-ups owed (heroSlot.ts). */
  growth?: { xp: number; level: number; pendingLevelUps: number; pendingChests: readonly boolean[] };
  build?: Build;
  /** Her summons: her minions (falling ones too) and the summons' bodies (minions.ts minionsOf, summonBodies.ts bodiesOf). */
  allies?: readonly unknown[];
}

/** Each section's hash of `world`, and one of them all. */
export function checksum(world: World, beside: SumBeside = {}): Checksum {
  const s = {} as Checksum;
  const run = (section: Section, fill: (f: Fnv) => void) => {
    const f = new Fnv();
    fill(f);
    s[section] = f.h;
  };
  run('clock', (f) => {
    f.num(world.time);
    f.num(world.random?.state);
    f.num(world.kills);
    f.num(world.act);
    f.num(world.actStart);
    f.num(world.gold);
  });
  run('heroes', (f) => {
    const p = world.player;
    for (const v of [p.x, p.y, p.facingX, p.facingY, p.life, p.maxLife, p.speed, p.level, p.revives, p.stillFor]) f.num(v);
    // And every other plain field of hers, two levels down (HOR-7090): her damage, her pace, her resistances, her skills'
    // levels from her gear, her action under way... A cheat that holds any of them now parts the world at the next batch,
    // where before only what it did to the monsters or her life could, and that could be undone by then (a heal).
    plainFields(f, p, 2);
    // What afflicts her (poison, chill, a curse, a monster's aura), which plays on her life and her pace.
    plainFields(f, world.afflictions, 2);
    // Energy Shield's mana (her blue globe, which takes hits for her life) and her belt, both of which play: a hero whose
    // life is put back walks onto a potion at full life and keeps it in her belt, where the honest one, hurt, drinks it
    // and is whole again; with only her life hashed the two worlds matched again, and a god-mode run met its next batch's
    // checksum (HOR-7090). -1 where she has none.
    const shield = world.shield;
    f.num(shield ? shield.mana : -1);
    f.num(shield ? shield.max : -1);
    const belt = world.belt;
    f.num(belt ? belt.rows : -1);
    for (const column of belt?.columns ?? []) {
      f.num(column.length);
      for (const potion of column) f.str(potion);
    }
  });
  // Her growth and her build (HOR-7090): her experience (whole: the game reads it against each level's whole threshold),
  // her level and the level-ups and chests owed, and every skill's level and cooldown, her passives, her attributes, her
  // trees and the level-up's rerolls, skips and banishes. -1 where the checksum isn't told them (a test's world).
  run('build', (f) => {
    const g = beside.growth;
    f.num(g ? Math.floor(g.xp) : -1);
    f.num(g ? g.level : -1);
    f.num(g ? g.pendingLevelUps : -1);
    f.num(g ? g.pendingChests.length : -1);
    const b = beside.build;
    if (!b) return f.num(-1);
    plainFields(f, { level: b.level, skills: b.skills, passives: b.passives, banished: b.banished, attributes: b.attributes, trees: b.trees, rerolls: b.rerolls, skips: b.skips, banishes: b.banishes, slots: b.slots, unspent: b.unspent, history: b.history }, 3);
  });
  // Her side (HOR-7090): her mercenary (his body, a hero's, two levels down, and whether he stands) and each of her
  // summons (a minion or a summon's body, a level down), in the order they came.
  run('allies', (f) => {
    const merc = world.merc;
    f.num(merc ? (merc.standing ? 1 : 0) : -1);
    if (merc) plainFields(f, merc.player, 2);
    const allies = beside.allies ?? [];
    f.num(allies.length);
    for (const a of allies) plainFields(f, a, 1);
  });
  run('systems', (f) => {
    for (const [name, state] of sumStates(world)) {
      if (state === undefined) continue;
      f.str(name);
      plainFields(f, state, 3);
    }
  });
  run('monsters', (f) => {
    for (const e of world.enemies) {
      f.str(e.type?.id);
      f.str(e.rank);
      f.str(e.mode);
      // Its mode's clock and frame, which time its blows; not animTime, the walk cycle's phase, drawn only (cosmeticRandom).
      for (const v of [e.x, e.y, e.life, e.maxLife, e.modeTime, e.frame, e.dead, e.retiring]) f.num(v as number);
      // And every other plain field of it, a level down (HOR-7090): its damage, its pace, its attack's recharge, its
      // resistances, the experience it gives... but not the art it's dressed as (`dressAs`, which a page whose art came
      // late picks later: an honest replay's ticks back to back parted there alone), nor its leader, hashed as itself.
      plainFields(f, e, 1);
    }
  });
  run('missiles', (f) => {
    for (const m of world.projectiles) for (const v of [m.x, m.y, m.vx, m.vy, m.life, m.dead]) f.num(v as number);
    for (const m of world.hostiles) for (const v of [m.x, m.y, m.vx, m.vy, m.life, m.dead]) f.num(v as number);
    for (const z of world.zones) for (const v of [z.x, z.y, z.radius, z.life, z.dead]) f.num(v as number);
    f.num(world.timers.length);
  });
  run('floor', (f) => {
    for (const k of world.pickups) {
      f.str(k.kind);
      for (const v of [k.x, k.y, k.value, k.dead]) f.num(v as number);
      if (k.item) f.num(runIdOf(world, k.item) ?? 0);
    }
  });
  run('field', (f) => {
    f.num(world.enemies.length);
    f.num(world.corpses.length);
    f.num(world.view.halfW);
    f.num(world.view.halfH);
  });
  // The sections' hashes hashed again (batchCheck.ts partsSum, the server's too): a batch's parts are kept only where
  // they come to its `sum` (HOR-8070).
  s.all = partsSum(SECTIONS.map((section) => s[section]));
  return s;
}

/** Each section's hash in SECTIONS order: a batch's parts (online/src/batchCheck.ts, HOR-8070). */
export const partsOf = (sum: Checksum) => SECTIONS.map((section) => sum[section] >>> 0);

/** The sections where `a` and `b` part. */
export const parted = (a: Checksum, b: Checksum) => SECTIONS.filter((section) => a[section] !== b[section]);

/**
 * The last seconds of a machine's checksums (?coopdebug, HOR-1657): kept a tick each, KEPT of them, so when a party's
 * worlds part the first tick and system that parted can be named from both sides' logs.
 */
export class HashLog {
  static readonly KEPT = 300;
  private readonly sums = new Map<number, Checksum>();

  add(tick: number, sum: Checksum) {
    this.sums.set(tick, sum);
    this.sums.delete(tick - HashLog.KEPT);
  }

  get(tick: number) {
    return this.sums.get(tick) ?? null;
  }

  /** The first tick both logs hold where they part, and the sections that did; null where they never do. */
  firstParted(other: HashLog): { tick: number; sections: Section[] } | null {
    const ticks = [...this.sums.keys()].filter((t) => other.sums.has(t)).sort((a, b) => a - b);
    for (const tick of ticks) {
      const sections = parted(this.sums.get(tick)!, other.sums.get(tick)!);
      if (sections.length) return { tick, sections };
    }
    return null;
  }
}
