// HOR-1011: Charsi's ranks bought at Baal's wares, between difficulties, count for the run that goes on past him: the
// hero ends as one who began the run with them would, her allowance too (meta.ts applyBoughtRank).
import { describe, expect, test } from 'vitest';
import type { HeroView } from '../src/game/heroView.ts';
import { applyBoughtRank, applyPowerUps, applyRunPowerUps, buyRank, POWER_UP_IDS, rankState, type Save } from '../src/game/meta.ts';
import { newPlayer } from '../src/game/player.ts';
import { newBuild } from '../src/game/upgrades.ts';
import { kitFor } from '../src/game/classes/index.ts';

const save = (changes: Partial<Save> = {}): Save => ({
  version: 8,
  gold: 10_000_000,
  ranks: {},
  bestTimes: { normal: 0, nightmare: 0, hell: 0 },
  unlocked: {},
  stashTabs: {},
  inventoryByClass: {},
  equippedByClass: {},
  stockByClass: {},
  gambleByClass: {},
  ...changes,
});

describe("ranks bought at Baal's wares (HOR-1011)", () => {
  test('the run going on gets each, as one that began with it would', () => {
    for (const id of POWER_UP_IDS) {
      const s = save({ ranks: { [id]: 1 } });
      const kit = kitFor('barbarian')!;
      const hero = newPlayer('barbarian', {} as HeroView);
      applyPowerUps(s, hero);
      const build = newBuild(kit, 'normal');
      applyRunPowerUps(s, build);
      for (let i = 0; i < 3; i++) {
        const before = rankState(s, id);
        if (!buyRank(s, id)) break;
        applyBoughtRank(s, id, before, hero, build);
      }
      const fresh = newPlayer('barbarian', {} as HeroView);
      applyPowerUps(s, fresh);
      const freshBuild = newBuild(kit, 'normal');
      applyRunPowerUps(s, freshBuild);
      for (const stat of ['maxLife', 'goldGain', 'magicFind', 'damageReduced', 'regen', 'revives'] as const) {
        expect(hero[stat] ?? 0, `${id} ${stat}`).toBeCloseTo(fresh[stat] ?? 0, 6);
      }
      expect([build.rerolls, build.skips, build.banishes], id).toEqual([freshBuild.rerolls, freshBuild.skips, freshBuild.banishes]);
      expect(build.attributes, id).toEqual(freshBuild.attributes);
    }
  });
});
