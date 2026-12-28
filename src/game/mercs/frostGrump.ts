// The Frost Grump (HOR-9101, docs/design/2026-12-04-christmas-merc.md): the Christmas event's hireling, a green, grumpy
// winter beast of ours on D2's Frozen Horror. Kashya hires him only while the event runs; a class that hires him keeps
// him for good (hire.ts EVENT_ONLY). A cold brawler: melee, chilling and freezing what he fights, his breath clearing
// what crowds the hero.
//
//  - His rows are ours (D2 has no such hireling), between the Desert Mercenary's and the Barbarian's: less life than the
//    Barbarian, more than the Desert Mercenary, and a cold resistance of his own (§4). He joins at 15, as the Iron Wolf.
//  - His body is the Druid's for skills (§2): Arctic Blast is the Druid's own, cast from him. Maul and Shock Wave are a
//    werebear's here, and Hurricane and Cyclone Armor the Druid's own storm and armour: his are his own blows, storm and
//    winds, as the Barbarian's Bash and Stun are his (classes/barbarian.ts hirelingBlows). Heart of Wolverine, in Feral
//    Rage's place (the owner, 4 Dec), is the spirit's boon on the hero, his multiplier pick as the others' (§3.2).
//  - His look is the Frozen Horror's from the monsters' sheets (sprites/monsters/frozenhorror1.json): idle, its walk as
//    his run, its claw as his attack, its breath as his cast, its death. Drawn at GRUMP_SIZE in GRUMP_TINT's green.
//  - Axes and maces, one- or two-handed, any helm and the Druid's pelts, no shield (mercGear.ts). A second one-handed
//    axe, mace or club in his left hand (HOR-9179, the owner, 7 Dec): his blows go right, left, right, as D2's attack
//    with a weapon in each hand does, each with its own weapon's damage and its other damage-related stats (HOR-4644).
import { LIFE_PER_HP } from '../bestiary.ts';
import { freeze } from '../afflictions.ts';
import { attackPower, enemiesWithin, leftHand, power } from '../combat.ts';
import { d2Url } from '../d2url.ts';
import { schedule, spawnMissile } from '../effects.ts';
import { missileDirection } from '../missiles.ts';
import { SimMath } from '../simMath.ts';
import { simRandom } from '../simRandom.ts';
import { loadSounds } from '../audio.ts';
import { SKILLS } from '../skills.ts';
import { loadPackedAnim, type AnimSet } from '../sprites.ts';
import { asLeftHand, strike } from '../strikes.ts';
import { REQ_LEVELS } from '../classes/reqLevels.ts';
import { gearSpiritBoon } from '../classes/druid.ts';
import { heroWolverine, lendWolverine } from '../summonAuras.ts';
import { strikeStats } from '../strikes.ts';
import type { PackedSheet } from '../catalog.ts';
import { defineMerc, row, type MercCaster, type MercSkill } from '../mercKinds.ts';
import { FROST_GRUMP_ROWS, GRUMP_LOOK, GRUMP_TINT } from './frostGrumpInfo.ts';

export { GRUMP_LOOK, GRUMP_TINT };
import type { MercType } from '../hire.ts';
import type { Enemy, Player, World } from '../types.ts';

/**
 * The knob his own blows go through (§3.2's MERC_POWER), as the Barbarian's (8): his claws are his row's damage through
 * his Strength. The ladder sets it so he adds about the same share to a build as the other four (§4).
 */
export const FROST_GRUMP_POWER = 8;

/** His breath's knob: Arctic Blast is the Druid's spell from him, as the Iron Wolf's spells go through his 50. */
export const ARCTIC_POWER = 50;

/** The Frozen Horror's monsounds.txt row, as the monsters' audio keys have it (`mon.frozenhorror.hit`). */
const GRUMP_SOUND = 'mon.frozenhorror';
/** His size: about 0.8 of a Frozen Horror's, so he doesn't hide the horde round the hero, still bigger than her (§2). */
export const GRUMP_SIZE = 0.8;

const D2_FPS = 25;
/** His claw's swing and his breath, in seconds: a large monster's (the engine lands each halfway). */
const SWING = 16 / D2_FPS;
const BREATH = 20 / D2_FPS;

/** Maul (§3): each of his blows a charge more on the next, MAUL_MOST at most, each MAUL_CHARGE more; full charges freeze. */
export const MAUL_MOST = 6;
export const MAUL_CHARGE = 0.2;
const MAUL_TIME = 3;
const MAUL_FREEZE = 1;

/** Shock Wave (§3): every SHOCK_EVERY-th blow a stomp, freezing every monster within SHOCK_RADIUS, carrying his Maul blow. */
const SHOCK_EVERY = 3;
export const SHOCK_RADIUS = 150;
const SHOCK_FREEZE = 1.5;

/** Hurricane (§3): a storm round him for STORM_TIME, a gust every STORM_TICK on everything within STORM_RADIUS. */
export const STORM_TIME = 8;
const STORM_TICK = 0.4;
export const STORM_RADIUS = 130;
/** A gust: this share of his own blow, as cold, chilling. */
const STORM_GUST = 0.3;
const STORM_CHILL = 1.2;
const STORM_PIECES = ['hurricaneswoosh', 'hurricanerock', 'hurricanetree'];
/** Storm pieces a second round him, and how fast they circle. */
const STORM_SWIRL = 12;
const STORM_SPIN = 160;

/**
 * Heart of Wolverine (HOR-9101, the owner, 4 Dec: in Feral Rage's place, as the ladder found his own damage alone far
 * behind the four's multiplier picks): the Druid's spirit's boon laid on the hero while he stands, as the Iron Wolf lays
 * his Enchant. D2's +damage% (skills.txt 20, +7 a level) goes into her weapon blows' pool with Might's and gear's
 * Enhanced Damage (combat.ts physicalPool, Player.blowDamage, where a Druid's own spirit's goes), and on her summons'
 * physical hits (summonAuras.ts summonWolverine); its +Attack Rating (25, +7) as critical strike chance, as gear's
 * spirit gives any class (classes/druid.ts gearSpiritBoon). Her spells take none, as in D2. WOLVERINE_SHARE is its knob,
 * the share of D2's boon he lays (§3.2, as the Rogue's SIGHT_SHARE), set on the ladder.
 */
export const WOLVERINE_SHARE = 1;
/** Items' Attack Rating as critical strike chance (items.ts CRIT_PER_ATTACK_RATING: Blessed Aim's 75% for 6%). */
const CRIT_PER_ATTACK_RATING = 0.06 / 75;

/** Cyclone Armor (§3): fire, cold and lightning resistance on him, by his D2 level of it, CYCLONE_MOST at most. */
const CYCLONE_BASE = 10;
const CYCLONE_PER_LEVEL = 2;
export const CYCLONE_MOST = 40;
/** His own cold resistance above his row's (§4: about 60% at 15, the cap by 45). */
export const OWN_COLD = 25;

/** His blows' state: Maul's charges, Shock Wave's count, his storm. */
interface Grump {
  charges: number;
  chargedUntil: number;
  blows: number;
  storm: { until: number; tick: number; swirl: number } | null;
}
const grumps = new WeakMap<Player, Grump>();
function grumpOf(player: Player): Grump {
  let g = grumps.get(player);
  if (!g) grumps.set(player, (g = { charges: 0, chargedUntil: 0, blows: 0, storm: null }));
  return g;
}

/** His claw's blow: his own damage in D2's points, at LIFE_PER_HP as the hero's Attack, before his power. */
const ownBlow = (merc: MercCaster) => ((merc.stats.damage[0] + merc.stats.damage[1]) / 2) * LIFE_PER_HP;

/**
 * His blow on `target`, with Maul's charges and Shock Wave's stomp where they're his picks. With a weapon in each hand
 * (HOR-9179) every second blow is his left's: its weapon's damage (combat.ts leftHand) and its other damage-related
 * stats (strikes.ts asLeftHand), as a hero's left-hand blow. A stomp carries the damage of the blow that set it off.
 */
function claw(world: World, merc: MercCaster, target: Enemy, source: string) {
  const g = grumpOf(merc.player);
  const maul = merc.picks.includes('maul') || merc.picks.includes('shockWave');
  if (world.time > g.chargedUntil) g.charges = 0;
  world.element = 'physical';
  world.source = source;
  world.synergy = FROST_GRUMP_POWER;
  const left = !!merc.player.leftHand && g.blows % 2 === 1;
  const damage = ownBlow(merc) * attackPower(world, 'physical') * (maul ? 1 + MAUL_CHARGE * g.charges : 1) * (left ? leftHand(world) : 1);
  const shock = merc.picks.includes('shockWave') && (g.blows + 1) % SHOCK_EVERY === 0;
  g.blows++;
  if (left) asLeftHand(world, () => strike(world, target, damage, 0, false, true));
  else strike(world, target, damage, 0, false, true);
  if (maul && !target.dead && g.charges >= MAUL_MOST) freeze(world, target, MAUL_FREEZE);
  if (maul) {
    g.charges = Math.min(MAUL_MOST, g.charges + 1);
    g.chargedUntil = world.time + MAUL_TIME;
  }
  if (shock) stomp(world, merc, damage);
}

/** Shock Wave's stomp: D2's shockwave rippling out, his blow on everything within SHOCK_RADIUS as it reaches it, frozen. */
function stomp(world: World, merc: MercCaster, damage: number) {
  const { x, y } = merc.player;
  const anim = world.art.missiles.shockwave;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const dx = SimMath.cos(a);
    const dy = SimMath.sin(a) * 0.5;
    if (anim) spawnMissile(world, 'shockwave', x, y, { direction: missileDirection(dx, dy, anim.directions), vx: dx * 260, vy: dy * 260 });
  }
  for (const e of enemiesWithin(world, x, y, SHOCK_RADIUS)) {
    schedule(world, SimMath.hypot(e.x - x, e.y - y) / 300, () => {
      if (e.dead) return;
      world.element = 'physical';
      world.source = 'merc.shockWave';
      world.synergy = FROST_GRUMP_POWER;
      strike(world, e, damage);
      freeze(world, e, SHOCK_FREEZE);
    });
  }
}

/** His storm while it lasts (Hurricane, his upkeep): its pieces swirling round him, a gust on what's in it each tick. */
function storm(world: World, merc: MercCaster, standing: boolean, dt: number) {
  const g = grumpOf(merc.player);
  const s = g.storm;
  if (!s) return;
  if (!standing || world.time >= s.until) {
    g.storm = null;
    return;
  }
  const { x, y } = merc.player;
  s.swirl -= dt;
  while (s.swirl <= 0) {
    s.swirl += 1 / STORM_SWIRL;
    const a = simRandom() * Math.PI * 2;
    const r = STORM_RADIUS * (0.4 + 0.6 * simRandom());
    const piece = STORM_PIECES[Math.floor(simRandom() * STORM_PIECES.length)];
    spawnMissile(world, piece, x + SimMath.cos(a) * r, y + SimMath.sin(a) * r * 0.5, { duration: 0.8, orbit: { x, y, speed: STORM_SPIN, lift: simRandom() * 60 } });
  }
  s.tick -= dt;
  if (s.tick > 0) return;
  s.tick = STORM_TICK;
  world.element = 'cold';
  world.source = 'merc.hurricane';
  world.synergy = FROST_GRUMP_POWER;
  const gust = ownBlow(merc) * power(world, 'cold') * STORM_GUST;
  for (const e of enemiesWithin(world, x, y, STORM_RADIUS)) strike(world, e, gust, STORM_CHILL);
}

/** His level here of pick `id`'s D2 level on its curve. */
function d2LevelOf(merc: Pick<MercCaster, 'stats'>, curve: string) {
  return merc.stats.skills.find((s) => s.id === curve)?.d2Level ?? 1;
}

/**
 * Heart of Wolverine's boon at D2 level `d2`, WOLVERINE_SHARE of D2's: the +% damage on the hero's blows and her summons'
 * physical hits, and the critical strike chance its Attack Rating gives.
 */
export function wolverineBoon(d2: number) {
  const spirit = gearSpiritBoon('heartOfWolverine', Math.max(1, d2));
  return { damage: spirit.damage * WOLVERINE_SHARE, crit: 100 * spirit.rating * CRIT_PER_ATTACK_RATING * WOLVERINE_SHARE };
}

/** His Heart of Wolverine's D2 level now: Maul's curve (Feral Rage's before it) and his gear's +to All Skills; 0 till it's open. */
function wolverineLevel(merc: Pick<MercCaster, 'picks' | 'stats' | 'player'>) {
  if (!merc.picks.includes('heartOfWolverine') || merc.stats.level < REQ_LEVELS.heartOfWolverine) return 0;
  return d2LevelOf(merc, 'maul') + (merc.player.allSkills ?? 0);
}

/** What his Heart of Wolverine has put on each hero, taken off as it changes. */
const laid = new WeakMap<Player, { damage: number; crit: number }>();

/** His Heart of Wolverine on the hero while he stands (his upkeep, world.player the hero), off as he falls. */
function keepWolverine(world: World, merc: MercCaster, standing: boolean) {
  const hero = world.player;
  const d2 = standing ? wolverineLevel(merc) : 0;
  const full = d2 > 0 ? wolverineBoon(d2) : { damage: 0, crit: 0 };
  // Over the hero's own (a Druid's spirit, Wisp Projector's), the stronger counts, never both: D2's Wolverine Aura
  // never stacks on itself. His lays only what passes hers; her summons take the stronger already (summonWolverine).
  const mine = heroWolverine(world);
  const now = { damage: Math.max(0, full.damage - mine.damage), crit: Math.max(0, full.crit - mine.crit) };
  lendWolverine(world, full.damage);
  const was = laid.get(hero) ?? { damage: 0, crit: 0 };
  if (now.damage === was.damage && now.crit === was.crit) return;
  hero.blowDamage = (hero.blowDamage ?? 0) + now.damage - was.damage;
  strikeStats(hero).crit += now.crit - was.crit;
  laid.set(hero, now);
}

/** Cyclone Armor's resistance at D2 level `d2`. */
const cycloneResist = (d2: number) => Math.min(CYCLONE_MOST, CYCLONE_BASE + CYCLONE_PER_LEVEL * d2);

/** One of his blows as a pick: claw() on his target, Maul's and Shock Wave's work done by his picks. */
function blowPick(id: 'maul' | 'shockWave', describe: () => string, curveOf?: string, missiles?: readonly string[]): MercSkill {
  return {
    maxLevel: 1,
    ...(curveOf && { curveOf }),
    ...(missiles && { missiles }),
    aimed: true,
    describe,
    cast(world, merc, _level, _d2, target) {
      if (target) claw(world, merc, target, `merc.${id}`);
    },
  };
}

/** His look: the Frozen Horror's modes from the monsters' sheets, his run its walk and his cast its breath. */
async function grumpLook(): Promise<AnimSet | null> {
  loadSounds((key) => key.startsWith(`${GRUMP_SOUND}.`));
  try {
    const response = await fetch(d2Url(`sprites/monsters/${GRUMP_LOOK}.json`));
    if (!response.ok) return null;
    const sheets = (await response.json()) as Partial<Record<string, PackedSheet>>;
    const set: AnimSet = {};
    for (const [mode, from] of [['NU', 'NU'], ['RN', 'WL'], ['A1', 'A1'], ['SC', 'A2'], ['DT', 'DT']] as const) {
      const sheet = sheets[from];
      if (sheet) set[mode] = await loadPackedAnim(sheet);
    }
    return set.NU ? set : null;
  } catch {
    return null;
  }
}

defineMerc({
  type: 'frostGrump' satisfies MercType,
  cls: 'druid',
  // Ours (§4), from his table (mercs/frostGrumpInfo.ts), as hirelings.json's are D2's.
  rows: FROST_GRUMP_ROWS.map((r) =>
    row(r.level, [r.hp, r.hpPerLevel], [r.defense, r.defensePerLevel], [r.str, r.strEighthsPerLevel], [r.dex, r.dexEighthsPerLevel], [r.dmgMin, r.dmgMax, r.dmgEighthsPerLevel], [r.resist, r.resistQuartersPerLevel], r.skills.map((k) => [k.id, [k.chance, k.chancePerLevel, k.level, k.levelThirtySecondsPerLevel]])),
  ),
  // The Barbarian's: a beast's.
  regen: 10,
  power: FROST_GRUMP_POWER,
  // The Frozen Horror's own sounds (monsounds.txt frozenhorror), the monsters' keys; it has no death sound, so its hit
  // plays as he falls (§2).
  sound: GRUMP_SOUND,
  deathSound: `${GRUMP_SOUND}.hit`,
  // An axe or a mace: all of Strength's bonus, none of Dexterity's.
  weapon: { bonus: { str: 1, dex: 0 }, type: 'axe' },
  melee: true,
  behind: 40,
  range: 240,
  attackTime: () => SWING,
  swing: (_merc, action) => (action === 'arcticBlast' || action === 'hurricane' ? { time: BREATH, mode: 'SC' } : { time: SWING, mode: 'A1' }),
  ownLook: grumpLook,
  drawn: { scale: GRUMP_SIZE, tint: GRUMP_TINT },
  upkeep(world, merc, standing, dt) {
    storm(world, merc, standing, dt);
    keepWolverine(world, merc, standing);
  },
  attack(world, merc, target) {
    claw(world, merc, target, 'merc.attack');
  },
  // His own cold, and Cyclone Armor's winds while it's a pick (open at its D2 required level), on his row's resistances.
  resist(stats, picks, allSkills) {
    if (!picks.includes('cycloneArmor') || stats.level < REQ_LEVELS.cycloneArmor) return { cold: OWN_COLD };
    const winds = cycloneResist(d2LevelOf({ stats }, 'arcticBlast') + allSkills);
    return { fire: winds, cold: OWN_COLD + winds, lightning: winds };
  },
  skills: {
    // The Druid's Arctic Blast from him: his breath, the Frozen Horror's own.
    arcticBlast: {
      maxLevel: SKILLS.arcticBlast.maxLevel,
      aimed: true,
      art: ['druid', 'arcticBlast'],
      cast(world, _merc, level) {
        world.element = 'cold';
        world.source = 'merc.arcticBlast';
        world.synergy = ARCTIC_POWER;
        SKILLS.arcticBlast.cast(world, level);
      },
    },
    maul: blowPick('maul', () => `His blows grow stronger, +${Math.round(MAUL_CHARGE * 100)}% a charge up to ${MAUL_MOST}. Full charges freeze his monster.`),
    shockWave: blowPick(
      'shockWave',
      () => `He Mauls, and every ${SHOCK_EVERY}rd blow stomps out a shock wave that strikes and freezes everything within ${SHOCK_RADIUS}.`,
      'maul',
      ['shockwave'],
    ),
    // The spirit's boon on the hero while he stands (keepWolverine), never cast.
    heartOfWolverine: {
      maxLevel: 1,
      curveOf: 'maul',
      aimed: false,
      always: true,
      describe: (_level, d2Level) => {
        if (d2Level === undefined) return "While he stands, the hero's weapon blows and summons' physical hits deal more damage, and the hero's blows have more chance of a critical strike. Spells take none.";
        const boon = wolverineBoon(d2Level);
        return `While he stands, the hero's weapon blows and summons' physical hits deal +${Math.round(boon.damage * 100)}% damage, and the hero's blows have +${(boon.crit * 100).toFixed(1)}% chance of a critical strike. Spells take none.`;
      },
      cast: () => {},
    },
    // A storm round him, not the hero (HOR-9101 §3).
    hurricane: {
      maxLevel: 1,
      curveOf: 'arcticBlast',
      aimed: false,
      lasts: () => STORM_TIME,
      missiles: STORM_PIECES,
      describe: () => `For ${STORM_TIME}s a storm round him chills and strikes everything within ${STORM_RADIUS} with cold.`,
      cast(world, merc) {
        grumpOf(merc.player).storm = { until: world.time + STORM_TIME, tick: 0, swirl: 0 };
      },
    },
    // Cyclone Armor is no cast: his body() lays it while it's a pick.
  },
  notes: {
    cycloneArmor: (_level, d2Level) =>
      `Winds round him, not the hero, add ${d2Level === undefined ? `up to ${CYCLONE_MOST}` : cycloneResist(d2Level)}% to his fire, cold and lightning resistances.`,
  },
});
