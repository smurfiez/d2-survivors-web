// node tools/site/build.ts [--out <dir>] [--build <label>] (HOR-8691): builds the plain website into dist-site/
// (git-ignored): the front page with the downloads, Discord and Ko-fi; the leaderboard (live's online boards); and the
// wiki, the same pages as the desktop app's (src/wiki/render.ts) made plain by src/site/pages.ts. Scripts and CSS are
// bundled by esbuild into assets/. Every file written is audited (pages.ts auditFile): the build fails on an image, a
// font, a sound, the hosted game's files or the browser game, and lists what it ships in ASSETS.txt. Builds nothing of
// the game; reads public/d2's itemstats.json for one thing, Tools of the Trade's Every line (craftLines.ts, HOR-8848),
// written as plain text and numbers, no game file shipped. Runs in Node only, in a few seconds; deploy/site.sh uploads the folder (the owner's word only).
import { copyFileSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, relative } from 'node:path';
import { parseArgs } from 'node:util';
import { build as bundle } from 'esbuild';
import { CODE_BANNER } from '../code-notice.ts';
import { ROOT, withModules, withWiki } from '../wiki/load.ts';
import { itemWords } from './words.ts';
import { siteCraftLines } from './craftLines.ts';
import { shareCard } from './card.ts';
import { quiet } from '../../src/site/quiet.ts';
import { buildCommit, markHtml, releaseMark } from '../provenance/notice.ts';
import { auditFile, fontLicences, homePage, leaderboardPage, notesPage, plainWiki, type Release } from '../../src/site/pages.ts';

const SITE = 'https://d2survivors.example/';
const { values } = parseArgs({ options: { out: { type: 'string', default: `${ROOT}dist-site` }, build: { type: 'string' } } });
const OUT = values.out!;
// The wiki says which build it was written from: the last release in the changelog (public/changelog.json), unless named.
const label = values.build ?? (JSON.parse(readFileSync(`${ROOT}public/changelog.json`, 'utf8')) as { build: string }[])[0].build;

const RELEASE = releaseMark(buildCommit(ROOT));

rmSync(OUT, { recursive: true, force: true });
mkdirSync(`${OUT}/assets`, { recursive: true });

// ——— Scripts and CSS ———

const bundled = await bundle({
  entryPoints: { home: `${ROOT}src/site/home.ts`, leaderboard: `${ROOT}src/site/leaderboard.ts`, wiki: `${ROOT}src/site/wiki.ts`, notes: `${ROOT}src/site/notes.ts` },
  bundle: true,
  format: 'esm',
  target: 'es2022',
  minify: true,
  outdir: `${OUT}/assets`,
  // The ownership notice and the release's mark (HOR-9404, tools/provenance/notice.ts).
  // The same notice in every release: these names carry a content hash (tools/code-notice.ts); the release is in define.
  banner: { js: CODE_BANNER, css: CODE_BANNER },
  define: { __D2S_RELEASE__: JSON.stringify(RELEASE) },
  entryNames: '[name]-[hash]',
  metafile: true,
  // A file the scripts would load (a picture, a font) has no loader here, so esbuild refuses it.
  // The two OFL fonts (pages.ts FONTS) as files beside the CSS, their licences copied after.
  loader: { '.ts': 'ts', '.css': 'css', '.woff2': 'file' },
  assetNames: 'fonts/[name]-[hash]',
  logLevel: 'warning',
});
const LICENCES: Record<string, string> = { 'OFL.txt': 'OFL-Metamorphous.txt', 'OFL-EBGaramond.txt': 'OFL-EBGaramond.txt' };
for (const [from, to] of Object.entries(LICENCES)) copyFileSync(`${ROOT}src/game/ownFiles/fonts/${from}`, `${OUT}/assets/fonts/${to}`);
const assets: Record<string, { js: string; css: string[] }> = {};
for (const [file, out] of Object.entries(bundled.metafile.outputs)) {
  if (!out.entryPoint) continue;
  const name = out.entryPoint.replace(/^(?:.*\/)?src\/site\/(\w+)\.ts$/, '$1');
  assets[name] = { js: file.split('/').pop()!, css: out.cssBundle ? [out.cssBundle.split('/').pop()!] : [] };
}

// ——— Pages ———

// Each page with the notice and the origin metas in its head (HOR-9404, tools/provenance/notice.ts markHtml).
const write = (path: string, text: string) => {
  mkdirSync(join(OUT, path, '..'), { recursive: true });
  writeFileSync(join(OUT, path), path.endsWith('.html') ? markHtml(text, RELEASE) : text);
};
write('LICENSE.txt', readFileSync(`${ROOT}LICENSE.txt`, 'utf8'));
// The share card for link previews (card.ts): our own drawing and fonts.
writeFileSync(join(OUT, 'assets/og-card.png'), await shareCard(ROOT));

// The item properties' words for the leaderboard's paper doll, from the game's own code (words.ts).
const words = JSON.stringify(await withModules(itemWords));
const wordsFile = `assets/item-words-${createHash('sha256').update(words).digest('hex').slice(0, 8)}.json`;
writeFileSync(join(OUT, wordsFile), words);
write('index.html', homePage(assets.home.js, assets.home.css));
// Patch notes from the releases' changelog, Korean from the game's own translation.
const releases = JSON.parse(readFileSync(`${ROOT}public/changelog.json`, 'utf8')) as Release[];
const ko = JSON.parse(readFileSync(`${ROOT}src/game/lang/ko.json`, 'utf8')) as Record<string, string>;
write('patch-notes/index.html', notesPage(releases, ko, assets.notes.js, assets.notes.css));
write('leaderboards/index.html', leaderboardPage(assets.leaderboard.js, assets.leaderboard.css, wordsFile));

// Tools of the Trade's Every line (HOR-8848, the owner's call of 1 Dec): every class's and base's rows, from the game's
// code and public/d2's tables (craftLines.ts), in a file beside its page, which keeps its pickers (pages.ts plainWiki).
const TOOLS = 'wiki/tools-of-the-trade/';
const craftLines = quiet(JSON.stringify(await withModules(siteCraftLines)));
const craftLinesFile = `lines-${createHash('sha256').update(craftLines).digest('hex').slice(0, 8)}.json`;
write(`${TOOLS}${craftLinesFile}`, craftLines);

const wikiPaths = await withWiki(({ data, render }) => {
  const kept = JSON.parse(readFileSync(`${ROOT}src/wiki/published.json`, 'utf8'));
  const { pages, search } = render.renderWiki(data.wikiData(), label, kept?.build ? kept : null);
  if (!pages.some((p) => p.path === TOOLS)) throw new Error(`site: no wiki page at ${TOOLS} for its lines`);
  for (const page of pages) write(`${page.path}index.html`, plainWiki(page.html, page.path, assets.wiki.js, assets.wiki.css, page.path === TOOLS ? craftLinesFile : undefined));
  write('wiki/search.json', quiet(JSON.stringify(search)));
  return pages.map((p) => p.path);
});
write(
  'sitemap.xml',
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${['', 'leaderboards/', 'patch-notes/', ...wikiPaths].map((p) => `  <url><loc>${SITE}${p}</loc></url>`).join('\n')}\n</urlset>\n`,
);

// ——— The audit ———

const files: string[] = [];
const walk = (dir: string) => {
  for (const name of readdirSync(dir)) {
    const at = join(dir, name);
    if (statSync(at).isDirectory()) walk(at);
    else files.push(relative(OUT, at));
  }
};
walk(OUT);
const refused = [...files.map((f) => auditFile(f, /\.(?:woff2|png)$/.test(f) ? '' : readFileSync(join(OUT, f), 'utf8'))), fontLicences(files)].filter((why): why is string => why !== null);
if (refused.length) {
  console.error(`site: refused ${refused.length} file(s):\n  ${refused.join('\n  ')}`);
  process.exit(1);
}

/** Why each kind of file is the project's own, for ASSETS.txt. */
const why = (f: string) =>
  f === 'LICENSE.txt'
    ? 'the ownership notice (HOR-9404, LICENSE.txt)'
    : f === 'assets/og-card.png'
    ? 'the link preview card, drawn at build time from our own SVG and OFL fonts (tools/site/card.ts)'
    : f.endsWith('.woff2')
    ? 'an OFL font (Metamorphous or EB Garamond), its licence beside it'
    : f.startsWith('assets/fonts/') && f.endsWith('.txt')
      ? "the font's SIL Open Font License"
      : f.startsWith('assets/') && f.endsWith('.js')
    ? 'our script, bundled from src/site/'
    : f.startsWith('assets/')
      ? 'our CSS (src/site/site.css, src/wiki/wiki.css)'
      : f.startsWith(TOOLS) && f.endsWith('.json')
        ? "Tools of the Trade's lines, every class and base, from our game's code (tools/site/craftLines.ts, the owner's call of 1 Dec)"
      : f.includes('item-words')
        ? "item properties' words, from our game's own code (tools/site/words.ts)"
      : f.endsWith('search.json')
        ? "the wiki's search index: page titles"
        : f.endsWith('.xml')
          ? 'sitemap'
          : f.startsWith('wiki/')
            ? 'wiki page, written from our code (src/wiki/)'
            : 'page, src/site/pages.ts';
files.sort();
const total = files.reduce((n, f) => n + statSync(join(OUT, f)).size, 0);
writeFileSync(
  `${OUT}/ASSETS.txt`,
  `D2 Survivors' plain website, build ${label}: every file it ships (${files.length + 1}, ${Math.round(total / 1024)} KB), all audited by src/site/pages.ts auditFile.\nNo sound, video, Diablo II file or screenshot of any kind; the one picture is our own share card (assets/og-card.png), the only fonts two OFL fonts with their licences.\n\n${files.map((f) => `${f}\t${statSync(join(OUT, f)).size}\t${why(f)}`).join('\n')}\nASSETS.txt\tthis list\n`,
);
console.log(`site: ${files.length + 1} files, ${Math.round(total / 1024)} KB, ${wikiPaths.length} wiki pages, audited clean → ${OUT}`);
