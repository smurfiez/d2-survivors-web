// Builds the desktop app into desktop/dist (git-ignored):
//   web/                 the game (web/play/index.html), built by Vite as for the website, minus public/d2 (the
//                        player's files come later) and the website's landing page
//   setup/               the first-launch screen, with the game's front-end code it draws D2's look with
//   main.cjs, preload.cjs   Electron's main process and the setup screen's bridge
//   icon.ico             the window's icon on Windows
//   extract-worker.cjs   tools/extract-all.ts and everything it reads, StormLib's WASM included, in one file
//   extract-parts.json   each part of the extraction's fingerprint, so an update re-extracts only what it changed
//   replay-kit/          the replay kit (tools/replay/kit.ts): other players' runs checked in the background (HOR-8447)
//   node desktop/build.ts [--beta]
// --beta builds the Windows beta app (HOR-8709, identity.ts, deploy/beta-app.md): its page plays the beta's server
// (VITE_BETA_APP, src/game/online/config.ts betaApp) and its main process is "D2 Survivors Beta" (__D2S_BETA__), with its
// own data folder and update feed. desktop/dist.ts win --beta names its build "beta <number>", which calls as "dev".
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { build } from 'esbuild';
import { codeBanner } from '../tools/code-notice.ts';
import { extractParts } from '../tools/extract-parts.ts';
import { setupBuild } from '../tools/setup-build.ts';
import { buildCommit, markHtml, releaseMark } from '../tools/provenance/notice.ts';

const root = join(import.meta.dirname, '..');
const beta = process.argv.includes('--beta');
const out = join(root, 'desktop', 'dist');
rmSync(out, { recursive: true, force: true });

// The game. Vite copies public/ into its output, public/d2 included when this checkout has one extracted: that is
// Blizzard's art and must never go into the app, so it comes straight out again. Without the website's d2/ folder
// hashes (vite.config.ts): the app serves the player's own extraction, and has no use for the website's own-files
// import (D2_IMPORT=off: no service worker or import workers, HOR-491). The game's page alone (D2_DESKTOP, HOR-730): at
// web/play/index.html as on the website, so its ../d2/, ../fonts-ko/ and ../changelog.json are the same; no landing
// and no setup page.
execFileSync(process.execPath, [join(root, 'node_modules', 'vite', 'bin', 'vite.js'), 'build', '--outDir', join(out, 'web'), '--emptyOutDir'], {
  cwd: root,
  stdio: 'inherit',
  env: { ...process.env, D2_HASHES: 'off', D2_IMPORT: 'off', D2_DESKTOP: '1', ...(beta && { VITE_BETA_APP: '1' }) },
});
rmSync(join(out, 'web', 'd2'), { recursive: true, force: true });
// The website landing's screenshots (public/landing/, HOR-730) are the game's art too, and the app has no landing.
rmSync(join(out, 'web', 'landing'), { recursive: true, force: true });

// Every script of the app's own opens with the ownership notice and the release's mark (HOR-9404,
// tools/code-notice.ts); the game's pages under web/ have theirs from Vite.
const node = { bundle: true, platform: 'node', target: 'node22', format: 'cjs', logLevel: 'warning', banner: { js: codeBanner(releaseMark(buildCommit(root))) } } as const;
// Which app the main process and the preload are (identity.ts): the beta's only with --beta.
const identity = { __D2S_BETA__: beta ? 'true' : 'false' };
const production = { 'process.env.NODE_ENV': '"production"' };
await Promise.all([
  // The main process reads the game data hash as a page does (dataHash.ts, HOR-8447: replays.ts), whose d2url.ts reads
  // Vite's import.meta.env with a guard, empty here as in the extractor.
  build({ ...node, entryPoints: [join(root, 'desktop', 'main.ts')], outfile: join(out, 'main.cjs'), external: ['electron', 'original-fs'], define: identity, logOverride: { 'empty-import-meta': 'silent' } }),
  build({ ...node, entryPoints: [join(root, 'desktop', 'preload.ts')], outfile: join(out, 'preload.cjs'), external: ['electron'], define: identity }),
  // NODE_ENV picks StormLib's release build (tools/mpq.ts's NODE_ENV=production), so the debug one stays out. The PNG
  // workers find their file by __filename here, and by import.meta.url (empty in a CommonJS bundle) only under Node.
  build({
    ...node,
    entryPoints: [join(root, 'desktop', 'extract-worker.ts')],
    outfile: join(out, 'extract-worker.cjs'),
    define: production,
    logOverride: { 'empty-import-meta': 'silent' },
  }),
  // The setup screen, its CSS (and the front end's it imports) bundled into setup.css, with the game page's stamps
  // (desktop/setupBuild.ts). Cinzel's font files are copied beside it.
  build(setupBuild(root, out)),
]);
mkdirSync(join(out, 'setup'), { recursive: true });
// The setup page with the ownership notice and origin metas in its head, as every page of ours (HOR-9404).
writeFileSync(join(out, 'setup', 'index.html'), markHtml(readFileSync(join(root, 'desktop', 'setup', 'index.html'), 'utf8'), releaseMark(buildCommit(root))));
// Our icon, for the screen shown before any of D2's art is on the machine.
copyFileSync(join(root, 'public', 'icon-512.png'), join(out, 'setup', 'icon-512.png'));
// The Windows window's icon (desktop/make-icon.ts makes it from icon-512.png).
copyFileSync(join(root, 'desktop', 'icon.ico'), join(out, 'icon.ico'));
// The ownership notice whole (HOR-9404), inside app.asar; electron-builder.json puts it beside app.asar too, and leaves a
// file it copies there out of the asar, so this one is a copy.
copyFileSync(join(root, 'LICENSE.txt'), join(out, 'LICENSE.txt'));
// The replay kit (HOR-8447, tools/replay/kit.ts): the box's own replay, sealed for this build, which the app plays other
// players' runs with in the background. Beside the app, not in its asar (electron-builder.json extraResources). Its
// build is the page's own (tools/page-stamps.ts buildLabel's id, as the online server names a run's build).
const tag = execFileSync('git', ['tag', '--points-at', 'HEAD', '--list', 'build/*'], { cwd: root, encoding: 'utf8' }).split('\n').filter(Boolean).sort().at(-1);
// As src/game/online/config.ts onlineBuild reads it: a release's id, else "dev".
const named = (process.env.D2_BUILD_ID || (tag ? tag.slice('build/'.length) : 'dev')).split(/\s/)[0];
const kitBuild = /^\d{8}\.\d{1,4}$/.test(named) ? named : 'dev';
execFileSync(process.execPath, [join(root, 'tools', 'replay', 'kit.ts'), join(out, 'replay-kit'), '--build', kitBuild], { cwd: root, stdio: 'inherit' });
const parts = await extractParts(root);
writeFileSync(join(out, 'extract-parts.json'), JSON.stringify(parts, null, 2));
console.log(`Built the desktop ${beta ? 'beta app' : 'app'} into ${out}`);
