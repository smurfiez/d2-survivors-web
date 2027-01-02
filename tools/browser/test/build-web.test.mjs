import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import vm from "node:vm";
import {
  assertUniqueSingletonHeaders,
  buildWeb,
  DEFAULTS,
  REPO_ROOT,
  STOCK_API,
} from "../lib/build-web.mjs";

const API = "https://d2s-api.example.com";
const BUILD = "20261222.1-fork.1";
const REPLAY_WORKER_SOURCE = 'import "./index.js?v=9";\n// pre-bundled replay worker\n';

function write(file, content) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}

function writeReplayLock(fx, { build = BUILD, ...overrides } = {}) {
  const workerSha256 = createHash("sha256")
    .update(fs.readFileSync(fx.replayWorker))
    .digest("hex");
  const lock = {
    build,
    replayCommit: "abc1234",
    workerSha256,
    protocolSha256: "a".repeat(64),
    guardsSha256: "b".repeat(64),
    lockId: `${build}-abc1234-${workerSha256.slice(0, 12)}`,
    ...overrides,
  };
  write(fx.replayLockPath, `${JSON.stringify(lock, null, 2)}\n`);
  return lock;
}

const PLAY_ORIGINAL =
  '<!doctype html>\n<html><head></head><body class="no-run">\n' +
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
  "async function fn944(v9236, v9237, v9238 = location) {\n" +
  "  return `${v9236}/auth/${v9237}/start?${new URLSearchParams({\n" +
  "    to: `${v9238.origin}${v9238.pathname}`,\n" +
  "    app: v9240\n" +
  "  })}`;\n" +
  "}\n" +
  "let nativeSignInHolder = {\n" +
  "      signInWith: async v10579 => {\n" +
  "        let v10580 = await fn944(v10572, v10579);\n" +
  "          return null;\n" +
  "        }\n" +
  "};\n" +
  "var obj241 = {\n  google: `Google`,\n  discord: `Discord`\n};\n" +
  "signIn: [fn3339(`SIGN IN WITH GOOGLE`, () => void fn3360(`google`)), fn3339(`SIGN IN WITH DISCORD`, () => void fn3360(`discord`)), fn3339(`BACK`, fn3376)],\n" +
  "let fn3394 = () => v3293.live || saveTransfer_Yi() ? [] : [{\n" +
  "    text: report_B.soon,\n" +
  "    color: `gold`,\n" +
  "    gap: 10\n" +
  "  }, {\n" +
  "    text: report_B.how,\n" +
  "    color: `grey`,\n" +
  "    gap: 4\n" +
  "  }];\n" +
  "ownFiles: () => lang_g(() => location.assign(new URL(`setup.html`, document.baseURI))),\n" +
  "ok: () => lang_g(() => location.assign(new URL(`setup.html?use=hosted`, document.baseURI))),\n";
const SCREENS_ASSET =
  "  let v2129 = fn2128(`PLAY ONLINE`, v2126.playOnline ?? v2126.online);\n" +
  "  let v2130 = fn2128(v2123.online ? `PLAY OFFLINE` : `PLAY`, v2126.offline);\n" +
  "  let v2131 = v2123.online ? saveTransfer_Zi() ? [v2130, v2129] : [v2129, v2130] : [v2130];\n" +
  "...(v1863.replays ? [{ label: `HELP CHECK RUNS`, toggle: `replays`, hint: str190 }] : []), ...(v1864 && v1863.files ? [{ label: `GAME FILES`, files: true, hint: `Where art and sound come from` }] : []), obj192];\n" +
  "if (v2347.files) { lang_g(() => location.assign(new URL(`setup.html`, document.baseURI))); }\n";
const SAVE_TRANSFER_ASSET =
  "var v1270 = Date.UTC(2026, 11, 30, 10);\n" +
  "var v1271 = Date.UTC(2027, 0, 1, 12);\n" +
  "var v1272 = Date.UTC(2027, 1, 1, 12);\n" +
  "var fn1273 = (v11967 = Date.now()) => v11967 >= v1270;\n" +
  "var fn1274 = (v11968 = Date.now()) => v11968 >= v1271;\n" +
  "var fn1275 = (v11969 = Date.now()) => v11969 >= v1272;\n" +
  "var fn1276 = (v11970 = Date.now()) => !fn1275(v11970) || !!fn1266(`softcore`) || !!fn1266(`hardcore`);\n";
const OTHER_ASSET = 'export const other = "no-api";\n';
const DEEP_ASSET = 'export const deep = "https://api.d2survivors.lol";\n';
const PNG_BYTES = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x00, 0xff, 0x10]);

const SITE_HOME_JS = 'export const tiers = (window.__d2ApiBase || location.origin) + "/tiers";\n';
const SITE_HOME_CSS = "body.site{}\n";

const SITE_INDEX_HTML =
  '<!doctype html>\n<html lang="en"><head>\n<meta charset="UTF-8" />\n<title>Home</title>\n' +
  '<link rel="stylesheet" href="./assets/home-Home123.css" />\n' +
  '<script type="module" crossorigin src="./assets/home-Home123.js"></script>\n</head>\n' +
  '<body class="site"><main><h1>Home page</h1></main></body></html>\n';

const SITE_LEADERBOARDS_HTML =
  '<!doctype html>\n<html lang="en"><head>\n<title>Leaderboard</title>\n' +
  '<link rel="stylesheet" href="../assets/leaderboard-Lb123.css" />\n' +
  '<script type="module" crossorigin src="../assets/leaderboard-Lb123.js"></script>\n</head>\n' +
  '<body class="site"><main class="page lb"><div id="boards" data-words="../assets/item-words-abcdef12.json"></div></main></body></html>\n';

const SITE_PATCH_NOTES_HTML =
  '<!doctype html>\n<html lang="en"><head>\n<title>Patch notes</title>\n' +
  '<link rel="stylesheet" href="../assets/notes-Notes123.css" />\n' +
  '<script type="module" crossorigin src="../assets/notes-Notes123.js"></script>\n</head>\n' +
  '<body class="site"><main class="page notes"><div class="note-list">' +
  '<article class="slab note" id="v20261222.1"><h2>20261222.1</h2></article></div></main></body></html>\n';

const SITE_CLAIM_HTML =
  '<!doctype html>\n<html lang="en"><head>\n<title>Claim</title>\n' +
  '<link rel="stylesheet" href="../assets/claim-Claim123.css" />\n' +
  '<script type="module" crossorigin src="../assets/claim-Claim123.js"></script>\n' +
  '<script type="module" src="/shim/claim.js"></script>\n</head>\n' +
  '<body class="site"><main class="page"><div id="claim-flow"></div></main></body></html>\n';

const SITE_FAQ_HTML =
  '<!doctype html>\n<html lang="en"><head>\n<title>FAQ · Test</title>\n' +
  '<meta name="description" content="Questions about the test game" />\n' +
  '<script type="module" crossorigin src="../assets/doc-Doc123.js"></script>\n</head>\n' +
  '<body class="site doc-page"><header class="site-bar"></header><main class="doc"><p>faq body</p></main>' +
  '<footer class="site-footer"></footer></body></html>\n';

const SITE_PRIVACY_HTML =
  '<!doctype html>\n<html lang="en"><head>\n<title>Privacy · Test</title>\n' +
  '<meta name="description" content="What the test keeps" />\n' +
  '<script type="module" crossorigin src="../assets/doc-Doc123.js"></script>\n</head>\n' +
  '<body class="site doc-page"><main class="doc"><p>privacy body</p></main></body></html>\n';

const SITE_LEGAL_HTML =
  '<!doctype html>\n<html lang="en"><head>\n<title>Legal · Test</title>\n' +
  '<meta name="description" content="Who runs the test" />\n' +
  '<script type="module" crossorigin src="../assets/doc-Doc123.js"></script>\n</head>\n' +
  '<body class="site doc-page"><main class="doc"><p>legal body</p></main></body></html>\n';

const WIKI_SHELL =
  '<!doctype html>\n<html lang="en">\n  <head>\n    <title>D2 Survivors</title>\n' +
  '    <meta name="description" content="wiki" />\n' +
  '    <script type="module" crossorigin src="../assets/wiki-Wiki123.js"></script>\n' +
  '    <link rel="stylesheet" crossorigin href="../assets/wiki-Wiki123.css">\n  </head>\n' +
  '  <body class="site doc-page wiki"><header class="site-bar"></header>\n' +
  '    <main class="doc wiki-main"><p>wiki</p></main>\n' +
  '    <footer class="site-footer"></footer>\n  </body>\n</html>\n';

const WIKI_NESTED =
  '<!doctype html>\n<html lang="en"><head>\n<title>Getting started · D2 Survivors</title>\n' +
  '<script type="module" crossorigin src="../../assets/wiki-Wiki123.js"></script>\n</head>\n' +
  '<body class="site doc-page wiki"><main class="doc wiki-main"><p>nested wiki</p></main></body></html>\n';

const PLAY_SETUP_HTML =
  '<!doctype html>\n<html lang="en"><head>\n<title>D2 Survivors</title>\n' +
  '<script type="module" crossorigin src="../assets/setup-Setup123.js"></script>\n</head>\n' +
  '<body class="landing-look"><header class="site-bar"></header><main><p>setup</p></main></body></html>\n';

function makeFixture(t) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "d2s-build-web-"));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const fx = {
    tmp,
    web: path.join(tmp, "web"),
    setup: path.join(tmp, "setup"),
    shim: path.join(tmp, "shim"),
    extractWorker: path.join(tmp, "extract-worker.cjs"),
    extractParts: path.join(tmp, "extract-parts.json"),
    replayWorker: path.join(tmp, "replay-worker.js"),
    replayLockPath: path.join(tmp, "replay.lock.json"),
    pages: path.join(tmp, "pages"),
    changelogPath: path.join(tmp, "changelog.json"),
    output: path.join(tmp, "out/web"),
  };
  write(path.join(fx.web, "play/index.html"), PLAY_ORIGINAL);
  write(path.join(fx.web, "play/keep.json"), '{"keep":true}\n');
  write(path.join(fx.web, "assets/game-AbC123.js"), GAME_ASSET);
  write(path.join(fx.web, "assets/Game-Ui456.js"), GAME_UI_ASSET);
  write(path.join(fx.web, "assets/screens-Scn123.js"), SCREENS_ASSET);
  write(path.join(fx.web, "assets/saveTransfer-SvT123.js"), SAVE_TRANSFER_ASSET);
  write(path.join(fx.web, "assets/site-Xyz789.js"), STOCK_ASSET);
  write(path.join(fx.web, "assets/other-NoApi.js"), OTHER_ASSET);
  write(path.join(fx.web, "assets/nested/deep-Test.js"), DEEP_ASSET);
  fs.writeFileSync(path.join(fx.web, "assets/logo.png"), PNG_BYTES);
  write(path.join(fx.web, "download/readme.txt"), "download tree\n");
  write(path.join(fx.web, "wiki/index.html"), WIKI_SHELL);
  write(path.join(fx.web, "wiki/getting-started/index.html"), WIKI_NESTED);
  write(path.join(fx.web, "wiki/search.json"), "[]\n");
  write(path.join(fx.web, "index.html"), SITE_INDEX_HTML);
  write(path.join(fx.web, "leaderboards/index.html"), SITE_LEADERBOARDS_HTML);
  write(path.join(fx.web, "patch-notes/index.html"), SITE_PATCH_NOTES_HTML);
  write(path.join(fx.web, "claim/index.html"), SITE_CLAIM_HTML);
  write(path.join(fx.web, "faq/index.html"), SITE_FAQ_HTML);
  write(path.join(fx.web, "privacy/index.html"), SITE_PRIVACY_HTML);
  write(path.join(fx.web, "legal/index.html"), SITE_LEGAL_HTML);
  write(path.join(fx.web, "play/setup.html"), PLAY_SETUP_HTML);
  write(path.join(fx.web, "assets/home-Home123.js"), SITE_HOME_JS);
  write(path.join(fx.web, "assets/home-Home123.css"), SITE_HOME_CSS);
  write(path.join(fx.web, "assets/leaderboard-Lb123.js"), "export const lb = 1;\n");
  write(path.join(fx.web, "assets/leaderboard-Lb123.css"), SITE_HOME_CSS);
  write(path.join(fx.web, "assets/notes-Notes123.js"), "export const notes = 1;\n");
  write(path.join(fx.web, "assets/notes-Notes123.css"), SITE_HOME_CSS);
  write(path.join(fx.web, "assets/claim-Claim123.js"), "export const claim = 1;\n");
  write(path.join(fx.web, "assets/claim-Claim123.css"), SITE_HOME_CSS);
  write(path.join(fx.web, "assets/doc-Doc123.js"), "export const doc = 1;\n");
  write(path.join(fx.web, "assets/wiki-Wiki123.js"), "export const wiki = 1;\n");
  write(path.join(fx.web, "assets/wiki-Wiki123.css"), SITE_HOME_CSS);
  write(path.join(fx.web, "assets/setup-Setup123.js"), "export const setupPage = 1;\n");
  write(path.join(fx.web, "assets/item-words-abcdef12.json"), '{"uniques":[]}\n');

  write(path.join(fx.setup, "index.html"), SETUP_ORIGINAL);
  write(path.join(fx.setup, "setup.css"), "body{}\n");
  write(path.join(fx.setup, "setup.js"), "export const setup = 1;\n");
  write(path.join(fx.setup, "icon-512.png"), PNG_BYTES);
  write(path.join(fx.setup, "fonts/a.woff2"), PNG_BYTES);

  write(path.join(fx.shim, "boot.js"), 'import { initShim } from "/shim/index.js?v=5";\n// boot\n');
  write(path.join(fx.shim, "sw.js"), "const APP_SHELL_MANIFEST = null;\n// sw\n");
  write(
    path.join(fx.shim, "import-worker.js"),
    fs.readFileSync(path.join(REPO_ROOT, "tools/browser/shim/import-worker.js"), "utf8"),
  );
  write(
    path.join(fx.shim, "index.js"),
    'import { sync } from "./sync.js?v=1";\n' +
      'import { deps } from "./extract/setup-deps.js";\n' +
      'import "./vendor/qrcode.js";\n' +
      "export async function initSetup(){ sync; deps; }\n",
  );
  write(
    path.join(fx.shim, "sync.js"),
    'import { qr } from "./vendor/qrcode.js";\nexport const sync = 1; export const qr2 = qr;\n',
  );
  write(
    path.join(fx.shim, "sync.html"),
    SYNC_ORIGINAL.replace('src="/shim/sync.js"', 'src="/shim/sync.js?v=4"'),
  );
  write(
    path.join(fx.shim, "signin.html"),
    fs.readFileSync(path.join(REPO_ROOT, "tools/browser/shim/signin.html"), "utf8"),
  );
  write(
    path.join(fx.shim, "seed.html"),
    fs.readFileSync(path.join(REPO_ROOT, "tools/browser/shim/seed.html"), "utf8"),
  );
  write(path.join(fx.shim, "vendor/qrcode.js"), "export const qr = 1;\n");
  write(
    path.join(fx.shim, "extract/setup-deps.js"),
    'import { sync } from "../sync.js";\nexport const deps = 1; export const s = sync;\n',
  );
  write(
    path.join(fx.shim, "replay.worker.js"),
    'import { sync } from "./sync.js";\nexport const worker = sync;\n',
  );
  write(
    path.join(fx.shim, "comment-probe.js"),
    '// import { fake } from "./comment-only.js";\n' +
      '/* export { fake } from "./block-comment.js"; */\n' +
      "const example = 'import { x } from \"./string.js\"'\n" +
      "export const commentProbe = () => example;\n",
  );

  write(fx.extractWorker, "module.exports = {};\n");
  write(
    fx.extractParts,
    JSON.stringify({
      parts: {
        Items: { fingerprint: "1111111111111111", manifests: ["items.json"] },
        Monsters: { fingerprint: "2222222222222222", manifests: ["monsters.json"] },
      },
      frontEnd: ["Interface"],
    }),
  );
  write(fx.replayWorker, REPLAY_WORKER_SOURCE);
  fx.lock = writeReplayLock(fx);

  write(
    path.join(fx.pages, "_headers"),
    fs.readFileSync(path.join(REPO_ROOT, "tools/browser/deploy/pages/_headers"), "utf8"),
  );
  write(path.join(fx.pages, "_redirects"), "/ /play/ 302\n");

  write(
    fx.changelogPath,
    `${JSON.stringify(
      [
        {
          build: "20261222.1",
          date: "2026-12-22",
          lines: [{ kind: "fix", text: "Fixture fix" }],
        },
      ],
      null,
      2,
    )}\n`,
  );
  return fx;
}

function optionsFor(fx, extra = {}) {
  return {
    input: fx.web,
    output: fx.output,
    shimDir: fx.shim,
    setupDir: fx.setup,
    extractWorker: fx.extractWorker,
    replayWorker: fx.replayWorker,
    replayLockPath: fx.replayLockPath,
    pagesDir: fx.pages,
    changelogPath: fx.changelogPath,
    apiBase: API,
    build: BUILD,
    ...extra,
  };
}

function read(out, rel) {
  return fs.readFileSync(path.join(out, rel), "utf8");
}

function shimTagOf(out) {
  const match = read(out, "shim/index.js").match(/from "\.\/sync\.js\?v=([0-9a-f]{8})"/);
  assert.ok(match, "shim imports carry an 8-char content tag");
  return match[1];
}

function readShellManifest(out) {
  const source = read(out, "sw.js");
  const context = {};
  vm.runInNewContext(`${source}\n;globalThis.__manifest = APP_SHELL_MANIFEST;`, context);
  return JSON.parse(JSON.stringify(context.__manifest));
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
function fingerprinted(out, relStem, ext = ".js") {
  const dir = path.posix.dirname(relStem);
  const base = path.posix.basename(relStem);
  const re = new RegExp(`^${escapeRe(base)}\\.[0-9a-f]{10}${escapeRe(ext)}$`);
  const hits = fs.readdirSync(path.join(out, dir)).filter((name) => re.test(name));
  assert.equal(hits.length, 1, `expected one fingerprinted asset for ${relStem}${ext}, got ${hits.join(", ")}`);
  return path.posix.join(dir, hits[0]);
}
function readAsset(out, relStem, ext = ".js") {
  return read(out, fingerprinted(out, relStem, ext));
}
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
  assert.equal(result.lockId, fx.lock.lockId);
  assert.match(result.webRev, /^[0-9a-f]{10}$/);
  assert.equal(fs.existsSync(path.join(fx.output, "stale.txt")), false);
  assert.equal(fs.existsSync(path.join(fx.output, "kit")), false);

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
  assert.equal(read(fx.web, "assets/saveTransfer-SvT123.js"), SAVE_TRANSFER_ASSET);
  assert.equal(read(fx.web, "play/index.html"), PLAY_ORIGINAL);

  // Game UI transforms patch screens-* and Game-* assets (case-sensitive).
  const screens = readAsset(fx.output, "assets/screens-Scn123");
  assert.ok(screens.includes("PLAY ON MOBILE"));
  assert.equal(screens.includes("HELP CHECK RUNS"), false);
  assert.ok(screens.includes("new URL(`/setup.html`, location.origin)"));
  const gameUi = readAsset(fx.output, "assets/Game-Ui456");
  assert.ok(
    gameUi.includes(
      "mobile: () => lang_g(() => location.assign(new URL(`/setup?mode=send&from=play`, location.origin))),",
    ),
  );
  assert.ok(gameUi.includes("new URL(`/setup.html?use=hosted`, location.origin)"));
  assert.equal(gameUi.includes("report_B.soon"), false);
  assert.ok(gameUi.includes("SIGN IN WITH PASSKEY"));
  assert.ok(gameUi.includes("passkey: `Passkey`"));
  assert.ok(gameUi.includes("__d2sElectrobunSignIn"));
  assert.ok(gameUi.includes("__d2sElectrobunSignInCancel"));
  const saveTransfer = readAsset(fx.output, "assets/saveTransfer-SvT123");
  assert.ok(saveTransfer.includes("var fn1274 = () => false;"));
  assert.ok(saveTransfer.includes("var fn1276 = () => true;"));

  // Only assets holding the stock constant are rewritten (recursively); those
  // changed files get fingerprinted names. game-AbC123.js is unchanged here.
  const site = readAsset(fx.output, "assets/site-Xyz789");
  assert.equal(site.includes(STOCK_API), false);
  assert.equal((site.match(new RegExp(API.replace(/[.]/g, "\\."), "g")) ?? []).length, 2);
  const deep = readAsset(fx.output, "assets/nested/deep-Test");
  assert.equal(deep.includes(STOCK_API), false);
  assert.equal((deep.match(new RegExp(API.replace(/[.]/g, "\\."), "g")) ?? []).length, 1);

  // Play page: module -> boot, build id, runtime config, all before boot.js.
  const play = read(fx.output, "play/index.html");
  assert.match(play, /window\.__d2GameModule = "\/assets\/game-AbC123\.js"/);
  assert.match(play, /<style[^>]*>[\s\S]*?body\.no-run #hud[^{]*\{[^}]*visibility:\s*hidden/);
  assert.match(play, /window\.__d2Build = "20261222\.1-fork\.1"/);
  assert.ok(play.includes(`window.__d2LockId = "${fx.lock.lockId}";`));
  assert.ok(play.includes(`window.__d2WebRev = "${result.webRev}";`));
  assert.ok(!play.includes("window.__d2KitId"));
  assert.match(play, CONFIG_RE_API);
  assert.equal(play.includes('src="../assets/game-'), false);
  const bootTagMatch = play.match(
    new RegExp(`<script type="module" src="/boot\\.js\\?v=${escapeRe(BUILD)}-[0-9a-f]{8}"></script>`, "g"),
  );
  assert.equal(bootTagMatch?.length ?? 0, 1);
  const pModule = play.indexOf("__d2GameModule");
  const pBuild = play.indexOf("window.__d2Build");
  const pConfig = play.indexOf("window.__d2ApiBase");
  const pBoot = play.indexOf(bootTagMatch[0]);
  assert.ok(pModule !== -1 && pModule < pBuild && pBuild < pConfig && pConfig < pBoot);

  // Setup page and assets.
  const tag = shimTagOf(fx.output);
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
  assert.match(
    setup,
    /connect-src 'self' https:\/\/d2s-api\.example\.com wss:\/\/d2s-api\.example\.com/,
  );
  assert.match(setup, /img-src 'self' data: blob:/);
  assert.equal(setup.includes("d2s-sync-link"), false);
  assert.equal(setup.includes('href="/shim/sync.html"'), false);
  assert.ok(setup.includes(`<script src="/shim/vendor/qrcode.js?v=${tag}"></script>`));
  assert.ok(setup.includes(`<script type="module" src="/shim/sync.js?v=${tag}"></script>`));
  assert.ok(
    setup.indexOf(`<script type="module" src="/shim/sync.js?v=${tag}"></script>`) <
      setup.indexOf("</body>"),
  );
  // The standalone /setup screen is barless (its own CSP and look): runtime config, no site-auth script.
  assert.equal(setup.includes("/shim/site-auth.js"), false);
  const bootstrap =
    `<script type="module">import { initSetup } from "/shim/index.js?v=${tag}"; await initSetup();</script>`;
  assert.equal(setup.split(bootstrap).length - 1, 1);
  assert.equal(setup.includes('"/shim/index.js?v=5"'), false);
  const sConfig = setup.indexOf("window.__d2ApiBase");
  const sBootstrap = setup.indexOf(bootstrap);
  const sScript = setup.indexOf('<script type="module" src="/setup/setup.js"></script>');
  assert.ok(sConfig !== -1 && sConfig < sBootstrap && sBootstrap < sScript);
  assert.equal(read(fx.output, "setup/setup.css"), "body{}\n");
  assert.equal(read(fx.output, "setup/setup.js"), "export const setup = 1;\n");
  assert.equal(read(fx.output, "setup/index.html"), setup);

  // Shim, root boot/sw, sync runtime config, extract worker, replay worker.
  const bootExpected = `import { initShim } from "/shim/index.js?v=${tag}";\n// boot\n`;
  assert.equal(read(fx.output, "shim/boot.js"), bootExpected);
  assert.equal(read(fx.output, "boot.js"), bootExpected);
  const importWorkerSource = fs.readFileSync(
    path.join(REPO_ROOT, "tools/browser/shim/import-worker.js"),
    "utf8",
  );
  assert.equal(read(fx.output, "import/worker.js"), importWorkerSource);
  assert.equal(/^\s*(?:export|import)\b/m.test(importWorkerSource), false);
  assert.doesNotThrow(() => new Function(importWorkerSource));
  assert.equal(
    read(fx.output, "shim/index.js"),
    'import { sync } from "./sync.js?v=' + tag + '";\n' +
      'import { deps } from "./extract/setup-deps.js?v=' + tag + '";\n' +
      'import "./vendor/qrcode.js?v=' + tag + '";\n' +
      "export async function initSetup(){ sync; deps; }\n",
  );
  assert.equal(read(fx.output, "shim/vendor/qrcode.js"), "export const qr = 1;\n");
  assert.equal(
    read(fx.output, "shim/extract/setup-deps.js"),
    'import { sync } from "../sync.js?v=' + tag + '";\nexport const deps = 1; export const s = sync;\n',
  );
  assert.equal(read(fx.output, "extract-worker.cjs"), "module.exports = {};\n");
  assert.equal(read(fx.output, "shim/replay-worker.js"), REPLAY_WORKER_SOURCE);
  const sync = read(fx.output, "shim/sync.html");
  assert.match(sync, CONFIG_RE_API);
  const yConfig = sync.indexOf("window.__d2ApiBase");
  const yHead = sync.indexOf("</head>");
  const yScript = sync.indexOf(`<script type="module" src="/shim/sync.js?v=${tag}"></script>`);
  const yQr = sync.indexOf(`<script src="/shim/vendor/qrcode.js?v=${tag}"></script>`);
  assert.ok(yConfig !== -1 && yHead !== -1 && yScript !== -1 && yQr !== -1);
  assert.ok(yConfig < yHead && yConfig < yScript && yConfig < yQr);

  // Site pages come from the Vite input tree: build-web adds only runtime
  // config and the site-auth script before </head> and keeps the rest verbatim.
  const siteConfigTag =
    `<script>window.__d2ApiBase = "${API}"; window.__d2SignalUrl = "wss://${API_HOST}/ws-signal"; ` +
    `window.__d2Build = "${BUILD}"; window.__d2LockId = "${fx.lock.lockId}";</script>\n    `;
  const siteAuthTag = '<script type="module" src="/shim/site-auth.js"></script>\n    ';
  const injectSite = (html) => {
    const at = html.indexOf("</head>");
    return html.slice(0, at) + siteConfigTag + siteAuthTag + html.slice(at);
  };
  const homeSync =
    '<script>if (new URLSearchParams(location.search).has("sync")) location.replace("/play/" + location.search + location.hash);</script>';
  const homeHtml = read(fx.output, "index.html");
  assert.equal(homeHtml, injectSite(SITE_INDEX_HTML.replace("<head>", `<head>\n    ${homeSync}`)));
  assert.ok(homeHtml.includes("<h1>Home page</h1>"));
  assert.ok(homeHtml.includes('src="./assets/home-Home123.js"'));
  for (const [page, source] of [
    ["leaderboards/index.html", SITE_LEADERBOARDS_HTML],
    ["patch-notes/index.html", SITE_PATCH_NOTES_HTML],
    ["claim/index.html", SITE_CLAIM_HTML],
    ["faq/index.html", SITE_FAQ_HTML],
    ["privacy/index.html", SITE_PRIVACY_HTML],
    ["legal/index.html", SITE_LEGAL_HTML],
    ["wiki/index.html", WIKI_SHELL],
    ["wiki/getting-started/index.html", WIKI_NESTED],
    ["play/setup.html", PLAY_SETUP_HTML],
  ]) {
    assert.equal(read(fx.output, page), injectSite(source), page);
  }
  const claimHtml = read(fx.output, "claim/index.html");
  assert.ok(claimHtml.includes("window.__d2ApiBase"));
  assert.ok(claimHtml.includes("window.__d2Build"));
  assert.ok(claimHtml.includes("window.__d2LockId"));
  assert.ok(claimHtml.includes('src="/shim/claim.js"'));
  const leaderboardsHtml = read(fx.output, "leaderboards/index.html");
  assert.ok(leaderboardsHtml.includes('data-words="../assets/item-words-abcdef12.json"'));
  assert.ok(read(fx.output, "patch-notes/index.html").includes('id="v20261222.1"'));
  const faq = read(fx.output, "faq/index.html");
  assert.ok(faq.includes("<title>FAQ · Test</title>"));
  assert.ok(faq.includes('<meta name="description" content="Questions about the test game" />'));
  assert.ok(faq.includes('<main class="doc"><p>faq body</p></main>'));
  assert.equal(faq.includes("site-Old.css"), false);

  // Vite site assets are already fork code: not rewritten and not fingerprinted.
  assert.equal(read(fx.output, "assets/home-Home123.js"), SITE_HOME_JS);
  assert.equal(read(fx.output, "assets/home-Home123.css"), SITE_HOME_CSS);
  assert.equal(read(fx.output, "assets/leaderboard-Lb123.js"), "export const lb = 1;\n");
  assert.equal(read(fx.output, "assets/item-words-abcdef12.json"), '{"uniques":[]}\n');
  assert.equal(fs.existsSync(path.join(fx.output, "assets/home-Home123.0000000000.js")), false);
  // No vendored site copy and no latest.yml.
  assert.equal(read(fx.output, "download/readme.txt"), "download tree\n");
  assert.equal(fs.existsSync(path.join(fx.output, "download/latest.yml")), false);

  // Pages files and deterministic build metadata.
  assert.equal(
    read(fx.output, "_headers"),
    fs.readFileSync(path.join(REPO_ROOT, "tools/browser/deploy/pages/_headers"), "utf8"),
  );
  assert.equal(read(fx.output, "_redirects"), "/ /play/ 302\n");
  const rawBuild = read(fx.output, "build.json");
  assert.ok(rawBuild.endsWith("\n"));
  assert.equal(rawBuild.startsWith('{\n  "apiBase": "'), true);
  assert.deepEqual(JSON.parse(rawBuild), {
    apiBase: API,
    build: BUILD,
    lockId: fx.lock.lockId,
    webRev: result.webRev,
  });
});

test("stamps shim imports with the content tag and writes the offline shell manifest", (t) => {
  const fx = makeFixture(t);
  const result = buildWeb(optionsFor(fx));
  const tag = shimTagOf(fx.output);
  assert.match(tag, /^[0-9a-f]{8}$/);

  // Root boot and the /shim copy carry the tag; pre-existing ?v= is replaced.
  const boot = `import { initShim } from "/shim/index.js?v=${tag}";\n// boot\n`;
  assert.equal(read(fx.output, "boot.js"), boot);
  assert.equal(read(fx.output, "shim/boot.js"), boot);
  const index = read(fx.output, "shim/index.js");
  assert.ok(index.includes(`from "./sync.js?v=${tag}"`));
  assert.ok(index.includes(`from "./extract/setup-deps.js?v=${tag}"`));
  assert.ok(index.includes(`import "./vendor/qrcode.js?v=${tag}"`));
  assert.equal(index.includes("?v=1"), false);
  assert.ok(read(fx.output, "shim/sync.js").includes(`from "./vendor/qrcode.js?v=${tag}"`));
  assert.ok(read(fx.output, "shim/extract/setup-deps.js").includes(`from "../sync.js?v=${tag}"`));
  assert.ok(read(fx.output, "shim/replay.worker.js").includes(`from "./sync.js?v=${tag}"`));
  // The pre-bundled replay worker is excluded from stamping.
  assert.equal(read(fx.output, "shim/replay-worker.js"), REPLAY_WORKER_SOURCE);
  // Comments and string literals that look like imports are left untouched.
  assert.equal(
    read(fx.output, "shim/comment-probe.js"),
    '// import { fake } from "./comment-only.js";\n' +
      '/* export { fake } from "./block-comment.js"; */\n' +
      "const example = 'import { x } from \"./string.js\"'\n" +
      "export const commentProbe = () => example;\n",
  );

  // Both setup entry pages stamp the inline bootstrap import and the
  // unified setup's QR vendor and sync scripts.
  for (const page of ["setup.html", "setup/index.html"]) {
    const html = read(fx.output, page);
    assert.ok(html.includes(`from "/shim/index.js?v=${tag}"`), page);
    assert.equal(html.includes('/shim/index.js?v=5"'), false, page);
    assert.ok(html.includes(`<script src="/shim/vendor/qrcode.js?v=${tag}"></script>`), page);
    assert.ok(html.includes(`<script type="module" src="/shim/sync.js?v=${tag}"></script>`), page);
    assert.equal(html.includes("d2s-sync-link"), false, page);
  }

  // Shim HTML pages stamp static ES imports and <script src> attributes.
  const signinHtml = read(fx.output, "shim/signin.html");
  assert.ok(signinHtml.includes(`from "./online.js?v=${tag}"`));
  assert.ok(signinHtml.includes(`from "./storage.js?v=${tag}"`));
  assert.ok(signinHtml.includes(`from "./idb.js?v=${tag}"`));

  const syncHtml = read(fx.output, "shim/sync.html");
  assert.ok(syncHtml.includes(`<script src="/shim/vendor/qrcode.js?v=${tag}"></script>`));
  assert.ok(syncHtml.includes(`<script type="module" src="/shim/sync.js?v=${tag}"></script>`));
  assert.equal(syncHtml.includes("/shim/sync.js?v=4"), false);

  const seedHtml = read(fx.output, "shim/seed.html");
  assert.ok(seedHtml.includes(`<script type="module" src="/shim/seed.js?v=${tag}"></script>`));

  // Verify #hash preservation, relative ./ and ../ script srcs, and replay-worker exclusion.
  const fxHtmlEdge = makeFixture(t);
  write(
    path.join(fxHtmlEdge.shim, "sync.html"),
    '<!doctype html><html><head></head><body>\n' +
      '<script src="./vendor/qrcode.js?v=99#qr"></script>\n' +
      '<script type="module" src="../shim/sync.js?v=1#main"></script>\n' +
      '<script src="/shim/replay-worker.js"></script>\n' +
      '<script src="/setup/setup.js"></script>\n' +
      "</body></html>\n",
  );
  buildWeb(optionsFor(fxHtmlEdge));
  const edgeTag = shimTagOf(fxHtmlEdge.output);
  const edgeSync = read(fxHtmlEdge.output, "shim/sync.html");
  assert.ok(edgeSync.includes(`<script src="./vendor/qrcode.js?v=${edgeTag}#qr"></script>`));
  assert.ok(edgeSync.includes(`<script type="module" src="../shim/sync.js?v=${edgeTag}#main"></script>`));
  assert.ok(edgeSync.includes('<script src="/shim/replay-worker.js"></script>'));
  assert.ok(edgeSync.includes('<script src="/setup/setup.js"></script>'));

  const manifest = readShellManifest(fx.output);
  assert.equal(manifest.cacheName, `d2s-shell-${BUILD}-${result.webRev}`);
  assert.equal(manifest.build, BUILD);
  assert.equal(manifest.lockId, fx.lock.lockId);
  assert.equal(manifest.webRev, result.webRev);
  const urls = manifest.urls;
  assert.deepEqual(urls, [...urls].sort());
  assert.equal(new Set(urls).size, urls.length);
  for (const expected of [
    "/play/",
    `/boot.js?v=${encodeURIComponent(BUILD)}-${tag}`,
    `/import/worker.js?b=${encodeURIComponent(BUILD)}`,
    "/shim/replay-worker.js",
    `/shim/index.js?v=${tag}`,
    `/shim/sync.js?v=${tag}`,
    `/shim/extract/setup-deps.js?v=${tag}`,
    `/shim/vendor/qrcode.js?v=${tag}`,
    `/shim/replay.worker.js?v=${tag}`,
    "/shim/touch.css",
    "/setup.html",
    "/shim/sync.html",
    "/manifest.json",
    "/icon-192.png",
    "/icon-512.png",
    "/apple-touch-icon.png",
  ]) {
    assert.ok(urls.includes(expected), `manifest includes ${expected}`);
  }
  assert.equal(urls.includes("/import/worker.js"), false);
  assert.equal(urls.includes("/shim/boot.js"), false);
  assert.equal(urls.includes(`/shim/boot.js?v=${tag}`), false);
  assert.equal(urls.includes("/shim/sw.js"), false);
  assert.equal(urls.includes(`/shim/sw.js?v=${tag}`), false);
  assert.equal(urls.some((url) => url.startsWith("/shim/replay-worker.js?")), false);

  // Every output asset (after fingerprinting) is precached, nothing else under /assets.
  // The asset-directory 404 page is served for missing paths, never precached.
  assert.match(read(fx.output, "assets/404.html"), /<title>404 Not Found<\/title>/);
  const assetFiles = snapshot(fx.output)
    .map(([rel]) => rel)
    .filter((rel) => rel.startsWith("assets/") && rel !== "assets/404.html")
    .map((rel) => `/${rel}`);
  const manifestAssets = urls.filter((url) => url.startsWith("/assets/"));
  assert.deepEqual(manifestAssets, [...assetFiles].sort());
  assert.equal(manifestAssets.includes("/assets/404.html"), false);
  assert.ok(manifestAssets.includes(`/${fingerprinted(fx.output, "assets/screens-Scn123")}`));

  // The stamped sw.js stays a classic worker script.
  const sw = read(fx.output, "sw.js");
  assert.equal(/^\s*import\s/m.test(sw), false);
  assert.equal(/^\s*export\s/m.test(sw), false);
  assert.ok(sw.includes("const APP_SHELL_MANIFEST = {"));
});

test("ships the PWA manifest, 192 icon and mobile web meta tags", () => {
  const manifest = JSON.parse(
    fs.readFileSync(path.join(REPO_ROOT, "public/manifest.json"), "utf8"),
  );
  assert.equal(manifest.id, "/play/");
  // Setup pages stay in portrait; the play page's touch layer locks landscape itself (touch.js autoLandscape).
  assert.equal("orientation" in manifest, false);
  assert.ok(
    manifest.icons.some((icon) => icon.src === "icon-192.png" && icon.sizes === "192x192"),
  );
  assert.ok(manifest.icons.some((icon) => icon.purpose === "maskable"));

  const icon = fs.readFileSync(path.join(REPO_ROOT, "public/icon-192.png"));
  assert.equal(icon.subarray(1, 4).toString("ascii"), "PNG");
  assert.equal(icon.readUInt32BE(16), 192);
  assert.equal(icon.readUInt32BE(20), 192);

  const play = fs.readFileSync(path.join(REPO_ROOT, "play/index.html"), "utf8");
  assert.match(play, /viewport-fit=cover/);
  assert.match(play, /name="apple-mobile-web-app-capable"/);
  assert.match(play, /name="mobile-web-app-capable"/);
  assert.match(play, /name="apple-mobile-web-app-status-bar-style"/);

  const sync = fs.readFileSync(path.join(REPO_ROOT, "tools/browser/shim/sync.html"), "utf8");
  assert.match(sync, /<link rel="manifest" href="\/manifest\.json">/);
  assert.match(sync, /<link rel="apple-touch-icon" href="\/apple-touch-icon\.png">/);

  const signin = fs.readFileSync(path.join(REPO_ROOT, "tools/browser/shim/signin.html"), "utf8");
  assert.match(signin, /viewport-fit=cover/);
  assert.match(signin, /safe-area-inset/);
  assert.match(signin, /color-scheme:\s*dark/);
});

test("fails loudly when sw.js lacks the APP_SHELL_MANIFEST marker", (t) => {
  const fx = makeFixture(t);
  write(path.join(fx.shim, "sw.js"), "// no marker\n");
  assert.throws(() => buildWeb(optionsFor(fx)), /APP_SHELL_MANIFEST marker/);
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
  const lock = writeReplayLock(fx, { build: "build-empty" });
  const result = buildWeb(optionsFor(fx, { apiBase: "", build: "build-empty" }));
  assert.equal(result.apiBase, "");
  assert.equal(result.rewrittenAssets, 0);
  assert.equal(read(fx.output, "assets/site-Xyz789.js"), STOCK_ASSET);
  assert.equal(read(fx.output, "assets/nested/deep-Test.js"), DEEP_ASSET);
  // The site bundles read the runtime config directly and stay byte-identical.
  assert.equal(read(fx.output, "assets/home-Home123.js"), SITE_HOME_JS);
  assert.ok(read(fx.output, "assets/home-Home123.js").includes("window.__d2ApiBase"));
  const lockPart = ` window.__d2LockId = "${lock.lockId}";`;
  const play = read(fx.output, "play/index.html");
  assert.ok(
    play.includes(
      `<script>window.__d2ApiBase = ""; window.__d2SignalUrl = "";${lockPart} window.__d2WebRev = "${result.webRev}";</script>`,
    ),
  );
  const setup = read(fx.output, "setup.html");
  assert.match(setup, /script-src 'self' 'unsafe-inline'/);
  assert.equal(setup.includes("connect-src"), false);
  assert.ok(
    setup.includes(
      `<script>window.__d2ApiBase = ""; window.__d2SignalUrl = ""; window.__d2Build = "build-empty";${lockPart}</script>`,
    ),
  );
  const sync = read(fx.output, "shim/sync.html");
  assert.ok(sync.includes(`<script>window.__d2ApiBase = ""; window.__d2SignalUrl = "";${lockPart}</script>`));
  assert.deepEqual(JSON.parse(read(fx.output, "build.json")), {
    apiBase: "",
    build: "build-empty",
    lockId: lock.lockId,
    webRev: result.webRev,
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
  const lock = writeReplayLock(fx, { build: "build-stock" });
  const result = buildWeb(optionsFor(fx, { apiBase: `${STOCK_API}/`, build: "build-stock" }));
  assert.equal(result.apiBase, STOCK_API);
  assert.equal(result.rewrittenAssets, 2);
  assert.equal(read(fx.output, "assets/site-Xyz789.js"), STOCK_ASSET);
  assert.equal(read(fx.output, "assets/nested/deep-Test.js"), DEEP_ASSET);
  assert.equal(read(fx.output, "assets/home-Home123.js"), SITE_HOME_JS);
  const play = read(fx.output, "play/index.html");
  assert.ok(
    play.includes(
      `<script>window.__d2ApiBase = "https://api.d2survivors.lol"; window.__d2SignalUrl = "wss://api.d2survivors.lol/ws-signal"; window.__d2LockId = "${lock.lockId}"; window.__d2WebRev = "${result.webRev}";</script>`,
    ),
  );
});

test("changed assets get content-fingerprint names and all references are rewritten", (t) => {
  const fx = makeFixture(t);
  write(
    path.join(fx.web, "assets/game-AbC123.js"),
    'import { menu } from "./screens-Scn123.js";\n' +
      "lang_g(() => location.assign(new URL(`setup.html`, document.baseURI)));\n" +
      "export { menu };\n",
  );
  buildWeb(optionsFor(fx));

  const names = (re) => fs.readdirSync(path.join(fx.output, "assets")).filter((n) => re.test(n));
  const gameEntry = names(/^game-AbC123\.[0-9a-f]{10}\.js$/);
  const screens = names(/^screens-Scn123\.[0-9a-f]{10}\.js$/);
  const gameUi = names(/^Game-Ui456\.[0-9a-f]{10}\.js$/);
  const site = names(/^site-Xyz789\.[0-9a-f]{10}\.js$/);
  assert.equal(gameEntry.length, 1);
  assert.equal(screens.length, 1);
  assert.equal(gameUi.length, 1);
  assert.equal(site.length, 1);

  // One shared fingerprint suffix for every changed asset in a build.
  const suffix = gameEntry[0].match(/\.([0-9a-f]{10})\.js$/)[1];
  for (const name of [...gameEntry, ...screens, ...gameUi, ...site]) {
    assert.ok(name.endsWith(`.${suffix}.js`), name);
  }
  const deep = fs
    .readdirSync(path.join(fx.output, "assets/nested"))
    .filter((n) => /^deep-Test\.[0-9a-f]{10}\.js$/.test(n));
  assert.equal(deep.length, 1);
  assert.ok(deep[0].endsWith(`.${suffix}.js`), deep[0]);
  for (const old of [
    "game-AbC123.js",
    "screens-Scn123.js",
    "Game-Ui456.js",
    "site-Xyz789.js",
    "nested/deep-Test.js",
  ]) {
    assert.equal(fs.existsSync(path.join(fx.output, "assets", old)), false, old);
  }
  // Unchanged assets (game and Vite site bundles alike) keep their original names.
  assert.equal(fs.existsSync(path.join(fx.output, "assets/other-NoApi.js")), true);
  assert.equal(fs.existsSync(path.join(fx.output, "assets/home-Home123.js")), true);
  assert.equal(fs.existsSync(path.join(fx.output, "assets/leaderboard-Lb123.js")), true);
  assert.equal(fs.existsSync(path.join(fx.output, "assets/notes-Notes123.js")), true);
  assert.equal(fs.existsSync(path.join(fx.output, "assets/home-Home123.css")), true);

  // HTML, entry chunks and imports point at the fingerprinted files.
  const play = read(fx.output, "play/index.html");
  assert.ok(play.includes(`window.__d2GameModule = "/assets/${gameEntry[0]}"`));
  assert.equal(play.includes("game-AbC123.js"), false);
  const gameSrc = read(fx.output, `assets/${gameEntry[0]}`);
  assert.ok(gameSrc.includes(`./${screens[0]}`));
  assert.ok(gameSrc.includes("new URL(`/setup.html`, location.origin)"));
  assert.equal(gameSrc.includes("screens-Scn123.js"), false);
  assert.ok(read(fx.output, "index.html").includes('src="./assets/home-Home123.js"'));
  assert.ok(read(fx.output, "leaderboards/index.html").includes('src="../assets/leaderboard-Lb123.js"'));
  assert.ok(read(fx.output, `assets/${screens[0]}`).includes("PLAY ON MOBILE"));
  assert.ok(read(fx.output, `assets/${gameUi[0]}`).includes("from=play"));
});

test("injects extractor identity and part fingerprints independent of game builds", (t) => {
  const fx = makeFixture(t);
  const extractorOf = (out) => read(out, "play/index.html").match(/window\.__d2Extractor = "([0-9a-f]{16})"/)?.[1];
  const partsOf = (out) => {
    const src = read(out, "setup.html");
    const match = src.match(/window\.__d2ExtractParts = (\{[^<]*\});/);
    assert.ok(match, "setup HTML carries __d2ExtractParts");
    return JSON.parse(match[1]);
  };

  buildWeb(optionsFor(fx));
  const first = extractorOf(fx.output);
  assert.match(first, /^[0-9a-f]{16}$/);
  const firstParts = partsOf(fx.output);
  assert.deepEqual(Object.keys(firstParts.parts), ["Items", "Monsters"]);
  assert.match(firstParts.parts.Items.fingerprint, /^[0-9a-f]{16}$/);
  assert.notEqual(firstParts.parts.Items.fingerprint, "1111111111111111", "wrapper salt applied");

  // Changing game/web build assets leaves the extractor identity and parts alone.
  write(path.join(fx.web, "assets/game-AbC123.js"), `${GAME_ASSET}// game update\n`);
  buildWeb(optionsFor(fx));
  assert.equal(extractorOf(fx.output), first);
  assert.deepEqual(partsOf(fx.output), firstParts);

  // Changing a browser extraction wrapper moves every part and the extractor tag.
  write(path.join(fx.shim, "extract/extractor.worker.js"), "export const seam = 1;\n");
  buildWeb(optionsFor(fx));
  const afterWrapper = extractorOf(fx.output);
  assert.notEqual(afterWrapper, first);
  const wrapperParts = partsOf(fx.output);
  assert.notEqual(wrapperParts.parts.Items.fingerprint, firstParts.parts.Items.fingerprint);
  assert.equal(wrapperParts.parts.Monsters.manifests[0], "monsters.json");

  // Changing the extract-worker bundle moves the extractor tag; part fingerprints stay
  // (per-part source changes move only the affected parts through extract-parts.json).
  write(fx.extractWorker, "module.exports = { update: 1 };\n");
  buildWeb(optionsFor(fx));
  assert.notEqual(extractorOf(fx.output), afterWrapper);
  assert.deepEqual(partsOf(fx.output), wrapperParts);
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

test("fails loudly when a Vite site page is missing or has a Cloudflare leftover", (t) => {
  const missingHome = makeFixture(t);
  fs.rmSync(path.join(missingHome.web, "index.html"));
  assert.throws(() => buildWeb(optionsFor(missingHome)), /missing site index\.html/);

  const missingClaim = makeFixture(t);
  fs.rmSync(path.join(missingClaim.web, "claim/index.html"));
  assert.throws(() => buildWeb(optionsFor(missingClaim)), /missing site claim\/index\.html/);

  const missingWiki = makeFixture(t);
  fs.rmSync(path.join(missingWiki.web, "wiki/index.html"));
  assert.throws(() => buildWeb(optionsFor(missingWiki)), /missing site wiki\/index\.html/);

  const dirty = makeFixture(t);
  write(
    path.join(dirty.web, "index.html"),
    SITE_INDEX_HTML.replace("</body>", '<script src="/cdn-cgi/scripts/x/email-decode.min.js"></script></body>'),
  );
  assert.throws(() => buildWeb(optionsFor(dirty)), /Cloudflare leftovers/);

  const noHead = makeFixture(t);
  write(path.join(noHead.web, "faq/index.html"), "<!doctype html><html><body>no head</body></html>");
  assert.throws(() => buildWeb(optionsFor(noHead)), /runtime config anchor not found/);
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

test("safety assertions reject Ko-fi, /cdn-cgi/, relative setup.html, placeholders and missing microphone policy", (t) => {
  const kofiTxt = makeFixture(t);
  write(path.join(kofiTxt.web, "extra/notes.txt"), "Support us on Ko-fi\n");
  assert.throws(() => buildWeb(optionsFor(kofiTxt)), /forbidden Ko-fi reference in extra\/notes\.txt/);

  const kofiJs = makeFixture(t);
  write(path.join(kofiJs.web, "assets/landing-Test123.js"), 'var s = "Support on Ko-fi";\n');
  assert.throws(() => buildWeb(optionsFor(kofiJs)), /forbidden Ko-fi reference in assets\/landing-Test123\.js/);

  const cdn = makeFixture(t);
  write(
    path.join(cdn.web, "extra/index.html"),
    '<!doctype html><html><head></head><body><script src="/cdn-cgi/scripts/x.js"></script></body></html>\n',
  );
  assert.throws(() => buildWeb(optionsFor(cdn)), /forbidden Cloudflare path \/cdn-cgi\//);

  const relativeSetup = makeFixture(t);
  write(
    path.join(relativeSetup.web, "extra/index.html"),
    '<!doctype html><html><head></head><body><script>location.assign(new URL(`setup.html`, document.baseURI));</script></body></html>\n',
  );
  assert.throws(
    () => buildWeb(optionsFor(relativeSetup)),
    /relative setup\.html link .* remains in extra\/index\.html/,
  );

  const realHeaders = fs.readFileSync(
    path.join(DEFAULTS.pagesDir, "_headers"),
    "utf8",
  );

  const headers = makeFixture(t);
  write(
    path.join(headers.pages, "_headers"),
    realHeaders.replaceAll("microphone=(self)", "microphone=()"),
  );
  assert.throws(() => buildWeb(optionsFor(headers)), /missing Permissions-Policy microphone=\(self\)/);

  const setupOnlyPolicy = makeFixture(t);
  let selfOccurrence = 0;
  const withoutSetupPolicy = realHeaders
    .split("\n")
    .map((line) => {
      if (!line.includes("microphone=(self)")) return line;
      selfOccurrence += 1;
      return selfOccurrence === 2 ? line.replace("microphone=(self)", "microphone=()") : line;
    })
    .join("\n");
  assert.notEqual(withoutSetupPolicy, realHeaders);
  write(path.join(setupOnlyPolicy.pages, "_headers"), withoutSetupPolicy);
  assert.throws(
    () => buildWeb(optionsFor(setupOnlyPolicy)),
    /missing Permissions-Policy microphone=\(self\) for \/setup/,
  );

  const noBuildMeta = makeFixture(t);
  write(
    path.join(noBuildMeta.pages, "_headers"),
    realHeaders.replace("/build.json\n", "/build-meta.json\n"),
  );
  assert.throws(() => buildWeb(optionsFor(noBuildMeta)), /_headers is missing \/build\.json/);

  const noCloudflareOnPlay = makeFixture(t);
  const missingPlayCloudflare = realHeaders.replace(
    "/play/*\n  Cache-Control: no-store, no-cache, must-revalidate\n  CDN-Cache-Control: no-store\n  Cloudflare-CDN-Cache-Control: no-store\n",
    "/play/*\n  Cache-Control: no-store, no-cache, must-revalidate\n  CDN-Cache-Control: no-store\n",
  );
  assert.notEqual(missingPlayCloudflare, realHeaders);
  write(path.join(noCloudflareOnPlay.pages, "_headers"), missingPlayCloudflare);
  assert.throws(
    () => buildWeb(optionsFor(noCloudflareOnPlay)),
    /\/play\/\* is missing Cloudflare-CDN-Cache-Control: no-store/,
  );

  const missingBuildJsonCache = makeFixture(t);
  write(
    path.join(missingBuildJsonCache.pages, "_headers"),
    realHeaders.replace(
      "/build.json\n  Cache-Control: no-store, no-cache, must-revalidate\n",
      "/build.json\n",
    ),
  );
  assert.throws(
    () => buildWeb(optionsFor(missingBuildJsonCache)),
    /\/build\.json is missing Cache-Control: no-store, no-cache, must-revalidate/,
  );

  const noImportWorkerHeaders = makeFixture(t);
  write(
    path.join(noImportWorkerHeaders.pages, "_headers"),
    realHeaders.replace("/import/worker.js\n", "/import/other.js\n"),
  );
  assert.throws(
    () => buildWeb(optionsFor(noImportWorkerHeaders)),
    /_headers is missing \/import\/worker\.js/,
  );

  const placeholderHtml = makeFixture(t);
  write(
    path.join(placeholderHtml.web, "extra/index.html"),
    '<!doctype html><html><head></head><body>Run by OPERATOR NAME</body></html>\n',
  );
  assert.throws(
    () => buildWeb(optionsFor(placeholderHtml)),
    /forbidden upstream placeholder OPERATOR NAME in extra\/index\.html/,
  );

  const placeholderJs = makeFixture(t);
  write(path.join(placeholderJs.web, "assets/game-AbC123.js"), 'export const host = "analytics.example";\n');
  assert.throws(
    () => buildWeb(optionsFor(placeholderJs)),
    /forbidden upstream placeholder analytics\.example in assets\/game-AbC123\.js/,
  );

  const placeholderTxt = makeFixture(t);
  write(path.join(placeholderTxt.web, "llms.txt"), "Home: https://d2survivors.example/\n");
  assert.throws(
    () => buildWeb(optionsFor(placeholderTxt)),
    /forbidden upstream placeholder d2survivors\.example in llms\.txt/,
  );
});

test("shim relative import verification passes on real DEFAULTS.shimDir and rejects broken relative imports", (t) => {
  const realShim = makeFixture(t);
  buildWeb(optionsFor(realShim, { shimDir: DEFAULTS.shimDir }));
  assert.equal(fs.existsSync(path.join(realShim.output, "shim/import-rewrite.js")), true);
  assert.match(read(realShim.output, "shim/replay.worker.js"), /from "\.\/import-rewrite\.js\?v=[0-9a-f]{8}"/);
  assert.equal(fs.existsSync(path.join(realShim.output, "kit")), false);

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

test("replay.lock verification copies shim/replay-worker.js, injects __d2LockId and can be opted out explicitly", (t) => {
  const fx = makeFixture(t);
  const lock = writeReplayLock(fx);

  const out = path.join(fx.tmp, "out-lock");
  const result = buildWeb(optionsFor(fx, { output: out }));
  assert.equal(result.lockId, lock.lockId);
  assert.equal(read(out, "shim/replay-worker.js"), REPLAY_WORKER_SOURCE);
  assert.equal(fs.existsSync(path.join(out, "kit")), false);
  for (const page of ["play/index.html", "setup.html", "shim/sync.html", "index.html"]) {
    assert.match(read(out, page), new RegExp(`window\\.__d2LockId = "${escapeRe(lock.lockId)}"`), page);
  }
  assert.deepEqual(JSON.parse(read(out, "build.json")), {
    apiBase: API,
    build: BUILD,
    lockId: lock.lockId,
    webRev: result.webRev,
  });

  // Rebuilt worker bytes fail loudly.
  write(fx.replayWorker, "// rebuilt worker\n");
  assert.throws(
    () => buildWeb(optionsFor(fx, { output: path.join(fx.tmp, "out-drift") })),
    /replay worker drift .*workerSha256/,
  );

  // Lock build must match --build.
  write(fx.replayWorker, REPLAY_WORKER_SOURCE);
  writeReplayLock(fx, { build: "20261222.1" });
  assert.throws(
    () => buildWeb(optionsFor(fx, { output: path.join(fx.tmp, "out-build") })),
    /replay worker drift .*build/,
  );

  // Missing lock fails unless verification is explicitly disabled.
  fs.rmSync(fx.replayLockPath);
  assert.throws(
    () => buildWeb(optionsFor(fx, { output: path.join(fx.tmp, "out-missing-lock") })),
    /missing replay\.lock\.json/,
  );
  const optedOut = buildWeb(
    optionsFor(fx, { output: path.join(fx.tmp, "out-no-verify"), verifyLock: false }),
  );
  assert.equal(optedOut.lockId, null);
  assert.equal(read(path.join(fx.tmp, "out-no-verify"), "shim/replay-worker.js"), REPLAY_WORKER_SOURCE);
  assert.equal(read(path.join(fx.tmp, "out-no-verify"), "play/index.html").includes("__d2LockId"), false);
  assert.deepEqual(JSON.parse(read(path.join(fx.tmp, "out-no-verify"), "build.json")), {
    apiBase: API,
    build: BUILD,
    webRev: optedOut.webRev,
  });
  const optedOutManifest = readShellManifest(path.join(fx.tmp, "out-no-verify"));
  assert.equal(optedOutManifest.lockId, null);
  assert.equal(optedOutManifest.webRev, optedOut.webRev);
  assert.equal(optedOutManifest.cacheName, `d2s-shell-${BUILD}-${optedOut.webRev}`);
});

test("webRev is deterministic across builds and changes with shim or game asset bytes", (t) => {
  const fx = makeFixture(t);
  const outA = path.join(fx.tmp, "out-web-a");
  const outB = path.join(fx.tmp, "out-web-b");
  const a = buildWeb(optionsFor(fx, { output: outA }));
  const b = buildWeb(optionsFor(fx, { output: outB }));
  assert.match(a.webRev, /^[0-9a-f]{10}$/);
  assert.equal(a.webRev, b.webRev);
  assert.equal(JSON.parse(read(outA, "build.json")).webRev, a.webRev);
  assert.ok(read(outA, "play/index.html").includes(`window.__d2WebRev = "${a.webRev}";`));
  assert.equal(readShellManifest(outA).webRev, a.webRev);

  const shimFx = makeFixture(t);
  write(
    path.join(shimFx.shim, "sync.js"),
    'import { qr } from "./vendor/qrcode.js";\nexport const sync = 2; export const qr2 = qr;\n',
  );
  const shimResult = buildWeb(optionsFor(shimFx, { output: path.join(shimFx.tmp, "out-shim") }));
  assert.notEqual(shimResult.webRev, a.webRev);

  const assetFx = makeFixture(t);
  write(path.join(assetFx.web, "assets/game-AbC123.js"), 'export const game = "changed";\n');
  const assetResult = buildWeb(optionsFor(assetFx, { output: path.join(assetFx.tmp, "out-asset") }));
  assert.notEqual(assetResult.webRev, a.webRev);
});

test("webRev and the Vite pages stay identical when only changelog.json changes", (t) => {
  const fx = makeFixture(t);
  const outA = path.join(fx.tmp, "out-cl-a");
  const a = buildWeb(optionsFor(fx, { output: outA }));
  const entries = JSON.parse(fs.readFileSync(fx.changelogPath, "utf8"));
  entries[0].lines[0].text = "Changed fixture line";
  write(fx.changelogPath, `${JSON.stringify(entries, null, 2)}\n`);
  const outB = path.join(fx.tmp, "out-cl-b");
  const b = buildWeb(optionsFor(fx, { output: outB }));
  assert.equal(b.webRev, a.webRev);
  assert.notEqual(read(outA, "changelog.json"), read(outB, "changelog.json"));
  assert.equal(
    read(outA, "patch-notes/index.html"),
    read(outB, "patch-notes/index.html"),
  );
});

test("buildWeb copies public/changelog.json and leaves Vite-rendered patch notes untouched", (t) => {
  const fx = makeFixture(t);
  write(
    path.join(fx.web, "changelog.json"),
    '[{"build":"20260101.1","date":"2026-01-01","lines":[{"kind":"new","text":"stale"}]}]\n',
  );
  write(
    fx.changelogPath,
    `${JSON.stringify(
      [
        {
          build: "20261229.1",
          date: "2026-12-29",
          lines: [{ kind: "new", text: "Fresh release" }],
        },
      ],
      null,
      2,
    )}\n`,
  );

  buildWeb(optionsFor(fx));

  assert.equal(read(fx.output, "changelog.json"), fs.readFileSync(fx.changelogPath, "utf8"));
  assert.equal(read(fx.output, "changelog.json").includes("stale"), false);
  const notes = read(fx.output, "patch-notes/index.html");
  assert.ok(notes.includes('id="v20261222.1"'));
  assert.equal(notes.includes('id="v20261229.1"'), false);
  assert.equal(fs.existsSync(path.join(fx.output, "download/latest.yml")), false);
});

test("Pages _headers duplicates from two matching blocks fail the build", () => {
  const headers = [
    "/*",
    "  Cross-Origin-Embedder-Policy: require-corp",
    "",
    "/shim/extract/extractor.worker.js",
    "  Cross-Origin-Embedder-Policy: require-corp",
    "",
  ].join("\n");
  assert.throws(
    () => assertUniqueSingletonHeaders(headers),
    /cross-origin-embedder-policy 2 times for \/shim\/extract\/extractor\.worker\.js/,
  );
  assert.throws(
    () =>
      assertUniqueSingletonHeaders(
        ["/shim/*", "  Content-Security-Policy: default-src 'self'", "", "/shim/*", "  Content-Security-Policy: default-src 'self'", ""].join("\n"),
      ),
    /content-security-policy 2 times/,
  );
});

test("Pages _headers detach lets a narrower block replace a global header", () => {
  const headers = [
    "/*",
    "  Permissions-Policy: camera=(), microphone=()",
    "",
    "/shim/sync.html",
    "  ! Permissions-Policy",
    "  Permissions-Policy: camera=(), microphone=(self)",
    "",
  ].join("\n");
  assert.doesNotThrow(() => assertUniqueSingletonHeaders(headers));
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
  const isolatedPaths = ["/setup.html", "/setup", "/setup/*"];
  for (const setupPath of isolatedPaths) {
    const h = blocks.get(setupPath);
    assert.ok(h, `${setupPath} block present`);
    assert.equal(h["cross-origin-opener-policy"], "same-origin");
    assert.equal(h["cross-origin-embedder-policy"], "require-corp");
  }
  const workerEntryPath = "/shim/extract/extractor.worker.js";
  const workerEntry = blocks.get(workerEntryPath);
  assert.ok(workerEntry, `${workerEntryPath} block present`);
  assert.equal(workerEntry["cross-origin-opener-policy"], "same-origin");
  assert.equal(
    workerEntry["cross-origin-embedder-policy"],
    undefined,
    "worker entry COEP comes once from /shim/extract/*",
  );
  const noStorePaths = [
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
  for (const routePath of noStorePaths) {
    const h = blocks.get(routePath);
    assert.ok(h, `${routePath} block present`);
    assert.equal(h["cache-control"], "no-store, no-cache, must-revalidate", routePath);
    assert.equal(h["cdn-cache-control"], "no-store", routePath);
    assert.equal(h["cloudflare-cdn-cache-control"], "no-store", routePath);
  }
  assert.equal(blocks.get("/assets/*")["cache-control"], "public, max-age=31536000, immutable");
  assert.equal(blocks.get("/shim/*")["cache-control"], "no-cache");
  for (const claimPath of ["/claim", "/claim/*"]) {
    const h = blocks.get(claimPath);
    assert.equal(
      h["content-security-policy"],
      blocks.get("/leaderboards/*")["content-security-policy"],
      `${claimPath} CSP matches /leaderboards/*`,
    );
  }
  const workerGraphPaths = [
    "/shim/extract/*",
    "/shim/node/*",
    "/shim/opfs.js",
    "/shim/audio-aac.js",
    "/shim/vendor/*",
    "/shim/asset-pack.worker.js",
    "/shim/asset-pack.mjs",
    "/extract-worker.cjs",
  ];
  for (const routePath of workerGraphPaths) {
    const h = blocks.get(routePath);
    assert.ok(h, `${routePath} block present`);
    assert.equal(h["cross-origin-embedder-policy"], "require-corp", `COEP on setup worker graph (${routePath})`);
  }
  for (const [routePath, h] of blocks) {
    if (isolatedPaths.includes(routePath)) continue;
    if (routePath === workerEntryPath) {
      assert.equal(h["cross-origin-embedder-policy"], undefined, "COEP for the worker entry comes once from /shim/extract/*");
      continue;
    }
    assert.equal(h["cross-origin-opener-policy"], undefined, `COOP only on setup (${routePath})`);
    if (workerGraphPaths.includes(routePath)) continue;
    assert.equal(h["cross-origin-embedder-policy"], undefined, `COEP only on setup and its worker graph (${routePath})`);
  }
  assert.equal(blocks.get("/*")["cross-origin-resource-policy"], "same-origin");

  const deploySh = path.join(pagesDir, "deploy.sh");

  const sh = fs.readFileSync(deploySh, "utf8");
  assert.match(sh, /set -euo pipefail/);
  assert.match(sh, /FROM_SOURCE="\$\{FROM_SOURCE:-1\}"/);
  assert.match(sh, /npx vite build --outDir work\/dist\/web/);
  assert.match(sh, /node tools\/browser\/lib\/build-web\.mjs --from-source --input work\/dist\/web --api-base "\$API_BASE" --build "\$BUILD_ID" --replay-worker "\$WORKER_PATH" --verify-lock/);
  assert.match(sh, /node tools\/browser\/lib\/build-web\.mjs --api-base "\$API_BASE" --build "\$BUILD_ID" --replay-worker "\$WORKER_PATH" --verify-lock/);
  assert.match(sh, /npx wrangler pages deploy work\/build\/web --project-name "\$PROJECT_NAME" --branch "\$\{PAGES_BRANCH:-main\}"/);
  // The shell script and its POSIX executable bits require a POSIX host; the portable content checks above and below do not.
  if (process.platform !== "win32") {
    const stat = fs.statSync(deploySh);
    assert.notEqual(stat.mode & 0o111, 0, "deploy.sh is executable");
    const syntax = spawnSync("bash", ["-n", deploySh], { encoding: "utf8" });
    assert.equal(syntax.status, 0, syntax.stderr);
    const help = spawnSync("bash", [deploySh, "--help"], { encoding: "utf8" });
    assert.equal(help.status, 0, help.stderr);
    assert.match(help.stdout, /--api-base/);
  }

  const redirects = fs.readFileSync(path.join(pagesDir, "_redirects"), "utf8");
  const redirectLines = redirects.split("\n").map((line) => line.trim()).filter((line) => line && !line.startsWith("#"));
  assert.equal(redirectLines.includes("/ /play/ 302"), false);
  assert.ok(redirectLines.includes("/play /play/ 302"));
  assert.ok(redirectLines.includes("/play/setup.html /setup 301"));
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

test("deploy.sh resolves the repo root and invokes build-web and wrangler from it", { skip: process.platform === "win32" ? "requires Bash and POSIX executable modes" : false }, (t) => {
  const pagesDir = DEFAULTS.pagesDir;
  // tools/browser/deploy/pages -> 4 levels up is the repo root.
  assert.equal(path.resolve(pagesDir, "../../../.."), REPO_ROOT);
  const deploySh = path.join(pagesDir, "deploy.sh");
  const sh = fs.readFileSync(deploySh, "utf8");
  assert.match(sh, /WEB_ROOT="\$\(cd "\$SCRIPT_DIR\/\.\.\/\.\.\/\.\.\/\.\." && pwd\)"/);
  const replayWorker = fs.existsSync(path.join(REPO_ROOT, "vendor/d2-replay/dist/browser-worker.js"))
    ? `${REPO_ROOT}/vendor/d2-replay/dist/browser-worker.js`
    : `${REPO_ROOT}/../../packages/replay/dist/browser-worker.js`;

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
      `#!/usr/bin/env bash\nset -euo pipefail\n{\n  printf '%s\\n' "---"\n  printf '%s\\n' "$PWD"\n  printf '%s\\n' "$@"\n} >> "$CAPTURE_DIR/${name}.log"\n`,
    );
    fs.chmodSync(stub, 0o755);
  }
  const readLog = (file) =>
    fs
      .readFileSync(file, "utf8")
      .split("---\n")
      .filter((chunk) => chunk.trim() !== "")
      .map((chunk) => {
        const [cwd, ...args] = chunk.trimEnd().split("\n");
        return { cwd, args };
      });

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
  const nodeLog = readLog(path.join(capture, "node.log"));
  assert.equal(nodeLog.length, 2);
  assert.equal(nodeLog[0].cwd, REPO_ROOT);
  assert.deepEqual(nodeLog[0].args, ["tools/browser/lib/build-setup-assets.mjs"]);
  assert.equal(nodeLog[1].cwd, REPO_ROOT);
  assert.deepEqual(nodeLog[1].args, [
    "tools/browser/lib/build-web.mjs",
    "--from-source",
    "--input",
    "work/dist/web",
    "--api-base",
    API,
    "--build",
    BUILD,
    "--replay-worker",
    replayWorker,
    "--verify-lock",
  ]);
  const npxLog = readLog(path.join(capture, "npx.log"));
  assert.equal(npxLog.length, 2);
  assert.equal(npxLog[0].cwd, REPO_ROOT);
  assert.deepEqual(npxLog[0].args, ["vite", "build", "--outDir", "work/dist/web"]);
  assert.equal(npxLog[1].cwd, REPO_ROOT);
  assert.deepEqual(npxLog[1].args, [
    "wrangler",
    "pages",
    "deploy",
    "work/build/web",
    "--project-name",
    "d2s-test-pages",
    "--branch",
    "main",
  ]);

  // PAGES_BRANCH overrides the production branch (preview deployments).
  const previewCapture = path.join(tmp, "capture-preview");
  fs.mkdirSync(previewCapture, { recursive: true });
  const preview = spawnSync(
    "bash",
    [deploySh, "--api-base", API, "--build", BUILD, "--project-name", "d2s-test-pages"],
    {
      encoding: "utf8",
      env: {
        ...process.env,
        PATH: `${bin}:${process.env.PATH ?? ""}`,
        CAPTURE_DIR: previewCapture,
        PAGES_BRANCH: "feat/preview",
      },
    },
  );
  assert.equal(preview.status, 0, preview.stderr);
  const previewLog = readLog(path.join(previewCapture, "npx.log"));
  assert.equal(previewLog.length, 2);
  assert.equal(previewLog.at(-1).args.at(-1), "feat/preview");

  // --deminified opts into the legacy work/deminified/web tree (no Vite build).
  const deminifiedCapture = path.join(tmp, "capture-deminified");
  fs.mkdirSync(deminifiedCapture, { recursive: true });
  const deminified = spawnSync(
    "bash",
    [
      deploySh,
      "--api-base",
      API,
      "--build",
      BUILD,
      "--project-name",
      "d2s-test-pages",
      "--deminified",
    ],
    {
      encoding: "utf8",
      env: {
        ...process.env,
        PATH: `${bin}:${process.env.PATH ?? ""}`,
        CAPTURE_DIR: deminifiedCapture,
      },
    },
  );
  assert.equal(deminified.status, 0, deminified.stderr);
  const deminifiedNodeLog = readLog(path.join(deminifiedCapture, "node.log"));
  assert.equal(deminifiedNodeLog.length, 2);
  assert.equal(deminifiedNodeLog[0].cwd, REPO_ROOT);
  assert.deepEqual(deminifiedNodeLog[0].args, ["tools/browser/lib/build-setup-assets.mjs"]);
  assert.equal(deminifiedNodeLog[1].cwd, REPO_ROOT);
  assert.deepEqual(deminifiedNodeLog[1].args, [
    "tools/browser/lib/build-web.mjs",
    "--api-base",
    API,
    "--build",
    BUILD,
    "--replay-worker",
    replayWorker,
    "--verify-lock",
  ]);
  const deminifiedNpxLog = readLog(path.join(deminifiedCapture, "npx.log"));
  assert.equal(deminifiedNpxLog.length, 1);
  assert.deepEqual(deminifiedNpxLog[0].args, [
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

test("deploy.sh defaults --api-base, --project-name and --build with zero flags", { skip: process.platform === "win32" ? "requires Bash and POSIX executable modes" : false }, (t) => {
  const deploySh = path.join(DEFAULTS.pagesDir, "deploy.sh");
  const lockBuild = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "replay.lock.json"), "utf8")).build;
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "d2s-deploy-sh-defaults-"));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const bin = path.join(tmp, "bin");
  const capture = path.join(tmp, "capture");
  fs.mkdirSync(bin, { recursive: true });
  fs.mkdirSync(capture, { recursive: true });
  write(
    path.join(bin, "node"),
    `#!/usr/bin/env bash\nset -euo pipefail\nif [ "\${1:-}" = "-e" ]; then exec "$REAL_NODE" "$@"; fi\n{\n  printf '%s\\n' "---"\n  printf '%s\\n' "$PWD"\n  printf '%s\\n' "$@"\n} >> "$CAPTURE_DIR/node.log"\n`,
  );
  write(
    path.join(bin, "npx"),
    `#!/usr/bin/env bash\nset -euo pipefail\n{\n  printf '%s\\n' "---"\n  printf '%s\\n' "$PWD"\n  printf '%s\\n' "$@"\n} >> "$CAPTURE_DIR/npx.log"\n`,
  );
  fs.chmodSync(path.join(bin, "node"), 0o755);
  fs.chmodSync(path.join(bin, "npx"), 0o755);
  const readLog = (file) =>
    fs
      .readFileSync(file, "utf8")
      .split("---\n")
      .filter((chunk) => chunk.trim() !== "")
      .map((chunk) => {
        const [cwd, ...args] = chunk.trimEnd().split("\n");
        return { cwd, args };
      });

  const env = {
    ...process.env,
    PATH: `${bin}:${process.env.PATH ?? ""}`,
    CAPTURE_DIR: capture,
    REAL_NODE: process.execPath,
  };
  for (const key of ["API_BASE", "BUILD", "PROJECT_NAME", "PAGES_BRANCH", "FROM_SOURCE"]) {
    delete env[key];
  }
  const res = spawnSync("bash", [deploySh], { encoding: "utf8", env });
  assert.equal(res.status, 0, res.stderr);
  const nodeLog = readLog(path.join(capture, "node.log"));
  assert.equal(nodeLog.length, 2);
  assert.equal(nodeLog[0].cwd, REPO_ROOT);
  assert.deepEqual(nodeLog[0].args, ["tools/browser/lib/build-setup-assets.mjs"]);
  assert.equal(nodeLog[1].cwd, REPO_ROOT);
  assert.deepEqual(nodeLog[1].args, [
    "tools/browser/lib/build-web.mjs",
    "--from-source",
    "--input",
    "work/dist/web",
    "--api-base",
    "https://d2s-api.smurfiez.com",
    "--build",
    lockBuild,
    "--replay-worker",
    fs.existsSync(path.join(REPO_ROOT, "vendor/d2-replay/dist/browser-worker.js"))
      ? `${REPO_ROOT}/vendor/d2-replay/dist/browser-worker.js`
      : `${REPO_ROOT}/../../packages/replay/dist/browser-worker.js`,
    "--verify-lock",
  ]);
  const npxLog = readLog(path.join(capture, "npx.log"));
  assert.equal(npxLog.length, 2);
  assert.equal(npxLog[0].cwd, REPO_ROOT);
  assert.deepEqual(npxLog[0].args, ["vite", "build", "--outDir", "work/dist/web"]);
  assert.equal(npxLog[1].cwd, REPO_ROOT);
  assert.deepEqual(npxLog[1].args, [
    "wrangler",
    "pages",
    "deploy",
    "work/build/web",
    "--project-name",
    "d2s",
    "--branch",
    "main",
  ]);
});
