// HOR-4429. The Warlock's offline playtest: D2R's three trees as cards, passives and evolutions
// (docs/design/2026-10-29-warlock.md). Timings follow the HD 1hs clips. Damage, reach and cooldowns are first-pass
// D2S values; D2R's skills.txt gives the shape of each (reach by level, durations, shares), not yet its numbers.
import { setAbsorb } from '../absorbs.ts';
import { bluntBlows, curse, slow } from '../afflictions.ts';
import { attackPower, spellPower, damageArea, dealAs, damageEnemy, enemiesWithin, hitShare, nearestEnemies, partSynergy, power, pull, resistance, type Caster } from '../combat.ts';
import { GROUND_Z } from '../config.ts';
import { flash, shoot, spawnMissile, spawnRing, spawnZone } from '../effects.ts';
import { killMinion, minionsOf, refreshMinion, spawnMinion, updateMinions, type Minion, type MinionDef } from '../minions.ts';
import { castingFromGear } from '../gearHooks.ts';
import { gainMana } from '../overdrive.ts';
import { SimMath } from '../simMath.ts';
import { actingMod, areaRadius, castOption, defineMods, modOf } from '../skillMods.ts';
import { simRandom } from '../simRandom.ts';
import { fire, strike, strikeStats } from '../strikes.ts';
import type { Element, Enemy, Missile, Player, World } from '../types.ts';
import { monsterLook, summonLook } from './art.ts';
import { angleTo, defineClass, evolvedScale, PACK_CANDIDATES, relocate, TARGET_RANGE, thickest, toughestOf, volley } from './kit.ts';
import { d2ColumnSum } from './d2Damage.ts';
import { lureAt, lureReach } from './lure.ts';
import { spellArt, warlockColors } from './warlockColors.ts';
import { WARLOCK_MODS } from './warlockMods.ts';
import { warlockInstalled } from './warlockInstalled.ts';

// His Horadric Codex options (warlockMods.ts), in the playtest build alone.
if (warlockInstalled) for (const [skill, options] of Object.entries(WARLOCK_MODS)) defineMods(skill, options);

// Warlock-only, one-shot animations baked by tools/warlock/effects.ts.
// The missile cap can reject a sprite even when spawnMissile returns true.
// Transform only the new instance, never an earlier cast or a shared texture.
function spellMotion(
  w: World, key: 'warp' | 'vanish' | 'passage' | 'tether' | 'inferno',
  x: number, y: number, rotation: number, width: number, height = width,
) {
  const name = 'warlock-' + key;
  if (!warlockColors(w) || !w.art.missiles[name]) return false;
  const index = w.missiles.length;
  spawnMissile(w, name, x, y, { z: key === 'inferno' || key === 'warp' || key === 'vanish' ? GROUND_Z + 2 : y + 100 });
  const shot = w.missiles[index];
  if (shot) {
    shot.sprite.rotation = rotation;
    shot.sprite.scale.set(width, height);
  }
  return true;
}

const BLADE_LIFT = 29;

// Rotate on the floor first, then project its Y axis. Rotating a pre-flattened
// sheet on screen would tilt the entire floor when the target moves.
function bladeSweep(w: World, key: 'cleave' | 'heavy' | 'mirror', aim: number, size: number, delay = 0) {
  if (!warlockColors(w) || !w.art.missiles['warlock-' + key]) return;
  const { x, y } = w.player;
  const start = w.missiles.length;
  spawnMissile(w, 'warlock-' + key, x, y - BLADE_LIFT, { delay, z: y + 1 });
  const wake = w.missiles[start];
  if (!wake) return;
  const c = SimMath.cos(aim), s = SimMath.sin(aim);
  const tilt = SimMath.atan2(s * 0.5, c);
  wake.sprite.rotation = tilt;
  wake.sprite.skew.x = tilt - SimMath.atan2(s, c * 0.5);
  wake.sprite.scale.set(size * SimMath.hypot(c, s * 0.5), size * SimMath.hypot(s, c * 0.5));

  if (!w.art.missiles['warlock-blade']) return;
  spawnMissile(w, 'warlock-blade', x, y - BLADE_LIFT, { delay });
  const blade = w.missiles[start + 1];
  if (!blade) return;
  const span = key === 'heavy' ? 1.37 : key === 'mirror' ? 2 * Math.PI / 3 : Math.PI;
  const active = swings.get(w) ?? new Set<Swing>();
  active.add({ blade, wake, aim, size, span, heavy: key === 'heavy' });
  swings.set(w, active);
}

interface Swing {
  blade: Missile;
  wake: Missile;
  aim: number;
  size: number;
  span: number;
  heavy: boolean;
}
const swings = new WeakMap<World, Set<Swing>>();

// The blade's height and thickness survive the perspective. Sort by where
// its shadow would fall, so a blade passing behind its caster goes behind him.
function poseBlades(w: World) {
  const active = swings.get(w);
  if (!active) return;
  for (const swing of active) {
    const { blade, wake, aim, size, span, heavy } = swing;
    if (blade.dead || blade.sprite.destroyed || wake.dead || wake.sprite.destroyed) {
      active.delete(swing);
      continue;
    }
    if (blade.time < 0) continue;
    const frame = Math.floor(blade.time * blade.anim.fps);
    const t = frame / Math.max(1, blade.anim.framesPerDirection - 1);
    const angle = aim + span * (0.5 - SimMath.pow(1 - Math.min(1, t / 0.81), 1.65));
    const c = SimMath.cos(angle), s = SimMath.sin(angle);
    const depth = 35 * size * s;
    blade.sprite.position.set(blade.x + 36 * size * c, blade.y + 18 * size * s);
    blade.sprite.rotation = SimMath.atan2(s * 0.5, c);
    blade.sprite.scale.set(size * SimMath.hypot(c, s * 0.5), heavy ? 1.35 : 1);
    blade.sprite.zIndex = wake.sprite.zIndex = blade.y + BLADE_LIFT + depth + 1;
  }
  if (!active.size) swings.delete(w);
}


/**
 * The card level his bases max at. An evolution's hit is its own line at it, then grown by gear's +skills as its base
 * would grow past its top (kit.ts evolvedScale), as the classic evolutions are (sorceress.ts meteorPower): an evolution
 * is cast at card level 1, and its line read there lost to the maxed base it replaces (HOR-4429).
 */
const TOP = 8;
/** Evolution `id`'s hit at card level `l`: `line` at TOP, grown by gear's +skills. */
const evolved = (id: string, line: (l: number) => number, l: number) => line(TOP) * evolvedScale(id, l);
/**
 * His weapon skills' blows over their lines (HOR-4429). Their lines were a spell's, times his weapon's: a Zealot strikes
 * on a physical pool of 39 to his 6 (the Paladin's auras), and the Echoing Strike build dealt a fifth of the band's
 * middle on an act boss. Measured on the balance ladder, these put it at the band's top there from Hell to Terror 300,
 * Mirrored Blades' reach (140, now 110) paying for Cleave's (110, now 130).
 */
const WEAPON_BLOW = { echoingStrike: 10, cleave: 11, mirroredBlades: 2.5 } as const;
/**
 * His Chaos tree's hits over their lines (HOR-4429): with their evolutions at their base's top, D2R's fire ratios and his
 * demons' blows, the Chaos and Fire builds cleared 1.3-1.7 times the band's middle and struck bosses 1.4 times it.
 */
const CHAOS_HIT = { miasmaChains: 0.6, abyss: 0.6, flameWave: 0.75, apocalypse: 0.6 } as const;

const boltHit = (w: Caster, l: number) => (24 + 12 * l) * power(w, 'magic');
/**
 * What a bolt's miasma deals each zone tick (0.25 s), of its hit: a twelfth, two thirds of its hit over the cloud's 2
 * seconds at Enhanced Entropy 5. A quarter until HOR-4429, twice the bolt to each monster under it.
 */
const BOLT_MIASMA = 1 / 12;
const bladeHit = (w: Caster, l: number) => (30 + 13 * l) * WEAPON_BLOW.cleave * attackPower(w, 'physical');
const flameHit = (w: Caster, l: number) => (34 + 14 * l) * power(w, 'fire');
/** Ring of Fire's reach: 164 at its top, where 246 caught most of the horde in one ring (HOR-4429). */
const ringRadius = (l: number) => 100 + 8 * l;
/**
 * His demons' blows, their lines times DEMON_BLOW (HOR-4429): D2R's Goatman, the line's first demon, in Hell (monstats
 * wargoatman A1MinD/A1MaxD(H) 230-275) with Summon Goatman's +200% damage at 20 points (skills.txt passivecalc3 ln56:
 * 10 +10 a level) strikes 757, 5.5 times its line's 138 at TOP; six times that put the Demon build at the band's middle on
 * act bosses, as the Druid's Grizzly strikes 170k here. The Tainted and the Defiler keep their lines over it, as each
 * replaces the last here. Their summoner's spells drive them (spellPower, as the Necromancer's summons): D2's summons
 * take nothing of his Strength.
 */
const D2R_GOATMAN = ((230 + 275) / 2) * (1 + (10 + 10 * 19) / 100);
const DEMON_BLOW = (6 * D2R_GOATMAN) / (26 + 14 * TOP);
const goatHit = (w: Caster, l: number) => (26 + 14 * l) * DEMON_BLOW * spellPower(w, 'physical');
const goatLife = (l: number) => 140 + 60 * l;
/** Cleave's reach: 110 until HOR-4429, paid for by Mirrored Blades' (WEAPON_BLOW). */
const reach = 145;

// ——— The Chaos tree ———

/** Enhanced Entropy's level, gear's +skills in (Player.passiveLevels). */
const entropy = (w: Caster) => w.player.passiveLevels?.enhancedEntropy ?? 0;
/** D2R's Enhanced Entropy: +0.2 s of miasma a level (5 frames of 25), its radius a yard wider at 5 and again at 10. */
const miasmaLinger = (w: Caster) => 1 + 0.2 * Math.min(20, entropy(w));
/** 52 until HOR-4429: a bolt's and five chains' clouds covered the horde round him. */
const miasmaRadius = (w: Caster) => 30 * (1 + 0.15 * (entropy(w) >= 10 ? 2 : entropy(w) >= 5 ? 1 : 0));
const MIASMA_COLOR = 0x569979;

/** A miasma cloud where a bolt or a chain lands: magic damage each zone tick (0.25 s) for its time. */
function miasma(world: World, x: number, y: number, tick: number) {
  spawnZone(world, x, y, miasmaRadius(world), tick, miasmaLinger(world), spellArt(world, 'smoke'), { color: MIASMA_COLOR });
}

/** D2R's Miasma Chain: 5 chains, one more each 4 levels, 10 at most. Ours are counted by the card's level. */
const chainCount = (l: number) => Math.min(10, 5 + Math.floor(l / 4));
const chainHit = (w: Caster, l: number) => evolved('miasmaChains', (k) => (40 + 14 * k) * CHAOS_HIT.miasmaChains, l) * power(w, 'magic');
/** 260 until HOR-4429. */
const CHAIN_RANGE = 190;
/** Tether's chains, all on the two toughest in reach, each this much more (1.6 on two alone until HOR-4429: a lone boss took 2 of 5). */
const TETHER_MORE = 1.2;
/** What a chain's miasma deals each zone tick, of its hit (an eighth until HOR-4429: five clouds a cast, each over a pack). */
const CHAIN_MIASMA = 1 / 16;

const abyssHit = (w: Caster, l: number) => evolved('abyss', (k) => (120 + 30 * k) * CHAOS_HIT.abyss, l) * power(w, 'magic');
/** Its pull lasts D2R's abysscenter range, 2 s; the tear then collapses. */
const ABYSS_PULL = 2;
/** The share of its pull's reach its collapse strikes (0.6 until HOR-4429: a tear's collapse took most of the horde it drew). */
const ABYSS_COLLAPSE = 0.35;
const abyssRadius = (w: Caster) => 150 + 10 * Math.min(20, entropy(w));

/**
 * The fire line's evolutions stand to Ring of Fire's maxed hit as D2R's do at 20 points (skills.txt, d2Damage.ts): Flame
 * Wave 1.52 times, Apocalypse 5.7. Their own lines read at TOP gave 1.40 and 3.70 (HOR-4429).
 */
const fireLine = (id: 'flameWave' | 'apocalypse' | 'bloodBoil') => (34 + 14 * TOP) * ((d2ColumnSum(id) * (id === 'bloodBoil' ? 2 : 1)) / d2ColumnSum('ringOfFire'));
const waveHit = (w: Caster, l: number) => fireLine('flameWave') * CHAOS_HIT.flameWave * evolvedScale('flameWave', l) * power(w, 'fire');
const WAVE_SPEED = 260;
const WAVE_LIFE = 1.6;
/** D2R's width, 9 yards, was 100 here; 60 since HOR-4429, the wall's hit over a narrower band. */
const WAVE_HALF = 60;

const apocalypseHit = (w: Caster, l: number) => fireLine('apocalypse') * CHAOS_HIT.apocalypse * evolvedScale('apocalypse', l) * power(w, 'fire');
/** D2R's Apocalypse lowers fire resistance by its level, at most 40, for its own damage alone. */
const APOCALYPSE_CUT = 40;
/** How far round him its strikes fall: on the monsters there, each in a blast of its own. */
const APOCALYPSE_RADIUS = 300;
/**
 * Its strikes a cast, each on a monster in reach (D2R's Apocalypse rains fire on those around him), and each strike's
 * blast. A lone boss takes every strike, as every volley here (kit.ts volley). It struck everything within 300 once,
 * so a boss took one hit where the horde took sixty (HOR-4429).
 */
const APOCALYPSE_STRIKES = 12;
const APOCALYPSE_BLAST = 50;
/** Comet's strikes, all on the toughest monster in reach, each this much more (warlockMods.ts): a lone boss takes them all anyway. */
const COMET_MORE = 1.3;

/** D2R's sigils: 4 yards wide, 6 at level 10 and 8 at 20; ours widen with the card. */
const sigilRadius = (l: number) => 90 + 6 * l;
/** D2R's 4 s plus 1 a level; ours a flat 6. */
const SIGIL_LIFE = 6;
/** Lethargy's -50% run/walk and attack speed, renewed each half second a monster stands in it. */
const LETHARGY_SLOW = 0.5;
/** Rancor's Chance to Enrage, D2R's 75% (half of it each half second): an enraged monster strikes one beside it. */
const RANCOR_CHANCE = 0.75;
const rancorMight = (l: number) => 1.5 + 0.1 * l;
/** Sigil: Death slays what's under D2R's 13% of its life, never an act boss, in a burst of fire around it. */
const DEATH_SHARE = 0.13;
/**
 * Its burst of fire round each it slays: Ring of Fire's hit at Death's level past the maxed base (`l`, the card and
 * gear's levels), his fire power behind it. D2R's row names fire and no damage; ours was 30% of the slain monster's
 * life, a share of monster life that grew with each tier (the owner's 31 Oct rule) and carried 40-57% of his clear at
 * T700 (HOR-4429).
 */
const deathBurst = (w: Caster, l: number) => (34 + 14 * (TOP + l - 1)) * power(w, 'fire');
/** D2R's lower threshold for champions and uniques (skills.txt Sigil: Death, 10% to 13%): every threshold scaled so. */
const DEATH_ELITE = 10 / 13;
const deathShare = (e: Enemy, share: number) => share * (e.rank === 'champion' || e.rank === 'boss' ? DEATH_ELITE : 1);

type SigilKind = 'lethargy' | 'rancor' | 'death';
interface Sigil {
  x: number;
  y: number;
  radius: number;
  until: number;
  kind: SigilKind;
  level: number;
  pulse: number;
  /** Its skill's option, read as it was laid (warlockMods.ts): × Lethargy's slow, × Rancor's might, + Death's share. */
  slow: number;
  might: number;
  slay: number;
}
interface Abyss {
  x: number;
  y: number;
  radius: number;
  until: number;
  damage: number;
}
interface Wave {
  half: number;
  x: number;
  y: number;
  dx: number;
  dy: number;
  until: number;
  damage: number;
  hit: Set<Enemy>;
  laid: number;
}
interface Field {
  sigils: Sigil[];
  abysses: Abyss[];
  waves: Wave[];
}
const fields = new WeakMap<World, Field>();
function field(world: World): Field {
  let f = fields.get(world);
  if (!f) fields.set(world, (f = { sigils: [], abysses: [], waves: [] }));
  return f;
}

/** The thickest pack in reach, where a sigil or a tear goes. */
const packSpot = (world: World) => thickest(world, nearestEnemies(world, PACK_CANDIDATES, TARGET_RANGE));
/** The toughest monster in reach, a boss first: where a boss-leaning option aims (warlockMods.ts). */
/** The toughest monster in reach, a boss first: every one in reach, never only the nearest few, so a farther boss counts. */
const toughSpot = (world: World) => toughestOf(enemiesWithin(world, world.player.x, world.player.y, TARGET_RANGE));

const SIGIL_SKILL = { lethargy: 'sigilLethargy', rancor: 'sigilRancor', death: 'sigilDeath' } as const;

function laySigil(world: World, kind: SigilKind, l: number) {
  const option = castOption(world, SIGIL_SKILL[kind]);
  const brand = option === 'brand';
  const mark = brand ? toughSpot(world) : packSpot(world);
  if (!mark) return false;
  // Its option's area and linger: the ground's art scales itself (spawnZone), the sigil's reach here.
  const mod = actingMod(world);
  const radius = sigilRadius(l);
  const life = SIGIL_LIFE * (mod?.linger ?? 1);
  const slowBy = kind === 'lethargy' ? (option === 'wider' ? 0.7 : brand ? 1.6 : 1) : 1;
  const might = kind === 'rancor' && brand ? 1.6 : 1;
  const slay = kind === 'death' ? (option === 'wider' ? -0.03 : option === 'reaper' ? 0.06 : 0) : 0;
  field(world).sigils.push({ x: mark.x, y: mark.y, radius: radius * areaRadius(mod), until: world.time + life, kind, level: l, pulse: 0, slow: slowBy, might, slay });
  const color = kind === 'death' ? 0xc0401a : kind === 'rancor' ? 0xa02060 : 0x5050a0;
  // One glyph drawn where a gear line lays it again on the same pack (HOR-9524), though each sigil still works.
  spawnZone(world, mark.x, mark.y, radius, 0, SIGIL_LIFE, spellArt(world, kind), { fit: 1, flat: true, color, once: true });
  return true;
}

/** Each half second: Lethargy's slow on all three, Rancor's brawl on Rancor and Death, Death's slaying on its own. */
function sigilOn(world: World, s: Sigil) {
  world.source = s.kind === 'lethargy' ? 'sigilLethargy' : s.kind === 'rancor' ? 'sigilRancor' : 'sigilDeath';
  const inside = enemiesWithin(world, s.x, s.y, s.radius);
  for (const e of inside) slow(world, e, LETHARGY_SLOW * s.slow, 0.6);
  if (s.kind === 'lethargy') return;
  for (const e of inside) {
    if (e.dead || e.rank === 'actBoss' || simRandom() >= RANCOR_CHANCE / 2) continue;
    const other = inside.find((o) => o !== e && !o.dead);
    if (other) dealAs(world, null, () => damageEnemy(world, other, e.damage * rancorMight(s.level) * s.might));
  }
  if (s.kind !== 'death') return;
  for (const e of inside) {
    if (e.dead || e.rank === 'actBoss' || e.life > e.maxLife * deathShare(e, DEATH_SHARE + s.slay)) continue;
    const burst = deathBurst(world, s.level);
    dealAs(world, null, () => damageEnemy(world, e, e.life + 1));
    spawnMissile(world, spellArt(world, 'flame'), e.x, e.y);
    dealAs(world, 'fire', () => damageArea(world, e.x, e.y, 70, burst));
  }
}

function abyssOn(world: World, a: Abyss, dt: number) {
  for (const e of enemiesWithin(world, a.x, a.y, a.radius * 1.4)) if (e.rank !== 'actBoss') pull(world, e, a, 140 * dt);
}

function collapse(world: World, a: Abyss) {
  world.source = 'abyss';
  spawnMissile(world, spellArt(world, 'collapse'), a.x, a.y);
  dealAs(world, 'magic', () => damageArea(world, a.x, a.y, a.radius * ABYSS_COLLAPSE, a.damage, 0, false));
}

function waveOn(world: World, w: Wave, dt: number) {
  world.source = 'flameWave';
  w.x += w.dx * WAVE_SPEED * dt;
  w.y += w.dy * WAVE_SPEED * dt;
  // The wall stands across its way; what it passes burns once, and the ground it leaves keeps burning.
  const nx = -w.dy,
    ny = w.dx;
  for (let i = -2; i <= 2; i++) {
    const x = w.x + nx * i * (WAVE_HALF / 2),
      y = w.y + ny * i * (w.half / 2);
    for (const e of enemiesWithin(world, x, y, w.half / 2)) {
      if (w.hit.has(e)) continue;
      w.hit.add(e);
      dealAs(world, 'fire', () => damageEnemy(world, e, w.damage));
    }
  }
  w.laid -= dt;
  if (w.laid > 0) return;
  // Three flames across its wake every quarter second: the burning ground, not a carpet of fire.
  w.laid = 0.25;
  dealAs(world, 'fire', () => {
    for (let i = -1; i <= 1; i++) spawnZone(world, w.x + nx * i * w.half * 0.7, w.y + ny * i * w.half * 0.7, 34, w.damage / 20, 2, spellArt(world, 'wave'));
  });
}

function chaosUpkeep(world: World, dt: number) {
  const f = fields.get(world);
  if (!f) return;
  const { source, element } = world;
  for (const s of f.sigils) {
    s.pulse -= dt;
    if (s.pulse <= 0) {
      s.pulse = 0.5;
      sigilOn(world, s);
    }
  }
  f.sigils = f.sigils.filter((s) => s.until > world.time);
  for (const a of f.abysses) {
    abyssOn(world, a, dt);
    if (a.until <= world.time) collapse(world, a);
  }
  f.abysses = f.abysses.filter((a) => a.until > world.time);
  for (const w of f.waves) waveOn(world, w, dt);
  f.waves = f.waves.filter((w) => w.until > world.time);
  world.source = source;
  world.element = element;
}

// ——— The Eldritch tree ———

/** What his hexes and Levitation Mastery wait for as a new card: a weapon-blow skill (Cleave, Echoing Strike, their evolutions). */
const BLOW_NEEDS = ['cleave', 'echoingStrike'] as const;

/** A hex's level, gear's +skills in. */
const hexLevel = (w: Caster, id: 'hexBane' | 'hexPurge' | 'hexSiphon') => w.player.passiveLevels?.[id] ?? 0;
/** D2R's hex lasts 3 s and +1 s a level of Eldritch Blast; ours 4 s. */
const HEX_TIME = 4;
/** Hex: Bane's magic on each blow, and the more its marked take (D2R's -% defense, which spells don't read here). */
const baneHit = (w: Caster, l: number) => (6 + 5 * l) * power(w, 'magic');
const baneAmplify = (l: number) => 0.06 + 0.03 * l;
/** Hex: Purge's Chance to Erupt (D2R's 39% at level 1, +5% a level... ours 20% and 4% a level) and its blast. */
const purgeChance = (l: number) => Math.min(0.6, 0.16 + 0.04 * l);
const purgeHit = (w: Caster, l: number) => (30 + 12 * l) * power(w, 'magic');
/** 70 until HOR-4429. */
const PURGE_RADIUS = 60;
/** Hex: Siphon's life and mana after each hexed kill, and D2R's -33% damage of its marked. */
const siphonLife = (l: number) => 2 + 2 * l;
const SIPHON_BLUNT = 0.67;

const levitateCrit = (l: number) => Math.min(0.5, 0.04 + 0.03 * l);
const levitateMore = (l: number) => 0.1 * l;

/** Psychic Ward: a shield of (D2R) 37 + 15 a level, plus 15 a level of Cleave and Levitate; ours on its own scale. */
const wardPool = (l: number) => 60 + 40 * l;
/** It fills again after this long without a hit soaked. */
const WARD_REFILL = 5;

const echoHit = (w: Caster, l: number) => (24 + 11 * l) * WEAPON_BLOW.echoingStrike * attackPower(w, 'physical');
/** Echoing Strike's Heavy: its one echo all theirs and 5% more (15% until HOR-4429, more on the horde and the boss both). */
const ECHO_HEAVY = 1.05;
/** D2R: one more echo each fifth level; ours each fourth of the card's. */
const echoes = (l: number) => 1 + Math.floor(l / 4);
const warpHit = (w: Caster, l: number) => evolved('bladeWarp', (k) => 40 + 16 * k, l) * power(w, 'magic');
const WARP_RADIUS = 90;
const blastHit = (w: Caster, l: number) => evolved('eldritchBlast', (k) => 60 + 18 * k, l) * power(w, 'magic');
const BLAST_STEAL = 0.05;
const mirrorHit = (w: Caster, l: number) => evolved('mirroredBlades', (k) => (36 + 14 * k) * WEAPON_BLOW.mirroredBlades, l) * attackPower(w, 'physical');
/** D2R's Mirrored Blades: two mirrored weapons beside his own, each at 50% of its damage... ours swing all round. */
const MIRRORS = 2;
/** 0.6 and 140 until HOR-4429. */
const MIRROR_SHARE = 0.5;
const MIRROR_REACH = 110;
/** Eldritch Blast's reach, and how many it strikes where none is hexed. */
const BLAST_REACH = 320;
const BLAST_FRESH = 3;
/**
 * Its options (warlockMods.ts): Focused's one blast, and Chain's leap. Focused's 2.5 struck a lone boss less than the
 * three fresh blasts it takes (kit.ts volley), and Chain's half leap under 15% less lost on both sides (HOR-4429).
 */
const BLAST_FOCUSED = 3.6;
const BLAST_LEAP = 0.75;

interface Hex {
  until: number;
  bane: boolean;
  purge: boolean;
  siphon: boolean;
  blunted: boolean;
}

const hexes = new WeakMap<World, Map<Enemy, Hex>>();
const hexesOf = (world: World) => {
  let h = hexes.get(world);
  if (!h) hexes.set(world, (h = new Map()));
  return h;
};

/** A weapon blow of his (Cleave, an echo, a mirrored blade): it lands, then his held hexes mark what it struck. */
function hexBlow(world: World, e: Enemy, amount: number) {
  const before = hexesOf(world).get(e);
  strike(world, e, amount);
  hexOn(world, e, before);
}

function hexOn(world: World, e: Enemy, before = hexesOf(world).get(e)) {
  const bane = hexLevel(world, 'hexBane'),
    purge = hexLevel(world, 'hexPurge'),
    siphon = hexLevel(world, 'hexSiphon');
  if (!bane && !purge && !siphon) return;
  const { source, element } = world;
  if (bane && !e.dead) {
    world.source = 'hexBane';
    dealAs(world, 'magic', () => damageEnemy(world, e, baneHit(world, bane)));
    curse(world, e, baneAmplify(bane), HEX_TIME, undefined, 'hexBane');
  }
  // Purge: a monster already marked may erupt as it's struck again, and the blast ends its hex.
  if (before?.purge && purge && simRandom() < purgeChance(purge)) {
    world.source = 'hexPurge';
    spawnMissile(world, spellArt(world, 'collapse'), e.x, e.y);
    dealAs(world, 'magic', () => damageArea(world, e.x, e.y, PURGE_RADIUS, purgeHit(world, purge)));
    lift(world, e);
  } else if (!e.dead || siphon) {
    const hex = before ?? { until: 0, bane: false, purge: false, siphon: false, blunted: false };
    Object.assign(hex, { until: world.time + HEX_TIME, bane: hex.bane || !!bane, purge: hex.purge || !!purge, siphon: hex.siphon || !!siphon });
    if (hex.siphon && !hex.blunted && !e.dead) {
      bluntBlows(e, SIPHON_BLUNT);
      hex.blunted = true;
    }
    hexesOf(world).set(e, hex);
  }
  world.source = source;
  world.element = element;
}

function lift(world: World, e: Enemy) {
  const hex = hexesOf(world).get(e);
  if (hex?.blunted && !e.dead) bluntBlows(e, 1 / SIPHON_BLUNT);
  hexesOf(world).delete(e);
}

/** Hexes run out; a monster that died under Siphon's gives him life and mana. */
function hexUpkeep(world: World) {
  const all = hexes.get(world);
  if (!all) return;
  const siphon = hexLevel(world, 'hexSiphon');
  for (const [e, hex] of all) {
    if (e.dead) {
      if (hex.siphon && siphon && world.player.life > 0) {
        world.player.life = Math.min(world.player.maxLife, world.player.life + siphonLife(siphon));
        gainMana(world, siphonLife(siphon), 'kills');
      }
      all.delete(e);
    } else if (hex.until <= world.time) lift(world, e);
  }
}

/** Psychic Ward's shield on the hero: what's left of it, its full size, and the last time it soaked a hit. */
const wards = new WeakMap<Player, { pool: number; max: number; hit: number }>();
function wardUpkeep(world: World) {
  const w = wards.get(world.player);
  if (w && w.pool < w.max && world.time - w.hit >= WARD_REFILL) w.pool = w.max;
}

// ——— The Demon tree ———

/** What a demon skill or passive waits for as a new card (SkillDef.needs): a summon, or what it evolves into. */
const DEMON_NEEDS = ['summonGoatman'] as const;

/** His summons: one pool of demons (D2R's pettype `demon`), each line's top replacing the last's. */
const DEMONS = ['summonGoatman', 'summonTainted', 'summonDefiler'] as const;
type DemonId = (typeof DEMONS)[number];
const mastery = (w: Caster) => w.player.passiveLevels?.demonicMastery ?? 0;
const oath = (w: Caster) => w.player.passiveLevels?.bloodOath ?? 0;
/** D2R's pool: one demon, two at Demonic Mastery 5, three at 10. */
const demonCap = (w: Caster) => 1 + (mastery(w) >= 5 ? 1 : 0) + (mastery(w) >= 10 ? 1 : 0);
/** Demonic Mastery's damage and life for his demons (D2R: damage, attack speed and run speed). */
const masteryMore = (l: number) => 0.08 * l;
const masteryLife = (l: number) => 0.06 * l;
const demonsOf = (world: World) => DEMONS.flatMap((g) => minionsOf(world, g));

const taintedHit = (w: Caster, l: number) => evolved('summonTainted', (k) => (30 + 15 * k) * DEMON_BLOW, l) * power(w, 'fire');
/** An evolved demon's life is its line's at TOP: gear's +skills raise what it deals, as a summon's (summonCount.ts). */
const taintedLife = (_l: number) => 170 + 70 * TOP;
const defilerHit = (w: Caster, l: number) => evolved('summonDefiler', (k) => (34 + 16 * k) * DEMON_BLOW, l) * spellPower(w, 'physical');
const defilerLife = (_l: number) => 260 + 90 * TOP;
/** Summon Defiler's Health Link: the monsters near it share this much of what each takes, among the rest. */
const LINK_RADIUS = 140;
const LINK_SHARE = 0.35;
const LINK_MOST = 6;
/** Wide Link (warlockMods.ts): more monsters from farther, each sharing as much, for weaker blows. */
const WIDE_LINK_MOST = 10;
const WIDE_LINK_REACH = 1.4;
const WIDE_LINK_BLOWS = 0.7;
/** Bond (warlockMods.ts): no link; what its blows strike takes this much more damage for BOND_TIME. */
const BOND_MORE = 0.25;
const BOND_TIME = 4;

/** Death Mark: how long, and how much more its mark takes. */
const markTime = (l: number) => 4 + 0.5 * l;
const markCooldown = (l: number) => Math.max(2, 6 - 0.3 * l);
/**
 * Death Mark's level as the line above it carries it (Blood Boil, Engorge, Bind Demon): its maxed card's, raised by
 * gear's +skills as a cast of it would be (skills.ts updateSkills: a skill without damage casts at its card level and
 * gear's). It was carried at the carrier's level 1 (HOR-4429).
 */
const markLevel = (w: Caster) => {
  const p = w.player;
  return TOP + p.allSkills + p.elementSkills.magic + p.treeSkills[0] + (p.skillLevels?.deathMark ?? 0);
};
/** +50% at its top (8), +3% a level of gear's past it; +39% until HOR-4429, his boss tool. */
const markMore = (l: number) => 0.26 + 0.03 * l;
/** Contagion's mark lasts 40% less, and passes to a monster this near the one that died. */
const CONTAGION_TIME = 0.6;
const CONTAGION_REACH = 220;
/** Bind Demon: an injured demon's chance (D2R's, raised by Death Mark), and what binding gives it. */
const BIND_INJURED = 0.6;
const BIND_CHANCE = 0.5;
const BIND_LIFE = 3;
const BIND_STRONG = 1.5;
/**
 * An act boss (Pandemonium's ubers are ranked one), or a fight that stands in for one with an act boss's numbers
 * (HOR-9501): Uber Tristram's Prime Evils, the Diablo Clone, Tools of the Trade's smiths. Bind Demon never takes one:
 * bound, Uber Tristram's Diablo won the fight that ranks the run, and a bound Prime or smith never falls, so the fight
 * could never end.
 */
const actBossFight = (e: Enemy) => e.rank === 'actBoss' || !!e.prime || !!e.clone || !!e.smith;

/** Blood Boil: the share of each demon's life it spends, and its fire (Blood Oath's and Engorge's synergies on top). */
const BOIL_COST = 0.15;
const BOIL_RADIUS = 90;
const boilLine = (l: number) => 40 + 18 * l;
/**
 * Its burst at card level `l`: Consume's line, or as evolution `id` (Blood Boil, Engorge) Blood Boil's own, which stands to
 * Ring of Fire's maxed hit as D2R's does at 20 points (its physical and fire parts together: 2.76 times), as the fire
 * line's evolutions do (fireLine). Its line read at TOP gave 1.26 (HOR-4429).
 */
const boilBase = (l: number, id?: 'bloodBoil' | 'engorge') => (id ? fireLine('bloodBoil') * evolvedScale(id, l) : fireLine('bloodBoil') * (boilLine(l) / boilLine(TOP)));
const boilHit = (w: Caster, l: number, id?: 'bloodBoil' | 'engorge') => boilBase(l, id) * power(w, 'fire');
/** Blood Boil's own burst, D2R's two parts: half physical (Engorge's synergy), half fire (Blood Oath's). */
const boilParts = (w: Caster, l: number): BoilParts => ({
  physical: (boilBase(l, 'bloodBoil') / 2) * power(w, 'physical') * partSynergy(w, 'physical'),
  fire: (boilBase(l, 'bloodBoil') / 2) * power(w, 'fire') * partSynergy(w, 'fire'),
});
type BoilParts = { physical: number; fire: number };
/** Engorge: a fresh kill near a demon heals it this share, and for this long it hits harder and its blows heal it. */
const ENGORGE_HEAL = 0.4;
const ENGORGE_TIME = 8;
const ENGORGE_MORE = 1.3;
/**
 * Legion's share of each demon's life and damage, twice as many standing, and Champion's one demon's (warlockMods.ts).
 * At 55% and 2.5 times, Legion gained on the horde and the boss both, and Champion lost on both: three demons at a
 * card's level struck a boss harder than one at 2.5 (HOR-4429).
 */
const LEGION_SHARE = { summonTainted: 0.33 } as const;
const CHAMPION_MORE = 4;
/** Champion (warlockMods.ts): how long after its one demon falls the next may come. */
const CHAMPION_BACK = 6;
const ENGORGE_REACH = 160;
/** Consume: the share of the sacrificed demon's life that heals him, and the burst's reach. */
const CONSUME_HEAL = 0.35;
const CONSUME_RADIUS = 130;

/** Blood Oath: the share of each hit on him a demon takes instead, and its cut of a demon's physical damage. */
const oathShare = (l: number) => Math.min(0.5, 0.1 + 0.05 * l);
const oathGuard = (l: number) => Math.min(0.5, 0.08 + 0.04 * l);

interface Demonry {
  /** Health Link's monsters and the life each had when last seen. */
  links: Map<Enemy, number>;
  /** Fresh kills for Engorge, a few seconds each. */
  kills: { x: number; y: number; at: number }[];
  seen: WeakSet<Enemy>;
  /** Engorged demons: till when, and how much more each deals (Engorge's Feast deals more). */
  engorged: Map<Minion, { until: number; more: number }>;
  /** Death Mark's Contagion: the monster it marked, its level, and how long a passed mark lasts. */
  marked: { e: Enemy; l: number; until: number } | null;
  /** When Death Mark, cast or carried, may mark again (carryMark, markDue). */
  nextMark: number;
  /** The line above Death Mark that carries it: its level, and when it last cast. Null until one casts. */
  carried: { l: number; seen: number } | null;
  /** Champion's active summon and its earliest replacement time. */
  champion: Minion | null;
  championBack: number;
}
const demonries = new WeakMap<World, Demonry>();
function demonry(world: World) {
  let d = demonries.get(world);
  if (!d) demonries.set(world, (d = { links: new Map(), kills: [], seen: new WeakSet(), engorged: new Map(), marked: null, nextMark: 0, carried: null, champion: null, championBack: 0 }));
  return d;
}

// Start the wait on the death tick, even when the skill is still recharging.
function championFell(world: World, d: Demonry) {
  if (!d.champion?.dying) return;
  d.champion = null;
  d.championBack = world.time + CHAMPION_BACK;
}

/** How long each cast's Lure stands, renewed each recharge while a demon does (the Valkyrie's, amazon.ts). */
const DEMON_LURE = 2;
/** What Summon Goatman's Lure costs each demon's damage (warlockMods.ts). */
const DEMON_LURE_DAMAGE = 0.85;

/**
 * Summon Goatman's Lure (warlockMods.ts; the owner's every class's Lure of 25 Nov, lure.ts): the monsters around his
 * first demon are drawn in to it, by Grim Ward's law at the level gear's +skills raise the casting line to. The demons
 * the Goatman evolves into keep it (kit.ts `keeps`: they carry what it does), at their line's (an evolution's level 1
 * stands at its base's top, TOP). Renewed each recharge; an item's cast lays none.
 */
function demonLure(world: World, kind: DemonId, gear: number) {
  if (castOption(world, 'summonGoatman') !== 'lure' || castingFromGear(world)) return;
  const level = kind === 'summonGoatman' ? gear : TOP + gear - 1;
  lureAt(world, () => DEMONS.flatMap((g) => minionsOf(world, g)).find((m) => !m.dying && m.life > 0) ?? null, lureReach(level), DEMON_LURE, undefined, 'warlockDemon');
}

/**
 * Raises `kind` into the pool, or makes the pool's demons its own: a lower line's are sent back (its evolution
 * `keeps`, as the design's one pool), the rest refreshed to its stats. Whether it raised one.
 */
function raiseDemon(world: World, kind: DemonId, def: Omit<MinionDef, 'group' | 'life' | 'damage'>, stats: { life: number; damage: number }, gear: number) {
  demonLure(world, kind, gear);
  // Legion: twice the demons, each weaker; Champion: one, far stronger (warlockMods.ts).
  const option = castOption(world, kind);
  const scale = option === 'legion' ? LEGION_SHARE[kind as 'summonTainted'] : option === 'champion' ? CHAMPION_MORE : 1;
  // Wide Link's cost is the Defiler's blows alone (warlockMods.ts).
  const blows = kind === 'summonDefiler' && option === 'wideLink' ? WIDE_LINK_BLOWS : 1;
  const cap = option === 'legion' ? demonCap(world) * 2 : option === 'champion' ? 1 : demonCap(world);
  const more = 1 + masteryMore(mastery(world)),
    life = Math.round(stats.life * (1 + masteryLife(mastery(world))) * scale);
  // Summon Goatman's Lure costs every demon of the line 15% of its damage, as long as it draws (demonLure).
  const lured = castOption(world, 'summonGoatman') === 'lure' ? DEMON_LURE_DAMAGE : 1;
  const own = { life, damage: stats.damage * more * scale * blows * lured };
  const d = demonry(world);
  championFell(world, d);
  // Replacing a living summon on evolution is not a death.
  if (option !== 'champion' || d.champion?.def.group !== kind) d.champion = null;
  for (const g of DEMONS) if (g !== kind) for (const m of minionsOf(world, g)) killMinion(m);
  const mine = minionsOf(world, kind);
  if (option === 'champion') {
    if (!mine.length && world.time < d.championBack) return false;
    d.champion = mine[0] ?? null;
  }
  // A summon refresh resets damage to its base. Keep the active feeding multiplier until demonUpkeep removes it.
  for (const m of mine) {
    refreshMinion(m, own);
    m.damage *= d.engorged.get(m)?.more ?? 1;
  }
  // Champion lowered the cap: the extras go back.
  for (const m of mine.slice(cap)) killMinion(m);
  if (mine.length >= cap) return false;
  const { x, y } = world.player;
  const at = { x: x + 26 * SimMath.cos(mine.length * 2.1), y: y + 26 * SimMath.sin(mine.length * 2.1) };
  const raised = spawnMinion(world, { group: kind, struck: oathStruck, ...def, ...own }, at.x, at.y);
  spawnMissile(world, spellArt(world, 'summon'), at.x, at.y);
  if (option === 'champion') d.champion = raised;
  return true;
}

/**
 * A demon's blow: its target, and DEMON_CLEAVE of it on each monster this near (D2R's Goatman Cleave, the Grizzly's
 * splash here). One target at a time, his demons cleared nothing where the horde outlived his spells (HOR-4429).
 */
const DEMON_SPLASH = 60;
const DEMON_CLEAVE = 0.35;
function demonCleave(world: World, m: Minion, target: Enemy) {
  damageEnemy(world, target, m.damage);
  for (const e of enemiesWithin(world, target.x, target.y, DEMON_SPLASH)) if (e !== target && !e.dead) damageEnemy(world, e, m.damage * DEMON_CLEAVE);
}

/** Blood Oath's cut of a demon's physical damage. */
function oathStruck(world: World, _m: Minion, damage: number, element: Element | null) {
  const l = oath(world);
  return l && (element ?? 'physical') === 'physical' ? damage * (1 - oathGuard(l)) : damage;
}

/** Health Link: what each linked monster lost since the last frame, a share of it dealt among the others. */
function linkUpkeep(world: World) {
  const d = demonry(world);
  const defilers = minionsOf(world, 'summonDefiler');
  const linked = new Set<Enemy>();
  // Wide Link: more monsters from farther, each sharing as much; Bond: none, its blows mark instead (warlockMods.ts).
  // Wide Link's took each one's share down to 22%, and Bond's toughest three skipped an act boss as every link does:
  // neither did anything on one (HOR-4429).
  const option = castOption(world, 'summonDefiler');
  if (option === 'bond') {
    d.links.clear();
    return;
  }
  const most = option === 'wideLink' ? WIDE_LINK_MOST : LINK_MOST;
  const share = LINK_SHARE;
  const radius = LINK_RADIUS * (option === 'wideLink' ? WIDE_LINK_REACH : 1);
  for (const m of defilers) {
    const near = nearestEnemies(world, most, radius, m).filter((e) => e.rank !== 'actBoss');
    for (const e of near.slice(0, most)) linked.add(e);
  }
  if (linked.size > 1) {
    const losses: [Enemy, number][] = [];
    for (const e of linked) {
      const was = d.links.get(e);
      if (was !== undefined && was > e.life) losses.push([e, was - Math.max(0, e.life)]);
    }
    if (losses.length) {
      const { source } = world;
      world.source = 'summonDefiler';
      for (const [from, lost] of losses)
        for (const e of linked) if (e !== from && !e.dead) dealAs(world, 'physical', () => damageEnemy(world, e, (lost * share) / (linked.size - 1)));
      world.source = source;
    }
  }
  d.links.clear();
  for (const e of linked) if (!e.dead) d.links.set(e, e.life);
}

/** Notes fresh kills for Engorge, forgets old ones and spent feasts, and lets an engorged demon's time run out. */
function demonUpkeep(world: World) {
  const own = demonry(world);
  championFell(world, own);
  markDue(world);
  if (minionsOf(world, 'summonDefiler').length) linkUpkeep(world);
  else own.links.clear();
  for (const e of world.enemies) {
    if (!e.dead || e.life > 0 || own.seen.has(e)) continue;
    own.seen.add(e);
    own.kills.push({ x: e.x, y: e.y, at: world.time });
  }
  own.kills = own.kills.filter((k) => world.time - k.at < 4);
  for (const [m, fed] of own.engorged) {
    if (m.dead || fed.until <= world.time) {
      if (!m.dead) m.damage /= fed.more;
      own.engorged.delete(m);
    }
  }
  // Death Mark's Contagion: a marked monster's death passes the mark to the nearest monster.
  const mark = own.marked;
  if (mark && world.time >= mark.until) own.marked = null;
  else if (mark?.e.dead) {
    own.marked = null;
    const next = nearestEnemies(world, 1, CONTAGION_REACH, mark.e)[0];
    if (next) {
      curse(world, next, markMore(mark.l), markTime(mark.l) * CONTAGION_TIME, 'warlockeye', 'deathMark');
      spawnMissile(world, spellArt(world, 'mark'), next.x, next.y);
      own.marked = { e: next, l: mark.l, until: world.time + markTime(mark.l) * CONTAGION_TIME };
    }
  }
}

/** Death Mark on the toughest monster in reach, a boss first: it takes more, and his demons come at it. */
function deathMark(world: World, l: number, option?: string) {
  const near = enemiesWithin(world, world.player.x, world.player.y, TARGET_RANGE);
  if (!near.length) return null;
  const rank = (e: Enemy) => (e.rank === 'actBoss' ? 3 : e.rank === 'boss' ? 2 : e.rank === 'champion' ? 1 : 0);
  const order = [...near].sort((a, b) => rank(b) - rank(a) || b.life - a.life);
  const target = order[0];
  // Its option (warlockMods.ts), cast as Death Mark alone: Wide Mark marks three at half; Doom twice as long and 10%
  // more; Contagion passes on.
  const marks = option === 'wideMark' ? order.slice(0, 3) : [target];
  const more = option === 'wideMark' ? markMore(l) / 2 : option === 'doom' ? markMore(l) + 0.1 : markMore(l);
  const time = option === 'doom' ? markTime(l) * 2 : option === 'contagion' ? markTime(l) * CONTAGION_TIME : markTime(l);
  for (const e of marks) {
    curse(world, e, more, time, 'warlockeye', 'deathMark');
    spawnMissile(world, spellArt(world, 'mark'), e.x, e.y);
  }
  demonry(world).marked = option === 'contagion' ? { e: target, l, until: world.time + time } : null;
  for (const m of [...demonsOf(world), ...minionsOf(world, 'bindDemon')]) {
    const a = angleTo(target, m);
    m.x = target.x + 30 * SimMath.cos(a);
    m.y = target.y + 30 * SimMath.sin(a);
    m.target = target;
    spawnMissile(world, spellArt(world, 'summon'), m.x, m.y);
  }
  return target;
}

/**
 * Blood Boil from each demon: a share of its life burst around it, as fire, or as Blood Boil's own two parts. `cost`:
 * how many times BOIL_COST it spends, 0 for an engorged boil.
 */
function boil(world: World, hit: number | BoilParts, cost = 1, only?: Minion) {
  const demons = demonsOf(world);
  if (!demons.length) return false;
  const parts = typeof hit === 'number' ? { physical: 0, fire: hit } : hit;
  for (const m of only ? [only] : demons) {
    if (cost) m.life = Math.max(1, m.life - m.maxLife * BOIL_COST * cost);
    spawnMissile(world, spellArt(world, 'boil'), m.x, m.y);
    if (parts.physical) dealAs(world, 'physical', () => damageArea(world, m.x, m.y, BOIL_RADIUS, parts.physical));
    dealAs(world, 'fire', () => damageArea(world, m.x, m.y, BOIL_RADIUS, parts.fire));
  }
  return true;
}

/**
 * Death Mark as the line above it carries it (Blood Boil, Engorge, Bind Demon): it marks at Death Mark's own pace,
 * whatever the carrier's recharge. The marked monster, or null.
 */
function carryMark(world: World) {
  demonry(world).carried = { l: markLevel(world), seen: world.time };
  return markDue(world);
}

/** How long after its carrier last cast the carried mark keeps its own pace: past it, the carrier is gone from the build. */
const CARRY_HOLD = 4;

/**
 * The carried Death Mark at its own pace, checked each frame (demonUpkeep) as well as on the carrier's cast, so a
 * slower carrier never slows the mark. The marked monster, or null.
 */
function markDue(world: World) {
  const d = demonry(world),
    c = d.carried;
  if (!c || world.time - c.seen > CARRY_HOLD || world.time < d.nextMark) return null;
  // With Death Mark's own option, as its cast would (warlockMods.ts): Doom's longer recharge too.
  const { source } = world;
  world.source = 'deathMark';
  const option = castOption(world, 'deathMark');
  const target = deathMark(world, c.l, option);
  world.source = source;
  if (target) d.nextMark = world.time + markCooldown(c.l) * (option === 'doom' ? 1.4 : 1);
  return target;
}

/** Engorge's cast: each demon feeds, then bursts, a fed one at no cost. Whether any demon burst. */
function feedBurst(world: World, l: number, feast = false) {
  engorge(world, feast ? 1.6 : ENGORGE_MORE);
  const fed = demonry(world).engorged;
  const hit = boilHit(world, l, 'engorge') * 1.25 * (feast ? 0.75 : 1);
  const demons = demonsOf(world);
  if (!demons.length) return false;
  for (const m of demons) {
    if (!fed.has(m)) m.life = Math.max(1, m.life - m.maxLife * BOIL_COST);
    spawnMissile(world, spellArt(world, 'boil'), m.x, m.y);
    dealAs(world, 'fire', () => damageArea(world, m.x, m.y, BOIL_RADIUS, hit));
  }
  return true;
}

/** Blood Boil's Focused (warlockMods.ts): the demon nearest the toughest monster in reach alone bursts, at twice the life. */
function focusedBoil(world: World, hit: number | BoilParts) {
  const top = toughSpot(world),
    demons = demonsOf(world);
  if (!top || !demons.length) return false;
  const near = demons.reduce((a, m) => ((m.x - top.x) ** 2 + (m.y - top.y) ** 2 < (a.x - top.x) ** 2 + (a.y - top.y) ** 2 ? m : a));
  return boil(world, hit, 2, near);
}

/**
 * Engorge's feeding burst, as it casts or as Bind Demon carries it (HOR-4429): at the burst's own level `l`, dealt as the
 * skill whose option shapes it, Engorge's if it has one, else Blood Boil's, whose burst it carries (warlockMods.ts).
 * Bind Demon carried it as itself, so neither's option ever applied. Whether any demon burst.
 */
function carriedBurst(world: World, l: number) {
  const { source } = world;
  const boilOnly = !modOf(world.player, 'engorge') && !!modOf(world.player, 'bloodBoil');
  world.source = boilOnly ? 'bloodBoil' : 'engorge';
  let burst: boolean;
  if (boilOnly && castOption(world, 'bloodBoil') === 'focused') {
    engorge(world);
    burst = focusedBoil(world, boilHit(world, l, 'engorge') * 1.25);
  } else burst = feedBurst(world, l, !boilOnly && castOption(world, 'engorge') === 'feast');
  world.source = source;
  return burst;
}

/** Engorge: each demon near a fresh kill eats it, healed and fed for a while. Whether any ate. */
function engorge(world: World, more = ENGORGE_MORE) {
  const d = demonry(world);
  let fed = false;
  for (const m of demonsOf(world)) {
    const i = d.kills.findIndex((k) => (k.x - m.x) ** 2 + (k.y - m.y) ** 2 < ENGORGE_REACH ** 2);
    if (i < 0) continue;
    d.kills.splice(i, 1);
    m.life = Math.min(m.maxLife, m.life + m.maxLife * ENGORGE_HEAL);
    const was = d.engorged.get(m);
    if (was) m.damage /= was.more;
    m.damage *= more;
    d.engorged.set(m, { until: world.time + ENGORGE_TIME, more });
    flash(world, 0.3, m.x, m.y, (g) => g.circle(0, 0, 20).fill({ color: 0xc02020, alpha: 0.45 }));
    fed = true;
  }
  return fed;
}

export const warlock = defineClass<
  | 'miasmaBolt'
  | 'miasmaChains'
  | 'abyss'
  | 'cleave'
  | 'ringOfFire'
  | 'flameWave'
  | 'apocalypse'
  | 'sigilLethargy'
  | 'sigilRancor'
  | 'sigilDeath'
  | 'summonGoatman'
  | 'summonTainted'
  | 'summonDefiler'
  | 'deathMark'
  | 'bindDemon'
  | 'bloodBoil'
  | 'engorge'
  | 'consume'
  | 'echoingStrike'
  | 'mirroredBlades'
  | 'bladeWarp'
  | 'eldritchBlast',
  'enhancedEntropy' | 'demonicMastery' | 'bloodOath' | 'levitate' | 'psychicWard' | 'hexBane' | 'hexPurge' | 'hexSiphon'
>({
  id: 'warlock',
  name: 'Warlock',
  token: 'WK',
  weaponClass: '1HS',
  modes: { idle: 'NU', run: 'RN', cast: 'SC', death: 'DT' },
  castTime: 16 / 25,
  units: ['warGoatman', 'warTainted', 'warDefiler'],
  missiles: ['grimwardsmall', 'fireexplode', 'meteorexplode', 'meteorcenter', 'firewall', 'blessedhammer', 'warcryshockwave'],
  passives: {
    demonicMastery: {
      name: 'Demonic Mastery',
      tree: 1,
      needs: DEMON_NEEDS,
      maxLevel: 10,
      describe: `Your demons deal ${Math.round(masteryMore(1) * 100)}% more and have ${Math.round(masteryLife(1) * 100)}% more life. At levels 5 and 10, one more demon.`,
      at: (l) =>
        `Your demons deal ${Math.round(masteryMore(l) * 100)}% more and have ${Math.round(masteryLife(l) * 100)}% more life, ${1 + (l >= 5 ? 1 : 0) + (l >= 10 ? 1 : 0)} at once.`,
      apply: () => {},
    },
    bloodOath: {
      name: 'Blood Oath',
      tree: 1,
      needs: DEMON_NEEDS,
      maxLevel: 5,
      describe: `A demon takes ${Math.round(oathShare(1) * 100)}% of each hit on you, and takes ${Math.round(oathGuard(1) * 100)}% less physical damage.`,
      at: (l) => `A demon takes ${Math.round(oathShare(l) * 100)}% of each hit on you, and takes ${Math.round(oathGuard(l) * 100)}% less physical damage.`,
      apply: (p, to) => {
        if (to <= 0) return setAbsorb(p, 'bloodOath');
        setAbsorb(p, 'bloodOath', (world, damage) => {
          const demon = demonsOf(world).reduce<Minion | null>((a, m) => (!a || m.life > a.life ? m : a), null);
          if (!demon || damage <= 0) return 0;
          const taken = Math.min(demon.life - 1, damage * oathShare(oath(world)));
          if (taken <= 0) return 0;
          demon.life -= taken;
          return taken;
        });
      },
    },
    levitate: {
      name: 'Levitation Mastery',
      tree: 2,
      needs: BLOW_NEEDS,
      maxLevel: 5,
      describe: `Your weapon skills have ${Math.round(levitateCrit(1) * 100)}% chance to do double damage, and deal ${Math.round(levitateMore(1) * 100)}% more.`,
      at: (l) => `Your weapon skills have ${Math.round(levitateCrit(l) * 100)}% chance to do double damage, and deal ${Math.round(levitateMore(l) * 100)}% more.`,
      apply: (p, to, from) => {
        strikeStats(p).crit += levitateCrit(to) - levitateCrit(from);
        p.mastery.physical += levitateMore(to) - levitateMore(from);
      },
    },
    psychicWard: {
      name: 'Psychic Ward',
      tree: 2,
      maxLevel: 5,
      describe: `A mental shield soaks ${wardPool(1)} damage, and fills again ${WARD_REFILL} seconds after its last soak.`,
      at: (l) => `A mental shield soaks ${wardPool(l)} damage, and fills again ${WARD_REFILL} seconds after its last soak.`,
      apply: (p, to) => {
        if (to <= 0) {
          wards.delete(p);
          setAbsorb(p, 'psychicWard');
          return;
        }
        const was = wards.get(p);
        const max = wardPool(to);
        wards.set(p, { pool: was ? Math.min(was.pool, max) : max, max, hit: was?.hit ?? -Infinity });
        setAbsorb(p, 'psychicWard', (world, damage) => {
          const w = wards.get(world.player);
          if (!w || damage <= 0) return 0;
          const taken = Math.min(w.pool, damage);
          w.pool -= taken;
          w.hit = world.time;
          return taken;
        });
      },
    },
    hexBane: {
      name: 'Hex: Bane',
      tree: 2,
      needs: BLOW_NEEDS,
      element: 'magic',
      maxLevel: 5,
      describe: `Your weapon blows hex what they hit for ${HEX_TIME} seconds: magic damage on each blow, and ${Math.round(baneAmplify(1) * 100)}% more damage taken.`,
      at: (l) => `Your weapon blows hex what they hit for ${HEX_TIME} seconds: magic damage on each blow, and ${Math.round(baneAmplify(l) * 100)}% more damage taken.`,
      apply: () => {},
    },
    hexPurge: {
      name: 'Hex: Purge',
      tree: 2,
      needs: BLOW_NEEDS,
      element: 'magic',
      maxLevel: 5,
      describe: `A monster your blows hexed has a ${Math.round(purgeChance(1) * 100)}% chance to erupt in a magic blast when struck again.`,
      at: (l) => `A monster your blows hexed has a ${Math.round(purgeChance(l) * 100)}% chance to erupt in a magic blast when struck again.`,
      apply: () => {},
    },
    hexSiphon: {
      name: 'Hex: Siphon',
      tree: 2,
      needs: BLOW_NEEDS,
      maxLevel: 5,
      describe: `Monsters your blows hexed deal a third less damage, and each one slain gives you ${siphonLife(1)} life and mana.`,
      at: (l) => `Monsters your blows hexed deal a third less damage, and each one slain gives you ${siphonLife(l)} life and mana.`,
      apply: () => {},
    },
    enhancedEntropy: {
      name: 'Enhanced Entropy',
      tree: 3,
      element: 'magic',
      maxLevel: 5,
      describe: 'Miasma lingers 0.2 seconds longer, and the Abyss pulls from 10 further.',
      at: (l) => `Miasma lingers ${(0.2 * Math.min(20, l)).toFixed(1)} seconds longer${l >= 5 ? ' and spreads wider' : ''}, and the Abyss pulls from ${10 * Math.min(20, l)} further.`,
      // The miasma and the Abyss read its level as they cast (entropy).
      apply: () => {},
    },
  },
  update(world, dt) {
    poseBlades(world);
    updateMinions(world, dt);
    chaosUpkeep(world, dt);
    demonUpkeep(world);
    hexUpkeep(world);
    wardUpkeep(world);
  },
  skills: {

    echoingStrike: {
      name: 'Echoing Strike',
      tree: 2,
      element: 'physical',
      maxLevel: 8,
      // D2R's synergies (skills.txt EDmgSymPerCalc/DmgSymPerCalc, HOR-4429).
      synergies: [{ from: 'mirroredBlades', perLevel: 5 }, { from: 'bladeWarp', perLevel: 5 }],
      evolution: { passive: 'frw', into: 'bladeWarp' },
      cooldown: () => 1.1,
      describe: (l, card = l) => `Sends ${echoes(card)} echoes of your weapon through all in their line to the toughest monster in reach.`,
      damage: (w, l) => ({ min: echoHit(w, l), hits: echoes(l), crits: true, around: echoHit(w, l), per: 'an echo' }),
      cast(world, l) {
        // At the toughest monster in reach, through what stands before it (HOR-4429): his boss killer.
        const target = toughSpot(world);
        if (!target) return false;
        const { player } = world;
        const aim = angleTo(player, target);
        // Heavy: one echo, slower and larger, with all their damage and ECHO_HEAVY (warlockMods.ts). Fan is the
        // shared effect: shoot() fans each echo.
        const heavy = castOption(world, 'echoingStrike') === 'heavy';
        const n = heavy ? 1 : echoes(l);
        for (let i = 0; i < n; i++) {
          fire(world, 'echoingStrike', player.x, player.y, aim + (i - (n - 1) / 2) * 0.18, heavy ? 380 : 520, {
            damage: heavy ? echoHit(world, l) * echoes(l) * ECHO_HEAVY : echoHit(world, l),
            life: heavy ? 1.2 : 0.9,
            radius: heavy ? 20 : 12,
            pierce: 99,
            blow: true,
            missile: spellArt(world, 'echo'),
            onHit: (w, _p, e) => hexOn(w, e),
          });
        }
        return true;
      },
    },
    mirroredBlades: {
      name: 'Mirrored Blades',
      tree: 2,
      element: 'physical',
      maxLevel: 1,
      evolved: true,
      mode: 'A1',
      cooldown: () => 0.9,
      describe: () => `Swings your weapon with ${MIRRORS} mirrored copies around you, each at ${Math.round(MIRROR_SHARE * 100)}% of its blow.`,
      damage: (w, l) => ({ min: mirrorHit(w, l), crits: true, around: mirrorHit(w, l) * MIRROR_SHARE * MIRRORS }),
      cast(world, l) {
        const { x, y } = world.player;
        const target = nearestEnemies(world, 1, MIRROR_REACH)[0];
        if (!target) return false;
        const aim = angleTo(world.player, target);
        const hit = mirrorHit(world, l);
        // Legion: the mirrors reach farther, weaker; Twin: both swing in front with his blade, none behind.
        const option = castOption(world, 'mirroredBlades');
        const reachOf = option === 'legion' ? MIRROR_REACH * 1.4 : MIRROR_REACH;
        const facing = SimMath.atan2(2 * (target.y - y), target.x - x);
        for (const side of [-1, 0, 1]) {
          const twin = option === 'twin';
          const size = (side === 0 || twin ? MIRROR_REACH : reachOf) / 110;
          const turn = facing + side * (twin ? 0.28 : 2 * Math.PI / 3);
          bladeSweep(world, 'mirror', turn, size * (twin ? 0.83 + side * 0.16 : 1), (side + 1) / 30);
        }
        // Each blade sweeps a third of the circle: his own toward the nearest monster, the mirrors behind and aside.
        for (const e of enemiesWithin(world, x, y, reachOf)) {
          let turn = Math.abs(angleTo(world.player, e) - aim) % (2 * Math.PI);
          if (turn > Math.PI) turn = 2 * Math.PI - turn;
          const front = turn <= Math.PI / 3 && (e.x - x) ** 2 + (e.y - y) ** 2 <= (MIRROR_REACH + e.radius) ** 2;
          if (option === 'twin') {
            if (front) hexBlow(world, e, hit * (1 + 0.3 * MIRRORS));
          } else hexBlow(world, e, front ? hit : hit * (option === 'legion' ? 0.4 : MIRROR_SHARE));
        }
        return true;
      },
    },
    bladeWarp: {
      name: 'Blade Warp',
      tree: 2,
      element: 'magic',
      maxLevel: 1,
      // D2R's synergies (skills.txt EDmgSymPerCalc/DmgSymPerCalc, HOR-4429).
      synergies: [{ from: 'echoingStrike', perLevel: 24 }, { from: 'mirroredBlades', perLevel: 24 }],
      evolved: true,
      evolution: { passive: 'levitate', into: 'mirroredBlades' },
      cooldown: (l) => 4 - 0.2 * l,
      describe: () => 'Warps you to the thickest pack in a magic burst. Your hexes mark what it strikes.',
      damage: (w, l) => ({ min: warpHit(w, l) }),
      cast(world, l) {
        // Ambush: to the toughest monster in reach, for 40% more (warlockMods.ts).
        const ambush = castOption(world, 'bladeWarp') === 'ambush';
        const mark = ambush ? toughSpot(world) : packSpot(world);
        if (!mark) return false;
        const { player } = world;
        const a = angleTo(mark, player);
        const { x, y } = player;
        // He lands at the pack's edge, not inside a monster.
        relocate(player, mark.x + SimMath.cos(a) * 40, mark.y + SimMath.sin(a) * 40);
        const radius = WARP_RADIUS * areaRadius(actingMod(world));
        const travel = SimMath.hypot(player.x - x, player.y - y);
        if (travel > 24) {
          spellMotion(world, 'vanish', x, y, 0, 0.62);
          spellMotion(world, 'passage', x, y - BLADE_LIFT, SimMath.atan2(player.y - y, player.x - x), travel / 160, 1);
        }
        if (!spellMotion(world, 'warp', player.x, player.y, 0, radius / 90))
          flash(world, 0.35, player.x, player.y, (g) => g.circle(0, 0, radius).stroke({ color: 0x8a6ad8, width: 4, alpha: 0.8 }));
        // A blow of his blade: his held hexes mark what the burst strikes, as Cleave's and the echoes' (hexBlow).
        const struck = enemiesWithin(world, player.x, player.y, radius);
        const before = new Map(struck.map((e) => [e, hexesOf(world).get(e)]));
        dealAs(world, 'magic', () => damageArea(world, player.x, player.y, WARP_RADIUS, warpHit(world, l) * (ambush ? 1.4 : 1)));
        for (const e of struck) hexOn(world, e, before.get(e));
        return true;
      },
    },
    eldritchBlast: {
      name: 'Eldritch Blast',
      tree: 2,
      element: 'magic',
      maxLevel: 1,
      // D2R's synergies (skills.txt EDmgSymPerCalc/DmgSymPerCalc, HOR-4429).
      synergies: [{ from: 'bladeWarp', perLevel: 50 }, { from: 'hexPurge', perLevel: 50 }],
      evolved: true,
      cooldown: () => 1.6,
      describe: () => `Blasts every hexed monster in reach, or the ${BLAST_FRESH} nearest, with magic that steals life and mana, and renews their hexes.`,
      damage: (w, l) => ({ min: blastHit(w, l), hits: BLAST_FRESH }),
      cast(world, l) {
        const { player } = world;
        const all = hexesOf(world);
        // Focused: the toughest monster in reach alone, BLAST_FOCUSED times; Chain: each blast leaps on to one more at BLAST_LEAP.
        const option = castOption(world, 'eldritchBlast');
        let struck = enemiesWithin(world, player.x, player.y, BLAST_REACH).filter((e) => all.has(e));
        // Its three fresh blasts all on a lone monster, as every volley here (kit.ts volley).
        if (!struck.length) struck = volley(nearestEnemies(world, BLAST_FRESH, BLAST_REACH), BLAST_FRESH);
        if (option === 'focused') {
          const top = toughestOf(enemiesWithin(world, player.x, player.y, BLAST_REACH));
          struck = top ? [top] : [];
        }
        if (!struck.length) return false;
        const hit = blastHit(world, l) * (option === 'focused' ? BLAST_FOCUSED : 1);
        if (option === 'chain') {
          const leaps: Enemy[] = [];
          for (const e of struck) {
            const next = enemiesWithin(world, e.x, e.y, 200)
              .filter((o) => o !== e && !struck.includes(o) && !leaps.includes(o))
              .sort((a, b) => (a.x - e.x) ** 2 + (a.y - e.y) ** 2 - ((b.x - e.x) ** 2 + (b.y - e.y) ** 2))[0];
            if (next) leaps.push(next);
          }
          for (const e of leaps) {
            damageEnemy(world, e, hit * BLAST_LEAP);
            spawnMissile(world, spellArt(world, 'blast'), e.x, e.y);
          }
        }
        for (const e of struck) {
          const before = e.life;
          damageEnemy(world, e, hit);
          const dealt = Math.max(0, before - Math.max(0, e.life));
          if (player.life > 0) player.life = Math.min(player.maxLife, player.life + dealt * BLAST_STEAL);
          gainMana(world, dealt * BLAST_STEAL, 'leech');
          spawnMissile(world, spellArt(world, 'blast'), e.x, e.y);
          hexOn(world, e);
        }
        return true;
      },
    },
    summonTainted: {
      name: 'Summon Tainted',
      tree: 1,
      element: 'fire',
      maxLevel: 1,
      evolved: true,
      evolution: { passive: 'bloodOath', into: 'summonDefiler', keeps: true },
      cooldown: () => 1.5,
      describe: (l) => `Summons a Tainted with ${taintedLife(l)} life that hurls fire at monsters, in place of your Goatmen.`,
      damage: (w, l) => ({ min: taintedHit(w, l) * (1 + masteryMore(mastery(w))), rate: 1 / 0.9, per: 'a fireball' }),
      cast: (world, l, gear = l) =>
        raiseDemon(
          world,
          'summonTainted',
          {
            anims: summonLook(world, 'warTainted'),
            element: 'fire',
            radius: 13,
            speed: 170,
            attackRate: 0.9,
            reach: 200,
            strike: (w, m, t) => {
              spawnMissile(w, spellArt(w, 'flame'), t.x, t.y);
              const { source } = w;
              w.source = 'summonTainted';
              dealAs(w, 'fire', () => damageEnemy(w, t, m.damage));
              w.source = source;
            },
          },
          { life: taintedLife(l), damage: taintedHit(world, l) },
          gear,
        ),
    },
    summonDefiler: {
      name: 'Summon Defiler',
      tree: 1,
      element: 'physical',
      maxLevel: 1,
      evolved: true,
      cooldown: () => 1.5,
      describe: (l) =>
        `Summons a Defiler with ${defilerLife(l)} life that links up to ${LINK_MOST} monsters near it: each shares ${Math.round(LINK_SHARE * 100)}% of what it takes among the rest; its blows cleave for ${Math.round(DEMON_CLEAVE * 100)}%.`,
      damage: (w, l) => ({ min: defilerHit(w, l) * (1 + masteryMore(mastery(w))), rate: 1 / 0.6, per: 'a blow' }),
      cast: (world, l, gear = l) =>
        raiseDemon(
          world,
          'summonDefiler',
          {
            anims: summonLook(world, 'warDefiler'),
            radius: 15,
            speed: 160,
            attackRate: 0.6,
            reach: 46,
            // Bond: what its blow strikes takes more from every source a while, an act boss too (warlockMods.ts).
            strike: (w, m, t) => {
              demonCleave(w, m, t);
              if (castOption(w, 'summonDefiler') === 'bond' && t.rank !== 'normal') curse(w, t, BOND_MORE, BOND_TIME, undefined, 'defilerBond');
            },
          },
          { life: defilerLife(l), damage: defilerHit(world, l) },
          gear,
        ),
    },
    deathMark: {
      name: 'Death Mark',
      tree: 1,
      element: 'magic',
      maxLevel: 8,
      // Blood Boil carries the mark (carryMark), so Death Mark never comes back beside it.
      evolution: { passive: 'bloodOath', into: 'bloodBoil', keeps: true },
      castOverlay: 'warlock_shadow_cast_1',
      cooldown: markCooldown,
      describe: (l) => `Marks the toughest monster near you for ${markTime(l)} s: it takes ${Math.round(markMore(l) * 100)}% more damage. Your demons warp to it.`,
      cast(world, l) {
        const target = deathMark(world, l, castOption(world, 'deathMark'));
        // Its pace carries on into its evolution: Blood Boil marks next when Death Mark would have.
        if (target) demonry(world).nextMark = world.time + markCooldown(l);
        return !!target;
      },
    },
    bindDemon: {
      name: 'Bind Demon',
      tree: 1,
      element: 'magic',
      maxLevel: 1,
      evolved: true,
      castOverlay: 'warlock_shadow_cast_1',
      cooldown: () => 2.2,
      describe: () =>
        `Marks and feeds as Engorge does, and binds an injured demon in reach to fight for you, one at a time, with ${BIND_LIFE} times its life and ${Math.round((BIND_STRONG - 1) * 100)}% more damage.`,
      cast(world, l) {
        // It carries the line below it: the mark at Death Mark's pace, and Engorge's feeding burst.
        // The mark first, so the demons warp to it, then they feed and burst there.
        const mark = !!carryMark(world);
        const marked = carriedBurst(world, l) || mark;
        // Dominate: two bound at once, each weaker; Thrall: far tougher, but binding fails more (warlockMods.ts).
        const option = castOption(world, 'bindDemon');
        const most = option === 'dominate' ? 2 : 1;
        const scale = option === 'dominate' ? 0.6 : 1;
        if (minionsOf(world, 'bindDemon').length >= most) return marked;
        const prey = enemiesWithin(world, world.player.x, world.player.y, TARGET_RANGE)
          .filter((e) => !e.dead && e.type.demon && !actBossFight(e) && e.rank !== 'breakable' && e.type.speed > 0 && e.life < e.maxLife * BIND_INJURED)
          .sort((a, b) => b.maxLife - a.maxLife)[0];
        if (!prey || simRandom() >= (option === 'thrall' ? 0.35 : BIND_CHANCE)) return marked;
        const hit = (prey.type.melee[0]?.damage ?? prey.type.ranged[0]?.damage ?? 10) * prey.might * BIND_STRONG * scale;
        world.monsters.hold(prey.look, world.time + 3600);
        const bound = spawnMinion(
          world,
          {
            group: 'bindDemon',
            anims: monsterLook(prey.look ?? prey.type.look, world.monsters.raisedArt(prey.look)),
            life: prey.maxLife * (option === 'thrall' ? 5 : BIND_LIFE) * scale,
            damage: hit,
            radius: 14,
            speed: Math.max(130, prey.type.speed),
            attackRate: 0.8,
            reach: 44,
            tint: 0xc080ff,
          },
          prey.x,
          prey.y,
        );
        spawnMissile(world, spellArt(world, 'summon'), prey.x, prey.y);
        spawnMissile(world, 'warlockchain', bound.x, bound.y, { follow: bound, duration: 0.9 });
        prey.dead = true;
        prey.sprite.destroy();
        return true;
      },
    },
    bloodBoil: {
      name: 'Blood Boil',
      tree: 1,
      element: 'fire',
      maxLevel: 1,
      // D2R's synergies (skills.txt EDmgSymPerCalc to its fire, DmgSymPerCalc to its physical), each to its own part.
      synergies: [{ from: 'bloodOath', perLevel: 20, part: 'fire' }, { from: 'engorge', perLevel: 20, part: 'physical' }],
      evolved: true,
      evolution: { passive: 'replenish', into: 'engorge', keeps: true },
      castOverlay: 'warlock_fire_cast_1',
      cooldown: (l) => 2.6 - 0.1 * l,
      describe: () => `Marks as Death Mark does, and each of your demons spends ${Math.round(BOIL_COST * 100)}% of its life to burst around it, half physical and half fire.`,
      damage: (w, l) => {
        const { physical, fire } = boilParts(w, l);
        return { min: physical + fire, per: "a demon's burst" };
      },
      cast(world, l) {
        const marked = !!carryMark(world);
        // Focused: only the demon nearest the toughest monster in reach boils, 2.2 times, at twice the life (warlockMods.ts).
        if (castOption(world, 'bloodBoil') !== 'focused') return boil(world, boilParts(world, l)) || marked;
        return focusedBoil(world, boilParts(world, l)) || marked;
      },
    },
    engorge: {
      name: 'Engorge',
      tree: 1,
      element: 'fire',
      maxLevel: 1,
      evolved: true,
      evolution: { passive: 'demonicMastery', into: 'bindDemon', keeps: true },
      castOverlay: 'warlock_fire_cast_1',
      cooldown: () => 2.2,
      describe: () =>
        `Marks as Death Mark does. Demons eat kills (healed ${Math.round(ENGORGE_HEAL * 100)}%, ${Math.round((ENGORGE_MORE - 1) * 100)}% more damage for ${ENGORGE_TIME} s), then all burst: free if fed, else ${Math.round(BOIL_COST * 100)}% life.`,
      damage: (w, l) => ({ min: boilHit(w, l, 'engorge') * 1.25, per: "a demon's burst" }),
      cast(world, l) {
        const marked = !!carryMark(world);
        // Feast: a fed demon deals 60% more, not 30%, and the burst 25% less (warlockMods.ts).
        return carriedBurst(world, l) || marked;
      },
    },
    consume: {
      name: 'Consume',
      tree: 1,
      element: 'fire',
      maxLevel: 8,
      needs: DEMON_NEEDS,
      castOverlay: 'warlock_fire_cast_1',
      cooldown: (l) => 6 - 0.2 * l,
      describe: () =>
        `Feeds and bursts your demons for free; with two or more, sacrifices the most wounded, healing you ${Math.round(CONSUME_HEAL * 100)}% of its maximum life.`,
      damage: (w, l) => ({ min: boilHit(w, l) * 2.5, per: 'the sacrifice' }),
      cast(world, l) {
        engorge(world);
        const demons = demonsOf(world);
        if (!demons.length) return false;
        boil(world, boilHit(world, l) * 1.25, 0);
        // Never his last demon: with one, it feeds and boils only.
        if (demons.length < 2) return true;
        const weakest = demons.reduce((a, m) => (m.life / m.maxLife < a.life / a.maxLife ? m : a));
        const { player } = world;
        // Martyr: it heals 60% of the sacrifice's life, its burst 30% less (warlockMods.ts).
        const martyr = castOption(world, 'consume') === 'martyr';
        if (player.life > 0) player.life = Math.min(player.maxLife, player.life + weakest.maxLife * (martyr ? 0.6 : CONSUME_HEAL));
        spawnMissile(world, spellArt(world, 'sacrifice'), weakest.x, weakest.y);
        dealAs(world, 'fire', () => damageArea(world, weakest.x, weakest.y, CONSUME_RADIUS, boilHit(world, l) * 2.5 * (martyr ? 0.7 : 1)));
        killMinion(weakest);
        return true;
      },
    },
    summonGoatman: {
      name: 'Summon Goatman',
      tree: 1,
      element: 'physical',
      maxLevel: 8,
      cooldown: () => 1.5,
      evolution: { passive: 'demonicMastery', into: 'summonTainted', keeps: true },
      describe: (l) => `Summons a Goatman with ${goatLife(l)} life to fight at your side; its blows cleave for ${Math.round(DEMON_CLEAVE * 100)}%.`,
      damage: (w, l) => ({ min: goatHit(w, l) * (1 + masteryMore(mastery(w))), rate: 2, per: 'a blow' }),
      cast: (world, l, gear = l) =>
        raiseDemon(world, 'summonGoatman', { anims: summonLook(world, 'warGoatman'), radius: 13, speed: 185, attackRate: 0.5, reach: 44, strike: demonCleave }, { life: goatLife(l), damage: goatHit(world, l) }, gear),
    },
    cleave: {
      name: 'Cleave',
      tree: 2,
      element: 'physical',
      maxLevel: 8,
      mode: 'A1',
      evolution: { passive: 'psychicWard', into: 'eldritchBlast' },
      cooldown: (l) => 0.85 - 0.05 * l,
      describe: () => 'Sweeps your floating weapon through the monsters in front of you.',
      damage: (w, l) => ({ min: bladeHit(w, l), crits: true }),
      cast(world, l) {
        const { x, y } = world.player;
        const target = nearestEnemies(world, 1, reach)[0];
        if (!target) return false;
        const dx = target.x - x,
          dy = target.y - y;
        const hit = bladeHit(world, l);
        // Whirl: all around him; Heavy: the nearest monster alone, 60% more (warlockMods.ts).
        const option = castOption(world, 'cleave');
        const aim = SimMath.atan2(2 * dy, dx);
        if (option === 'whirl') {
          bladeSweep(world, 'cleave', aim, reach / 110);
          bladeSweep(world, 'cleave', aim + Math.PI, reach / 110);
        } else if (option === 'heavy') {
          bladeSweep(world, 'heavy', aim, Math.min(1, (SimMath.hypot(dx, dy) + 32) / 106));
        } else bladeSweep(world, 'cleave', aim, reach / 110);
        if (option === 'heavy') {
          hexBlow(world, target, hit * 1.6);
          return true;
        }
        for (const e of enemiesWithin(world, x, y, reach)) {
          if (option === 'whirl' || (e.x - x) * dx + (e.y - y) * dy >= 0) hexBlow(world, e, hit);
        }
        return true;
      },
    },
    miasmaBolt: {
      name: 'Miasma Bolt',
      tree: 3,
      element: 'magic',
      maxLevel: 8,
      // D2R's synergies (skills.txt EDmgSymPerCalc/DmgSymPerCalc, HOR-4429).
      synergies: [{ from: 'miasmaChains', perLevel: 10 }, { from: 'abyss', perLevel: 10 }],
      castOverlay: 'warlock_shadow_cast_1',
      evolution: { passive: 'fcr', into: 'miasmaChains' },
      cooldown: (l) => 1 - 0.06 * l,
      describe: () => 'Fires a bolt that leaves a cloud of magic damage for 1 second.',
      damage: (w, l) => ({ min: boltHit(w, l), per: 'a bolt' }),
      cast(world, l) {
        const target = nearestEnemies(world, 1, TARGET_RANGE)[0];
        if (!target) return false;
        const { player } = world;
        const damage = boltHit(world, l);
        shoot(world, 'miasmaBolt', player.x, player.y, angleTo(player, target), 420, {
          damage,
          life: 1.25,
          radius: 7,
          missile: spellArt(world, 'bolt'),
          onHit: (w, p) => miasma(w, p.x, p.y, damage * BOLT_MIASMA),
        });
        return true;
      },
    },
    miasmaChains: {
      name: 'Miasma Chain',
      tree: 3,
      element: 'magic',
      maxLevel: 1,
      // D2R's synergies (skills.txt EDmgSymPerCalc/DmgSymPerCalc, HOR-4429).
      synergies: [{ from: 'miasmaBolt', perLevel: 10 }, { from: 'abyss', perLevel: 10 }],
      evolved: true,
      castOverlay: 'warlock_shadow_cast_1',
      evolution: { passive: 'enhancedEntropy', into: 'abyss' },
      cooldown: () => 1.4,
      describe: (l, card = l) => `Binds up to ${chainCount(card)} monsters with chains of shadow that strike them and leave miasma where they hold.`,
      damage: (w, l) => ({ min: chainHit(w, l), hits: chainCount(l), per: 'a chain' }),
      cast(world, l) {
        const { player } = world;
        // Wide Net: three more bound; Tether: the two toughest in reach alone, 60% more (warlockMods.ts).
        const option = castOption(world, 'miasmaChains');
        const bound =
          option === 'tether'
            ? volley(enemiesWithin(world, player.x, player.y, CHAIN_RANGE).sort((a, b) => b.maxLife - a.maxLife).slice(0, 2), chainCount(l))
            : // A lone boss takes every chain, as every volley here (kit.ts volley): D2R's chains leap on, each to the
              // next monster, and one alone holds them all. Wide Net's three more find more monsters, never a boss twice.
              volley(nearestEnemies(world, chainCount(l) + (option === 'wideNet' ? 3 : 0), CHAIN_RANGE), chainCount(l));
        if (!bound.length) return false;
        const hit = chainHit(world, l) * (option === 'tether' ? TETHER_MORE : 1);
        for (const e of bound) {
          damageEnemy(world, e, hit);
          miasma(world, e.x, e.y, hit * CHAIN_MIASMA);
          const ex = e.x - player.x,
            ey = e.y - player.y;
          if (!spellMotion(world, 'tether', player.x, player.y, SimMath.atan2(ey, ex), SimMath.hypot(ex, ey) / 160, 1))
            flash(world, 0.3, player.x, player.y, (g) => g.moveTo(0, 0).lineTo(ex, ey).stroke({ color: 0x7a3aa8, width: 3, alpha: 0.8 }));
        }
        return true;
      },
    },
    abyss: {
      name: 'Abyss',
      tree: 3,
      element: 'magic',
      maxLevel: 1,
      // D2R's synergies (skills.txt EDmgSymPerCalc/DmgSymPerCalc, HOR-4429).
      synergies: [{ from: 'miasmaBolt', perLevel: 10 }, { from: 'miasmaChains', perLevel: 10 }],
      evolved: true,
      castOverlay: 'warlock_shadow_cast_1',
      cooldown: () => 3,
      describe: () => 'Tears a rift under the thickest pack that pulls monsters in for 2 seconds, then collapses on them.',
      damage: (w, l) => ({ min: abyssHit(w, l) }),
      cast(world, l) {
        // Singularity: under the toughest monster in reach, narrower, 60% more (warlockMods.ts).
        const singularity = castOption(world, 'abyss') === 'singularity';
        const mark = singularity ? toughSpot(world) : packSpot(world);
        if (!mark) return false;
        const radius = abyssRadius(world) * (singularity ? 0.6 : 1);
        // Its option's area on the tear's reach here; the ground's art scales itself (spawnZone).
        const reachOf = radius * areaRadius(actingMod(world));
        field(world).abysses.push({ x: mark.x, y: mark.y, radius: reachOf, until: world.time + ABYSS_PULL, damage: abyssHit(world, l) * (singularity ? 1.6 : 1) });
        spawnZone(world, mark.x, mark.y, radius * 0.6, 0, ABYSS_PULL, spellArt(world, 'tear'), { fit: 1, flat: true, color: 0x3a1a5a });
        return true;
      },
    },
    ringOfFire: {
      name: 'Ring of Fire',
      tree: 3,
      element: 'fire',
      maxLevel: 8,
      // D2R's synergies (skills.txt EDmgSymPerCalc/DmgSymPerCalc, HOR-4429).
      synergies: [{ from: 'flameWave', perLevel: 10 }, { from: 'apocalypse', perLevel: 10 }],
      castOverlay: 'warlock_fire_cast_1',
      evolution: { passive: 'frw', into: 'flameWave' },
      cooldown: (l) => 3 - 0.15 * l,
      describe: () => 'Sends a ring of fire out in every direction.',
      damage: (w, l) => ({ min: flameHit(w, l) }),
      cast(world, l) {
        const radius = ringRadius(l);
        if (!nearestEnemies(world, 1, radius).length) return false;
        const index = world.rings.length;
        spawnRing(world, world.player.x, world.player.y, radius, flameHit(world, l), 0xff6010, spellArt(world, 'ring'));
        // Project the path, leaving each upright flame and the damage radius intact.
        const ring = world.rings[index];
        if (warlockColors(world) && ring) {
          if (ring.anim) ring.coast = { seconds: 0.25, alpha: ring.gfx.alpha };
          ring.gfx.scale.y = 0.5;
          for (const flame of ring.gfx.children) flame.scale.y = 2;
        }
        return true;
      },
    },
    flameWave: {
      name: 'Flame Wave',
      tree: 3,
      element: 'fire',
      maxLevel: 1,
      // D2R's synergies (skills.txt EDmgSymPerCalc/DmgSymPerCalc, HOR-4429).
      synergies: [{ from: 'ringOfFire', perLevel: 15 }, { from: 'apocalypse', perLevel: 15 }],
      evolved: true,
      castOverlay: 'warlock_fire_cast_1',
      evolution: { passive: 'replenish', into: 'apocalypse' },
      cooldown: () => 2.2,
      describe: () => 'Rolls a wall of fire at the thickest pack, burning the ground behind it for 2 seconds.',
      damage: (w, l) => ({ min: waveHit(w, l) }),
      cast(world, l) {
        const mark = packSpot(world);
        if (!mark) return false;
        const { player } = world;
        const a = angleTo(player, mark);
        const half = WAVE_HALF * areaRadius(actingMod(world));
        field(world).waves.push({ half, x: player.x, y: player.y, dx: SimMath.cos(a), dy: SimMath.sin(a), until: world.time + WAVE_LIFE, damage: waveHit(world, l), hit: new Set(), laid: 0 });
        return true;
      },
    },
    apocalypse: {
      name: 'Apocalypse',
      tree: 3,
      element: 'fire',
      maxLevel: 1,
      // D2R's synergies (skills.txt EDmgSymPerCalc/DmgSymPerCalc, HOR-4429).
      synergies: [{ from: 'ringOfFire', perLevel: 10 }, { from: 'flameWave', perLevel: 10 }],
      evolved: true,
      castOverlay: 'warlock_fire_cast_1',
      cooldown: () => 4.5,
      describe: () => `Rains ${APOCALYPSE_STRIKES} strikes of hellfire on the monsters around you, each ignoring ${APOCALYPSE_CUT}% of their fire resistance.`,
      damage: (w, l) => ({ min: apocalypseHit(w, l), hits: APOCALYPSE_STRIKES, per: 'a strike', around: apocalypseHit(w, l) }),
      cast(world, l) {
        const { player } = world;
        // Comet: every strike on the toughest monster in reach, COMET_MORE (warlockMods.ts); Wider each strike's blast.
        const comet = castOption(world, 'apocalypse') === 'comet';
        const near = enemiesWithin(world, player.x, player.y, APOCALYPSE_RADIUS);
        if (!near.length) return false;
        const top = comet ? toughestOf(near) : null;
        // Each strike on a monster of those in reach, as many apart as there are; a lone one takes them all.
        const pool = [...near];
        const picks: Enemy[] = [];
        while (picks.length < APOCALYPSE_STRIKES && pool.length) picks.push(pool.splice(Math.floor(simRandom() * pool.length), 1)[0]);
        const targets = top ? Array.from({ length: APOCALYPSE_STRIKES }, () => top) : volley(picks, APOCALYPSE_STRIKES);
        const blast = APOCALYPSE_BLAST * areaRadius(actingMod(world));
        const hit = apocalypseHit(world, l) * (comet ? COMET_MORE : 1);
        for (const t of targets) {
          spawnMissile(world, spellArt(world, 'flame'), t.x, t.y);
          for (const e of enemiesWithin(world, t.x, t.y, blast)) {
            // damageEnemy applies the combined resisted share. Add only the fire portion's
            // extra damage, so the converted half never benefits from the fire cut.
            const res = resistance(world, e, 'fire');
            const fire = 1 - (actingMod(world)?.convert?.share ?? 0);
            const extra = res >= 100 ? 0 : fire * Math.min(APOCALYPSE_CUT, res + 100) / 100;
            const share = hitShare(world, e);
            damageEnemy(world, e, share > 0 ? hit * (1 + extra / share) : hit);
          }
        }
        if (!spellMotion(world, 'inferno', player.x, player.y, 0, APOCALYPSE_RADIUS / 91))
          flash(world, 0.5, player.x, player.y, (g) => g.circle(0, 0, APOCALYPSE_RADIUS).stroke({ color: 0xff4010, width: 4, alpha: 0.7 }));
        return true;
      },
    },
    sigilLethargy: {
      name: 'Sigil: Lethargy',
      tree: 3,
      element: 'magic',
      maxLevel: 8,
      offerWeight: 0.6,
      evolution: { passive: 'telekinesis', into: 'sigilRancor', keeps: true },
      cooldown: () => SIGIL_LIFE + 1,
      describe: (l, card = l) =>
        `A sigil ${sigilRadius(card) * 2} wide under the thickest pack for ${SIGIL_LIFE} seconds: monsters in it act ${LETHARGY_SLOW * 100}% slower.`,
      cast: (world, l) => laySigil(world, 'lethargy', l),
    },
    sigilRancor: {
      name: 'Sigil: Rancor',
      tree: 3,
      element: 'magic',
      maxLevel: 1,
      evolved: true,
      offerWeight: 0.6,
      evolution: { passive: 'vitality', into: 'sigilDeath', keeps: true },
      cooldown: () => SIGIL_LIFE + 1,
      describe: () => `A sigil under the thickest pack for ${SIGIL_LIFE} seconds slows the monsters in it, and they may strike one another.`,
      cast: (world, l) => laySigil(world, 'rancor', l),
    },
    sigilDeath: {
      name: 'Sigil: Death',
      tree: 3,
      element: 'fire',
      maxLevel: 1,
      evolved: true,
      offerWeight: 0.6,
      cooldown: () => SIGIL_LIFE + 1,
      describe: () =>
        `Lays a sigil that slows and enrages, and slays the monsters in it under ${Math.round(DEATH_SHARE * 100)}% of their life (${Math.round(DEATH_SHARE * DEATH_ELITE * 100)}% a champion or unique) in a burst of fire. Never an act boss.`,
      cast: (world, l) => laySigil(world, 'death', l),
    },
  },
});
