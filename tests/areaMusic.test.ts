// HOR-4949: each area plays its sound environment's song (soundenviron.txt Song) in place of the act's track, and the
// outdoors their night ambience from dusk to dawn, as D2 1.14d does.
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { areaKey, areaTrack, nightSounds } from '../src/game/areas.ts';
import type { AudioManifest } from '../src/game/audio.ts';

describe('nightSounds', () => {
  test('from sunset (180°) until the morning (340°) of the day', () => {
    expect(nightSounds(0)).toBe(false);
    expect(nightSounds(179.9)).toBe(false);
    expect(nightSounds(180)).toBe(true);
    expect(nightSounds(270)).toBe(true);
    expect(nightSounds(339.9)).toBe(true);
    expect(nightSounds(340)).toBe(false);
    expect(nightSounds(-90)).toBe(true);
  });
});

describe('areaTrack', () => {
  test("an act's own track gives way to its area's song", () => {
    expect(areaTrack('act1', 'monastery')).toBe('monastery');
    expect(areaTrack('act5', undefined)).toBe('act5');
  });

  test("a boss's, the camp's, Tristram's and no music stay as they are", () => {
    expect(areaTrack('diablo', 'mesa')).toBe('diablo');
    expect(areaTrack('town', 'wilderness')).toBe('town');
    expect(areaTrack('tristram', 'wilderness')).toBe('tristram');
    expect(areaTrack(null, 'monastery')).toBe(null);
  });
});

// The extraction's own mapping, where this checkout has it.
const AUDIO = 'public/d2/audio.json';
const audio: AudioManifest | null = existsSync(AUDIO) ? JSON.parse(readFileSync(AUDIO, 'utf8')) : null;
const songOf = (act: number, zone: string) => {
  const id = audio!.ambience!.areas[act][areaKey(zone)];
  return audio!.ambience!.environs[id]?.song;
};

test.skipIf(!audio?.ambience?.environs.wilderness?.song)('each zone plays its D2 song', () => {
  expect(songOf(0, 'Blood Moor')).toBe('wilderness');
  expect(songOf(0, 'Catacombs Level 2')).toBe('monastery');
  expect(songOf(1, 'Arcane Sanctuary')).toBe('sanctuary');
  expect(songOf(1, "Tal Rasha's Tomb")).toBe('tombs');
  expect(songOf(2, 'Kurast Bazaar')).toBe('kurast');
  expect(songOf(2, 'Durance of Hate Level 3')).toBe('kurast_sewer');
  expect(songOf(3, 'River of Flame')).toBe('mesa');
  expect(songOf(4, 'Frigid Highlands')).toBe('xsiege');
  expect(songOf(4, 'Crystalline Passage')).toBe('xicecaves');
  expect(songOf(4, 'Worldstone Keep Level 1')).toBe('xbaal');
  // The act's wilderness and its song are one file: an act's track gives way to it without a change.
  expect(audio!.music.wilderness.file).toBe(audio!.music.act1.file);
});

test.skipIf(!audio?.ambience?.environs.wilderness?.night)('the outdoors have their night, the dungeons none of their own', () => {
  const { environs } = audio!.ambience!;
  expect(environs.wilderness.night).toBe('ambience.wilderness.night');
  expect(environs.jungle.night).toBe('ambience.jungle.night');
  expect(environs.catacombs.night).toBeUndefined();
});

test("the music heard follows the area, an act's change waiting for its new area, and a boss's stays", async () => {
  const { vi } = await import('vitest');
  vi.stubGlobal('addEventListener', () => {});
  vi.stubGlobal('fetch', () => Promise.resolve({ ok: false }));
  const heard: (string | null)[] = [];
  vi.stubGlobal('__soundTap', (e: { kind: string; name?: string | null }) => {
    if (e.kind === 'music') heard.push(e.name ?? null);
  });
  const { initAudio, playAmbience, playMusic } = await import('../src/game/audio.ts');
  const track = (file: string) => ({ file, volume: 0.4 });
  initAudio({
    sounds: {},
    drops: {},
    music: { act1: track('wild'), act2: track('desert'), wilderness: track('wild'), monastery: track('monastery'), sanctuary: track('sanctuary'), diablo: track('diablo') },
    ambience: {
      environs: { wilderness: { delay: 10, song: 'wilderness' }, catacombs: { delay: 30, song: 'monastery' }, arcane: { delay: 10, song: 'sanctuary' } },
      areas: [{ 'blood moor': 'wilderness', 'catacombs level 2': 'catacombs' }, { 'arcane sanctuary': 'arcane' }],
      acts: ['wilderness', 'arcane'],
    },
  });
  playMusic('act1');
  playAmbience('Blood Moor', 0);
  playAmbience('Catacombs Level 2', 0);
  playMusic('act2');
  playAmbience('Arcane Sanctuary', 1);
  playMusic('diablo');
  playAmbience('Arcane Sanctuary', 1);
  expect(heard).toEqual(['act1', 'wilderness', 'monastery', 'act2', 'sanctuary', 'diablo']);
  vi.unstubAllGlobals();
});
