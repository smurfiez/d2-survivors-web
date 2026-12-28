import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { buildWeb, kitHashes, DEFAULTS, REPO_ROOT } from "../lib/build-web.mjs";

const API = "https://d2s-api.example.com";
const BUILD = "20261222.1-fork.1";
const API_HOST = new URL(API).host;
const escapeRe = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const CONFIG_RE_API = new RegExp(
  `window\\.__d2ApiBase = "${escapeRe(API)}"; window\\.__d2SignalUrl = "wss://${escapeRe(API_HOST)}/ws-signal";`,
);

function write(file, content) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}

const PLAY_ORIGINAL =
  '<!doctype html>\n<html lang="en"><head>\n' +
  '<script type="module" crossorigin src="../assets/game-AbC123.js"></script>\n' +
  '<link rel="stylesheet" crossorigin href="../assets/game-AbC123.css">\n' +
  '</head><body class="no-run"><div id="hud"></div></body></html>\n';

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

const GAME_ASSET = 'export const game = "game-only";\n';
const SITE_ASSET = 'export const site = "source-built";\n';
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
  // Vite-style site + game tree.
  write(
    path.join(fx.web, "index.html"),
    '<!doctype html>\n<html lang="en"><head>\n<meta charset="UTF-8" />\n<title>Home</title>\n' +
      '<script type="module" crossorigin src="./assets/landing-Test123.js"></script>\n' +
      '</head><body class="site"><main><h1>Home page</h1></main></body></html>\n',
  );
  write(path.join(fx.web, "play/index.html"), PLAY_ORIGINAL);
  write(path.join(fx.web, "play/keep.json"), '{"keep":true}\n');
  write(
    path.join(fx.web, "faq/index.html"),
    '<!doctype html>\n<html lang="en"><head><title>FAQ</title>\n<link rel="stylesheet" crossorigin href="../assets/site-Test.css">\n' +
      '</head><body class="site"><main><p>faq body</p></main></body></html>\n',
  );
  write(
    path.join(fx.web, "privacy/index.html"),
    '<!doctype html>\n<html lang="en"><head><title>Privacy</title></head><body class="site"><main>privacy</main></body></html>\n',
  );
  write(
    path.join(fx.web, "legal/index.html"),
    '<!doctype html>\n<html lang="en"><head><title>Legal</title></head><body class="site"><main>legal</main></body></html>\n',
  );
  write(
    path.join(fx.web, "leaderboards/index.html"),
    '<!doctype html>\n<html lang="en"><head><title>Leaderboard</title></head><body class="site"><main>boards</main></body></html>\n',
  );
  write(
    path.join(fx.web, "wiki/index.html"),
    '<!doctype html>\n<html lang="en"><head><title>Wiki</title></head><body class="site"><main>wiki</main></body></html>\n',
  );
  write(
    path.join(fx.web, "wiki/page/index.html"),
    '<!doctype html>\n<html lang="en"><head><title>Wiki page</title></head><body class="site"><main>page</main></body></html>\n',
  );
  write(path.join(fx.web, "assets/game-AbC123.js"), GAME_ASSET);
  write(path.join(fx.web, "assets/game-AbC123.css"), "body{}\n");
  write(path.join(fx.web, "assets/landing-Test123.js"), SITE_ASSET);
  write(path.join(fx.web, "assets/site-Test.css"), "body{}\n");
  fs.writeFileSync(path.join(fx.web, "assets/logo.png"), PNG_BYTES);
  write(path.join(fx.web, "download/readme.txt"), "download tree\n");
  write(path.join(fx.web, "build.json"), '{"build":"dev ·test","balance":"20261224.1"}\n');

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

  write(
    path.join(fx.pages, "_headers"),
    "# fixture\n/*\n  Permissions-Policy: microphone=()\n" +
      "/setup.html\n  Cross-Origin-Opener-Policy: same-origin\n" +
      "/shim/sync.html\n  Permissions-Policy: camera=(), microphone=(self), geolocation=(), payment=(), usb=()\n",
  );
  write(path.join(fx.pages, "_redirects"), "/play /play/ 302\n");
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

test("missing source-built input fails with the build-src hint", (t) => {
  const fx = makeFixture(t);
  assert.throws(
    () => buildWeb(optionsFor(fx, { input: path.join(fx.tmp, "nope") })),
    /run node tools\/browser\/lib\/build-src\.mjs first/,
  );
  assert.throws(
    () => buildWeb(optionsFor(fx, { input: path.join(fx.web, "play/index.html") })),
    /run node tools\/browser\/lib\/build-src\.mjs first/,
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

test("CLI reports the missing input error", (t) => {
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
  assert.match(res.stderr, /run node tools\/browser\/lib\/build-src\.mjs first/);
  assert.equal(fs.existsSync(path.join(fx.tmp, "cli-out")), false);
});

test("builds a complete Pages tree from the source-built inputs", (t) => {
  const fx = makeFixture(t);
  fs.mkdirSync(fx.output, { recursive: true });
  fs.writeFileSync(path.join(fx.output, "stale.txt"), "old\n");

  const result = buildWeb(optionsFor(fx));
  assert.equal(result.output, fx.output);
  assert.equal(result.apiBase, API);
  assert.equal(result.build, BUILD);
  assert.equal(result.kitId, null);
  assert.equal(fs.existsSync(path.join(fx.output, "stale.txt")), false);

  // Input tree is copied; untouched files keep exact bytes and input is unchanged.
  assert.equal(read(fx.output, "play/keep.json"), '{"keep":true}\n');
  assert.equal(read(fx.output, "download/readme.txt"), "download tree\n");
  assert.deepEqual(fs.readFileSync(path.join(fx.output, "assets/logo.png")), PNG_BYTES);
  assert.equal(read(fx.output, "assets/game-AbC123.js"), GAME_ASSET);
  assert.equal(read(fx.output, "assets/game-AbC123.css"), "body{}\n");
  assert.equal(read(fx.output, "assets/landing-Test123.js"), SITE_ASSET);
  assert.equal(read(fx.output, "assets/site-Test.css"), "body{}\n");
  assert.equal(read(fx.web, "play/index.html"), PLAY_ORIGINAL);
  assert.equal(read(fx.web, "assets/game-AbC123.js"), GAME_ASSET);

  // Play page: module -> boot, build id, runtime config, all before boot.js.
  const play = read(fx.output, "play/index.html");
  assert.match(play, /window\.__d2GameModule = "\/assets\/game-AbC123\.js"/);
  assert.match(play, /<style[^>]*>[\s\S]*?body\.no-run #hud[^{]*\{[^}]*visibility:\s*hidden/);
  assert.match(play, /window\.__d2Build = "20261222\.1-fork\.1"/);
  assert.match(play, CONFIG_RE_API);
  assert.equal(play.includes('src="../assets/game-'), false);
  assert.equal(play.split('<script type="module" src="/boot.js"></script>').length - 1, 1);
  const pModule = play.indexOf("__d2GameModule");
  const pBuild = play.indexOf("window.__d2Build");
  const pConfig = play.indexOf("window.__d2ApiBase");
  const pBoot = play.indexOf('<script type="module" src="/boot.js"></script>');
  assert.ok(pModule !== -1 && pModule < pBuild && pBuild < pConfig && pConfig < pBoot);

  // Site HTML pages: root sync forward + runtime config before </head>.
  const siteConfig =
    `<script>window.__d2ApiBase = "${API}"; window.__d2SignalUrl = "wss://${API_HOST}/ws-signal";</script>`;
  const homeHtml = read(fx.output, "index.html");
  assert.ok(homeHtml.includes("<h1>Home page</h1>"));
  assert.ok(homeHtml.includes('location.replace("/play/" + location.search + location.hash)'));
  assert.ok(homeHtml.includes(siteConfig));
  assert.ok(homeHtml.indexOf(siteConfig) < homeHtml.indexOf("</head>"));
  for (const page of [
    "faq/index.html",
    "privacy/index.html",
    "legal/index.html",
    "leaderboards/index.html",
    "wiki/index.html",
    "wiki/page/index.html",
  ]) {
    const html = read(fx.output, page);
    assert.ok(html.includes(siteConfig), page);
    assert.ok(html.indexOf(siteConfig) < html.indexOf("</head>"), page);
  }
  assert.ok(read(fx.output, "faq/index.html").includes("faq body"));
  assert.ok(read(fx.output, "wiki/page/index.html").includes("page"));

  // Setup page and assets.
  const setup = read(fx.output, "setup.html");
  assert.equal(read(fx.output, "setup/index.html"), setup);
  assert.ok(setup.includes('href="/setup/setup.css"'));
  assert.ok(setup.includes('src="/setup/setup.js"'));
  assert.ok(setup.includes('src="/setup/icon-512.png"'));
  assert.equal(setup.includes('href="setup.css"'), false);
  assert.match(setup, /script-src 'self' 'unsafe-inline'/);
  assert.match(setup, /style-src 'self' 'unsafe-inline'/);
  assert.match(setup, new RegExp(`connect-src 'self' ${escapeRe(API)}`));
  assert.match(
    setup,
    new RegExp(
      `<script>window\\.__d2ApiBase = "${escapeRe(API)}"; window\\.__d2SignalUrl = "wss://${escapeRe(API_HOST)}/ws-signal"; window\\.__d2Build = "20261222\\.1-fork\\.1";</script>`,
    ),
  );
  assert.ok(setup.includes('href="/shim/sync.html"'));
  assert.ok(setup.indexOf('href="/shim/sync.html"') < setup.indexOf('<p class="legal"'));
  const bootstrap =
    '<script type="module">import { initSetup } from "/shim/index.js?v=3"; await initSetup();</script>';
  assert.equal(setup.split(bootstrap).length - 1, 1);
  const sConfig = setup.indexOf("window.__d2ApiBase");
  const sBootstrap = setup.indexOf(bootstrap);
  const sScript = setup.indexOf('<script type="module" src="/setup/setup.js"></script>');
  assert.ok(sConfig !== -1 && sConfig < sBootstrap && sBootstrap < sScript);
  assert.equal(read(fx.output, "setup/setup.css"), "body{}\n");
  assert.equal(read(fx.output, "setup/setup.js"), "export const setup = 1;\n");
  assert.deepEqual(fs.readFileSync(path.join(fx.output, "setup/fonts/a.woff2")), PNG_BYTES);

  // Shim, root boot/sw, sync runtime config, extract worker, replay kit.
  assert.equal(read(fx.output, "shim/boot.js"), "// boot\n");
  assert.equal(read(fx.output, "boot.js"), "// boot\n");
  assert.equal(read(fx.output, "sw.js"), "// sw\n");
  const importWorkerSource = fs.readFileSync(
    path.join(REPO_ROOT, "tools/browser/shim/import-worker.js"),
    "utf8",
  );
  assert.equal(read(fx.output, "import/worker.js"), importWorkerSource);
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
  assert.ok(yConfig !== -1 && yHead !== -1 && yConfig < yHead);

  // Pages files and deterministic build metadata (overwrites Vite build.json).
  assert.equal(
    read(fx.output, "_headers"),
    fs.readFileSync(path.join(fx.pages, "_headers"), "utf8"),
  );
  assert.equal(read(fx.output, "_redirects"), "/play /play/ 302\n");
  const rawBuild = read(fx.output, "build.json");
  assert.ok(rawBuild.endsWith("\n"));
  assert.deepEqual(JSON.parse(rawBuild), { apiBase: API, build: BUILD });
});

test("repeated builds are byte-identical and clean stale files", (t) => {
  const fx = makeFixture(t);
  const outA = path.join(fx.tmp, "out-a");
  const outB = path.join(fx.tmp, "out-b");
  buildWeb(optionsFor(fx, { output: outA }));
  buildWeb(optionsFor(fx, { output: outB }));
  assert.deepEqual(snapshot(outA), snapshot(outB));

  fs.writeFileSync(path.join(outA, "stale.txt"), "stale\n");
  buildWeb(optionsFor(fx, { output: outA }));
  assert.equal(fs.existsSync(path.join(outA, "stale.txt")), false);
  assert.deepEqual(snapshot(outA), snapshot(outB));
});

test("empty api base leaves runtime config empty for same-origin derivation", (t) => {
  const fx = makeFixture(t);
  const result = buildWeb(optionsFor(fx, { apiBase: "", build: "build-empty" }));
  assert.equal(result.apiBase, "");
  assert.equal(result.kitId, null);
  assert.equal(read(fx.output, "assets/landing-Test123.js"), SITE_ASSET);
  const play = read(fx.output, "play/index.html");
  assert.match(play, /<script>window\.__d2ApiBase = ""; window\.__d2SignalUrl = "";<\/script>/);
  assert.match(play, /window\.__d2Build = "build-empty"/);
  const setup = read(fx.output, "setup.html");
  assert.match(setup, /script-src 'self' 'unsafe-inline'/);
  assert.equal(setup.includes("connect-src"), false);
  assert.match(
    setup,
    /<script>window\.__d2ApiBase = ""; window\.__d2SignalUrl = ""; window\.__d2Build = "build-empty";<\/script>/,
  );
  const sync = read(fx.output, "shim/sync.html");
  assert.match(sync, /<script>window\.__d2ApiBase = ""; window\.__d2SignalUrl = "";<\/script>/);
  assert.deepEqual(JSON.parse(read(fx.output, "build.json")), {
    apiBase: "",
    build: "build-empty",
  });
});

test("setup CSP transform adds unsafe-inline and rejects nonce script-src", (t) => {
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

test("rejects invalid --api-base protocols and missing --build", (t) => {
  const fx = makeFixture(t);
  assert.throws(() => buildWeb(optionsFor(fx, { build: "" })), /--build <id> is required/);
  assert.throws(() => buildWeb(optionsFor(fx, { apiBase: "ftp://x.test" })), /invalid --api-base protocol/);
  assert.throws(() => buildWeb(optionsFor(fx, { apiBase: "not a url" })), /invalid --api-base/);
});

test("fails loudly when play, setup or shim anchors are missing", (t) => {
  const fx = makeFixture(t);

  write(path.join(fx.web, "play/index.html"), "<!doctype html><html><head></head><body></body></html>");
  assert.throws(() => buildWeb(optionsFor(fx)), /game script tag not found/);
  write(path.join(fx.web, "play/index.html"), PLAY_ORIGINAL);

  fs.rmSync(path.join(fx.setup, "index.html"));
  assert.throws(() => buildWeb(optionsFor(fx)), /missing setup\/index\.html/);
  write(path.join(fx.setup, "index.html"), SETUP_ORIGINAL);

  write(
    path.join(fx.setup, "index.html"),
    SETUP_ORIGINAL.replace(/<meta http-equiv="Content-Security-Policy"[^>]*>\n/, ""),
  );
  assert.throws(() => buildWeb(optionsFor(fx)), /setup CSP meta tag not found/);
  write(
    path.join(fx.setup, "index.html"),
    SETUP_ORIGINAL.replace('<script type="module" src="setup.js"></script>', ""),
  );
  assert.throws(() => buildWeb(optionsFor(fx)), /setup script tag not found/);

  fs.rmSync(path.join(fx.shim, "sw.js"));
  assert.throws(() => buildWeb(optionsFor(fx)), /missing shim\/sw\.js/);
});

test("safety assertions reject Ko-fi, /cdn-cgi/, relative setup.html and missing microphone policy", (t) => {
  const kofiHtml = makeFixture(t);
  write(
    path.join(kofiHtml.web, "faq/index.html"),
    '<!doctype html><html><head></head><body><a href="https://ko-fi.com/framara">tip</a></body></html>\n',
  );
  assert.throws(() => buildWeb(optionsFor(kofiHtml)), /forbidden Ko-fi reference in faq\/index\.html/);

  const kofiJs = makeFixture(t);
  write(path.join(kofiJs.web, "assets/landing-Test123.js"), 'var s = "Support on Ko-fi";\n');
  assert.throws(() => buildWeb(optionsFor(kofiJs)), /forbidden Ko-fi reference in assets\/landing-Test123\.js/);

  const cdn = makeFixture(t);
  write(
    path.join(cdn.web, "index.html"),
    '<!doctype html><html><head></head><body><script src="/cdn-cgi/scripts/x.js"></script></body></html>\n',
  );
  assert.throws(() => buildWeb(optionsFor(cdn)), /forbidden Cloudflare path \/cdn-cgi\//);

  const relativeSetup = makeFixture(t);
  write(
    path.join(relativeSetup.web, "assets/game-AbC123.js"),
    'export const go = () => location.assign(new URL(`setup.html`, document.baseURI));\n',
  );
  assert.throws(
    () => buildWeb(optionsFor(relativeSetup)),
    /relative setup\.html link .* remains in assets\/game-AbC123\.js/,
  );

  const headers = makeFixture(t);
  write(path.join(headers.pages, "_headers"), "# no microphone policy\n/*\n  Permissions-Policy: microphone=()\n");
  assert.throws(() => buildWeb(optionsFor(headers)), /missing Permissions-Policy microphone=\(self\)/);

  const placeholderHtml = makeFixture(t);
  write(
    path.join(placeholderHtml.web, "legal/index.html"),
    '<!doctype html><html><head></head><body>Run by OPERATOR NAME</body></html>\n',
  );
  assert.throws(
    () => buildWeb(optionsFor(placeholderHtml)),
    /forbidden upstream placeholder OPERATOR NAME in legal\/index\.html/,
  );

  const placeholderJs = makeFixture(t);
  write(
    path.join(placeholderJs.web, "assets/game-AbC123.js"),
    'export const host = "analytics.example";\n',
  );
  assert.throws(
    () => buildWeb(optionsFor(placeholderJs)),
    /forbidden upstream placeholder analytics\.example in assets\/game-AbC123\.js/,
  );

  const placeholderTxt = makeFixture(t);
  write(
    path.join(placeholderTxt.web, "llms.txt"),
    "Home: https://d2survivors.example/\n",
  );
  assert.throws(
    () => buildWeb(optionsFor(placeholderTxt)),
    /forbidden upstream placeholder d2survivors\.example in llms\.txt/,
  );
});

test("shim relative import verification passes on real DEFAULTS.shimDir and rejects broken relative imports", (t) => {
  const realShim = makeFixture(t);
  buildWeb(optionsFor(realShim, { shimDir: DEFAULTS.shimDir }));
  assert.equal(fs.existsSync(path.join(realShim.output, "shim/import-rewrite.js")), true);
  assert.match(read(realShim.output, "shim/replay.worker.js"), /from "\.\/import-rewrite\.js"/);

  const brokenShim = makeFixture(t);
  write(
    path.join(brokenShim.shim, "bad.js"),
    'import { x } from "../lib/missing.mjs";\nexport { x };\n',
  );
  assert.throws(
    () => buildWeb(optionsFor(brokenShim)),
    /build-web: broken relative import \.\.\/lib\/missing\.mjs in shim\/bad\.js/,
  );
});

test("kit.lock verification is enforced and can be opted out explicitly", (t) => {
  const fx = makeFixture(t);
  fs.mkdirSync(path.join(fx.kit, "tools/replay"), { recursive: true });
  write(path.join(fx.kit, "kit.json"), '{"build":"20261222.1","commit":"abc1234"}\n');
  const hashes = kitHashes(fx.kit);
  const lock = {
    build: "20261222.1",
    commit: "abc1234",
    workerSha256: hashes.workerSha256,
    kitSha256: hashes.kitSha256,
    kitId: "20261222.1-abc1234-lockid",
  };
  const lockPath = path.join(fx.tmp, "kit.lock.json");
  write(lockPath, JSON.stringify(lock));

  const out = path.join(fx.tmp, "out-lock");
  const result = buildWeb(optionsFor(fx, { output: out, lockPath }));
  assert.equal(result.kitId, lock.kitId);
  assert.match(read(out, "play/index.html"), new RegExp(`window\\.__d2KitId = "${escapeRe(lock.kitId)}"`));
  assert.match(read(out, "setup.html"), new RegExp(`window\\.__d2KitId = "${escapeRe(lock.kitId)}"`));
  assert.match(read(out, "shim/sync.html"), new RegExp(`window\\.__d2KitId = "${escapeRe(lock.kitId)}"`));
  assert.match(read(out, "index.html"), new RegExp(`window\\.__d2KitId = "${escapeRe(lock.kitId)}"`));
  assert.deepEqual(JSON.parse(read(out, "build.json")), {
    apiBase: API,
    build: BUILD,
    kitId: lock.kitId,
  });

  // A rebuilt kit with different bytes fails the lock check loudly.
  write(path.join(fx.kit, "tools/replay/worker.mjs"), "// rebuilt worker\n");
  assert.throws(
    () => buildWeb(optionsFor(fx, { output: path.join(fx.tmp, "out-mismatch"), lockPath })),
    /replay kit drift .*workerSha256/,
  );
  // Co-located kit.lock.json also triggers verification.
  write(path.join(fx.kit, "kit.lock.json"), JSON.stringify(lock));
  assert.throws(
    () => buildWeb(optionsFor(fx, { output: path.join(fx.tmp, "out-colocated") })),
    /replay kit drift/,
  );
  // Explicit verifyKit:false / --no-verify-kit skips hash verification for a source-built kit but keeps the
  // lock's live server kit id so pages still match what d2-private-server expects.
  const optedOut = buildWeb(
    optionsFor(fx, { output: path.join(fx.tmp, "out-noverify"), lockPath, verifyKit: false }),
  );
  assert.equal(optedOut.kitId, lock.kitId);
  // Without any lock file the kit id is absent.
  const noLock = buildWeb(
    optionsFor(fx, { output: path.join(fx.tmp, "out-nolock"), lockPath: path.join(fx.tmp, "missing.lock.json"), verifyKit: false }),
  );
  assert.equal(noLock.kitId, null);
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
  for (const syncPath of ["/shim/sync.html", "/shim/sync"]) {
    const h = blocks.get(syncPath);
    assert.ok(h, `${syncPath} block present`);
    assert.ok(h["permissions-policy"].includes("microphone=(self)"), `${syncPath} microphone=(self)`);
  }
  assert.ok(
    blocks.get("/*")["permissions-policy"].includes("microphone=()"),
    "global Permissions-Policy keeps microphone=()",
  );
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
  assert.match(sh, /npx wrangler pages deploy work\/build\/web --project-name "\$PROJECT_NAME" --branch "\$\{PAGES_BRANCH:-main\}"/);

  const redirects = fs.readFileSync(path.join(pagesDir, "_redirects"), "utf8");
  const redirectLines = redirects.split("\n").map((line) => line.trim()).filter((line) => line && !line.startsWith("#"));
  assert.equal(redirectLines.includes("/ /play/ 302"), false);
  assert.ok(redirectLines.includes("/play /play/ 302"));
  assert.ok(redirectLines.includes("/play/setup.html /setup 301"));
  assert.ok(redirectLines.includes("/patch-notes /wiki/changes/ 301"));
  assert.ok(redirectLines.includes("/patch-notes/* /wiki/changes/ 301"));
  const releaseBase = "https://github.com/smurfiez/d2-survivors-web/releases/latest/download";
  for (const [legacy, asset] of [
    ["D2-Survivors-Setup-win-x64.exe", "win-x64-D2Survivors-Setup.zip"],
    ["D2-Survivors-mac-arm64.dmg", "macos-arm64-D2Survivors.dmg"],
    ["D2-Survivors-mac-x64.dmg", "macos-x64-D2Survivors.dmg"],
    ["D2-Survivors-linux-x64.AppImage", "linux-x64-D2Survivors-Setup.tar.gz"],
  ]) {
    assert.ok(
      redirectLines.includes(`/download/${legacy} ${releaseBase}/${asset} 302`),
      legacy,
    );
  }

  const linuxNotes = fs.readFileSync(path.join(pagesDir, "../linux/README.md"), "utf8");
  assert.match(linuxNotes, /D2S_CORS_ORIGINS/);
  assert.match(linuxNotes, /D2S_WEB_ORIGINS/);
  assert.match(linuxNotes, /\/ws-signal/);
  assert.match(linuxNotes, /\/v1\/files\/attest/);
});

test("deploy.sh resolves the repo root and invokes build-web and wrangler from it", (t) => {
  const pagesDir = DEFAULTS.pagesDir;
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
  assert.equal(sh.includes("--no-verify-kit"), false);
  assert.match(sh, /node tools\/browser\/lib\/build-src\.mjs --build "\$BUILD_ID"/);
  assert.match(sh, /node tools\/browser\/lib\/build-web\.mjs --api-base "\$API_BASE" --build "\$BUILD_ID"/);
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
    "--branch",
    "main",
  ]);
});
