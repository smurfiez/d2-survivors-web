// HOR-8481: a swap to a Call to Arms and back leaves the hero's mastery a floating-point bit apart from its replay.
// A player's Amazon (on 20261120.1) wore Faith (+2 to all skills, Level 12
// Fanaticism Aura When Equipped) with Penetrate learned, and swapped to a Call to Arms at tick 7988 and back at 8000:
// her page ended with physical mastery 10.809999999999999, its replay 10.810000000000002, and the run was refused.
//
// Her passives are synced in the order of her levels' keys (upgrades.ts syncPassives, Player.passiveLevels), and a
// passive whose level falls to 0 is deleted and comes back last. The character screen and a smith's window preview gear
// on the page alone (heroStats.ts withGear): a bow previewed in Faith's place took her Fanaticism off and put it back,
// and her levels were put back to their numbers but not to their keys' order, Fanaticism now after Penetrate. On the
// frame Faith's aura came off and Battle Command's +1 to all skills came on, the page added Penetrate's +0.08 before
// taking Fanaticism's 2.37 off, and the replay, which draws no screens and never previews, the other way round.
//
// Now a preview puts every record of hers back in its keys' order too (heroStats.ts refill, offHero.ts putKeysInOrder),
// and the sync walks her passives in an order her levels' history never moves: the build's, then gear's, then the auras
// lifting her, then those going (syncPassives).
import { describe, expect, test } from 'vitest';
// skills.ts first, as the game loads it: the class modules wait on it.
import '../src/game/skills.ts';
import type { ClassName } from '../src/game/classes/index.ts';
import { updateGearSkills, wearGearAuras } from '../src/game/gearSkills.ts';
import { withGear } from '../src/game/heroStats.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { applyGear, gearTotals, type Item, type StatTotals } from '../src/game/items.ts';
import { offHeroSnapshot } from '../src/game/offHero.ts';
import { newPlayer } from '../src/game/player.ts';
import type { Player } from '../src/game/types.ts';
import { PASSIVES, passiveTree, syncPassives } from '../src/game/upgrades.ts';
import { castWorld } from './castWorld.ts';

const weapon = (id: string, base: string, mods: Item['mods']): Item => ({ id, base, type: 'weapon', rarity: 'unique', name: id, level: 1, mods });
/** Faith as its swap reads it: +2 to all skills and Level 12 Fanaticism Aura When Equipped. */
const faith = weapon('Faith', 'Grand Matron Bow', [
  { stat: 'allSkills', value: 2 },
  { stat: 'aura:fanaticism', value: 12 },
]);
/** Set II's Call to Arms: +1 to all skills (its Battle Command's +1 comes on as the run casts it). */
const callToArms = weapon('Call to Arms', 'Crystal Sword', [{ stat: 'allSkills', value: 1 }]);
/** What the character screen previewed in Faith's place: a bow with no aura. */
const plainBow = weapon('Short Bow', 'Short Bow', []);
const passives = { penetrate: 1 };
const DT = 1 / 30;
/** The page's alone: the character screen's preview of a plain bow in Faith's place (Game.ts previewGear). */
const previewBow = (p: Player, on: StatTotals) => withGear(p, on, gearTotals({ weapon: plainBow }), () => p.maxLife, passives);

/**
 * Her round trip, as the run's frames play it (Game.ts: the passives synced, then her gear's skills, which wear its
 * auras; a swap's refreshGear takes the old gear off, puts the new on and syncs), from physical mastery 10.73, hers at
 * batch 10. `before` is what happened to her first: the page's preview of a bow in Faith's place on her character
 * screen, which the replay never makes.
 */
function roundTrip(before?: (p: Player, on: StatTotals) => void) {
  const world = castWorld('amazon', []);
  const p = world.player;
  let on = gearTotals({ weapon: faith });
  // makePlayer: her gear, its auras, the passives they give; then the run's first frame.
  applyGear(p, on, 1);
  wearGearAuras(p);
  syncPassives(p, {});
  const frame = () => {
    syncPassives(p, passives);
    updateGearSkills(world, DT);
    world.time += DT;
  };
  const swap = (to: Item) => {
    const totals = gearTotals({ weapon: to });
    applyGear(p, on, -1);
    applyGear(p, totals, 1);
    on = totals;
    syncPassives(p, passives);
  };
  frame();
  p.mastery.physical = 10.73;
  before?.(p, on);
  const trace: number[] = [];
  swap(callToArms);
  trace.push(p.mastery.physical);
  frame();
  // Battle Command, cast from the Call to Arms (barbarian.ts keepCommand): +1 to all skills while it lasts.
  p.allSkills += 1;
  frame();
  trace.push(p.mastery.physical);
  swap(faith);
  trace.push(p.mastery.physical);
  frame();
  frame();
  trace.push(p.mastery.physical);
  return { p, trace };
}

describe("a swap to a Call to Arms and back, Faith worn (HOR-8481)", () => {
  test('her aura, her Penetrate and Battle Command play out as the run had them', () => {
    const { p, trace } = roundTrip();
    // Faith's +2 off and the Call to Arms' +1 on: Penetrate a level down; then Fanaticism off and Battle Command's +1;
    // then Faith's +2 back; then its Fanaticism back.
    expect(trace.map((m) => m.toFixed(2))).toEqual(['10.65', '8.36', '8.44', '10.81']);
    expect(p.passiveLevels?.fanaticism).toBeGreaterThan(0);
  });

  test("the page that previewed a bow on her character screen ends with the replay's mastery, to the bit", () => {
    const page = roundTrip(previewBow);
    const replay = roundTrip();
    for (const [i, m] of page.trace.entries()) expect(Object.is(m, replay.trace[i]), `step ${i}: ${m} against ${replay.trace[i]}`).toBe(true);
    expect(page.p.mastery).toEqual(replay.p.mastery);
    expect(Object.keys(page.p.passiveLevels ?? {})).toEqual(Object.keys(replay.p.passiveLevels ?? {}));
  });
});

const CLASSES: ClassName[] = ['amazon', 'assassin', 'barbarian', 'druid', 'necromancer', 'paladin', 'sorceress'];

/** Every plain record of hers, nested, as its keys stand in order (the top level's own aside: the sim never walks it). */
function keyOrder(value: unknown, depth = 4): unknown {
  if (!value || typeof value !== 'object' || depth < 0) return null;
  if (Array.isArray(value)) return value.map((v) => keyOrder(v, depth - 1));
  if (Object.getPrototypeOf(value) !== Object.prototype) return null;
  return Object.entries(value).map(([k, v]) => [k, keyOrder(v, depth - 1)]);
}
const nested = (p: Player) => Object.entries(p).map(([k, v]) => [k, keyOrder(v)]).sort(([a], [b]) => String(a).localeCompare(String(b)));

describe("an item's preview leaves her records' keys in their order (HOR-8481)", () => {
  test.each(CLASSES)('%s: a weapon with an aura in place of hers, previewed', (cls) => {
    const p = newPlayer(cls, {} as HeroView);
    p.maxLife = p.life = 2_000;
    const learned = Object.fromEntries(Object.keys(PASSIVES).filter((id) => passiveTree(cls, id as never)).map((id) => [id, 1]));
    const worn: StatTotals = gearTotals({ weapon: faith });
    applyGear(p, worn, 1);
    wearGearAuras(p);
    syncPassives(p, {});
    syncPassives(p, learned);
    const before = { hero: nested(p), off: JSON.stringify(offHeroSnapshot(p)) };
    withGear(p, worn, gearTotals({ weapon: plainBow }), () => p.maxLife, learned);
    expect(nested(p)).toEqual(before.hero);
    expect(JSON.stringify(offHeroSnapshot(p))).toBe(before.off);
  });
});

describe("her passives synced in an order her levels' history never moves (HOR-8481)", () => {
  test("the same hero with her levels' keys turned round ends the round trip with the same mastery, to the bit", () => {
    // What a preview did to her levels before it put their keys back in order, or anything else that leaves the same
    // levels in another order: the sync walks the build's passives, then gear's, then the auras lifting her, never the
    // order her levels came in.
    const turned = roundTrip((p) => {
      const levels = p.passiveLevels!;
      const entries = Object.entries(levels).reverse();
      expect(entries.map(([id]) => id)).toEqual(['penetrate', 'fanaticism']);
      for (const [id] of entries) delete levels[id as keyof typeof levels];
      for (const [id, level] of entries) levels[id as keyof typeof levels] = level;
    });
    const replay = roundTrip();
    for (const [i, m] of turned.trace.entries()) expect(Object.is(m, replay.trace[i]), `step ${i}: ${m} against ${replay.trace[i]}`).toBe(true);
  });
});
