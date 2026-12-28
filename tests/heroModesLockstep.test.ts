// HOR-8157: whether a cast plays her action (Game.animateCast) and whether a kick does (Game.kick) went by the look this
// page had loaded (heroLook.anims[mode]). A page that draws her from her composite sheets (her layers refused: a browser
// without DecompressionStream, a sheet that never came) has other modes than her layered look, which the replay always
// loads: her action, which the checksum reads and which holds her flinch and her block back, parted from it. In a
// lockstep run her class's gear manifest says now (gear.ts playTimings().plays, playsMode); offline the look, as before.
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';
import { hasGear, playsMode, playTimings } from '../src/game/classes/gear.ts';
import { kitFor } from '../src/game/classes/index.ts';

/** A class's gear as gear/<class>.json has it, cut down: her wand's casting and standing, her bare kick, flinch and death, a loadout's throw. */
const CLASS_GEAR = {
  token: 'SO',
  loadouts: [{ weaponClass: '1HS', layers: { RH: 'WND' } }],
  anims: Object.fromEntries(['1HS-NU', '1HS-SC', '1HS-A1', 'HTH-NU', 'HTH-KK', 'HTH-GH', 'HTH-DT', '1HT-TH'].map((key) => [key, { directions: 8, frames: 12, layers: [], order: '' }])),
  sheets: {},
};
/** gear.json, cut down. */
const GEAR = { classes: ['sorceress'], palette: Buffer.alloc(768).toString('base64'), colors: [], colorMaps: {}, items: {}, uniques: {}, affixes: {} };

beforeAll(async () => {
  vi.stubGlobal('fetch', async (url: unknown) => new Response(JSON.stringify(String(url).includes('gear/sorceress') ? CLASS_GEAR : GEAR)));
  expect(await hasGear('sorceress')).toBe(true);
});
afterAll(() => vi.unstubAllGlobals());

const kit = () => kitFor('sorceress')!;

describe("her modes in a lockstep run are her class's manifest's, whatever look this page loaded (HOR-8157)", () => {
  test('the manifest says which modes she plays in what she wears: her weapon class, else bare, or a loadout named', () => {
    const timed = playTimings(kit(), {})!;
    expect(['SC', 'A1', 'KK', 'GH', 'DT', '1HT-TH'].map((m) => timed.plays(m))).toEqual([true, true, true, true, true, true]);
    expect(timed.plays('S4')).toBe(false);
    expect(timed.plays('1HT-S1')).toBe(false);
  });

  test('a page drawing her from her composite sheets and one drawing her in layers play the same casts and kicks', () => {
    const timed = playTimings(kit(), {});
    // Her composite sheets: no kick, no cast in this mode; her layered look: every mode.
    const composite = { anims: { NU: {}, A1: {} } };
    const layered = { anims: { NU: {}, SC: {}, A1: {}, KK: {}, GH: {} } };
    for (const mode of ['SC', 'KK', 'A1', 'S4']) expect(playsMode(timed, composite, mode), mode).toBe(playsMode(timed, layered, mode));
    expect(playsMode(timed, composite, 'KK')).toBe(true);
  });

  test('offline (no timings) the look loaded decides, as before', () => {
    expect(playsMode(null, { anims: { SC: {} } }, 'SC')).toBe(true);
    expect(playsMode(null, { anims: { NU: {} } }, 'SC')).toBe(false);
  });
});
