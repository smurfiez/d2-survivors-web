/**
 * The website's own-files import, end to end (HOR-491): a fresh browser profile extracts a real Diablo II install in
 * the browser, plays a run from it with no request to the site's d2/, and a second visit plays from the stored files
 * without extracting again.
 *
 * Usage:
 *   node tools/harness/own-files.ts --install "/path/to/Diablo II" [--dist dist] [--hosted public/d2] [--port 24900]
 *     [--chrome-port 24910] [--class sorceress] [--seconds 60] [--shots dir] [--lang en|ko] [--screens-only] [--workers 4]
 *     [--no-wait]
 *   --install   the Diablo II folder, classic or D2R (read only; nothing is written there)
 *   --workers   the extraction's lanes at most
 *   --dist      the built site (npx vite build), served as the server would
 *   --hosted    a d2/ to serve as the site's hosted copy, so a request that reaches it succeeds and is counted
 *   --lang      the game's language (Options' LANGUAGE, kept in localStorage), for the screens in Korean
 *   --screens-only  stop once the extraction is done: the setup's screens, without the runs
 *
 * It serves the build on localhost and counts every request that reaches the server, d2/ ones apart. One muted
 * headless Chrome on a fresh profile: the first visit to play/ goes to play/setup.html, which is handed the install's MPQs as the
 * folder <input> would be (CDP's file chooser), extracts, and plays; the run's page then plays a minute of Act I. The
 * second visit opens the game afresh and plays again. Screenshots and a report.json go to --shots (default
 * tools/harness/reports/own-files/<time>). Exits 1 when a request reached d2/ or a step failed.
 */
import { execFileSync } from 'node:child_process';
import { createReadStream, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';
import { keyDown, keyUp, press, stateOf, untilPlaying } from './page.ts';
import { launch, sleep, type Cdp } from '../video/browser.ts';

const args = process.argv.slice(2);
const opt = (name: string, fallback: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : fallback;
};
const root = decodeURIComponent(new URL('../..', import.meta.url).pathname);
const install = opt('install', '');
const dist = resolve(opt('dist', join(root, 'dist')));
const hosted = resolve(opt('hosted', join(root, 'public', 'd2')));
const port = Number(opt('port', '24900'));
const chromePort = Number(opt('chrome-port', '24910'));
const cls = opt('class', 'sorceress');
const seconds = Number(opt('seconds', '60'));
const lang = opt('lang', 'en');
const screensOnly = args.includes('--screens-only');
/** The extraction's workers at most (setup's ?lanes=): fewer on a machine other jobs share. */
const workers = Number(opt('workers', '4'));
const shots = resolve(opt('shots', join(root, 'tools/harness/reports/own-files', new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-'))));
if (!install || !existsSync(install)) throw new Error('--install "/path/to/Diablo II" is needed');
if (!existsSync(join(dist, 'play/setup.html'))) throw new Error(`${dist} has no play/setup.html: build first (npx vite build)`);
mkdirSync(shots, { recursive: true });

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.m4a': 'audio/mp4',
  '.wav': 'audio/wav',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
};

/** Every request the server saw, in order, with the phase it came in. */
const requests: { phase: string; path: string }[] = [];
let phase = 'start';

const server = createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname);
  requests.push({ phase, path });
  const file = path.startsWith('/d2/') ? normalize(join(hosted, path.slice(4))) : normalize(join(dist, path.endsWith('/') ? `${path}index.html` : path));
  const stat = existsSync(file) ? statSync(file) : null;
  if (!stat?.isFile()) {
    res.writeHead(404).end('not found');
    return;
  }
  res.writeHead(200, { 'Content-Type': TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream', 'Content-Length': stat.size, 'Cache-Control': 'no-cache' });
  createReadStream(file).pipe(res);
});
await new Promise<void>((done) => server.listen(port, '127.0.0.1', done));
const origin = `http://localhost:${port}`;

// One headless Chrome at a time on this machine (the Mac froze under more): wait while others run.
if (!args.includes('--no-wait')) {
  for (;;) {
    const count = Number(execFileSync('sh', ['-c', 'pgrep -f "chrome.*headless" | wc -l']).toString().trim());
    if (count <= 6) break;
    console.log(`waiting: ${count} headless Chrome processes running`);
    await sleep(30_000);
  }
}

const browser = await launch({ port: chromePort, width: 1280, height: 960, scale: 1, gpu: true, name: 'own-files' });
const { cdp } = browser;
// Stopped by hand: this Chrome goes too.
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => void browser.close().finally(() => process.exit(130)));
const report: Record<string, unknown> = { install, class: cls };
let failed = false;
const fail = (why: string) => {
  failed = true;
  console.error(`FAIL ${why}`);
};

/** The page's d2/ responses: whether the service worker answered each. */
const d2Responses: { url: string; fromServiceWorker: boolean; status: number; phase: string }[] = [];
await cdp.send('Network.enable');
cdp.on('Network.responseReceived', ({ response }: { response: { url: string; fromServiceWorker?: boolean; status: number } }) => {
  if (/\/d2\//.test(new URL(response.url).pathname)) d2Responses.push({ url: response.url, fromServiceWorker: !!response.fromServiceWorker, status: response.status, phase });
});
const consoleErrors: string[] = [];
await cdp.send('Log.enable').catch(() => {});
cdp.on('Runtime.exceptionThrown', ({ exceptionDetails }: { exceptionDetails: { text: string; exception?: { description?: string } } }) => consoleErrors.push(exceptionDetails.exception?.description ?? exceptionDetails.text));
cdp.on('Runtime.consoleAPICalled', ({ type, args: values }: { type: string; args: { value?: unknown; description?: string }[] }) => {
  if (type === 'error') consoleErrors.push(values.map((v) => String(v.value ?? v.description ?? '')).join(' '));
});

async function shot(name: string) {
  const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(join(shots, `${name}.png`), Buffer.from(data, 'base64'));
  console.log(`  screenshot ${name}.png`);
}

async function go(url: string) {
  await cdp.send('Page.navigate', { url });
  await sleep(1500);
}

async function until(test: string, ms: number) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await cdp.evaluate<boolean>(`!!(${test})`).catch(() => false)) return true;
    await sleep(500);
  }
  return false;
}

const setupPhase = () => cdp.evaluate<string>('window.ownFiles ? ownFiles.phase().name : "none"').catch(() => 'none');

/** A minute of Act I with the hero walking about, each level-up card taken. */
async function playRun(label: string) {
  await go(`${origin}/play/?class=${cls}&god&smoke&speed=4`);
  const cards = { taken: 0 };
  if (!(await untilPlaying(cdp, 180_000, cards))) return fail(`${label}: the run never started (state ${await stateOf(cdp)})`);
  const started = Date.now();
  const walk = ['Up', 'Right', 'Down', 'Left'] as const;
  for (let i = 0; Date.now() - started < (seconds * 1000) / 4; i++) {
    const key = walk[i % 4];
    await keyDown(cdp, key);
    await sleep(1500);
    await keyUp(cdp, key);
    if ((await stateOf(cdp)) === 'levelUp') await press(cdp, '1');
  }
  await shot(`${label}-run`);
  const clock = await cdp.evaluate<number>('game.elapsed ?? game.time ?? 0').catch(() => 0);
  console.log(`  ${label}: played (${cards.taken} cards at the start, clock ${clock})`);
}

try {
  // 1. The first visit: the game's page sends a fresh profile to the setup screen.
  phase = 'first visit';
  if (lang !== 'en') {
    // The language is the page's setting (lang/index.ts): kept before the first visit, on the site's origin.
    await go(`${origin}/manifest.json`);
    await cdp.evaluate(`localStorage.setItem('d2s:lang', ${JSON.stringify(lang)})`);
  }
  await go(`${origin}/play/`);
  await until('location.pathname.endsWith("/setup.html")', 15_000);
  const landed = await cdp.evaluate<string>('location.pathname');
  report.firstVisitLanded = landed;
  if (!landed.endsWith('/setup.html')) fail(`the first visit stayed on ${landed}`);
  await sleep(1500);
  await shot('1-setup-welcome');
  // How it works, the first screen's details, and closed again with Esc.
  await cdp.send('Runtime.evaluate', { expression: 'document.getElementById("link").click()', userGesture: true });
  await sleep(1200);
  await shot('1b-setup-how-it-works');
  await press(cdp, 'Escape');
  if (!(await until('document.getElementById("link") && !document.getElementById("link").hidden', 5000))) fail('Esc did not close How it works');

  // 2. The folder, as the <input webkitdirectory> would hand it over (headless Chrome has no folder picker to drive).
  phase = 'setup';
  await go(`${origin}/play/setup.html?picker=input&debug&lanes=${workers}`);
  await until('window.ownFiles && ownFiles.phase().name === "welcome"', 30_000);
  const mpqs = readdirSync(install)
    .filter((name) => /\.mpq$/i.test(name))
    .map((name) => join(install, name));
  // The folder <input> the setup's "Use my own files" opens, handed the install as the player's pick would (Chrome
  // reads its files lazily: nothing but the MPQs is read, and nothing is written there).
  await cdp.send('DOM.enable');
  const { root: doc } = await cdp.send('DOM.getDocument', { depth: 1 });
  const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: doc.nodeId, selector: '#own-files-input' });
  if (!nodeId) throw new Error('setup.html has no folder <input>');
  // A folder <input> takes the folder itself: its files come with their paths under it, as a pick gives them.
  await cdp.send('DOM.setFileInputFiles', { files: [install], nodeId });
  console.log(`  handed over the folder (${mpqs.length ? `${mpqs.length} MPQs` : "D2R's storage"} in it)`);
  const frontAt = Date.now();
  if (!(await until('ownFiles.phase().name === "ready"', 120_000))) fail(`the front end wasn't read (${await setupPhase()})`);
  report.frontEndSeconds = (Date.now() - frontAt) / 1000;
  await sleep(2500);
  await shot('2-setup-found');

  // 3. The extraction.
  phase = 'extracting';
  const started = Date.now();
  await press(cdp, 'Enter');
  let shotTaken = false;
  for (;;) {
    const now = await setupPhase();
    if (now === 'done' || now === 'failed') break;
    if (Date.now() - started > 20 * 60_000) {
      fail('the extraction took over 20 minutes');
      break;
    }
    if (!shotTaken && Date.now() - started > 30_000) {
      await shot('3-setup-extracting');
      shotTaken = true;
    }
    await sleep(2000);
  }
  report.extractSeconds = (Date.now() - started) / 1000 + (report.frontEndSeconds as number);
  const done = await setupPhase();
  await sleep(1500);
  await shot('4-setup-done');
  if (done !== 'done') fail(`the extraction ended ${done}: ${await cdp.evaluate('JSON.stringify(ownFiles.phase())')}`);
  report.status = await cdp.evaluate('ownFiles.importer.status().then((s) => ({ state: s.check.state, bytes: s.bytes, stamp: s.stamp }))');
  report.estimate = await cdp.evaluate('navigator.storage.estimate().then(({ usage, quota }) => ({ usage, quota }))');
  report.persisted = await cdp.evaluate('navigator.storage.persisted()');
  console.log(`  extracted in ${report.extractSeconds} s`, JSON.stringify(report.status).slice(0, 300));
  if (screensOnly) throw Object.assign(new Error('screens only'), { stop: true });

  // 4. Play: the setup's PLAY, the title, then a run.
  phase = 'first run';
  await press(cdp, 'Enter');
  await sleep(6000);
  report.afterPlay = await cdp.evaluate<string>('location.pathname + location.search');
  await shot('5-game-title');
  await playRun('first');

  // 5. The second visit: straight into the game, from the stored files, with no extraction.
  phase = 'second visit';
  const before = requests.length;
  await go(`${origin}/play/`);
  await sleep(6000);
  report.secondVisitLanded = await cdp.evaluate<string>('location.pathname');
  if (report.secondVisitLanded !== '/') fail(`the second visit went to ${report.secondVisitLanded}`);
  await shot('6-second-visit');
  await playRun('second');
  const second = requests.slice(before);
  report.secondVisitLaneRequests = second.filter((r) => r.path.endsWith('/import/lane.js')).length;
  if (report.secondVisitLaneRequests) fail('the second visit started the extraction');

  // 6. A build that extracts one part differently: the stamp's Items fingerprint made old, as a new build's would
  //    leave it. The game sends the player to setup, which extracts that part alone again.
  phase = 'outdated part';
  await cdp.evaluate(`(async () => {
    const root = await navigator.storage.getDirectory();
    const handle = await root.getFileHandle('d2-stamp.json');
    const stamp = JSON.parse(await (await handle.getFile()).text());
    stamp.parts.Items = 'from-an-older-build';
    const out = await handle.createWritable();
    await out.write(JSON.stringify(stamp));
    await out.close();
  })()`);
  await go(`${origin}/play/`);
  await until('location.pathname.endsWith("/setup.html")', 15_000);
  await go(`${origin}/play/setup.html?picker=input&debug&lanes=${workers}`);
  if (!(await until('window.ownFiles && ownFiles.phase().name === "update"', 30_000))) fail(`an outdated part didn't bring setup's update (${await setupPhase()})`);
  await shot('7-setup-update');
  const updateAt = Date.now();
  await press(cdp, 'Enter');
  const { root: updateDoc } = await cdp.send('DOM.getDocument', { depth: 1 });
  const { nodeId: updateInput } = await cdp.send('DOM.querySelector', { nodeId: updateDoc.nodeId, selector: '#own-files-input' });
  await cdp.send('DOM.setFileInputFiles', { files: [install], nodeId: updateInput });
  if (!(await until('ownFiles.phase().name === "done"', 300_000))) fail(`the update didn't finish (${await setupPhase()})`);
  report.updateSeconds = (Date.now() - updateAt) / 1000;
  const updated = await cdp.evaluate<{ state: string; steps: { name: string }[] }>('ownFiles.importer.status().then((s) => ({ state: s.check.state, steps: s.stamp.steps }))');
  report.updatedSteps = updated.steps.map((step) => step.name);
  if (updated.state !== 'ok' || report.updatedSteps.toString() !== 'Items') fail(`the update extracted ${report.updatedSteps} and left ${updated.state}`);
  await shot('8-setup-updated');
  console.log(`  outdated Items extracted again alone in ${report.updateSeconds} s`);
} catch (error) {
  if (!(error as { stop?: boolean }).stop) {
    fail(String((error as Error).stack ?? error));
    await shot('error').catch(() => {});
  }
} finally {
  const toD2 = requests.filter((r) => r.path.startsWith('/d2/'));
  report.requests = requests.length;
  report.requestsToD2 = toD2.length;
  report.requestsToD2Sample = toD2.slice(0, 20);
  report.pageD2Responses = d2Responses.length;
  report.pageD2FromServiceWorker = d2Responses.filter((r) => r.fromServiceWorker).length;
  report.pageD2NotFromServiceWorker = d2Responses.filter((r) => !r.fromServiceWorker).slice(0, 20);
  // A D2R install brings Exocet itself (fonts/exocet.otf, HOR-494), served from the stored files like the rest.
  report.exocetFromOwnFiles = d2Responses.some((r) => r.url.includes("/d2/fonts/exocet.otf") && r.fromServiceWorker && r.status === 200);
  report.consoleErrors = consoleErrors.slice(0, 30);
  report.byPhase = Object.fromEntries([...new Set(requests.map((r) => r.phase))].map((p) => [p, requests.filter((r) => r.phase === p).length]));
  if (toD2.length) fail(`${toD2.length} requests reached the hosted d2/`);
  writeFileSync(join(shots, 'report.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ ...report, requestsToD2Sample: undefined, status: undefined, pageD2NotFromServiceWorker: undefined }, null, 2));
  console.log(`report: ${join(shots, 'report.json')}`);
  await browser.close();
  server.close();
  process.exit(failed ? 1 : 0);
}
