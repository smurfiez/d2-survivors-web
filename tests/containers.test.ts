// D2's other containers open (HOR-1117): the scattered scenery D2 opens for loot (objects.txt OperateFn, and Selectable0)
// is kicked open as a barrel is, plays D2's opening and lies open for the act; it drops by D2's chests' treasure class,
// mostly nothing. Every other piece stays scenery, so decoration doesn't turn into poppables (HOR-649).
import { drawFrom } from './random.ts';
import { Container, Texture } from 'pixi.js';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Enemy, World } from '../src/game/types.ts';

vi.mock('../src/game/enemies.ts', async (actual) => ({
  ...(await actual<typeof import('../src/game/enemies.ts')>()),
  spawnEnemy: (world: World, kind: string, x: number, y: number) => {
    const e = { kind, x, y, radius: 10, life: 1, maxLife: 1, rank: 'breakable', dead: false, sprite: { visible: true, destroy() {} } } as unknown as Enemy;
    world.enemies.push(e);
    return e;
  },
}));

const { CONTAINER_FNS, opensInD2, SETS } = await import('../tools/extract-scenery.ts');
const { CONTAINER_TC, dropContainerLoot } = await import('../src/game/pickups.ts');
const { Scenery } = await import('../src/game/scenery.ts');

/**
 * objects.txt (1.14d) for every object the scenery sets scatter: Token → [Name, OperateFn, Selectable0], the row
 * extract-scenery.ts's objectRow picks (the first that isn't a Dummy, else the first).
 */
const OBJECTS: Record<string, [string, number, number]> = {
  cq: ['hidden stash', 14, 1],
  RY: ['loose rock', 14, 1],
  RZ: ['loose boulder', 14, 1],
  c7: ['hidden stash', 14, 1],
  cz: ['hollow log', 14, 1],
  CL: ['Dummy', 0, 0],
  Z1: ['RogueCorpse', 14, 1],
  Z2: ['RogueCorpse', 14, 1],
  Z3: ['CorpseOnStick', 14, 1],
  Z4: ['CorpseOnStick', 14, 1],
  Z5: ['RogueCorpse', 14, 1],
  RB: ['fire', 0, 0],
  C3: ['Casket', 1, 1],
  C4: ['Casket', 1, 1],
  C5: ['Casket', 1, 1],
  DO: ['Obelisk', 17, 1],
  cp: ['skeleton', 14, 1],
  sx: ['skeleton', 14, 1],
  GS: ['GuardCorpse', 14, 1],
  U1: ['LargeUrn', 3, 1],
  q4: ['jug', 14, 1],
  q5: ['jug', 14, 1],
  GC: ['corpse', 14, 1],
  GF: ['corpse', 14, 1],
  MC: ['Sarcophagus', 1, 1],
  '70': ['pillar', 14, 1],
  w3: ['Dummy', 0, 0],
  w5: ['Dummy', 0, 0],
  dg: ['corpse', 14, 1],
  ib: ['skullpile', 14, 1],
  CN: ['cocoon', 14, 1],
  bd: ['Basket', 3, 1],
  df: ['corpse', 14, 1],
  qo: ['dead body', 3, 1],
  hv: ['pillar', 14, 1],
  is: ['skull pile', 14, 1],
  y1: ['BoneChest', 14, 1],
  hg: ['hidden stash', 14, 1],
  uy: ['TrappedSoul', 48, 1],
  '18': ['TrappedSoul', 3, 1],
  '19': ['TrappedSoul', 3, 1],
  E1: ['fire', 11, 0],
  '5l': ['debris', 0, 0],
  '6o': ['pileofskullsandrocks', 14, 0],
  '6f': ['burningbodies', 0, 0],
  '6g': ['burningpit', 0, 0],
  '9h': ['funeralpire', 0, 0],
  '9i': ['burninglogs', 0, 0],
  '2w': ['ecfra', 0, 0],
  '6v': ['deathpole', 0, 0],
  '6w': ['Ldeathpole', 0, 0],
  '6h': ['tribal flag', 0, 0],
  ao: ['banner 1', 0, 0],
  '8j': ['deadbarbarian', 4, 1],
  '6n': ['animated skulland rockpile', 4, 1],
  '6L': ['swingingheads', 0, 0],
  '6m': ['pole', 0, 0],
  '3q': ['deadperson', 4, 1],
  '3u': ['deadperson2', 4, 1],
  '3v': ['deadperson2', 4, 1],
  '8c': ['evilurn', 68, 1],
  '8d': ['icecavejar1', 3, 1],
  '8e': ['icecavejar2', 3, 1],
  '8f': ['icecavejar3', 3, 1],
  '8g': ['icecavejar4', 3, 1],
  '8h': ['icecavejar4', 3, 1],
  '6i': ['jar1', 3, 1],
  '6j': ['jar2', 3, 1],
  '6k': ['jar3', 3, 1],
  '3s': ['groundtomb', 4, 1],
  '3t': ['groundtombL', 4, 1],
  '8p': ['tomb1', 4, 1],
  '8q': ['tomb2', 4, 1],
  '8r': ['tomb3', 4, 1],
  '3b': ['tomb1L', 4, 1],
  '3c': ['tomb2L', 4, 1],
  '3d': ['tomb3L', 4, 1],
};

const row = (token: string) => {
  const [Name, fn, selectable] = OBJECTS[token];
  return { Token: token, Name, OperateFn: String(fn), Selectable0: String(selectable) };
};

/** Each set's kinds whose object pieces open, with the tokens that do. */
function openingKinds() {
  const out: Record<string, string[]> = {};
  for (const set of Object.values(SETS)) {
    for (const kind of set.kinds) {
      const tokens = kind.pieces.flatMap((p) => ('token' in p && opensInD2(row(p.token)) ? [p.token] : []));
      if (tokens.length) out[kind.name] = [...new Set([...(out[kind.name] ?? []), ...tokens])].sort();
    }
  }
  return out;
}

describe('which scenery opens (HOR-1117)', () => {
  test('objects.txt above has every object the scenery sets scatter', () => {
    const tokens = Object.values(SETS).flatMap((set) => set.kinds.flatMap((k) => k.pieces.flatMap((p) => ('token' in p ? [p.token] : []))));
    expect(tokens.filter((t) => !OBJECTS[t])).toEqual([]);
  });

  test("D2's container functions, and only a piece D2 lets the hero click", () => {
    expect([...CONTAINER_FNS].sort((a, b) => a - b)).toEqual([1, 3, 4, 5, 14, 68]);
    expect(opensInD2(row('C5'))).toBe(true);
    // The pile of skulls D2 draws but never lets the hero click, and the graves' dummy.
    expect(opensInD2(row('6o'))).toBe(false);
    expect(opensInD2(row('CL'))).toBe(false);
    // The Obelisk and the trapped soul that spawns aren't containers.
    expect(opensInD2(row('DO'))).toBe(false);
    expect(opensInD2(row('uy'))).toBe(false);
    expect(opensInD2(undefined)).toBe(false);
  });

  test("the caskets, corpses, stakes, skull piles, sarcophagi, logs, jars, ice jars and baskets open; the rest doesn't", () => {
    expect(openingKinds()).toEqual({
      basket: ['bd'],
      bones: ['cp', 'hg', 'is', 'sx', 'y1'],
      caskets: ['C3', 'C4', 'C5'],
      corpses: ['df', 'qo'],
      damned: ['18'],
      dead: ['3q', '3u', '3v'],
      'dead guards': ['GC', 'GF'],
      'fallen barbarian': ['8j'],
      'ground tombs': ['3s', '3t'],
      'hollow log': ['cz'],
      'bone pillar': ['hv'],
      'ice jars': ['8c', '8d', '8e', '8f', '8g', '8h'],
      impaled: ['GS'],
      jars: ['6i', '6j', '6k'],
      log: ['cz'],
      remains: ['CN', 'dg', 'ib'],
      rocks: ['RY', 'RZ', 'c7', 'cq'],
      'rogue corpses': ['Z1', 'Z2', 'Z5'],
      'rogue stakes': ['Z1', 'Z2', 'Z3', 'Z4'],
      sarcophagus: ['MC'],
      'skull pile': ['ib', 'is'],
      'skull piles': ['6n'],
      tombs: ['3b', '3c', '3d', '8p', '8q', '8r'],
      totem: ['70'],
      'trapped souls': ['18', '19'],
      urns: ['U1', 'q4', 'q5'],
    });
  });
});

/** A floor for the drops, with stand-in art (floorPickup.test.ts's). */
function floor() {
  const placeholder = () => new Texture({ source: Texture.WHITE.source });
  return {
    difficulty: 'normal',
    pickups: [],
    layer: new Container(),
    art: { gems: [], pickups: { potion: placeholder(), rejuvenation: placeholder(), gold: placeholder(), scroll: placeholder() }, items: null, anims: {} },
  } as unknown as World;
}

describe("a container's loot (HOR-1117)", () => {
  afterEach(() => vi.restoreAllMocks());

  test("D2's chests' treasure class: NoDrop 100, gold 15, Junk 15", () => {
    expect(CONTAINER_TC).toEqual({ noDrop: 100, gold: 15, junk: 15 });
  });

  test('mostly nothing, else gold or a potion, now and then a rejuvenation or a scroll', () => {
    const world = floor();
    const rolls = 13_000;
    let seed = 1;
    drawFrom(Math.random).mockImplementation(() => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646);
    for (let i = 0; i < rolls; i++) dropContainerLoot(world, 0, 0);
    const counts: Record<string, number> = {};
    for (const p of world.pickups) counts[p.kind] = (counts[p.kind] ?? 0) + 1;
    // 30 drops in 130, half of them gold (floor caps fold gold piles into one, so it's counted in value instead).
    const junk = (counts.potion ?? 0) + (counts.rejuvenation ?? 0) + (counts.scroll ?? 0);
    expect(junk / rolls).toBeGreaterThan(0.1);
    expect(junk / rolls).toBeLessThan(0.13);
    expect(counts.potion).toBeGreaterThan((counts.rejuvenation ?? 0) + (counts.scroll ?? 0));
    expect(counts.gold).toBeGreaterThan(0);
    expect(Object.keys(counts).sort()).toEqual(['gold', 'potion', 'rejuvenation', 'scroll']);
  });

  test('a roll past the gold and the junk leaves nothing', () => {
    const world = floor();
    drawFrom(Math.random).mockReturnValue(0.5);
    dropContainerLoot(world, 0, 0);
    expect(world.pickups).toEqual([]);
  });
});

/** A one-frame texture of its own, so which frame a sprite shows can be told apart. */
const frame = () => new Texture({ source: Texture.WHITE.source });

/** A casket kind whose every cell holds one, opening in three frames. */
function casketSet() {
  const opening = [frame(), frame(), frame()];
  const prop = {
    frames: [frame()],
    anchorX: 0.5,
    anchorY: 1,
    width: 40,
    height: 30,
    fps: 0,
    glow: null,
    light: null,
    opens: { fn: 1, art: { frames: opening, anchorX: 0.5, anchorY: 1, width: 40, height: 40, fps: 10, glow: null, light: null } },
  };
  const set = {
    seed: 7,
    density: 10,
    kinds: [{ name: 'caskets', block: 14, flat: false, cluster: null, props: [prop] }],
    cumulative: [1],
    plan: null,
    rooms: [],
    textures: [],
  };
  return { set, prop, opening };
}

function sceneryWorld() {
  const { set, opening } = casketSet();
  const assets = {
    manifest: { gap: 0, acts: { 1: { pages: [], lights: [], shrines: [] } }, sets: { crypt: { act: 1, pages: [], density: 10, kinds: [] } }, shrineTypes: {} },
    sounds: {},
    acts: new Map([[1, Promise.resolve({ lights: [], shrines: [], textures: [] })]]),
    sets: new Map([['crypt', Promise.resolve(set)]]),
    ready: new Map([['crypt', set]]),
  };
  const world = {
    act: 0,
    time: 0,
    timers: [],
    enemies: [] as Enemy[],
    pickups: [],
    layer: new Container(),
    player: { x: 4000, y: 4000, radius: 12 },
    view: { halfW: 400, halfH: 300 },
    walls: null,
  } as unknown as World;
  return { scenery: new Scenery(assets as never), world, opening };
}

const containers = (world: World) => world.enemies.filter((e) => !e.dead && e.kind === 'container');
const openSprites = (world: World, opening: Texture[]) => world.layer.children.filter((s) => 'texture' in s && s.texture === opening[opening.length - 1]);

describe('kicking a container open (HOR-1117)', () => {
  beforeEach(() => void vi.stubGlobal('document', { getElementById: () => null }));

  test('each one near gets a hidden prop to kick; kicked, it plays its opening and lies open, even laid again', async () => {
    const { scenery, world, opening } = sceneryWorld();
    scenery.reset(world, 'crypt');
    await new Promise((resolve) => setTimeout(resolve, 0));
    scenery.update(world, 1 / 60);
    const props = containers(world);
    expect(props.length).toBeGreaterThan(0);
    // As wide as what the casket keeps her out of, its OperateFn for its loot, drawn by the piece.
    for (const e of props) {
      expect(e.opens).toBe(1);
      expect(e.radius).toBe(14);
      expect(e.sprite.visible).toBe(false);
    }
    // The kick lands (combat.ts breakProp).
    const kicked = props[0];
    kicked.life = 0;
    kicked.dead = true;
    world.time = 0.1;
    scenery.update(world, 1 / 60);
    expect(openSprites(world, opening)).toHaveLength(0);
    world.time = 1;
    scenery.update(world, 1 / 60);
    expect(openSprites(world, opening)).toHaveLength(1);
    // Never a prop again for that one: the others are still there.
    expect(containers(world)).toHaveLength(props.length - 1);

    // Off far enough that its cell is taken up, and back: laid again, it lies open, with no prop.
    const { x, y } = world.player;
    world.player.x += 5000;
    scenery.update(world, 1 / 60);
    expect(containers(world)).not.toContain(props[1]);
    world.player.x = x;
    world.player.y = y;
    scenery.update(world, 1 / 60);
    expect(openSprites(world, opening)).toHaveLength(1);
    expect(containers(world)).toHaveLength(props.length - 1);
  });

  test('one left behind goes unopened, and comes back closed', async () => {
    const { scenery, world, opening } = sceneryWorld();
    scenery.reset(world, 'crypt');
    await new Promise((resolve) => setTimeout(resolve, 0));
    scenery.update(world, 1 / 60);
    const near = containers(world).length;
    world.player.x += 5000;
    scenery.update(world, 1 / 60);
    world.player.x -= 5000;
    scenery.update(world, 1 / 60);
    expect(containers(world)).toHaveLength(near);
    expect(openSprites(world, opening)).toHaveLength(0);
  });
});
