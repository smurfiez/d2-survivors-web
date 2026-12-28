// HOR-8116: what a hit reads of its skill was the page's, not the run's. combat.ts noted which skills deal weapon blows
// (a physical hit then carries the gear's added elements, each resisted on its own) and each skill's split by element
// (Fire Arrow's and Cold Arrow's bow shot) in two module-level tables the page kept for its whole life. A screen's
// damage numbers (the character screen, a card, a run's record: skillDamage.ts shownDamage) wrote the first as well,
// and a run on a page that had played others started with the earlier runs' notes. The replay draws no screen and
// plays one run, so a page that opened its character screen, or played a run before, could deal a hit otherwise.
// Now the notes are the world's: a screen's caster is no world, and each run's world starts with none.
import { describe, expect, test } from 'vitest';
import { build, castFor, castOnce, castWorld, dummy, type Dummy } from './castWorld.ts';
import { damageEnemy } from '../src/game/combat.ts';
import { updateProjectiles } from '../src/game/effects.ts';
import { useItemStats } from '../src/game/itemStats.ts';
import { bringMerc, updateMerc } from '../src/game/merc.ts';
import { ITEM_STATS } from './fixtures.ts';
import { seedRandom } from './random.ts';
import { checksum } from '../src/game/checksum.ts';
import { applyGear, gearTotals, type Item } from '../src/game/items.ts';
import { newPlayer } from '../src/game/player.ts';
import { buildDamage, shownDamage } from '../src/game/skillDamage.ts';
import type { HeroView } from '../src/game/heroView.ts';
import type { Element, Player, World } from '../src/game/types.ts';

/** Faith on a Gorgon Crossbow (as flatElementsResisted.test.ts): its +120 fire is what a weapon blow carries. */
const FAITH: Item = {
  id: 'faith',
  base: 'Gorgon Crossbow',
  type: 'weapon',
  rarity: 'unique',
  name: 'Faith',
  level: 99,
  mods: [
    { stat: 'attackDamage', value: 45, implicit: true },
    { stat: 'enhancedDamage', value: 330 },
    { stat: 'fireMinDamage', value: 120 },
    { stat: 'fireMaxDamage', value: 120 },
  ],
};
/**
 * A monster resisting half of the physical and none of the elements: a weapon blow's added fire, and Cold Arrow's
 * bow shot, are each resisted as their own element, so what a hit reads of its skill moves what it deals.
 */
const RESISTS: Partial<Record<Element, number>> = { physical: 50, fire: 0, cold: 0 };
// Each test its own skills: until this fix, what one noted the next read (the notes were the module's).
const SCREEN = build({ multipleShot: 8 });
const GUIDED = build({ guidedArrow: 8 });
const COLD = build({ coldArrow: 8 });
const FIRE = build({ fireArrow: 1 });
const STRAFE = build({ strafe: 1 });

function amazon(): Player {
  const p = newPlayer('amazon', {} as HeroView);
  applyGear(p, gearTotals({ weapon: FAITH }), 1);
  return p;
}

/** Her world with one still monster `x` away (far enough for an arrow to fly a while). */
function world(x = 30) {
  const target = Object.assign(dummy(x, 0), { resists: RESISTS }) as Dummy;
  return { world: castWorld('amazon', [target], amazon()), target };
}

/** One hit of `amount` from `source` as `element`, with no cast before it: what the run's notes make of it. */
function hitAs(w: World, target: Dummy, source: string, element: Element, amount = 1_000) {
  const was = [w.source, w.element] as const;
  w.source = source;
  w.element = element;
  try {
    damageEnemy(w, target, amount);
  } finally {
    [w.source, w.element] = was;
  }
  return target.hits.at(-1);
}

describe('what a hit reads of its skill is its own run\'s (HOR-8116)', () => {
  test("a screen's damage numbers note nothing a hit reads", () => {
    // The replay's: the hit with no screen drawn.
    const plain = world();
    const replayed = hitAs(plain.world, plain.target, 'multipleShot', 'physical');
    // The page's: the character screen's numbers for her whole build, opened mid-run. Multiple Shot read Attack Damage
    // as they were worked out.
    const shown = world();
    expect(buildDamage(shown.world.player, SCREEN).length).toBeGreaterThan(0);
    expect(shownDamage(shown.world.player, SCREEN, { id: 'multipleShot', level: 8 })).not.toBeNull();
    // Its next hit: the same, the added fire still no weapon blow's, and so is the world's checksum.
    expect(hitAs(shown.world, shown.target, 'multipleShot', 'physical')).toBe(replayed);
    expect(checksum(shown.world)).toEqual(checksum(plain.world));
  });

  test("a run's weapon blows stay its own: the next run's world starts with none", () => {
    // The replay's: a world that never saw another.
    const fresh = world();
    const replayed = hitAs(fresh.world, fresh.target, 'guidedArrow', 'physical');
    // The page's: a run that cast Guided Arrow, then the next run's world.
    const before = world();
    expect(castOnce(before.world, GUIDED, 'guidedArrow')).toBe(true);
    const next = world();
    expect(hitAs(next.world, next.target, 'guidedArrow', 'physical')).toBe(replayed);
  });

  test("a run's split by element stays its own: Cold Arrow's bow shot in the next run's world is as a fresh one's", () => {
    const fresh = world();
    const replayed = hitAs(fresh.world, fresh.target, 'coldArrow', 'cold');
    const before = world();
    expect(castOnce(before.world, COLD, 'coldArrow')).toBe(true);
    const next = world();
    expect(hitAs(next.world, next.target, 'coldArrow', 'cold')).toBe(replayed);
  });

  test("Fire Arrow's arrows in the air land as cast, the character screen's numbers worked out at another level meanwhile", () => {
    // Its hover notes its split as it reads it (HOR-5391), at the level the screen shows: gear's +skills on top of the
    // card's. Drawn between ticks on the live page with arrows still flying, it set the split they landed with.
    const run = (screen: boolean) => {
      const { world: w, target } = world(300);
      let shown = false;
      castOnce(w, FIRE, 'fireArrow', 3, (at) => {
        if (screen && !shown && at.projectiles.length > 0) shown = !!shownDamage(at.player, build({ fireArrow: 8 }), { id: 'fireArrow', level: 8 });
      });
      if (screen) expect(shown).toBe(true);
      return { hits: [...target.hits], sum: checksum(w) };
    };
    const plain = run(false);
    const shown = run(true);
    expect(plain.hits.length).toBeGreaterThan(0);
    expect(shown.hits).toEqual(plain.hits);
    expect(shown.sum).toEqual(plain.sum);
  });

  test("Strafe on Frost Volley with the character screen's numbers opened mid-run: every hit and the checksum as without", () => {
    const run = (screen: boolean) => {
      const { world: w, target } = world();
      w.player.skillMods = { strafe: 'frostVolley' };
      let shownAt = 0;
      castFor(w, STRAFE, 4, (at) => {
        if (screen && !shownAt && at.time >= 2) shownAt = (buildDamage(at.player, STRAFE), at.time);
      });
      if (screen) expect(shownAt).toBeGreaterThan(0);
      return { hits: [...target.hits], sum: checksum(w) };
    };
    const plain = run(false);
    const shown = run(true);
    expect(plain.hits.length).toBeGreaterThan(0);
    expect(shown.hits).toEqual(plain.hits);
    expect(shown.sum).toEqual(plain.sum);
  });
});

describe("a hireling's shot in the next run (HOR-8116: a player's, found by the HOR-8019 session)", () => {
  /** A Long Bow adding lightning: her shot's physical part carries it, so a physical immune takes that much. */
  const SPARKING_BOW: Item = {
    id: 'sparking-bow',
    base: 'Long Bow',
    type: 'weapon',
    rarity: 'magic',
    name: 'Sparking Long Bow',
    level: 1,
    mods: [
      { stat: 'attackDamage', value: 19, implicit: true },
      { stat: 'lightningMinDamage', value: 1 },
      { stat: 'lightningMaxDamage', value: 200 },
    ],
  };
  const TABLES = { ...ITEM_STATS, bases: { ...ITEM_STATS.bases, 'Long Bow': { str: 22, dex: 19 } } };

  /** A run's world with the hero's Rogue (her bow on) standing, and `monsters` in her range. */
  function withRogue(monsters: Dummy[]) {
    const hero = newPlayer('amazon', {} as HeroView);
    hero.level = 40;
    const w = castWorld('amazon', monsters, hero);
    expect(bringMerc(w, { type: 'rogue', name: 0, worn: { weapon: SPARKING_BOW }, onDeath: () => {} })).not.toBeNull();
    return w;
  }

  /** `seconds` of the Rogue's play: her frames (her aim and her shots) and her arrows' flight. */
  function play(w: World, seconds: number) {
    const dt = 1 / 30;
    for (let t = 0; t < seconds; t += dt) {
      w.grid.clear();
      for (const e of w.enemies) if (!e.dead) w.grid.insert(e);
      updateMerc(w, dt);
      updateProjectiles(w, dt);
      w.time += dt;
    }
  }

  const immune = () => {
    const e = dummy(150, 0);
    e.type.immune = ['physical'];
    return e;
  };

  test("a run whose Rogue shot, then the next run's Rogue aiming before her first shot: the page's and a fresh replay's agree", () => {
    useItemStats(TABLES);
    try {
      // The replay's: the second run alone, in a fresh process, its draws from its own seed. Her only monster is immune
      // to the physical; her shot is a weapon blow carrying the bow's lightning from its first tick, as on the page.
      seedRandom(8116);
      const fresh = immune();
      const replay = withRogue([fresh]);
      play(replay, 3);
      // The page's: a first run in which she shot (her shot read attackPower as 'merc.attack')...
      const struck = dummy(150, 0);
      const first = withRogue([struck]);
      play(first, 3);
      expect(struck.hits.length).toBeGreaterThan(0);
      // ...then the second run, the same monster, frames and draws: she aims and hits as the replay's Rogue does.
      seedRandom(8116);
      const again = immune();
      const page = withRogue([again]);
      play(page, 3);
      expect(fresh.hits.length).toBeGreaterThan(0);
      expect(again.hits).toEqual(fresh.hits);
      expect(checksum(page)).toEqual(checksum(replay));
    } finally {
      useItemStats(null);
    }
  });
});
