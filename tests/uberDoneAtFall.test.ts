// HOR-8936 (#suggestion, a player, 26 Nov, +7/-2): a key set opened one of the three Pandemonium levels not yet
// taken this cycle, and the level was taken as its run began, win or lose. A hero who died in Matron's Den on her first
// try still had it counted: the next two sets opened the Sands and the Furnace, and her Horn waited for the cycle to
// start over. In D2 the keys' portal stays open until its uber falls, and a death doesn't lose the level. The owner,
// 3 Dec, after "any order, and a dungeon counts as done only once its uber falls": "if that feels better fit, do it."
// So a level is done this cycle as its uber falls (pandemonium.ts uberDown, from win.ts winAtFall), not as its set is
// spent; a death or a timeout leaves it among those a set may open (levelsLeft). The set is still spent as the row is
// taken. Online the server takes the level done in the batch of the fall, the run's own level alone (runPatch.ts
// ruleFault, serverRules.ts runTaken).
import { describe, expect, test } from 'vitest';
import '../src/game/skills.ts';
import { UBER_LEVELS, type UberLevel } from '../src/game/acts/pandemonium.ts';
import type { ClassName } from '../src/game/classes/index.ts';
import { takeOffer, UBER_ROW } from '../src/game/cowLevel.ts';
import { bankHero, loadSave, type Save } from '../src/game/meta.ts';
import { keySet, levelsLeft, pandemoniumItem, takePandemonium, uberDown, uberLevelFor } from '../src/game/pandemonium.ts';
import { freshTierHero, openTerror, terrorOf, tierLost } from '../src/game/terror.ts';
import { ruleFault } from '../src/game/online/runPatch.ts';
import { winAtFall } from '../src/game/win.ts';
import { seedRandom } from './random.ts';

const CLS: ClassName = 'sorceress';

/** A save with `cls`'s tiers open at 1, its offers rolled with no farm of their own (pandemoniumOffers.test.ts tierSave). */
function tierSave(): Save {
  for (let seed = 0; ; seed++) {
    seedRandom(seed);
    const save = loadSave(CLS);
    delete save.pandemonium;
    delete save.pandemoniumDone;
    bankHero(save, freshTierHero(CLS));
    openTerror(save, CLS);
    if (!terrorOf(save, CLS)!.offers.some((o) => o.cow)) return save;
  }
}

/** Walks a set of keys onto the save, ids from `tag`. */
function giveKeys(save: Save, tag: string) {
  for (const code of ['pk1', 'pk2', 'pk3'] as const) takePandemonium(save, pandemoniumItem(code, `${code}${tag}x00mhj2k0`.slice(0, 16)));
}

/** The level a set opens, taken from the waypoint's row: its run under way. */
function enter(save: Save, tag: string): UberLevel {
  giveKeys(save, tag);
  const level = uberLevelFor(save, keySet(save)!);
  expect(takeOffer(save, CLS, UBER_ROW)!.uber).toBe(level);
  return level;
}

/** The level's uber falls: the tier run cleared, as the game's win does (win.ts winAtFall). */
function fall(save: Save) {
  const record = terrorOf(save, CLS)!;
  const tier = record.offers[record.playing!].tier;
  winAtFall(save, { cls: CLS, difficulty: 'hell', time: 60, continuedAt: null, tier, tierTime: 300, counts: true, snapshot: () => freshTierHero(CLS) });
}

describe("a Pandemonium level is done this cycle once its uber falls, not as its set is spent (HOR-8936)", () => {
  test('entered, it stays among those a set may open; a death or a timeout leaves it there', () => {
    const save = tierSave();
    const level = enter(save, 'a1');
    // The set is spent as the row is taken, as before.
    expect(keySet(save)).toBeNull();
    expect(save.pandemoniumDone).toBeUndefined();
    expect(levelsLeft(save)).toContain(level);
    tierLost(save, CLS);
    expect(levelsLeft(save)).toEqual([...UBER_LEVELS]);
  });

  test('its uber fallen, it is done: the next sets open the other two, then the cycle starts over', () => {
    const save = tierSave();
    const won: UberLevel[] = [];
    for (const tag of ['b1', 'b2', 'b3']) {
      const level = enter(save, tag);
      expect(won).not.toContain(level);
      fall(save);
      won.push(level);
      if (won.length < UBER_LEVELS.length) expect(save.pandemoniumDone).toEqual(won);
    }
    expect([...won].sort()).toEqual([...UBER_LEVELS].sort());
    expect(save.pandemoniumDone).toBeUndefined();
    expect(levelsLeft(save)).toEqual([...UBER_LEVELS]);
  });

  test("the post's case: a first death in Matron's Den, and the next set can open the Den again", () => {
    const save = tierSave();
    // The Sands and the Furnace won this cycle: a set opens the Den, she dies there, and the next set opens it again.
    uberDown(save, 'sands');
    uberDown(save, 'furnace');
    expect(enter(save, 'c1')).toBe('matron');
    tierLost(save, CLS);
    expect(levelsLeft(save)).toEqual(['matron']);
    expect(enter(save, 'c2')).toBe('matron');
  });

  test('the cycle: a level won twice is done once, and the third starts it over', () => {
    const save = tierSave();
    uberDown(save, 'matron');
    uberDown(save, 'matron');
    expect(save.pandemoniumDone).toEqual(['matron']);
    uberDown(save, 'sands');
    uberDown(save, 'furnace');
    expect(save.pandemoniumDone).toBeUndefined();
  });

  test("online: the batch of the fall marks the run's own level done, no other, and no set spent with it", () => {
    const before = { pandemoniumDone: ['sands'] };
    const won = { pandemoniumDone: ['sands', 'matron'] };
    expect(ruleFault(before, won, CLS, { uber: 'matron' })).toBeNull();
    // The third: the cycle starts over.
    expect(ruleFault({ pandemoniumDone: ['sands', 'furnace'] }, {}, CLS, { uber: 'matron' })).toBeNull();
    // Another level than the run's, a run with none, or one taken off the list: refused.
    expect(ruleFault(before, { pandemoniumDone: ['sands', 'furnace'] }, CLS, { uber: 'matron' })).toBe('pandemoniumDone');
    expect(ruleFault(before, won, CLS, null)).toBe('pandemoniumDone');
    expect(ruleFault(before, {}, CLS, { uber: 'matron' })).toBe('pandemoniumDone');
  });
});
