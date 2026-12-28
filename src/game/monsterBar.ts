// The monster bar at the top centre (HOR-89). D2 shows the monster under the cursor there: its name in white on a bar of
// its life just wider than it (HOR-1055; gold and blue names are D2R's), with its kind and enchantments under it and its
// immunities under those, each in its element's colour (HOR-1154). Survivors has
// no aiming, so the bar follows the elite under the mouse, else the act boss, else the elite the hero is fighting: the one it showed
// while that stays in view, else the nearest in view. Common monsters get no bar, or one would flicker under every
// press that steers the hero.
//
// HOR-804: the monster the bar names is lit, as D2 lights the monster under the cursor, so the bar points at one body on
// screen: hovered, or the one picked for a pad, a touch screen or a mouse that isn't over any. Only that one; no names
// float over the field.
import { ColorMatrixFilter } from 'pixi.js';
import { isImmune, resistance, type ResistWorld } from './combat.ts';
import { trMonster } from './randomUniques.ts';
import { thiefFilters } from './thief.ts';
import { translating, tr } from './lang/index.ts';
import type { Element, Enemy, World } from './types.ts';
import type { TextColor } from './ui.ts';

export interface MonsterBarView {
  name: string;
  /** Share of its life left. */
  fraction: number;
  /** Unique (act bosses, super uniques, named uniques) or champion: D2 draws both alike; the plain HUD tells them apart. */
  rank: 'unique' | 'champion';
  /**
   * The line under the bar, as D2 1.14 builds it (Game.exe, HOR-1154): its kind first, "Demon" or "Undead"
   * (patchstring DemonID, UndeadDescriptX), then its enchantments in D2's words, all space-separated; '' for neither.
   */
  traits: string;
  /** That line's colour: D2's gold for a unique's, the champion's blue for a champion's. */
  traitsColor: TextColor;
  /**
   * Its immunities, the line under that one (strScaryMonDesc1-6): each in its element's colour, in D2's order, a comma
   * after each but the last in the same colour, as D2 strings them.
   */
  immunities: { text: string; color: TextColor }[];
  /**
   * Its resistances as they stand, the line under those (HOR-9518): one number an element, in the immunities' order and
   * colours, each what combat.ts resistance() gives the hero's own hits now (her mercenary's lowering is his own) (its mods, a curse, an aura, the hero's Lower Resist,
   * her -% to Enemy Resistance, a Sunder Charm), an immunity at its own 100 or more. D2 shows no such line; a player
   * asked for it (Discord, 17 Dec), and it's drawn as D2 draws the immunities, in its small font and element colours. The
   * plain HUD, with no colours to tell the numbers apart, leaves it out.
   */
  resists: { text: string; color: TextColor }[];
}

/** D2's words for the mods it shows under a monster's name (monumod.txt ids and champion flavours); others stay unsaid. */
const MOD_NAMES: Record<string, string> = {
  strong: 'Extra Strong',
  fast: 'Extra Fast',
  curse: 'Cursed',
  resist: 'Magic Resistant',
  fire: 'Fire Enchanted',
  lightning: 'Lightning Enchanted',
  cold: 'Cold Enchanted',
  manahit: 'Mana Burn',
  teleport: 'Teleportation',
  spectralhit: 'Spectral Hit',
  stoneskin: 'Stone Skin',
  multishot: 'Multiple Shots',
  aura: 'Aura Enchanted',
  champion: 'Champion',
  fanatic: 'Fanatic',
  berserker: 'Berserker',
  berserk: 'Berserker',
  ghostly: 'Ghostly',
  possessed: 'Possessed',
};

/**
 * D2's immunities (Nightmare's and Hell's 100% resistances), in the order and colours Game.exe lists them under the
 * monster's line (its table by resistance stat: damageresist gold, magicresist orange, fire red, lightning yellow, cold
 * blue, poison green).
 */
const IMMUNE: Record<Element, { name: string; color: TextColor }> = {
  physical: { name: 'Immune to Physical', color: 'gold' },
  magic: { name: 'Immune to Magic', color: 'orange' },
  fire: { name: 'Immune to Fire', color: 'red' },
  lightning: { name: 'Immune to Lightning', color: 'yellow' },
  cold: { name: 'Immune to Cold', color: 'blue' },
  poison: { name: 'Immune to Poison', color: 'green' },
};

/** What kind of monster D2 names first under the bar: a demon's before an undead's, as Game.exe asks. */
function kindOf(e: Enemy) {
  if (e.type.demon) return 'Demon';
  if (e.type.undead) return 'Undead';
  return null;
}

// How far from a monster's middle the mouse still points at it, in its radii (D2 picks by the sprite, which stands
// taller than the body's circle).
const HOVER_REACH = 1.6;

function isElite(e: Enemy) {
  return !e.dead && (e.rank === 'champion' || e.rank === 'boss' || e.rank === 'actBoss');
}

function inView(world: World, e: Enemy) {
  const view = world.screen ?? world.view;
  return Math.abs(e.x - world.player.x) < view.halfW && Math.abs(e.y - world.player.y) < view.halfH;
}

/**
 * Who the bar shows this frame. `hover` is the mouse in world units (null when it isn't over the game), `shown` who the
 * bar showed last frame.
 */
export function pickMonsterBar(world: World, hover: { x: number; y: number } | null, shown: Enemy | null): Enemy | null {
  if (hover) {
    let pointed: Enemy | null = null;
    let best = Infinity;
    for (const e of world.enemies) {
      if (!isElite(e)) continue;
      // Its middle stands a radius above its feet.
      const d = Math.hypot(hover.x - e.x, hover.y - (e.y - e.radius)) / (e.radius * HOVER_REACH);
      if (d < 1 && d < best) {
        best = d;
        pointed = e;
      }
    }
    if (pointed) return pointed;
  }
  const actBoss = world.actBoss;
  if (actBoss && !actBoss.dead) return actBoss;
  if (shown && isElite(shown) && inView(world, shown)) return shown;
  let nearest: Enemy | null = null;
  let best = Infinity;
  for (const e of world.enemies) {
    if (!isElite(e) || !inView(world, e)) continue;
    const d = Math.hypot(e.x - world.player.x, e.y - world.player.y);
    if (d < best) {
      best = d;
      nearest = e;
    }
  }
  return nearest;
}

/** The bar for `e`, its immunities read against `world`'s clock and hero (immunities()). */
export function monsterBarView(world: ResistWorld, e: Enemy): MonsterBarView {
  return {
    // D2 names a champion by its monster, its flavour under the bar, rather than by the title enemies.ts gives it. The
    // treasure thief by his own name (HOR-2552), on a champion's bar.
    name: trMonster(e.rank === 'champion' && !e.thief ? e.type.name : (e.name ?? e.type.name)),
    fraction: Math.max(0, e.life / e.maxLife),
    rank: e.rank === 'champion' ? 'champion' : 'unique',
    // Each translated on its own (HOR-404): run together, "Lightning Enchanted Extra Fast" isn't any one string. Korean's
    // are several words each, so commas keep them apart.
    traits: [kindOf(e), ...e.mods.flatMap((mod) => (Object.hasOwn(MOD_NAMES, mod) ? [MOD_NAMES[mod]] : []))]
      .filter((text): text is string => !!text)
      .map(tr)
      .join(translating() ? ', ' : ' '),
    traitsColor: e.rank === 'champion' ? 'blue' : 'gold',
    immunities: immunities(world, e).map((element, i, all) => ({ text: `${tr(IMMUNE[element].name)}${i < all.length - 1 ? ',' : ''}`, color: IMMUNE[element].color })),
    // Numbers alone, as the player asked: no words to translate.
    resists: (Object.keys(IMMUNE) as Element[]).map((element) => ({ text: String(Math.round(resistance(world, e, element))), color: IMMUNE[element].color })),
  };
}

/**
 * What it's immune to now, in D2's order: each element its resistance to is still 100 or more after what lowers it (its
 * curse, Conviction, the hero's Lower Resist), by combat.ts isImmune, the rule its damage takes (HOR-2098). D2 draws the
 * line from the monster's resistance stats as they stand, so an immunity Conviction or Lower Resist breaks drops off the
 * bar. A few sums a frame, as the damage does them every hit: nothing to keep.
 */
function immunities(world: ResistWorld, e: Enemy) {
  return (Object.keys(IMMUNE) as Element[]).filter((element) => isImmune(world, e, element));
}

/** How much brighter the monster the bar names is drawn (D2's highlight under the cursor). */
const LIT = 1.8;
let lit: ColorMatrixFilter | null = null;

/** The filter that lights a unit under the cursor, shared by every lit sprite (the smith's too, HOR-1046). */
export function litFilter() {
  if (!lit) {
    lit = new ColorMatrixFilter();
    lit.brightness(LIT, false);
  }
  return lit;
}

/**
 * Lights `next`, the monster the bar names now, and puts out `prev`, the one it named before (HOR-804). Its filter is
 * its own (nothing else filters a monster's sprite but the treasure thief's gold, kept under it), so taking it off
 * leaves the sprite as enemies.ts draws it.
 */
export function lightBarTarget(prev: Enemy | null, next: Enemy | null) {
  if (prev === next) return;
  const off = prev?.sprite;
  // The treasure thief keeps his gold under it (HOR-2552, thief.ts thiefFilters).
  if (off && !off.destroyed) off.filters = prev.thief && prev.anims ? thiefFilters() : null;
  const on = next?.sprite;
  if (!on || on.destroyed) return;
  on.filters = next.thief && next.anims ? [...thiefFilters(), litFilter()] : [litFilter()];
}
