// HOR-4503: a mercenary's kill rolls its drop with his Magic Find and the hero's, as D2 1.14d adds a minion's owner's
// (D2MOO Items.cpp), and with her class; her own kill with hers alone (HOR-2819).
import { describe, expect, test } from 'vitest';
import { actAs, bringMerc } from '../src/game/merc.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { newPlayer } from '../src/game/player.ts';
import { dropFind } from '../src/game/dropFind.ts';
import { castWorld } from './castWorld.ts';

describe('the Magic Find and class a drop rolls with', () => {
  const setUp = () => {
    const hero = newPlayer('paladin', {} as HeroView);
    hero.magicFind = 300;
    const world = castWorld('paladin', [], hero);
    const rogue = bringMerc(world, { type: 'rogue', name: 0, onDeath: () => {} })!;
    rogue.player.magicFind = 40;
    return { world, rogue };
  };

  test('her kill: her Magic Find alone, her class', () => {
    const { world } = setUp();
    expect(dropFind(world)).toEqual({ magicFind: 300, itemFind: 300, sojBoost: 1, cls: 'paladin' });
  });

  test('his kill: his Magic Find and hers, her class, not his kind’s', () => {
    const { world, rogue } = setUp();
    expect(rogue.player.cls).toBe('amazon');
    expect(actAs(world, rogue.player, () => dropFind(world))).toEqual({ magicFind: 340, itemFind: 340, sojBoost: 1, cls: 'paladin' });
  });
});

describe('a Terror Cow tier adds COW_TIER_MAGIC_FIND to every drop in it (the owner, 8 Nov: "cow level +% MF")', () => {
  test('in the Cow tier, hers and his kills; not in Terror elsewhere, the plain Moo Moo Farm or Tristram', async () => {
    const { COW_TIER_MAGIC_FIND } = await import('../src/game/config.ts');
    expect(COW_TIER_MAGIC_FIND).toBe(100);
    const hero = newPlayer('paladin', {} as HeroView);
    hero.magicFind = 300;
    const world = castWorld('paladin', [], hero);
    const rogue = bringMerc(world, { type: 'rogue', name: 0, onDeath: () => {} })!;
    rogue.player.magicFind = 40;
    const at = (place: { farm?: boolean; terror?: boolean; tristram?: boolean }) => {
      world.farm = place.farm ? ({} as typeof world.farm) : undefined;
      world.terror = place.terror ? ({ tier: 10 } as typeof world.terror) : undefined;
      world.tristram = place.tristram ? ({} as typeof world.tristram) : undefined;
      return [dropFind(world).itemFind, actAs(world, rogue.player, () => dropFind(world)).itemFind, dropFind(world).magicFind];
    };
    // Its items' rolls alone: the essences' and the Codex's chance keep her own (magicFind).
    expect(at({ farm: true, terror: true })).toEqual([400, 440, 300]);
    expect(at({ terror: true })).toEqual([300, 340, 300]);
    expect(at({ farm: true })).toEqual([300, 340, 300]);
    expect(at({ farm: true, terror: true, tristram: true })).toEqual([300, 340, 300]);
  });
});
