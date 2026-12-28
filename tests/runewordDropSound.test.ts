// HOR-4893: a runeword drops finished (HOR-180), with no runes of its own, so it played no rune's sound. It lands with
// D2's rune drop sound now (misc.txt's runes' item_rune, audio.json `drops`), on a rune's frame, beside its base's
// landing and the chime; every other drop plays as it did.
import { existsSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { dropSounds, type AudioManifest } from '../src/game/audio.ts';

const drops: AudioManifest['drops'] = {
  'sacred armor': { sound: 'drop.platearmor', frame: 10 },
  'el rune': { sound: 'drop.rune', frame: 12 },
};

test("a runeword lands with its base's sound, the chime and D2's rune drop sound", () => {
  expect(dropSounds(drops, { base: 'Sacred Armor', rarity: 'runeword' })).toEqual([
    { key: 'drop.platearmor', delay: 10 / 25 },
    { key: 'item.unique', delay: 10 / 25 },
    { key: 'drop.rune', delay: 12 / 25 },
  ]);
});

test('every other drop is as it was: no rune sound', () => {
  expect(dropSounds(drops, { base: 'Sacred Armor', rarity: 'unique' })).toEqual([
    { key: 'drop.platearmor', delay: 10 / 25 },
    { key: 'item.unique', delay: 10 / 25 },
  ]);
  expect(dropSounds(drops, { base: 'Sacred Armor', rarity: 'set' }).map((s) => s.key)).toEqual(['drop.platearmor', 'item.unique']);
  expect(dropSounds(drops, { base: 'Sacred Armor', rarity: 'rare' })).toEqual([{ key: 'drop.platearmor', delay: 10 / 25 }]);
  expect(dropSounds(drops, { base: 'Sacred Armor', rarity: 'magic' })).toEqual([{ key: 'drop.platearmor', delay: 10 / 25 }]);
});

test('an extraction without the runes plays the runeword as before', () => {
  expect(dropSounds({ 'sacred armor': drops['sacred armor'] }, { base: 'Sacred Armor', rarity: 'runeword' }).map((s) => s.key)).toEqual(['drop.platearmor', 'item.unique']);
});

const audio = 'public/d2/audio.json';
test.skipIf(!existsSync(audio))("the extraction has D2's rune drop sound, in every run's sounds", () => {
  const manifest = JSON.parse(readFileSync(audio, 'utf8')) as AudioManifest & { run: string[] };
  expect(manifest.drops['el rune'].sound).toBe('drop.rune');
  expect(manifest.sounds['drop.rune'].variants[0].file).toMatch(/^sounds\/item\/rune\./);
  expect(manifest.run).toContain('drop.rune');
});
