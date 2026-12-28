// Build the deployable static site tree (work/build/web) from the de-minified
// game web tree plus the browser shim, setup UI, extract worker and replay kit.
//
//   node tools/browser/lib/build-web.mjs --api-base <url> --build <id>
//     [--input <dir>] [--output <dir>]
//
// Defaults: --input  work/deminified/web  (must come from tools/deminify)
//           --output work/build/web
//
// Transforms mirror tools/browser/serve.mjs: the play page is rewritten to boot
// through /boot.js and gets the fork build id plus runtime config; JS assets
// holding the stock API constant are rewritten to --api-base; the setup page is
// served as /setup.html with /setup/* assets, relaxed CSP, runtime config, the
// sync page link and the setup bootstrap; shim/sync.html gets the same runtime
// config. Anchors are verified and missing anchors fail loudly. Output is
// deterministic (clean recreate, sorted walk, no timestamps).
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import {
  transformPlayHtml,
  rewriteApiBase,
  injectBuild,
  transformGameAsset,
  missingGamePatches,
  hasRelativeSetupLink,
  transformSiteAsset,
  replaceKofiLinks,
  replaceKofiAssetLinks,
} from "./transform.mjs";
import { hardenSetupCsp } from "./csp.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(HERE, "../../..");

export const STOCK_API = "https://api.d2survivors.lol";
const BOOT_TAG = '<script type="module" src="/boot.js"></script>';
const SETUP_SCRIPT_TAGS = [
  '<script type="module" src="setup.js"></script>',
  '<script type="module" src="/setup/setup.js"></script>',
];
const SETUP_BOOTSTRAP_TAG =
  '<script type="module">import { initSetup } from "/shim/index.js?v=3"; await initSetup();</script>\n    ';
const SETUP_SYNC_LINK =
  '<p id="d2s-sync-link" style="margin: calc(10 * var(--u, 1px)) 0 0; font-size: calc(12 * var(--u, 1px));">' +
  '<a href="/shim/sync.html" style="color: var(--gold, #d9b867);">Send/receive files from another device</a>' +
  "</p>\n    ";

export const DEFAULTS = Object.freeze({
  input: path.join(REPO_ROOT, "work/deminified/web"),
  output: path.join(REPO_ROOT, "work/build/web"),
  shimDir: path.join(REPO_ROOT, "tools/browser/shim"),
  setupDir: path.join(REPO_ROOT, "extracted/desktop/dist/setup"),
  extractWorker: path.join(REPO_ROOT, "extracted/desktop/dist/extract-worker.cjs"),
  kitDir: path.join(REPO_ROOT, "extracted/desktop/dist/replay-kit"),
  lockPath: path.join(REPO_ROOT, "kit.lock.json"),
  pagesDir: path.join(REPO_ROOT, "tools/browser/deploy/pages"),
  siteDir: path.join(REPO_ROOT, "tools/browser/site"),
});

const SITE_DOCS = ["faq", "privacy", "legal"];
const SITE_FORBIDDEN = ["/cdn-cgi/", "cloudflareinsights", "email-decode"];
// The landing page owns "/", so legacy /?sync=<code> links are forwarded to
// /play/ where boot.js routes them to the sync page before the setup gate.
const ROOT_SYNC_FORWARD =
  '<script>if (new URLSearchParams(location.search).has("sync")) location.replace("/play/" + location.search + location.hash);</script>';
function injectRootSyncForward(html) {
  const head = /<head\b[^>]*>/i.exec(html);
  if (!head) {
    throw new Error("build-web: site index.html has no <head> for the sync forward");
  }
  const at = head.index + head[0].length;
  return `${html.slice(0, at)}\n    ${ROOT_SYNC_FORWARD}${html.slice(at)}`;
}

const jsString = (value) => JSON.stringify(String(value ?? "")).replace(/</g, "\\u003c");

function normalizeApiBase(raw) {
  const base = String(raw ?? "").trim().replace(/\/+$/, "");
  if (!base) return "";
  let url;
  try {
    url = new URL(base);
  } catch {
    throw new Error(`build-web: invalid --api-base: ${base}`);
  }
  if (!["http:", "https:", "ws:", "wss:"].includes(url.protocol)) {
    throw new Error(`build-web: invalid --api-base protocol: ${base}`);
  }
  return base;
}

/** ws(s)://<api host>/ws-signal, or "" when no apiBase is configured. */
function signalUrlFor(apiBase) {
  if (!apiBase) return "";
  const url = new URL(apiBase);
  const proto = url.protocol === "https:" || url.protocol === "wss:" ? "wss:" : "ws:";
  return `${proto}//${url.host}/ws-signal`;
}

function runtimeConfigTag(apiBase, signalUrl, build = null, kitId = null) {
  const buildPart = build ? ` window.__d2Build = ${jsString(build)};` : "";
  const kitPart = kitId ? ` window.__d2KitId = ${jsString(kitId)};` : "";
  return `<script>window.__d2ApiBase = ${jsString(apiBase)}; window.__d2SignalUrl = ${jsString(signalUrl)};${buildPart}${kitPart}</script>\n    `;
}

function injectRuntimeConfig(html, apiBase, signalUrl, build = null, kitId = null) {
  const tag = runtimeConfigTag(apiBase, signalUrl, build, kitId);
  let idx = html.indexOf(BOOT_TAG);
  if (idx === -1) {
    for (const setupTag of SETUP_SCRIPT_TAGS) {
      const found = html.indexOf(setupTag);
      if (found !== -1) {
        idx = found;
        break;
      }
    }
  }
  if (idx === -1) idx = html.indexOf("</head>");
  if (idx === -1) {
    throw new Error("build-web: runtime config anchor not found in HTML");
  }
  return html.slice(0, idx) + tag + html.slice(idx);
}

// Same placement rule as serve.mjs: inside <main> before the legal footer so
// the setup CSS (which pins .stage to the viewport) cannot hide it.
function injectSyncLink(html) {
  if (html.includes('href="/shim/sync.html"')) return html;
  for (const marker of ['<p class="legal"', "</main>", "</body>"]) {
    const idx = html.indexOf(marker);
    if (idx !== -1) return html.slice(0, idx) + SETUP_SYNC_LINK + html.slice(idx);
  }
  return html + SETUP_SYNC_LINK;
}

function transformSetupHtml(html, apiBase, signalUrl, build, kitId = null) {
  if (!/(<meta\s+http-equiv="Content-Security-Policy"\s+content=")([^"]*)(")/i.test(html)) {
    throw new Error("build-web: setup CSP meta tag not found - setup build changed");
  }
  let out = html.replace(
    /(<(?:link|script|img)\b[^>]*?\b(?:href|src)=")(?!\/|https?:|data:|#|\?)([^"]*)(")/gi,
    (_, pre, rel, post) => `${pre}/setup/${rel}${post}`,
  );
  out = out.replace(
    /(<meta\s+http-equiv="Content-Security-Policy"\s+content=")([^"]*)(")/i,
    (match, pre, policy, post) => `${pre}${hardenSetupCsp(policy, { apiBase })}${post}`,
  );
  if (!SETUP_SCRIPT_TAGS.some((tag) => out.includes(tag))) {
    throw new Error("build-web: setup script tag not found - setup build changed");
  }
  out = injectRuntimeConfig(out, apiBase, signalUrl, build, kitId);
  out = injectSyncLink(out);
  // Install window.d2desktop before the setup bundle runs.
  let idx = -1;
  for (const setupTag of SETUP_SCRIPT_TAGS) {
    const found = out.indexOf(setupTag);
    if (found !== -1) {
      idx = found;
      break;
    }
  }
  if (idx === -1) {
    throw new Error("build-web: setup script tag not found - setup build changed");
  }
  return out.slice(0, idx) + SETUP_BOOTSTRAP_TAG + out.slice(idx);
}

function sortedEntries(dir) {
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
}

function requireDir(dir, label) {
  let stat;
  try {
    stat = fs.statSync(dir);
  } catch {
    throw new Error(`build-web: missing ${label}: ${dir}`);
  }
  if (!stat.isDirectory()) throw new Error(`build-web: ${label} is not a directory: ${dir}`);
}

function requireFile(file, label) {
  let stat;
  try {
    stat = fs.statSync(file);
  } catch {
    throw new Error(`build-web: missing ${label}: ${file}`);
  }
  if (!stat.isFile()) throw new Error(`build-web: ${label} is not a file: ${file}`);
}

function copyTree(srcDir, destDir) {
  fs.mkdirSync(destDir, { recursive: true });
  for (const entry of sortedEntries(srcDir)) {
    const src = path.join(srcDir, entry.name);
    const dest = path.join(destDir, entry.name);
    if (entry.isDirectory()) {
      copyTree(src, dest);
    } else if (entry.isFile()) {
      fs.copyFileSync(src, dest);
    } else if (entry.isSymbolicLink()) {
      const stat = fs.statSync(src);
      if (stat.isDirectory()) copyTree(src, dest);
      else fs.copyFileSync(src, dest);
    } else {
      throw new Error(`build-web: unsupported file type: ${src}`);
    }
  }
}

function copyTreeRequired(srcDir, destDir, label) {
  requireDir(srcDir, label);
  copyTree(srcDir, destDir);
}

function walkFiles(dir, out = []) {
  for (const entry of sortedEntries(dir)) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkFiles(full, out);
    else if (entry.isFile()) out.push(full);
  }
  return out;
}

function sha256File(file) {
  return createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}

/** Same kit hashes as server src/config.mjs kitHashes(). */
export function kitHashes(kitDir) {
  const rels = [];
  const walk = (dir) => {
    for (const entry of sortedEntries(dir)) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.isFile()) {
        rels.push(path.relative(kitDir, full).split(path.sep).join("/"));
      } else if (entry.isSymbolicLink()) {
        const stat = fs.statSync(full);
        if (stat.isDirectory()) walk(full);
        else if (stat.isFile()) rels.push(path.relative(kitDir, full).split(path.sep).join("/"));
        else throw new Error(`build-web: unsupported file type in replay kit: ${full}`);
      } else {
        throw new Error(`build-web: unsupported file type in replay kit: ${full}`);
      }
    }
  };
  walk(kitDir);
  rels.sort();
  const hash = createHash("sha256");
  for (const rel of rels) {
    const fileHash = sha256File(path.join(kitDir, rel));
    hash.update(`${rel}\0${fileHash}\n`);
  }
  return {
    workerSha256: sha256File(path.join(kitDir, "tools", "replay", "worker.mjs")),
    kitSha256: hash.digest("hex"),
  };
}

/** Verify a replay kit tree against kit.lock.json; returns the parsed lock. */
export function verifyKitLock(kitDir, lockPath) {
  const kitJsonPath = path.join(kitDir, "kit.json");
  requireFile(kitJsonPath, "replay kit kit.json");
  requireFile(path.join(kitDir, "tools", "replay", "worker.mjs"), "replay kit worker.mjs");
  requireFile(lockPath, "replay kit lock file");
  let kitJson;
  let lock;
  try {
    kitJson = JSON.parse(fs.readFileSync(kitJsonPath, "utf8"));
  } catch (err) {
    throw new Error(`build-web: invalid replay kit kit.json: ${err.message}`);
  }
  try {
    lock = JSON.parse(fs.readFileSync(lockPath, "utf8"));
  } catch (err) {
    throw new Error(`build-web: invalid replay kit lock file ${lockPath}: ${err.message}`);
  }
  const actual = kitHashes(kitDir);
  const drift = [];
  if (lock.build !== kitJson.build) {
    drift.push(`build (lock ${JSON.stringify(lock.build)} != kit.json ${JSON.stringify(kitJson.build)})`);
  }
  if (lock.commit !== kitJson.commit) {
    drift.push(`commit (lock ${JSON.stringify(lock.commit)} != kit.json ${JSON.stringify(kitJson.commit)})`);
  }
  if (lock.workerSha256 !== actual.workerSha256) {
    drift.push(`workerSha256 (lock ${lock.workerSha256} != actual ${actual.workerSha256})`);
  }
  if (lock.kitSha256 !== actual.kitSha256) {
    drift.push(`kitSha256 (lock ${lock.kitSha256} != actual ${actual.kitSha256})`);
  }
  if (typeof lock.kitId !== "string" || !lock.kitId) {
    drift.push("kitId (missing from lock)");
  }
  if (drift.length > 0) {
    throw new Error(`build-web: replay kit drift against ${lockPath}: ${drift.join("; ")}`);
  }
  return lock;
}

// Copy a site directory into the output tree without overwriting game files.
function copyTreeNoOverwrite(srcDir, destDir) {
  fs.mkdirSync(destDir, { recursive: true });
  for (const entry of sortedEntries(srcDir)) {
    const src = path.join(srcDir, entry.name);
    const dest = path.join(destDir, entry.name);
    if (entry.isDirectory()) {
      copyTreeNoOverwrite(src, dest);
    } else if (entry.isFile()) {
      if (fs.existsSync(dest)) {
        throw new Error(`build-web: site file collides with an existing game file: ${dest}`);
      }
      fs.copyFileSync(src, dest);
    } else {
      throw new Error(`build-web: unsupported file type in site tree: ${src}`);
    }
  }
}

function assertCleanSiteHtml(file, html) {
  for (const needle of SITE_FORBIDDEN) {
    if (html.includes(needle)) {
      throw new Error(`build-web: site page still contains ${needle} (Cloudflare leftovers): ${file}`);
    }
  }
}

// Compose a doc page (FAQ, privacy, legal): keep the cleaned archived page's
// title, description, body attributes and <main>, and wrap them in the game
// build's wiki shell (head assets, symbols, header, footer) so asset hashes
// always match the current build.
function composeDocPage(name, docHtml, wikiHtml) {
  const docMain = docHtml.match(/<main\b[^>]*>[\s\S]*?<\/main>/);
  const docBody = docHtml.match(/<body\b[^>]*>/);
  const docTitle = docHtml.match(/<title>[\s\S]*?<\/title>/);
  const docDesc = docHtml.match(/<meta\s+name="description"\s+content="([^"]*)"\s*\/?>/);
  if (!docMain || !docBody || !docTitle || !docDesc) {
    throw new Error(`build-web: site doc ${name} is missing its main, title, description or body tag`);
  }
  const mainIdx = wikiHtml.indexOf("<main");
  const mainClose = wikiHtml.indexOf("</main>");
  if (mainIdx === -1 || mainClose === -1) {
    throw new Error("build-web: wiki shell changed - <main> not found in wiki/index.html");
  }
  let before = wikiHtml.slice(0, mainIdx);
  if (!/<body\b[^>]*>/.test(before) || !/<header class="site-bar"/.test(before)) {
    throw new Error("build-web: wiki shell changed - header or body not found in wiki/index.html");
  }
  before = before.replace(/<body\b[^>]*>/, () => docBody[0]);
  before = before.replace(/<title>[\s\S]*?<\/title>/, () => docTitle[0]);
  before = before.replace(
    /<meta\s+name="description"\s+content="[^"]*"\s*\/?>/,
    () => `<meta name="description" content="${docDesc[1]}" />`,
  );
  before = before.replace(/\s+aria-current="page"/g, "");
  if (name === "faq") {
    before = before.replace(/(<a\b[^>]*\bhref="\.\.\/faq\/")/, (_match) => `${_match} aria-current="page"`);
  }
  return before + docMain[0] + wikiHtml.slice(mainClose + "</main>".length);
}

// Text files that may reference fingerprinted asset basenames.
const REFERENCE_TEXT_EXTENSIONS = new Set([
  ".js",
  ".mjs",
  ".cjs",
  ".html",
  ".htm",
  ".css",
  ".json",
  ".webmanifest",
  ".xml",
  ".txt",
  ".yml",
  ".yaml",
  ".svg",
]);
const escapeRegExp = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Build output reuses upstream-hashed asset names even when fork transforms
// change their bytes. A custom domain (and browsers) can keep the old bytes
// under that same URL because /assets/* is cached immutable, so give every
// changed asset a shared content-fingerprint suffix and rewrite all references.
function fingerprintChangedAssets(outputDir, changedFiles) {
  const files = [...new Set(changedFiles)].filter((file) => fs.existsSync(file));
  if (files.length === 0) return 0;
  const relOf = (file) => path.relative(outputDir, file).split(path.sep).join("/");
  files.sort((a, b) => (relOf(a) < relOf(b) ? -1 : relOf(a) > relOf(b) ? 1 : 0));
  const hash = createHash("sha256");
  for (const file of files) {
    hash.update(relOf(file));
    hash.update("\0");
    hash.update(fs.readFileSync(file));
    hash.update("\0");
  }
  const suffix = hash.digest("hex").slice(0, 10);
  const mapping = new Map();
  for (const file of files) {
    const ext = path.extname(file);
    const oldName = path.basename(file);
    const newName = `${path.basename(file, ext)}.${suffix}${ext}`;
    fs.renameSync(file, path.join(path.dirname(file), newName));
    mapping.set(oldName, newName);
  }
  const names = [...mapping.keys()].sort((a, b) => b.length - a.length);
  const pattern = new RegExp(names.map(escapeRegExp).join("|"), "g");
  for (const file of walkFiles(outputDir)) {
    const ext = path.extname(file).toLowerCase();
    if (!REFERENCE_TEXT_EXTENSIONS.has(ext)) continue;
    const text = fs.readFileSync(file, "utf8");
    const next = text.replace(pattern, (name) => mapping.get(name) ?? name);
    if (next !== text) fs.writeFileSync(file, next);
  }
  return mapping.size;
}

function resolveOption(value, fallback) {
  if (value === undefined || value === null || value === "") return fallback;
  return path.resolve(String(value));
}

/**
 * Build the static site tree.
 * @param {{
 *   apiBase?: string,
 *   build?: string,
 *   input?: string,
 *   output?: string,
 *   shimDir?: string,
 *   setupDir?: string,
 *   extractWorker?: string,
 *   kitDir?: string,
 *   lockPath?: string,
 *   verifyKit?: boolean,
 *   pagesDir?: string,
 *   siteDir?: string,
 * }} [options]
 * @returns {{output: string, apiBase: string, build: string, kitId: string | null, rewrittenAssets: number, rewrittenSiteAssets: number}}
 */
export function buildWeb(options = {}) {
  const input = resolveOption(options.input, DEFAULTS.input);
  const output = resolveOption(options.output, DEFAULTS.output);
  const shimDir = resolveOption(options.shimDir, DEFAULTS.shimDir);
  const setupDir = resolveOption(options.setupDir, DEFAULTS.setupDir);
  const extractWorker = resolveOption(options.extractWorker, DEFAULTS.extractWorker);
  const kitDir = resolveOption(options.kitDir, DEFAULTS.kitDir);
  const pagesDir = resolveOption(options.pagesDir, DEFAULTS.pagesDir);
  const siteDir = resolveOption(options.siteDir, DEFAULTS.siteDir);

  let inputStat;
  try {
    inputStat = fs.statSync(input);
  } catch {
    throw new Error(`build-web: de-minified input not found: ${input} - run tools/deminify first`);
  }
  if (!inputStat.isDirectory()) {
    throw new Error(`build-web: de-minified input is not a directory: ${input} - run tools/deminify first`);
  }
  if (
    output === input ||
    output.startsWith(input + path.sep) ||
    input.startsWith(output + path.sep)
  ) {
    throw new Error("build-web: --output must not overlap the input directory");
  }

  const build = String(options.build ?? "").trim();
  if (!build) throw new Error("build-web: --build <id> is required");
  const apiBase = normalizeApiBase(options.apiBase);
  const signalUrl = signalUrlFor(apiBase);

  const playIndexSrc = path.join(input, "play/index.html");
  requireFile(playIndexSrc, "play/index.html");
  const assetsInputDir = path.join(input, "assets");
  requireDir(assetsInputDir, "assets directory");
  requireDir(shimDir, "shim directory");
  requireFile(path.join(shimDir, "boot.js"), "shim/boot.js");
  requireFile(path.join(shimDir, "sw.js"), "shim/sw.js");
  requireFile(path.join(shimDir, "import-worker.js"), "shim/import-worker.js");
  requireFile(path.join(shimDir, "sync.html"), "shim/sync.html");
  requireDir(setupDir, "setup directory");
  requireFile(path.join(setupDir, "index.html"), "setup/index.html");
  requireFile(extractWorker, "extract-worker.cjs");
  requireDir(kitDir, "replay kit directory");
  // Production builds use the checked-in replay kit and must match kit.lock.json
  // exactly. Test fixtures with a custom temp kitDir can opt out implicitly when
  // they carry no co-located lock file; passing lockPath/verifyKit enforces it.
  const defaultKitDir = path.resolve(DEFAULTS.kitDir);
  const explicitLockPath = options.lockPath !== undefined
    && options.lockPath !== null
    && options.lockPath !== "";
  const coLocatedLock = path.join(kitDir, "kit.lock.json");
  const shouldVerifyKit = options.verifyKit === true
    || (options.verifyKit !== false
      && (kitDir === defaultKitDir || explicitLockPath || fs.existsSync(coLocatedLock)));
  let kitId = null;
  if (shouldVerifyKit) {
    const lockPath = explicitLockPath
      ? path.resolve(String(options.lockPath))
      : kitDir === defaultKitDir
        ? path.resolve(DEFAULTS.lockPath)
        : coLocatedLock;
    kitId = verifyKitLock(kitDir, lockPath).kitId;
  }
  const headersSrc = path.join(pagesDir, "_headers");
  requireFile(headersSrc, "Pages _headers");
  requireDir(siteDir, "site directory");
  requireFile(path.join(siteDir, "index.html"), "site index.html");
  requireFile(path.join(siteDir, "leaderboards/index.html"), "site leaderboards/index.html");
  requireFile(path.join(siteDir, "patch-notes/index.html"), "site patch-notes/index.html");
  requireDir(path.join(siteDir, "assets"), "site assets directory");
  for (const name of SITE_DOCS) {
    requireFile(path.join(siteDir, "docs", `${name}.html`), `site docs/${name}.html`);
  }

  // Clean recreate: deterministic output with no stale files from older builds.
  fs.rmSync(output, { recursive: true, force: true });
  fs.mkdirSync(output, { recursive: true });

  // 1. Copy the de-minified web tree byte-for-byte.
  copyTree(input, output);

  // 2. Apply anchor-checked game UI transforms to /assets/**/*.js and rewrite
  // only files holding the stock API constant when --api-base is configured.
  let rewrittenAssets = 0;
  const appliedPatches = new Set();
  const changedAssets = [];
  const assetsOutDir = path.join(output, "assets");
  for (const file of walkFiles(assetsOutDir)) {
    if (!file.endsWith(".js")) continue;
    const source = fs.readFileSync(file, "utf8");
    const transformed = transformGameAsset(path.basename(file), source);
    if (hasRelativeSetupLink(transformed.source)) {
      const rel = path.relative(assetsOutDir, file).split(path.sep).join("/");
      throw new Error(
        `build-web: game build changed - relative setup link remains in /assets/${rel}`,
      );
    }
    for (const name of transformed.applied) appliedPatches.add(name);
    let next = transformed.source;
    if (apiBase && source.includes(STOCK_API)) {
      next = rewriteApiBase(next, apiBase);
      rewrittenAssets += 1;
    }
    next = replaceKofiAssetLinks(path.basename(file), next);
    if (next !== source) {
      fs.writeFileSync(file, next);
      changedAssets.push(file);
    }
  }
  const missingPatches = missingGamePatches(appliedPatches);
  if (missingPatches.length > 0) {
    throw new Error(
      `build-web: game build changed - missing game transforms: ${missingPatches.join(", ")}`,
    );
  }
  if (apiBase && apiBase !== STOCK_API && rewrittenAssets === 0) {
    throw new Error(
      `build-web: no /assets/**/*.js contains ${STOCK_API} - game build changed; cannot apply --api-base ${apiBase}`,
    );
  }

  // 2b. Vendored official site pages and assets: the landing page, leaderboard,
  // patch notes, and the doc pages (FAQ, privacy, legal) composed into the
  // game build's wiki shell. Copied after the game asset pass so the stock API
  // rewrite never touches the site bundles (transformSiteAsset handles them).
  const wikiIndexSrc = path.join(output, "wiki/index.html");
  requireFile(wikiIndexSrc, "wiki/index.html (for the site doc shell)");
  const wikiHtml = fs.readFileSync(wikiIndexSrc, "utf8");
  const siteHtmlFiles = [];
  const writeSiteHtml = (file, html) => {
    assertCleanSiteHtml(file, html);
    fs.writeFileSync(file, html);
    siteHtmlFiles.push(file);
  };
  writeSiteHtml(
    path.join(output, "index.html"),
    injectRootSyncForward(fs.readFileSync(path.join(siteDir, "index.html"), "utf8")),
  );
  for (const dir of ["leaderboards", "patch-notes"]) {
    copyTreeNoOverwrite(path.join(siteDir, dir), path.join(output, dir));
  }
  const copiedSiteAssets = [];
  const siteAssetsDir = path.join(siteDir, "assets");
  for (const file of walkFiles(siteAssetsDir)) {
    const rel = path.relative(siteAssetsDir, file);
    const dest = path.join(output, "assets", rel);
    if (fs.existsSync(dest)) {
      throw new Error(`build-web: site asset collides with a game asset: assets/${rel.split(path.sep).join("/")}`);
    }
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(file, dest);
    copiedSiteAssets.push(dest);
  }
  if (fs.existsSync(path.join(siteDir, "download"))) {
    copyTreeNoOverwrite(path.join(siteDir, "download"), path.join(output, "download"));
  }
  for (const name of SITE_DOCS) {
    const docHtml = fs.readFileSync(path.join(siteDir, "docs", `${name}.html`), "utf8");
    assertCleanSiteHtml(path.join(siteDir, "docs", `${name}.html`), docHtml);
    fs.mkdirSync(path.join(output, name), { recursive: true });
    writeSiteHtml(path.join(output, name, "index.html"), composeDocPage(name, docHtml, wikiHtml));
  }
  for (const file of [
    path.join(output, "leaderboards/index.html"),
    path.join(output, "patch-notes/index.html"),
  ]) {
    assertCleanSiteHtml(file, fs.readFileSync(file, "utf8"));
    siteHtmlFiles.push(file);
  }
  for (const file of siteHtmlFiles) {
    const html = injectRuntimeConfig(fs.readFileSync(file, "utf8"), apiBase, signalUrl, null, kitId);
    assertCleanSiteHtml(file, html);
    fs.writeFileSync(file, html);
  }
  let rewrittenSiteAssets = 0;
  for (const file of copiedSiteAssets) {
    if (!file.endsWith(".js")) continue;
    const source = fs.readFileSync(file, "utf8");
    const next = transformSiteAsset(path.basename(file), source);
    if (next !== source) {
      fs.writeFileSync(file, next);
      changedAssets.push(file);
      rewrittenSiteAssets += 1;
    }
  }
  // Remove Ko-fi links from the copied game wiki shell across every HTML page
  // (including the doc pages composed from it) and replace them with Reddit.
  for (const file of walkFiles(output)) {
    if (!file.endsWith(".html")) continue;
    const html = fs.readFileSync(file, "utf8");
    const next = replaceKofiLinks(html);
    if (next !== html) fs.writeFileSync(file, next);
  }

  // 3. Play page: module -> /boot.js, fork build id, runtime config.
  let playHtml = transformPlayHtml(fs.readFileSync(playIndexSrc, "utf8"));
  playHtml = injectBuild(playHtml, build);
  playHtml = injectRuntimeConfig(playHtml, apiBase, signalUrl, null, kitId);
  fs.writeFileSync(path.join(output, "play/index.html"), playHtml);

  // 4. Shim at /shim/** plus /boot.js and /sw.js at the root.
  copyTreeRequired(shimDir, path.join(output, "shim"), "shim directory");
  fs.copyFileSync(path.join(shimDir, "boot.js"), path.join(output, "boot.js"));
  fs.copyFileSync(path.join(shimDir, "sw.js"), path.join(output, "sw.js"));
  // Stock boot gate status worker (saveTransfer_ra asks ../import/worker.js).
  fs.mkdirSync(path.join(output, "import"), { recursive: true });
  fs.copyFileSync(path.join(shimDir, "import-worker.js"), path.join(output, "import/worker.js"));
  const syncHtmlPath = path.join(output, "shim/sync.html");
  const syncHtml = injectRuntimeConfig(fs.readFileSync(syncHtmlPath, "utf8"), apiBase, signalUrl, null, kitId);
  fs.writeFileSync(syncHtmlPath, syncHtml);

  // 5. Setup UI under /setup/* and its transformed /setup.html entry page.
  copyTreeRequired(setupDir, path.join(output, "setup"), "setup directory");
  const setupHtml = transformSetupHtml(
    fs.readFileSync(path.join(setupDir, "index.html"), "utf8"),
    apiBase,
    signalUrl,
    build,
    kitId,
  );
  fs.writeFileSync(path.join(output, "setup.html"), setupHtml);
  // Pages clean URLs serve /setup from setup.html and /setup/ from setup/index.html;
  // keep both transformed so direct /setup/ visits are not the untransformed stock HTML.
  fs.writeFileSync(path.join(output, "setup/index.html"), setupHtml);

  // 6. Extractor worker and replay kit.
  fs.copyFileSync(extractWorker, path.join(output, "extract-worker.cjs"));
  copyTreeRequired(kitDir, path.join(output, "kit"), "replay kit directory");

  // 7. Pages configuration files.
  fs.copyFileSync(headersSrc, path.join(output, "_headers"));
  const redirectsSrc = path.join(pagesDir, "_redirects");
  if (fs.existsSync(redirectsSrc)) fs.copyFileSync(redirectsSrc, path.join(output, "_redirects"));

  // 8. Cache-bust changed assets, then deterministic build metadata.
  const fingerprintedAssets = fingerprintChangedAssets(output, changedAssets);
  const buildMeta = kitId ? { apiBase, build, kitId } : { apiBase, build };
  fs.writeFileSync(
    path.join(output, "build.json"),
    `${JSON.stringify(buildMeta, null, 2)}\n`,
  );

  return { output, apiBase, build, kitId, rewrittenAssets, rewrittenSiteAssets, fingerprintedAssets };
}

function parseArgs(argv) {
  const opts = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--help" || arg === "-h") {
      opts.help = true;
      continue;
    }
    if (!["--api-base", "--build", "--input", "--output"].includes(arg)) {
      throw new Error(`build-web: unknown argument: ${arg}`);
    }
    const value = argv[i + 1];
    if (value === undefined || value.startsWith("--")) {
      throw new Error(`build-web: ${arg} requires a value`);
    }
    opts[arg.slice(2).replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = value;
    i += 1;
  }
  return opts;
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    console.log(
      "Usage: node tools/browser/lib/build-web.mjs --api-base <url> --build <id> [--input <dir>] [--output <dir>]",
    );
    return;
  }
  const result = buildWeb(opts);
  console.log(
    `build-web: wrote ${path.relative(process.cwd(), result.output) || result.output} ` +
      `(build ${result.build}, api ${result.apiBase || "same-origin"}, ` +
      `rewrote ${result.rewrittenAssets} asset(s), ${result.rewrittenSiteAssets} site asset(s), ` +
      `fingerprinted ${result.fingerprintedAssets} asset(s))`,
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main();
  } catch (err) {
    console.error(String(err?.message ?? err));
    process.exitCode = 1;
  }
}
