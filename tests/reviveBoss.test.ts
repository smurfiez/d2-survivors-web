// Revive held the look of each monster it raised in the monster bank (MonsterBank.hold) for its whole 180 s and 3 s
// on, as Conversion did (HOR-3435). On a light field the act boss's art waits for room until no other look is left in memory
// (monsterBank.ts fitPhone), so a Necromancer's revived held a tier's boss back until ROOM_WAIT (15 s) let him come
// whatever was held. Now a revived monster's look is held a few seconds at a time while it stands, and while the bank
// waits for room one whose look the act no longer asks for falls, as the field's monsters of that look give way.
import { describe, expect, test } from 'vitest';
import { build, castOnce, castWorld, slain } from './castWorld.ts';
import { kitFor } from '../src/game/classes/index.ts';
import { minionsOf } from '../src/game/minions.ts';
import type { Enemy, World } from '../src/game/types.ts';

/** A slain monster of `look` that walks, as Revive raises. */
function body(x: number): Enemy {
  const e = slain(x, 0, 300);
  Object.assign(e, { look: 'fallen', type: { ...e.type, speed: 60, radius: 14, velocity: 0 } });
  return e;
}

/** A Necromancer's world whose monster bank says whether it waits for room and whether the act asks for a look. */
function world() {
  const w = castWorld('necromancer', [body(40), body(60), body(80)]);
  const holds = new Map<string, number>();
  const bank = {
    waiting: false,
    wanted: true,
    hold(look: string | null, until: number) {
      if (look) holds.set(look, Math.max(until, holds.get(look) ?? 0));
    },
    wants: () => bank.wanted,
    raisedArt: () => null,
  };
  (w as unknown as { monsters: typeof bank }).monsters = bank;
  kitFor('necromancer')!.update!(w, 0);
  return { w, bank, holds };
}

const run = (w: World, seconds: number) => castOnce(w, build({ revive: 1 }), 'revive', seconds);

describe("Revive's raised give way to the act's art as the field does", () => {
  test('once the bank waits for room and the act no longer asks for its look, it falls and its hold lapses', () => {
    const { w, bank, holds } = world();
    run(w, 0.5);
    expect(minionsOf(w, 'revive')).toHaveLength(1);
    // Held only a few seconds ahead at a time, not for its whole 180 s.
    expect(holds.get('fallen')!).toBeLessThanOrEqual(w.time + 3.01);

    bank.waiting = true;
    bank.wanted = false;
    const at = w.time;
    run(w, 0.1);
    expect(minionsOf(w, 'revive')).toHaveLength(0);
    expect(holds.get('fallen')!).toBeLessThanOrEqual(at + 3.01);
  });

  test('while the act still asks for its look, it fights on, waiting or not', () => {
    const { w, bank } = world();
    run(w, 0.5);
    bank.waiting = true;
    run(w, 1);
    expect(minionsOf(w, 'revive')).toHaveLength(1);
  });
});
