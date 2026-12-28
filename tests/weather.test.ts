// D2's weather (HOR-4916, src/game/weather.ts): where it rains and snows (levels.txt Rain, by the acts' zones), the
// storm cycle and its clock, what falls and how, the splashes, and VIDEO OPTIONS' WEATHER. All of it on a seeded
// cosmetic random, never the run's numbers.
import { drawFrom } from './random.ts';
import { existsSync, readFileSync } from 'node:fs';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { ACTS } from '../src/game/acts/index.ts';
import { actStretches, FARM_AREA, trainingStretch } from '../src/game/terrain.ts';
import { Fall, POOL, skyAt, SPLASH_ROLL, Splashes, Storm, Weather, Wind, type Sky, type WeatherManifest } from '../src/game/weather.ts';

/** mulberry32, the weather's own random for a test. */
function seeded(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** levels.txt's Rain areas as the extraction files them (tools/extract-weather.ts), by English and internal names. */
const MANIFEST: WeatherManifest = {
  levels: [
    {
      'rogue encampment': { id: 1 },
      'blood moor': { id: 2 },
      'cold plains': { id: 3 },
      'stony field': { id: 4 },
      'dark wood': { id: 5 },
      'black marsh': { id: 6 },
      'tamoe highland': { id: 7 },
      'burial grounds': { id: 17 },
      tristram: { id: 38 },
      'secret cow level': { id: 39 },
      'moo moo farm': { id: 39 },
    },
    {},
    {
      'kurast docks': { id: 75, mud: true },
      'spider forest': { id: 76, mud: true },
      'great marsh': { id: 77, mud: true },
      'flayer jungle': { id: 78, mud: true },
      'lower kurast': { id: 79, mud: true },
      'kurast bazaar': { id: 80, mud: true },
      'upper kurast': { id: 81, mud: true },
      'kurast causeway': { id: 82, mud: true },
      travincal: { id: 83, mud: true },
    },
    {},
    {
      harrogath: { id: 109 },
      'bloody foothills': { id: 110 },
      'frigid highlands': { id: 111 },
      'arreat plateau': { id: 112 },
      'frozen tundra': { id: 117 },
      'arreat summit': { id: 120 },
      "nihlathak's temple": { id: 121 },
      tristram: { id: 136 },
    },
  ],
};

const rain = (act = 0) => skyAt(MANIFEST, act === 2 ? 'Spider Forest' : 'Blood Moor', act)!;

/** Each act's zones (terrain.ts) by what falls on them: rain, snow, a blizzard, or nothing. */
function weatherByZone(manifest: WeatherManifest) {
  const out: Record<string, string> = {};
  ACTS.forEach((_, act) => {
    for (const { area } of actStretches(act)) {
      const sky = skyAt(manifest, area.name, act);
      out[`${act + 1} ${area.name}`] = !sky ? 'none' : sky.blizzard ? 'blizzard' : sky.snow ? 'snow' : 'rain';
    }
  });
  return out;
}

describe('where it rains and snows: levels.txt Rain, by the acts\' zones', () => {
  test('rain over Act I\'s wilderness and Act III, snow over Act V\'s outdoors, a blizzard on the Summit and in the Temple, nothing elsewhere', () => {
    const zones = weatherByZone(MANIFEST);
    const where = (kind: string) => Object.keys(zones).filter((zone) => zones[zone] === kind);
    expect(where('rain')).toEqual([
      '1 Blood Moor',
      '1 Cold Plains',
      '1 Stony Field',
      '1 Dark Wood',
      '1 Black Marsh',
      '1 Tamoe Highland',
      '3 Spider Forest',
      '3 Great Marsh',
      '3 Flayer Jungle',
      '3 Lower Kurast',
      '3 Kurast Bazaar',
      '3 Upper Kurast',
      '3 Kurast Causeway',
      '3 Travincal',
    ]);
    expect(where('snow')).toEqual(['5 Bloody Foothills', '5 Frigid Highlands', '5 Arreat Plateau', '5 Frozen Tundra']);
    expect(where('blizzard')).toEqual(["5 Nihlathak's Temple", '5 Arreat Summit']);
    // Indoors and Acts II and IV: dry.
    for (const zone of ['1 Monastery Gate', '1 Catacombs', '3 Durance of Hate', '5 Crystalline Passage', '5 Halls of Vaught', '5 Worldstone Keep']) expect(zones[zone]).toBe('none');
    expect(Object.keys(zones).filter((zone) => /^[24] /.test(zone) && zones[zone] !== 'none')).toEqual([]);
  });

  test('the camp, the Secret Cow Level entered from any act, Tristram and the training ground', () => {
    expect(skyAt(MANIFEST, 'Rogue Encampment', 0)?.snow).toBe(false);
    for (const act of [0, 2, 4]) expect(skyAt(MANIFEST, FARM_AREA.name, act)).toMatchObject({ id: 39, act: 0, snow: false });
    expect(skyAt(MANIFEST, 'Tristram', 0)).toMatchObject({ id: 38, snow: false });
    expect(skyAt(MANIFEST, trainingStretch().area.name, 4)?.blizzard).toBe(true);
    expect(skyAt(null, 'Blood Moor', 0)).toBeNull();
  });

  test.skipIf(!existsSync('public/d2/weather.json'))('the extraction files every zone the same way', () => {
    const extracted = JSON.parse(readFileSync('public/d2/weather.json', 'utf8')) as WeatherManifest;
    expect(weatherByZone(extracted)).toEqual(weatherByZone(MANIFEST));
    expect(skyAt(extracted, FARM_AREA.name, 1)?.id).toBe(39);
    expect(skyAt(extracted, 'Rogue Encampment', 0)?.id).toBe(1);
  });

  test("Acts III's and V's full storms are long; Act V's lower areas snow 3 storms in 4", () => {
    expect(rain(0).long).toBe(false);
    expect(rain(2).long).toBe(true);
    const foothills = skyAt(MANIFEST, 'Bloody Foothills', 4)!;
    expect(foothills).toMatchObject({ long: true, snow: true, snowShare: 0.75, full: [32, 56] });
    expect(skyAt(MANIFEST, 'Frozen Tundra', 4)).toMatchObject({ snowShare: 1, full: [32, 112] });
  });
});

describe("D2's storm cycle", () => {
  /** Each phase's lengths and each storm's peak over `storms` storms. */
  function cycles(sky: Sky, storms: number, seed = 7) {
    const storm = new Storm(seeded(seed));
    const lengths: Record<string, number[]> = { clear: [], rising: [], full: [], falling: [] };
    const peaks: number[] = [];
    let snowing = 0;
    for (let n = 0; n < storms * 4; n++) {
      storm.step(storm.left + 1e-9, sky);
      lengths[storm.phase].push(storm.length);
      if (storm.phase === 'rising') {
        peaks.push(storm.peak);
        if (storm.snowing) snowing++;
      }
    }
    return { lengths, peaks, snowing };
  }
  const within = (values: number[], min: number, max: number) => values.every((v) => v >= min && v < max);

  test('clear 5-10 minutes, rising 10-20 s, full 2-4 minutes (6-8 in Acts III and V), falling 5-7 s', () => {
    const { lengths, peaks } = cycles(rain(0), 300);
    expect(within(lengths.clear, 300, 600)).toBe(true);
    expect(within(lengths.rising, 10, 20)).toBe(true);
    expect(within(lengths.full, 120, 240)).toBe(true);
    expect(within(lengths.falling, 5, 7)).toBe(true);
    // 32-255 drops at full, from the pool of 256.
    expect(within(peaks, 32, 256)).toBe(true);
    expect(Math.max(...peaks)).toBeGreaterThan(200);
    expect(within(cycles(rain(2), 100).lengths.full, 360, 480)).toBe(true);
  });

  test('a fresh storm starts rising at once, peaks, falls to nothing and clears', () => {
    const sky = rain(0);
    const storm = new Storm(seeded(3));
    expect(storm.count(sky)).toBe(0);
    storm.step(0.04, sky);
    expect(storm.phase).toBe('rising');
    const counts: number[] = [];
    while (storm.phase === 'rising') {
      counts.push(storm.count(sky));
      storm.step(0.5, sky);
    }
    expect(counts.every((c, i) => i === 0 || c >= counts[i - 1])).toBe(true);
    expect(storm.phase).toBe('full');
    expect(storm.count(sky)).toBe(storm.peak);
    storm.step(storm.left + 3, sky);
    expect(storm.phase).toBe('falling');
    expect(storm.count(sky)).toBeLessThan(storm.peak);
    storm.step(storm.left + 1, sky);
    expect(storm.phase).toBe('clear');
    expect(storm.count(sky)).toBe(0);
  });

  test("Act V's lower areas snow about 3 storms in 4, the Tundra always; a blizzard is full for good", () => {
    const foothills = cycles(skyAt(MANIFEST, 'Bloody Foothills', 4)!, 400, 11);
    expect(foothills.snowing / 400).toBeGreaterThan(0.68);
    expect(foothills.snowing / 400).toBeLessThan(0.82);
    expect(within(foothills.peaks, 32, 88)).toBe(true);
    expect(cycles(skyAt(MANIFEST, 'Frozen Tundra', 4)!, 100).snowing).toBe(100);
    const summit = skyAt(MANIFEST, 'Arreat Summit', 4)!;
    const storm = new Storm(seeded(1));
    for (let i = 0; i < 100; i++) storm.step(60, summit);
    expect(storm.count(summit)).toBe(POOL);
    expect(storm.snows(summit)).toBe(true);
  });

  test("its clock runs only where it rains: back in the rain, the storm is where it was", () => {
    const weather = new Weather(seeded(5));
    const view = { width: 800, height: 600, dx: 0, dy: 0 };
    for (let i = 0; i < 100; i++) weather.step(0.1, rain(0), view);
    const { phase, left } = weather.storm;
    expect(phase).toBe('rising');
    for (let i = 0; i < 3000; i++) weather.step(0.1, null, view);
    expect(weather.fall.count).toBe(0);
    expect(weather.strength).toBe(0);
    expect([weather.storm.phase, weather.storm.left]).toEqual([phase, left]);
    weather.step(0.1, rain(0), view);
    expect(weather.fall.count).toBeGreaterThan(0);
  });

  test("it draws from its own random, never the run's numbers", () => {
    const spy = drawFrom(Math.random);
    const weather = new Weather();
    for (let i = 0; i < 400; i++) weather.step(0.05, skyAt(MANIFEST, 'Bloody Foothills', 4), { width: 800, height: 600, dx: 3, dy: 1 });
    expect(weather.fall.count).toBeGreaterThan(0);
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  test('the same seed falls the same way', () => {
    const run = () => {
      const weather = new Weather(seeded(9));
      for (let i = 0; i < 300; i++) weather.step(1 / 60, rain(2), { width: 1000, height: 700, dx: 1, dy: 0 });
      return [...weather.fall.x.slice(0, weather.fall.count)];
    };
    expect(run()).toEqual(run());
  });
});

describe('what falls', () => {
  const view = { width: 800, height: 600, dx: 0, dy: 0 };

  // 2,000 seeded steps: about 6 s on a cloud VM, past vitest's 5 s (HOR-8317).
  test('rain: lines 4-12 long within 25° of vertical, each landing on a row of its own with a dot', { timeout: 30_000 }, () => {
    const random = seeded(2);
    const wind = new Wind(random);
    const sky = rain(0);
    const fall = new Fall(random);
    let dots = 0;
    for (let i = 0; i < 2000; i++) {
      wind.step(1 / 60, sky, false);
      fall.step(1 / 60, { wanted: 200, snow: false, strength: 1, wind, ...view });
      const { x, y } = wind.direction();
      expect(Math.abs(Math.atan2(x, y))).toBeLessThan((26 / 180) * Math.PI);
      for (let d = 0; d < fall.count; d++) {
        expect(fall.line(d, wind)).toBeLessThanOrEqual(12);
        expect(fall.land[d]).toBeGreaterThanOrEqual(40);
        expect(fall.land[d]).toBeLessThanOrEqual(600 - 47);
        if (fall.dot[d] >= 0) dots++;
        else expect(fall.y[d]).toBeLessThanOrEqual(fall.land[d]);
      }
    }
    expect(fall.count).toBe(200);
    expect(dots).toBeGreaterThan(0);
  });

  test('the drops fall over the world: a camera move carries them the other way, wrapping across the screen', () => {
    const random = seeded(4);
    const wind = new Wind(random);
    const fall = new Fall(random);
    fall.step(0, { wanted: 50, snow: false, strength: 1, wind, ...view });
    const before = [...fall.x.slice(0, 50)];
    fall.step(0, { wanted: 50, snow: false, strength: 1, wind, ...view, dx: 100 });
    for (let d = 0; d < 50; d++) expect(fall.x[d]).toBeCloseTo((before[d] - 100 + 800) % 800, 3);
  });

  test("a blizzard blows almost sideways; snow falls slowly straight down and fast in a gust", () => {
    const summit = skyAt(MANIFEST, 'Arreat Summit', 4)!;
    const wind = new Wind(seeded(1));
    wind.step(0.1, summit, true);
    const { x, y } = wind.direction();
    expect(x).toBeGreaterThan(0.9);
    expect(y).toBeGreaterThan(0);
    // Straight down (128/512) a flake falls at a quarter pace; blown at 42/512 it goes about three times as fast.
    const pace = (angle: number) => {
      const w = new Wind(seeded(1));
      w.angle = w.aim = angle;
      const fall = new Fall(seeded(1));
      fall.step(0, { wanted: 1, snow: true, strength: 1, wind: w, ...view });
      const [x0, y0] = [fall.x[0], fall.y[0]];
      fall.step(0.02, { wanted: 1, snow: true, strength: 1, wind: w, ...view });
      return Math.hypot(fall.x[0] - x0, fall.y[0] - y0);
    };
    expect(pace(42) / pace(128)).toBeGreaterThan(2.5);
  });

  test('a falling storm lets its drops land and doesn\'t replace them', () => {
    const random = seeded(8);
    const wind = new Wind(random);
    const fall = new Fall(random);
    fall.step(0, { wanted: 100, snow: false, strength: 1, wind, ...view });
    for (let i = 0; i < 300; i++) fall.step(1 / 60, { wanted: 0, snow: false, strength: 0, wind, ...view });
    expect(fall.count).toBe(0);
  });
});

describe('splashes on water tiles', () => {
  const tiles = [
    { x: 0, y: 0 },
    { x: 160, y: 0 },
  ];

  test('every 4th of D2\'s frames, each water tile splashes at the storm\'s strength, on its diamond', () => {
    const splashes = new Splashes([10, 6], seeded(3));
    splashes.step(SPLASH_ROLL, 0, () => tiles);
    expect(splashes.live).toHaveLength(0);
    splashes.step(SPLASH_ROLL, 1, () => tiles);
    expect(splashes.live).toHaveLength(2);
    for (const s of splashes.live) {
      const tile = tiles.find((t) => Math.abs(s.x - t.x) <= 80)!;
      // Within the tile's diamond, 160 × 80.
      expect(Math.abs(s.x - tile.x) / 80 + Math.abs(s.y - tile.y) / 40).toBeLessThanOrEqual(1);
    }
    let rolled = 0;
    for (let i = 0; i < 200; i++) {
      splashes.clear();
      splashes.step(SPLASH_ROLL, 0.5, () => tiles);
      rolled += splashes.live.length;
    }
    expect(rolled / 400).toBeGreaterThan(0.4);
    expect(rolled / 400).toBeLessThan(0.6);
  });

  test('a splash plays its frames once and goes', () => {
    const splashes = new Splashes([3], seeded(1));
    splashes.step(SPLASH_ROLL, 1, () => [{ x: 0, y: 0 }]);
    expect(splashes.live[0].frame).toBe(0);
    for (let i = 0; i < 2; i++) splashes.step(2 / 25, 0, () => []);
    expect(splashes.live[0].frame).toBe(2);
    splashes.step(2 / 25, 0, () => []);
    expect(splashes.live).toHaveLength(0);
  });
});

describe("VIDEO OPTIONS' WEATHER", () => {
  afterEach(() => {
    vi.resetModules();
  });

  test('on by default, kept when turned off', async () => {
    const { weatherOption, setWeatherOption, reloadWeatherOption } = await import('../src/game/weatherOption.ts');
    reloadWeatherOption();
    expect(weatherOption()).toBe(true);
    setWeatherOption(false);
    reloadWeatherOption();
    expect(weatherOption()).toBe(false);
    setWeatherOption(true);
    expect(localStorage.getItem('d2s:weather')).toBeNull();
  });
});
