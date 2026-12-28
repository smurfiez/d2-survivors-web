// HOR-6939: a Necromancer's revived monster drawn as a solid black box. Revive raised a body with the art it fell in,
// kept in the corpse's note for 3 s; when its look was let go in that time (its last monster fell, the bodies cut to
// stills) and asked for again, the bank loaded the look anew and the body's art was freed. The revived monster drew
// those freed pages: black boxes, "addressModeU" of null, "Sprite (no owner) draws freed reanimatedhorde1-WL"
// (HOR-8055, the live desktop app's Cow tier on 21 Nov). It is drawn with the bank's own art for its look instead.
import { Texture } from 'pixi.js';
import { describe, expect, test, vi } from 'vitest';
import type { Anim, AnimSet } from '../src/game/sprites.ts';
import type { Enemy, World } from '../src/game/types.ts';

const MODES = ['S1', 'NU', 'WL', 'A1', 'DT'];
const LOOK = 'reanimatedhorde1';

vi.mock('../src/game/bestiary.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/game/bestiary.ts')>()),
  monsterData: () => ({ index: { [LOOK]: Object.fromEntries(MODES.map((mode) => [mode, 1e6])) }, missiles: {} }),
}));
vi.mock('../src/game/sprites.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/game/sprites.ts')>()),
  loadPackedAnim: async (): Promise<Anim> => ({
    frames: Array.from({ length: 8 }, () => [new Texture({ source: Texture.WHITE.source }), new Texture({ source: Texture.WHITE.source })]),
    directions: 8,
    framesPerDirection: 2,
    anchorX: 0.5,
    anchorY: 1,
  }),
  // As the game frees a page's frames (sprites.ts unloadAnim): each texture destroyed.
  unloadAnim: (anim: Anim) => {
    for (const row of anim.frames) for (const texture of row) texture.destroy(false);
  },
  packedPageBytes: () => 0,
}));

const { MonsterBank, emptyDemand } = await import('../src/game/monsterBank.ts');
const { build, castOnce, castWorld, slain } = await import('./castWorld.ts');
const { kitFor } = await import('../src/game/classes/index.ts');
const { minionsOf } = await import('../src/game/minions.ts');
const { isFreed } = await import('../src/game/textureCheck.ts');

const freedIn = (set: AnimSet | null | undefined) => Object.values(set ?? {}).some((anim) => anim?.frames.some((row) => row.some(isFreed)));

async function bankWithLook() {
  vi.stubGlobal('fetch', async () => new Response(JSON.stringify(Object.fromEntries(MODES.map((mode) => [mode, {}])))));
  const bank = new MonsterBank({ missiles: {} } as never);
  // An online run's (the live desktop app's): Revive takes any body, whatever the bank holds (monsterBank.ts kept).
  bank.lockstep = true;
  const ask = () => {
    const demand = emptyDemand();
    demand.looks.set(LOOK, new Set(MODES));
    bank.request(demand);
  };
  ask();
  await vi.waitFor(() => expect(bank.anims(LOOK)).not.toBeNull());
  return { bank, ask };
}

/** A Returned slain in the art its look had then, for Revive to find. */
function body(anims: AnimSet, x: number): Enemy {
  const e = slain(x, 0, 300);
  return Object.assign(e, { look: LOOK, anims, type: { ...e.type, look: LOOK, speed: 60, radius: 14, velocity: 0 } });
}

describe('a revived monster whose look was let go and asked for again since it fell (HOR-6939)', () => {
  test('rises in the art the bank holds now, never the freed art it fell in', async () => {
    const { bank, ask } = await bankWithLook();
    const fellIn = bank.anims(LOOK)!;
    // (The cast's two skeletons take the two nearest.)
    const world = castWorld('necromancer', [body(fellIn, 40), body(fellIn, 60), body(fellIn, 80)]);
    Object.assign(world, { monsters: bank });
    // His field notes the body as it falls.
    kitFor('necromancer')!.update!(world, 0);
    // The look's last monster has fallen and nothing asks for it: it's let go, its pages freed.
    bank.request(emptyDemand());
    bank.collect(world as World);
    expect(bank.has(LOOK)).toBe(false);
    expect(freedIn(fellIn)).toBe(true);
    // More of its kind come: the bank loads the look anew, within the body's 3 s.
    ask();
    await vi.waitFor(() => expect(bank.anims(LOOK)).not.toBeNull());
    castOnce(world, build({ revive: 1 }), 'revive', 0.5);
    const [risen] = minionsOf(world, 'revive');
    expect(risen).toBeDefined();
    expect(isFreed(risen.sprite.texture)).toBe(false);
    expect(freedIn(risen.def.anims)).toBe(false);
    expect(risen.def.anims?.WL).toBe(bank.anims(LOOK)!.WL);
  });

  test('the art the bank hands it follows the look: let go and loaded again, it is the new art', async () => {
    const { bank, ask } = await bankWithLook();
    const art = bank.raisedArt(LOOK)!;
    expect(art.WL).toBe(bank.anims(LOOK)!.WL);
    const world = castWorld('necromancer', []);
    bank.request(emptyDemand());
    bank.collect(world);
    // Not in the bank: nothing to draw, never a freed page.
    expect(art.WL).toBeUndefined();
    ask();
    await vi.waitFor(() => expect(bank.anims(LOOK)).not.toBeNull());
    expect(art.WL).toBe(bank.anims(LOOK)!.WL);
    expect(freedIn(art)).toBe(false);
    expect(bank.raisedArt(null)).toBeNull();
  });
});
