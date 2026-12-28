// HOR-9484: the game data hash leaves out what doesn't play, hirelings.json's sound names (its `sounds`, each type's
// `sounds`). A sound mod's hirelings.json lacks act2hire.hit and the desert and barbarian hirelings' `hit`, and every
// release that moved the hash refused its players' run starts (no_simulation) till a pack was put by hand (HOR-8373,
// 22 Nov; 426 refused on 16 Dec). The Windows and Linux apps' .wav names (desktop/main.ts D2_AUDIO) hash as the Mac's.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DATA_FILES, hashTexts } from '../src/game/hashTexts.ts';
import { base64Of, bytesOfBase64, packHash, packHasWarlock, packOf, withoutWarlock } from '../src/game/simPack.ts';

const hirelings = {
  types: {
    rogue: { name: 'Rogue Scout', sounds: { hit: 'act1hire.hit', death: 'act1hire.death' }, hitDelay: 4, rows: [{ str: 35 }] },
    desert: { name: 'Desert Mercenary', sounds: { hit: 'act2hire.hit', death: 'act2hire.death' }, hitDelay: 4, rows: [{ str: 57 }] },
  },
  sounds: {
    'act1hire.hit': { volume: 0.78, variants: [{ file: 'hirelings/sounds/monster/rogue/gethit1.m4a' }] },
    'act2hire.hit': { volume: 0.78, variants: [{ file: 'hirelings/sounds/monster/guard/gethit1.m4a' }] },
  },
  slots: { head: { x: 1, y: 2 } },
};
const others = DATA_FILES.filter((f) => f !== 'hirelings.json').map((file) => [file, `{"${file}":1}`] as const);
const hash = (text: string | null) => hashTexts([...others, ['hirelings.json', text]]);
const pretty = (o: unknown) => JSON.stringify(o, null, 2);

/** The sound mod's: act2hire.hit gone, and the desert hireling's `hit`. */
function modded() {
  const m = structuredClone(hirelings);
  const { 'act2hire.hit': _hit, ...sounds } = m.sounds;
  return { ...m, sounds, types: { ...m.types, desert: { ...m.types.desert, sounds: { death: m.types.desert.sounds.death } } } };
}

describe("the data hash leaves hirelings' sound names out (HOR-9484)", () => {
  it('hashes the sound mod as the standard data', () => {
    expect(hash(pretty(modded()))).toBe(hash(pretty(hirelings)));
  });

  it('hashes the .wav names as the .m4a ones', () => {
    expect(hash(pretty(hirelings).replace(/\.m4a"/g, '.wav"'))).toBe(hash(pretty(hirelings)));
  });

  it('still counts all that plays', () => {
    const base = hash(pretty(hirelings));
    const changed = structuredClone(hirelings);
    changed.types.rogue.rows[0].str = 36;
    expect(hash(pretty(changed))).not.toBe(base);
    const delay = structuredClone(hirelings);
    delay.types.desert.hitDelay = 5;
    expect(hash(pretty(delay))).not.toBe(base);
    expect(hash(pretty({ ...hirelings, slots: {} }))).not.toBe(base);
    expect(hash(null)).not.toBe(base);
    // A hireling.json that isn't JSON hashes as its text, as before.
    expect(hash('not json')).not.toBe(hash('not json either'));
  });

  it("leaves every other file's text as it was", () => {
    const sounds = '{"sounds":{"a":1}}';
    expect(hashTexts([['monsters.json', sounds]])).not.toBe(hashTexts([['monsters.json', '{"sounds":{"a":2}}']]));
  });

  it.skipIf(!existsSync('public/d2/hirelings.json'))("on this checkout's extraction: the .wav app's pack is the Mac's, the classic one apart", async () => {
    // Its hashed JSONs alone (bundle.ts makePack's, without its walk).
    const json = readdirSync('public/d2').filter((name) => name.endsWith('.json'));
    const pack = await packOf(json.map((name) => ({ path: name, bytes: async () => new Uint8Array(readFileSync(`public/d2/${name}`)) })));
    const text = new TextDecoder().decode(bytesOfBase64(pack.files['d2/hirelings.json']));
    expect(text).toContain('.m4a"');
    const wav = { ...pack.files, 'd2/hirelings.json': base64Of(new TextEncoder().encode(text.replace(/\.m4a"/g, '.wav"'))) };
    expect(packHash(wav)).toBe(pack.id);
    if (packHasWarlock(pack.files)) expect(withoutWarlock(pack).id).not.toBe(pack.id);
  });
});
