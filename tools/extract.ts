// Turns a Diablo II install (classic 1.14 or Diablo II: Resurrected, tools/install.ts) into the game's assets under
// public/d2/ (git-ignored).
//   NODE_ENV=production node tools/extract.ts "/Volumes/Untitled/Diablo II" [path/to/exocet.ttf]
// Each area lives in its own tools/extract-<area>.ts and writes its own public/d2/<area>.json; extract-all.ts runs
// them, side by side where it can.
// The website's then get lossless WebP twins of their PNGs (webp.ts), when cwebp is installed and D2_WEBP isn't off.
import { join } from 'node:path';
import { extractAll } from './extract-all.ts';
import { INSTALL_NAMES, installKind, openInstall } from './install.ts';
import { webpEncoder, writeWebpTwins } from './webp.ts';

const [installDir, fontPath] = process.argv.slice(2);
if (!installDir) throw new Error('Usage: node tools/extract.ts <Diablo II folder> [font.ttf]');

const kind = installKind(installDir);
if (!kind) await openInstall(installDir, null);
console.log(`${installDir}: ${INSTALL_NAMES[kind!]}`);
const out = join(import.meta.dirname, '..', 'public', 'd2');
await extractAll(installDir, out, { fontPath, kind: kind! });
if (process.env.D2_WEBP !== 'off' && webpEncoder()) await writeWebpTwins([out]);
