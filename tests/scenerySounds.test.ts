// The shrines', lights' and red portal's sounds are audio.json's (HOR-310): the scenery extractor wrote copies of its
// own under scenery/sounds/, a second fetch of files sounds/ has (the exploding shrine's Fire Ball is the Sorceress's).
// An older extraction's scenery.json still brings them; those audio.json already has play from its files.
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { addScenerySounds, type AudioManifest } from '../src/game/audio.ts';
import { SCENERY_SOUNDS } from '../tools/scenery-sounds.ts';
import { fileURLToPath } from 'node:url';

const audio = (): AudioManifest => ({
  sounds: {
    'fireBall.cast': { volume: 1, variants: [{ file: 'sounds/skill/sorceress/fireball1.m4a', loop: [1, 2] }, { file: 'sounds/skill/sorceress/fireball2.m4a' }] },
    levelUp: { volume: 1, variants: [{ file: 'sounds/cursor/cursor_levelup.m4a' }] },
  },
  music: {},
  drops: {},
  run: ['levelUp'],
});

describe("an older extraction's scenery.json sounds", () => {
  test('a copy of a file sounds/ has plays from that file; the rest keep their own', () => {
    const manifest = audio();
    addScenerySounds(manifest, {
      'shrine.fireball': { volume: 1, variants: [{ file: 'scenery/sounds/skill/sorceress/fireball1.m4a' }, { file: 'scenery/sounds/skill/sorceress/fireball3.m4a' }] },
      'shrine.refill': { volume: 0.5, variants: [{ file: 'scenery/sounds/object/shrine/refill.m4a' }] },
    });
    expect(manifest.sounds['shrine.fireball'].variants).toEqual([{ file: 'sounds/skill/sorceress/fireball1.m4a' }, { file: 'scenery/sounds/skill/sorceress/fireball3.m4a' }]);
    expect(manifest.sounds['shrine.refill']).toEqual({ volume: 0.5, variants: [{ file: 'scenery/sounds/object/shrine/refill.m4a' }] });
    // Every run may play them, so they load as it starts.
    expect(manifest.run).toEqual(['levelUp', 'shrine.fireball', 'shrine.refill']);
  });

  test("audio.json's own entry wins: a new extraction's scenery.json has none, an older one's are left aside", () => {
    const manifest = audio();
    manifest.sounds['shrine.refill'] = { volume: 1, variants: [{ file: 'sounds/object/shrine/refill.m4a' }] };
    manifest.run!.push('shrine.refill');
    addScenerySounds(manifest, { 'shrine.refill': { volume: 1, variants: [{ file: 'scenery/sounds/object/shrine/refill.m4a' }] } });
    expect(manifest.sounds['shrine.refill'].variants[0].file).toBe('sounds/object/shrine/refill.m4a');
    expect(manifest.run).toEqual(['levelUp', 'shrine.refill']);
    addScenerySounds(manifest, {});
    expect(manifest.run).toEqual(['levelUp', 'shrine.refill']);
  });
});

describe('what extract-audio.ts writes for the scenery', () => {
  test('every sound the shrines, lights and red portal play, keyed as the game plays them', () => {
    const played = ['shrine.fireball', 'shrine.fireball.hit', 'shrine.explosion', 'portal.open', 'portal.enter', 'light.death'];
    for (const key of played) expect(SCENERY_SOUNDS[key], key).toBeTruthy();
    // shrines.ts plays each shrine type's `shrine.<id>`.
    for (const id of ['refill', 'armor', 'combat', 'skill', 'experience', 'gem', 'fire', 'monster', 'exploding']) {
      expect(SCENERY_SOUNDS[`shrine.${id}`], id).toMatch(/^shrine_/);
    }
    expect(SCENERY_SOUNDS['shrine.fireball']).toBe('sorceress_fireball_1');
  });

  test('the scenery extractor writes no sounds of its own', () => {
    const source = new TextDecoder().decode(readFileSync(fileURLToPath(new URL('../tools/extract-scenery.ts', import.meta.url))));
    expect(source).not.toMatch(/writeAudio|decodeWav/);
  });
});
