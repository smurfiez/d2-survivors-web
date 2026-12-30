// Training ground presets (QoL suite #5, src/game/trainingPresets.ts): the three built-ins clamped to her open tier,
// the three localStorage slots' round trip and corrupt-storage tolerance, and the one-click immunity cycle.
import { afterEach, describe, expect, test, vi } from 'vitest';
import {
  builtinTrainingPresets,
  clearTrainingPreset,
  cycleDummyKind,
  dummyImmunityLabel,
  loadTrainingPresets,
  nearestTier,
  saveTrainingPreset,
  STORAGE_KEY,
  TRAINING_PRESET_SLOTS,
  type TrainingPreset,
} from '../src/game/trainingPresets.ts';
import { DUMMY_KINDS, trainingTiers, type DummyKind } from '../src/game/trainingGround.ts';

const sample: TrainingPreset = { name: 'My Cows', count: 20, kind: 'bloodlord1', tier: 175, undying: false };

afterEach(() => {
  localStorage.clear();
});

describe('built-in presets', () => {
  test('three ready presets at her open tier', () => {
    const presets = builtinTrainingPresets(175);
    expect(presets).toHaveLength(3);
    expect(presets.map((p) => p.name)).toEqual(['Boss (Best Tier)', '50x Cows (T300)', '10x Fire Immune']);
    expect(presets.every((p) => p.builtin === true && p.undying === true)).toBe(true);
    expect(presets[0]).toMatchObject({ count: 'boss', kind: 'hellbovine', tier: 175 });
    expect(presets[1]).toMatchObject({ count: 50, kind: 'hellbovine', tier: 175 });
    expect(presets[2]).toMatchObject({ count: 10, kind: 'bloodlord1', tier: 175 });
  });

  test('tiers clamp to trainingTiers(openTier) and the cow preset stops at T300', () => {
    for (const openTier of [1, 10, 50, 175, 250, 300, 750, 1000, 1234]) {
      const valid = trainingTiers(openTier);
      const presets = builtinTrainingPresets(openTier);
      for (const preset of presets) expect(valid).toContain(preset.tier);
      expect(presets[0].tier).toBe(openTier);
      expect(presets[1].tier).toBe(Math.min(300, openTier));
      expect(presets[2].tier).toBe(openTier);
    }
    expect(builtinTrainingPresets(1000)[1].tier).toBe(300);
    expect(builtinTrainingPresets(50)[1].tier).toBe(50);
  });

  test('nearestTier picks the closest valid tier to a target', () => {
    expect(nearestTier(1000, 280)).toBe(300);
    expect(nearestTier(1000, 270)).toBe(250);
    expect(nearestTier(175, 180)).toBe(175);
    expect(nearestTier(175, 190)).toBe(200);
    expect(nearestTier(1234, 1100)).toBe(1000);
    expect(nearestTier(1234, 1200)).toBe(1234);
    expect(nearestTier(1234, 5000)).toBe(1234);
    expect(nearestTier(175)).toBe(175);
    expect(nearestTier(Number.NaN, 20)).toBe(25);
  });
});

describe('preset storage', () => {
  test('starts empty with one null per slot', () => {
    expect(STORAGE_KEY).toBe('d2s:trainingPresets');
    expect(TRAINING_PRESET_SLOTS).toBe(3);
    expect(loadTrainingPresets()).toEqual([null, null, null]);
  });

  test('saves, overwrites, clears and loads back each slot', () => {
    saveTrainingPreset(0, sample);
    saveTrainingPreset(2, { ...sample, name: 'Boss Run', count: 'boss', kind: 'hellbovine', tier: 300, undying: true, builtin: true });
    expect(loadTrainingPresets()).toEqual([
      sample,
      null,
      { name: 'Boss Run', count: 'boss', kind: 'hellbovine', tier: 300, undying: true, builtin: true },
    ]);

    saveTrainingPreset(0, { ...sample, name: 'Renamed' });
    expect(loadTrainingPresets()[0]?.name).toBe('Renamed');

    clearTrainingPreset(0);
    expect(loadTrainingPresets()).toEqual([
      null,
      null,
      { name: 'Boss Run', count: 'boss', kind: 'hellbovine', tier: 300, undying: true, builtin: true },
    ]);
  });

  test('out-of-range slots and invalid presets leave storage alone', () => {
    saveTrainingPreset(1, sample);
    const before = localStorage.getItem(STORAGE_KEY);
    for (const slot of [-1, 3, 1.5, Number.NaN]) saveTrainingPreset(slot, sample);
    for (const slot of [-1, 3, 1.5, Number.NaN]) clearTrainingPreset(slot);
    saveTrainingPreset(1, { ...sample, count: 7 as unknown as TrainingPreset['count'] });
    saveTrainingPreset(1, { ...sample, kind: 'fallen' as unknown as DummyKind });
    saveTrainingPreset(1, { ...sample, tier: 0 });
    saveTrainingPreset(1, { ...sample, undying: 'yes' as unknown as boolean });
    saveTrainingPreset(1, { ...sample, name: '   ' });
    expect(localStorage.getItem(STORAGE_KEY)).toBe(before);
    expect(loadTrainingPresets()).toEqual([null, sample, null]);
  });

  test('corrupt JSON and non-array data read as empty', () => {
    for (const raw of ['{', 'not json', '{"slot":1}', '5', 'null', '"text"']) {
      localStorage.setItem(STORAGE_KEY, raw);
      expect(loadTrainingPresets()).toEqual([null, null, null]);
    }
  });

  test('invalid stored entries sanitize to null while valid ones survive', () => {
    const good = { name: 'Good', count: 5, kind: 'putriddefiler1', tier: 10, undying: true };
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify([
        { ...good, count: 3 },
        { ...good, kind: 'skeleton' },
        { ...good, tier: -5, name: 'Neg' },
      ]),
    );
    expect(loadTrainingPresets()).toEqual([null, null, null]);

    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify([good, { ...good, undying: 'on' }, { ...good, tier: 'high' }, { ...good, name: '' }, good]),
    );
    expect(loadTrainingPresets()).toEqual([good, null, null]);

    localStorage.setItem(STORAGE_KEY, JSON.stringify([null, good]));
    expect(loadTrainingPresets()).toEqual([null, good, null]);
  });

  test('blocked localStorage never throws', () => {
    vi.spyOn(localStorage, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(loadTrainingPresets()).toEqual([null, null, null]);
    expect(() => saveTrainingPreset(0, sample)).not.toThrow();
    expect(() => clearTrainingPreset(0)).not.toThrow();
    vi.restoreAllMocks();
  });
});

describe('immunity cycling', () => {
  test('walks every dummy kind in order and wraps back to the first', () => {
    let kind: DummyKind = DUMMY_KINDS[0];
    const seen: DummyKind[] = [kind];
    for (let i = 1; i < DUMMY_KINDS.length; i++) {
      kind = cycleDummyKind(kind);
      seen.push(kind);
    }
    expect(seen).toEqual([...DUMMY_KINDS]);
    expect(cycleDummyKind(kind)).toBe(DUMMY_KINDS[0]);
    expect(DUMMY_KINDS.length).toBe(6);
  });

  test('labels the immunity of every kind in DUMMY_KINDS order', () => {
    expect(DUMMY_KINDS.map(dummyImmunityLabel)).toEqual(['None', 'Lightning', 'Cold', 'Fire', 'Poison', 'Physical']);
    expect(cycleDummyKind('hellbovine')).toBe('deathmauler1');
    expect(cycleDummyKind('deathmauler4')).toBe('hellbovine');
  });
});
