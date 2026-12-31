// Build the deployable static site tree (work/build/web) from the de-minified
// game web tree plus the browser shim, setup UI, extract worker and the
// pre-bundled @d2s/replay browser worker.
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
import { validateChangelog, patchNotesHtml, stampLatestYml } from "./changelog.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(HERE, "../../..");

export const STOCK_API = "https://api.d2survivors.lol";
const BOOT_TAG = '<script type="module" src="/boot.js"></script>';
const SETUP_SCRIPT_TAGS = [
  '<script type="module" src="setup.js"></script>',
  '<script type="module" src="/setup/setup.js"></script>',
];
const SETUP_BOOTSTRAP_TAG =
  '<script type="module">import { initSetup } from "/shim/index.js?v=5"; await initSetup();</script>\n    ';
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
  replayLockPath: path.join(REPO_ROOT, "replay.lock.json"),
  replayWorker: path.join(REPO_ROOT, "../d2-replay/dist/browser-worker.js"),
  pagesDir: path.join(REPO_ROOT, "tools/browser/deploy/pages"),
  siteDir: path.join(REPO_ROOT, "tools/browser/site"),
  changelogPath: path.join(REPO_ROOT, "public/changelog.json"),
  koLangPath: path.join(REPO_ROOT, "src/game/lang/ko.json"),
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

/**
 * Files outside extract-worker.cjs that shape the bytes it writes (browser
 * audio encoders, seams, worker bridge and node shims). Changes here move
 * every part fingerprint; game/build code changes none of them.
 */
function extractorWrapperFiles(shimDir) {
  const fixed = [
    "extract/extractor.worker.js",
    "extract/lane-seam.js",
    "extract/thread-bridge.js",
    "extract/opfs-writer.js",
    "extract/protocol.js",
    "extract/dir-source.js",
    "audio-aac.js",
    "vendor/mp4-muxer.js",
  ];
  const nodeDir = path.join(shimDir, "node");
  if (fs.existsSync(nodeDir) && fs.statSync(nodeDir).isDirectory()) {
    for (const file of walkFiles(nodeDir)) {
      const rel = path.relative(shimDir, file).split(path.sep).join("/");
      if (rel.endsWith(".js")) fixed.push(rel);
    }
  }
  const seen = new Set();
  return fixed
    .filter((rel) => {
      if (seen.has(rel)) return false;
      seen.add(rel);
      const full = path.join(shimDir, rel);
      return fs.existsSync(full) && fs.statSync(full).isFile();
    })
    .sort();
}

/**
 * Extractor identity for a generation: the extract-worker bundle plus the
 * browser wrapper files that shape its output. Independent of the web build
 * id, webRev, game assets or UI code.
 */
export function computeExtractorTag(shimDir, extractWorker) {
  const wrapperFiles = extractorWrapperFiles(shimDir);
  const wrapper = createHash("sha256");
  for (const rel of wrapperFiles) {
    wrapper.update(rel);
    wrapper.update("\0");
    wrapper.update(fs.readFileSync(path.join(shimDir, rel)));
    wrapper.update("\0");
  }
  const wrapperTag = wrapper.digest("hex");
  const engine = createHash("sha256").update(fs.readFileSync(extractWorker)).digest("hex");
  const tag = createHash("sha256")
    .update("d2s-extractor-v1\0")
    .update(engine)
    .update("\0")
    .update(wrapperTag)
    .digest("hex")
    .slice(0, 16);
  return { tag, wrapperTag };
}

/** Current per-part fingerprints, salted by the browser wrapper code. */
export function readExtractorParts(extractorPartsPath, wrapperTag) {
  if (!extractorPartsPath || !fs.existsSync(extractorPartsPath)) return null;
  let raw;
  try {
    raw = JSON.parse(fs.readFileSync(extractorPartsPath, "utf8"));
  } catch {
    return null;
  }
  if (!raw || typeof raw !== "object" || !raw.parts || typeof raw.parts !== "object") return null;
  const parts = {};
  for (const [name, info] of Object.entries(raw.parts)) {
    const fingerprint = info && typeof info.fingerprint === "string" ? info.fingerprint : "";
    if (!name || !fingerprint) continue;
    parts[name] = {
      fingerprint: createHash("sha256")
        .update(String(wrapperTag))
        .update("\0")
        .update(fingerprint)
        .digest("hex")
        .slice(0, 16),
      manifests: Array.isArray(info.manifests) ? info.manifests.map(String) : [],
    };
  }
  return {
    parts,
    frontEnd: Array.isArray(raw.frontEnd) ? raw.frontEnd.map(String) : [],
  };
}

function injectExtractionMeta(html, extractor, parts = null) {
  const partsPart = parts
    ? ` window.__d2ExtractParts = ${JSON.stringify(parts).replace(/</g, "\\u003c")};`
    : "";
  const tag = `<script>window.__d2Extractor = ${jsString(extractor)};${partsPart}</script>\n    `;
  const anchor = "<script>window.__d2ApiBase = ";
  const idx = html.indexOf(anchor);
  if (idx !== -1) return html.slice(0, idx) + tag + html.slice(idx);
  const head = html.indexOf("</head>");
  if (head === -1) throw new Error("build-web: extraction meta anchor not found in HTML");
  return html.slice(0, head) + tag + html.slice(head);
}

function runtimeConfigTag(apiBase, signalUrl, build = null, lockId = null) {
  const buildPart = build ? ` window.__d2Build = ${jsString(build)};` : "";
  const lockPart = lockId ? ` window.__d2LockId = ${jsString(lockId)};` : "";
  return `<script>window.__d2ApiBase = ${jsString(apiBase)}; window.__d2SignalUrl = ${jsString(signalUrl)};${buildPart}${lockPart}</script>\n    `;
}

function injectRuntimeConfig(html, apiBase, signalUrl, build = null, lockId = null) {
  const tag = runtimeConfigTag(apiBase, signalUrl, build, lockId);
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

function transformSetupHtml(html, apiBase, signalUrl, build, lockId = null) {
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
  out = injectRuntimeConfig(out, apiBase, signalUrl, build, lockId);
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

function computeShimTag(shimDir) {
  const hash = createHash("sha256");
  const files = walkFiles(shimDir)
    .filter((file) => {
      const ext = path.extname(file).toLowerCase();
      return ext === ".js" || ext === ".mjs";
    })
    .map((file) => ({
      file,
      rel: path.relative(shimDir, file).split(path.sep).join("/"),
    }))
    .sort((a, b) => (a.rel < b.rel ? -1 : a.rel > b.rel ? 1 : 0));
  for (const { file, rel } of files) {
    hash.update(rel);
    hash.update("\0");
    hash.update(fs.readFileSync(file));
    hash.update("\0");
  }
  return hash.digest("hex").slice(0, 8);
}

const SAFE_SCAN_EXTENSIONS = new Set([".html", ".htm", ".js", ".mjs", ".cjs", ".txt", ".xml"]);
const KOFI_RE = /ko-fi|kofi/i;
// The upstream game/translation bundles and llms.txt keep plain Ko-fi labels
// (no links); the fork's transforms replace the links, and only those exact
// files may retain the word.
const KOFI_ALLOW = [
  /^assets\/(?:Game|ko|wiki)-[A-Za-z0-9_-]+(?:\.[0-9a-f]{10})?\.js$/,
  /^llms\.txt$/,
  /^patch-notes\/index\.html$/,
  /^setup\/setup\.js$/,
  /^shim\/replay-worker\.js$/,
];
const CDN_CGI = "/cdn-cgi/";
const PLACEHOLDER_RE =
  /d2survivors\.example|OPERATOR NAME|OPERATOR COUNTRY|your-name|your-org\/d2-survivors|YOUR-INVITE|tips\.example|social\.example|author\.example|analytics\.example|example\.d2survivors\.desktop/;
const SHIM_RELATIVE_IMPORT_RE = /^\s*(?:import|export)\b[^;\n]*\bfrom\s*["'](\.[^"']+)["']/gm;
// Static ES import/export specifiers that resolve inside /shim or boot.js.
// Anchored to statement starts (line start, after ';', or inline after '>')
// so comments and string literals that merely mention an import are untouched.
// The query is replaced so re-runs stay byte-identical.
const STAMPABLE_SHIM_IMPORT_RE =
  /(^|[>\n;])([ \t]*(?:import|export)\b\s+(?:[^;"'`]*?\bfrom\s+)?)(["'])((?:\.\.?\/|\/shim\/)[^"'?#\s]+?\.(?:js|mjs))(?:\?[^"'#\s]*)?(#[^"'#\s]*)?\3/gm;
const STAMPABLE_SCRIPT_SRC_RE =
  /(<script\b[^>]*?\s+src\s*=\s*)(["'])((?:\.\.?\/|\/shim\/)[^"'?#\s]+?\.(?:js|mjs))(?:\?[^"'#\s]*)?(#[^"'#\s]*)?\2/gi;
const APP_SHELL_MANIFEST_MARKER = "const APP_SHELL_MANIFEST = null;";
const APP_SHELL_EXTRA_URLS = [
  "/shim/touch.css",
  "/setup.html",
  "/shim/sync.html",
  "/manifest.json",
  "/icon-192.png",
  "/icon-512.png",
  "/apple-touch-icon.png",
];

/** Verify replay.lock.json against the pre-bundled worker and the build id. */
export function verifyReplayLock(lockPath, replayWorker, build) {
  requireFile(lockPath, "replay.lock.json");
  requireFile(replayWorker, "pre-bundled replay worker");
  let lock;
  try {
    lock = JSON.parse(fs.readFileSync(lockPath, "utf8"));
  } catch (err) {
    throw new Error(`build-web: invalid replay.lock.json ${lockPath}: ${err?.message ?? err}`);
  }
  if (!lock || typeof lock !== "object") {
    throw new Error(`build-web: invalid replay.lock.json ${lockPath}: not an object`);
  }
  const actual = sha256File(replayWorker);
  const drift = [];
  if (typeof lock.replayCommit !== "string" || !/^[0-9a-f]{7,40}$/.test(lock.replayCommit)) {
    drift.push("replayCommit (missing or invalid in lock)");
  }
  if (typeof lock.workerSha256 !== "string" || !/^[0-9a-f]{64}$/.test(lock.workerSha256)) {
    drift.push("workerSha256 (missing or invalid in lock)");
  } else if (lock.workerSha256 !== actual) {
    drift.push(`workerSha256 (lock ${lock.workerSha256} != actual ${actual})`);
  }
  for (const field of ["protocolSha256", "guardsSha256"]) {
    if (lock[field] != null && !/^[0-9a-f]{64}$/.test(lock[field])) drift.push(`${field} (invalid in lock)`);
  }
  if (typeof lock.build !== "string" || !lock.build) {
    drift.push("build (missing from lock)");
  } else if (lock.build !== build) {
    drift.push(`build (lock ${lock.build} != --build ${build})`);
  }
  if (typeof lock.lockId !== "string" || !lock.lockId) {
    drift.push("lockId (missing from lock)");
  } else {
    const expectedLockId = `${lock.build}-${lock.replayCommit}-${String(lock.workerSha256 ?? "").slice(0, 12)}`;
    if (lock.lockId !== expectedLockId) {
      drift.push(`lockId (lock ${lock.lockId} != expected ${expectedLockId})`);
    }
  }
  if (drift.length > 0) {
    throw new Error(`build-web: replay worker drift against ${lockPath}: ${drift.join("; ")}`);
  }
  return lock;
}

/** Verify static relative ES imports in /shim/** resolve inside outputDir. */
function assertShimRelativeImports(outputDir) {
  const shimOutDir = path.join(outputDir, "shim");
  if (!fs.existsSync(shimOutDir)) return;
  for (const file of walkFiles(shimOutDir)) {
    const ext = path.extname(file).toLowerCase();
    if (ext !== ".js" && ext !== ".mjs") continue;
    const rel = path.relative(outputDir, file).split(path.sep).join("/");
    const text = fs.readFileSync(file, "utf8");
    SHIM_RELATIVE_IMPORT_RE.lastIndex = 0;
    for (const match of text.matchAll(SHIM_RELATIVE_IMPORT_RE)) {
      const spec = match[1];
      const cleanSpec = spec.split(/[?#]/, 1)[0];
      const target = path.resolve(path.dirname(file), cleanSpec);
      const inside = target.startsWith(outputDir + path.sep);
      let exists = false;
      if (inside) {
        try {
          exists = fs.statSync(target).isFile();
        } catch {
          exists = false;
        }
      }
      if (!inside || !exists) {
        throw new Error(`build-web: broken relative import ${cleanSpec} in ${rel}`);
      }
    }
  }
}

/** Fail loudly on leftovers the source fork must not ship. */
function assertOutputSafety(outputDir) {
  for (const file of walkFiles(outputDir)) {
    const rel = path.relative(outputDir, file).split(path.sep).join("/");
    const ext = path.extname(file).toLowerCase();
    if (!SAFE_SCAN_EXTENSIONS.has(ext)) continue;
    const text = fs.readFileSync(file, "utf8");
    if (KOFI_RE.test(text) && (/ko-fi\.com/i.test(text) || !KOFI_ALLOW.some((re) => re.test(rel)))) {
      throw new Error(`build-web: forbidden Ko-fi reference in ${rel} - remove it from source`);
    }
    if (text.includes(CDN_CGI)) {
      throw new Error(`build-web: forbidden Cloudflare path ${CDN_CGI} in ${rel}`);
    }
    const placeholder = PLACEHOLDER_RE.exec(text);
    if (placeholder) {
      throw new Error(`build-web: forbidden upstream placeholder ${placeholder[0]} in ${rel}`);
    }
    if (hasRelativeSetupLink(text)) {
      throw new Error(
        `build-web: relative setup.html link (document.baseURI) remains in ${rel} - fix it in source`,
      );
    }
  }
  assertShimRelativeImports(outputDir);
}

const REQUIRED_NO_STORE_PATHS = [
  "/",
  "/index.html",
  "/play",
  "/play/*",
  "/setup",
  "/setup.html",
  "/setup/*",
  "/shim/extract/extractor.worker.js",
  "/sw.js",
  "/build.json",
  "/boot.js",
  "/extract-worker.cjs",
  "/import/worker.js",
  "/manifest.json",
  "/changelog.json",
  "/site.json",
  "/claim",
  "/claim/*",
];

function parseHeaderBlocks(text) {
  const blocks = new Map();
  let current = null;
  for (const line of text.split("\n")) {
    if (!line.trim() || line.trim().startsWith("#")) continue;
    if (!/^\s/.test(line)) {
      current = line.trim();
      blocks.set(current, {});
    } else if (current) {
      const colon = line.indexOf(":");
      if (colon !== -1) {
        blocks.get(current)[line.slice(0, colon).trim().toLowerCase()] = line
          .slice(colon + 1)
          .trim();
      }
    }
  }
  return blocks;
}

// Cloudflare Pages emits every matching _headers block in order and sends all
// of their headers; duplicates are not merged. Chrome rejects a module worker
// whose response repeats COEP (coep-frame-resource-needs-coep-header), which
// surfaced as "extraction worker failed". Reject duplicate singleton headers
// at build time before Wrangler sees the tree.
const SINGLETON_HEADERS = new Set([
  "content-security-policy",
  "cross-origin-embedder-policy",
  "cross-origin-opener-policy",
  "cross-origin-resource-policy",
  "permissions-policy",
  "referrer-policy",
  "x-content-type-options",
  "x-frame-options",
]);

function parseHeaderRules(text) {
  const rules = [];
  let current = null;
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    if (!/^\s/.test(line)) {
      current = { pattern: trimmed, detached: new Set(), headers: [] };
      rules.push(current);
      continue;
    }
    if (!current) continue;
    if (trimmed.startsWith("!")) {
      current.detached.add(trimmed.slice(1).trim().toLowerCase());
      continue;
    }
    const colon = line.indexOf(":");
    if (colon === -1) continue;
    current.headers.push([
      line.slice(0, colon).trim().toLowerCase(),
      line.slice(colon + 1).trim(),
    ]);
  }
  return rules;
}

function compileHeaderPattern(pattern) {
  const star = pattern.indexOf("*");
  if (star === -1) return { exact: pattern };
  if (star !== pattern.length - 1) {
    throw new Error(
      `build-web: Pages _headers pattern ${pattern} has a wildcard before the last character`,
    );
  }
  return { prefix: pattern.slice(0, -1) };
}

function matchHeaderPattern(rule, pathname) {
  return rule.exact !== undefined
    ? pathname === rule.exact
    : pathname.startsWith(rule.prefix);
}

function headerOverlapWitness(a, b) {
  if (a.exact !== undefined && b.exact !== undefined) {
    return a.exact === b.exact ? a.exact : null;
  }
  if (a.exact !== undefined) return matchHeaderPattern(b, a.exact) ? a.exact : null;
  if (b.exact !== undefined) return matchHeaderPattern(a, b.exact) ? b.exact : null;
  if (a.prefix.startsWith(b.prefix)) return `${a.prefix}__probe`;
  if (b.prefix.startsWith(a.prefix)) return `${b.prefix}__probe`;
  return null;
}

export function assertUniqueSingletonHeaders(text) {
  const rules = parseHeaderRules(text).map((rule) => ({
    ...rule,
    ...compileHeaderPattern(rule.pattern),
  }));
  const witnesses = new Set();
  for (let i = 0; i < rules.length; i++) {
    for (let j = i; j < rules.length; j++) {
      const witness = headerOverlapWitness(rules[i], rules[j]);
      if (witness !== null) witnesses.add(witness);
    }
  }
  for (const pathname of witnesses) {
    const emitted = new Map();
    for (const rule of rules) {
      if (!matchHeaderPattern(rule, pathname)) continue;
      for (const name of rule.detached) emitted.delete(name);
      for (const [name, value] of rule.headers) {
        if (!SINGLETON_HEADERS.has(name)) continue;
        if (!emitted.has(name)) emitted.set(name, []);
        emitted.get(name).push(value);
      }
    }
    for (const [name, values] of emitted) {
      if (values.length > 1) {
        throw new Error(
          `build-web: Pages _headers sends ${name} ${values.length} times for ${pathname} (${values.join(" | ")}); Cloudflare sends every matching block and duplicate isolation headers fail in the browser`,
        );
      }
    }
  }
}

function assertHeaders(headersPath) {
  requireFile(headersPath, "Pages _headers");
  const text = fs.readFileSync(headersPath, "utf8");
  assertUniqueSingletonHeaders(text);
  const blocks = parseHeaderBlocks(text);
  const syncPolicy = blocks.get("/shim/sync.html")?.["permissions-policy"] ?? "";
  if (!/microphone=\(self\)/.test(syncPolicy)) {
    throw new Error(
      "build-web: Pages _headers is missing Permissions-Policy microphone=(self) for /shim/sync.html",
    );
  }
  for (const routePath of REQUIRED_NO_STORE_PATHS) {
    const block = blocks.get(routePath);
    if (!block) {
      throw new Error(`build-web: Pages _headers is missing ${routePath}`);
    }
    if (block["cache-control"] !== "no-store, no-cache, must-revalidate") {
      throw new Error(
        `build-web: Pages _headers entry ${routePath} is missing Cache-Control: no-store, no-cache, must-revalidate`,
      );
    }
    if (block["cdn-cache-control"] !== "no-store") {
      throw new Error(
        `build-web: Pages _headers entry ${routePath} is missing CDN-Cache-Control: no-store`,
      );
    }
    if (block["cloudflare-cdn-cache-control"] !== "no-store") {
      throw new Error(
        `build-web: Pages _headers entry ${routePath} is missing Cloudflare-CDN-Cache-Control: no-store`,
      );
    }
  }
}

// Rewrite static import/export specifiers targeting shim files so every module
// URL carries the deterministic content tag. The pre-bundled replay worker is
// built elsewhere and ships as-is.
function stampShimImports(outputDir, shimTag) {
  const shimDir = path.join(outputDir, "shim");
  const targets = [
    path.join(outputDir, "boot.js"),
    path.join(outputDir, "setup.html"),
    path.join(outputDir, "setup/index.html"),
    path.join(shimDir, "signin.html"),
    path.join(shimDir, "sync.html"),
    path.join(shimDir, "seed.html"),
  ].filter((file) => fs.existsSync(file));
  for (const file of walkFiles(shimDir)) {
    const rel = path.relative(shimDir, file).split(path.sep).join("/");
    if (rel === "replay-worker.js") continue;
    const ext = path.extname(file).toLowerCase();
    if (ext !== ".js" && ext !== ".mjs") continue;
    targets.push(file);
  }
  for (const file of targets) {
    const source = fs.readFileSync(file, "utf8");
    let next = source.replace(
      STAMPABLE_SHIM_IMPORT_RE,
      (match, prefix, statement, quote, spec, hash = "") => {
        if (spec.endsWith("/replay-worker.js")) return match;
        return `${prefix}${statement}${quote}${spec}?v=${shimTag}${hash}${quote}`;
      },
    );
    if (file.endsWith(".html")) {
      next = next.replace(
        STAMPABLE_SCRIPT_SRC_RE,
        (match, prefix, quote, spec, hash = "") => {
          if (spec.endsWith("/replay-worker.js")) return match;
          return `${prefix}${quote}${spec}?v=${shimTag}${hash}${quote}`;
        },
      );
    }
    if (next !== source) fs.writeFileSync(file, next);
  }
}

// Content hash over the built app shell (excluding changelog/site text), so
// patch-note edits never trigger gameplay client reloads.
function computeWebRev(outputDir, { build, lockId, shimTag }) {
  const hash = createHash("sha256");
  const field = (label, value) => {
    hash.update(label);
    hash.update("\0");
    hash.update(value);
    hash.update("\0");
  };
  field("build", build);
  field("lockId", lockId ?? "");
  field("shimTag", shimTag);
  for (const rel of ["play/index.html", "boot.js", "import/worker.js"]) {
    const file = path.join(outputDir, rel);
    if (!fs.existsSync(file)) {
      throw new Error(`build-web: missing ${rel} for webRev`);
    }
    field(rel, fs.readFileSync(file));
  }
  const assetsDir = path.join(outputDir, "assets");
  if (fs.existsSync(assetsDir)) {
    const files = walkFiles(assetsDir)
      .map((file) => ({
        file,
        rel: path.relative(assetsDir, file).split(path.sep).join("/"),
      }))
      .sort((a, b) => (a.rel < b.rel ? -1 : a.rel > b.rel ? 1 : 0));
    for (const { file, rel } of files) {
      hash.update(rel);
      hash.update("\0");
      hash.update(fs.readFileSync(file));
      hash.update("\0");
    }
  }
  return hash.digest("hex").slice(0, 10);
}

function injectWebRev(html, webRev) {
  const anchor = "window.__d2ApiBase = ";
  const configIdx = html.indexOf(anchor);
  if (configIdx === -1) {
    throw new Error("build-web: runtime config script not found for __d2WebRev");
  }
  const closeIdx = html.indexOf("</script>", configIdx);
  if (closeIdx === -1) {
    throw new Error("build-web: runtime config script closing tag not found for __d2WebRev");
  }
  return html.slice(0, closeIdx) + ` window.__d2WebRev = ${jsString(webRev)};` + html.slice(closeIdx);
}

// Stamp the offline app-shell manifest into the copied classic service worker.
// Runs after fingerprintChangedAssets so /assets URLs are final.
function stampAppShellManifest(outputDir, { build, lockId, shimTag, webRev }) {
  const swPath = path.join(outputDir, "sw.js");
  const source = fs.readFileSync(swPath, "utf8");
  if (!source.includes(APP_SHELL_MANIFEST_MARKER)) {
    throw new Error(
      `build-web: sw.js is missing the APP_SHELL_MANIFEST marker (${APP_SHELL_MANIFEST_MARKER})`,
    );
  }
  const urls = new Set();
  urls.add("/play/");
  urls.add(`/boot.js?v=${encodeURIComponent(build)}-${shimTag}`);
  const shimOutDir = path.join(outputDir, "shim");
  for (const file of walkFiles(shimOutDir)) {
    const rel = path.relative(shimOutDir, file).split(path.sep).join("/");
    if (rel === "sw.js" || rel === "boot.js") continue;
    const ext = path.extname(file).toLowerCase();
    if (ext !== ".js" && ext !== ".mjs") continue;
    if (rel === "replay-worker.js") urls.add("/shim/replay-worker.js");
    else urls.add(`/shim/${rel}?v=${shimTag}`);
  }
  for (const url of APP_SHELL_EXTRA_URLS) urls.add(url);
  urls.add(`/import/worker.js?b=${encodeURIComponent(build)}`);
  const assetsDir = path.join(outputDir, "assets");
  if (fs.existsSync(assetsDir)) {
    for (const file of walkFiles(assetsDir)) {
      const rel = path.relative(assetsDir, file).split(path.sep).join("/");
      if (rel === "404.html") continue;
      urls.add(`/assets/${rel}`);
    }
  }
  const manifest = {
    cacheName: `d2s-shell-${build}-${webRev}`,
    build,
    lockId: lockId ?? null,
    webRev,
    urls: [...urls].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)),
  };
  const stamped = `const APP_SHELL_MANIFEST = ${JSON.stringify(manifest, null, 2)};`;
  fs.writeFileSync(swPath, source.replace(APP_SHELL_MANIFEST_MARKER, () => stamped));
}

// A script/style/font URL must never treat a Cloudflare Pages index.html
// fallback as its file: missing paths in the asset directories return 404
// instead of the SPA root, while client-side routes keep their fallback.
export const ASSET_NOT_FOUND_HTML =
  '<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><title>404 Not Found</title></head><body>Not Found</body></html>\n';
const ASSET_NOT_FOUND_DIRS = ["assets", "fonts-ko", "fonts-zh", "fonts-zh-tw"];

function writeAssetNotFoundPages(outputDir) {
  for (const dir of ASSET_NOT_FOUND_DIRS) {
    const full = path.join(outputDir, dir);
    if (!fs.existsSync(full) || !fs.statSync(full).isDirectory()) continue;
    fs.writeFileSync(path.join(full, "404.html"), ASSET_NOT_FOUND_HTML);
  }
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
 *   replayLockPath?: string,
 *   replayWorker?: string,
 *   verifyLock?: boolean,
 *   pagesDir?: string,
 *   siteDir?: string,
 *   changelogPath?: string,
 *   koLangPath?: string,
 * }} [options]
 * @returns {{output: string, apiBase: string, build: string, lockId: string | null, webRev: string, rewrittenAssets: number, rewrittenSiteAssets: number}}
 */
export function buildWeb(options = {}) {
  const input = resolveOption(options.input, DEFAULTS.input);
  const output = resolveOption(options.output, DEFAULTS.output);
  const shimDir = resolveOption(options.shimDir, DEFAULTS.shimDir);
  const setupDir = resolveOption(options.setupDir, DEFAULTS.setupDir);
  const extractWorker = resolveOption(options.extractWorker, DEFAULTS.extractWorker);
  const extractPartsPath =
    options.extractParts !== undefined && options.extractParts !== null && options.extractParts !== ""
      ? path.resolve(String(options.extractParts))
      : path.join(path.dirname(extractWorker), "extract-parts.json");
  const replayLockPath = resolveOption(options.replayLockPath, DEFAULTS.replayLockPath);
  const replayWorker = resolveOption(options.replayWorker, DEFAULTS.replayWorker);
  const shouldVerifyReplay = options.verifyLock !== false;
  const pagesDir = resolveOption(options.pagesDir, DEFAULTS.pagesDir);
  const siteDir = resolveOption(options.siteDir, DEFAULTS.siteDir);
  const changelogPath = resolveOption(options.changelogPath, DEFAULTS.changelogPath);
  const koLangPath = resolveOption(options.koLangPath, DEFAULTS.koLangPath);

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
  const { tag: extractorTag, wrapperTag } = computeExtractorTag(shimDir, extractWorker);
  const extractorParts = readExtractorParts(extractPartsPath, wrapperTag);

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
  requireFile(replayWorker, "pre-bundled replay worker");
  let lockId = null;
  if (shouldVerifyReplay) {
    lockId = verifyReplayLock(replayLockPath, replayWorker, build).lockId;
  }
  const headersSrc = path.join(pagesDir, "_headers");
  assertHeaders(headersSrc);
  requireDir(siteDir, "site directory");
  requireFile(path.join(siteDir, "index.html"), "site index.html");
  requireFile(path.join(siteDir, "leaderboards/index.html"), "site leaderboards/index.html");
  requireFile(path.join(siteDir, "patch-notes/index.html"), "site patch-notes/index.html");
  requireFile(path.join(siteDir, "claim/index.html"), "site claim/index.html");
  requireDir(path.join(siteDir, "assets"), "site assets directory");
  for (const name of SITE_DOCS) {
    requireFile(path.join(siteDir, "docs", `${name}.html`), `site docs/${name}.html`);
  }
  requireFile(changelogPath, "public/changelog.json");
  let changelogEntries;
  try {
    const parsed = JSON.parse(fs.readFileSync(changelogPath, "utf8"));
    changelogEntries = validateChangelog(parsed, changelogPath);
  } catch (err) {
    throw new Error(`build-web: ${err?.message ?? err}`);
  }
  let koMap = {};
  if (fs.existsSync(koLangPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(koLangPath, "utf8"));
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        throw new Error("expected a JSON object");
      }
      koMap = parsed;
    } catch (err) {
      throw new Error(`build-web: invalid ko.json ${koLangPath}: ${err?.message ?? err}`);
    }
  }

  // Clean recreate: deterministic output with no stale files from older builds.
  fs.rmSync(output, { recursive: true, force: true });
  fs.mkdirSync(output, { recursive: true });

  // 1. Copy the de-minified web tree byte-for-byte, then replace the frozen
  // changelog with public/changelog.json (the single source of truth).
  copyTree(input, output);
  fs.copyFileSync(changelogPath, path.join(output, "changelog.json"));

  const fromSource = options.fromSource === true;

  // 2. Apply anchor-checked game UI transforms to /assets/**/*.js and rewrite
  // only files holding the stock API constant when --api-base is configured.
  // Source-built Vite trees (--from-source) already carry all fork UI features
  // and read window.__d2ApiBase directly, so skip deminified regex patching.
  let rewrittenAssets = 0;
  const appliedPatches = new Set();
  const changedAssets = [];
  const assetsOutDir = path.join(output, "assets");
  for (const file of walkFiles(assetsOutDir)) {
    if (!file.endsWith(".js")) continue;
    const source = fs.readFileSync(file, "utf8");
    const transformed = fromSource ? { source, applied: [] } : transformGameAsset(path.basename(file), source);
    if (hasRelativeSetupLink(transformed.source)) {
      const rel = path.relative(assetsOutDir, file).split(path.sep).join("/");
      throw new Error(
        `build-web: game build changed - relative setup link remains in /assets/${rel}`,
      );
    }
    for (const name of transformed.applied) appliedPatches.add(name);
    let next = transformed.source;
    if (!fromSource && apiBase && source.includes(STOCK_API)) {
      next = rewriteApiBase(next, apiBase);
      rewrittenAssets += 1;
    }
    next = replaceKofiAssetLinks(path.basename(file), next);
    if (next !== source) {
      fs.writeFileSync(file, next);
      changedAssets.push(file);
    }
  }
  if (!fromSource) {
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
  const copySiteTree = fromSource ? copyTree : copyTreeNoOverwrite;
  for (const dir of ["leaderboards", "patch-notes", "claim"]) {
    copySiteTree(path.join(siteDir, dir), path.join(output, dir));
  }
  const patchNotesPath = path.join(output, "patch-notes/index.html");
  fs.writeFileSync(
    patchNotesPath,
    patchNotesHtml(fs.readFileSync(patchNotesPath, "utf8"), changelogEntries, koMap),
  );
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
    copySiteTree(path.join(siteDir, "download"), path.join(output, "download"));
  }
  const latestYmlPath = path.join(output, "download/latest.yml");
  if (fs.existsSync(latestYmlPath)) {
    const stamped = stampLatestYml(
      fs.readFileSync(latestYmlPath, "utf8"),
      changelogEntries[0].build,
    );
    fs.writeFileSync(latestYmlPath, stamped);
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
    path.join(output, "claim/index.html"),
  ]) {
    assertCleanSiteHtml(file, fs.readFileSync(file, "utf8"));
    siteHtmlFiles.push(file);
  }
  for (const file of siteHtmlFiles) {
    const html = injectRuntimeConfig(fs.readFileSync(file, "utf8"), apiBase, signalUrl, build, lockId);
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
  playHtml = injectRuntimeConfig(playHtml, apiBase, signalUrl, null, lockId);
  playHtml = injectExtractionMeta(playHtml, extractorTag, null);
  // Cache-bust the boot module URL with the build id and a deterministic shim
  // content hash so edits to /shim/*.js bust 1-hour CDN/CEF caches immediately.
  const shimTag = computeShimTag(shimDir);
  playHtml = playHtml.replace(
    BOOT_TAG,
    `<script type="module" src="/boot.js?v=${encodeURIComponent(build)}-${shimTag}"></script>`,
  );
  fs.writeFileSync(path.join(output, "play/index.html"), playHtml);

  // 4. Shim at /shim/** plus /boot.js and /sw.js at the root.
  copyTreeRequired(shimDir, path.join(output, "shim"), "shim directory");
  fs.copyFileSync(path.join(shimDir, "boot.js"), path.join(output, "boot.js"));
  fs.copyFileSync(path.join(shimDir, "sw.js"), path.join(output, "sw.js"));
  // Stock boot gate status worker (saveTransfer_ra asks ../import/worker.js).
  fs.mkdirSync(path.join(output, "import"), { recursive: true });
  fs.copyFileSync(path.join(shimDir, "import-worker.js"), path.join(output, "import/worker.js"));
  const syncHtmlPath = path.join(output, "shim/sync.html");
  const syncHtml = injectRuntimeConfig(fs.readFileSync(syncHtmlPath, "utf8"), apiBase, signalUrl, null, lockId);
  fs.writeFileSync(syncHtmlPath, syncHtml);

  // 5. Setup UI under /setup/* and its transformed /setup.html entry page.
  copyTreeRequired(setupDir, path.join(output, "setup"), "setup directory");
  let setupHtml = transformSetupHtml(
    fs.readFileSync(path.join(setupDir, "index.html"), "utf8"),
    apiBase,
    signalUrl,
    build,
    lockId,
  );
  setupHtml = injectExtractionMeta(setupHtml, extractorTag, extractorParts);
  fs.writeFileSync(path.join(output, "setup.html"), setupHtml);
  // Pages clean URLs serve /setup from setup.html and /setup/ from setup/index.html;
  // keep both transformed so direct /setup/ visits are not the untransformed stock HTML.
  fs.writeFileSync(path.join(output, "setup/index.html"), setupHtml);

  // 5b. Tag every shim module URL with the deterministic shim content hash.
  stampShimImports(output, shimTag);

  // 6. Extractor worker and the pre-bundled @d2s/replay browser worker.
  fs.copyFileSync(extractWorker, path.join(output, "extract-worker.cjs"));
  {
    const workerText = fs.readFileSync(replayWorker, "utf8")
      .replaceAll("d2survivors.example", "d2s.smurfiez.com")
      .replaceAll("tips.example/your-name", "www.reddit.com/r/diablo2survivors/")
      .replaceAll("YOUR-INVITE", "QPdAMTSeNu")
      .replaceAll("analytics.example", "analytics.d2s.smurfiez.com")
      .replace(/new URL\((["'`])setup\.html([^"'`]*)\1,\s*document\.baseURI\)/g, (_, q, rest) => `new URL(${q}/setup.html${rest}${q}, location.origin)`);
    const workerHash = createHash("sha256").update(workerText).digest("hex");
    if (shouldVerifyReplay && lockId) {
      let lockWorker = null;
      try { lockWorker = JSON.parse(fs.readFileSync(replayLockPath, "utf8")).workerSha256; } catch { lockWorker = null; }
      if (lockWorker && workerHash !== lockWorker) {
        throw new Error(`build-web: deployed replay worker drift after site transforms (${workerHash} != ${lockWorker})`);
      }
    }
    fs.writeFileSync(path.join(output, "shim/replay-worker.js"), workerText);
  }

  // 7. Pages configuration files.
  fs.copyFileSync(headersSrc, path.join(output, "_headers"));
  const redirectsSrc = path.join(pagesDir, "_redirects");
  if (fs.existsSync(redirectsSrc)) fs.copyFileSync(redirectsSrc, path.join(output, "_redirects"));

  // 8. Cache-bust changed assets, compute the deterministic web client
  // revision, then write build metadata and the offline shell manifest.
  writeAssetNotFoundPages(output);
  const fingerprintedAssets = fingerprintChangedAssets(output, changedAssets);
  const webRev = computeWebRev(output, { build, lockId, shimTag });
  const playIndexOut = path.join(output, "play/index.html");
  fs.writeFileSync(playIndexOut, injectWebRev(fs.readFileSync(playIndexOut, "utf8"), webRev));
  const buildMeta = { apiBase, build, ...(lockId ? { lockId } : {}), webRev };
  fs.writeFileSync(
    path.join(output, "build.json"),
    `${JSON.stringify(buildMeta, null, 2)}\n`,
  );
  stampAppShellManifest(output, { build, lockId, shimTag, webRev });

  // 9. Safety assertions over the final tree.
  assertOutputSafety(output);

  return { output, apiBase, build, lockId, webRev, rewrittenAssets, rewrittenSiteAssets, fingerprintedAssets };
}

function parseArgs(argv) {
  const opts = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--help" || arg === "-h") {
      opts.help = true;
      continue;
    }
    if (arg === "--no-verify-lock") { opts.verifyLock = false; continue; }
    if (arg === "--verify-lock") { opts.verifyLock = true; continue; }
    if (arg === "--from-source") { opts.fromSource = true; continue; }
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
      "Usage: node tools/browser/lib/build-web.mjs --api-base <url> --build <id> [--input <dir>] [--output <dir>] [--from-source] [--verify-lock|--no-verify-lock]",
    );
    return;
  }
  const result = buildWeb(opts);
  console.log(
    `build-web: wrote ${path.relative(process.cwd(), result.output) || result.output} ` +
      `(build ${result.build}, webRev ${result.webRev}, api ${result.apiBase || "same-origin"}, ` +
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
