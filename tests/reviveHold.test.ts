// A look held only for a Necromancer's revived monsters keeps what minions.ts plays for them (HOR-308): their walk,
// idle, attack and death, and their rise (S1) only while one of them is still rising. Nothing more is raised of a look
// the field no longer asks for, so once the last has risen its rise goes.
import { Container, Sprite, Texture } from 'pixi.js';
import { describe, expect, test, vi } from 'vitest';
import type { Anim } from '../src/game/sprites.ts';
import type { World } from '../src/game/types.ts';

const MODES = ['S1', 'NU', 'WL', 'A1', 'A2', 'DT'];

vi.mock('../src/game/bestiary.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/game/bestiary.ts')>()),
  monsterData: () => ({ index: { sandmaggot2: Object.fromEntries(MODES.map((mode) => [mode, 1e6])) }, missiles: {} }),
}));
const unloaded: Anim[] = [];
vi.mock('../src/game/sprites.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/game/sprites.ts')>()),
  loadPackedAnim: async (): Promise<Anim> => ({
    frames: [[new Texture({ source: Texture.WHITE.source }), new Texture({ source: Texture.WHITE.source })]],
    directions: 1,
    framesPerDirection: 2,
    anchorX: 0.5,
    anchorY: 1,
  }),
  unloadAnim: (anim: Anim) => void unloaded.push(anim),
  packedPageBytes: () => 0,
}));

const { MonsterBank, emptyDemand } = await import('../src/game/monsterBank.ts');

/** The world collect() looks at: no monsters, no bodies, a revived Sand Maggot's sprite in its layer. */
function world(time: number) {
  const layer = new Container();
  const sprite = new Sprite(Texture.WHITE);
  layer.addChild(sprite);
  const w = { time, act: 1, player: { x: 0, y: 0 }, view: { halfW: 400, halfH: 300 }, enemies: [], corpses: [], hostiles: [], missiles: [], layer } as unknown as World;
  return { world: w, sprite };
}

describe('a look held for revived monsters', () => {
  test('keeps what they play, and their rise only while one is rising', async () => {
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify(Object.fromEntries(MODES.map((mode) => [mode, {}])))));
    const bank = new MonsterBank({ missiles: {} } as never);
    const demand = emptyDemand();
    demand.looks.set('sandmaggot2', new Set(MODES));
    bank.request(demand);
    await vi.waitFor(() => expect(bank.anims('sandmaggot2')).not.toBeNull());
    const anims = bank.anims('sandmaggot2')!;
    const rise = anims.S1!;
    // A Sand Maggot rises, revived, as the field moves on.
    bank.hold('sandmaggot2', 183);
    bank.request(emptyDemand());
    const { world: w, sprite } = world(1);
    sprite.texture = rise.frames[0][1];
    bank.collect(w);
    expect(Object.keys(anims).sort()).toEqual(['A1', 'DT', 'NU', 'S1', 'WL']);
    // It has risen and walks.
    sprite.texture = anims.WL!.frames[0][0];
    w.time = 2;
    bank.collect(w);
    expect(Object.keys(anims).sort()).toEqual(['A1', 'DT', 'NU', 'WL']);
    expect(unloaded).toContain(rise);
    // And all of it goes once the hold is over and nothing draws it.
    sprite.texture = Texture.WHITE;
    w.time = 184;
    bank.collect(w);
    expect(bank.has('sandmaggot2')).toBe(false);
    expect(unloaded).toHaveLength(MODES.length);
  });
});
