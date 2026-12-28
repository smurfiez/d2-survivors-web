// HOR-5729 (web, Paladin): monsters went on attacking a converted monster that was gone, unseen. A converted monster fights as a minion with a body monsters go for
// (summonBodies.ts). When its time ran out or it fell, Conversion let it go (paladin.ts release) by marking the minion
// dead itself, past the minions' own dying path that takes the body off the field, so monsters and their missiles kept
// going for an unseen body where it had stood. D2 1.14: a converted monster that turns back is just a monster again.
import { Sprite, Texture } from 'pixi.js';
import { describe, expect, test, vi } from 'vitest';
import { build, castOnce, castWorld, dummy } from './castWorld.ts';
import { minionsOf } from '../src/game/minions.ts';
import { bodiesOf } from '../src/game/summonBodies.ts';
import type { Enemy, World } from '../src/game/types.ts';

// The converted monster that dies as itself rolls its drop (combat.ts kill), and about 1 run in 80 an item falls whose
// floor name draws text on a DOM canvas (worldText.ts), which Node has none of: "document is not defined" (HOR-6447).
// What drops isn't what this file tests, so the floor's names are blank sprites here.
vi.mock('../src/game/worldText.ts', async (actual) => ({
  ...(await actual<typeof import('../src/game/worldText.ts')>()),
  worldLabel: () => new Sprite(Texture.WHITE),
  itemLabel: () => new Sprite(Texture.WHITE),
}));

/** A walking monster of `look`, as Conversion turns. */
const walker = (x: number, y: number) => Object.assign(dummy(x, y), { speed: 80, maxLife: 200, look: 'fallen' }) as unknown as Enemy;

/** A Paladin's world with one walking monster near him and a monster bank that always asks for its look. */
function world() {
  const w = castWorld('paladin', [walker(60, 0)]);
  Object.assign(w.player, { life: 1000, maxLife: 1000 });
  (w as unknown as { monsters: unknown }).monsters = { waiting: false, hold() {}, wants: () => true };
  return w;
}

const run = (w: World, seconds: number) => castOnce(w, build({ conversion: 1 }), 'conversion', seconds);

describe('a converted monster leaves no body behind once it goes (HOR-5729)', () => {
  test('its time up, it turns back and no summon body is left for monsters to go for', () => {
    const w = world();
    run(w, 0.2);
    const [m] = minionsOf(w, 'conversion');
    expect(m).toBeDefined();
    expect(bodiesOf(w)).toContain(m.body);
    // Past any Conversion time.
    run(w, 120);
    expect(minionsOf(w, 'conversion')).toHaveLength(0);
    expect(bodiesOf(w)).toHaveLength(0);
  });

  test('fallen, it dies as itself and no summon body is left for monsters to go for', () => {
    const w = world();
    run(w, 0.2);
    const [m] = minionsOf(w, 'conversion');
    expect(m).toBeDefined();
    m.life = 0;
    run(w, 0.1);
    expect(minionsOf(w, 'conversion')).toHaveLength(0);
    expect(bodiesOf(w)).toHaveLength(0);
  });
});

describe("Conversion's Beacon stands one at a time (HOR-8669)", () => {
  test("a converted monster's Beacon holds the skill's one Lure: no second Lure of Conversion rises while it stands", async () => {
    const { lureAt } = await import('../src/game/classes/lure.ts');
    const w = world();
    w.player.skillMods = { conversion: 'beacon' };
    run(w, 0.2);
    expect(minionsOf(w, 'conversion')).toHaveLength(1);
    // Conversion's own key is taken: three converted drew three Lures on one pile before.
    expect(lureAt(w, { x: 0, y: 0 }, 100, 1, undefined, 'conversion')).toBe(false);
  });
});
