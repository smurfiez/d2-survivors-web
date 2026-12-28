// HOR-3623: on 20261026.4 a Terror tier's super uniques came drawn as their placeholder shapes, the
// diagnostics' "monster art: su-infector-of-souls drawn as its placeholder past 5 s, asked for again (not asked for)":
// their art had never been asked for. A request asks for the events between act-times now - KEEP and now + NEAR, once a
// second; a tier's clock follows its waves (terrorWaves.ts waveClock) and leapt that window between two requests, so an
// event it leapt was never in one, and its EVENT_ART_WAIT, counted on the same clock, was already over: it came at once.
// Every event not yet fired is now asked for once its time is near or past, an event that's due is what the act must
// have (a tight budget or not), and its wait for its art is the world's seconds from when it came due.
import { beforeEach, describe, expect, test, vi } from 'vitest';
import type { Enemy, World } from '../src/game/types.ts';

const spawned = vi.hoisted(() => ({ names: [] as string[] }));
vi.mock('../src/game/enemies.ts', async (actual) => ({
  ...(await actual<typeof import('../src/game/enemies.ts')>()),
  spawnEnemy: (world: World, kind: string, x: number, y: number, opts: { name?: string } = {}) => {
    if (opts.name) spawned.names.push(opts.name);
    const e = { kind, type: { look: null, level: 1, immune: [], melee: [], ranged: [] }, rank: 'normal', x, y, life: 1, maxLife: 1, dead: false, born: world.time, mods: [], sprite: { destroy() {} } } as unknown as Enemy;
    world.enemies.push(e);
    return e;
  },
  offscreenPoint: (world: World) => ({ x: world.player.x + 500, y: world.player.y }),
}));

const { Director, wantedEvents } = await import('../src/game/stage.ts');
const { useMonsterData } = await import('../src/game/bestiary.ts');
const { ACTS } = await import('../src/game/acts/index.ts');

const INFECTOR = ACTS[3].events.find((e) => e.type === 'superUnique' && e.id === 'infector-of-souls')!;

/** Act IV at `actTime`, its bank asked what the act must have each request and never with any art in. */
function actIV(actTime: number) {
  const asked: Set<string>[] = [];
  const w = {
    difficulty: 'hell',
    element: null,
    time: 1000,
    act: 3,
    actStart: 1000 - actTime,
    kills: 0,
    gold: 0,
    player: { x: 0, y: 0, level: 90, life: 100, maxLife: 100, cls: 'sorceress' },
    enemies: [],
    corpses: [],
    remains: [],
    hostiles: [],
    pickups: [],
    events: [],
    timers: [],
    missiles: [],
    view: { halfW: 400, halfH: 300 },
    art: { anims: {} },
    monsters: {
      request: (required: { looks: Map<string, Set<string>> }) => void asked.push(new Set(required.looks.keys())),
      collect() {},
      warm() {},
      anims: () => null,
      has: () => false,
      stateOf: () => 'loading',
      settled: true,
      waiting: false,
    },
  } as unknown as World;
  return { w, asked };
}

beforeEach(() => {
  spawned.names = [];
  useMonsterData({
    catalog: { acts: [], monsters: {}, superUniques: { 'infector-of-souls': { sprite: 'su-infector-of-souls', mods: [], minions: [0, 0] } } },
    index: { 'su-infector-of-souls': { WL: 1 }, megademon3: { WL: 1 } },
    missiles: {},
  } as never);
});

describe("an event whose time the act's clock leapt is asked for and waits for its art (HOR-3623)", () => {
  test('one not yet fired is asked for once its time is by the window, however far the clock went past it', () => {
    const events = [{ at: 30 }, { at: 65 }, { at: 120 }];
    // The first fired; the clock went from 50 to 75 between two requests: 65 was in neither's window.
    expect(wantedEvents(events, 1, 75 - 5, 75 + 10)).toEqual([{ at: 65 }]);
    // One already fired is asked for only while it's in the window, as before.
    expect(wantedEvents(events, 2, 75 - 5, 75 + 10)).toEqual([]);
    expect(wantedEvents(events, 1, 20, 40)).toEqual([{ at: 30 }]);
  });

  test("the Infector of Souls, leapt by Act IV's clock: asked for as what the act must have, not sent as his placeholder", () => {
    const { w, asked } = actIV(INFECTOR.at + 20);
    const director = new Director(w);
    // In Act IV (the Director starts a run in Act I), every event before him fired, the clock 20 s past his time and his
    // art never asked for.
    w.act = 3;
    w.actStart = w.time - (INFECTOR.at + 20);
    (director as unknown as { next: number }).next = ACTS[3].events.indexOf(INFECTOR);
    // The field's elite packs aren't what's under test (their uniques' minions need the whole catalog).
    (director as unknown as { elitePack: () => boolean }).elitePack = () => false;
    // Nor his minions (the same).
    (director as unknown as { minions: () => void }).minions = () => {};
    (director as unknown as { requestAssets(w: World): void }).requestAssets(w);
    expect(asked.at(-1)).toContain('su-infector-of-souls');
    // He waits for his art, EVENT_ART_WAIT of the world's seconds, though his time is long past on the act's clock.
    for (let t = 0; t < 5; t += 1 / 30) {
      w.time += 1 / 30;
      w.actStart += 1 / 30;
      director.update(w, 1 / 30);
    }
    expect(spawned.names).not.toContain('Infector of Souls');
    // And comes once it's over, as before, art or not: the placeholder's re-ask is the fallback.
    for (let t = 0; t < 2; t += 1 / 30) {
      w.time += 1 / 30;
      w.actStart += 1 / 30;
      director.update(w, 1 / 30);
    }
    expect(spawned.names).toContain('Infector of Souls');
  });
});
