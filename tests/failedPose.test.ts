// HOR-1185: a look whose walk (WL) and neutral (NU) failed to load is no look to spawn in. The bank handed it back
// as a set without either, so stage.ts's packs, its events and the broods all took it as loaded, and spawnEnemy, with
// no pose to draw, drew each monster as its white placeholder disc until a retry brought the pages (a page on a slow
// line, Act II's Claw Viper Temple, build 20261020.1: "Still got white orb mobs").
import { Texture } from 'pixi.js';
import { afterEach, describe, expect, test, vi } from 'vitest';
import type { Anim } from '../src/game/sprites.ts';

const MODES = ['NU', 'WL', 'A1', 'DT'];

vi.mock('../src/game/bestiary.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/game/bestiary.ts')>()),
  monsterData: () => ({ index: { mummy3: Object.fromEntries(MODES.map((mode) => [mode, 1e6])) }, missiles: {} }),
}));
/** The modes whose pages fail to come now. */
const failing = new Set<string>();
vi.mock('../src/game/sprites.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/game/sprites.ts')>()),
  loadPackedAnim: async (sheet: { mode: string }): Promise<Anim> => {
    if (failing.has(sheet.mode)) throw new Error(`stalled ${sheet.mode}`);
    return { frames: [[new Texture({ source: Texture.WHITE.source })]], directions: 1, framesPerDirection: 1, anchorX: 0.5, anchorY: 1 };
  },
  packedPageBytes: () => 0,
}));

const { MonsterBank, emptyDemand, RETRY_AFTER } = await import('../src/game/monsterBank.ts');

afterEach(() => {
  failing.clear();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function bankWith(fail: string[]) {
  for (const mode of fail) failing.add(mode);
  vi.stubGlobal('fetch', async () => new Response(JSON.stringify(Object.fromEntries(MODES.map((mode) => [mode, { mode }])))));
  const bank = new MonsterBank({ missiles: {} } as never);
  const demand = emptyDemand();
  demand.looks.set('mummy3', new Set(MODES));
  bank.request(demand);
  await vi.waitFor(() => expect(bank.loading).toBe(false));
  return { bank, demand };
}

describe('a look whose pose failed to load (HOR-1185)', () => {
  test('is no look yet: spawns wait for it, rather than come as placeholder discs', async () => {
    const { bank } = await bankWith(['WL', 'NU']);
    expect(bank.settled).toBe(true);
    expect(bank.anims('mummy3')).toBeNull();
  });

  test('one whose walk failed but stands in its neutral is drawn in that', async () => {
    const { bank } = await bankWith(['WL']);
    expect(bank.anims('mummy3')?.NU).toBeDefined();
  });

  test('comes once a retry brings its pose', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { bank, demand } = await bankWith(['WL', 'NU']);
    expect(bank.anims('mummy3')).toBeNull();
    failing.clear();
    await vi.advanceTimersByTimeAsync(RETRY_AFTER + 10);
    bank.request(demand);
    await vi.waitFor(() => expect(bank.anims('mummy3')?.WL).toBeDefined());
  });
});
