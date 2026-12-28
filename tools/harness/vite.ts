/**
 * The dev server the harness plays on (matrix.ts, pacing-check.ts): Vite on a URL's port, started from the checkout when
 * nothing answers there, so the runs play this checkout's code.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { join } from 'node:path';
import { sleep } from '../video/browser.ts';

/** Whether anything answers at `url` within 1.5 s. */
export async function answers(url: string) {
  try {
    await fetch(url, { signal: AbortSignal.timeout(1500) });
    return true;
  } catch {
    return false;
  }
}

/** Vite from `root` on `url`'s port, unless something already answers there (then null: it isn't ours to stop). */
export async function ensureVite(root: string, url: string): Promise<ChildProcess | null> {
  if (await answers(url)) return null;
  const port = new URL(url).port || '5354';
  // Vite's own script through this Node: node_modules/.bin/vite is a shell script, which Windows can't spawn.
  const vite = spawn(process.execPath, [join(root, 'node_modules/vite/bin/vite.js'), '--port', port, '--strictPort'], { cwd: root, stdio: 'ignore' });
  for (let i = 0; i < 120; i++) {
    if (await answers(url)) return vite;
    await sleep(500);
  }
  vite.kill('SIGTERM');
  throw new Error(`Vite did not come up on ${url}`);
}
