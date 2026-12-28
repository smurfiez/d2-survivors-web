// His gear on his fighting body (HOR-1686, design §5.3): what he meets works on him as it does on the hero, put on as he
// joins, levels and as his panel changes it mid-run, never counted twice; unmet gear gives nothing.
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { useItemStats } from '../src/game/itemStats.ts';
import type { Item, Mod } from '../src/game/items.ts';
import { bringMerc, mercOf, mercPlayer, setMercLevel, wearMerc } from '../src/game/merc.ts';
import { castWorld } from './castWorld.ts';
import { ITEM_STATS } from './fixtures.ts';

const TABLES = {
  ...ITEM_STATS,
  bases: { ...ITEM_STATS.bases, 'Long Bow': { str: 22, dex: 19 }, 'Hydra Bow': { str: 63, dex: 167 }, Cap: { defense: [3, 5] as [number, number] } },
};
beforeEach(() => useItemStats(TABLES));
afterEach(() => useItemStats(null));

const item = (base: string, type: Item['type'], mods: Mod[] = []): Item => ({ id: base, base, type, rarity: mods.length ? 'magic' : 'normal', name: base, level: 1, mods });
const life = (value: number): Mod => ({ stat: 'life', value });
// A bow's own damage, as a rolled item carries its base's implicit Attack Damage.
const bowDamage: Mod = { stat: 'attackDamage', value: 19, implicit: true };

describe("his worn gear on the Rogue's body", () => {
  test('a bow she meets raises her blows; one she can’t yet gives nothing', () => {
    const bare = mercPlayer('rogue', 30);
    const withBow = mercPlayer('rogue', 30, undefined, { weapon: item('Long Bow', 'weapon', [bowDamage]) });
    expect(withBow.weaponDamage).toBeGreaterThan(bare.weaponDamage);
    // 167 Dexterity is past her at 30.
    const unmet = mercPlayer('rogue', 30, undefined, { weapon: item('Hydra Bow', 'weapon', [bowDamage]) });
    expect(unmet.weaponDamage).toBe(bare.weaponDamage);
    expect(unmet.weaponBonus).toEqual({ str: 0, dex: 1 });
  });
  test("a helm's life goes on, and comes off again with it: levelling counts it once", () => {
    const bare = mercPlayer('rogue', 30);
    const worn = { head: item('Cap', 'head', [life(20)]) };
    const p = mercPlayer('rogue', 30, undefined, worn);
    expect(p.maxLife).toBeGreaterThan(bare.maxLife);
    const gain = p.maxLife - bare.maxLife;
    setMercLevel(p, 'rogue', 40, undefined, worn);
    setMercLevel(p, 'rogue', 41, undefined, worn);
    expect(p.maxLife - mercPlayer('rogue', 41).maxLife).toBeCloseTo(gain, 6);
    setMercLevel(p, 'rogue', 41, undefined, {});
    expect(p.maxLife).toBeCloseTo(mercPlayer('rogue', 41).maxLife, 6);
  });
  test("mid-run, his panel's change reaches the run's merc (wearMerc), his life's share kept", () => {
    const world = castWorld('amazon');
    world.player.level = 30;
    bringMerc(world, { type: 'rogue', name: 0, onDeath: () => {} });
    const merc = mercOf(world)!;
    merc.player.life = merc.player.maxLife / 2;
    const before = merc.player.maxLife;
    wearMerc(world, { head: item('Cap', 'head', [life(30)]) });
    expect(merc.player.maxLife).toBeGreaterThan(before);
    expect(merc.player.life / merc.player.maxLife).toBeCloseTo(0.5, 6);
    expect(merc.worn.head?.base).toBe('Cap');
  });
});
