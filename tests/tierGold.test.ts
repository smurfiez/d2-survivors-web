// A Terror tier's gold pay (terrorAffixes.ts tierPay, HOR-549, HOR-5245: +3% a tier to 40) on every gold source of its run, as a gold pile
// walked onto takes it (pickups.ts: Gold Find plus the tier's pay): a chest's gold, the level-up's gold card and the
// floor swept at the tier boss's portal took Gold Find alone (HOR-1018).
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { SKILLS } from '../src/game/skills.ts';
import { kitFor } from '../src/game/classes/index.ts';
import { applyChoice, newBuild, openChest } from '../src/game/upgrades.ts';
import { newPlayer } from '../src/game/player.ts';
import type { HeroView } from '../src/game/heroView.ts';
import type { World } from '../src/game/types.ts';
import { seedRandom } from './random.ts';

void SKILLS;

/** Act V of tier 40 (+120% gold), or of a plain run without `affixes`. */
function world(affixes?: string[]) {
  return { act: 4, gold: 0, terror: affixes && { tier: 40, level: 125, affixes }, player: newPlayer('sorceress', {} as HeroView) } as unknown as World;
}
const FIVE = ['strong', 'fast', 'curse', 'fire', 'cold'];

describe("a Terror tier's gold pay (HOR-1018)", () => {
  test("a chest's gold: 25-50 times Gold Find plus the tier's +120%, so 55-110 at tier 40", () => {
    for (const [affixes, low, high] of [[undefined, 25, 50], [FIVE, 55, 110]] as const) {
      seedRandom(2);
      let least = Infinity;
      let most = 0;
      for (let i = 0; i < 200; i++) {
        const w = world(affixes ? [...affixes] : undefined);
        const build = { ...newBuild(kitFor('sorceress')!), level: 99 };
        openChest(build, w, false);
        least = Math.min(least, w.gold);
        most = Math.max(most, w.gold);
      }
      expect(least).toBeGreaterThanOrEqual(low);
      expect(most).toBeLessThanOrEqual(high);
      expect(least).toBeLessThan(low + 5);
      expect(most).toBeGreaterThan(high - 5);
    }
  });

  test("the level-up's gold card takes the pay too", () => {
    const build = newBuild(kitFor('sorceress')!);
    const plain = world();
    const tier = world(FIVE);
    applyChoice(build, plain, { type: 'gold' });
    applyChoice(build, tier, { type: 'gold' });
    expect(tier.gold).toBeCloseTo(plain.gold * 2.2, 6);
  });

  test("the floor swept at the tier boss's portal takes it, as the piles walked onto do", () => {
    const game = readFileSync('src/game/Game.ts', 'utf8');
    expect(game).toMatch(/world\.gold \+= gathered\.gold \* \(player\.goldGain \+ runPay\(world\)\.gold\);/);
  });
});
