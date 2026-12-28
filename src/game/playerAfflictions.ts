import { Sprite } from 'pixi.js';
import { play } from './audio.ts';
import { terrorCaps } from './terrorCaps.ts';
import { PROBE, probePoisoned } from './balanceProbe.ts';
import { notePoisoned } from './deathCause.ts';
import type { HitEffect } from './bestiary.ts';
import { resisted, resistPenaltyOf } from './combat.ts';
import { DIFFICULTY } from './difficulty.ts';
import { spawnMissile } from './effects.ts';
import { speedPercent } from './frw.ts';
import { classMissile } from './monsterBank.ts';
import { updatePotionStates } from './potionStates.ts';
import type { Afflictions, Element, Missile, World } from './types.ts';
import { simRandom } from './simRandom.ts';

/**
 * What monsters leave on the player (afflictions.ts is the other way round: poison and curses on monsters), the D2 way: poison ticks down (and turns her green), cold slows her (blue), and a
 * Cursed monster's Amplify Damage takes 100 off her Damage Reduced, with the curse floating over her head (HOR-3978:
 * states.txt's overlays, drawOverlays).
 */

/**
 * A chill's points off her speed's sum (D2MOO SUnitDmg.cpp SUNITDMG_GetColdEffect: −50 STAT_VELOCITYPERCENT on a
 * player); it doesn't stack with itself, the longest wins. Decrepify's are skills.txt's aurastat1 velocitypercent par5
 * (−50), and the web keeps its half of a base speed as points too (HOR-1067).
 */
const CHILL_VELOCITY = 50;
const DECREPIFY_VELOCITY = 50;
const WEB_VELOCITY = 50;
/** D2's floor on a unit's speed, in percent of its base (Units.cpp UNITS_UpdateRunWalkAnimRateAndVelocity). */
const MIN_VELOCITY = 25;
const AMPLIFY_SECONDS = 6;
/** Amplify Damage's points off her Damage Reduced (skills.txt aurastat1 damageresist −par5, par5 100). */
export const AMPLIFY_RESIST = 100;
/** Decrepify's (aurastat3 damageresist par5, −50), with its 50 off her speed (CHILL_VELOCITY's), for this long. */
export const DECREPIFY_RESIST = 50;
const DECREPIFY_SECONDS = 5;
const POISON_TINT = 0x70ff70;
const CHILL_TINT = 0x8fc8ff;
const FROZEN_TINT = 0x5a8cff;
/** The curse a monster puts on the player, with its states.txt sound and overlay. */
const CURSES = {
  amplify: { sound: 'curse.amplify', overlay: 'curseamplifydamage' },
  decrepify: { sound: 'curse.decrepify', overlay: 'cursedecrepify' },
};
export type PlayerCurse = keyof typeof CURSES;
/** states.txt's overlay for a monster's Conviction on her (Conviction's auratargetstate), drawn behind her as on its bearer. */
const CONVICTION_OVERLAY = 'convictionback';

/**
 * The overlays D2 draws on her for what monsters put on her (HOR-3978): her curse's and a monster's Conviction's, from
 * the classes' missiles (missiles.json), which hold overlay.txt's art under these names. The monsters' pack holds D2's
 * Decrepify cast (missiles.txt's `cursedecrepify`, the CurseArea) under the overlay's name, and an Oblivion Knight's
 * Decrepify put that over her for a moment and never its overlay. The act loads them with its monsters (stage.ts), as
 * the monsters' aura overlays (monsterAuras.ts OVERLAY_SHEETS).
 */
export const HERO_OVERLAY_SHEETS = [CURSES.amplify.overlay, CURSES.decrepify.overlay, CONVICTION_OVERLAY];

/**
 * What's drawn on her now, kept beside the world and out of World.afflictions (HOR-3978): the checksum hashes those, and
 * the overlay is there only where its art is in, which a replay never has. Her curse's overlay plays as a missile
 * (its light on the floor with it), Conviction's as a sprite under her.
 */
interface Drawn {
  curse: Missile | null;
  conviction: Sprite | null;
  time: number;
}
const drawnOn = new WeakMap<World, Drawn>();

function drawn(world: World): Drawn {
  let d = drawnOn.get(world);
  if (!d) drawnOn.set(world, (d = { curse: null, conviction: null, time: 0 }));
  return d;
}

/** Ends her curse's overlay before its loop is out: a new curse replaced it, it ran out, or a Resurrect lifted it. */
function endCurseOverlay(world: World) {
  const shown = drawnOn.get(world)?.curse;
  if (shown && !shown.dead) shown.duration = 0;
}

/**
 * Her curse's overlay over her head while Amplify Damage or Decrepify lasts, played again each time a loop ends (D2
 * plays it once; monsters' loop here too, afflictions.ts), and Conviction's under her while she stands in one.
 */
function drawOverlays(world: World, dt: number) {
  const a = world.afflictions;
  const d = drawn(world);
  const { player } = world;
  const curse: PlayerCurse | null = a.amplify > 0 ? 'amplify' : a.decrepify > 0 ? 'decrepify' : null;
  if (curse && (!d.curse || d.curse.dead)) {
    const { overlay } = CURSES[curse];
    const anim = classMissile(overlay);
    const shown = anim && spawnMissile(world, overlay, player.x, player.y, { follow: player, side: 'foe', anim }) ? world.missiles.at(-1) : null;
    d.curse = shown?.anim === anim ? shown! : null;
  } else if (!curse) {
    // Gone with the curse, as D2 takes a state's overlay off with it.
    endCurseOverlay(world);
    d.curse = null;
  }
  d.time += dt;
  const anim = (a.convictionLeft ?? 0) > 0 ? classMissile(CONVICTION_OVERLAY) : null;
  if (!anim) {
    d.conviction?.destroy();
    d.conviction = null;
    return;
  }
  if (!d.conviction || d.conviction.destroyed) {
    d.conviction = new Sprite(anim.frames[0][0]);
    d.conviction.anchor.set(anim.anchorX, anim.anchorY);
    d.conviction.blendMode = anim.blend;
    world.layer.addChild(d.conviction);
  }
  d.conviction.texture = anim.frames[0][Math.floor(d.time * anim.fps) % anim.framesPerDirection];
  d.conviction.position.set(player.x, player.y);
  d.conviction.zIndex = player.y - 0.5;
}

export function newPlayerAfflictions(): Afflictions {
  return {
    poison: { dps: 0, left: 0 },
    chill: 0,
    frozen: 0,
    amplify: 0,
    decrepify: 0,
    conviction: 0,
    convictionLeft: 0,
    holyFreeze: 0,
    holyFreezeLeft: 0,
    manaBurnt: 0,
    webbed: 0,
  };
}

/**
 * D2's mana pool at a character's `level`, for Mana Burn's share of it: charstats.txt 1.14's seven classes' starting
 * mana (10-35, 21 on average) and their ManaPerLevel (1-2, 1.6 on average), with no Energy spent.
 */
export const d2ManaPool = (level: number) => 21 + 1.6 * Math.max(0, level - 1);

/**
 * A Mana Burn blow that landed (HOR-455): it drains `mana` of D2's mana (D2MOO MONSTERUNIQUE_UMod25_ManaSteal's
 * STAT_MANADRAINMINDAM). There's no mana here, but what it pays for, her skills, waits on it: the share of a D2 pool it
 * took sets each of her skills' recharge back by that share of its cooldown (skills.ts updateSkills).
 */
export function burnMana(world: World, mana: number) {
  if (mana <= 0) return;
  const a = world.afflictions;
  a.manaBurnt = Math.min(1, (a.manaBurnt ?? 0) + mana / d2ManaPool(world.player.level ?? 1));
  a.manaBurnShown = MANA_BURN_SHOWN;
}

/** How long the HUD's debuff row shows Mana Burn after its last blow (HOR-1722): D2's drain is instant, with no state. */
export const MANA_BURN_SHOWN = 3;

/** Takes Mana Burn's drain since the last frame (skills.ts), as a share of a pool. */
export function takeManaBurnt(world: Pick<World, 'afflictions'>) {
  const a = world.afflictions;
  const burnt = a?.manaBurnt ?? 0;
  if (burnt) a.manaBurnt = 0;
  return burnt;
}

const HIT_ELEMENTS: Record<HitEffect['type'], Element> = { fire: 'fire', cold: 'cold', ltng: 'lightning', pois: 'poison' };

/** The damage type of an elemental hit's extra damage, for the hero's resistances (hurtPlayer). */
export function hitElement(effect: HitEffect | null): Element | null {
  return effect ? HIT_ELEMENTS[effect.type] : null;
}

/** Applies an elemental hit's lasting part; returns its instant extra damage. */
export function afflict(world: World, effect: HitEffect | null) {
  // Some monsters' elements come with only a share of their hits (HitEffect.chance).
  if (!effect || (effect.chance !== undefined && simRandom() >= effect.chance)) return 0;
  const a = world.afflictions;
  switch (effect.type) {
    case 'pois': {
      // D2 poison doesn't stack: a stronger or longer dose replaces the current one. Gear's Poison Length Reduced
      // shortens it, the difficulty's resistance penalty in it (poisonLength, HOR-1058).
      const duration = effect.duration * poisonLength(world);
      if (effect.damage * duration >= a.poison.dps * a.poison.left) {
        a.poison = { dps: effect.damage, left: duration };
        notePoisoned(world);
        if (PROBE) probePoisoned();
      }
      return 0;
    }
    case 'cold':
      // Gear's Cannot Be Frozen keeps the cold's damage off her pace. Her cold resistance sets its length (coldLength,
      // HOR-1057); D2's MonsterColdDivisor shortens chills on monsters, not on her (HOR-448, difficulty.ts coldDivisor).
      if (!world.player.cannotBeFrozen) a.chill = Math.max(a.chill, effect.duration * coldLength(world));
      if (effect.freeze) freezePlayer(world, effect.freeze);
      return effect.damage;
    default:
      return effect.damage;
  }
}

/**
 * A Cursed monster's hit (Amplify Damage) or an Oblivion Knight's Decrepify, with D2's cast flash and the curse over her
 * head. D2 shows one curse at a time: a new one replaces the other.
 */
export function cursePlayer(world: World, curse: PlayerCurse = 'amplify') {
  const a = world.afflictions;
  if (a[curse] <= 0) {
    play(CURSES[curse].sound);
    spawnMissile(world, 'curse_hit', world.player.x, world.player.y, { follow: world.player, side: 'foe' });
    endCurseOverlay(world);
  }
  // Their full length on every difficulty: D2's AiCurseDivisor shortens the hero's mind-taking curses on monsters,
  // never a monster's on her (HOR-448, difficulty.ts curseDivisor). Her curse_resistance does (Fade's, HOR-5213).
  const length = 1 - Math.min(100, Math.max(0, world.player.curseResist ?? 0)) / 100;
  a.amplify = curse === 'amplify' ? AMPLIFY_SECONDS * length : 0;
  a.decrepify = curse === 'decrepify' ? DECREPIFY_SECONDS * length : 0;
}

/**
 * A monster's freeze of `seconds` on the hero (the Summoner's Glacial Spike, a Carver Shaman's ice, Diablo's Cold
 * Touch) chills the hero for that long, and never stands the hero still (HOR-8238, the owner, 2 Dec: "should be same as
 * D2"): D2 1.14d puts only the cold state on a player a freeze lands on, for the freeze's length, and freezes monsters
 * alone. The length is a chill's (coldLength, HOR-1057: cold resistance with the difficulty's penalty, Half Freeze
 * Duration), with no difficulty divisor (HOR-448), and Cannot Be Frozen stops it.
 */
export function freezePlayer(world: World, seconds: number) {
  const a = world.afflictions;
  if (world.player.cannotBeFrozen) return;
  a.chill = Math.max(a.chill, seconds * coldLength(world));
}

/** Gear's Half Freeze Duration (HOR-754): a chill's and a freeze's length on her, halved, however many items give it. */
const halfFreeze = (world: World) => (world.player.halfFreeze ? 0.5 : 1);

/**
 * The share of a chill's or a freeze's length she's held for (HOR-1057): D2MOO SUnitDmg.cpp sgDamageStatTable's cold
 * and freeze length rows resist by her cold resistance, which SUNITDMG_ApplyResistancesAndAbsorb takes with the
 * difficulty's ResistPenalty (and a Conviction she stands in), within −100 and her maximum: (100 − resistance)% of it.
 * With none on Hell it's twice as long, capped at 75% a quarter. Then Half Freeze Duration.
 */
export const coldLength = (world: World) => resisted(world.player, 'cold', resistPenaltyOf(world, 'cold'), terrorCaps(world)) * halfFreeze(world);

/** D2's bounds on Poison Length Reduced with the penalty in it (sgDamageStatTable's Plen row). */
const MIN_POISON_LENGTH = -100;
const MAX_POISON_LENGTH = 75;

/**
 * The share of a poison's length she's poisoned for (HOR-1058): sgDamageStatTable's poison length row resists by
 * gear's Poison Length Reduced, which SUNITDMG_ApplyResistancesAndAbsorb takes with the difficulty's ResistPenalty
 * (−40 Nightmare, −100 Hell), within −100 and 75: (100 − that)%. With none Hell's poison lasts twice as long, with 75%
 * 1.25 times.
 */
export function poisonLength(world: World) {
  const reduced = (world.player.poisonLengthReduced ?? 0) + DIFFICULTY[world.difficulty].resistPenalty;
  return 1 - Math.max(MIN_POISON_LENGTH, Math.min(MAX_POISON_LENGTH, reduced)) / 100;
}

/**
 * The points a monster's curse takes off her Damage Reduced (HOR-1012): Amplify Damage's 100, Decrepify's 50. D2's
 * curses lower STAT_DAMAGERESIST, the stat Damage Reduced % is, so they come off her sum before its 50% cap
 * (combat.ts physicalTaken): at the cap an amped hero takes 150% of a blow, not 100%.
 */
export function cursedResist(world: World) {
  const a = world.afflictions;
  return a.amplify > 0 ? AMPLIFY_RESIST : a.decrepify > 0 ? DECREPIFY_RESIST : 0;
}

/**
 * Multiplies the player's movement speed (Player.speed, her pool's sum) by what her slows leave of it, as D2's
 * (HOR-1060): a chill, Decrepify, a spider's web and a monster's Holy Freeze (monsterAuras.ts, HOR-455) are each their
 * own state's STAT_VELOCITYPERCENT, which adds to Faster Run/Walk's and the skills' one sum (frw.ts speedPercent), so
 * they take points off it, add together, and never take her under 25% of her base. A fast hero keeps more of her pace
 * through a chill; two slows at once bite harder. Afflictions.frozen would stand the hero still, but nothing sets it
 * since HOR-8238: a monster's freeze only chills the hero (freezePlayer).
 */
export function chillSlow(world: World) {
  const a = world.afflictions;
  if (a.frozen > 0) return 0;
  const points =
    (a.chill > 0 ? CHILL_VELOCITY : 0) +
    (a.decrepify > 0 ? DECREPIFY_VELOCITY : 0) +
    ((a.webbed ?? 0) > 0 ? WEB_VELOCITY : 0) +
    ((a.holyFreezeLeft ?? 0) > 0 ? (a.holyFreeze ?? 0) : 0);
  if (points <= 0) return 1;
  const percent = speedPercent(world.player);
  return percent > 0 ? Math.min(1, Math.max(MIN_VELOCITY, percent - points) / percent) : 1;
}

/**
 * A Resurrect brings her back clean (HOR-5139): D2's death (PlrModes.cpp PLRMODE_StartID_Death) drops every state but
 * states.txt's plrstaydeath ones, and no poison, curse, chill or freeze is one. Kept, the dose that felled her killed
 * her again within seconds.
 */
export function clearAfflictions(world: World) {
  endCurseOverlay(world);
  Object.assign(world.afflictions, newPlayerAfflictions());
}

/** Poisoned by a monster: her life globe fills green while it lasts, as D2's does (HOR-3832). */
export const playerPoisoned = (world: Pick<World, 'afflictions'>) => world.afflictions.poison.left > 0;

/**
 * The player's tint while poisoned, frozen or chilled (a Holy Freeze too), or null. A spider's web has none: D2's
 * "slowed" state has no colour (states.txt: no blue, no colorshift), where cold, freeze and holywindcold have both.
 * A hero who can't be frozen keeps no blue for a Holy Freeze's slow either (a chill on her can only be Duriel's): the
 * chill's blue read as her Cannot Be Frozen failing, in six reports (HOR-2991). The debuff row still shows the slow.
 */
export function afflictionTint(world: World) {
  const a = world.afflictions;
  const cold = !world.player.cannotBeFrozen && (a.chill > 0 || (a.holyFreezeLeft ?? 0) > 0);
  return playerPoisoned(world) ? POISON_TINT : a.frozen > 0 ? FROZEN_TINT : cold ? CHILL_TINT : null;
}

/** Ticks poison and wears everything off; returns the poison damage dealt this frame. */
export function updatePlayerAfflictions(world: World, dt: number) {
  const a = world.afflictions;
  a.chill = Math.max(0, a.chill - dt);
  a.frozen = Math.max(0, a.frozen - dt);
  a.amplify = Math.max(0, a.amplify - dt);
  a.decrepify = Math.max(0, a.decrepify - dt);
  a.webbed = Math.max(0, (a.webbed ?? 0) - dt);
  a.convictionLeft = Math.max(0, (a.convictionLeft ?? 0) - dt);
  a.holyFreezeLeft = Math.max(0, (a.holyFreezeLeft ?? 0) - dt);
  a.manaBurnShown = Math.max(0, (a.manaBurnShown ?? 0) - dt);
  // Akara's Antidote and Thawing Potions run down beside them (HOR-3298).
  updatePotionStates(world.player, dt);
  drawOverlays(world, dt);
  if (a.poison.left <= 0) return 0;
  const tick = Math.min(dt, a.poison.left);
  a.poison.left -= dt;
  return a.poison.dps * tick;
}
