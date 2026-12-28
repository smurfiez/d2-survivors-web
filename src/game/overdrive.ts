/**
 * Mana as overdrive (HOR-570, behind ?mana; the design is docs/design/2026-10-18-mana.md, option b): every skill always
 * casts at its base recharge, for free. Faster Cast Rate past base costs mana: each cast pays its D2 mana cost
 * (manaCosts.ts) for the share of the cast the speed bought, so a skill cast in 0.8 of its base recharge pays a fifth.
 * Faster Cast Rate is gear's (its mana lines' too) and the shared passive's (Player.fcrSpeed); a class's own hastes
 * (Warmth's recharge, Fanaticism, Burst of Speed, the Druid's sun) stay free, as D2's speed skills and auras cost no
 * mana a cast. Meditation's is the pool's (paladin.ts, HOR-1151), as its mana recovery is what pays for it.
 * The pool is D2's maximum mana (mana.ts maxMana) and refills from D2's regeneration (its whole pool in 120 seconds,
 * raised by Regenerate Mana, Warmth and Meditation), Mana Stolen Per Hit (strikes.ts) and Mana After Each Kill (combat.ts).
 * Without the flag those three refill Energy Shield's pool instead (classes/sorceress.ts refillShield, HOR-4932).
 *
 * As the pool runs low the speed it pays for eases back towards base (`THROTTLE`): below that share of the pool, the
 * Faster Cast Rate applied shrinks with it, so the casts cost less and the pool settles where what comes in pays for
 * what goes out. It never goes below base. With the flag off nothing here runs and World.mana stays unset.
 *
 * Only the skills' recharge (skills.ts updateSkills) pays and slows: the swings and animations that read castSpeed
 * inside a cast keep the speed as it is, as D2's Attack and a summon's blows cost no mana.
 */
import { castShare } from './fcr.ts';
import { d2Level } from './gearHooks.ts';
import { skillMana } from './manaCosts.ts';
import type { World } from './types.ts';

/**
 * The scales the tuning set (HOR-570, docs/balance/2026-10-18-overdrive-mana.md): what a cast pays of its D2 cost, how
 * fast the pool refills against D2's, and the share of the pool below which the speed eases back. Here up to eight
 * skills cast together, each far more often than D2's one: at base speed they'd cost some 70 of D2's mana a second,
 * against D2's 1-2 of regeneration. A hundredth of it lets the measured median kit hold its Faster Cast Rate in
 * fights (98% or more in every act), and drains a pool with +60% more of it and no mana behind it.
 */
export const OVERDRIVE = { costScale: 0.01, regenScale: 1, throttle: 0.1 };

/** charstats.txt ManaRegen (every class): seconds for D2's regeneration to fill the whole pool. */
export const MANA_REGEN = 120;
/** skills.txt Warmth: manarecoverybonus ln12, 30 + 12 a level. */
export const WARMTH_REGEN = (d2: number) => (d2 > 0 ? 30 + 12 * (d2 - 1) : 0);
export const WARMTH_LEVELS = 5;
/**
 * skills.txt Meditation (HOR-1151): manarecoverybonus ln34, 300 + 25 a level (Param3, Param4), at the D2 level of its 5:
 * 375% at its first level, 775% at its fifth. Its Faster Cast Rate is paladin.ts's; this is what refills the pool.
 */
export const MEDITATION_REGEN = (level: number) => (level > 0 ? 300 + 25 * (d2Level(level, WARMTH_LEVELS) - 1) : 0);

/** What the pool's refill comes from, as Game sets it from the gear, her level and Energy (heroMana) each frame. */
export interface ManaFuel {
  /** D2's maximum mana (mana.ts maxMana). */
  max: number;
  /** Regenerate Mana, in percent (gear's manarecoverybonus). */
  regen: number;
  /** Mana Stolen Per Hit, in percent. */
  leech: number;
  /** Mana After Each Kill. */
  afterKill: number;
}

/** What the pool did since the harness last read it (tools/harness/driver.ts, a minute at a time). */
export interface OverdriveTally {
  /** Seconds in a fight: one of her skills at work (skills.ts skillsAtWork). */
  fight: number;
  /** Of them, at the full Faster Cast Rate; and with the pool dry (under 1%). */
  full: number;
  dry: number;
  /** Faster Cast Rate, in percent, times the fight's seconds: what she has, and what was applied. */
  nominal: number;
  effective: number;
  /** Mana spent on casts, and what came back from each source. */
  spent: number;
  regen: number;
  leech: number;
  kills: number;
}

export interface Overdrive extends ManaFuel {
  /** The mana in the pool. */
  mana: number;
  tally: OverdriveTally;
  /** Until its first frame: the pool fills to the maximum that frame sets (her carried gear, a harness kit). */
  fresh?: boolean;
  /**
   * The balance harness's kits (tools/harness/headless/run.ts --kit): mana fuel on top of the gear's, and whether the
   * gear's own counts (an all-speed build with no mana gear). Unset in play.
   */
  kit?: { gear: boolean; extra: { mana: number; percent: number; regen: number; leech: number; afterKill: number } };
}

/** The harness's kits (config.ts ?manakit): the Faster Cast Rate both add, in percent, and the stacked kit's fuel. */
export const MANA_KIT_FCR = 60;
export const MANA_KIT_STACKED = { mana: 150, percent: 30, regen: 50, leech: 6, afterKill: 5 };

export const newTally = (): OverdriveTally => ({ fight: 0, full: 0, dry: 0, nominal: 0, effective: 0, spent: 0, regen: 0, leech: 0, kills: 0 });

/** A full pool of `max`, with the harness's `kit` (config.ts ?manakit) if any. */
export function newOverdrive(max: number, kit: 'fcr' | 'stacked' | null = null): Overdrive {
  const o: Overdrive = { mana: max, max, regen: 0, leech: 0, afterKill: 0, tally: newTally(), fresh: true };
  if (kit === 'fcr') o.kit = { gear: false, extra: { mana: 0, percent: 0, regen: 0, leech: 0, afterKill: 0 } };
  if (kit === 'stacked') o.kit = { gear: true, extra: { ...MANA_KIT_STACKED } };
  return o;
}

/** How much of the speed past base the pool pays for now: all of it above THROTTLE, easing to none as it empties. */
function drive(o: Overdrive) {
  if (o.max <= 0) return 0;
  return Math.min(1, o.mana / (o.max * OVERDRIVE.throttle));
}

/** Her Faster Cast Rate's share of her cast speed (Player.fcrSpeed): what the pool pays for. */
const paidSpeed = (world: World) => Math.min(1, world.player.fcrSpeed ?? 1);

/** The Faster Cast Rate's share of her cast speed the pool lets her have: hers, eased back towards none, never past it. */
function appliedFcr(world: World) {
  const f = paidSpeed(world);
  const o = world.mana;
  if (!o || f >= 1) return f;
  return 1 - (1 - f) * drive(o);
}

/**
 * The cast speed (a recharge's multiplier) the pool lets her cast at: her class's own hastes, free, times the Faster
 * Cast Rate it pays for.
 */
export function appliedCastSpeed(world: World): number {
  const c = world.player.castSpeed;
  if (!world.mana) return castShare(world.player);
  const f = paidSpeed(world);
  // A full drive is her own speed to the bit, as with the flag off; never past D2's cap either way (fcr.ts castShare).
  return castShare({ castSpeed: f >= 1 || drive(world.mana) >= 1 ? c : (c / f) * appliedFcr(world), castBase: world.player.castBase, cls: world.player.cls });
}

/** Faster Cast Rate, in percent, of a recharge multiplier (0.8 is +25%). */
const fcrOf = (castSpeed: number) => (castSpeed < 1 ? (1 / castSpeed - 1) * 100 : 0);

/**
 * A skill's cast with the pool on: its recharge at the speed the pool pays for, its share of the skill's D2 mana cost
 * (at `level` of `maxLevel`, as D2's points) taken from the pool. Returns the recharge.
 */
export function overdriveCast(world: World, id: string, level: number, maxLevel: number, recharge: number): number {
  const o = world.mana!;
  const cost = skillMana(id, Math.max(1, d2Level(level, maxLevel))) * (1 - appliedFcr(world)) * OVERDRIVE.costScale;
  const speed = appliedCastSpeed(world);
  const paid = Math.min(o.mana, cost);
  o.mana -= paid;
  o.tally.spent += paid;
  return recharge * speed;
}

/**
 * Mana Stolen Per Hit and Mana After Each Kill for the pool they refill now: ?mana's own (World.mana), else Energy
 * Shield's (World.shield) from the hero's gear (Player.manaFuel, HOR-4932), as D2's leech and kills refill the mana its
 * shield spends. Undefined with neither, and for a mercenary's blows (world.player is him while he acts), which have none.
 */
export function manaFuel(world: World): { leech: number; afterKill: number } | undefined {
  return world.mana ?? (world.shield && world.player.manaFuel);
}

/** Mana into the pool from `source`, up to its maximum: ?mana's, else Energy Shield's (HOR-4932). */
export function gainMana(world: World, amount: number, source: 'leech' | 'kills') {
  const o = world.mana ?? world.shield;
  if (!o || amount <= 0) return;
  const gained = Math.min(amount, o.max - o.mana);
  if (gained <= 0) return;
  o.mana += gained;
  if (world.mana) world.mana.tally[source] += gained;
}

/**
 * A frame of the pool: its fuel from the hero now (`fuel`, with the harness's kit on top), D2's regeneration with
 * Warmth at `warmth` (its level here, of 5), and the tally of the fight.
 */
export function stepOverdrive(world: World, dt: number, fuel: ManaFuel & { percent: number; base: number }, warmth: number, fighting: boolean) {
  const o = world.mana!;
  const kit = o.kit;
  const gear = !kit || kit.gear;
  const extra = kit?.extra;
  // Without the gear's mana (a kit's), the pool is what her level and Energy give: fuel.base.
  const own = gear ? fuel.max : fuel.base;
  o.max = extra ? Math.floor((own + extra.mana) * (1 + extra.percent / 100)) : own;
  o.regen = (gear ? fuel.regen : 0) + (extra?.regen ?? 0);
  o.leech = (gear ? fuel.leech : 0) + (extra?.leech ?? 0);
  o.afterKill = (gear ? fuel.afterKill : 0) + (extra?.afterKill ?? 0);
  o.mana = o.fresh ? o.max : Math.min(o.mana, o.max);
  o.fresh = false;
  const bonus = o.regen + WARMTH_REGEN(d2Level(warmth, WARMTH_LEVELS)) + MEDITATION_REGEN(world.player.passiveLevels?.meditation ?? 0);
  const regen = Math.min(o.max - o.mana, ((o.max / MANA_REGEN) * (1 + bonus / 100) * OVERDRIVE.regenScale) * dt);
  if (regen > 0) {
    o.mana += regen;
    o.tally.regen += regen;
  }
  if (!fighting) return;
  const t = o.tally;
  t.fight += dt;
  const nominal = fcrOf(paidSpeed(world));
  const effective = fcrOf(appliedFcr(world));
  t.nominal += nominal * dt;
  t.effective += effective * dt;
  if (effective >= nominal - 1e-9) t.full += dt;
  if (o.mana < o.max * 0.01) t.dry += dt;
}
