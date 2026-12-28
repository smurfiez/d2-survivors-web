// HOR-4454: gear's auras count on a hero no run's frame wears them on: the camp's, the one between runs, and the run's
// while the character screen previews an item. Dream's "Level 15 Holy Shock Aura When Equipped" put no lightning on a
// Paladin's skill hovers in the camp, where a run's frames had it on his blows all along.
import { describe, expect, test } from 'vitest';
// castWorld first: it loads skills.ts as the game does, before the class modules.
import { build, castFor, castWorld } from './castWorld.ts';
import { updateGearSkills, wearGearAuras } from '../src/game/gearSkills.ts';
import { gearLevel } from '../src/game/gearHooks.ts';
import { withGear } from '../src/game/heroStats.ts';
import { applyGear, gearTotals, type StatTotals } from '../src/game/items.ts';
import { newPlayer } from '../src/game/player.ts';
import { buildDamage } from '../src/game/skillDamage.ts';
import { syncPassives } from '../src/game/upgrades.ts';
import type { ClassName } from '../src/game/classes/kit.ts';
import type { HeroView } from '../src/game/heroView.ts';
import type { Learned } from '../src/game/skills.ts';
import type { Player, World } from '../src/game/types.ts';

/** Gear totalling `auras` ('aura:holyShock': 15 is Dream's) and nothing else. */
const wearing = (auras: Record<string, number>): StatTotals => ({ ...gearTotals({}), ...auras });
const DREAM = { 'aura:holyShock': 15 };
const MIGHT = { 'aura:might': 17 };

const learned: Learned = { skills: [{ id: 'zeal', level: 3 }], passives: {} };
/** Zeal's hit as his hover shows it, highest. */
const zeal = (p: Player) => buildDamage(p, learned).find((d) => d.id === 'zeal')!.max;

/** A hero as the menus and the camp make one (Game.ts makePlayer): her gear on, its auras worn, her passives synced. */
function idle(cls: ClassName, auras: Record<string, number>) {
  const p = newPlayer(cls, {} as HeroView);
  applyGear(p, wearing(auras), 1);
  wearGearAuras(p);
  syncPassives(p, {});
  return p;
}

/** Plays `world` for `seconds` as the run does: gear's skills, then the passives. */
function play(world: World, seconds = 0.2) {
  castFor(world, build({}), seconds, (w) => {
    updateGearSkills(w, 1 / 60);
    syncPassives(w.player, {});
  });
}

describe("gear's auras on a hero no run's frame wears them on (HOR-4454)", () => {
  test("Dream's Holy Shock puts its lightning on Zeal's hover, as much as a run's frame puts on his blows", () => {
    const bare = zeal(idle('paladin', {}));
    const p = idle('paladin', DREAM);
    expect(zeal(p)).toBeGreaterThan(bare * 1.5);
    const world = castWorld('paladin', []);
    applyGear(world.player, wearing(DREAM), 1);
    play(world);
    expect(p.attackAdds?.lightning).toBeGreaterThan(0);
    expect(p.attackAdds).toEqual(world.player.attackAdds);
  });

  test("gear's Might lifts her as a run's frame does", () => {
    const bare = idle('amazon', {}).mastery.physical;
    const p = idle('amazon', MIGHT);
    expect(p.passiveLevels?.might).toBe(gearLevel(17, 5));
    expect(p.mastery.physical).toBeGreaterThan(bare);
  });

  test("a preview of Dream on the run's hero counts its Holy Shock, then leaves her and her gear's auras as they were", () => {
    const world = castWorld('paladin', []);
    const p = world.player;
    const worn = wearing(MIGHT);
    applyGear(p, worn, 1);
    play(world);
    const might = p.passiveLevels?.might;
    expect(might).toBe(gearLevel(17, 5));
    const before = JSON.stringify({ ...p, sprite: null });
    const now = zeal(p);
    const then = withGear(p, worn, wearing({ ...MIGHT, ...DREAM }), () => zeal(p), {});
    expect(then).toBeGreaterThan(now * 1.5);
    expect(JSON.stringify({ ...p, sprite: null })).toBe(before);
    // The run's next frames wear what she wears: Might still, and no Holy Shock.
    play(world);
    expect(p.passiveLevels?.might).toBe(might);
    expect(p.attackAdds).toBeUndefined();
  });
});
