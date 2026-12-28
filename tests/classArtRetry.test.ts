// HOR-3282: a Polish player's Druid cast Hurricane and saw nothing, its gusts striking all the same. The class's
// skill art (classes/art.ts) took a failed load as done for the run: the piece stayed, ready() said yes, nothing asked
// for it again, and druid.ts draws each swoosh only if its art is in. It's asked for again now, as the monster bank's
// looks are (HOR-698).
import { afterEach, expect, test, vi } from 'vitest';
import type { Art } from '../src/game/art.ts';
import { ClassArtBank } from '../src/game/classes/art.ts';
import { druid } from '../src/game/classes/druid.ts';
import type { MissileInfo } from '../src/game/missiles.ts';
import { RETRY_AFTER } from '../src/game/monsterBank.ts';

const SWOOSH: MissileInfo = {
  file: 'sprites/missiles/hurricane_swoosh.png',
  directions: 8,
  framesPerDirection: 11,
  frameWidth: 84,
  frameHeight: 58,
  originX: 42,
  originY: 30,
  fps: 12.5,
  blend: 'add',
  classes: ['druid'],
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

test("a skill's art that failed to load is asked for again, not given up on for the run", async () => {
  let clock = 1_000;
  vi.spyOn(performance, 'now').mockImplementation(() => clock);
  let swooshes = 0;
  vi.stubGlobal('fetch', async (url: string) => {
    if (url.endsWith('missiles.json')) return { ok: true, json: async () => ({ hurricaneswoosh: SWOOSH }) };
    if (url.endsWith('.json')) return { ok: true, json: async () => ({}) };
    // A flaky line drops the sheet the first time.
    if (url.includes('hurricane_swoosh') && swooshes++ === 0) throw new TypeError('Failed to fetch');
    return { ok: true, body: null, blob: async () => new Blob([url]), headers: new Headers() };
  });
  vi.stubGlobal('createImageBitmap', async () => ({ width: 84 * 11, height: 58 * 8, close() {} }));
  const art = { missiles: {}, summons: {} } as unknown as Art;
  const bank = new ClassArtBank(art, { wantsMissile: () => false });

  await bank.start(druid, ['hurricane']);
  expect(art.missiles.hurricaneswoosh).toBeUndefined();
  // The storm still blows meanwhile; nothing asks again before RETRY_AFTER.
  expect(bank.ready('hurricane')).toBe(true);
  expect(swooshes).toBe(1);

  clock += RETRY_AFTER;
  bank.ready('hurricane');
  await vi.waitFor(() => expect(art.missiles.hurricaneswoosh).toBeDefined());
  expect(swooshes).toBe(2);
});
