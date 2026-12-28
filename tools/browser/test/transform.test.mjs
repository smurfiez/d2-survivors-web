import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  BOOT_TAG,
  SETUP_SYNC_LINK,
  hasRelativeSetupLink,
  injectBuild,
  injectRuntimeConfig,
  injectSyncLink,
  runtimeConfigTag,
  transformPlayHtml,
  transformSetupHtml,
} from "../lib/transform.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, "../../..");

const PLAY_FIXTURE =
  '<!doctype html><html><head>\n' +
  '<script type="module" crossorigin src="../assets/game-AbC123.js"></script>\n' +
  '<link rel="stylesheet" crossorigin href="../assets/game-Xyz.css">\n' +
  "</head><body class=\"no-run\"><div id=\"hud\"></div></body></html>";

const SETUP_FIXTURE =
  '<!doctype html>\n<html><head>\n' +
  '<meta http-equiv="Content-Security-Policy" content="default-src \'self\'; style-src \'self\' \'unsafe-inline\'; font-src \'self\'" />\n' +
  '<link rel="stylesheet" href="setup.css" />\n' +
  '<script type="module" src="setup.js"></script>\n' +
  '</head><body><main>\n' +
  '<img class="icon" src="icon-512.png" alt="" />\n' +
  '<p class="legal">legal</p>\n' +
  "</main></body></html>\n";

test("transformPlayHtml replaces the game module with boot.js and the first-paint hide style", () => {
  const out = transformPlayHtml(PLAY_FIXTURE);
  assert.match(out, /window\.__d2GameModule = "\/assets\/game-AbC123\.js"/);
  assert.match(out, /<script type="module" src="\/boot\.js"><\/script>/);
  assert.ok(!out.includes('src="../assets/game-'));
  const style = out.match(/<style[^>]*>([\s\S]*?)<\/style>/);
  assert.ok(style, "inline critical style is injected into the play page");
  assert.match(style[1], /body\.no-run #hud[^{]*\{[^}]*visibility:\s*hidden/);
  assert.match(style[1], /body\.no-run #ctrlpnl/);
  assert.match(style[1], /body\.no-run #touch/);
  assert.ok(
    out.indexOf("<style") < out.indexOf('rel="stylesheet"'),
    "inline hide rule comes before the game stylesheet links",
  );
});

test("transformPlayHtml fails loudly when the initial no-run body class or script moves", () => {
  assert.throws(
    () =>
      transformPlayHtml(
        '<!doctype html><html><head>\n<script type="module" crossorigin src="../assets/game-AbC123.js"></script>\n</head><body><div id="hud"></div></body></html>',
      ),
    /no-run body not found/,
  );
  assert.throws(() => transformPlayHtml("<html></html>"), /game script tag not found/);
  const tag = '<script type="module" crossorigin src="../assets/game-abc.js"></script>';
  assert.throws(
    () => transformPlayHtml(tag + tag + '<body class="no-run"></body>'),
    /game script tag not found/,
  );
});

test("injectBuild adds window.__d2Build before the boot script and escapes the value", () => {
  const out = injectBuild(BOOT_TAG, '1.0.0"><x');
  assert.ok(out.indexOf("window.__d2Build") < out.indexOf("/boot.js"));
  assert.match(out, /window\.__d2Build = "1\.0\.0\\">\\u003cx";/);
  assert.throws(() => injectBuild("<html></html>", "1.0.0"), /boot script tag not found/);
});

test("runtimeConfigTag and injectRuntimeConfig place the config before boot/setup/head", () => {
  assert.equal(
    runtimeConfigTag("https://api.example.com", "wss://api.example.com/ws-signal", "build-1", "kit-1"),
    '<script>window.__d2ApiBase = "https://api.example.com"; window.__d2SignalUrl = "wss://api.example.com/ws-signal"; window.__d2Build = "build-1"; window.__d2KitId = "kit-1";</script>\n    ',
  );
  const play = injectRuntimeConfig(
    `${BOOT_TAG}`,
    "https://api.example.com",
    "wss://api.example.com/ws-signal",
    null,
    "kit-1",
  );
  assert.match(play, /window\.__d2ApiBase = "https:\/\/api\.example\.com"/);
  assert.match(play, /window\.__d2KitId = "kit-1"/);
  assert.ok(play.indexOf("window.__d2ApiBase") < play.indexOf("/boot.js"));

  const headOnly = injectRuntimeConfig("<html><head></head><body></body></html>", "", "");
  assert.equal(
    headOnly,
    '<html><head><script>window.__d2ApiBase = ""; window.__d2SignalUrl = "";</script>\n    </head><body></body></html>',
  );
  assert.throws(() => injectRuntimeConfig("<html></html>", "", ""), /anchor not found/);
  // Values are escaped so a hostile build id cannot close the script tag.
  assert.ok(
    !injectRuntimeConfig("<head></head>", "", "", "</script>").includes('"</script>"'),
  );
});

test("injectSyncLink places the sync anchor inside main before the legal footer and is idempotent", () => {
  const html =
    '<!doctype html><html><body><div class="stage"><main><p class="legal">legal</p></main></div></body></html>';
  const out = injectSyncLink(html);
  assert.ok(out.includes('href="/shim/sync.html"'));
  assert.ok(out.includes("Send/receive files from another device"));
  assert.ok(out.indexOf('href="/shim/sync.html"') < out.indexOf('<p class="legal"'));
  assert.equal(injectSyncLink(out), out);

  for (const marker of ["</main>", "</body>"]) {
    const fallback = `<!doctype html><html><body><main>${marker === "</main>" ? "" : "x"}</main></body></html>`;
    const injected = injectSyncLink(fallback);
    assert.ok(injected.includes('href="/shim/sync.html"'));
    assert.equal(injectSyncLink(injected), injected);
  }
  const noBody = injectSyncLink("<p>fragment</p>");
  assert.equal(noBody, `<p>fragment</p>${SETUP_SYNC_LINK}`);
});

test("transformSetupHtml rewrites /setup/* assets, hardens CSP and injects config/sync/bootstrap in order", () => {
  const out = transformSetupHtml(SETUP_FIXTURE, {
    apiBase: "https://api.example.com",
    signalUrl: "wss://api.example.com/ws-signal",
    build: "20261224.1-fork.1",
    kitId: "kit-1",
  });
  assert.ok(out.includes('href="/setup/setup.css"'));
  assert.ok(out.includes('src="/setup/setup.js"'));
  assert.ok(out.includes('src="/setup/icon-512.png"'));
  assert.equal(out.includes('href="setup.css"'), false);
  assert.match(out, /script-src 'self' 'unsafe-inline'/);
  assert.match(out, /style-src 'self' 'unsafe-inline'/);
  assert.match(out, /connect-src 'self' https:\/\/api\.example\.com/);
  assert.match(
    out,
    /<script>window\.__d2ApiBase = "https:\/\/api\.example\.com"; window\.__d2SignalUrl = "wss:\/\/api\.example\.com\/ws-signal"; window\.__d2Build = "20261224\.1-fork\.1"; window\.__d2KitId = "kit-1";<\/script>/,
  );
  assert.ok(out.includes('href="/shim/sync.html"'));
  assert.ok(out.indexOf('href="/shim/sync.html"') < out.indexOf('<p class="legal"'));
  const bootstrap =
    '<script type="module">import { initSetup } from "/shim/index.js?v=3"; await initSetup();</script>';
  assert.equal(out.split(bootstrap).length - 1, 1);
  const config = out.indexOf("window.__d2ApiBase");
  const bootstrapAt = out.indexOf(bootstrap);
  const scriptAt = out.indexOf('<script type="module" src="/setup/setup.js"></script>');
  assert.ok(config !== -1 && config < bootstrapAt && bootstrapAt < scriptAt);
});

test("transformSetupHtml hardens an existing script-src and rejects nonce/hash or missing anchors", () => {
  const hardened = transformSetupHtml(
    SETUP_FIXTURE.replace(
      "default-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'",
      "default-src 'self'; script-src 'self'; font-src 'self'",
    ),
    { apiBase: "", signalUrl: "" },
  );
  assert.match(hardened, /script-src 'self' 'unsafe-inline'/);
  assert.match(hardened, /style-src 'self' 'unsafe-inline'/);
  assert.equal(hardened.includes("connect-src"), false);

  assert.throws(
    () =>
      transformSetupHtml(
        SETUP_FIXTURE.replace(
          "default-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'",
          "default-src 'self'; script-src 'nonce-abc123'",
        ),
        { apiBase: "https://api.example.com" },
      ),
    /nonce\/hash|unsafe-inline/,
  );
  assert.throws(
    () =>
      transformSetupHtml(
        SETUP_FIXTURE.replace(/<meta http-equiv="Content-Security-Policy"[^>]*\/>\n/, ""),
        {},
      ),
    /setup CSP meta tag not found/,
  );
  assert.throws(
    () =>
      transformSetupHtml(
        SETUP_FIXTURE.replace('<script type="module" src="setup.js"></script>', ""),
        {},
      ),
    /setup script tag not found/,
  );
});

test("transformSetupHtml works on the real desktop/setup/index.html source", () => {
  const source = fs.readFileSync(path.join(repoRoot, "desktop/setup/index.html"), "utf8");
  const out = transformSetupHtml(source, {
    apiBase: "https://api.example.com",
    signalUrl: "wss://api.example.com/ws-signal",
    build: "build-1",
  });
  assert.ok(out.includes('src="/setup/setup.js"'));
  assert.ok(out.includes('href="/setup/setup.css"'));
  assert.ok(out.includes('src="/setup/icon-512.png"'));
  assert.match(out, /connect-src 'self' https:\/\/api\.example\.com/);
  assert.ok(out.includes('href="/shim/sync.html"'));
  assert.match(out, /window\.__d2Build = "build-1"/);
});

test("hasRelativeSetupLink flags document.baseURI setup URLs and ignores other baseURI uses", () => {
  assert.equal(
    hasRelativeSetupLink("location.assign(new URL(`setup.html`, document.baseURI));"),
    true,
  );
  assert.equal(
    hasRelativeSetupLink("new URL(`setup.html${x ? `?reason=${x}` : ``}`, document.baseURI)"),
    true,
  );
  assert.equal(hasRelativeSetupLink("new URL('/setup.html', location.origin)"), false);
  assert.equal(hasRelativeSetupLink("new URL(`../icon-512.png`, document.baseURI)"), false);
  assert.equal(hasRelativeSetupLink("const base = document.baseURI;"), false);
  assert.equal(hasRelativeSetupLink(""), false);
});
