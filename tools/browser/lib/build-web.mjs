// Build the deployable static site tree (work/build/web) from the source-built
// artifacts produced by tools/browser/lib/build-src.mjs:
//   work/dist/web                 Vite site + game tree (landing, play, faq,
//                                 legal, privacy, leaderboards, wiki, assets)
//   work/dist/setup               setup screen + assets
//   work/dist/extract-worker.cjs  browser extractor
//   work/dist/kit                 replay kit
//
//   node tools/browser/lib/build-web.mjs --api-base <url> --build <id>
//     [--input <dir>] [--output <dir>] [--no-verify-kit]
//
// Defaults: --input  work/dist/web
//           --output work/build/web
//
// The fork's game/landing/wiki features live in TypeScript source, so no
// minified-bundle regex patching is done here. This step only copies the
// Vite tree and applies page-level wiring: the root /?sync= forward, play
// boot shim + build id, runtime config on every HTML page and sync.html, setup
// HTML rewrite/CSP/sync link/bootstrap, shim/boot/sw/import worker, extract
// worker, replay kit and Pages _headers/_redirects. Safety assertions fail
// loudly if the built output still contains Ko-fi references, /cdn-cgi/, a
// relative setup.html link (document.baseURI + setup.html), or if _headers
// lost microphone=(self).
//
// The replay kit is verified against kit.lock.json by default; a hash/commit
// mismatch fails the build. --no-verify-kit opts out explicitly for local
// verification when the lock has not been updated yet.
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import {
  transformPlayHtml,
  injectBuild,
  injectRuntimeConfig,
  transformSetupHtml,
  hasRelativeSetupLink,
} from "./transform.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(HERE, "../../..");

export const DEFAULTS = Object.freeze({
  input: path.join(REPO_ROOT, "work/dist/web"),
  output: path.join(REPO_ROOT, "work/build/web"),
  shimDir: path.join(REPO_ROOT, "tools/browser/shim"),
  setupDir: path.join(REPO_ROOT, "work/dist/setup"),
  extractWorker: path.join(REPO_ROOT, "work/dist/extract-worker.cjs"),
  kitDir: path.join(REPO_ROOT, "work/dist/kit"),
  lockPath: path.join(REPO_ROOT, "kit.lock.json"),
  pagesDir: path.join(REPO_ROOT, "tools/browser/deploy/pages"),
});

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
    throw new Error(
      `build-web: replay kit drift against ${lockPath}: ${drift.join("; ")} ` +
        "(update kit.lock.json from the rebuilt kit, or pass --no-verify-kit for a non-release build)",
    );
  }
  return lock;
}

function resolveOption(value, fallback) {
  if (value === undefined || value === null || value === "") return fallback;
  return path.resolve(String(value));
}

const SAFE_SCAN_EXTENSIONS = new Set([".html", ".htm", ".js", ".mjs", ".cjs", ".txt", ".xml"]);
const KOFI_RE = /ko-fi|kofi/i;
const CDN_CGI = "/cdn-cgi/";
const PLACEHOLDER_RE =
  /d2survivors\.example|OPERATOR NAME|OPERATOR COUNTRY|your-name|your-org\/d2-survivors|YOUR-INVITE|tips\.example|social\.example|author\.example|analytics\.example|example\.d2survivors\.desktop/;
const SHIM_RELATIVE_IMPORT_RE = /^\s*(?:import|export)\b[^;\n]*\bfrom\s*["'](\.[^"']+)["']/gm;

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
        throw new Error(`build-web: broken relative import ${spec} in ${rel}`);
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
    if (KOFI_RE.test(text)) {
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

function assertHeaders(headersPath) {
  requireFile(headersPath, "Pages _headers");
  const text = fs.readFileSync(headersPath, "utf8");
  if (!text.includes("microphone=(self)")) {
    throw new Error(
      "build-web: Pages _headers is missing Permissions-Policy microphone=(self) for /shim/sync.html",
    );
  }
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
 * }} [options]
 * @returns {{output: string, apiBase: string, build: string, kitId: string | null}}
 */
export function buildWeb(options = {}) {
  const input = resolveOption(options.input, DEFAULTS.input);
  const output = resolveOption(options.output, DEFAULTS.output);
  const shimDir = resolveOption(options.shimDir, DEFAULTS.shimDir);
  const setupDir = resolveOption(options.setupDir, DEFAULTS.setupDir);
  const extractWorker = resolveOption(options.extractWorker, DEFAULTS.extractWorker);
  const kitDir = resolveOption(options.kitDir, DEFAULTS.kitDir);
  const pagesDir = resolveOption(options.pagesDir, DEFAULTS.pagesDir);

  let inputStat;
  try {
    inputStat = fs.statSync(input);
  } catch {
    throw new Error(
      `build-web: source-built web input not found: ${input} - run node tools/browser/lib/build-src.mjs first`,
    );
  }
  if (!inputStat.isDirectory()) {
    throw new Error(
      `build-web: source-built web input is not a directory: ${input} - run node tools/browser/lib/build-src.mjs first`,
    );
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
  requireDir(path.join(input, "assets"), "assets directory");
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
  const explicitLockPath =
    options.lockPath !== undefined && options.lockPath !== null && options.lockPath !== "";
  const coLocatedLock = path.join(kitDir, "kit.lock.json");
  const shouldVerifyKit =
    options.verifyKit === true ||
    (options.verifyKit !== false &&
      (kitDir === defaultKitDir || explicitLockPath || fs.existsSync(coLocatedLock)));
  let kitId = null;
  const lockPath = explicitLockPath
    ? path.resolve(String(options.lockPath))
    : kitDir === defaultKitDir
      ? path.resolve(DEFAULTS.lockPath)
      : coLocatedLock;
  if (shouldVerifyKit) {
    kitId = verifyKitLock(kitDir, lockPath).kitId;
  } else if (options.verifyKit === false && fs.existsSync(lockPath)) {
    // A source-built kit carries no lock of its own; keep the live server's
    // kit id so pages still match the replay kit the server expects.
    const lock = JSON.parse(fs.readFileSync(lockPath, "utf8"));
    if (typeof lock.kitId === "string" && lock.kitId) kitId = lock.kitId;
  }
  const headersSrc = path.join(pagesDir, "_headers");
  assertHeaders(headersSrc);

  // Clean recreate: deterministic output with no stale files from older builds.
  fs.rmSync(output, { recursive: true, force: true });
  fs.mkdirSync(output, { recursive: true });

  // 1. Copy the source-built Vite tree byte-for-byte.
  copyTree(input, output);

  // 2. Root sync forward on the landing page.
  const rootIndexPath = path.join(output, "index.html");
  requireFile(rootIndexPath, "site index.html");
  fs.writeFileSync(rootIndexPath, injectRootSyncForward(fs.readFileSync(rootIndexPath, "utf8")));

  // 3. Play page: module -> /boot.js, fork build id, runtime config.
  let playHtml = transformPlayHtml(fs.readFileSync(playIndexSrc, "utf8"));
  playHtml = injectBuild(playHtml, build);
  playHtml = injectRuntimeConfig(playHtml, apiBase, signalUrl, null, kitId);
  const playOutPath = path.join(output, "play/index.html");
  fs.writeFileSync(playOutPath, playHtml);

  // 4. Shim at /shim/** plus /boot.js and /sw.js at the root.
  copyTreeRequired(shimDir, path.join(output, "shim"), "shim directory");
  fs.copyFileSync(path.join(shimDir, "boot.js"), path.join(output, "boot.js"));
  fs.copyFileSync(path.join(shimDir, "sw.js"), path.join(output, "sw.js"));
  // Stock boot gate status worker (saveTransfer_ra asks ../import/worker.js).
  fs.mkdirSync(path.join(output, "import"), { recursive: true });
  fs.copyFileSync(path.join(shimDir, "import-worker.js"), path.join(output, "import/worker.js"));
  const syncHtmlPath = path.join(output, "shim/sync.html");
  const syncHtml = injectRuntimeConfig(
    fs.readFileSync(syncHtmlPath, "utf8"),
    apiBase,
    signalUrl,
    null,
    kitId,
  );
  fs.writeFileSync(syncHtmlPath, syncHtml);

  // 5. Setup UI under /setup/* and its transformed /setup.html entry page.
  copyTreeRequired(setupDir, path.join(output, "setup"), "setup directory");
  const setupHtml = transformSetupHtml(fs.readFileSync(path.join(setupDir, "index.html"), "utf8"), {
    apiBase,
    signalUrl,
    build,
    kitId,
  });
  const setupOutPath = path.join(output, "setup.html");
  fs.writeFileSync(setupOutPath, setupHtml);
  // Pages clean URLs serve /setup from setup.html and /setup/ from setup/index.html;
  // keep both transformed so direct /setup/ visits are not the untransformed HTML.
  const setupIndexPath = path.join(output, "setup/index.html");
  fs.writeFileSync(setupIndexPath, setupHtml);

  // 6. Extractor worker and replay kit.
  fs.copyFileSync(extractWorker, path.join(output, "extract-worker.cjs"));
  copyTreeRequired(kitDir, path.join(output, "kit"), "replay kit directory");

  // 7. Pages configuration files.
  fs.copyFileSync(headersSrc, path.join(output, "_headers"));
  const redirectsSrc = path.join(pagesDir, "_redirects");
  if (fs.existsSync(redirectsSrc)) fs.copyFileSync(redirectsSrc, path.join(output, "_redirects"));

  // 8. Runtime config on every other HTML page (landing, FAQ, legal, privacy,
  // leaderboards, wiki...) before </head>. play/setup/sync already have it.
  const handledHtml = new Set([playOutPath, setupOutPath, setupIndexPath, syncHtmlPath]);
  for (const file of walkFiles(output)) {
    if (!file.endsWith(".html") || handledHtml.has(file)) continue;
    const html = fs.readFileSync(file, "utf8");
    if (html.includes("window.__d2ApiBase")) continue;
    fs.writeFileSync(file, injectRuntimeConfig(html, apiBase, signalUrl, null, kitId));
  }

  // 9. Safety assertions over the final tree.
  assertOutputSafety(output);

  // 10. Deterministic build metadata.
  const buildMeta = kitId ? { apiBase, build, kitId } : { apiBase, build };
  fs.writeFileSync(
    path.join(output, "build.json"),
    `${JSON.stringify(buildMeta, null, 2)}\n`,
  );

  return { output, apiBase, build, kitId };
}

function parseArgs(argv) {
  const opts = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--help" || arg === "-h") {
      opts.help = true;
      continue;
    }
    if (arg === "--no-verify-kit") {
      opts.verifyKit = false;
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
      "Usage: node tools/browser/lib/build-web.mjs --api-base <url> --build <id> " +
        "[--input <dir>] [--output <dir>] [--no-verify-kit]",
    );
    return;
  }
  const result = buildWeb(opts);
  console.log(
    `build-web: wrote ${path.relative(process.cwd(), result.output) || result.output} ` +
      `(build ${result.build}, api ${result.apiBase || "same-origin"}${result.kitId ? `, kit ${result.kitId}` : ""})`,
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
