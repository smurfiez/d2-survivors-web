// Diablo's Firestorm as an item casts it (HOR-6135; the owner, 4 Nov: "The Hellfire Torch's Firestorm. Do it. Add it."):
// the Hellfire Torch's "5% Chance to cast level 10 Firestorm on striking" is uniqueitems.txt's hit-skill 197, skills.txt's
// DiabWall: Diablo's own, no class's (the Druid's Firestorm is 225, another skill of the same name). No kit has it, so
// the line read greyed and did nothing. It's a gear-only skill now, cast as gearSkills.ts casts any proc (rolled on a
// blow that lands, at the item's D2 level, resting PROC_REST), and D2's to the life:
//
//  - Its shape is Diablo's (enemies.ts diabWall): a diabwallmaker running out from her toward the monster struck, a
//    diabwall flame every step of the way, each burning what stands in it for its missiles.txt range (36 frames). D2's
//    hero casts one maker, where Diablo's three fan at her; its art is his, Diablo's flames (monster-missiles.json), which
//    the act asks for while she wears one (stage.ts requestAssets, gearMonsterMissiles).
//  - What a flame deals is missiles.txt's diabwall at the item's level, fire 12-25 and physical 4-12 at level 1, 5 and 2
//    more a level, at HitShift 3, D2's a frame while she stands in it: at level 10, 2.8 a frame. Against Fire Wall's
//    17.3 at its D2 level 20, which this game's Fire Wall stands for (sorceress.ts D2_FIRE_WALL), it burns 0.16 of a Fire
//    Wall flame, of FIRE_WALL's on the game's scale, by her fire power as any gear skill's damage goes by hers.
import { SimMath } from './simMath.ts';
import { simRandom } from './simRandom.ts';
import { d2Average } from './classes/d2Damage.ts';
import { D2_FIRE_WALL, FIRE_WALL } from './classes/sorceress.ts';
import { nearestEnemies, spellPower } from './combat.ts';
import { schedule, spawnZone } from './effects.ts';
import { FIRESTORM_FLAME } from './gearHooks.ts';
import type { Enemy, World } from './types.ts';

const D2_FPS = 25;
/** missiles.txt diabwall: its fire and its physical, min and max, at level 1, and what each takes a level (every bracket alike). */
const flameFire = d2Average(12, [5, 5, 5, 5, 5], 25, [5, 5, 5, 5, 5], 3);
const flamePhysical = d2Average(4, [2, 2, 2, 2, 2], 12, [2, 2, 2, 2, 2], 3);
/** A flame's D2 burn a second at D2 level `level`: its fire and its physical, as D2 deals both a frame. */
export const d2FirestormFlame = (level: number) => D2_FPS * (flameFire(level) + flamePhysical(level));
/** A flame's share of a Fire Wall flame's burn (D2's Fire Wall at its D2 20, which this game's stands for). */
export const firestormShare = (level: number) => d2FirestormFlame(level) / D2_FIRE_WALL(20);

/** Its trail: a flame every this far, out to this far, laid this fast, swaying this much, each this wide. Diablo's. */
const STEP = 26;
const REACH = 400;
const PACE = 0.035;
const SWAY = 16;
const RADIUS = 16;
/** How long a flame burns: missiles.txt diabwall's Range, 36 frames. */
const BURN = 36 / D2_FPS;
/** How far she looks for a monster to cast it at, with none struck. */
const LOOK = 300;

/** What a flame deals a tick, at item level `level`, by her fire power. */
export const firestormHit = (world: Parameters<typeof spellPower>[0], level: number) => FIRE_WALL * firestormShare(level) * spellPower(world, 'fire');

/**
 * Casts Diablo's Firestorm at item level `level` from the hero toward `target` (the monster struck), else the nearest
 * monster; true if it found one to cast at. gearSkills.ts sets the cast's element and source round it.
 */
export function castFirestorm(world: World, level: number, target?: Enemy) {
  const { player } = world;
  const at = target && !target.dead ? target : nearestEnemies(world, 1, LOOK)[0];
  if (!at) return false;
  const angle = SimMath.atan2(at.y - player.y, at.x - player.x);
  const damage = firestormHit(world, level);
  const { x, y } = player;
  // Each flame keeps the cast's element and source as it's laid later (spawnZone reads them from the world).
  const element = world.element;
  const source = world.source;
  const phase = simRandom() * Math.PI * 2;
  for (let i = 1, r = STEP; r <= REACH; i++, r += STEP) {
    const sway = SimMath.sin(phase + i * 0.7) * SWAY;
    const fx = x + SimMath.cos(angle) * r - SimMath.sin(angle) * sway;
    const fy = y + SimMath.sin(angle) * r + SimMath.cos(angle) * sway;
    schedule(world, i * PACE, () => {
      const was = [world.element, world.source] as const;
      world.element = element;
      world.source = source;
      spawnZone(world, fx, fy, RADIUS, damage, BURN, FIRESTORM_FLAME);
      [world.element, world.source] = was;
    });
  }
  return true;
}
