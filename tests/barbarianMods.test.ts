// The Barbarian's skill modifier bugs from the 26 Oct audit (docs/audits/2026-10-26-skill-modifiers.md, bugs 5-7):
// Leap's Rumble (HOR-3485), Howl's Echo (HOR-3486) and Grim Ward's Martyr Totem (HOR-3487). castWorld's monsters stand
// still, and a frightened one here runs off along its heading, as enemies.ts walks it, else walks at him.
import { simRandom } from '../src/game/simRandom.ts';
import { describe, expect, test } from 'vitest';
import { build, castFor, castOnce, castWorld, dummy, type Dummy } from './castWorld.ts';
import { kitFor } from '../src/game/classes/index.ts';
import type { World } from '../src/game/types.ts';
import { seedRandom } from './random.ts';

const DT = 1 / 60;
/** A monster's walk in px a second: hordeArena.ts's, about a D2 velocity of 3. */
const PACE = 60;

function barbarian(skill: string, option: string | null, pack: Dummy[]) {
  const world = castWorld('barbarian', pack);
  kitFor('barbarian')!.setUp!(world);
  if (option) world.player.skillMods = { [skill]: option };
  return world;
}

/** A pack of `count` round (x, y), spread over `spread` px, seeded. */
function pack(count: number, x: number, y: number, spread: number) {
  seedRandom(3);
  return Array.from({ length: count }, () => {
    const a = simRandom() * Math.PI * 2;
    const r = Math.sqrt(simRandom()) * spread;
    return dummy(x + Math.cos(a) * r, y + Math.sin(a) * r);
  });
}

/** One frame of the pack's walk: a frightened monster (its heading set) runs along it, the rest close on him. */
function walk(world: World) {
  const { player } = world;
  for (const e of world.enemies) {
    if (e.heading) {
      e.x += e.heading.x * PACE * DT;
      e.y += e.heading.y * PACE * DT;
      continue;
    }
    const [dx, dy] = [player.x - e.x, player.y - e.y];
    const d = Math.hypot(dx, dy);
    const stop = player.radius + e.radius + 4;
    if (d > stop) {
      const step = Math.min(d - stop, PACE * DT);
      e.x += (dx / d) * step;
      e.y += (dy / d) * step;
    }
  }
}

describe("Leap's Rumble (HOR-3485)", () => {
  /** Monsters of a still pack each landing of one level-8 Rumble strikes. */
  const landings = () => {
    const still = pack(20, 0, 0, 90);
    const world = barbarian('leap', 'rumble', still);
    // He leaps into the pack's middle from where he stands.
    Object.assign(world.player, { x: -200, y: 0 });
    castOnce(world, build({ leap: 8 }), 'leap', 2);
    return [still.filter((e) => e.hits.length >= 1).length, still.filter((e) => e.hits.length >= 2).length];
  };

  test('its second landing finds the pack the first struck', () => {
    const [first, second] = landings();
    expect(first).toBeGreaterThan(10);
    expect(second).toBe(first);
  });

  test('the second landing still throws them back, as plain Leap does', () => {
    const at = pack(20, 0, 0, 90).map((e) => [e.x, e.y]);
    const still = pack(20, 0, 0, 90);
    const world = barbarian('leap', 'rumble', still);
    Object.assign(world.player, { x: -200, y: 0 });
    castOnce(world, build({ leap: 8 }), 'leap', 2);
    const moved = still.filter((e, i) => Math.hypot(e.x - at[i][0], e.y - at[i][1]) > 30).length;
    expect(moved).toBeGreaterThan(10);
  });
});

describe("Howl's Echo (HOR-3486)", () => {
  /** The share of the horde's monster-seconds spent fleeing over a minute of howls at `level`, hurt all along, by seed. */
  const uptime = (option: string | null, level: number, seed: number) => {
    seedRandom(seed);
    const horde = Array.from({ length: 24 }, () => {
      const a = simRandom() * Math.PI * 2;
      const r = 80 + simRandom() * 240;
      return dummy(Math.cos(a) * r, Math.sin(a) * r);
    });
    const world = barbarian('howl', option, horde);
    let [feared, all] = [0, 0];
    castFor(world, build({ howl: level }), 60, (w) => {
      w.player.life = w.player.maxLife * 0.3;
      walk(w);
      feared += horde.filter((e) => e.heading).length;
      all += horde.length;
    });
    return feared / all;
  };
  /** Over four seeds. */
  const meanUptime = (option: string | null, level: number) => [1, 2, 3, 4].reduce((s, seed) => s + uptime(option, level, seed), 0) / 4;

  test('the echo adds fear at every level', () => {
    for (const level of [1, 4, 6, 8]) {
      const plain = meanUptime(null, level);
      const echo = meanUptime('echo', level);
      expect(echo, `Howl ${level}`).toBeGreaterThan(plain);
    }
  });
});

describe("Grim Ward's Martyr Totem (HOR-3487)", () => {
  /** Of the monsters a level's totem frightened, as a horde walks in, how many its burst finds, and how many it frightened. */
  const burst = (level: number) => {
    seedRandom(9);
    const horde = Array.from({ length: 24 }, () => {
      const a = simRandom() * Math.PI * 2;
      const r = 60 + simRandom() * 200;
      return dummy(Math.cos(a) * r, Math.sin(a) * r);
    });
    const world = barbarian('grimWard', 'martyrTotem', horde);
    const touched = new Set<Dummy>();
    // Until just after it falls: one totem, never another.
    castFor(world, build({ grimWard: level }), (5 + 0.5 * (level - 1)) * 0.6 + 0.3, (w) => {
      walk(w);
      for (const e of horde) if (e.heading) touched.add(e);
    });
    return { hit: [...touched].filter((e) => e.hits.length).length, touched: touched.size };
  };

  test('its burst finds the monsters it frightened', () => {
    for (const level of [1, 5, 8]) {
      const { hit, touched } = burst(level);
      expect(touched, `Grim Ward ${level}`).toBeGreaterThan(15);
      expect(hit, `Grim Ward ${level}`).toBeGreaterThanOrEqual(touched * 0.9);
    }
  });
});
