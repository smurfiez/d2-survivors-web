// Renders the .dmg window's backdrop (background.html) to background.png and background@2x.png beside it, with the
// headless Chrome Playwright keeps in its cache. electron-builder joins the pair into a Retina TIFF. Rerun when the
// page changes:
//   node desktop/dmg/make-background.ts
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const dir = import.meta.dirname;
const cache = join(homedir(), 'Library', 'Caches', 'ms-playwright');
const shell = readdirSync(cache)
  .filter((name) => name.startsWith('chromium_headless_shell-'))
  .map((name) => join(cache, name, 'chrome-headless-shell-mac-arm64', 'chrome-headless-shell'))
  .find(existsSync);
if (!shell) throw new Error(`No chrome-headless-shell under ${cache} (npx playwright install chromium-headless-shell)`);

const page = pathToFileURL(join(dir, 'background.html')).href;
for (const [scale, file] of [
  [1, 'background.png'],
  [2, 'background@2x.png'],
] as const) {
  execFileSync(shell, [
    '--headless',
    '--hide-scrollbars',
    '--mute-audio',
    '--allow-file-access-from-files',
    '--window-size=640,400',
    `--force-device-scale-factor=${scale}`,
    '--virtual-time-budget=2000',
    `--screenshot=${join(dir, file)}`,
    page,
  ]);
  console.log(`Wrote ${file}`);
}
