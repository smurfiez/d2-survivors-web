// HOR-5167: on 20261030.2 an Ancient walked off the Arreat Summit unhurt, and Rite of Passage was lost. They were
// plain super uniques: new ones' art is only an extra, which a tight memory budget (FIELD_YIELDS) may leave out, and then
// the bank sends them off at once; elsewhere one unhurt for ELITE_STAY backs off. D2's Ancients hold the Summit until
// they're slain. Now each holds its ground, its art what the act must have, while the hero's ground is the Summit.
import { beforeEach, describe, expect, test, vi } from 'vitest';
import type { Enemy, World } from '../src/game/types.ts';

vi.mock('../src/game/enemies.ts', async (actual) => ({
  ...(await actual<typeof import('../src/game/enemies.ts')>()),
  spawnEnemy: (world: World, kind: string, x: number, y: number, opts: { name?: string; look?: string } = {}) => {
    const e = { kind, name: opts.name, look: opts.look, type: { look: null, level: 1, immune: [], melee: [], ranged: [] }, rank: 'boss', x, y, life: 1000, maxLife: 1000, dead: false, retiring: false, born: world.time, mods: [], sprite: { destroy() {} } } as unknown as Enemy;
    world.enemies.push(e);
    return e;
  },
  // Out of view, as one left alone is.
  offscreenPoint: (world: World) => ({ x: world.player.x + 5000, y: world.player.y }),
}));

const { Director, staying } = await import('../src/game/stage.ts');
const { useMonsterData } = await import('../src/game/bestiary.ts');
const { ACTS, phaseAt } = await import('../src/game/acts/index.ts');
const { QuestRun, QUEST_NUMBERS } = await import('../src/game/quests.ts');

const ACT_V = ACTS[4];
const ANCIENTS = ACT_V.events.filter((e): e is Extract<typeof e, { type: 'superUnique' }> => e.type === 'superUnique' && e.id.startsWith('ancient-barbarian-'));
const LOOKS = ['ancientbarb1', 'ancientbarb2', 'ancientbarb3'];
const SUMMIT_END = phaseAt(ACT_V, ANCIENTS[0].at).until * 60;

/** Act V at the Ancients' time, a Hell run, its bank asked what the act must have at each request. */
function actV() {
  const asked: Set<string>[] = [];
  const at = ANCIENTS[0].at;
  const w = {
    difficulty: 'hell',
    element: null,
    time: 1000,
    act: 4,
    actStart: 1000 - at,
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
  const director = new Director(w);
  // The Director starts a run in Act I.
  w.act = 4;
  w.actStart = w.time - at;
  const d = director as unknown as { fire(w: World, e: unknown, p: unknown): void; minions(): void; requestAssets(w: World): void; elitePack(): boolean };
  d.minions = () => {};
  d.elitePack = () => false;
  for (const event of ANCIENTS) d.fire(w, event, phaseAt(ACT_V, at));
  // Every event up to them fired.
  (director as unknown as { next: number }).next = ACT_V.events.indexOf(ANCIENTS[2]) + 1;
  return { w, director, asked, request: () => d.requestAssets(w) };
}

beforeEach(() => {
  useMonsterData({
    catalog: { acts: [], monsters: {}, superUniques: Object.fromEntries(ANCIENTS.map((e, i) => [e.id, { sprite: LOOKS[i], mods: [], minions: [0, 0] }])) },
    index: Object.fromEntries(LOOKS.map((look) => [look, { WL: 1 }])),
    missiles: {},
  } as never);
});

describe('the Ancients hold the Arreat Summit (HOR-5167)', () => {
  test('all three hold it, as D2 has them', () => {
    expect(ANCIENTS.map((e) => e.holds)).toEqual([true, true, true]);
    expect(phaseAt(ACT_V, ANCIENTS[0].at).zone).toBe('Arreat Summit');
  });

  test('left unhurt out of view for minutes on the Summit, none backs off, and their art is what the act must have', () => {
    const { w, director, asked, request } = actV();
    const ancients = w.enemies.filter((e) => e.name && ANCIENTS.some((a) => a.name === e.name));
    expect(ancients).toHaveLength(3);
    // The hero stays on the Summit: her ground holds at its end while the act's clock runs on (Game.updateTerrain).
    director.here = { name: 'Arreat Summit', end: SUMMIT_END };
    w.time += 300;
    for (const e of ancients) expect(staying(w, e, false, SUMMIT_END - 1), e.name!).toBe(true);
    request();
    for (const look of LOOKS) expect(asked.at(-1), look).toContain(look);
    // Unhurt five minutes on, a plain super unique would long have gone.
    const plain = { ...ancients[0], holdsTill: undefined } as Enemy;
    expect(staying(w, plain, false, SUMMIT_END - 1)).toBe(false);
  });

  test("once the hero's ground is past the Summit, they're the field's as any super unique", () => {
    const { w, director, asked, request } = actV();
    const ancients = w.enemies.slice(-3);
    director.here = null;
    w.time += 120;
    for (const e of ancients) expect(staying(w, e, false), e.name!).toBe(false);
    request();
    for (const look of LOOKS) expect(asked.at(-1), look).not.toContain(look);
  });

  test('held there, Rite of Passage completes as they fall within its seconds', () => {
    const { w } = actV();
    const done: string[] = [];
    const quests = new QuestRun({ save: { cain: { freed: 'sorceress' } } as never, cls: () => 'sorceress', counts: () => true, build: () => ({ evolutions: 0 }), treeOf: () => null, write: () => {} });
    (quests as unknown as { complete(w: World, id: string): void }).complete = (_w, id) => void done.push(id);
    quests.actStarted(w);
    const ancients = w.enemies.slice(-3);
    for (const e of ancients) quests.namedArrived(w, e);
    w.time += QUEST_NUMBERS.ancients;
    for (const e of ancients) quests.slainMonster(w, e, true);
    expect(done).toEqual(['H3']);
    expect(ancients.map((e) => e.holdsTill)).toEqual([SUMMIT_END, SUMMIT_END, SUMMIT_END]);
  });
});
