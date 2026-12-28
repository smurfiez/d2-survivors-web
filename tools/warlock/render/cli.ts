// Renders the Warlock's eight body sheets from a D2R install into a folder, as PNGs and a baked.json manifest (the
// local preview's shape): node tools/warlock/render/cli.ts <D2R install> <out dir>. Prints the time and peak memory.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { openCascFolder } from '../../casc/node.ts';
import { encodePng } from '../../png.ts';
import { BODY_MODES, renderWarlockBody } from './index.ts';

const [install, out] = process.argv.slice(2);
if (!install || !out) throw new Error('Usage: node tools/warlock/render/cli.ts <D2R install> <out dir>');
mkdirSync(out, { recursive: true });

const started = performance.now();
const casc = openCascFolder(install);
try {
  const pal = casc.read('data:data/global/palette/act1/pal.dat');
  if (!pal) throw new Error('The D2R install has no data:data/global/palette/act1/pal.dat');
  // 256 BGR triples, as tools/lib.ts reads them.
  const palette = Array.from({ length: 256 }, (_, i) => [pal[i * 3 + 2], pal[i * 3 + 1], pal[i * 3], 255]);
  let shown = -1;
  const sheets = renderWarlockBody(
    (path) => casc.read(path),
    palette,
    (done, total) => {
      const percent = Math.floor((done / total) * 100);
      if (percent % 10 === 0 && percent !== shown) console.log(`${percent}%`);
      shown = percent;
    },
  );
  const meta: Record<string, object> = {};
  for (const sheet of sheets) {
    const name = BODY_MODES.find((m) => m.mode === sheet.mode)!.name;
    const { rgba, mode, ...info } = sheet;
    writeFileSync(join(out, name + '.png'), encodePng(sheet.frameWidth * sheet.framesPerDirection, sheet.frameHeight * 16, rgba));
    meta[name] = { mode, ...info };
  }
  // The manifest last: an interrupted render never looks finished.
  writeFileSync(join(out, 'baked.json'), JSON.stringify(meta));
} finally {
  casc.close();
}
const seconds = (performance.now() - started) / 1000;
console.log(`Rendered ${BODY_MODES.length} sheets to ${out} in ${seconds.toFixed(1)} s, peak RSS ${Math.round(process.resourceUsage().maxRSS / 1024)} MB`);
