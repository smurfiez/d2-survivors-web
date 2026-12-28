// An item's preview leaves nothing on a Barbarian, Increased Stamina's own count included (HOR-8092). The character
// screen and a smith's window preview gear on the page (heroStats.ts withGear), which syncs his passives and then puts
// every field of the hero back. Increased Stamina keeps what it gave off the hero (barbarian.ts keepStamina): its
// share of his maximum life as of the last sync. Battle Orders lends and takes back life between syncs, so a preview
// taken while Battle Orders was off took the share at the lower maximum, and the hero was put back with the old regen:
// the next sync gave him the difference. A player's honest T99 clear (16 Nov) ended Battle Orders as Fara's window
// opened, and his page regenerated 255 life a second more than his replay from there; a player's Barbarian parted the same
// way. The replay draws no screens, so it never previews.
import { describe, expect, test } from 'vitest';
// skills.ts first, as the game loads it: the class modules wait on it.
import '../src/game/skills.ts';
import type { PassiveId } from '../src/game/classes/index.ts';
import { withGear } from '../src/game/heroStats.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { gearTotals, type Item } from '../src/game/items.ts';
import { lendLife } from '../src/game/life.ts';
import { newPlayer } from '../src/game/player.ts';
import type { Player } from '../src/game/types.ts';
import { syncPassives } from '../src/game/upgrades.ts';

const PASSIVES: Partial<Record<PassiveId, number>> = { increasedStamina: 5 };
const ring: Item = { id: 'ring', base: 'Ring', type: 'ring', rarity: 'magic', name: 'Test Ring', level: 1, mods: [{ stat: 'life', value: 40 }] };

/** A Barbarian with Increased Stamina and Battle Orders' life lent, synced as a run has him. */
function barbarian(): Player {
  const p = newPlayer('barbarian', {} as HeroView);
  p.maxLife = p.life = 20_000;
  syncPassives(p, PASSIVES);
  lendLife(p, 'barbarian', 0.5, false);
  syncPassives(p, PASSIVES);
  return p;
}

describe("an item's preview and a Barbarian's Increased Stamina (HOR-8092)", () => {
  test("a preview while Battle Orders is off leaves his regen as his replay's, after the next sync too", () => {
    const page = barbarian();
    const replay = barbarian();
    for (const p of [page, replay]) lendLife(p, 'barbarian', 0, false);
    // The page's window opens: an item's numbers read with it worn, then the hero put back.
    const before = { ...page };
    withGear(page, gearTotals({}), gearTotals({ ring1: ring }), () => page.regen, PASSIVES);
    expect({ ...page }).toEqual(before);
    // Battle Orders again, and a sync (a level, gear put on): the two heroes the same.
    for (const p of [page, replay]) {
      lendLife(p, 'barbarian', 0.5, false);
      syncPassives(p, PASSIVES);
    }
    expect(page.regen).toBe(replay.regen);
    expect(page.maxLife).toBe(replay.maxLife);
  });
});
