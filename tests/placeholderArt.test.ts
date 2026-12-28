// HOR-2626: monsters that came before their art stayed white placeholder discs for good. On 20261023.2 a page in Act
// II's Rocky Waste (6 MB of monster art held, a dozen discs) and another in Act IV's Outer Steppes (23 MB, every
// monster a disc) played with the act's art not in: its loads failed, and an event's ring, swarm or super unique came
// all the same after EVENT_ART_WAIT, as placeholders. Such a monster asked for its look only while its event, ELITE_STAY
// or HORDE_STAY lasted (and a super unique for its kind's look, never its own colours); past that nothing asked for it,
// so the disc stayed after the loads came back.
import { Container, Texture } from 'pixi.js';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Anim } from '../src/game/sprites.ts';
import type { Enemy, World } from '../src/game/types.ts';

/** While on, every page fails to load, as on a server that answers 503 to all of them. */
const outage = { on: true };
vi.mock('../src/game/sprites.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/game/sprites.ts')>()),
  loadPackedAnim: async (): Promise<Anim> => {
    if (outage.on) throw new Error("Couldn't load d2/sprites/monsters/page.png: 503");
    return { frames: [[new Texture({ source: Texture.WHITE.source })]], directions: 1, framesPerDirection: 1, anchorX: 0.5, anchorY: 1 };
  },
  unloadAnim: () => {},
  packedPageBytes: () => 0,
}));
vi.mock('../src/game/enemies.ts', async (actual) => ({
  ...(await actual<typeof import('../src/game/enemies.ts')>()),
  // The Director's props at its start: stood in for, so no art is needed.
  spawnEnemy: () => ({ dead: true }),
}));
// Two monsters of no act's roster: a plain one and a super unique in its own colours, each with a look of its own.
const MODES = ['WL', 'A1', 'DT'];
const LOOKS = ['ghoul9', 'ghoul9-su'];
vi.mock('../src/game/bestiary.ts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/game/bestiary.ts')>();
  const type = { id: 'ghoul9', look: 'ghoul9', art: 'zombie', modes: MODES, missiles: [], sound: null, uniqueSound: null, spawns: null, summons: [], minions: [], party: [0, 0] };
  return {
    ...actual,
    monsterType: (id: string) => (id === 'ghoul9' ? type : actual.monsterType(id)),
    monsterData: () => ({ index: Object.fromEntries(LOOKS.map((look) => [look, Object.fromEntries(MODES.map((mode) => [mode, 1e6]))])), missiles: {}, catalog: { acts: [], monsters: {}, superUniques: {} } }),
  };
});

const { MonsterBank } = await import('../src/game/monsterBank.ts');
const { Director } = await import('../src/game/stage.ts');
const { monsterType } = await import('../src/game/bestiary.ts');
const { diagnostics } = await import('../src/game/diagnostics.ts');

beforeEach(() => {
  outage.on = true;
  diagnostics.log.clear();
  // Every look's sheets answer: only their pages fail.
  vi.stubGlobal('fetch', async () => new Response(JSON.stringify(Object.fromEntries(MODES.map((mode) => [mode, {}])))));
});

afterEach(() => vi.useRealTimers());

const settle = async () => {
  for (let i = 0; i < 6; i++) await new Promise((resolve) => setTimeout(resolve, 0));
};

function world(): World {
  const stage = new Container();
  const bank = new MonsterBank({ missiles: {} } as never);
  const w = {
    time: 0,
    act: 0,
    actStart: 0,
    difficulty: 'normal',
    kills: 0,
    player: { x: 0, y: 0 },
    view: { halfW: 400, halfH: 300 },
    enemies: [],
    corpses: [],
    hostiles: [],
    missiles: [],
    remains: [],
    pickups: [],
    events: [],
    timers: [],
    stage,
    layer: stage,
    art: { anims: {}, enemies: {}, missiles: {} },
    actBoss: null,
    monsters: bank,
  } as unknown as World;
  return w;
}

/** A monster that came before its art: drawn as its placeholder shape, with no look (spawnEnemy's for no art in). */
function placeholder(w: World, o: Partial<Enemy> = {}): Enemy {
  const sprite = { texture: Texture.WHITE, tint: 0xffffff, anchor: { set() {} }, destroy() {}, destroyed: false };
  const e = { kind: 'ghoul9', type: monsterType('ghoul9'), look: null, anims: null, anim: null, dead: false, retiring: false, rank: 'normal', born: w.time, x: 40, y: 30, direction: 0, life: 10, maxLife: 10, mods: [], sprite, ...o } as unknown as Enemy;
  w.enemies.push(e);
  return e;
}

/** The Director's seconds: what the act asks for, and the bank's collect, the clocks moving on a second each. */
async function seconds(w: World, director: InstanceType<typeof Director>, n: number, faked = false) {
  const ask = director as unknown as { requestAssets(world: World): void };
  for (let i = 0; i < n; i++) {
    w.time += 1;
    ask.requestAssets(w);
    if (faked) await vi.advanceTimersByTimeAsync(1000);
    else await settle();
  }
}

describe('a monster drawn as its placeholder (HOR-2626)', () => {
  test('asks for its look again once its loads come back, long after its event and the horde stopped asking', async () => {
    vi.useFakeTimers();
    const w = world();
    const director = new Director(w);
    const e = placeholder(w);
    // The loads fail for longer than HORDE_STAY. Then they come back, and the retries (RETRY_MAX apart at most) bring it.
    await seconds(w, director, 40, true);
    expect(e.look).toBeNull();
    outage.on = false;
    for (let i = 0; i < 90 && !e.look; i++) await seconds(w, director, 1, true);
    expect(e.look).toBe('ghoul9');
    expect(e.anims?.WL).toBeDefined();
    // And the report says it happened, and why.
    const notes = diagnostics.log.entries.map((entry) => entry.text);
    expect(notes.some((text) => text.startsWith('monster art: ghoul9 drawn as its placeholder'))).toBe(true);
    expect(notes.some((text) => text.startsWith("monster art: ghoul9 WL didn't load"))).toBe(true);
  });

  test('a super unique past ELITE_STAY asks for its own colours, not its kind', async () => {
    outage.on = false;
    const w = world();
    const director = new Director(w);
    const e = placeholder(w, { rank: 'boss', dressAs: 'ghoul9-su', born: -100 } as Partial<Enemy>);
    await seconds(w, director, 3);
    expect(e.look).toBe('ghoul9-su');
  });
});
