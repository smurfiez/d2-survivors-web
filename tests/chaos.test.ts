// The chaos harness's short run (HOR-8181, tools/harness/chaos.ts --short): an honest online run in a real headless
// Chrome, a desktop's, under art in a random order, the tab hidden and shown, frames skipped, screens opened and clicks
// on the field, replayed in Node on the replay box's own path. A page/replay divergence fails it: the run refused by its
// replay, or its page's checksum parting from its replay's at any tick. Needs public/d2 and a Chrome (skipped without).
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { promisify } from 'node:util';
import { describe, expect, it } from 'vitest';
import { DATA_FILES } from '../src/game/dataHash.ts';

const run = promisify(execFile);
const extracted = DATA_FILES.every((file) => existsSync(`public/d2/${file}`));
/** A Chrome the harness can start (tools/video/browser.ts findChrome's places): $CHROME_PATH, Playwright's, an installed one. */
const home = process.env.HOME ?? '';
const chrome = [process.env.CHROME_PATH, process.env.CHROME, process.env.PLAYWRIGHT_BROWSERS_PATH, `${home}/.cache/ms-playwright`, `${home}/Library/Caches/ms-playwright`, '/usr/bin/google-chrome', '/usr/bin/chromium', '/Applications/Google Chrome.app'].some((p) => !!p && p !== '0' && existsSync(p));

/** Its boot, a run of 50 world seconds under the stresses on a slow VM's SwiftShader, and its replay. */
const CHAOS_MS = 900_000;

/** Whether the harness's own setup failed (a page that never booted, a start that never took), never a verdict. */
function setupFailed(out: string) {
  if (/^PART /m.test(out)) return false;
  return /"proven":0/.test(out) && /camp never opened|no run began|Vite never came up|before it listened/.test(out);
}

describe.skipIf(!extracted || !chrome)('the chaos harness (HOR-8181)', () => {
  it(
    'plays an honest run under stress the same as its replay, tick by tick',
    async () => {
      let out = '';
      for (let tries = 0; tries < 2; tries++) {
        try {
          const { stdout } = await run(process.execPath, ['tools/harness/chaos.ts', '--short', '--out', `${process.env.TMPDIR ?? '/tmp'}/d2s-chaos-test-${process.pid}`], { encoding: 'utf8', timeout: CHAOS_MS, maxBuffer: 64 << 20 });
          out = stdout;
          break;
        } catch (e) {
          const failed = e as { stdout?: string; stderr?: string };
          out = `${failed.stdout ?? ''}\n${failed.stderr ?? ''}`;
          if (!setupFailed(out)) break;
        }
      }
      expect(out, out).toMatch(/CHAOS \{"runs":\d+,"proven":[1-9]\d*,"parted":0/);
    },
    2 * CHAOS_MS + 60_000,
  );
});
