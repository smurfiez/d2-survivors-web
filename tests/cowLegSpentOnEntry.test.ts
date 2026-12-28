// HOR-5909: a carried Wirt's Leg was used up the moment Griswold's red portal opened (Game.ts openCowPortal, useLeg).
// The portal closes with Act I's boss, the next act, the run's end or a page closed before CONTINUE, so a player who
// meant to finish the act first lost the leg and never saw the cows. D2's transmuted portal stands in town for the
// whole game; here, with no town, the leg is spent as she walks in instead, and a portal she never entered costs nothing.
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { carriesLeg, griswoldFind, useLeg } from '../src/game/cowLevel.ts';
import { wirtsLeg } from '../src/game/items.ts';
import type { Save } from '../src/game/meta.ts';

const game = readFileSync('src/game/Game.ts', 'utf8');
/** The body of Game's method `name`: from its signature to the next method's doc comment. */
function method(name: string) {
  const start = game.search(new RegExp(`\\n  (private |async |private async )*${name}\\(`));
  expect(start, name).toBeGreaterThan(0);
  const end = game.indexOf('\n  /**', start + 1);
  return game.slice(start, end);
}

const save = (): Save =>
  ({ version: 18, gold: 0, ranks: {}, bestTimes: { normal: 0, nightmare: 0, hell: 0 }, unlocked: {}, stashTabs: {}, inventoryByClass: { sorceress: [wirtsLeg()] }, equippedByClass: {}, stockByClass: {}, gambleByClass: {} }) as Save;

describe("Wirt's Leg is used up as she walks into the cow portal, not as it opens (HOR-5909)", () => {
  test('opening the portal where Griswold falls leaves the leg in her inventory', () => {
    const body = method('openCowPortal');
    expect(body).not.toMatch(/useLeg\(/);
    expect(body).toMatch(/carriesLeg\(/);
  });

  test('walking in spends it, and without it carried the portal closes rather than taking her to the farm', () => {
    const body = method('enterCowPortal');
    expect(body).toMatch(/useLeg\(this\.save/);
    expect(body.indexOf('useLeg(')).toBeLessThan(body.indexOf("this.travel('farm')"));
    expect(body).toMatch(/closeCowPortal\(\)/);
    expect(game).toMatch(/cowPortal\.portal\.through\([^\n]*\)\) this\.enterCowPortal\(\)/);
    expect(game).not.toMatch(/cowPortal\.portal\.through\([^\n]*\)\) void this\.travel\('farm'\)/);
  });

  test('a portal left unused: the leg is still hers, and the next Act I opens the portal again', () => {
    const s = save();
    expect(griswoldFind(s, 'sorceress')).toBe('portal');
    // Act I ends without her walking in: nothing spent.
    expect(carriesLeg(s, 'sorceress')).toBe(true);
    expect(griswoldFind(s, 'sorceress')).toBe('portal');
    // Walking in spends it, once.
    expect(useLeg(s, 'sorceress')).toBe(true);
    expect(carriesLeg(s, 'sorceress')).toBe(false);
    expect(useLeg(s, 'sorceress')).toBe(false);
  });
});
