// An item's preview leaves every class's off-hero state as it found it (HOR-8019, after HOR-8092). The character screen
// and a smith's window preview gear on the page (heroStats.ts withGear): the item's +skills raise her passives, synced,
// read, then synced back and every field of the hero put back. What a class keeps of her off the hero (its WeakMaps:
// the Amazon's Dodge, Avoid and Evade, the Assassin's Fade, the Druid's shapes, the Necromancer's masteries, the
// Paladin's auras, the Sorceress's Enchant) was moved by the two syncs and not always put back: a Necromancer's
// Skeleton Mastery came back as 0.19999999999999996 for 0.2 (its count is added and taken back), and a Paladin whose
// Might the Desert Mercenary lifts to 4 came back with Might at his own 1 till the next change of level, as the hero's
// passive levels were put back and his aura's weren't. The replay draws no screens, so it never previews, and a page
// that previewed played on from other numbers.
import { describe, expect, test } from 'vitest';
// skills.ts first, as the game loads it: the class modules wait on it.
import '../src/game/skills.ts';
import type { ClassName } from '../src/game/classes/index.ts';
import { withGear } from '../src/game/heroStats.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { gearTotals, type Item } from '../src/game/items.ts';
import { offHeroSnapshot } from '../src/game/offHero.ts';
import { newPlayer } from '../src/game/player.ts';
import type { Player } from '../src/game/types.ts';
import { PASSIVES, passiveTree, syncPassives } from '../src/game/upgrades.ts';

const CLASSES: ClassName[] = ['amazon', 'assassin', 'barbarian', 'druid', 'necromancer', 'paladin', 'sorceress'];
/** An amulet of +3 to all skills: every passive she has learned rises by three while it's previewed. */
const amulet: Item = { id: 'amulet', base: 'Amulet', type: 'amulet', rarity: 'magic', name: 'Test Amulet', level: 1, mods: [{ stat: 'allSkills', value: 3 }] };

/** A hero of `cls` with every passive of her class learned at `level`, synced as a run has her. */
function hero(cls: ClassName, level: number) {
  const p = newPlayer(cls, {} as HeroView);
  p.maxLife = p.life = 2_000;
  const passives = Object.fromEntries(Object.keys(PASSIVES).filter((id) => passiveTree(cls, id as never)).map((id) => [id, level]));
  syncPassives(p, passives);
  return { p, passives };
}

const preview = (p: Player, passives: Record<string, number>) => withGear(p, gearTotals({}), gearTotals({ amulet }), () => p.maxLife, passives);

describe("an item's preview and each class's off-hero state (HOR-8019)", () => {
  test.each(CLASSES)('%s: what her class keeps of her off the hero is as it was', (cls) => {
    for (const level of [1, 3]) {
      const { p, passives } = hero(cls, level);
      const before = offHeroSnapshot(p);
      expect(Object.values(before).some((kept) => kept !== null)).toBe(cls !== 'barbarian');
      preview(p, passives);
      expect(offHeroSnapshot(p)).toEqual(before);
    }
  });

  test('a Paladin whose aura another unit lifts keeps it as the lift\'s, not his own, after a preview', () => {
    // His own Might at 1 under a lift of 4 (the Desert Mercenary's): Might at 4. The preview's two syncs left his aura at
    // his own 1, the hero's passive levels put back at 4, so no later sync raised it again.
    const { p, passives } = hero('paladin', 1);
    p.auraLifts = { ...p.auraLifts, might: 4 };
    syncPassives(p, passives);
    const before = offHeroSnapshot(p);
    preview(p, passives);
    expect(offHeroSnapshot(p)).toEqual(before);
  });
});
