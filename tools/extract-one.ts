// Re-runs one extractor into public/d2/ without the rest (they take minutes).
//   node tools/extract-one.ts frontend "/Volumes/Untitled/Diablo II"   (or a Diablo II: Resurrected folder)
import { join } from 'node:path';
import { audioWritten } from './encode.ts';
import { extractAudio } from './extract-audio.ts';
import { extractAutomap } from './extract-automap.ts';
import { extractClasses } from './extract-classes.ts';
import { extractFrontend } from './extract-frontend.ts';
import { extractGear } from './extract-gear.ts';
import { extractHirelings } from './extract-hirelings.ts';
import { extractItems } from './extract-items.ts';
import { extractMissiles } from './extract-missiles.ts';
import { extractMonsters } from './extract-monsters.ts';
import { extractScenery } from './extract-scenery.ts';
import { extractTiles } from './extract-tiles.ts';
import { extractTown } from './extract-town.ts';
import { extractUi } from './extract-ui.ts';
import { extractUnits } from './extract-units.ts';
import { extractWarlock } from './extract-warlock.ts';
import { extractWeather } from './extract-weather.ts';
import { createContext } from './lib.ts';
import { openInstall } from './install.ts';
import { stopPngWorkers } from './png-workers.ts';
import { webpEncoder, writeWebpTwins } from './webp.ts';

// Missiles and audio read the monster catalog, so redo monsters first when an act's monsters change; the automap reads
// tiles.json and scenery.json, so redo it after either.
const AREAS = {
  audio: extractAudio,
  automap: extractAutomap,
  classes: extractClasses,
  frontend: extractFrontend,
  gear: extractGear,
  hirelings: extractHirelings,
  items: extractItems,
  missiles: extractMissiles,
  monsters: extractMonsters,
  scenery: extractScenery,
  tiles: extractTiles,
  town: extractTown,
  ui: extractUi,
  units: extractUnits,
  weather: extractWeather,
  warlock: extractWarlock,
};

const [area, installDir] = process.argv.slice(2);
const extract = AREAS[area as keyof typeof AREAS];
if (!extract || !installDir) throw new Error(`Usage: node tools/extract-one.ts <${Object.keys(AREAS).join('|')}> <Diablo II folder>`);
const out = join(import.meta.dirname, '..', 'public', 'd2');
const ctx = createContext(await openInstall(installDir), out);
await extract(ctx);
await stopPngWorkers();
await audioWritten();
// The PNGs it rewrote get new WebP twins (webp.ts), as extract.ts's do.
if (process.env.D2_WEBP !== 'off' && webpEncoder()) await writeWebpTwins([out]);
