// HOR-3435 (Terror): with the Paladin's Legion the act boss came only once its minions were gone.
// Conversion holds the look of each monster it turns in the monster bank (MonsterBank.hold) for the whole of its time
// and 3 s on. On a light field the act boss's art waits for room until no other look is left in memory (monsterBank.ts):
// the field backs off for him, but the converted's held looks stayed, so he came only as their time ran out.
// A light-field tier played with the real Director and bank (the extracted catalog) put Baal 10.3 s after the ninth wave with
// Legion's six turned, 2.3 s without. Now, while the bank waits for room, a converted monster whose look the act no
// longer asks for is let go as the field is, and its hold lapses with it.
import { describe, expect, test } from 'vitest';
import { build, castOnce, castWorld, dummy } from './castWorld.ts';
import { minionsOf } from '../src/game/minions.ts';
import type { Enemy, World } from '../src/game/types.ts';

/** A walking monster of `look`, as Conversion turns. */
const walker = (x: number, y: number) => Object.assign(dummy(x, y), { speed: 80, maxLife: 200, look: 'fallen' }) as unknown as Enemy;

/** A Paladin's world whose monster bank says whether it waits for room and whether the act asks for a look. */
function world(mod?: string) {
  const w = castWorld('paladin', [walker(60, 0)]);
  Object.assign(w.player, { life: 1000, maxLife: 1000 });
  if (mod) w.player.skillMods = { conversion: mod };
  const holds = new Map<string, number>();
  const bank = {
    waiting: false,
    wanted: true,
    hold(look: string | null, until: number) {
      if (look) holds.set(look, Math.max(until, holds.get(look) ?? 0));
    },
    wants: () => bank.wanted,
  };
  (w as unknown as { monsters: typeof bank }).monsters = bank;
  return { w, bank, holds };
}

const run = (w: World, seconds: number) => castOnce(w, build({ conversion: 1 }), 'conversion', seconds);

describe("Conversion's turned monsters give way to the act's art as the field does (HOR-3435)", () => {
  for (const mod of [undefined, 'legion']) {
    test(`${mod ?? 'plain'}: once the bank waits for room and the act no longer asks for its look, it goes and its hold lapses`, () => {
      const { w, bank, holds } = world(mod);
      run(w, 0.2);
      const [m] = minionsOf(w, 'conversion');
      expect(m).toBeDefined();
      // Held only a few seconds ahead at a time, not for its whole time.
      expect(holds.get('fallen')!).toBeLessThanOrEqual(w.time + 3.01);

      // The boss's art waits for room, the field's looks giving way.
      bank.waiting = true;
      bank.wanted = false;
      const at = w.time;
      run(w, 0.1);
      expect(minionsOf(w, 'conversion')).toHaveLength(0);
      expect(w.enemies.filter((e) => !e.dead)).toHaveLength(0);
      expect(holds.get('fallen')!).toBeLessThanOrEqual(at + 3.01);
    });
  }

  test('while the act still asks for its look, it fights its time out, waiting or not', () => {
    const { w, bank } = world();
    run(w, 0.2);
    bank.waiting = true;
    run(w, 1);
    expect(minionsOf(w, 'conversion')).toHaveLength(1);
  });
});
