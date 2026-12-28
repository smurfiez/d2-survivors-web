// HOR-633: Lister the Tormentor, whose Minion of Destruction look was still loading in the Throne, came drawn as Baal:
// every monstats Id starting with baal stood in as Baal himself. And a super unique that came before its look takes its
// own colours once they're in, not its kind's.
import { describe, expect, test } from 'vitest';
import { fallbackFor } from '../src/game/bestiary.ts';
import { dress } from '../src/game/enemies.ts';
import type { AnimSet } from '../src/game/sprites.ts';
import type { Enemy, World } from '../src/game/types.ts';

describe('only Baal stands in as Baal (HOR-633)', () => {
  test('Baal and his clone do', () => {
    expect(fallbackFor('baalcrab')).toBe('baal');
    expect(fallbackFor('baalclone')).toBe('baal');
  });

  test("his Minions of Destruction, High Priests and Festering Appendages don't", () => {
    for (const id of ['baalminion1', 'baalminion2', 'baalminion3', 'baalhighpriest', 'baaltentacle1']) expect(fallbackFor(id)).not.toBe('baal');
    expect(fallbackFor('baalminion1')).toBe('brute');
  });
});

const pose = () => ({ frames: [[{ id: 'wl' }]], directions: 1, framesPerDirection: 1, anchorX: 0.5, anchorY: 0.9 });

function world(loaded: Record<string, AnimSet>) {
  return { monsters: { anims: (look: string | null) => (look && loaded[look]) || null } } as unknown as World;
}

/** Bartuc the Bloody, who came as a stand-in before his own colours or his kind's look were in. */
function bartuc() {
  return {
    type: { look: 'baalhighpriest' },
    rank: 'boss',
    look: null,
    dressAs: 'su-ismail-vilehand',
    anims: null,
    dead: false,
    direction: 0,
    sprite: { texture: null, tint: 0, anchor: { set() {} } },
  } as unknown as Enemy;
}

describe('a super unique that came before its look dresses in its own colours (HOR-633)', () => {
  test("its own look once in, ahead of its kind's", () => {
    const e = bartuc();
    expect(dress(world({ baalhighpriest: { WL: pose() as never }, 'su-ismail-vilehand': { WL: pose() as never } }), e)).toBe(true);
    expect(e.look).toBe('su-ismail-vilehand');
    expect(e.dressAs).toBeUndefined();
  });

  test("its kind's when its own isn't in yet", () => {
    const e = bartuc();
    expect(dress(world({ baalhighpriest: { WL: pose() as never } }), e)).toBe(true);
    expect(e.look).toBe('baalhighpriest');
  });
});
