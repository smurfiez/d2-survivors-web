// The monster bank never frees what a monster still standing wears (HOR-1249): its AnimSet, whatever frame it shows
// this moment. The smoke gate caught cr_lancer3-WL drawn 5 ms after it was freed, at Andariel's death, once
// the field gave way to her: a frame's check only sees what's drawn now, and the walk's next step comes after.
import { Container, Sprite, Texture } from 'pixi.js';
import { describe, expect, test, vi } from 'vitest';
import type { Anim } from '../src/game/sprites.ts';
import type { World } from '../src/game/types.ts';

const MODES = ['NU', 'WL', 'A1', 'DT'];

vi.mock('../src/game/bestiary.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/game/bestiary.ts')>()),
  monsterData: () => ({ index: { cr_lancer3: Object.fromEntries(MODES.map((mode) => [mode, 1e6])) }, missiles: {} }),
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

async function loaded() {
  vi.stubGlobal('fetch', async () => new Response(JSON.stringify(Object.fromEntries(MODES.map((mode) => [mode, {}])))));
  const bank = new MonsterBank({ missiles: {} } as never);
  const demand = emptyDemand();
  demand.looks.set('cr_lancer3', new Set(MODES));
  bank.request(demand);
  await vi.waitFor(() => expect(bank.anims('cr_lancer3')).not.toBeNull());
  return { bank, anims: bank.anims('cr_lancer3')! };
}

/** A world with one lancer standing on screen, its sprite showing `texture`, worn as `look`. */
function world(anims: object, texture: Texture, look: string | null) {
  const stage = new Container();
  const sprite = new Sprite(texture);
  stage.addChild(sprite);
  const e = { look, anims, anim: null, dead: false, rank: 'normal', x: 10, y: 0, sprite, retiring: false };
  const w = { time: 1, act: 0, player: { x: 0, y: 0 }, view: { halfW: 400, halfH: 300 }, enemies: [e], corpses: [], hostiles: [], missiles: [], stage, layer: stage } as unknown as World;
  return { w, e };
}

describe('what a monster standing wears', () => {
  test("isn't freed while it stands, though the bank didn't count it, and goes once it has fallen", async () => {
    unloaded.length = 0;
    const { bank, anims } = await loaded();
    const walk = anims.WL!;
    // Between two steps it shows none of the look's frames; nothing asks for the look any more.
    const { w, e } = world(anims, Texture.WHITE, null);
    bank.request(emptyDemand());
    bank.collect(w);
    expect(bank.has('cr_lancer3')).toBe(false);
    // Its walk's frames are alive for its next step.
    expect(unloaded).not.toContain(walk);
    expect(walk.frames[0][0].destroyed).toBe(false);
    e.dead = true;
    bank.collect(w);
    expect(unloaded).toContain(walk);
    expect(unloaded).toHaveLength(MODES.length);
  });

  test('a look given way while its monsters back off keeps their walk and death, and lets the rest go at once', async () => {
    unloaded.length = 0;
    const { bank, anims } = await loaded();
    const attack = anims.A1!;
    const { w } = world(anims, anims.WL!.frames[0][0], 'cr_lancer3');
    bank.request(emptyDemand());
    bank.collect(w);
    expect(Object.keys(anims).sort()).toEqual(['DT', 'WL']);
    // Out of the set it wears, so nothing can play it: freed now, not held for the monster.
    expect(unloaded).toContain(attack);
  });
});

describe('in lockstep, a look its monsters still fight in (HOR-7938)', () => {
  // An online run's monsters are the run's (MonsterBank.lockstep): they never back off or go off-screen when the field
  // drops their look, as offline's do, so they fight on in it. Skipped before it was counted, such a monster's look was
  // let go or cut to a walk and a death: on 14 Nov two beta players' zombies fought on as white discs ("monster
  // bank: zombie1 let go while a zombie1 wearing it stands", then "drawn as its placeholder ... (cut down)").
  test('stays loaded whole while one stands, its attack too, and goes once it has fallen', async () => {
    unloaded.length = 0;
    const { bank, anims } = await loaded();
    bank.lockstep = true;
    const whole = { ...anims };
    const { w, e } = world(anims, anims.A1!.frames[0][0], 'cr_lancer3');
    bank.request(emptyDemand());
    bank.collect(w);
    expect(bank.has('cr_lancer3')).toBe(true);
    expect(Object.keys(anims).sort()).toEqual([...MODES].sort());
    expect(unloaded).toEqual([]);
    // The run's monster: never sent off nor set backing off by the bank.
    expect(e.dead).toBe(false);
    expect(e.retiring).toBe(false);
    // Fallen and gone from the screen: the look goes, every mode of it.
    e.dead = true;
    e.sprite.texture = Texture.WHITE;
    bank.collect(w);
    expect(bank.has('cr_lancer3')).toBe(false);
    expect(unloaded.sort()).toEqual(Object.values(whole).sort());
  });

  test('far off-screen as well: it still stands in the run, so its look stays', async () => {
    unloaded.length = 0;
    const { bank, anims } = await loaded();
    bank.lockstep = true;
    const { w, e } = world(anims, anims.WL!.frames[0][0], 'cr_lancer3');
    e.x = 5000;
    bank.request(emptyDemand());
    bank.collect(w);
    expect(e.dead).toBe(false);
    expect(bank.has('cr_lancer3')).toBe(true);
    expect(Object.keys(anims).sort()).toEqual([...MODES].sort());
    expect(unloaded).toEqual([]);
  });
});

describe('offline, unchanged (HOR-7938)', () => {
  test('a monster far off-screen of a dropped look is sent off, and its look goes', async () => {
    unloaded.length = 0;
    const { bank, anims } = await loaded();
    const { w, e } = world(anims, anims.WL!.frames[0][0], 'cr_lancer3');
    e.x = 5000;
    bank.request(emptyDemand());
    bank.collect(w);
    expect(e.dead).toBe(true);
    expect(bank.has('cr_lancer3')).toBe(false);
  });
});
