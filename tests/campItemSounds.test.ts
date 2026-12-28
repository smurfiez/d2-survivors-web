// HOR-1671: the camp's stash, Charsi and the smiths were silent before any run: entering the camp loaded its voices,
// animals and heroes' select lines, and the items' sounds came only with a run (loadRunSounds). The camp loads them now
// (Game.enterCamp, audio.ts loadItemSounds).
import { existsSync, readFileSync } from 'node:fs';
import { beforeEach, expect, test, vi } from 'vitest';
import type { AudioManifest } from '../src/game/audio.ts';

const fetched: string[] = [];
// Stubbed for each test: tests/setup.ts puts the globals back after each.
beforeEach(() => {
  vi.stubGlobal('fetch', (url: string) => {
    fetched.push(String(url));
    return Promise.resolve({ ok: false });
  });
  vi.stubGlobal('addEventListener', () => {});
});

const { initAudio, isItemSound, loadItemSounds } = await import('../src/game/audio.ts');

const sound = (file: string) => ({ volume: 1, variants: [{ file }] });
const MANIFEST: AudioManifest = {
  sounds: {
    click: sound('sounds/click.wav'),
    'drop.ring': sound('sounds/item/ring.wav'),
    'drop.platearmor': sound('sounds/item/platearmor.wav'),
    'pickup.gold': sound('sounds/item/gold.wav'),
    'item.flippy': sound('sounds/item/flippy.wav'),
    'select.amazon': sound('sounds/select/amazon.wav'),
    'fireBolt.cast': sound('sounds/skill/firebolt.wav'),
  },
  music: {},
  drops: { ring: { sound: 'drop.ring', frame: 12 }, 'plate mail': { sound: 'drop.platearmor', frame: 12 } },
};

test("the items' sounds are a base's landing sound, the pickups' and the flip; no skill's or hero's", () => {
  initAudio(MANIFEST);
  expect(['drop.ring', 'drop.platearmor', 'pickup.gold', 'item.flippy'].every(isItemSound)).toBe(true);
  expect(['select.amazon', 'fireBolt.cast', 'click'].some(isItemSound)).toBe(false);
});

test('loadItemSounds fetches them, and nothing else', () => {
  initAudio(MANIFEST);
  fetched.length = 0;
  loadItemSounds();
  const files = fetched.map((url) => url.replace(/^.*?(sounds\/)/, '$1').replace(/\?.*$/, ''));
  expect(files.sort()).toEqual(['sounds/item/flippy.wav', 'sounds/item/gold.wav', 'sounds/item/platearmor.wav', 'sounds/item/ring.wav']);
});

// The extraction's own, where the checkout has it: every sound a base lands with is an item sound.
const audio = 'public/d2/audio.json';
test.skipIf(!existsSync(audio))("every base's sound in the extracted audio.json is loaded for the camp", () => {
  const manifest = JSON.parse(readFileSync(audio, 'utf8')) as AudioManifest;
  const drops = [...new Set(Object.values(manifest.drops).map((d) => d.sound))];
  expect(drops.filter((key) => !isItemSound(key))).toEqual([]);
  expect(isItemSound('pickup.gold')).toBe(true);
});
