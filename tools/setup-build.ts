// The setup screen's esbuild options (tools/browser/lib/build-setup-assets.mjs), which tests/desktopSetupBundle.test.ts bundles with too. Its
// CSS (and the front end's it imports) goes into setup.css, Cinzel's font files beside it. It isn't built by Vite, so the
// game's import.meta.env reads as a production build's, and the globals Vite stamps into the game's page are stamped here
// as there (tools/page-stamps.ts pageDefines): the front end it imports reads them (HOR-9151: src/game/build.ts's
// __BUILD__, undefined here from HOR-9107 on, stopped the screen as it loaded).
import { join } from 'node:path';
import type { BuildOptions } from 'esbuild';
import { codeBanner } from './code-notice.ts';
import { buildCommit, releaseMark } from './provenance/notice.ts';
import { pageDefines } from './page-stamps.ts';

export function setupBuild(root: string, out = join(root, 'work', 'dist')): BuildOptions {
  return {
    bundle: true,
    platform: 'browser',
    format: 'esm',
    target: 'chrome130',
    logLevel: 'warning',
    entryPoints: [join(root, 'src', 'setup', 'setup.ts')],
    outfile: join(out, 'setup', 'setup.js'),
    define: { 'import.meta.env': JSON.stringify({ DEV: false, PROD: true, MODE: 'production', BASE_URL: './' }), ...pageDefines(root) },
    loader: { '.woff2': 'file', '.woff': 'file' },
    // The ownership notice (HOR-9404, tools/code-notice.ts) heads the script and the CSS.
    banner: { js: codeBanner(releaseMark(buildCommit(root))), css: codeBanner(releaseMark(buildCommit(root))) },
  };
}
