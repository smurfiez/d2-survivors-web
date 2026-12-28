// node tools/wiki/extract.ts <build label> (HOR-3881): writes the wiki's pages into the checkout's wiki/ (git-ignored),
// for Vite to build as the site's pages (src/wiki/build.ts runs it for `vite build` and a dev server), with its search index and
// a sitemap of its pages. The "Changed this build" page compares with the last release's wiki, src/wiki/published.json
// (tools/wiki/stamp.ts, HOR-3882).
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { ROOT, withWiki } from './load.ts';

const OUT = `${ROOT}wiki/`;
const PUBLISHED = `${ROOT}src/wiki/published.json`;
const SITE = 'https://d2survivors.example/';
const build = process.argv[2] ?? 'dev';

await withWiki(({ data, render }) => {
  // Its build is null until the first release with the wiki is stamped: nothing to compare yet.
  const kept = existsSync(PUBLISHED) ? JSON.parse(readFileSync(PUBLISHED, 'utf8')) : null;
  const published = kept?.build ? kept : null;
  const { pages, search } = render.renderWiki(data.wikiData(), build, published);
  // Written aside, then swapped in: several dev servers in one checkout (the smoke's, the perf tools') each write it as
  // they start, and none may read a half-written wiki/. Every one writes the same pages from the same code.
  const fresh = `${ROOT}wiki.${process.pid}.new/`;
  const stale = `${ROOT}wiki.${process.pid}.old`;
  rmSync(fresh, { recursive: true, force: true });
  for (const page of pages) {
    const at = `${fresh}${page.path.slice('wiki/'.length)}`;
    mkdirSync(at, { recursive: true });
    writeFileSync(`${at}index.html`, page.html);
  }
  writeFileSync(`${fresh}search.json`, JSON.stringify(search));
  writeFileSync(`${fresh}pages.json`, JSON.stringify(pages.map((p) => p.path)));
  writeFileSync(
    `${fresh}sitemap.xml`,
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${pages.map((p) => `  <url><loc>${SITE}${p.path}</loc></url>`).join('\n')}\n</urlset>\n`,
  );
  try {
    if (existsSync(OUT)) renameSync(OUT, stale);
    renameSync(fresh, OUT);
  } catch (error) {
    // Another one swapped its own in meanwhile: the same pages.
    if (!existsSync(OUT)) throw error;
  }
  rmSync(fresh, { recursive: true, force: true });
  rmSync(stale, { recursive: true, force: true });
  console.log(`wiki: ${pages.length} pages, ${search.length} search entries (build ${build})`);
});
