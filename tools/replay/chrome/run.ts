/**
 * A run's replay in a real Chrome page (HOR-8019): play.ts's replayJob, unchanged, in the game's own page, built,
 * drawn and timed by the browser, with its verdict beside the Node replay's (bench.ts). Some honest runs part from their
 * replays on players' devices alone: this says whether a real browser's page plays a run's log as Node does.
 *
 *   node tools/replay/chrome/run.ts <job.json> [--size 1200x600] [--gpu] [--port 5181] [--any-data]
 *
 * The page plays on this checkout's public/d2, so a job played on other game data stops it before Chrome opens, naming
 * both (HOR-8134, simPack.ts `wrongData`); `--any-data` plays it anyway.
 *
 * Under tools/heavy-lock.sh: a Chrome and a dev server. --gpu draws with the GPU (Metal through ANGLE), far lighter on a
 * Mac than SwiftShader at a desktop size.
 */
import { spawn } from 'node:child_process';
import { readFileSync, realpathSync } from 'node:fs';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, sleep } from '../../video/browser.ts';
import { dataHashOf } from '../bundle.ts';
import { wrongData } from '../simPack.ts';

const root = fileURLToPath(new URL('../../..', import.meta.url));
const argv = process.argv.slice(2);
const opt = (name: string, fallback = '') => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : fallback;
};
const jobFile = realpathSync(argv[0]);
const wrong = wrongData([JSON.parse(readFileSync(jobFile, 'utf8'))], dataHashOf(join(root, 'public/d2')), "this checkout's public/d2");
if (wrong && !argv.includes('--any-data')) throw new Error(wrong);
if (wrong) console.log(`--any-data: ${wrong}`);
const port = Number(opt('port', '5181'));
const [width, height] = opt('size', '1200x600').split('x').map(Number);

const freePort = () =>
  new Promise<number>((resolve) => {
    const s = createServer();
    s.listen(0, () => {
      const p = (s.address() as { port: number }).port;
      s.close(() => resolve(p));
    });
  });

const vite = spawn(join(root, 'node_modules/.bin/vite'), ['--config', 'tools/replay/chrome/vite.config.ts', '--port', String(port), '--strictPort', '--host', '127.0.0.1'], { cwd: root, stdio: 'ignore' });
const base = `http://127.0.0.1:${port}`;
for (let i = 0; i < 240; i++) {
  try {
    if ((await fetch(`${base}/play/replay.html`)).ok) break;
  } catch {
    // not up yet
  }
  await sleep(500);
}
const chrome = await launch({ port: await freePort(), width, height, scale: 1, gpu: argv.includes('--gpu'), name: 'replay-chrome' });
let code = 0;
try {
  const { cdp } = chrome;
  // Its errors and any way off the page, for the progress lines.
  await cdp.send('Page.addScriptToEvaluateOnNewDocument', {
    source: "window.__errs = []; addEventListener('error', (e) => window.__errs.push(String(e.message))); addEventListener('unhandledrejection', (e) => window.__errs.push(String(e.reason?.stack ?? e.reason))); addEventListener('beforeunload', () => window.__errs.push('unload ' + location.href));",
  });
  const pageUrl = `${base}/play/replay.html?job=${encodeURIComponent(`/@fs${jobFile}`)}`;
  const open = async () => {
    const went = await cdp.send('Page.navigate', { url: pageUrl });
    if (went?.errorText) throw new Error(`the page didn't open: ${went.errorText}`);
  };
  await open();
  // The dev server restarts once as it first bundles the game's dependencies, and a page opened then shows Chrome's
  // error page: opened again, a few times at most.
  let reopened = 0;
  const started = Date.now();
  for (;;) {
    await sleep(1000);
    if (String(await cdp.evaluate('location.href').catch(() => '')).startsWith('chrome-error') && reopened++ < 5) {
      await sleep(3000);
      await open();
      continue;
    }
    const out = (await cdp.evaluate('JSON.stringify({ verdict: window.__verdict ?? null, error: window.__replayError ?? null })').catch(() => 'null')) as string;
    const got = JSON.parse(out ?? 'null') as { verdict: Record<string, unknown> | null; error: string | null } | null;
    if (got?.error) throw new Error(got.error);
    if (got?.verdict) {
      const v = got.verdict;
      console.log(JSON.stringify({ parted: v.parted ?? null, agreed: v.agreed, ticks: v.ticks, error: v.error ?? null, seconds: Math.round((Date.now() - started) / 1000) }));
      break;
    }
    // Where it stands, every half minute.
    if (Math.round((Date.now() - started) / 1000) % 30 === 0) {
      const at = await cdp.evaluate('JSON.stringify({ state: window.game?.state ?? null, camp: !!window.game?.camp, time: window.game?.world?.time ?? null, ready: !!window.game?.director?.ready?.(window.game?.world), href: location.href, text: (document.body?.innerText ?? "").slice(0, 160), err: (window.__errs ?? []).slice(-2) })').catch(() => '?');
      console.error(`[chrome] ${Math.round((Date.now() - started) / 1000)} s: ${at}`);
    }
    if (Date.now() - started > 20 * 60_000) throw new Error('no verdict in 20 minutes');
  }
} catch (e) {
  console.error(String((e as Error)?.stack ?? e).slice(0, 2000));
  code = 1;
} finally {
  await chrome.close();
  vite.kill('SIGTERM');
}
process.exit(code);
