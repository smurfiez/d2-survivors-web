// HOR-415: the Sound and Music sliders follow a perceptual curve, and v1's saved linear gains carry over without
// getting louder.
import { describe, expect, it } from 'vitest';
import { loadSettings, sliderGain } from '../src/game/audio.ts';

const db = (gain: number) => 20 * Math.log10(gain);

describe('sliderGain', () => {
  it('is silent at 0 and unity at 1', () => {
    expect(sliderGain(0)).toBe(0);
    expect(sliderGain(1)).toBe(1);
  });

  it('makes the low end quiet', () => {
    // v1's 0.05 was -26 dB: still loud over other audio.
    expect(db(sliderGain(0.05))).toBeCloseTo(-52, 0);
    expect(db(sliderGain(0.5))).toBeCloseTo(-12, 0);
  });

  it('rises with every step, and clamps', () => {
    for (let v = 0.05; v <= 1; v += 0.05) expect(sliderGain(v)).toBeGreaterThan(sliderGain(v - 0.05));
    expect(sliderGain(2)).toBe(1);
    expect(sliderGain(-1)).toBe(0);
    expect(sliderGain(Number.NaN)).toBe(1);
  });
});

describe('loadSettings', () => {
  it('starts both sliders up and unmuted on a first visit', () => {
    expect(loadSettings()).toEqual({ sfx: 1, music: 1, muted: false, otherMusic: false });
  });

  it("takes v1's linear gains to the positions that give the same gain, never louder", () => {
    for (const old of [0, 0.05, 0.25, 0.5, 0.8, 1]) {
      localStorage.setItem('d2-survivors/audio/v1', JSON.stringify({ sfx: old, music: old, muted: false }));
      const { sfx, music } = loadSettings();
      expect(sliderGain(sfx)).toBeCloseTo(old, 9);
      expect(sliderGain(music)).toBeCloseTo(old, 9);
    }
    localStorage.setItem('d2-survivors/audio/v1', JSON.stringify({ sfx: 1, music: 0.25, muted: true }));
    expect(loadSettings()).toEqual({ sfx: 1, music: 0.5, muted: true, otherMusic: false });
  });

  it('reads v2 over v1 once it is saved', () => {
    localStorage.setItem('d2-survivors/audio/v1', JSON.stringify({ sfx: 0.25, music: 0.25 }));
    localStorage.setItem('d2-survivors/audio/v2', JSON.stringify({ sfx: 0.3, music: 0.7, muted: false }));
    expect(loadSettings()).toEqual({ sfx: 0.3, music: 0.7, muted: false, otherMusic: false });
  });

  it('keeps OTHER MUSIC off unless it was saved on (HOR-6838)', () => {
    localStorage.setItem('d2-survivors/audio/v2', JSON.stringify({ sfx: 1, music: 1, muted: false, otherMusic: true }));
    expect(loadSettings().otherMusic).toBe(true);
    localStorage.setItem('d2-survivors/audio/v2', JSON.stringify({ sfx: 1, music: 1, muted: false, otherMusic: 'yes' }));
    expect(loadSettings().otherMusic).toBe(false);
  });

  it('falls back to full on broken values', () => {
    localStorage.setItem('d2-survivors/audio/v2', JSON.stringify({ sfx: 'loud', music: null }));
    expect(loadSettings()).toEqual({ sfx: 1, music: 1, muted: false, otherMusic: false });
    localStorage.setItem('d2-survivors/audio/v2', '{not json');
    expect(loadSettings()).toEqual({ sfx: 1, music: 1, muted: false, otherMusic: false });
  });
});
