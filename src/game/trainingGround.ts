// The training ground (HOR-3185, the owner's design of 25 and 29 Oct): a waypoint start from the camp, for a hero with
// the Terror tiers open, into the Arreat Summit with target dummies that never move or attack, to measure what her
// build deals. Not a run: no experience, drops, chests, deaths, saves or leaderboard. The hero comes as she stands (her
// saved run's build, else her bank's), the dummies as monsters of her open Terror tier.
//
// The dummies stand at fixed spots in front of where she arrives, the same every visit, so one measurement compares to
// the next. Each has the life of a monster of that tier; slain, it leaves its corpse (for Corpse Explosion, Revive,
// Raise Skeleton) and stands up again DUMMY_RISE later, so what a kill sets off counts. The meter counts only the life
// a hit took (damageMeter.ts meterDealt), never the overkill.
//
// Larzuk stands beside her: his menu sets how many dummies (1, 5, 10, 20, 50, or one with an act boss's rank) and what
// they are, whether they can be killed and their Terror tier (HOR-8670), resets the meter, opens his window (the stash
// and her gear, as by an act's portal), and takes her back. Pure but for `updateTraining`, which spawns; Game.ts and
// stage.ts run it.
//
// Unkillable dummies (HOR-8670, a suggestion on Discord, to measure damage) never fall: a hit that would take a
// dummy's last life fills it again, what the hit took past it carried over, and the meter counts every
// hit whole (combat.ts undyingLife, damageMeter.ts meterDealt), so its number is the build's damage over a fight as long as she likes. Their
// life still runs down, so what goes by a share of it (Crushing Blow, Static Field) reads as against a real monster.
// No corpse and no kill: Corpse Explosion and what a kill sets off are read with dummies that fall.
//
// The dummies' Terror tier (HOR-8670) is the world's (World.terror), so they stand as that tier's monsters do: its
// monster level, life, defense and resistances. Her own damage and defense are the same at every tier (the owner's
// rule of 2 Nov, HOR-5902); only her mercenary's and summons' life take the tier's climb, and nothing here attacks.
import { SimMath } from './simMath.ts';
import { ACTS } from './acts/index.ts';
import { spawnEnemy } from './enemies.ts';
import { tierRun } from './terror.ts';
import type { Enemy, World } from './types.ts';

/** How many dummies stand: a count, or one with an act boss's rank (the tier's boss level, an act boss's life). */
export type DummyCount = 1 | 5 | 10 | 20 | 50 | 'boss';

/** The counts Larzuk's menu steps through, in its order. */
export const DUMMY_COUNTS: readonly DummyCount[] = [1, 5, 10, 20, 50, 'boss'];

/** What a visit opens with. */
export const FIRST_COUNT: DummyCount = 10;

/**
 * What the dummies can be, by monstats Id: the Hell Bovine first, immune to nothing in Hell (50% to all but magic and
 * poison's 33%), then an Act V kind immune to each element in turn, so a build can measure itself against what stops
 * it: the Death Mauler's lightning, the Rot Walker's cold, the Moon Lord's fire, the Putrid Defiler's poison, and the
 * Death Berserker's physical (HOR-6682: immune to it alone in Hell, 25% to fire, cold and lightning).
 */
export const DUMMY_KINDS = ['hellbovine', 'deathmauler1', 'reanimatedhorde1', 'bloodlord1', 'putriddefiler1', 'deathmauler4'] as const;
export type DummyKind = (typeof DUMMY_KINDS)[number];

/** Seconds a slain dummy lies before it stands up again where it stood. */
export const DUMMY_RISE = 1;

/** The act the training ground is in (0-based): Act V's, the Arreat Summit's. */
export const TRAINING_ACT = 4;

/** The act boss whose life a boss dummy has (Act V's: Baal). */
const TRAINING_BOSS = ACTS[4].boss;

/** Its D2 area (terrain.ts): its floor, scenery and ambience. */
export const TRAINING_AREA = 'Arreat Summit';

/** World units from where she arrives to the nearest dummies (about 7 subtiles), and between two of them. */
export const DUMMY_DISTANCE = 160;
export const DUMMY_SPACING = 28;

/**
 * Where Larzuk stands from where she arrives (HOR-3185): behind her, out of a walk-up's reach (smith.ts SMITH_REACH), so
 * his menu opens only when she walks up to him or calls on him.
 */
export const TRAINER_SPOT = { x: -100, y: 60 };

/** What the Esc menu says it leaves (Game.ts saveNote): no run, so nothing to save. */
export const TRAINING_EXIT_NOTE = 'Back to the camp. Your gear stays as you left it; nothing else here is kept.';

/** Larzuk's menu's row for unkillable dummies (HOR-8670), on and off, and what each means under it. */
export const UNKILLABLE_ON = 'Unkillable: Yes';
export const UNKILLABLE_OFF = 'Unkillable: No';
export const UNKILLABLE_NOTE = { on: 'Their life never runs out', off: 'They fall and stand up again' } as const;

/** A count as Larzuk's menu names it: "10", "A boss". */
export const countName = (count: DummyCount) => (count === 'boss' ? 'A boss' : String(count));

const ELEMENT_NAMES: Record<string, string> = { physical: 'Physical', magic: 'Magic', fire: 'Fire', lightning: 'Lightning', cold: 'Cold', poison: 'Poison' };

/** What a kind is immune to, under its name on Larzuk's menu: "Immune to nothing", "Immune to Fire and Cold". */
export function immuneLine(immune: readonly string[]): string {
  const names = immune.map((element) => ELEMENT_NAMES[element] ?? element);
  if (!names.length) return 'Immune to nothing';
  return `Immune to ${names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`}`;
}

/**
 * The Terror tiers Larzuk's menu steps through (HOR-8670), her open tier among them: tier 1 and the depths players
 * reach, past her own too, so a build can be read against the tier she means to climb to.
 */
export const TRAINING_TIERS: readonly number[] = [1, 10, 25, 50, 75, 100, 125, 150, 200, 250, 300, 400, 500, 600, 800, 1000];

/** The tiers the menu steps through for a hero whose open tier is `open`: TRAINING_TIERS and hers, in order. */
export const trainingTiers = (open: number): number[] => [...new Set([...TRAINING_TIERS, open])].sort((a, b) => a - b);

/** The training ground under way (World.training). */
export interface Training {
  count: DummyCount;
  kind: DummyKind;
  /** Unkillable (HOR-8670): its dummies never fall, and the meter counts every hit whole. */
  undying: boolean;
  /** The hero's open Terror tier, the one a visit starts at, among the tiers the menu steps through (HOR-8670). */
  open: number;
  /** Where she arrived, which the dummies' spots go by. */
  origin: { x: number; y: number };
  slots: DummySlot[];
}

interface DummySlot {
  x: number;
  y: number;
  dummy: Enemy | null;
  /** The world time it fell, while it lies slain. */
  fellAt: number | null;
}

/**
 * A visit's start: `count` dummies of `kind` round `origin`, none standing yet (updateTraining raises them), at her
 * open tier `open`; they fall and stand up again till Larzuk's menu makes them unkillable.
 */
export function newTraining(origin: { x: number; y: number }, open = 1, count: DummyCount = FIRST_COUNT, kind: DummyKind = DUMMY_KINDS[0]): Training {
  return { count, kind, undying: false, open, origin: { ...origin }, slots: dummySpots(count, origin).map((p) => ({ ...p, dummy: null, fellAt: null })) };
}

/** How many stand for `count`: the boss's one. */
export const dummyCount = (count: DummyCount) => (count === 'boss' ? 1 : count);

/**
 * Where `count` dummies stand: a disc of them east of `origin`, filled from its middle out (Vogel's spiral, DUMMY_SPACING
 * apart), its near edge DUMMY_DISTANCE from her, so 1 stands alone and 50 make a tight crowd for area skills, every
 * count as far off. Fixed: the same spots every visit.
 */
export function dummySpots(count: DummyCount, origin: { x: number; y: number }): { x: number; y: number }[] {
  const n = dummyCount(count);
  const turn = Math.PI * (3 - Math.sqrt(5));
  const radius = (i: number) => (n === 1 ? 0 : DUMMY_SPACING * Math.sqrt(i + 0.5));
  const middle = origin.x + DUMMY_DISTANCE + radius(n - 1);
  return Array.from({ length: n }, (_, i) => ({ x: middle + radius(i) * SimMath.cos(i * turn), y: origin.y + radius(i) * SimMath.sin(i * turn) }));
}

/** The next in a list after `current`, round to the first. */
export const nextOf = <T>(list: readonly T[], current: T): T => list[(list.indexOf(current) + 1) % list.length];

/**
 * Each frame (stage.ts Director.update): a dummy slain lies DUMMY_RISE, then stands up again at its spot; one not yet up
 * (a visit's start, a new count or kind) stands up now.
 */
export function updateTraining(world: World, training: Training) {
  for (const slot of training.slots) {
    const dummy = slot.dummy;
    if (dummy && !dummy.dead) continue;
    if (dummy && slot.fellAt === null) slot.fellAt = world.time;
    if (dummy && world.time - slot.fellAt! < DUMMY_RISE) continue;
    slot.dummy = raiseDummy(world, training, slot);
    slot.fellAt = null;
  }
}

/** Takes the dummies away at once, leaving nothing (a new count or kind, or leaving): no corpse, no kill. */
export function clearDummies(training: Training) {
  for (const slot of training.slots) {
    const dummy = slot.dummy;
    if (dummy && !dummy.dead) {
      dummy.dead = true;
      dummy.sprite.destroy();
    }
  }
  training.slots = [];
}

/** A new count or kind, or unkillable or not (HOR-8670): the old ones go, the new ones stand up on the next frame. */
export function setDummies(training: Training, count: DummyCount, kind: DummyKind, undying = training.undying) {
  clearDummies(training);
  training.count = count;
  training.kind = kind;
  training.undying = undying;
  training.slots = dummySpots(count, training.origin).map((p) => ({ ...p, dummy: null, fellAt: null }));
}

/**
 * The dummies' Terror tier (HOR-8670): the world's tier is `tier`'s, with none of a tier's affixes, as the visit's own
 * start makes it, and new dummies stand up as its monsters.
 */
export function setTrainingTier(world: World, training: Training, tier: number) {
  world.terror = tierRun(tier, [], false, false);
  setDummies(training, training.count, training.kind);
}

/** The dummies' tier now: the world's. */
export const trainingTier = (world: Pick<World, 'terror'>, training: Training) => world.terror?.tier ?? training.open;

function raiseDummy(world: World, training: Training, slot: { x: number; y: number }): Enemy {
  const boss = training.count === 'boss';
  // The boss's at the tier's boss level with Baal's life there, as the act's own boss stands (stage.ts), so what goes
  // by a share of its life (Crushing Blow) reads as against him.
  const e = spawnEnemy(world, training.kind, slot.x, slot.y, boss ? { rank: 'actBoss', sizedAs: TRAINING_BOSS.monster } : {});
  if (boss) e.life = e.maxLife *= TRAINING_BOSS.life ?? 1;
  // Summoned: its kill leaves no experience, chest, gold or gear (combat.ts kill), but its corpse and its kill's own
  // effects (life and mana after each kill, procs on a kill) as any.
  e.summoned = true;
  e.dummy = true;
  if (training.undying) e.undying = true;
  return e;
}
