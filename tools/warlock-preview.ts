// HOR-4429. The Warlock's files from a D2R install that has him (tools/warlock/build.ts, as the extraction's Warlock part
// makes them): his art under warlock/ and warlock.json, his rows for the classic manifests, which the game lays over
// them as they load (src/game/classes/warlockInstalled.ts). Never a classic manifest of its own.
//   node tools/warlock-preview.ts <D2R folder>                     serves them on 127.0.0.1, in memory, over public/d2
//   node tools/warlock-preview.ts <D2R folder> --write <d2 folder>  writes them there (the headless harness's d2/: a
//     folder of its own, never main's public/d2, which a regular build copies to the site)
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createServer } from 'vite';
import { cascArchives } from './casc/archives.ts';
import { openCascFolder } from './casc/node.ts';
import { createContext } from './lib.ts';
import { buildWarlock, WARLOCK_SKELETON } from './warlock/build.ts';
import { renderWarlockBody } from './warlock/render/index.ts';
import { renderWarlockCampfire } from './warlock/render/campfire.ts';

const [, , install, flag, writeTo] = process.argv;
if (!install || (flag !== undefined && (flag !== '--write' || !writeTo))) throw Error('Usage: node tools/warlock-preview.ts <D2R folder> [--write <d2 folder>]');
const casc = openCascFolder(install);
if (!casc.has(WARLOCK_SKELETON)) throw Error('Warlock HD model required');
const archive = cascArchives(casc);
const palette = createContext(archive, '').palette('ACT1');
const started = Date.now();
const body = renderWarlockBody((name) => casc.read(name), palette);
const campfire = renderWarlockCampfire((name) => casc.read(name), palette);
const files = await buildWarlock({
  archives: archive,
  raw: (name) => casc.read(name),
  base: (name) => JSON.parse(readFileSync(join('public/d2', name + '.json'), 'utf8')),
  classicFile: (path) => readFileSync(join('public/d2', path)),
  body,
  campfire,
});
archive.close();
console.log(`Made ${files.size} Warlock files in ${((Date.now() - started) / 1000).toFixed(0)} s`);
if (writeTo) {
  for (const [name, data] of files) {
    mkdirSync(dirname(join(writeTo, name)), { recursive: true });
    writeFileSync(join(writeTo, name), data);
  }
  console.log(`Wrote ${files.size} Warlock files into ${writeTo}`);
  process.exit(0);
}
process.env.VITE_WARLOCK_ART = '1';
const server = await createServer({
  mode: 'warlock',
  server: { host: '127.0.0.1', port: Number(process.env.WARLOCK_PORT ?? 5197), strictPort: true },
  plugins: [
    {
      name: 'warlock-local-only',
      configureServer(dev) {
        dev.middlewares.use((req, res, next) => {
          if (req.url === '/play/' || req.url === '/') {
            res.writeHead(302, { Location: '/play/?warlock=1' });
            res.end();
            return;
          }
          const url = req.url?.split('?')[0] ?? '';
          const data = url.startsWith('/d2/') && files.get(url.slice(4));
          if (!data) return next();
          res.setHeader('Cache-Control', 'no-store');
          res.setHeader('Content-Type', url.endsWith('png') ? 'image/png' : 'application/json');
          res.end(data);
        });
      },
    },
  ],
});
await server.listen();
console.log('Warlock playtest ' + server.resolvedUrls?.local[0] + 'play/?warlock=1');
