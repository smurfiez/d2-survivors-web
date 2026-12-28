// HOR-2581: the Druid's skill modifiers against their text, from the options' review: a share that rises and falls
// lends its life without a refill, a base skill's option waits once it evolves, a change in the skill window reaches
// the beasts already standing, and the counts an option lowers are kept to.
import { drawFrom } from './random.ts';
import { afterEach, describe, expect, test, vi } from 'vitest';
// skills.ts first, as the game loads it: the class modules wait on it.
import { SKILLS } from '../src/game/skills.ts';
import { kitFor } from '../src/game/classes/index.ts';
import { CLEAVE, spiritBoon } from '../src/game/classes/druid.ts';
import { minionsOf, type Minion } from '../src/game/minions.ts';
import { newPlayer } from '../src/game/player.ts';
import { syncPassives } from '../src/game/upgrades.ts';
import type { HeroView } from '../src/game/heroView.ts';
import type { World } from '../src/game/types.ts';
import { build, castFor, castWorld, dummy, type Dummy } from './castWorld.ts';

void SKILLS;
const update = kitFor('druid')!.update!;

afterEach(() => {
  vi.restoreAllMocks();
});

/**
 * A monster the first hit fells: it's marked dead as the hit lands, its life kept above 0 so the cut-down world has
 * no kill to play (drops, experience), only the death a skill sees.
 */
function frail(x: number, y: number): Dummy {
  const e = dummy(x, y);
  Object.defineProperty(e, 'life', {
    get: () => 1,
    set: (v: number) => {
      if (v < 1 && !e.dead) {
        e.hits.push(1 - v);
        e.dead = true;
      }
    },
    configurable: true,
  });
  return e;
}

describe("Oak Sage's options (HOR-2581)", () => {
  test('Deep Roots lends its life without a refill: a dip below half raises his maximum, not his life', () => {
    const world = castWorld('druid', [dummy(2000, 0)]);
    world.player.skillMods = { oakSage: 'deepRoots' };
    castFor(world, build({ oakSage: 8 }), 1);
    const { player } = world;
    player.life = 0.6 * player.maxLife;
    update(world, 1 / 60);
    const high = player.maxLife;
    const life = (player.life = 0.45 * high);
    update(world, 1 / 60);
    expect(player.maxLife).toBeGreaterThan(high);
    expect(player.life).toBeCloseTo(life, 0);
  });

  test("its options wait once it evolves: Heart of Wolverine and Barbs give its life in full, and Heartwood's none to his summons", () => {
    const druid = { player: newPlayer('druid', {} as HeroView), synergy: 1 };
    const heart = { spirit: { kind: 'heartOfWolverine' as const, level: 1 } };
    const barbs = { spirit: { kind: 'spiritOfBarbs' as const, level: 1 } };
    const plain = [spiritBoon(druid, heart).life, spiritBoon(druid, barbs).life];
    for (const id of ['deepRoots', 'sap', 'heartwood']) {
      druid.player.skillMods = { oakSage: id };
      expect([spiritBoon(druid, heart).life, spiritBoon(druid, barbs).life], id).toEqual(plain);
    }
    druid.player.skillMods = { oakSage: 'sap' };
    expect(spiritBoon(druid, { spirit: { kind: 'oakSage', level: 8 } }).life).toBe(0);
  });

  test("Heartwood's life on his summons takes Spirit Keeper's share, as his own does", () => {
    const ravenLife = (keeper: number) => {
      const world = castWorld('druid', [dummy(2000, 0)]);
      world.player.skillMods = { oakSage: 'heartwood' };
      syncPassives(world.player, { spiritKeeper: keeper });
      castFor(world, build({ oakSage: 8, raven: 1 }), 3);
      return minionsOf(world, 'raven')[0].maxLife;
    };
    expect(ravenLife(5)).toBeGreaterThan(ravenLife(0));
  });
});

test("Heart of Wolverine's options wait under Spirit of Barbs: Lone Wolf leaves Barbs' boon on his summons", () => {
  const druid = { player: newPlayer('druid', {} as HeroView), synergy: 1 };
  const barbs = { spirit: { kind: 'spiritOfBarbs' as const, level: 1 } };
  const plain = spiritBoon(druid, barbs, true).damage;
  druid.player.skillMods = { heartOfWolverine: 'loneWolf' };
  expect(plain).toBeGreaterThan(0);
  expect(spiritBoon(druid, barbs, true).damage).toBe(plain);
  expect(spiritBoon(druid, { spirit: { kind: 'heartOfWolverine', level: 1 } }, true).damage).toBe(0);
});

describe("the wereforms' options (HOR-2581)", () => {
  /** The hits on a werewolf's mark (the champion) and on a monster beside it, over a few seconds of claws. */
  const claws = (option: string | null) => {
    drawFrom(Math.random).mockReturnValue(0.99);
    const mark = Object.assign(dummy(40, 0), { rank: 'champion' as const });
    const beside = dummy(40, 20);
    const world = castWorld('druid', [mark, beside]);
    if (option) world.player.skillMods = { wearwolf: option };
    castFor(world, build({ wearwolf: 8 }), 4);
    vi.restoreAllMocks();
    return { mark: Math.min(...mark.hits), beside: Math.min(...beside.hits) };
  };

  test("Jugular's sweep is half the plain sweep's share of the claw", () => {
    const plain = claws(null);
    const jugular = claws('jugular');
    expect(plain.beside / plain.mark).toBeCloseTo(CLEAVE, 5);
    expect(jugular.beside / jugular.mark).toBeCloseTo(CLEAVE / 2, 5);
  });

  test("Rampage adds a blow for each kill of a blow's sweep, not its mark's alone", () => {
    const blows = (option: string | null) => {
      const mark = Object.assign(dummy(40, 0), { rank: 'boss' as const });
      const world = castWorld('druid', [mark, frail(40, 20), frail(40, -20), frail(50, 10)]);
      if (option) world.player.skillMods = { fury: option };
      castFor(world, build({ fury: 1 }), 3);
      return mark.hits.length;
    };
    expect(blows('rampage') - blows(null)).toBe(3);
  });

  test("Thick Hide is Werebear's: its cut waits under Maul's bear, as its slower swing does", () => {
    const taken = (skills: Parameters<typeof build>[0], option: string | null) => {
      const world = castWorld('druid', [dummy(40, 0)]);
      if (option) world.player.skillMods = { wearbear: option };
      castFor(world, build(skills), 1);
      return world.player.damageTaken;
    };
    expect(taken({ wearbear: 8 }, 'thickHide')).toBeCloseTo(taken({ wearbear: 8 }, null) * 0.6, 5);
    expect(taken({ maul: 1 }, 'thickHide')).toBe(taken({ maul: 1 }, null));
  });

  test("Maul's options wait under Shock Wave: its blows and stomps land as with none", () => {
    const hits = (option: string | null) => {
      drawFrom(Math.random).mockReturnValue(0.99);
      const mark = dummy(40, 0);
      const world = castWorld('druid', [mark, dummy(60, 30)]);
      if (option) world.player.skillMods = { maul: option };
      castFor(world, build({ shockWave: 1 }), 4);
      vi.restoreAllMocks();
      return mark.hits.map(Math.round);
    };
    const plain = hits(null);
    expect(plain.length).toBeGreaterThan(3);
    for (const id of ['quakePaw', 'grudge', 'retaliate']) expect(hits(id), id).toEqual(plain);
  });
});

describe("the summons' options (HOR-2581)", () => {
  /** A world raising `skills`' beasts for `seconds` under `mods`, then under `then` for `after`. */
  const raise = (skills: Parameters<typeof build>[0], mods: Record<string, string>, seconds: number, then?: Record<string, string>, after = 0) => {
    const world = castWorld('druid', [dummy(2000, 0)]);
    world.player.skillMods = mods;
    castFor(world, build(skills), seconds);
    if (then) {
      world.player.skillMods = then;
      castFor(world, build(skills), after);
    }
    return world;
  };
  const mods = (world: World, group: string) => minionsOf(world, group).map((m: Minion) => m.def.mod ?? null);

  test('Champion after Legion keeps to its two spirit wolves', () => {
    const world = raise({ summonSpiritWolf: 1 }, { summonSpiritWolf: 'legion' }, 14, { summonSpiritWolf: 'champion' }, 4);
    expect(mods(world, 'spiritWolf')).toEqual(['champion', 'champion']);
  });

  test('Fenris after Legion: one dire wolf, raised as Fenris, its bite stunning', () => {
    const world = raise({ summonFenris: 1 }, { summonFenris: 'legion' }, 10, { summonFenris: 'fenris' }, 3);
    expect(mods(world, 'direWolf')).toEqual(['fenris']);
  });

  test("Nightwing's endless raven goes once the option changes", () => {
    const world = raise({ raven: 8 }, { raven: 'nightwing' }, 3, { raven: 'blinding' }, 3);
    expect(mods(world, 'raven').every((m) => m === 'blinding')).toBe(true);
    expect(minionsOf(world, 'raven').every((m) => m.def.hits !== undefined)).toBe(true);
  });

  test('Wild Pack sends the grizzly back; Rabid Pack raises the wolves anew, their bites poisoning', () => {
    const wild = raise({ summonGrizzly: 1 }, {}, 3, { summonGrizzly: 'wildPack' }, 2);
    expect(minionsOf(wild, 'grizzly')).toHaveLength(0);
    const rabid = raise({ summonGrizzly: 1 }, {}, 6, { summonGrizzly: 'rabidPack' }, 3);
    expect(mods(rabid, 'spiritWolf').every((m) => m === 'rabidPack')).toBe(true);
    expect(mods(rabid, 'grizzly')).toEqual(['rabidPack']);
  });

  test("Thicket's creepers under a Carrion Vine stand, never trimmed to the vine's two and raised again", () => {
    const world = castWorld('druid', [dummy(2000, 0)]);
    world.player.skillMods = { plaguePoppy: 'thicket' };
    const seen = new Set<Minion>();
    castFor(world, build({ cycleOfLife: 1 }), 10, (w) => {
      if (w.time > 6) for (const m of minionsOf(w, 'creeper')) seen.add(m);
    });
    expect(minionsOf(world, 'creeper')).toHaveLength(3);
    expect(seen.size).toBe(3);
  });

  test("Frost Wolves' +35% is the bite's: the wolves' life is the plain one's", () => {
    const plain = raise({ summonSpiritWolf: 1 }, {}, 2);
    const frost = raise({ summonSpiritWolf: 1 }, { summonSpiritWolf: 'frostWolves' }, 2);
    const [a] = minionsOf(plain, 'spiritWolf');
    const [b] = minionsOf(frost, 'spiritWolf');
    expect(b.maxLife).toBe(a.maxLife);
    expect(b.damage).toBeCloseTo(a.damage * 1.35, 5);
  });
});

test("Stillness's stacks take Spirit Keeper's share, as a meal's do", () => {
  const haste = (keeper: number) => {
    const world = castWorld('druid', [dummy(2000, 0)]);
    world.player.skillMods = { vines: 'stillness' };
    syncPassives(world.player, { spiritKeeper: keeper });
    castFor(world, build({ vines: 1 }), 4, (w) => {
      w.player.stillFor = 1;
    });
    return world.player.castSpeed;
  };
  expect(haste(5)).toBeLessThan(haste(0));
});

describe("Spirit of Barbs' Bramble (HOR-3492)", () => {
  /** What one blow of 100 on him sends back, in all, to a crowd of `n` pressed against him. */
  const back = (n: number, option: string | null) => {
    const crowd = Array.from({ length: n }, (_, i) => dummy(20 + i, (i % 3) * 4));
    const world = castWorld('druid', crowd);
    if (option) world.player.skillMods = { spiritOfBarbs: option };
    castFor(world, build({ spiritOfBarbs: 8 }), 1);
    const before = crowd.map((e) => e.hits.length);
    world.player.avoidHit!(world, 100);
    return crowd.reduce((sum, e, i) => sum + e.hits.slice(before[i]).reduce((a, b) => a + b, 0), 0);
  };

  test('sends back three quarters to each of up to 6, so it beats 3 at full once 5 or more stand round him', () => {
    expect(back(8, null)).toBeGreaterThan(0);
    expect(back(8, 'bramble')).toBeCloseTo(back(8, null) * 1.5, 6);
    expect(back(4, 'bramble')).toBeCloseTo(back(4, null), 6);
    expect(back(2, 'bramble')).toBeCloseTo(back(2, null) * 0.75, 6);
  });
});

describe("gear's Spirit of Barbs, as D2's (HOR-5460)", () => {
  test("a charge's thorns are D2's 50% and 10% a level at its own level, 110% at Wisp Projector's 7", () => {
    const world = castWorld('druid', []);
    expect(spiritBoon(world, { spirit: { kind: 'spiritOfBarbs', level: 1, gear: true, d2: 7 } }).thorns).toBeCloseTo(1.1, 9);
  });

  test('it answers a melee blow alone, onto the monster that struck', () => {
    const striker = dummy(20, 0);
    const beside = dummy(24, 4);
    const world = castWorld('druid', [striker, beside]);
    for (const e of world.enemies) world.grid.insert(e);
    world.source = 'gear Wisp Projector';
    world.castD2 = 7;
    expect(SKILLS.spiritOfBarbs.cast(world, 1)).toBe(true);
    world.source = null;
    world.castD2 = undefined;
    world.player.avoidHit!(world, 100);
    expect([striker.hits.length, beside.hits.length]).toEqual([0, 0]);
    world.player.avoidHit!(world, 100, striker as never);
    expect(striker.hits.length).toBe(1);
    expect(beside.hits.length).toBe(0);
  });
});
