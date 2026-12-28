// D2's weather (HOR-4916) → public/d2/weather.json + weather/splashes.png + weather/rain.<ext>: which areas rain
// (levels.txt Rain, and Mud), the splashes a storm makes on water (data\global\UncompOverlays Rain3 and Rain4) and the
// rain's loop (sounds.txt scene_rain, ambient\scene\rain2.wav). src/game/weather.ts reads it.
import { mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { decodeDc6 } from '../src/d2/dc6.ts';
import { areaKey } from '../src/game/areas.ts';
import type { SplashFrame, WeatherLevel, WeatherManifest } from '../src/game/weather.ts';
import { writeAudio } from './encode.ts';
import { decodedOrSkip, writePng, type Context } from './lib.ts';
import { readStrings } from './tbl.ts';
import { decodeWav, durationOf } from './wav.ts';

const OVERLAYS = 'data\\global\\UncompOverlays';
/** The two splashes D2 picks between on a water tile; Rain1 and Rain2 are loaded but never drawn. */
const SPLASHES = ['Rain3', 'Rain4'];
const RAIN_SOUND = 'scene_rain';
const SOUND_ROOTS = ['data\\global\\sfx\\', 'data\\local\\sfx\\'];
/** Transparent space between atlas cells. */
const GUTTER = 2;

export function extractWeather(ctx: Context) {
  rmSync(join(ctx.out, 'weather'), { recursive: true, force: true });
  mkdirSync(join(ctx.out, 'weather'), { recursive: true });
  const manifest: WeatherManifest = { levels: [] };

  // Every area levels.txt rains or snows on, filed by act under its English name and its internal one, as the ambience
  // is (tools/extract-audio.ts), so a zone finds its row by areaKey(name).
  const strings = readStrings(ctx.archives);
  for (const level of ctx.readTable('data\\global\\excel\\levels.txt')) {
    const act = Number(level.Act);
    if (level.Rain !== '1' || !level.Id || !(act >= 0)) continue;
    const row: WeatherLevel = { id: Number(level.Id), ...(level.Mud === '1' && { mud: true as const }) };
    const areas = (manifest.levels[act] ??= {});
    const names = [strings.get(level.LevelName), level.LevelName].filter((n): n is string => !!n).map(areaKey);
    for (const name of names) areas[name] ??= row;
  }
  // An act with no rain at all stays an empty row, so the list is indexed by act throughout.
  for (let act = 0; act < manifest.levels.length; act++) manifest.levels[act] ??= {};

  // The splashes, a row of frames each in one atlas. D2 draws them light-transparent (additive), with the act's palette;
  // they're grey-white, so Act I's serves every act that rains.
  const sprites = SPLASHES.map((name) => decodedOrSkip(`${OVERLAYS}\\${name}.dc6`, () => {
    const data = ctx.archives.read(`${OVERLAYS}\\${name}.dc6`);
    return data ? decodeDc6(data) : null;
  }));
  if (sprites.every((s) => s && s.frames[0]?.length)) {
    const palette = ctx.palette('act1');
    const rows = sprites.map((s) => s!.frames[0]);
    const width = Math.max(...rows.map((frames) => frames.reduce((w, f) => w + f.box.width + GUTTER, 0)));
    const height = rows.reduce((h, frames) => h + Math.max(...frames.map((f) => f.box.height)) + GUTTER, 0);
    const rgba = new Uint8Array(width * height * 4);
    const placed: SplashFrame[][] = [];
    let top = 0;
    for (const frames of rows) {
      let left = 0;
      placed.push(
        frames.map((f) => {
          for (let y = 0; y < f.box.height; y++) {
            for (let x = 0; x < f.box.width; x++) {
              const index = f.pixels[x + y * f.box.width];
              if (index) rgba.set(palette[index], ((top + y) * width + left + x) * 4);
            }
          }
          const frame = { x: left, y: top, w: f.box.width, h: f.box.height, ox: f.box.left, oy: f.box.top };
          left += f.box.width + GUTTER;
          return frame;
        }),
      );
      top += Math.max(...frames.map((f) => f.box.height)) + GUTTER;
    }
    const file = 'weather/splashes.png';
    writePng(join(ctx.out, file), width, height, rgba);
    manifest.splashes = { file, sprites: placed };
  }

  // The rain's loop, the whole file, at sounds.txt's volume; the game plays it at the storm's strength.
  const sound = ctx.readTable('data\\global\\excel\\sounds.txt').find((row) => row.Sound === RAIN_SOUND);
  const wav = sound && decodedOrSkip(sound.FileName, () => SOUND_ROOTS.map((root) => ctx.archives.read(root + sound.FileName)).find(Boolean) ?? null);
  if (sound && wav) {
    const pcm = decodeWav(wav);
    const base = 'weather/rain';
    const ext = writeAudio(pcm, join(ctx.out, base), 'sound');
    manifest.rain = { file: `${base}.${ext}`, volume: Number(sound.Volume) / 255, loop: [0, durationOf(pcm)] };
  }

  ctx.writeManifest('weather', manifest);
  const rainy = manifest.levels.map((areas, act) => `${Object.keys(areas).length} in act ${act + 1}`).join(', ');
  console.log(`weather: rain areas ${rainy}; ${manifest.splashes ? 'splashes' : 'no splashes'}; ${manifest.rain ? 'rain loop' : 'no rain loop'}`);
}
