// HOR-4919: day and night outdoors on D2 1.14d's clock and colours. The day turns 128 ticks a degree at 25 frames a
// second, its night twice as fast (Act III ten times), from a start hashed from the run's cosmetic seed; brightness
// 128 + 128·sin by day and half that swing by night, in six colour keys; the deepest night lifted to about D2's dusk
// (docs/reference/runs.md).
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { areaAmbient, dayAmbient, dayColour, dayStart, NIGHT_FLOOR, turnDay, type AreaLights } from '../src/game/lighting.ts';

const lum = (c: number) => ((c >> 16) & 255) * 0.3 + ((c >> 8) & 255) * 0.59 + (c & 255) * 0.11;
const minutes = (seconds: number) => seconds / 60;
/** Seconds the day takes from `from` to `to` degrees in `act`, a frame at a time. */
function span(from: number, to: number, act: number) {
  let angle = from;
  let t = 0;
  while (angle < to) {
    const next = turnDay(angle, 0.04, act);
    if (next < angle) break;
    angle = next;
    t += 0.04;
  }
  return t;
}

describe("D2's clock", () => {
  test('about 13.7 minutes of day, 3.4 of dusk, 5.1 of night and 3.4 of dawn: 25.6 a day', () => {
    expect(minutes(span(0, 160, 0))).toBeCloseTo(13.65, 1);
    expect(minutes(span(160, 200, 0))).toBeCloseTo(3.41, 1);
    expect(minutes(span(200, 320, 0))).toBeCloseTo(5.12, 1);
    expect(minutes(span(320, 359.99, 0))).toBeCloseTo(3.41, 1);
    // A whole day in one step comes back round to where it began.
    expect(turnDay(30, 25.6 * 60, 0)).toBeCloseTo(30, 1);
  });

  test("Act III's night passes in about a minute; Act IV's whole day turns sixteen times as fast", () => {
    expect(minutes(span(200, 320, 2))).toBeCloseTo(1.02, 1);
    expect(minutes(span(0, 160, 2))).toBeCloseTo(13.65, 1);
    expect(minutes(span(0, 160, 3))).toBeCloseTo(13.65 / 16, 1);
  });

  test("a run's day starts where its cosmetic seed says, the same every time, anywhere round the day", () => {
    expect(dayStart(12345)).toBe(dayStart(12345));
    const starts = new Set<number>();
    for (let seed = 0; seed < 2000; seed++) {
      const start = dayStart(seed * 2654435761);
      expect(start).toBeGreaterThanOrEqual(0);
      expect(start).toBeLessThan(360);
      starts.add(Math.floor(start / 45));
    }
    expect(starts.size).toBe(8);
  });

  test('the day is drawn, never played: the lighting draws no gameplay randomness', () => {
    const source = readFileSync('src/game/lighting.ts', 'utf8');
    expect(source).not.toMatch(/Math\.random/);
    // The run's day comes from its cosmetic seed (World.light: rollSeed(cosmeticRandom)), kept as a run resumes.
    expect(source).toContain('dayStart(world.light ?? 0)');
  });
});

describe("D2's colours", () => {
  test('white noon and afternoon, a mauve sunset, a blue night, an orange morning', () => {
    expect(dayColour(0)).toBe(0xffffff);
    expect(dayColour(160)).toBe(0xffffff);
    expect(dayColour(180)).toBe(0xc298c1);
    expect(dayColour(200)).toBe(0x7d90f3);
    expect(dayColour(260)).toBe(0x7d90f3);
    expect(dayColour(320)).toBe(0x7d90f3);
    expect(dayColour(340)).toBe(0xd0b883);
    // Lerped between: halfway from the sunset's mauve to the night's blue.
    expect(dayColour(190)).toBe(0xa094da);
  });

  test("brightness 128-255 by day, at its full by mid-morning; Act V's held to 170, the Arreat Summit's to 200", () => {
    expect(dayAmbient(90, 0, 'Blood Moor')).toBe(0xffffff);
    expect(lum(dayAmbient(30, 0, 'Blood Moor'))).toBeCloseTo(192, 0);
    expect(dayAmbient(90, 4, 'Frigid Highlands')).toBe(0xaaaaaa);
    expect(dayAmbient(90, 4, 'Arreat Summit')).toBe(0xc8c8c8);
    // The Summit's brightness stays, but its colour turns with the day.
    expect(dayAmbient(270, 4, 'Arreat Summit') & 255).toBeGreaterThan((dayAmbient(270, 4, 'Arreat Summit') >> 16) & 255);
  });
});

describe('the deepest night, held at about D2 dusk', () => {
  test('no time of day, in any act, is darker than NIGHT_FLOOR; the night is still darker and bluer than the day', () => {
    for (let act = 0; act < 5; act++)
      for (let angle = 0; angle < 360; angle += 2) expect(lum(dayAmbient(angle, act, 'Blood Moor')), `act ${act + 1} at ${angle}`).toBeGreaterThan(NIGHT_FLOOR - 1);
    const night = dayAmbient(270, 0, 'Blood Moor');
    expect(lum(night)).toBeCloseTo(NIGHT_FLOOR, -1);
    expect(night & 255).toBeGreaterThan((night >> 16) & 255);
    expect(lum(night)).toBeLessThan(lum(dayAmbient(180, 0, 'Blood Moor')));
    expect(lum(dayAmbient(180, 0, 'Blood Moor'))).toBeLessThan(lum(dayAmbient(160, 0, 'Blood Moor')));
  });

  test("areas with a light of their own (the dungeons, Act IV, the Arcane Sanctuary) ignore the day", () => {
    const white = (intensity: number) => ({ intensity, red: 255, green: 255, blue: 255 });
    const lights: AreaLights = [{ catacombs: white(0) }, { 'arcane sanctuary': white(128) }, {}, { 'outer steppes': white(120) }, {}];
    for (const angle of [0, 90, 180, 270]) {
      expect(areaAmbient(0, 'Catacombs', lights, angle)).toBe(0x696969);
      expect(areaAmbient(1, 'Arcane Sanctuary', lights, angle)).toBe(0x808080);
      expect(areaAmbient(3, 'Outer Steppes', lights, angle)).toBe(0x787878);
    }
    expect(areaAmbient(0, 'Blood Moor', lights, 270)).toBe(dayAmbient(270, 0, 'Blood Moor'));
  });

  test("Game lights each area at the day's angle; the camp keeps its own light, Hardcore's night too", () => {
    const game = readFileSync('src/game/Game.ts', 'utf8');
    expect(game).toContain('this.lighting.enter((angle) => areaAmbient(act, stretch.area.name, this.scenery.areaLights, angle), snap);');
    expect(game).toContain('this.lighting.setting = campLight();');
    expect(game).toContain('this.lighting.night = true;');
  });
});
