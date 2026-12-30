// OPFS seed helpers for playtests: locate a local D2 data dir, build a slim
// playable seed zip (JSON + essential art + Amazon + Act 1 monsters), import it
// through /shim/seed.html via CDP, and detect an existing active generation.
import { readdirSync, readFileSync, statSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { zipSync } from '../shim/vendor/fflate.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** First existing D2 data directory among the candidates, or null. */
export function pickDataDir(explicitPath) {
  const candidates = [
    explicitPath,
    process.env.D2_DATA_DIR,
    join(homedir(), 'Library/Application Support/D2 Survivors/d2'),
    join(homedir(), 'Library/Application Support/D2 Survivors CDP/d2'),
  ].filter((p) => typeof p === 'string' && p.length > 0);
  for (const dir of candidates) {
    try {
      if (statSync(dir).isDirectory()) return dir;
    } catch {
      // Try next candidate.
    }
  }
  return null;
}

/**
 * True when OPFS on the current page (must be /shim/seed.html) has a valid
 * d2/active.json whose generation holds items.json, tiles.json and
 * hirelings.json. Read-only: never creates directories or files.
 */
export async function hasActiveOpfsSeed(cdp) {
  const result = await cdp.evaluate(`(async () => {
    try {
      const root = await navigator.storage.getDirectory();
      const d2 = await root.getDirectoryHandle('d2', { create: false });
      const activeFile = await (await d2.getFileHandle('active.json', { create: false })).getFile();
      const active = JSON.parse(await activeFile.text());
      if (!active || typeof active !== 'object' || typeof active.gen !== 'string' || !active.gen) return false;
      const gen = await d2.getDirectoryHandle(active.gen, { create: false });
      for (const name of ['items.json', 'tiles.json', 'hirelings.json']) {
        await (await gen.getFileHandle(name, { create: false })).getFile();
      }
      return true;
    } catch {
      return false;
    }
  })()`);
  return result === true;
}

function safeReaddir(dir) {
  try {
    return readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
}

function readJsonMaybe(file) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

function addRelFile(dataDir, rel, entries, seen) {
  if (seen.has(rel)) return;
  const full = join(dataDir, rel);
  let st;
  try {
    st = statSync(full);
  } catch {
    return;
  }
  if (!st.isFile()) return;
  seen.add(rel);
  entries[rel] = [new Uint8Array(readFileSync(full)), { level: 0 }];
}

function walkRelDir(dataDir, relDir, entries, seen) {
  for (const entry of safeReaddir(join(dataDir, relDir))) {
    const rel = `${relDir}/${entry.name}`;
    if (entry.isDirectory()) walkRelDir(dataDir, rel, entries, seen);
    else if (entry.isFile()) addRelFile(dataDir, rel, entries, seen);
  }
}

function collectAmazonSprites(dataDir, entries, seen) {
  const relDir = 'sprites/classes';
  for (const entry of safeReaddir(join(dataDir, relDir))) {
    if (!/^amazon/i.test(entry.name)) continue;
    const rel = `${relDir}/${entry.name}`;
    if (entry.isDirectory()) walkRelDir(dataDir, rel, entries, seen);
    else if (entry.isFile()) addRelFile(dataDir, rel, entries, seen);
  }
}

function collectAct1Tokens(dataDir) {
  const tokens = new Set();
  const catalog = readJsonMaybe(join(dataDir, 'monster-catalog.json'));
  if (catalog && typeof catalog === 'object') {
    const acts = Array.isArray(catalog.acts) ? catalog.acts : [];
    const act1 = acts.find((a) => Number(a?.act) === 1);
    for (const m of Array.isArray(act1?.monsters) ? act1.monsters : []) {
      for (const key of ['id', 'sprite', 'base']) {
        if (typeof m?.[key] === 'string') tokens.add(m[key]);
      }
      if (Array.isArray(m?.variants)) {
        for (const v of m.variants) if (typeof v === 'string') tokens.add(v);
      }
    }
    const superUniques = catalog.superUniques;
    if (superUniques && typeof superUniques === 'object' && !Array.isArray(superUniques)) {
      for (const entry of Object.values(superUniques)) {
        if (Number(entry?.act) !== 1) continue;
        for (const key of ['sprite', 'monster']) {
          if (typeof entry?.[key] === 'string') tokens.add(entry[key]);
        }
      }
    }
  }
  // Fallback when the catalog is missing or has a different shape: every look
  // recorded in monsters.json.
  if (tokens.size === 0) {
    const monsters = readJsonMaybe(join(dataDir, 'monsters.json'));
    if (monsters && typeof monsters === 'object' && !Array.isArray(monsters)) {
      for (const name of Object.keys(monsters)) tokens.add(name);
    }
  }
  return [...tokens].filter((t) => /^[A-Za-z0-9_.-]+$/.test(t));
}

function collectPagePaths(value, out) {
  if (typeof value === 'string') {
    out.push(value);
  } else if (Array.isArray(value)) {
    for (const item of value) collectPagePaths(item, out);
  } else if (value && typeof value === 'object') {
    for (const item of Object.values(value)) collectPagePaths(item, out);
  }
}

function collectAct1MonsterSprites(dataDir, entries, seen) {
  const tokens = collectAct1Tokens(dataDir);
  if (tokens.length === 0) return;
  const relDir = 'sprites/monsters';
  const fileNames = safeReaddir(join(dataDir, relDir))
    .filter((entry) => entry.isFile())
    .map((entry) => entry.name);
  const fileSet = new Set(fileNames);
  for (const token of tokens) {
    const jsonRel = `${relDir}/${token}.json`;
    if (fileSet.has(`${token}.json`)) {
      addRelFile(dataDir, jsonRel, entries, seen);
      const meta = readJsonMaybe(join(dataDir, jsonRel));
      const refs = [];
      collectPagePaths(meta, refs);
      for (const ref of refs) {
        if (typeof ref !== 'string') continue;
        const rel = ref.replace(/\\/g, '/').replace(/^\/+/, '');
        if (!/^sprites\/[A-Za-z0-9_./-]+$/.test(rel) || rel.includes('..')) continue;
        if (!/\.(png|jpe?g|webp|gif|svg)$/i.test(rel)) continue;
        addRelFile(dataDir, rel, entries, seen);
      }
    }
    for (const name of fileNames) {
      if (name.startsWith(`${token}-`)) addRelFile(dataDir, `${relDir}/${name}`, entries, seen);
    }
  }
}

/**
 * Build an uncompressed seed zip of `dataDir` at `outZipPath`: all top-level
 * JSON files, essential visual directories, Amazon class sprites, and Act 1
 * monster sprites (from monster-catalog.json / monsters.json metadata).
 */
export function buildPlayableSeedZip(dataDir, outZipPath) {
  if (typeof dataDir !== 'string' || !dataDir) throw new Error('buildPlayableSeedZip: dataDir is required');
  let st;
  try {
    st = statSync(dataDir);
  } catch {
    throw new Error(`buildPlayableSeedZip: data dir not found: ${dataDir}`);
  }
  if (!st.isDirectory()) throw new Error(`buildPlayableSeedZip: not a directory: ${dataDir}`);

  const entries = {};
  const seen = new Set();

  for (const entry of safeReaddir(dataDir)) {
    if (!entry.isFile() || !entry.name.endsWith('.json')) continue;
    addRelFile(dataDir, entry.name, entries, seen);
  }

  const essentialDirs = [
    'frontend',
    'ui',
    'items',
    'gear',
    'hirelings',
    'tiles',
    'town',
    'automap',
    'sprites/npcs',
    'sprites/overlays',
    'sprites/units',
    'sprites/missiles',
    'sprites/monster-missiles',
  ];
  for (const relDir of essentialDirs) walkRelDir(dataDir, relDir, entries, seen);
  collectAmazonSprites(dataDir, entries, seen);
  collectAct1MonsterSprites(dataDir, entries, seen);

  if (seen.size === 0) throw new Error(`buildPlayableSeedZip: no seed files found in ${dataDir}`);

  const bytes = zipSync(entries);
  mkdirSync(dirname(outZipPath), { recursive: true });
  writeFileSync(outZipPath, bytes);
  return { zipPath: outZipPath, fileCount: seen.size, bytes: bytes.length };
}

async function waitForSeedPageReady(cdp, timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs;
  let last = null;
  while (Date.now() < deadline) {
    try {
      last = await cdp.evaluate(`(() => ({
        readyState: document.readyState,
        hasZip: Boolean(document.getElementById('zip')),
        hasStatus: Boolean(document.getElementById('status')),
      }))()`);
      if (last && last.readyState === 'complete' && last.hasZip && last.hasStatus) return last;
    } catch {
      last = null;
    }
    await sleep(100);
  }
  throw new Error(`seedOpfsViaPage: seed page did not become ready: ${JSON.stringify(last)}`);
}

/**
 * Navigate to `/shim/seed.html`, reuse an active generation unless `force`,
 * otherwise upload a freshly built seed zip to `#zip` and wait for "Seeded ".
 */
export async function seedOpfsViaPage(cdp, seedUrl, dataDir, tmpDir, { force = false } = {}) {
  try {
    await cdp.send('Page.enable');
  } catch {
    // Already enabled by the launcher.
  }
  const nav = await cdp.send('Page.navigate', { url: seedUrl });
  if (nav?.errorText) throw new Error(`seedOpfsViaPage: navigation failed: ${nav.errorText}`);
  await waitForSeedPageReady(cdp);

  if (!force && (await hasActiveOpfsSeed(cdp))) {
    return { seeded: false, status: 'reused' };
  }

  mkdirSync(tmpDir, { recursive: true });
  const zipPath = join(tmpDir, 'seed.zip');
  buildPlayableSeedZip(dataDir, zipPath);
  try {
    const { root } = await cdp.send('DOM.getDocument', { depth: 1 });
    const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector: '#zip' });
    if (!nodeId) throw new Error('seedOpfsViaPage: #zip input not found on seed page');
    await cdp.send('DOM.setFileInputFiles', { files: [zipPath], nodeId });

    const deadline = Date.now() + 120000;
    let status = '';
    while (Date.now() < deadline) {
      try {
        status = String(
          await cdp.evaluate(
            '(() => { const el = document.getElementById("status"); return el ? el.textContent || "" : ""; })()',
          ) ?? '',
        );
      } catch {
        status = '';
      }
      if (/^Seeded /.test(status)) return { seeded: true, status };
      if (/^Seed failed:/.test(status)) throw new Error(`seedOpfsViaPage: ${status}`);
      await sleep(200);
    }
    throw new Error(`seedOpfsViaPage: timed out waiting for seed (last status: ${status || 'none'})`);
  } finally {
    rmSync(zipPath, { force: true });
  }
}
