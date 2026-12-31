#!/usr/bin/env node
// Live browser E2E playtest for online run recording and anti-cheat verification.
//
// Boots an isolated local d2-private-server (temp SQLite DB, invariants enforced,
// real D2 data dir, exact replay lock/build), serves the real web client through
// tools/browser/serve.mjs, drives real Chromium with native CDP input only, saves
// runs through the real UI, adjudicates each run with the real replay adjudicator
// (via Bun db-helper), and asserts zero tamper signals / server flags / false flags.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  launchPlaytestBrowser,
  pressKey,
  holdKeys,
  switchToBlankTabAndBack,
  screenshot,
  setIndexedDbSession,
} from './cdp-browser.mjs';
import { pickDataDir, seedOpfsViaPage } from './opfs-seed.mjs';
import { assertCleanRun, evaluateCleanRun } from './assert-run.mjs';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const SERVER_DIR = path.resolve(REPO_ROOT, '../d2-private-server');
const DB_HELPER = path.join(REPO_ROOT, 'tools/browser/playtest/db-helper.ts');
const BUILD_WEB_SCRIPT = path.join(REPO_ROOT, 'tools/browser/lib/build-web.mjs');
const LOCK_PATH = path.join(REPO_ROOT, 'replay.lock.json');
const KNOWN_SCENARIOS = ['standard', 'pause-visibility', 'continue-midrun', 'zero-tick-quit', 'sell-collect'];

const argv = process.argv.slice(2);
const hasFlag = (name) => argv.includes(name);
const arg = (name, fallback) => {
  const i = argv.indexOf(name);
  if (i < 0) return fallback;
  const value = argv[i + 1];
  return value !== undefined && !value.startsWith('--') ? value : fallback;
};

const scenarioArg = arg('--scenarios', 'standard,pause-visibility,continue-midrun');
const scenarios = scenarioArg.split(',').map((s) => s.trim()).filter(Boolean);
if (scenarios.length === 0) throw new Error('no scenarios selected');
for (const s of scenarios) {
  if (!KNOWN_SCENARIOS.includes(s)) throw new Error(`unknown scenario ${JSON.stringify(s)}; expected ${KNOWN_SCENARIOS.join(',')}`);
}

const dataDir = pickDataDir(arg('--data', undefined));
if (!dataDir) throw new Error('no D2 data dir found; pass --data <dir> or set D2_DATA_DIR');
const webPort = Number(arg('--port', '5397'));
const apiPortArg = Number(arg('--api-port', '0'));
const cdpPortArg = Number(arg('--cdp-port', '0'));
const playSeconds = Number(arg('--play-seconds', '35'));
const preferredClass = arg('--class', 'amazon');
const saveFile = arg('--save-file', undefined);
const sellItemId = arg('--sell-item-id', undefined);
const collectItemId = arg('--collect-item-id', undefined);
const profileDir = path.resolve(REPO_ROOT, arg('--profile-dir', 'work/playtest-profile'));
const freshProfile = hasFlag('--fresh-profile');
const headed = hasFlag('--headed');
const keepArtifacts = hasFlag('--keep-artifacts');

if (!Number.isInteger(webPort) || webPort <= 0 || webPort > 65535) throw new Error(`invalid --port ${webPort}`);
if (!Number.isFinite(playSeconds) || playSeconds <= 0) throw new Error(`invalid --play-seconds ${playSeconds}`);

const lock = JSON.parse(fs.readFileSync(LOCK_PATH, 'utf8'));
if (!lock?.build || !lock?.lockId) throw new Error(`replay.lock.json missing build/lockId: ${LOCK_PATH}`);

const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const runDir = path.join(REPO_ROOT, 'work', `playtest-${stamp}`);
fs.mkdirSync(runDir, { recursive: true });
const dbPath = path.join(runDir, 'd2s.db');

const summary = {
  ok: false,
  build: lock.build,
  lockId: lock.lockId,
  dataDir,
  scenarios: [],
  artifactsDir: null,
  durationMs: 0,
};

const resources = { browser: null, procs: [], logs: new Map(), teardownStarted: false, httpServer: null };

function logLine(message) {
  process.stderr.write(`[playtest] ${message}\n`);
}

function pickFreePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

function spawnLogged(label, command, args, options) {
  const proc = spawn(command, args, { ...options, stdio: ['ignore', 'pipe', 'pipe'] });
  const state = { text: '' };
  const append = (chunk) => {
    state.text = (state.text + chunk.toString()).slice(-250000);
  };
  proc.stdout?.on('data', append);
  proc.stderr?.on('data', append);
  resources.procs.push({ label, proc, state });
  resources.logs.set(label, state);
  return proc;
}

async function teardown() {
  if (resources.teardownStarted) return;
  resources.teardownStarted = true;
  if (resources.browser) {
    try {
      await resources.browser.close({ deleteProfile: false });
    } catch {
      // Best effort.
    }
    resources.browser = null;
  }
  for (const { proc } of resources.procs) {
    try {
      if (proc.exitCode === null && proc.signalCode === null) proc.kill('SIGTERM');
    } catch {
      // Already gone.
    }
  }
  await sleep(600);
  for (const { proc } of resources.procs) {
    try {
      if (proc.exitCode === null && proc.signalCode === null) proc.kill('SIGKILL');
    } catch {
      // Already gone.
    }
  }
  if (resources.httpServer) {
    try {
      resources.httpServer.close();
    } catch {
      // Already closed.
    }
    resources.httpServer = null;
  }
}

let signalExiting = false;
const onSignal = (signal) => {
  if (signalExiting) return;
  signalExiting = true;
  logLine(`received ${signal}; tearing down`);
  teardown().finally(() => process.exit(130));
};
process.on('SIGINT', onSignal);
process.on('SIGTERM', onSignal);

function runBun(args, { timeout = 60000, withD2Env = true } = {}) {
  const env = withD2Env ? { ...process.env, D2S_D2_DIR: dataDir } : { ...process.env };
  const result = spawnSync('bun', args, {
    cwd: REPO_ROOT,
    env,
    encoding: 'utf8',
    timeout,
    maxBuffer: 64 * 1024 * 1024,
  });
  if (result.error) throw result.error;
  return result;
}

function dbHelper(args, { timeout = 60000 } = {}) {
  const result = runBun([DB_HELPER, ...args], { timeout });
  const stdout = (result.stdout ?? '').trim();
  if (result.status !== 0) {
    throw new Error(`db-helper ${args[0]} failed (${result.status}): ${(result.stderr ?? '').trim() || stdout.slice(0, 1000)}`);
  }
  let parsed;
  try {
    parsed = JSON.parse(stdout);
  } catch (err) {
    throw new Error(`db-helper ${args[0]} returned non-JSON: ${stdout.slice(0, 1000)} (${err?.message ?? err})`);
  }
  if (!parsed?.ok) throw new Error(`db-helper ${args[0]} reported failure: ${stdout.slice(0, 1000)}`);
  return parsed;
}

async function setPreferredHero(cdp, cls = 'amazon') {
  // If a player had last picked Amazon, the stored class choice is this preference key.
  // Online and offline keys are both set before the game loads.
  return await cdp.evaluate(`(() => {
    try {
      localStorage.setItem('d2-survivors/online/class/v1', ${JSON.stringify(cls)});
      localStorage.setItem('d2-survivors/class/v1', ${JSON.stringify(cls)});
      return true;
    } catch {
      return false;
    }
  })()`);
}

const STATIC_MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.wasm': 'application/wasm',
  '.txt': 'text/plain; charset=utf-8',
  '.yml': 'text/yaml; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
};

function startStaticServer(rootDir, port) {
  const root = path.resolve(rootDir);
  const server = http.createServer((req, res) => {
    try {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.writeHead(405, { 'content-type': 'text/plain; charset=utf-8' });
        res.end('method not allowed');
        return;
      }
      const url = new URL(req.url, 'http://127.0.0.1');
      let rel = decodeURIComponent(url.pathname);
      if (rel === '/') rel = '/play/';
      if (rel.endsWith('/')) rel += 'index.html';
      const filePath = path.resolve(root, `.${rel}`);
      if (filePath !== root && !filePath.startsWith(root + path.sep)) {
        res.writeHead(403, { 'content-type': 'text/plain; charset=utf-8' });
        res.end('forbidden');
        return;
      }
      let stat;
      try {
        stat = fs.statSync(filePath);
      } catch {
        stat = null;
      }
      if (!stat || !stat.isFile()) {
        res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
        res.end('not found');
        return;
      }
      const headers = {
        'content-type': STATIC_MIME[path.extname(filePath).toLowerCase()] ?? 'application/octet-stream',
        'cache-control': 'no-store',
      };
      const range = req.headers.range;
      if (typeof range === 'string' && /^bytes=\d*-\d*$/.test(range)) {
        const [fromRaw, toRaw] = range.slice(6).split('-');
        let start = fromRaw === '' ? NaN : Number(fromRaw);
        let end = toRaw === '' ? stat.size - 1 : Number(toRaw);
        if (Number.isNaN(start)) {
          start = Math.max(0, stat.size - end);
          end = stat.size - 1;
        }
        start = Math.max(0, Math.min(start, stat.size - 1));
        end = Math.max(start, Math.min(end, stat.size - 1));
        headers['content-range'] = `bytes ${start}-${end}/${stat.size}`;
        headers['accept-ranges'] = 'bytes';
        headers['content-length'] = end - start + 1;
        res.writeHead(206, headers);
        if (req.method === 'HEAD') res.end();
        else fs.createReadStream(filePath, { start, end }).pipe(res);
        return;
      }
      headers['accept-ranges'] = 'bytes';
      headers['content-length'] = stat.size;
      res.writeHead(200, headers);
      if (req.method === 'HEAD') res.end();
      else fs.createReadStream(filePath).pipe(res);
    } catch (err) {
      res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' });
      res.end(String(err?.message ?? err));
    }
  });
  resources.httpServer = server;
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => resolve(server));
  });
}

function buildSourceClient({ runDir, apiBase, build }) {
  const distDir = path.join(runDir, 'vite-web');
  const siteDir = path.join(runDir, 'site');
  const viteBin = path.join(REPO_ROOT, 'node_modules/.bin/vite');
  const viteCmd = fs.existsSync(viteBin) ? viteBin : 'npx';
  const viteArgs = fs.existsSync(viteBin) ? ['build', '--outDir', distDir] : ['vite', 'build', '--outDir', distDir];
  const viteRun = spawnSync(viteCmd, viteArgs, {
    cwd: REPO_ROOT,
    encoding: 'utf8',
    timeout: 180000,
    maxBuffer: 32 * 1024 * 1024,
  });
  if (viteRun.error) throw viteRun.error;
  if (viteRun.status !== 0) {
    throw new Error(`vite build failed (${viteRun.status}): ${(viteRun.stderr || viteRun.stdout || '').slice(-2000)}`);
  }
  const buildRun = spawnSync(
    process.execPath,
    [BUILD_WEB_SCRIPT, '--from-source', '--input', distDir, '--output', siteDir, '--api-base', apiBase, '--build', build],
    {
      cwd: REPO_ROOT,
      encoding: 'utf8',
      timeout: 120000,
      maxBuffer: 32 * 1024 * 1024,
    },
  );
  if (buildRun.error) throw buildRun.error;
  if (buildRun.status !== 0) {
    throw new Error(`build-web --from-source failed (${buildRun.status}): ${(buildRun.stderr || buildRun.stdout || '').slice(-2000)}`);
  }
  return siteDir;
}

async function waitForHttp(url, proc, label, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  let lastError = null;
  while (Date.now() < deadline) {
    if (proc.exitCode !== null) {
      throw new Error(`${label} exited early (${proc.exitCode}): ${(resources.logs.get(label)?.text ?? '').slice(-1500)}`);
    }
    try {
      const res = await fetch(url);
      if (res.ok) return res;
      lastError = new Error(`HTTP ${res.status}`);
    } catch (err) {
      lastError = err;
    }
    await sleep(150);
  }
  throw new Error(`timed out waiting for ${url} (${label}): ${lastError?.message ?? 'no answer'}; log: ${(resources.logs.get(label)?.text ?? '').slice(-1500)}`);
}

async function probe(cdp) {
  return await cdp.evaluate(`(() => {
    const byId = (id) => document.getElementById(id);
    const body = document.body;
    let sessionOnline = null;
    try { sessionOnline = sessionStorage.getItem('d2s:online'); } catch {}
    const fe = byId('frontend');
    const wp = byId('waypoint');
    const lu = byId('level-up');
    const ch = byId('character');
    const paused = byId('paused');
    const gameOver = byId('game-over');
    const field = document.querySelector('.online-field');
    return {
      path: location.pathname,
      readyState: document.readyState,
      bodyClass: body ? body.className : '',
      frontendOpen: !!fe && !fe.classList.contains('hidden'),
      onlineField: !!field,
      wpOpen: !!wp && !wp.classList.contains('hidden'),
      levelUpOpen: !!lu && !lu.classList.contains('hidden'),
      charOpen: !!ch && !ch.classList.contains('hidden'),
      charMerc: !!ch && ch.classList.contains('merc'),
      pauseDomOpen: !!paused && !paused.classList.contains('hidden'),
      gameOverOpen: !!gameOver && !gameOver.classList.contains('hidden'),
      inCamp: !!body && body.classList.contains('in-camp'),
      noRun: !!body && body.classList.contains('no-run'),
      hidden: document.hidden,
      visibility: document.visibilityState,
      sessionOnline,
      swController: !!(navigator.serviceWorker && navigator.serviceWorker.controller),
      plainFallback: !!byId('own-files-plain'),
      canvasCount: document.querySelectorAll('canvas').length,
    };
  })()`);
}

async function safeProbe(cdp) {
  try {
    return await probe(cdp);
  } catch {
    return null;
  }
}

async function waitUntilProbe(cdp, predicate, timeoutMs, label, intervalMs = 150) {
  const deadline = Date.now() + timeoutMs;
  let last = null;
  while (Date.now() < deadline) {
    last = await safeProbe(cdp);
    if (last && predicate(last)) return last;
    await sleep(intervalMs);
  }
  throw new Error(`timeout waiting for ${label}; state=${JSON.stringify(last)}`);
}

async function clickClient(cdp, x, y, { modifiers = 0 } = {}) {
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'left', buttons: 0, clickCount: 0, modifiers });
  await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1, modifiers });
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1, modifiers });
}

async function boundingRect(cdp, selector) {
  return await cdp.evaluate(`(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) return null;
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return null;
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, left: r.left, top: r.top, width: r.width, height: r.height };
  })()`);
}

async function clickElement(cdp, selector, opts = {}) {
  const rect = await boundingRect(cdp, selector);
  if (!rect) throw new Error(`no visible element for ${selector}`);
  await clickClient(cdp, rect.x, rect.y, opts);
  return rect;
}

async function gameCanvasRect(cdp) {
  return await cdp.evaluate(`(() => {
    let best = null;
    for (const el of document.querySelectorAll('canvas')) {
      const r = el.getBoundingClientRect();
      if (!(r.width > 0) || !(r.height > 0)) continue;
      const st = getComputedStyle(el);
      if (st.display === 'none' || st.visibility === 'hidden') continue;
      const area = r.width * r.height;
      if (!best || area > best.area) best = { left: r.left, top: r.top, width: r.width, height: r.height, area };
    }
    return best;
  })()`);
}

async function clickGameCanvasD2(cdp, d2X, d2Y) {
  const rect = await gameCanvasRect(cdp);
  if (!rect) throw new Error('no visible game canvas');
  const x = rect.left + (d2X / 800) * rect.width;
  const y = rect.top + (d2Y / 600) * rect.height;
  await clickClient(cdp, x, y);
  return { x, y, rect };
}

async function waypointRows(cdp) {
  return await cdp.evaluate(`(() => {
    const panel = document.getElementById('waypoint-panel');
    if (!panel) return [];
    return Array.from(panel.querySelectorAll('.wp-row')).map((el, i) => {
      const r = el.getBoundingClientRect();
      return {
        i,
        label: el.getAttribute('aria-label') || el.textContent || '',
        disabled: !!el.disabled,
        x: r.left + r.width / 2,
        y: r.top + r.height / 2,
        w: r.width,
        h: r.height,
      };
    });
  })()`);
}

const DIRECTIONS = [
  ['ArrowRight'],
  ['ArrowDown', 'ArrowRight'],
  ['ArrowDown'],
  ['ArrowLeft'],
  ['ArrowUp'],
];

let dirCursor = 0;
let lastDigitAt = 0;

async function pickCardsIfOpen(cdp) {
  let picks = 0;
  for (let guard = 0; guard < 24; guard++) {
    const p = await safeProbe(cdp);
    if (!p || !p.levelUpOpen) return picks;
    // Card grace is 1200 ms and pauses under 1500 ms count as micro pauses; wait past both.
    await sleep(1650);
    await pressKey(cdp, 'Digit1');
    await sleep(180);
    const after = await safeProbe(cdp);
    if (after && !after.levelUpOpen) return picks + 1;
    await sleep(250);
    await pressKey(cdp, 'Digit1');
    await sleep(150);
    const retry = await safeProbe(cdp);
    if (retry && !retry.levelUpOpen) picks += 1;
  }
  return picks;
}

async function playChunk(cdp, seconds) {
  const endAt = Date.now() + seconds * 1000;
  const stats = { moves: 0, cardPicks: 0, ended: false };
  while (Date.now() < endAt) {
    const p = await safeProbe(cdp);
    if (!p) {
      await sleep(150);
      continue;
    }
    if (p.levelUpOpen) {
      stats.cardPicks += await pickCardsIfOpen(cdp);
      continue;
    }
    if (p.frontendOpen || p.gameOverOpen) {
      stats.ended = true;
      return stats;
    }
    const dir = DIRECTIONS[dirCursor % DIRECTIONS.length];
    dirCursor += 1;
    await holdKeys(cdp, dir, 620);
    stats.moves += 1;
    if (Date.now() - lastDigitAt >= 4000) {
      const q = await safeProbe(cdp);
      if (q && q.levelUpOpen) stats.cardPicks += await pickCardsIfOpen(cdp);
      else await pressKey(cdp, 'Digit1');
      lastDigitAt = Date.now();
    }
  }
  return stats;
}

function inspectAccount(accountId, runId) {
  const args = ['inspect', '--db', dbPath, '--account', accountId];
  if (runId) args.push('--run', runId);
  return dbHelper(args, { timeout: 30000 });
}

function saveSummary(accountId) {
  return dbHelper(['save-summary', '--db', dbPath, '--account', accountId, '--mode', 'softcore'], { timeout: 30000 });
}

async function waitForCollectPersisted(accountId, before, itemId, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  let last = null;
  while (Date.now() < deadline) {
    try {
      last = saveSummary(accountId);
    } catch {
      last = null;
    }
    if (last && last.exists && last.version > before.version) {
      const inInventory = (last.inventoryByClass?.barbarian ?? []).includes(itemId);
      const inUniques = last.uniques.includes(itemId);
      if (inInventory || !inUniques) {
        throw new Error(`collect persisted (save version ${last.version}) but item ${itemId} is inInventory=${inInventory} inUniques=${inUniques}`);
      }
      return {
        versionBefore: before.version,
        versionAfter: last.version,
        saveRevAfter: last.saveRev,
        inInventory,
        inUniques,
        gold: last.gold,
      };
    }
    await sleep(250);
  }
  throw new Error(`collect action was not persisted within ${timeoutMs}ms (save version stayed ${last?.version ?? before.version})`);
}

function getRunRow(accountId, runId) {
  const data = inspectAccount(accountId, runId);
  const run = (data.runs ?? []).find((r) => r.id === runId) ?? null;
  return { data, run };
}

async function waitForNewRun(accountId, existingIds, timeoutMs = 25000) {
  const deadline = Date.now() + timeoutMs;
  let lastErr = null;
  while (Date.now() < deadline) {
    try {
      const data = inspectAccount(accountId);
      const fresh = (data.runs ?? []).filter((r) => !existingIds.has(r.id));
      if (fresh.length) return fresh[0];
    } catch (err) {
      lastErr = err;
    }
    await sleep(250);
  }
  throw new Error(`no new run row appeared within ${timeoutMs}ms (last error: ${lastErr?.message ?? 'none'})`);
}

async function waitForPlayingUi(cdp, timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs;
  let stableSince = null;
  let last = null;
  while (Date.now() < deadline) {
    last = await safeProbe(cdp);
    const ok = last && !last.noRun && !last.inCamp && !last.frontendOpen && !last.wpOpen && last.path === '/play/';
    if (ok) {
      if (stableSince === null) stableSince = Date.now();
      // The loading screen appears after the camp panel hides; require the playing state to hold past that transition.
      if (Date.now() - stableSince >= 1500) return last;
    } else {
      stableSince = null;
    }
    await sleep(120);
  }
  throw new Error(`timeout waiting for run playing state; state=${JSON.stringify(last)}`);
}

async function waitForCampUi(cdp, timeoutMs = 30000) {
  await waitUntilProbe(
    cdp,
    (p) => p.inCamp && !p.frontendOpen && !p.wpOpen && p.path === '/play/' && p.readyState === 'complete',
    timeoutMs,
    'online camp ready',
  );
  await sleep(500);
}

async function openWaypoint(cdp) {
  const before = await safeProbe(cdp);
  if (before?.wpOpen) return;
  // Hero arrives 7 subtiles (112 world units) directly below the waypoint on screen.
  try {
    await clickGameCanvasD2(cdp, 400, 188);
  } catch {
    // Fall through to walking.
  }
  let opened = await waitUntilProbe(cdp, (p) => p.wpOpen, 3500, 'waypoint panel after click', 150).catch(() => null);
  if (opened) return;
  // Fallback: walk straight up-screen over the waypoint.
  for (let i = 0; i < 12; i += 1) {
    await holdKeys(cdp, ['ArrowUp'], 180);
    await sleep(120);
    const p = await safeProbe(cdp);
    if (p?.wpOpen) return;
  }
  // Last resort: click a few vertical offsets around the waypoint center.
  for (const dy of [176, 200, 164, 212]) {
    await clickGameCanvasD2(cdp, 400, dy);
    const p = await waitUntilProbe(cdp, (x) => x.wpOpen, 600, 'waypoint panel retry', 100).catch(() => null);
    if (p) return;
  }
  throw new Error(`waypoint panel did not open; state=${JSON.stringify(await safeProbe(cdp))}`);
}

async function chooseWaypointRow(cdp, preferredPrefix, fallbackPrefix = null) {
  let prefix = preferredPrefix;
  let rows = await waypointRows(cdp);
  let row = rows.find((r) => r.label.toLowerCase().startsWith(prefix.toLowerCase()) && !r.disabled);
  if (!row && fallbackPrefix) {
    prefix = fallbackPrefix;
    row = rows.find((r) => r.label.toLowerCase().startsWith(prefix.toLowerCase()) && !r.disabled);
  }
  if (!row) {
    throw new Error(`waypoint row ${preferredPrefix} not found; rows=${JSON.stringify(rows)}`);
  }
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const cur = await waypointRows(cdp);
    const target = cur.find((r) => r.label.toLowerCase().startsWith(prefix.toLowerCase()) && !r.disabled);
    if (!target) break;
    await clickClient(cdp, target.x, target.y);
    await sleep(400);
    const p = await safeProbe(cdp);
    if (!p || !p.wpOpen) return { usedPrefix: prefix, rows: cur };
  }
  const still = await safeProbe(cdp);
  if (still?.wpOpen) {
    throw new Error(`waypoint row click did not activate ${prefix}; rows=${JSON.stringify(await waypointRows(cdp))}`);
  }
  return { usedPrefix: prefix };
}

async function startScenarioRun({ mode, accountId }) {
  const before = inspectAccount(accountId);
  const existingIds = new Set((before.runs ?? []).map((r) => r.id));
  await openWaypoint(globalThis.__pageCdp);
  const cdp = globalThis.__pageCdp;
  const choice = await chooseWaypointRow(cdp, mode === 'continue' ? 'Continue' : 'Normal', mode === 'continue' ? 'Normal' : null);
  const run = await waitForNewRun(accountId, existingIds, 25000);
  await waitForPlayingUi(cdp, 30000);
  return { run, choice };
}

async function runEscapePause(cdp, ms) {
  await pickCardsIfOpen(cdp);
  await pressKey(cdp, 'Escape');
  await waitUntilProbe(cdp, (p) => p.frontendOpen, 3000, 'Esc pause menu');
  await sleep(ms);
  await pressKey(cdp, 'Escape');
  await waitUntilProbe(cdp, (p) => !p.frontendOpen && !p.inCamp, 4000, 'Esc resume');
  await sleep(350);
}

async function runTabSwitch(browserCdp, pageTargetId, cdp, ms) {
  await pickCardsIfOpen(cdp);
  await switchToBlankTabAndBack(browserCdp, pageTargetId, ms);
  await sleep(350);
  const p = await safeProbe(cdp);
  if (p?.hidden) await waitUntilProbe(cdp, (x) => !x.hidden, 4000, 'page visible after tab switch');
  const after = await safeProbe(cdp);
  // Game.pause() fires on visibilitychange hidden; returning to the tab leaves the Esc menu up.
  if (after?.frontendOpen) {
    await pressKey(cdp, 'Escape');
    await waitUntilProbe(cdp, (x) => !x.frontendOpen, 4000, 'resume after tab switch');
    await sleep(300);
  }
}

async function hasStashCollect(cdp) {
  try {
    return await cdp.evaluate(`(() => {
      const button = document.querySelector('#character .stash-collect');
      if (!button) return false;
      const r = button.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    })()`);
  } catch {
    return false;
  }
}

async function campScene(cdp) {
  // Read-only: where the hero and camp stash are on the screen (the page is opened with ?smoke on localhost, which
  // exposes window.game for inspection without changing anything the game plays).
  return await cdp.evaluate(`(() => {
    const g = window.game;
    if (!g || g.state !== 'camp' || !g.camp?.view?.stash || !g.world?.player) return null;
    const rect = g.app.canvas.getBoundingClientRect();
    const sw = g.app.screen.width;
    const sh = g.app.screen.height;
    const kx = rect.width / sw;
    const ky = rect.height / sh;
    const sx = (x) => rect.left + (g.layer.position.x + x * g.scale) * kx;
    const sy = (y) => rect.top + (g.layer.position.y + y * g.scale) * ky;
    const hero = g.world.player;
    const stash = g.camp.view.stash;
    return {
      rect: { left: rect.left, top: rect.top, width: rect.width, height: rect.height },
      hero: { x: hero.x, y: hero.y },
      stash: { x: stash.x, y: stash.y },
      stashScreen: { x: sx(stash.x), y: sy(stash.y - 20) },
      scale: g.scale * kx,
      toScreen: null,
    };
  })()`);
}

async function worldToClient(cdp, x, y) {
  return await cdp.evaluate(`(() => {
    const g = window.game;
    if (!g) return null;
    const rect = g.app.canvas.getBoundingClientRect();
    const kx = rect.width / g.app.screen.width;
    const ky = rect.height / g.app.screen.height;
    return { x: rect.left + (g.layer.position.x + ${Number(x)} * g.scale) * kx, y: rect.top + (g.layer.position.y + ${Number(y)} * g.scale) * ky };
  })()`);
}

async function openCampStashAndCollect(cdp) {
  // Walk toward the stash chest with native clicks on visible ground, using read-only scene coordinates, then click the
  // chest itself once it is on screen.
  let opened = false;
  for (let i = 0; i < 14 && !opened; i += 1) {
    const scene = await campScene(cdp);
    if (!scene) throw new Error('page is not in the camp with a stash');
    const { rect, hero, stash, stashScreen } = scene;
    const margin = 70;
    const inView = stashScreen.x > rect.left + margin && stashScreen.x < rect.left + rect.width - margin
      && stashScreen.y > rect.top + margin && stashScreen.y < rect.top + rect.height - margin;
    const dist = Math.hypot(stash.x - hero.x, stash.y - hero.y);
    if (inView && dist < 900) {
      await clickClient(cdp, stashScreen.x, stashScreen.y);
      await sleep(800);
      if (await hasStashCollect(cdp)) {
        opened = true;
        break;
      }
    }
    // Step toward the stash along the line from hero to it, at a screen point that stays clear of the HUD edges.
    const step = Math.min(dist > 0 ? dist : 1, 360);
    const ux = dist > 0 ? (stash.x - hero.x) / dist : -1;
    const uy = dist > 0 ? (stash.y - hero.y) / dist : 0;
    let tx = hero.x + ux * step;
    let ty = hero.y + uy * step;
    let screen = await worldToClient(cdp, tx, ty);
    if (!screen || screen.x < rect.left + margin || screen.x > rect.left + rect.width - margin
        || screen.y < rect.top + margin || screen.y > rect.top + rect.height - margin) {
      const half = step / 2;
      tx = hero.x + ux * half;
      ty = hero.y + uy * half;
      screen = await worldToClient(cdp, tx, ty);
    }
    if (!screen) throw new Error('could not map a camp ground point to the screen');
    const cx = Math.max(rect.left + 40, Math.min(rect.left + rect.width - 40, screen.x));
    const cy = Math.max(rect.top + 90, Math.min(rect.top + rect.height - 130, screen.y));
    await clickClient(cdp, cx, cy);
    await sleep(1000);
    if (await hasStashCollect(cdp)) {
      opened = true;
      break;
    }
  }
  if (!opened) throw new Error('stash did not open while walking to the camp chest');
  await sleep(400);
  const before = collectItemId
    ? await cdp.evaluate(`!!document.querySelector(${JSON.stringify(`#inventory .item[data-item="${collectItemId}"]`)})`)
    : null;
  const rect = await boundingRect(cdp, '#character .stash-collect');
  if (!rect) throw new Error('collect button is not visible');
  await clickClient(cdp, rect.x, rect.y);
  await sleep(900);
  const after = collectItemId
    ? await cdp.evaluate(`!!document.querySelector(${JSON.stringify(`#inventory .item[data-item="${collectItemId}"]`)})`)
    : null;
  return { clicked: true, itemBefore: before, itemAfter: after };
}

async function sellItemInRun(cdp, itemId) {
  await pickCardsIfOpen(cdp);
  await pressKey(cdp, 'KeyC');
  await waitUntilProbe(cdp, (p) => p.charOpen, 3000, 'character panel for selling');
  await sleep(300);
  const selector = `#inventory .item[data-item="${itemId}"]`;
  let tile = await boundingRect(cdp, selector);
  for (let i = 0; i < 10 && !tile; i += 1) {
    await sleep(150);
    tile = await boundingRect(cdp, selector);
  }
  if (!tile) throw new Error(`sell item ${itemId} is not in the inventory panel`);
  await clickClient(cdp, tile.x, tile.y, { modifiers: 8 });
  await sleep(600);
  const still = await boundingRect(cdp, selector);
  await pressKey(cdp, 'Escape');
  await waitUntilProbe(cdp, (p) => !p.charOpen, 3000, 'character panel closed after selling');
  await sleep(300);
  return { sold: !still, itemId };
}

async function saveAndExit(cdp) {
  await pickCardsIfOpen(cdp);
  await sleep(200);
  await pressKey(cdp, 'Escape');
  await waitUntilProbe(cdp, (p) => p.frontendOpen, 3000, 'Esc pause menu before save and exit');
  await sleep(320);
  await pressKey(cdp, 'ArrowUp');
  await sleep(180);
  await pressKey(cdp, 'Enter');
  await sleep(500);
  // Confirmation popup: stones are RETURN TO GAME then SAVE AND EXIT/EXIT ANYWAY.
  await pressKey(cdp, 'ArrowDown');
  await sleep(140);
  await pressKey(cdp, 'ArrowDown');
  await sleep(140);
  await pressKey(cdp, 'Enter');
  await sleep(400);
}

async function waitForRunEnded(accountId, runId, timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs;
  let last = null;
  while (Date.now() < deadline) {
    const { run } = getRunRow(accountId, runId);
    last = run;
    if (run && run.status === 'ended') return run;
    await sleep(300);
  }
  throw new Error(`run ${runId} did not end; last=${JSON.stringify(last)}`);
}

async function waitForEpochs(cdp, accountId, runId, { minEpochs = 3, minTicks = 600, timeoutMs = 20000 } = {}) {
  const deadline = Date.now() + timeoutMs;
  let last = null;
  while (Date.now() < deadline) {
    try {
      const data = inspectAccount(accountId, runId);
      const run = (data.runs ?? []).find((r) => r.id === runId);
      const epochs = data.epochsByRun?.[runId] ?? [];
      last = { status: run?.status, ticks: run?.ticks, epochs: epochs.length };
      if (run?.status === 'ended') return last;
      if (epochs.length >= minEpochs && Number(run?.ticks ?? 0) >= minTicks) return last;
    } catch (err) {
      last = { error: String(err?.message ?? err) };
    }
    // Keep playing gently while waiting for the next batch to report epochs.
    const p = await safeProbe(cdp);
    if (p?.levelUpOpen) await pickCardsIfOpen(cdp);
    else {
      const dir = DIRECTIONS[dirCursor % DIRECTIONS.length];
      dirCursor += 1;
      await holdKeys(cdp, dir, 500);
    }
  }
  return last;
}

function buildExpectations(scenario, previous) {
  if (scenario === 'zero-tick-quit') {
    return {
      scenario: 'zero-tick-quit',
      allowedEndReasons: ['quit', 'left'],
      minTicks: 0,
      minEpochs: 0,
      requireVerdictPass: false,
      requireLineageVerified: false,
      allowZeroTicks: true,
    };
  }
  const base = {
    scenario,
    minEpochs: 3,
    minTicks: 600,
    requireVerdictPass: true,
    requireLineageVerified: true,
  };
  if (scenario === 'pause-visibility') {
    return {
      ...base,
      requireServerPauseMs: true,
      requireVerifiedStopMs: true,
      ...(previous ? { expectedParentRunId: previous.runId, expectedSeq: previous.seq + 1 } : {}),
    };
  }
  if (scenario === 'continue-midrun') {
    return {
      ...base,
      ...(previous ? { expectedParentRunId: previous.runId, expectedSeq: previous.seq + 1 } : {}),
    };
  }
  return base;
}

async function runScenario({ scenario, accountId, browserCdp, pageCdp, pageTargetId, previous }) {
  const result = {
    scenario,
    ok: false,
    runId: null,
    ticks: 0,
    epochs: 0,
    measuredHz: null,
    serverPauseMs: null,
    verifiedStopMs: null,
    tamperSignals: null,
    serverFlags: null,
    rankedEligible: null,
    forceServerVerify: null,
    softFlagScore: null,
    verdictOutcome: null,
    failures: [],
    details: {},
    consoleErrors: [],
    uncaughtErrors: [],
  };
  let adjudicateRaw = null;
  let inspectRaw = null;
  try {
    const started = await startScenarioRun({
      mode: scenario === 'continue-midrun' ? 'continue' : 'new',
      accountId,
    });
    const runId = started.run.id;
    result.runId = runId;
    result.details.waypointChoice = started.choice;
    result.details.startedKind = started.run.kind;
    logLine(`scenario ${scenario}: run ${runId} started (kind=${started.run.kind})`);

    let earlyEnd = false;
    if (scenario === 'sell-collect') {
      const first = await playChunk(pageCdp, Math.min(8, Math.max(4, playSeconds * 0.25)));
      let sold = null;
      if (!first.ended) {
        if (!sellItemId) throw new Error('sell-collect scenario needs --sell-item-id <item-id>');
        sold = await sellItemInRun(pageCdp, sellItemId);
        result.details.sold = sold;
      }
      const second = await playChunk(pageCdp, Math.max(10, playSeconds - Math.min(8, Math.max(4, playSeconds * 0.25))));
      result.details.play = { first, second };
      earlyEnd = first.ended || second.ended;
    } else if (scenario === 'standard') {
      const chunk = await playChunk(pageCdp, playSeconds);
      result.details.play = chunk;
      earlyEnd = chunk.ended;
    } else if (scenario === 'pause-visibility') {
      const first = Math.min(12, Math.max(4, Math.round(playSeconds * 0.34)));
      const second = first;
      const third = Math.max(15, playSeconds - first - second);
      const c1 = await playChunk(pageCdp, first);
      await runEscapePause(pageCdp, 3500);
      const c2 = await playChunk(pageCdp, second);
      await runTabSwitch(browserCdp, pageTargetId, pageCdp, 3500);
      const c3 = await playChunk(pageCdp, third);
      result.details.play = { first: c1, second: c2, third: c3 };
      earlyEnd = c1.ended || c2.ended || c3.ended;
    } else if (scenario === 'continue-midrun') {
      const first = 12;
      const second = 8;
      const third = Math.max(18, playSeconds - first - second);
      const c1 = await playChunk(pageCdp, first);
      await pickCardsIfOpen(pageCdp);
      await pressKey(pageCdp, 'KeyC');
      const cOpen = await waitUntilProbe(pageCdp, (p) => p.charOpen, 2500, 'character panel open').catch(() => null);
      await sleep(800);
      await pressKey(pageCdp, 'Escape');
      const cClosed = await waitUntilProbe(pageCdp, (p) => !p.charOpen, 2500, 'character panel closed').catch(() => null);
      const c2 = await playChunk(pageCdp, second);
      await pickCardsIfOpen(pageCdp);
      await pressKey(pageCdp, 'KeyO');
      const oOpen = await waitUntilProbe(pageCdp, (p) => p.charOpen && p.charMerc, 2500, 'mercenary panel open').catch(() => null);
      // KeyO is a no-op without a hired mercenary; Escape with no panel open toggles the pause menu.
      if (oOpen) {
        await sleep(800);
        await pressKey(pageCdp, 'Escape');
      }
      const oClosed = await waitUntilProbe(pageCdp, (p) => !p.charOpen, 2500, 'mercenary panel closed').catch(() => null);
      const c3 = await playChunk(pageCdp, third);
      result.details.panels = {
        characterOpened: !!cOpen,
        characterClosed: !!cClosed,
        mercenaryOpened: !!oOpen,
        mercenaryClosed: !!oClosed,
      };
      result.details.play = { first: c1, second: c2, third: c3 };
      earlyEnd = c1.ended || c2.ended || c3.ended;
    } else if (scenario === 'zero-tick-quit') {
      const beforeQuit = getRunRow(accountId, runId).run;
      result.details.zeroTickQuit = {
        beforeQuit: beforeQuit ? { status: beforeQuit.status, ticks: beforeQuit.ticks } : null,
      };
      // Clear the starting level-up cards first: the run clock is stopped under
      // them, and pressing Escape on that screen never opens the pause menu.
      const cardsUp = await waitUntilProbe(
        pageCdp,
        (p) => p.levelUpOpen,
        3000,
        'starting level-up cards',
      ).catch(() => null);
      result.details.zeroTickQuit.startingCards = !!cardsUp;
      await pickCardsIfOpen(pageCdp);
      await saveAndExit(pageCdp);
      await waitForRunEnded(accountId, runId, 20000);
      await waitForCampUi(pageCdp, 30000);
      await sleep(400);
      result.details.zeroTickQuit.ended = true;
      earlyEnd = true;
    }

    const preEnd = getRunRow(accountId, runId).run;
    if (preEnd && preEnd.status === 'ended') {
      earlyEnd = true;
    }
    if (!earlyEnd) {
      const progress = await waitForEpochs(pageCdp, accountId, runId, { minEpochs: 3, minTicks: 600, timeoutMs: 20000 });
      result.details.epochProgress = progress;
      const cur = getRunRow(accountId, runId).run;
      if (cur && cur.status !== 'ended') {
        await saveAndExit(pageCdp);
        await waitForRunEnded(accountId, runId, 20000);
        await waitForCampUi(pageCdp, 30000);
        await sleep(1000);
      }
    } else {
      result.details.earlyEndProbe = await safeProbe(pageCdp);
      try {
        await screenshot(pageCdp, path.join(runDir, `${scenario}-early-end.png`));
      } catch {
        // Best effort.
      }
      await waitForRunEnded(accountId, runId, 20000).catch(() => {});
    }

    if (scenario === 'sell-collect') {
      await waitForCampUi(pageCdp, 30000);
      await sleep(500);
      if (!collectItemId) throw new Error('sell-collect scenario needs --collect-item-id <item-id>');
      const saveBeforeCollect = saveSummary(accountId);
      result.details.collect = await openCampStashAndCollect(pageCdp);
      result.details.stashOpened = true;
      result.details.collectPersisted = await waitForCollectPersisted(accountId, saveBeforeCollect, collectItemId);
      await screenshot(pageCdp, path.join(runDir, `${scenario}-after-collect.png`)).catch(() => {});
    }

    // Real replay adjudication via Bun against the temp DB.
    adjudicateRaw = dbHelper(['adjudicate', '--db', dbPath, '--run', runId], { timeout: 240000 });
    inspectRaw = inspectAccount(accountId, runId);
    const epochs = inspectRaw.epochsByRun?.[runId] ?? [];
    const acts = inspectRaw.actsByRun?.[runId] ?? [];
    const errors = resources.browser ? resources.browser.getErrors() : { uncaughtErrors: [], consoleErrors: [] };
    const expectations = buildExpectations(scenario, previous);
    const apiLog = adjudicateRaw.auditLog ?? [];
    const adjudication = adjudicateRaw.result && typeof adjudicateRaw.result === 'object'
      ? { ...adjudicateRaw.result, details_json: adjudicateRaw.adjudicationRow?.details_json ?? null }
      : adjudicateRaw.result;
    const snapshot = {
      run: adjudicateRaw.run,
      epochs,
      acts,
      accountSignals: adjudicateRaw.accountSignals ?? inspectRaw.accountSignals ?? null,
      account: inspectRaw.account ?? null,
      adjudication,
      auditLog: apiLog,
      consoleErrors: errors.consoleErrors,
      uncaughtErrors: errors.uncaughtErrors,
    };
    const verdict = evaluateCleanRun(snapshot, expectations);
    if (verdict.ok) assertCleanRun(snapshot, expectations);
    if (!verdict.ok) {
      try {
        await screenshot(pageCdp, path.join(runDir, `${scenario}-failure.png`));
      } catch {
        // Best effort.
      }
    }
    const run = adjudicateRaw.run ?? {};
    result.ok = verdict.ok;
    result.failures = verdict.failures;
    result.metrics = verdict.metrics;
    result.ticks = verdict.metrics.ticks;
    result.epochs = verdict.metrics.epochs;
    result.measuredHz = verdict.metrics.measuredHz;
    result.serverPauseMs = verdict.metrics.serverPauseMs;
    result.verifiedStopMs = verdict.metrics.verifiedStopMs;
    result.tamperSignals = verdict.metrics.tamperSignals;
    result.serverFlags = verdict.metrics.serverFlags;
    result.rankedEligible = verdict.metrics.rankedEligible;
    result.forceServerVerify = verdict.metrics.forceServerVerify;
    result.lineageVerified = verdict.metrics.lineageVerified;
    result.accountStanding = verdict.metrics.accountStanding;
    result.confirmedCheats = verdict.metrics.confirmedCheats;
    result.softFlagScore = verdict.metrics.softFlagScore;
    result.verdictOutcome = verdict.metrics.verdictOutcome;
    result.endReason = verdict.metrics.endReason;
    result.parentRunId = run.parent_run_id ?? null;
    result.seq = run.seq ?? null;
    result.kind = run.kind ?? null;
    result.consoleErrors = errors.consoleErrors;
    result.uncaughtErrors = errors.uncaughtErrors;
    result.adjudicationResult = adjudicateRaw.result?.result ?? null;
    result.details.actionsCount = (inspectRaw.actionsByRun?.[runId] ?? []).length;
    result._raw = { inspect: inspectRaw, adjudicate: adjudicateRaw };
    logLine(
      `scenario ${scenario}: ok=${result.ok} ticks=${result.ticks} epochs=${result.epochs} hz=${result.measuredHz} lineage=${result.lineageVerified} verdict=${result.verdictOutcome}`,
    );
  } catch (err) {
    result.ok = false;
    result.error = String(err?.stack ?? err);
    result.failures = [String(err?.message ?? err)];
    if (resources.browser) {
      try {
        await screenshot(resources.browser.pageCdp, path.join(runDir, `${scenario}-failure.png`));
      } catch {
        // Best effort.
      }
    }
    result._raw = { inspect: inspectRaw, adjudicate: adjudicateRaw };
  }
  return result;
}

async function main() {
  const startedAt = Date.now();
  if (freshProfile) fs.rmSync(profileDir, { recursive: true, force: true });
  const apiPort = apiPortArg > 0 ? apiPortArg : await pickFreePort();
  const cdpPort = cdpPortArg > 0 ? cdpPortArg : await pickFreePort();
  summary.apiPort = apiPort;
  summary.cdpPort = cdpPort;
  summary.webPort = webPort;
  summary.profileDir = profileDir;
  const apiBase = `http://127.0.0.1:${apiPort}`;
  const siteDir = buildSourceClient({ runDir, apiBase, build: lock.build });
  logLine(`source client built at ${siteDir}`);

  const seeded = dbHelper(['seed-account', '--db', dbPath], { timeout: 60000 });
  const { accountId, token, build } = seeded;
  if (build !== lock.build) throw new Error(`server BUILD ${JSON.stringify(build)} != replay.lock.json build ${JSON.stringify(lock.build)}`);
  summary.accountId = accountId;
  summary.class = preferredClass;
  if (saveFile) {
    const seededSave = dbHelper(['seed-save', '--db', dbPath, '--account', accountId, '--mode', 'softcore', '--save-file', saveFile], { timeout: 60000 });
    summary.saveFile = saveFile;
    summary.seededSave = { version: seededSave.version, hash: seededSave.hash, items: seededSave.items };
    logLine(`seeded save from ${saveFile}: version ${seededSave.version}, ${seededSave.items} items`);
  }
  logLine(`seeded account ${accountId}; build ${build}; db ${dbPath}`);

  const serverEnv = {
    ...process.env,
    HOST: '127.0.0.1',
    PORT: String(apiPort),
    BASE_URL: `http://127.0.0.1:${apiPort}`,
    DB_PATH: dbPath,
    D2S_BUILD: build,
    D2S_D2_DIR: dataDir,
    D2S_WEB_ORIGINS: `http://127.0.0.1:${webPort}`,
    D2S_CORS_ORIGINS: `http://127.0.0.1:${webPort}`,
    D2S_INVARIANTS_MODE: 'enforce',
    D2S_LOCAL_ADJUDICATOR: '0',
  };
  const serverProc = spawnLogged('server', 'bun', ['run', 'src/index.ts'], { cwd: SERVER_DIR, env: serverEnv });
  await waitForHttp(`http://127.0.0.1:${apiPort}/health`, serverProc, 'server', 30000);
  logLine(`private server healthy on ${apiPort}`);

  await startStaticServer(siteDir, webPort);
  const seedUrl = `http://127.0.0.1:${webPort}/shim/seed.html`;
  const pageUrl = `http://127.0.0.1:${webPort}/play/${scenarios.includes('sell-collect') ? '?smoke' : ''}`;
  await waitForHttp(seedUrl, serverProc, 'web', 20000);
  logLine(`web client serving on ${webPort}`);

  const browser = await launchPlaytestBrowser({
    port: cdpPort,
    profileDir,
    gpu: process.platform === 'darwin',
    headed,
  });
  resources.browser = browser;
  const { pageCdp, browserCdp, pageTargetId } = browser;
  globalThis.__pageCdp = pageCdp;
  logLine('Chrome launched');

  const seedResult = await seedOpfsViaPage(pageCdp, seedUrl, dataDir, runDir, { force: freshProfile });
  logLine(`OPFS seed: ${seedResult.seeded ? seedResult.status : seedResult.status}`);
  const sessionWrite = await setIndexedDbSession(pageCdp, token);
  logLine(`session token written to IndexedDB ${sessionWrite.db}/${sessionWrite.store}`);
  await setPreferredHero(pageCdp, preferredClass);

  browser.clearErrors();
  const nav = await pageCdp.send('Page.navigate', { url: pageUrl });
  if (nav?.errorText) throw new Error(`navigate /play/ failed: ${nav.errorText}`);
  await waitUntilProbe(
    pageCdp,
    (p) => p.path === '/play/' && p.readyState === 'complete' && p.swController && p.canvasCount > 0 && p.frontendOpen && p.noRun,
    60000,
    'title screen',
    200,
  );
  await sleep(1300);
  logLine('title screen ready');

  // Title -> Main Menu -> PLAY ONLINE -> SOFTCORE -> reload -> Online Camp.
  await pressKey(pageCdp, 'Enter');
  await sleep(650);
  await pressKey(pageCdp, 'Enter');
  await waitUntilProbe(pageCdp, (p) => p.onlineField, 10000, 'online screen');
  await sleep(1000);

  let entered = false;
  for (let attempt = 0; attempt < 4 && !entered; attempt += 1) {
    await pressKey(pageCdp, 'ArrowDown');
    await sleep(130);
    await pressKey(pageCdp, 'Enter');
    const deadline = Date.now() + 6000;
    while (Date.now() < deadline) {
      const p = await safeProbe(pageCdp);
      if (!p || p.inCamp || p.sessionOnline === 'softcore') {
        entered = true;
        break;
      }
      await sleep(120);
    }
  }
  if (!entered) throw new Error(`could not enter SOFTCORE from PLAY ONLINE; state=${JSON.stringify(await safeProbe(pageCdp))}`);
  await waitForCampUi(pageCdp, 60000);
  logLine('online softcore camp ready');

  let previous = null;
  for (const scenario of scenarios) {
    const result = await runScenario({ scenario, accountId, browserCdp, pageCdp, pageTargetId, previous });
    summary.scenarios.push(result);
    if (!result.ok) {
      summary.error = result.error || result.failures.join('\n');
      break;
    }
    previous = { runId: result.runId, seq: Number(result.seq ?? 0) };
  }
  summary.ok = summary.scenarios.length === scenarios.length && summary.scenarios.every((s) => s.ok);
  if (!summary.ok && !summary.error) {
    summary.error = summary.scenarios.flatMap((s) => s.failures ?? []).join('\n') || 'scenario failed';
  }
}

const startTime = Date.now();
try {
  await main();
} catch (err) {
  summary.ok = false;
  summary.error = String(err?.stack ?? err);
  if (resources.browser) {
    try {
      await screenshot(resources.browser.pageCdp, path.join(runDir, 'failure.png'));
    } catch {
      // Best effort.
    }
  }
} finally {
  const keep = !summary.ok || keepArtifacts;
  if (keep) {
    try {
      for (const [label, state] of resources.logs.entries()) {
        fs.writeFileSync(path.join(runDir, `${label}.log`), state.text ?? '');
      }
      const raw = summary.scenarios.map((s) => ({ scenario: s.scenario, runId: s.runId, failures: s.failures, error: s.error, inspect: s._raw?.inspect ?? null, adjudicate: s._raw?.adjudicate ?? null }));
      fs.writeFileSync(path.join(runDir, 'diagnostics.json'), JSON.stringify(raw, null, 2));
      fs.writeFileSync(path.join(runDir, 'summary.json'), JSON.stringify(summary, null, 2));
    } catch (err) {
      logLine(`failed to write diagnostics: ${err?.message ?? err}`);
    }
  }
  await teardown();
  for (const s of summary.scenarios) delete s._raw;
  summary.durationMs = Date.now() - startTime;
  if (keep) {
    summary.artifactsDir = runDir;
    try {
      fs.writeFileSync(path.join(runDir, 'summary.json'), JSON.stringify(summary, null, 2));
    } catch {
      // Best effort.
    }
  } else {
    try {
      fs.rmSync(runDir, { recursive: true, force: true });
    } catch {
      // Best effort.
    }
    summary.artifactsDir = null;
  }
  process.removeListener('SIGINT', onSignal);
  process.removeListener('SIGTERM', onSignal);
  process.stdout.write(`${JSON.stringify(summary)}\n`);
  process.exit(summary.ok ? 0 : 1);
}
