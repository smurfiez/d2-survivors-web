import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { buildWeb, DEFAULTS, REPO_ROOT, STOCK_API } from "../lib/build-web.mjs";

const API = "https://d2s-api.example.com";
const BUILD = "20261222.1-fork.1";

function write(file, content) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}

const PLAY_ORIGINAL =
  '<!doctype html>\n<html><head></head><body>\n' +
  '<script type="module" crossorigin src="../assets/game-AbC123.js"></script>\n' +
  "</body></html>\n";

const SETUP_ORIGINAL =
  '<!doctype html>\n<html><head>\n' +
  '<meta http-equiv="Content-Security-Policy" content="default-src \'self\'; style-src \'self\' \'unsafe-inline\'; font-src \'self\'" />\n' +
  '<link rel="stylesheet" href="setup.css" />\n' +
  '<script type="module" src="setup.js"></script>\n' +
  '</head><body><main>\n' +
  '<img class="icon" src="icon-512.png" alt="" />\n' +
  '<p class="legal">legal</p>\n' +
  "</main></body></html>\n";

const SYNC_ORIGINAL =
  '<!doctype html>\n<html><head>\n<title>sync</title>\n</head><body><main></main>\n' +
  '<script src="/shim/vendor/qrcode.js"></script>\n' +
  '<script type="module" src="/shim/sync.js"></script>\n' +
  "</body></html>\n";

const STOCK_ASSET =
  'const a = "https://api.d2survivors.lol/v1/x"; const b = "https://api.d2survivors.lol";\n';
const GAME_ASSET = 'export const game = "game-only";\n';
const GAME_UI_ASSET =
  "ownFiles: () => lang_g(() => location.assign(new URL(`setup.html`, document.baseURI))),\n" +
  "ok: () => lang_g(() => location.assign(new URL(`setup.html?use=hosted`, document.baseURI))),\n";
const SCREENS_ASSET =
  "let v2127 = v2121.online ? [fn2126(`PLAY ONLINE`, v2124.playOnline ?? v2124.online), fn2126(`PLAY OFFLINE`, v2124.offline)] : [fn2126(`PLAY`, v2124.offline)];\n" +
  "...(v1863.replays ? [{ label: `HELP CHECK RUNS`, toggle: `replays`, hint: str190 }] : []), ...(v1864 && v1863.files ? [{ label: `GAME FILES`, files: true, hint: `Where art and sound come from` }] : []), obj192];\n" +
  "if (v2347.files) { lang_g(() => location.assign(new URL(`setup.html`, document.baseURI))); }\n";
const OTHER_ASSET = 'export const other = "no-api";\n';
const DEEP_ASSET = 'export const deep = "https://api.d2survivors.lol";\n';
const PNG_BYTES = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x00, 0xff, 0x10]);

function makeFixture(t) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "d2s-build-web-"));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const fx = {
    tmp,
    web: path.join(tmp, "web"),
    setup: path.join(tmp, "setup"),
    shim: path.join(tmp, "shim"),
    extractWorker: path.join(tmp, "extract-worker.cjs"),
    kit: path.join(tmp, "kit"),
    pages: path.join(tmp, "pages"),
    output: path.join(tmp, "out/web"),
  };
  write(path.join(fx.web, "play/index.html"), PLAY_ORIGINAL);
  write(path.join(fx.web, "play/keep.json"), '{"keep":true}\n');
  write(path.join(fx.web, "assets/game-AbC123.js"), GAME_ASSET);
  write(path.join(fx.web, "assets/Game-Ui456.js"), GAME_UI_ASSET);
  write(path.join(fx.web, "assets/screens-Scn123.js"), SCREENS_ASSET);
  write(path.join(fx.web, "assets/site-Xyz789.js"), STOCK_ASSET);
  write(path.join(fx.web, "assets/other-NoApi.js"), OTHER_ASSET);
  write(path.join(fx.web, "assets/nested/deep-Test.js"), DEEP_ASSET);
  fs.writeFileSync(path.join(fx.web, "assets/logo.png"), PNG_BYTES);
  write(path.join(fx.web, "download/readme.txt"), "download tree\n");

  write(path.join(fx.setup, "index.html"), SETUP_ORIGINAL);
  write(path.join(fx.setup, "setup.css"), "body{}\n");
  write(path.join(fx.setup, "setup.js"), "export const setup = 1;\n");
  write(path.join(fx.setup, "icon-512.png"), PNG_BYTES);
  write(path.join(fx.setup, "fonts/a.woff2"), PNG_BYTES);

  write(path.join(fx.shim, "boot.js"), "// boot\n");
  write(path.join(fx.shim, "sw.js"), "// sw\n");
  write(
    path.join(fx.shim, "import-worker.js"),
    fs.readFileSync(path.join(REPO_ROOT, "tools/browser/shim/import-worker.js"), "utf8"),
  );
  write(path.join(fx.shim, "index.js"), "export async function initSetup(){}\n");
  write(path.join(fx.shim, "sync.js"), "export const sync = 1;\n");
  write(path.join(fx.shim, "sync.html"), SYNC_ORIGINAL);
  write(path.join(fx.shim, "vendor/qrcode.js"), "// qr\n");
  write(path.join(fx.shim, "extract/setup-deps.js"), "export const deps = 1;\n");

  write(fx.extractWorker, "module.exports = {};\n");
  write(path.join(fx.kit, "kit.json"), '{"format":"d2s-replay-kit/1"}\n');
  write(path.join(fx.kit, "public/site.json"), '{"ok":true}\n');
  write(path.join(fx.kit, "tools/replay/worker.mjs"), "// worker\n");

  write(path.join(fx.pages, "_headers"), "# fixture\n/setup.html\n  Cross-Origin-Opener-Policy: same-origin\n");
  write(path.join(fx.pages, "_redirects"), "/ /play/ 302\n");
  return fx;
}

function optionsFor(fx, extra = {}) {
  return {
    input: fx.web,
    output: fx.output,
    shimDir: fx.shim,
    setupDir: fx.setup,
    extractWorker: fx.extractWorker,
    kitDir: fx.kit,
    pagesDir: fx.pages,
    apiBase: API,
    build: BUILD,
    ...extra,
  };
}

function read(out, rel) {
  return fs.readFileSync(path.join(out, rel), "utf8");
}

function snapshot(dir) {
  const files = [];
  const walk = (current, rel) => {
    const entries = fs
      .readdirSync(current, { withFileTypes: true })
      .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    for (const entry of entries) {
      const nextRel = rel ? `${rel}/${entry.name}` : entry.name;
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) walk(full, nextRel);
      else {
        const bytes = fs.readFileSync(full);
        files.push([nextRel, createHash("sha256").update(bytes).digest("hex")]);
      }
    }
  };
  walk(dir, "");
  return files;
}

const escapeRe = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const API_HOST = new URL(API).host;
const CONFIG_RE_API = new RegExp(
  `window\\.__d2ApiBase = "${escapeRe(API)}"; window\\.__d2SignalUrl = "wss://${escapeRe(API_HOST)}/ws-signal";`,
);

test("missing deminified input fails with the tools/deminify hint", (t) => {
  const fx = makeFixture(t);
  assert.throws(
    () => buildWeb(optionsFor(fx, { input: path.join(fx.tmp, "nope") })),
    /run tools\/deminify first/,
  );
  assert.throws(
    () => buildWeb(optionsFor(fx, { input: path.join(fx.web, "play/index.html") })),
    /run tools\/deminify first/,
  );
  assert.equal(fs.existsSync(fx.output), false);
});

test("rejects output overlapping the input directory in either direction", (t) => {
  const fx = makeFixture(t);
  assert.throws(() => buildWeb(optionsFor(fx, { output: fx.web })), /must not overlap/);
  assert.throws(
    () => buildWeb(optionsFor(fx, { output: path.join(fx.web, "build") })),
    /must not overlap/,
  );
  assert.throws(() => buildWeb(optionsFor(fx, { output: path.dirname(fx.web) })), /must not overlap/);
  assert.equal(fs.existsSync(path.join(fx.web, "build")), false);
  assert.equal(fs.existsSync(path.join(fx.web, "play/index.html")), true);
});

test("CLI reports the missing deminified input error", (t) => {
  const fx = makeFixture(t);
  const res = spawnSync(
    process.execPath,
    [
      path.join(REPO_ROOT, "tools/browser/lib/build-web.mjs"),
      "--api-base",
      API,
      "--build",
      BUILD,
      "--input",
      path.join(fx.tmp, "missing"),
      "--output",
      path.join(fx.tmp, "cli-out"),
    ],
    { encoding: "utf8" },
  );
  assert.notEqual(res.status, 0);
  assert.match(res.stderr, /run tools\/deminify first/);
  assert.equal(fs.existsSync(path.join(fx.tmp, "cli-out")), false);
});

test("builds a complete Pages tree with all transforms", (t) => {
  const fx = makeFixture(t);
  fs.mkdirSync(fx.output, { recursive: true });
  fs.writeFileSync(path.join(fx.output, "stale.txt"), "old\n");

  const result = buildWeb(optionsFor(fx));
  assert.equal(result.output, fx.output);
  assert.equal(result.apiBase, API);
  assert.equal(result.build, BUILD);
  assert.equal(result.rewrittenAssets, 2);
  assert.equal(fs.existsSync(path.join(fx.output, "stale.txt")), false);

  // Input tree is copied; untouched files keep exact bytes.
  assert.equal(read(fx.output, "play/keep.json"), '{"keep":true}\n');
  assert.equal(read(fx.output, "download/readme.txt"), "download tree\n");
  assert.deepEqual(fs.readFileSync(path.join(fx.output, "assets/logo.png")), PNG_BYTES);
  assert.equal(read(fx.output, "assets/game-AbC123.js"), GAME_ASSET);
  assert.equal(read(fx.output, "assets/other-NoApi.js"), OTHER_ASSET);
  // Input tree itself is never modified.
  assert.equal(read(fx.web, "assets/site-Xyz789.js"), STOCK_ASSET);
  assert.equal(read(fx.web, "assets/screens-Scn123.js"), SCREENS_ASSET);
  assert.equal(read(fx.web, "assets/Game-Ui456.js"), GAME_UI_ASSET);
  assert.equal(read(fx.web, "play/index.html"), PLAY_ORIGINAL);

  // Game UI transforms patch screens-* and Game-* assets (case-sensitive).
  const screens = read(fx.output, "assets/screens-Scn123.js");
  assert.ok(screens.includes("PLAY ON MOBILE"));
  assert.equal(screens.includes("HELP CHECK RUNS"), false);
  assert.ok(screens.includes("new URL(`/setup.html`, location.origin)"));
  const gameUi = read(fx.output, "assets/Game-Ui456.js");
  assert.ok(
    gameUi.includes(
      "mobile: () => lang_g(() => location.assign(new URL(`/shim/sync.html?mode=send&from=play`, location.origin))),",
    ),
  );
  assert.ok(gameUi.includes("new URL(`/setup.html?use=hosted`, location.origin)"));

  // Only assets holding the stock constant are rewritten (recursively).
  const site = read(fx.output, "assets/site-Xyz789.js");
  assert.equal(site.includes(STOCK_API), false);
  assert.equal((site.match(new RegExp(API.replace(/[.]/g, "\\."), "g")) ?? []).length, 2);
  const deep = read(fx.output, "assets/nested/deep-Test.js");
  assert.equal(deep.includes(STOCK_API), false);
  assert.equal((deep.match(new RegExp(API.replace(/[.]/g, "\\."), "g")) ?? []).length, 1);

  // Play page: module -> boot, build id, runtime config, all before boot.js.
  const play = read(fx.output, "play/index.html");
  assert.match(play, /window\.__d2GameModule = "\/assets\/game-AbC123\.js"/);
  assert.match(play, /window\.__d2Build = "20261222\.1-fork\.1"/);
  assert.match(play, CONFIG_RE_API);
  assert.equal(play.includes('src="../assets/game-'), false);
  assert.equal(play.split('<script type="module" src="/boot.js"></script>').length - 1, 1);
  const pModule = play.indexOf("__d2GameModule");
  const pBuild = play.indexOf("window.__d2Build");
  const pConfig = play.indexOf("window.__d2ApiBase");
  const pBoot = play.indexOf('<script type="module" src="/boot.js"></script>');
  assert.ok(pModule !== -1 && pModule < pBuild && pBuild < pConfig && pConfig < pBoot);

  // Setup page and assets.
  const setup = read(fx.output, "setup.html");
  assert.equal(read(fx.output, "setup/index.html"), setup);
  assert.ok(setup.includes('href="/setup/setup.css"'));
  assert.ok(setup.includes('src="/setup/setup.js"'));
  assert.ok(setup.includes('src="/setup/icon-512.png"'));
  assert.equal(setup.includes('href="setup.css"'), false);
  assert.match(setup, /script-src 'self' 'unsafe-inline'/);
  assert.match(setup, /style-src 'self' 'unsafe-inline'/);
  assert.match(setup, new RegExp(`connect-src 'self' ${API.replace(/[.]/g, "\\.")}`));
  assert.match(setup, CONFIG_RE_API);
  assert.match(setup, /window\.__d2Build = "20261222\.1-fork\.1";/);
  assert.ok(setup.includes('href="/shim/sync.html"'));
  assert.ok(setup.indexOf('href="/shim/sync.html"') < setup.indexOf('<p class="legal"'));
  const bootstrap =
    '<script type="module">import { initSetup } from "/shim/index.js?v=2"; await initSetup();</script>';
  assert.equal(setup.split(bootstrap).length - 1, 1);
  const sConfig = setup.indexOf("window.__d2ApiBase");
  const sBootstrap = setup.indexOf(bootstrap);
  const sScript = setup.indexOf('<script type="module" src="/setup/setup.js"></script>');
  assert.ok(sConfig !== -1 && sConfig < sBootstrap && sBootstrap < sScript);
  assert.equal(read(fx.output, "setup/setup.css"), "body{}\n");
  assert.equal(read(fx.output, "setup/setup.js"), "export const setup = 1;\n");
  assert.equal(read(fx.output, "setup/index.html"), setup);

  // Shim, root boot/sw, sync runtime config, extract worker, replay kit.
  assert.equal(read(fx.output, "shim/boot.js"), "// boot\n");
  assert.equal(read(fx.output, "boot.js"), "// boot\n");
  assert.equal(read(fx.output, "sw.js"), "// sw\n");
  const importWorkerSource = fs.readFileSync(
    path.join(REPO_ROOT, "tools/browser/shim/import-worker.js"),
    "utf8",
  );
  assert.equal(read(fx.output, "import/worker.js"), importWorkerSource);
  assert.equal(/^\s*(?:export|import)\b/m.test(importWorkerSource), false);
  assert.doesNotThrow(() => new Function(importWorkerSource));
  assert.equal(read(fx.output, "shim/index.js"), "export async function initSetup(){}\n");
  assert.equal(read(fx.output, "shim/vendor/qrcode.js"), "// qr\n");
  assert.equal(read(fx.output, "shim/extract/setup-deps.js"), "export const deps = 1;\n");
  assert.equal(read(fx.output, "extract-worker.cjs"), "module.exports = {};\n");
  assert.equal(read(fx.output, "kit/kit.json"), '{"format":"d2s-replay-kit/1"}\n');
  assert.equal(read(fx.output, "kit/public/site.json"), '{"ok":true}\n');
  assert.equal(read(fx.output, "kit/tools/replay/worker.mjs"), "// worker\n");
  const sync = read(fx.output, "shim/sync.html");
  assert.match(sync, CONFIG_RE_API);
  const yConfig = sync.indexOf("window.__d2ApiBase");
  const yHead = sync.indexOf("</head>");
  const yScript = sync.indexOf('<script type="module" src="/shim/sync.js"></script>');
  const yQr = sync.indexOf('<script src="/shim/vendor/qrcode.js"></script>');
  assert.ok(yConfig !== -1 && yHead !== -1 && yScript !== -1 && yQr !== -1);
  assert.ok(yConfig < yHead && yConfig < yScript && yConfig < yQr);

  // Pages files and deterministic build metadata.
  assert.equal(
    read(fx.output, "_headers"),
    "# fixture\n/setup.html\n  Cross-Origin-Opener-Policy: same-origin\n",
  );
  assert.equal(read(fx.output, "_redirects"), "/ /play/ 302\n");
  const rawBuild = read(fx.output, "build.json");
  assert.ok(rawBuild.endsWith("\n"));
  assert.equal(rawBuild.startsWith('{\n  "apiBase": "'), true);
  assert.deepEqual(JSON.parse(rawBuild), { apiBase: API, build: BUILD });
});

test("repeated builds are byte-identical and clean stale files", (t) => {
  const fx = makeFixture(t);
  const outA = path.join(fx.tmp, "out-a");
  const outB = path.join(fx.tmp, "out-b");
  buildWeb(optionsFor(fx, { output: outA }));
  buildWeb(optionsFor(fx, { output: outB }));
  assert.deepEqual(snapshot(outA), snapshot(outB));

  // Rebuilding into an existing output removes stale files and matches exactly.
  fs.writeFileSync(path.join(outA, "stale.txt"), "stale\n");
  buildWeb(optionsFor(fx, { output: outA }));
  assert.equal(fs.existsSync(path.join(outA, "stale.txt")), false);
  assert.deepEqual(snapshot(outA), snapshot(outB));
});

test("empty api base leaves assets and signal URL unset for runtime derivation", (t) => {
  const fx = makeFixture(t);
  const result = buildWeb(optionsFor(fx, { apiBase: "", build: "build-empty" }));
  assert.equal(result.apiBase, "");
  assert.equal(result.rewrittenAssets, 0);
  assert.equal(read(fx.output, "assets/site-Xyz789.js"), STOCK_ASSET);
  assert.equal(read(fx.output, "assets/nested/deep-Test.js"), DEEP_ASSET);
  const play = read(fx.output, "play/index.html");
  assert.match(play, /<script>window\.__d2ApiBase = ""; window\.__d2SignalUrl = "";<\/script>/);
  const setup = read(fx.output, "setup.html");
  assert.match(setup, /script-src 'self' 'unsafe-inline'/);
  assert.equal(setup.includes("connect-src"), false);
  assert.match(setup, /<script>window\.__d2ApiBase = ""; window\.__d2SignalUrl = ""; window\.__d2Build = "build-empty";<\/script>/);
  const sync = read(fx.output, "shim/sync.html");
  assert.match(sync, /<script>window\.__d2ApiBase = ""; window\.__d2SignalUrl = "";<\/script>/);
  assert.deepEqual(JSON.parse(read(fx.output, "build.json")), {
    apiBase: "",
    build: "build-empty",
  });
});

test("setup CSP transform adds unsafe-inline to an existing script-src and allows touch.css", (t) => {
  const fx = makeFixture(t);
  write(
    path.join(fx.setup, "index.html"),
    SETUP_ORIGINAL.replace(
      "default-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'",
      "default-src 'self'; script-src 'self'; font-src 'self'",
    ),
  );
  buildWeb(optionsFor(fx));
  const setup = read(fx.output, "setup.html");
  assert.match(setup, /script-src 'self' 'unsafe-inline'/);
  assert.match(setup, /style-src 'self' 'unsafe-inline'/);

  const fxNonce = makeFixture(t);
  write(
    path.join(fxNonce.setup, "index.html"),
    SETUP_ORIGINAL.replace(
      "default-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'",
      "default-src 'self'; script-src 'nonce-abc123'",
    ),
  );
  assert.throws(() => buildWeb(optionsFor(fxNonce)), /nonce\/hash|unsafe-inline/);
});

test("stock api base keeps assets unchanged and derives the stock signal URL", (t) => {
  const fx = makeFixture(t);
  const result = buildWeb(optionsFor(fx, { apiBase: `${STOCK_API}/`, build: "build-stock" }));
  assert.equal(result.apiBase, STOCK_API);
  assert.equal(result.rewrittenAssets, 2);
  assert.equal(read(fx.output, "assets/site-Xyz789.js"), STOCK_ASSET);
  assert.equal(read(fx.output, "assets/nested/deep-Test.js"), DEEP_ASSET);
  const play = read(fx.output, "play/index.html");
  assert.match(
    play,
    /<script>window\.__d2ApiBase = "https:\/\/api\.d2survivors\.lol"; window\.__d2SignalUrl = "wss:\/\/api\.d2survivors\.lol\/ws-signal";<\/script>/,
  );
});

test("fails loudly when api-base differs from stock and no asset holds the constant", (t) => {
  const fx = makeFixture(t);
  write(path.join(fx.web, "assets/site-Xyz789.js"), OTHER_ASSET);
  fs.rmSync(path.join(fx.web, "assets/nested/deep-Test.js"));
  assert.throws(() => buildWeb(optionsFor(fx)), /game build changed/);
});

test("fails loudly when required game UI transforms are missing or anchors moved", (t) => {
  const missing = makeFixture(t);
  fs.rmSync(path.join(missing.web, "assets/screens-Scn123.js"));
  assert.throws(
    () => buildWeb(optionsFor(missing)),
    /missing game transforms: play-on-mobile/,
  );

  const corrupted = makeFixture(t);
  write(
    path.join(corrupted.web, "assets/screens-Scn123.js"),
    SCREENS_ASSET.replace("PLAY ONLINE", "PLAY NOW"),
  );
  assert.throws(() => buildWeb(optionsFor(corrupted)), /PLAY ON MOBILE|game build changed/);
});

test("fails loudly when an unhandled asset still has a relative setup link", (t) => {
  const fx = makeFixture(t);
  write(
    path.join(fx.web, "assets/extra-Test.js"),
    "location.assign(new URL(`setup.html`, document.baseURI));\n",
  );
  assert.throws(() => buildWeb(optionsFor(fx)), /game build changed/);
});

test("fails loudly when play or setup anchors are missing", (t) => {
  const fx = makeFixture(t);

  // Play page without the game module script tag.
  write(path.join(fx.web, "play/index.html"), "<!doctype html><html><head></head><body></body></html>");
  assert.throws(() => buildWeb(optionsFor(fx)), /game script tag not found/);
  write(path.join(fx.web, "play/index.html"), PLAY_ORIGINAL);

  // Missing setup index.
  fs.rmSync(path.join(fx.setup, "index.html"));
  assert.throws(() => buildWeb(optionsFor(fx)), /missing setup\/index\.html/);
  write(path.join(fx.setup, "index.html"), SETUP_ORIGINAL);

  // Setup page without its CSP meta tag.
  write(
    path.join(fx.setup, "index.html"),
    SETUP_ORIGINAL.replace(/<meta http-equiv="Content-Security-Policy"[^>]*>\n/, ""),
  );
  assert.throws(() => buildWeb(optionsFor(fx)), /setup CSP meta tag not found/);

  // Setup page without the setup bundle script tag.
  write(
    path.join(fx.setup, "index.html"),
    SETUP_ORIGINAL.replace('<script type="module" src="setup.js"></script>', ""),
  );
  assert.throws(() => buildWeb(optionsFor(fx)), /setup script tag not found/);
});

test("deploy assets: Pages headers, deploy script and Linux notes", () => {
  const pagesDir = DEFAULTS.pagesDir;
  const headers = fs.readFileSync(path.join(pagesDir, "_headers"), "utf8");
  const blocks = new Map();
  let current = null;
  for (const line of headers.split("\n")) {
    if (!line.trim() || line.trim().startsWith("#")) continue;
    if (!/^\s/.test(line)) {
      current = line.trim();
      blocks.set(current, {});
    } else if (current) {
      const idx = line.indexOf(":");
      blocks.get(current)[line.slice(0, idx).trim().toLowerCase()] = line.slice(idx + 1).trim();
    }
  }
  const isolatedPaths = ["/setup.html", "/setup", "/setup/*", "/shim/extract/extractor.worker.js"];
  for (const setupPath of isolatedPaths) {
    const h = blocks.get(setupPath);
    assert.ok(h, `${setupPath} block present`);
    assert.equal(h["cross-origin-opener-policy"], "same-origin");
    assert.equal(h["cross-origin-embedder-policy"], "require-corp");
  }
  assert.match(blocks.get("/play/*")["cache-control"], /no-cache/);
  assert.match(blocks.get("/assets/*")["cache-control"], /immutable/);
  assert.match(blocks.get("/shim/*")["cache-control"], /no-cache/);
  assert.match(blocks.get("/boot.js")["cache-control"], /no-cache/);
  assert.match(blocks.get("/sw.js")["cache-control"], /no-cache/);
  for (const [routePath, h] of blocks) {
    if (isolatedPaths.includes(routePath)) continue;
    assert.equal(h["cross-origin-opener-policy"], undefined, `COOP only on setup (${routePath})`);
    assert.equal(h["cross-origin-embedder-policy"], undefined, `COEP only on setup (${routePath})`);
  }

  const deploySh = path.join(pagesDir, "deploy.sh");
  const stat = fs.statSync(deploySh);
  assert.notEqual(stat.mode & 0o111, 0, "deploy.sh is executable");
  const syntax = spawnSync("bash", ["-n", deploySh], { encoding: "utf8" });
  assert.equal(syntax.status, 0, syntax.stderr);
  const help = spawnSync("bash", [deploySh, "--help"], { encoding: "utf8" });
  assert.equal(help.status, 0, help.stderr);
  assert.match(help.stdout, /--api-base/);
  const sh = fs.readFileSync(deploySh, "utf8");
  assert.match(sh, /set -euo pipefail/);
  assert.match(sh, /node tools\/browser\/lib\/build-web\.mjs --api-base "\$API_BASE" --build "\$BUILD_ID"/);
  assert.match(sh, /npx wrangler pages deploy work\/build\/web --project-name "\$PROJECT_NAME"/);

  const linuxNotes = fs.readFileSync(path.join(pagesDir, "../linux/README.md"), "utf8");
  assert.match(linuxNotes, /D2S_CORS_ORIGINS/);
  assert.match(linuxNotes, /D2S_WEB_ORIGINS/);
  assert.match(linuxNotes, /\/ws-signal/);
  assert.match(linuxNotes, /\/v1\/files\/attest/);
});

test("deploy.sh resolves the repo root and invokes build-web and wrangler from it", (t) => {
  const pagesDir = DEFAULTS.pagesDir;
  // tools/browser/deploy/pages -> 4 levels up is the repo root.
  assert.equal(path.resolve(pagesDir, "../../../.."), REPO_ROOT);
  const deploySh = path.join(pagesDir, "deploy.sh");
  const sh = fs.readFileSync(deploySh, "utf8");
  assert.match(sh, /REPO_ROOT="\$\(cd "\$SCRIPT_DIR\/\.\.\/\.\.\/\.\.\/\.\." && pwd\)"/);

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "d2s-deploy-sh-"));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const bin = path.join(tmp, "bin");
  const capture = path.join(tmp, "capture");
  fs.mkdirSync(bin, { recursive: true });
  fs.mkdirSync(capture, { recursive: true });
  for (const name of ["node", "npx"]) {
    const stub = path.join(bin, name);
    write(
      stub,
      `#!/usr/bin/env bash\nset -euo pipefail\n{\n  printf '%s\\n' "$PWD"\n  printf '%s\\n' "$@"\n} > "$CAPTURE_DIR/${name}.log"\n`,
    );
    fs.chmodSync(stub, 0o755);
  }
  const res = spawnSync(
    "bash",
    [deploySh, "--api-base", API, "--build", BUILD, "--project-name", "d2s-test-pages"],
    {
      encoding: "utf8",
      env: {
        ...process.env,
        PATH: `${bin}:${process.env.PATH ?? ""}`,
        CAPTURE_DIR: capture,
      },
    },
  );
  assert.equal(res.status, 0, res.stderr);
  const nodeLog = fs.readFileSync(path.join(capture, "node.log"), "utf8").trimEnd().split("\n");
  assert.equal(nodeLog[0], REPO_ROOT);
  assert.deepEqual(nodeLog.slice(1), [
    "tools/browser/lib/build-web.mjs",
    "--api-base",
    API,
    "--build",
    BUILD,
  ]);
  const npxLog = fs.readFileSync(path.join(capture, "npx.log"), "utf8").trimEnd().split("\n");
  assert.equal(npxLog[0], REPO_ROOT);
  assert.deepEqual(npxLog.slice(1), [
    "wrangler",
    "pages",
    "deploy",
    "work/build/web",
    "--project-name",
    "d2s-test-pages",
  ]);
});
