// HOR-455: Aura Enchanted as D2's. A unique with the mod bears one of the Paladin's auras at a level from its own
// (D2MOO MonsterUnique.cpp MONSTERUNIQUE_UMod30_AuraEnchanted), with skills.txt 1.14's numbers for it:
//  - Might and Fanaticism raise its pack's blows, Fanaticism their attack speed too; Blessed Aim's Attack Rating isn't
//    counted in their roll to hit her (defense.ts monsterAttackRating, HOR-5089). They're set on the unique and its minions as they
//    come (enemies.ts spawnEnemy): the minions stand by their leader, in its aura, and D2's aura reaches no further than
//    the pack's ground here without a scan of the field every refresh.
//  - Conviction, Holy Freeze, Holy Fire and Holy Shock reach the hero while she stands in their radius: Conviction cuts
//    her fire, cold and lightning resistances (combat.ts takeHit), Holy Freeze slows her (playerAfflictions.ts
//    chillSlow), the three strike her every perdelay, and the unique's own blows carry their element (enemies.ts strike).
import { Sprite } from 'pixi.js';
import { monsterLabel, PROBE, slowedBy, takenFrom } from './balanceProbe.ts';
import { auraName, struckBy } from './deathCause.ts';
import { takeHit } from './combat.ts';
import { spawnMissile } from './effects.ts';
import { classMissile } from './monsterBank.ts';
import type { Element, Enemy, World } from './types.ts';
import { cosmeticRandom } from './cosmeticRandom.ts';
import { simRandom } from './simRandom.ts';

export type MonsterAuraId = 'might' | 'holyFire' | 'blessedAim' | 'holyFreeze' | 'conviction' | 'fanaticism' | 'holyShock';

/** The aura a unique bears: its skill level, and what a D2 point of its damage is here (enemies.ts: its hit's scale). */
export interface MonsterAura {
  id: MonsterAuraId;
  level: number;
  scale: number;
  /** Seconds to its next strike on the hero (Holy Fire, Holy Freeze, Holy Shock). */
  pulse: number;
}

/**
 * D2MOO MonsterUnique.cpp's gAuraMods: each aura Aura Enchanted may roll, from what monster level, and the divisor of
 * that level its skill level is (clamped to 1-99). Thorns' 999 never rolls. Lord De Seis always bears Fanaticism.
 */
export const AURA_ENCHANTED: readonly { id: MonsterAuraId; from: number; divisor: number }[] = [
  { id: 'might', from: 0, divisor: 6 },
  { id: 'holyFire', from: 0, divisor: 6 },
  { id: 'blessedAim', from: 0, divisor: 5 },
  { id: 'holyFreeze', from: 0, divisor: 7 },
  { id: 'conviction', from: 0, divisor: 8 },
  { id: 'fanaticism', from: 0, divisor: 8 },
  { id: 'holyShock', from: 20, divisor: 8 },
];

/**
 * The highest monster level an aura's level is taken from (HOR-4942): D2's own top, where its monsters stop. A Terror
 * tier's monsters stand past it (85 + the tier, a unique 3 more), and their auras kept growing with it: at Terror 100
 * Holy Shock at 23 (D2's highest 12) struck for twice D2's most, and Conviction took 140% off her resistances (D2's
 * 85%). Past it an aura holds D2's level-99 strength; its pulse still takes the tier's damage, as every blow does.
 */
export const AURA_TOP_LEVEL = 99;

/** The aura a unique of D2 level `level` rolls (`fixed`: Lord De Seis's Fanaticism), at its skill level. */
export function rollAura(level: number, scale: number, fixed?: MonsterAuraId): MonsterAura {
  const at = Math.max(1, Math.floor(Math.min(level, AURA_TOP_LEVEL)));
  const pool = AURA_ENCHANTED.filter((a) => a.from <= at);
  const entry = (fixed && AURA_ENCHANTED.find((a) => a.id === fixed)) || pool[Math.floor(simRandom() * pool.length)];
  return { id: entry.id, level: Math.min(99, Math.max(1, Math.floor(at / entry.divisor))), scale, pulse: simRandom() * PERDELAY };
}

// ——— skills.txt 1.14's numbers ———

/** skills.txt's ln: `base` at level 1 and `perLevel` more each level past it. */
const ln = (base: number, perLevel: number, level: number) => base + perLevel * (level - 1);
/** skills.txt's dm: from `min` toward `max` with diminishing returns, 110·level/(level + 6)% of the way, whole. */
const dm = (min: number, max: number, level: number) => min + Math.floor(((max - min) * Math.floor((110 * level) / (level + 6))) / 100);
/** Its perdelay, 50 frames: the auras refresh, and Holy Fire, Holy Freeze and Holy Shock strike, every 2 s. */
export const PERDELAY = 50 / 25;
/** A D2 subtile on the floor, in world units across the screen (lighting.ts). */
const SUBTILE = 16 * Math.SQRT2;
/** She stays in an aura this long after stepping out of it, as a state the aura set wears off. */
const HOLD = 0.25;

/** aurarangecalc ln12, in subtiles: Might and Blessed Aim 16 +2, Fanaticism 11 +1, the elements 6 +1, Conviction 20. */
const RANGE: Record<MonsterAuraId, [number, number]> = {
  might: [16, 2],
  blessedAim: [16, 2],
  fanaticism: [11, 1],
  holyFire: [6, 1],
  holyFreeze: [6, 1],
  holyShock: [6, 1],
  conviction: [20, 0],
};
/** How far the aura reaches, in world units. */
export const auraRadius = (a: Pick<MonsterAura, 'id' | 'level'>) => ln(...RANGE[a.id], a.level) * SUBTILE;

/** Might's damagepercent, ln34: +40%, +10% a level. */
export const mightDamage = (level: number) => ln(40, 10, level);
/** Fanaticism's damagepercent, ln56 on its bearer (passivestat) and ln56/2 on the rest of the pack (aurastat): +50%, +17% a level. */
export const fanaticismDamage = (level: number, own: boolean) => (own ? ln(50, 17, level) : Math.floor(ln(50, 17, level) / 2));
/** Fanaticism's attackrate, dm34: 10% to 40%. */
export const fanaticismSpeed = (level: number) => dm(10, 40, level);
/** Conviction's fire, cold and lightning resistance, -min(ln34, 150): 30%, +5% a level. */
export const convictionResist = (level: number) => Math.min(150, ln(30, 5, level));
/** Holy Freeze's velocitypercent, -dm34: 25% to 60% off her pace. */
export const holyFreezeSlow = (level: number) => dm(25, 60, level);

/**
 * An aura's damage, in D2 points: its EMin and EMax, each level past the first adding EMinLev1-5/EMaxLev1-5 (levels 2-8,
 * 9-16, 17-22, 23-28, 29 on), in its HitShift's units.
 */
const ELEMENTAL: Partial<Record<MonsterAuraId, { element: Element; min: [number, number[]]; max: [number, number[]]; shift: number; passive: number }>> = {
  // EMin 2 (+1, 2, 3, 5, 7), EMax 6 (alike), HitShift 7; its bearer's blows carry six times it (passivecalc enms*par5/256, par5 6).
  holyFire: { element: 'fire', min: [2, [1, 2, 3, 5, 7]], max: [6, [1, 2, 3, 5, 7]], shift: 7, passive: 6 },
  // EMin 2 (+1, 2, 3, 4, 5), EMax 3 (alike), HitShift 8; par5 5.
  holyFreeze: { element: 'cold', min: [2, [1, 2, 3, 4, 5]], max: [3, [1, 2, 3, 4, 5]], shift: 8, passive: 5 },
  // EMin 1, EMax 10 (+6, 8, 10, 12, 15), HitShift 8; par5 6 on the maximum (its minimum stays 1).
  holyShock: { element: 'lightning', min: [1, [0, 0, 0, 0, 0]], max: [10, [6, 8, 10, 12, 15]], shift: 8, passive: 6 },
};
const BANDS: [number, number][] = [[2, 8], [9, 16], [17, 22], [23, 28], [29, Infinity]];
const banded = ([base, per]: [number, number[]], level: number) =>
  BANDS.reduce((v, [lo, hi], i) => v + per[i] * Math.max(0, Math.min(level, hi) - lo + 1), base);

/** What one of an elemental aura's strikes deals in D2 points, its minimum and maximum (null for the others). */
export function auraDamage(a: Pick<MonsterAura, 'id' | 'level'>): [number, number] | null {
  const e = ELEMENTAL[a.id];
  if (!e) return null;
  const unit = 2 ** e.shift / 256;
  return [banded(e.min, a.level) * unit, banded(e.max, a.level) * unit];
}

/** What the bearer's own blows carry of its aura's element, here (Holy Fire's fire, Holy Freeze's cold, Holy Shock's lightning). */
export function auraBlow(a: MonsterAura): { element: Element; damage: number } | null {
  const e = ELEMENTAL[a.id];
  const hit = auraDamage(a);
  if (!e || !hit) return null;
  const min = a.id === 'holyShock' ? 1 : hit[0] * e.passive;
  return { element: e.element, damage: ((min + hit[1] * e.passive) / 2) * a.scale };
}

/** What a monster's blows are multiplied by in the pack of `a`'s bearer: Might's and Fanaticism's damage. */
export function auraMight(a: MonsterAura, own: boolean) {
  if (a.id === 'might') return 1 + mightDamage(a.level) / 100;
  if (a.id === 'fanaticism') return 1 + fanaticismDamage(a.level, own) / 100;
  return 1;
}

/** What its pack's attack speed is multiplied by: Fanaticism's. */
export function auraHaste(a: MonsterAura) {
  return a.id === 'fanaticism' ? 1 + fanaticismSpeed(a.level) / 100 : 1;
}

// ——— On the hero ———

/** Conviction's cut to her fire, cold and lightning resistance while she stands in one (combat.ts takeHit). */
export function convicted(world: Partial<Pick<World, 'afflictions'>>, element: Element | null) {
  const a = world.afflictions;
  if (!a || (a.convictionLeft ?? 0) <= 0) return 0;
  return element === 'fire' || element === 'cold' || element === 'lightning' ? (a.conviction ?? 0) : 0;
}

/**
 * Each frame for a monster bearing an aura, `d` from the hero: its overlays, and what it does to her while she stands
 * in it. Of several, the strongest Conviction and Holy Freeze hold.
 */
export function bearAura(world: World, e: Enemy, d: number, dt: number) {
  const a = e.aura!;
  drawAura(world, e, a, dt);
  const near = d <= auraRadius(a) + world.player.radius;
  const af = world.afflictions;
  if (a.id === 'conviction' && near) {
    const by = convictionResist(a.level);
    if ((af.convictionLeft ?? 0) <= 0 || by >= (af.conviction ?? 0)) af.conviction = by;
    af.convictionLeft = HOLD;
  } else if (a.id === 'holyFreeze' && near) {
    if (PROBE) slowedBy(`${monsterLabel(e)} Holy Freeze`);
    const slow = holyFreezeSlow(a.level);
    if ((af.holyFreezeLeft ?? 0) <= 0 || slow >= (af.holyFreeze ?? 0)) af.holyFreeze = slow;
    af.holyFreezeLeft = HOLD;
  }
  const hit = auraDamage(a);
  if (!hit) return;
  a.pulse -= dt;
  if (a.pulse > 0) return;
  a.pulse += PERDELAY;
  if (!near) return;
  const element = ELEMENTAL[a.id]!.element;
  // An aura's strike is no blow: nothing dodges or blocks it.
  struckBy(e, auraName(a.id));
  if (PROBE) takenFrom(`${monsterLabel(e)} ${a.id}`, e);
  takeHit(world, (hit[0] + simRandom() * (hit[1] - hit[0])) * a.scale, false, element);
  const flash = PULSE_ART[a.id];
  if (flash) spawnMissile(world, flash, world.player.x, world.player.y, { follow: world.player });
}

const PULSE_ART: Partial<Record<MonsterAuraId, string>> = { holyFire: 'hit_holyfire', holyFreeze: 'ice_explode', holyShock: 'lightning' };

// ——— Its overlays ———

/** Each aura's states.txt overlays (missiles.json, the Paladin's), and whether overlay.txt draws it behind its bearer. */
const OVERLAYS: Record<MonsterAuraId, { name: string; behind: boolean }[]> = {
  might: [{ name: 'aura_might_back', behind: true }, { name: 'aura_might_front', behind: false }],
  holyFire: [{ name: 'aura_holyfire_back', behind: true }, { name: 'aura_holyfire_front', behind: false }],
  blessedAim: [{ name: 'blessedaimback', behind: true }, { name: 'blessedaimfront', behind: false }],
  holyFreeze: [{ name: 'holyfreeze', behind: true }],
  holyShock: [{ name: 'holyshockback', behind: true }, { name: 'holyshockfront', behind: false }],
  fanaticism: [{ name: 'fanaticismback', behind: true }, { name: 'fanaticismfront', behind: false }],
  conviction: [{ name: 'convictionback', behind: true }],
};

/** The overlays' sheets, which the act loads with what it must have (monsterBank.ts classMissiles, HOR-632). */
export const OVERLAY_SHEETS = [...new Set(Object.values(OVERLAYS).flatMap((layers) => layers.map((layer) => layer.name)))];

const drawn = new WeakMap<World, Map<Enemy, { sprites: Sprite[]; time: number }>>();

function drawAura(world: World, e: Enemy, a: MonsterAura, dt: number) {
  let shown = drawn.get(world);
  if (!shown) drawn.set(world, (shown = new Map()));
  let entry = shown.get(e);
  if (!entry) shown.set(e, (entry = { sprites: [], time: cosmeticRandom() * 2 }));
  entry.time += dt;
  OVERLAYS[a.id].forEach((layer, i) => {
    const anim = classMissile(layer.name);
    if (!anim) return;
    let sprite = entry.sprites[i];
    if (!sprite || sprite.destroyed) {
      sprite = entry.sprites[i] = new Sprite(anim.frames[0][0]);
      sprite.anchor.set(anim.anchorX, anim.anchorY);
      sprite.blendMode = anim.blend;
      world.layer.addChild(sprite);
    }
    sprite.texture = anim.frames[0][Math.floor(entry.time * anim.fps) % anim.framesPerDirection];
    sprite.position.set(e.x, e.y);
    sprite.zIndex = e.y + (layer.behind ? -0.5 : 0.5);
  });
}

/** Lets a fallen (or gone) bearer's overlays go, once a frame. */
export function releaseAuras(world: World) {
  const shown = drawn.get(world);
  if (!shown) return;
  for (const [e, entry] of shown) {
    if (!e.dead && !e.retiring) continue;
    for (const sprite of entry.sprites) if (sprite && !sprite.destroyed) sprite.destroy();
    shown.delete(e);
  }
}
