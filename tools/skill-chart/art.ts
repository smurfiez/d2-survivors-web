// The skill chart's art (tools/skill-chart/chart.ts, HOR-1260): the T panel's tab strip and tree pages, the game's own
// lossless webp of public/d2/ui (pixel for pixel its png), and per class one strip of the 48 px icons its tree shows,
// cut out of ui.json's icon sheets (frame f at column f % columns, row floor(f / columns)) and written as lossless webp.
// Writes art/ and art-index.json into the chart's folder, for page.ts. Needs ImageMagick (magick) and cwebp.
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** The checkout's extracted game files (git-ignored; a cloud session fetches them with npm run fetch-d2). */
const D2 = fileURLToPath(new URL('../../public/d2', import.meta.url));
/** D2's token for each class, for the strips' names. */
const TOKEN = { amazon: 'ama', assassin: 'ass', barbarian: 'bar', druid: 'dru', necromancer: 'nec', paladin: 'pal', sorceress: 'sor' };

export function buildArt(out) {
  const data = JSON.parse(readFileSync(join(out, 'evolutions.json'), 'utf8'));
  const manifest = JSON.parse(readFileSync(join(D2, 'ui.json'), 'utf8'));
  const size = manifest.skillIcons.size;
  const art = join(out, 'art');
  rmSync(art, { recursive: true, force: true });
  mkdirSync(art);

  const webpOf = (png) => join(D2, png.replace(/\.png$/, '.webp'));
  const sha = (file) => createHash('sha256').update(readFileSync(file)).digest('hex');
  const index = { tabs: {}, classes: {}, files: [], total: 0 };

  // The tab strip: one file when every class's is the same bytes (D2 1.14 draws one strip for all seven).
  const tabSources = data.classes.map((c) => webpOf(c.panel.tabs));
  const oneStrip = new Set(tabSources.map(sha)).size === 1;
  for (const [i, c] of data.classes.entries()) {
    const name = oneStrip ? 'skilltabs.webp' : basename(tabSources[i]);
    copyFileSync(tabSources[i], join(art, name));
    index.tabs[c.id] = `art/${name}`;
  }

  const work = mkdtempSync(join(tmpdir(), 'skill-chart-'));
  for (const c of data.classes) {
    const pages = c.panel.pages.map((png) => {
      const name = basename(png).replace(/\.png$/, '.webp');
      copyFileSync(webpOf(png), join(art, name));
      return `art/${name}`;
    });
    // The icons this class's tree shows, each once, in tree order (page, row, column).
    const keys = [];
    for (const s of [...c.panel.slots].sort((a, b) => a.page - b.page || a.row - b.row || a.column - b.column)) {
      const key = `${s.icon.sheet}:${s.icon.frame}`;
      if (!keys.includes(key)) keys.push(key);
    }
    const args = [];
    for (const key of keys) {
      const [sheet, frame] = [key.split(':')[0], Number(key.split(':')[1])];
      const info = manifest.skillIcons.sheets[sheet];
      const x = (frame % info.columns) * size;
      const y = Math.floor(frame / info.columns) * size;
      args.push('(', join(D2, info.file), '-crop', `${size}x${size}+${x}+${y}`, '+repage', ')');
    }
    const strip = join(work, `icons-${c.id}.png`);
    execFileSync('magick', [...args, '+append', strip]);
    const file = `icons-${TOKEN[c.id]}.webp`;
    execFileSync('cwebp', ['-quiet', '-lossless', '-z', '9', '-exact', strip, '-o', join(art, file)]);
    // The webp is the strip's pixels exactly (lossless): compared back against the png cut from the sheets.
    const cmp = spawnSync('magick', ['compare', '-metric', 'AE', strip, join(art, file), 'null:'], { encoding: 'utf8' });
    if (cmp.status !== 0 || !/^0\b/.test(cmp.stderr.trim())) throw new Error(`${c.id}: the icon strip's webp differs from its png: ${cmp.stderr.trim()}`);
    index.classes[c.id] = { pages, icons: { file: `art/${file}`, count: keys.length, size }, at: Object.fromEntries(keys.map((k, i) => [k, i])) };
  }
  rmSync(work, { recursive: true, force: true });

  index.files = readdirSync(art)
    .sort()
    .map((name) => ({ path: `art/${name}`, bytes: statSync(join(art, name)).size, sha256: sha(join(art, name)) }));
  index.total = index.files.reduce((n, f) => n + f.bytes, 0);
  writeFileSync(join(out, 'art-index.json'), JSON.stringify(index, null, 1));
  return index;
}
