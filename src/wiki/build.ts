// The wiki in the site's build (HOR-3881): tools/wiki/extract.ts writes every page into the checkout's wiki/
// (git-ignored) from the game's code, and each becomes one of the site's pages, so a build's wiki is always that build's
// game. The search index (wiki/search.json) and its sitemap go beside them. Only `vite build` and a dev server with its
// own HTTP server write it: the tools that load the game through vite.config.ts in middleware mode (the headless
// harness, the smoke's saves) don't, and never see its log. Runs in Node only.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import type { Plugin } from 'vite';

/** Writes the wiki for build `label` and returns its pages as Vite inputs, by name. Throws if the extraction fails. */
export function wikiInputs(root: string, label: string): Record<string, string> {
  // Its log on stderr: a tool reading this process's stdout reads only its own.
  const run = spawnSync(process.execPath, [`${root}tools/wiki/extract.ts`, label], { cwd: root, stdio: ['ignore', 2, 'inherit'] });
  if (run.status !== 0) throw new Error('the wiki could not be written (tools/wiki/extract.ts)');
  const paths = JSON.parse(readFileSync(`${root}wiki/pages.json`, 'utf8')) as string[];
  return Object.fromEntries(paths.map((path) => [`wiki:${path}`, `${root}${path}index.html`]));
}

/**
 * The wiki as a Vite plugin: its pages added to the build's inputs, written for a dev server as it starts, and the
 * search index and the wiki's sitemap emitted into the build beside the pages (the dev server serves the checkout's own).
 * `desktop`: the desktop app's build (HOR-8613), which has no use for the sitemap, a search engine's.
 */
export function wiki(root: string, label: string, desktop = false): Plugin {
  return {
    name: 'wiki',
    config(_config, { command }) {
      if (command === 'build') return { build: { rollupOptions: { input: wikiInputs(root, label) } } };
    },
    configureServer(server) {
      if (server.httpServer) wikiInputs(root, label);
    },
    generateBundle() {
      for (const name of desktop ? ['search.json'] : ['search.json', 'sitemap.xml']) {
        const file = `${root}wiki/${name}`;
        if (existsSync(file)) this.emitFile({ type: 'asset', fileName: `wiki/${name}`, source: readFileSync(file, 'utf8') });
      }
    },
  };
}
