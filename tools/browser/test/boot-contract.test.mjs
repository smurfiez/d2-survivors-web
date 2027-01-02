import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, "../../..");

function gameAssetDir() {
  for (const rel of ["work/deminified/web/assets"]) {
    const dir = path.join(repoRoot, rel);
    if (fs.existsSync(dir)) return dir;
  }
  return null;
}

function findAsset(dir, prefix) {
  return fs
    .readdirSync(dir)
    .find((name) => name.startsWith(prefix) && name.endsWith(".js")) ?? null;
}

test("stock game module keeps the gate anchors the shim targets", () => {
  const dir = gameAssetDir();
  if (!dir) return;
  const game = findAsset(dir, "game-");
  const choice = findAsset(dir, "choice-");
  const saveTransfer = findAsset(dir, "saveTransfer-");
  assert.ok(game && choice && saveTransfer, "game/choice/saveTransfer assets present");
  const gameSrc = fs.readFileSync(path.join(dir, game), "utf8");
  const choiceSrc = fs.readFileSync(path.join(dir, choice), "utf8");
  const saveSrc = fs.readFileSync(path.join(dir, saveTransfer), "utf8");

  // Boot gate + 404/setup redirect + fetch wrapper.
  assert.match(gameSrc, /hostedFiles/);
  assert.match(gameSrc, /setup\.html/);
  assert.match(gameSrc, /serviceWorker\.controller/);
  assert.match(gameSrc, /serviceWorker\.register/);
  assert.match(gameSrc, /choice_t\(\)/);
  assert.match(gameSrc, /choice_n\(\)/);
  // own-files choice + SW controller requirement.
  assert.match(choiceSrc, /d2s:files/);
  assert.match(choiceSrc, /navigator\.serviceWorker\?\.controller/);
  // Stock import worker status check.
  assert.match(saveSrc, /import\/worker\.js/);
});

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.once("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

test("serve.mjs imports and uses the game UI transforms", () => {
  const serve = fs.readFileSync(path.join(here, "../serve.mjs"), "utf8");
  assert.match(serve, /import\s*\{[\s\S]*?\btransformGameAsset\b[\s\S]*?\bmissingGamePatches\b[\s\S]*?\}\s*from\s*"\.\/lib\/transform\.mjs"/);
  assert.match(serve, /transformGameAsset\(/);
  assert.match(serve, /missingGamePatches\(/);
});

test("serve.mjs keeps the boot contract and fails closed for /d2 without a service worker", async () => {
  if (!gameAssetDir() || !fs.existsSync(path.resolve(repoRoot, "work/dist/setup/index.html"))) return;
  const port = await freePort();
  const buildId = "20261222.1-fork.1";
  const child = spawn(
    process.execPath,
    [path.join(here, "../serve.mjs"), "--port", String(port), "--build", buildId],
    { cwd: repoRoot, stdio: ["ignore", "ignore", "pipe"] },
  );
  let stderr = "";
  child.stderr.on("data", (chunk) => {
    stderr += chunk.toString();
  });
  try {
    const base = `http://127.0.0.1:${port}`;
    let playHtml = null;
    const deadline = Date.now() + 10000;
    while (Date.now() < deadline && child.exitCode === null) {
      try {
        const res = await fetch(`${base}/play/`);
        if (res.ok) {
          playHtml = await res.text();
          break;
        }
      } catch {
        // Server not listening yet.
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    assert.ok(playHtml, `serve did not answer /play/ (stderr: ${stderr.slice(0, 400)})`);
    assert.match(playHtml, /<style[^>]*>[\s\S]*?body\.no-run #hud[^{]*\{[^}]*visibility:\s*hidden/);
    assert.match(playHtml, /<script>window\.__d2GameModule = "\/assets\/game-[A-Za-z0-9_-]+\.js";<\/script>/);
    assert.match(playHtml, /<script type="module" src="\/boot\.js"><\/script>/);
    assert.equal(playHtml.includes('src="../assets/game-'), false);

    const moduleMatch = playHtml.match(/window\.__d2GameModule = "([^"]+)"/);
    const gameRes = await fetch(`${base}${moduleMatch[1]}`);
    assert.equal(gameRes.status, 200);
    const gameSrc = await gameRes.text();
    assert.match(gameSrc, /hostedFiles/);
    assert.match(gameSrc, /setup\.html/);
    assert.match(gameSrc, /serviceWorker\.controller/);
    assert.match(gameSrc, /choice_t\(\)/);

    // Game UI transforms are applied to served screens-* and Game-* assets.
    const deminifiedAssets = path.join(repoRoot, "work/deminified/web/assets");
    if (fs.existsSync(deminifiedAssets)) {
      const screensName = findAsset(deminifiedAssets, "screens-");
      const gameUiName = fs
        .readdirSync(deminifiedAssets)
        .find((name) => /^Game-.*\.js$/.test(name));
      assert.ok(screensName, "screens-*.js asset present");
      assert.ok(gameUiName, "Game-*.js asset present");

      const screensRes = await fetch(`${base}/assets/${screensName}`);
      assert.equal(screensRes.status, 200);
      const screensSrc = await screensRes.text();
      assert.ok(screensSrc.includes("PLAY ON MOBILE"));
      assert.equal(screensSrc.includes("HELP CHECK RUNS"), false);
      assert.ok(screensSrc.includes("new URL(`/setup.html`, location.origin)"));
      assert.equal(
        /new URL\(`[^`]*setup\.html[^`]*`, document\.baseURI\)/.test(screensSrc),
        false,
      );

      const gameUiRes = await fetch(`${base}/assets/${gameUiName}`);
      assert.equal(gameUiRes.status, 200);
      const gameUiSrc = await gameUiRes.text();
      assert.ok(
        gameUiSrc.includes(
          "mobile: () => lang_g(() => location.assign(new URL(`/setup?mode=send&from=play`, location.origin))),",
        ),
      );
      assert.ok(gameUiSrc.includes("new URL(`/setup.html`, location.origin)"));
      assert.ok(gameUiSrc.includes("new URL(`/setup.html?use=hosted`, location.origin)"));
    }

    const swRes = await fetch(`${base}/sw.js`);
    assert.equal(swRes.status, 200);
    const swSrc = await swRes.text();
    assert.match(swSrc, /handleD2Asset/);
    assert.match(swSrc, /const APP_SHELL_MANIFEST = null;/, "dev sw.js keeps the build marker");
    assert.equal(/^\s*import\s/m.test(swSrc), false, "sw.js must be a classic worker script");
    assert.equal(/^\s*export\s/m.test(swSrc), false, "sw.js must not have ES module exports");

    const shimRes = await fetch(`${base}/shim/index.js`);
    assert.equal(shimRes.status, 200);
    const shimSrc = await shimRes.text();
    assert.match(shimSrc, /serviceWorker/);
    assert.match(shimSrc, /d2s:files/);
    assert.match(shimSrc, /\/sw\.js/);

    const workerRes = await fetch(`${base}/import/worker.js`);
    assert.equal(workerRes.status, 200);
    const workerSource = await workerRes.text();
    const expectedWorker = fs.readFileSync(
      path.join(here, "../shim/import-worker.js"),
      "utf8",
    );
    assert.equal(workerSource, expectedWorker);
    assert.match(workerSource, /type: "status", check: \{ state: "ok" \}/);
    assert.equal(/^\s*(?:export|import)\b/m.test(workerSource), false);
    assert.doesNotThrow(() => new Function(workerSource));

    // /d2/* is service-worker only in the dev harness: raw HTTP fails closed.
    const d2Res = await fetch(`${base}/d2/items.json`);
    assert.equal(d2Res.status, 404);
    const setupRes = await fetch(`${base}/play/setup.html`);
    assert.equal(setupRes.status, 404);

    // Dev setup output hardens CSP (inline bootstrap + same-origin touch.css).
    for (const setupPath of ["/setup", "/setup.html"]) {
      const setupHtml = await fetch(`${base}${setupPath}`);
      assert.equal(setupHtml.status, 200, setupPath);
      const setupText = await setupHtml.text();
      assert.match(setupText, /script-src 'self' 'unsafe-inline'/, setupPath);
      assert.match(setupText, /style-src 'self' 'unsafe-inline'/, setupPath);
      assert.match(setupText, /import \{ initSetup \} from "\/shim\/index\.js\?v=5"/, setupPath);
      assert.equal(setupHtml.headers.get("cross-origin-opener-policy"), "same-origin", setupPath);
      assert.equal(setupHtml.headers.get("cross-origin-embedder-policy"), "require-corp", setupPath);
      assert.match(setupText, new RegExp(`window\\.__d2Build = "${buildId.replace(/\./g, "\\.")}";`), setupPath);
      assert.ok(setupText.includes('<script src="/shim/vendor/qrcode.js"></script>'), setupPath);
      assert.ok(setupText.includes('<script type="module" src="/shim/sync.js"></script>'), setupPath);
      assert.equal(setupText.includes("d2s-sync-link"), false, setupPath);
    }
    // The setup page is cross-origin isolated, so Chrome only loads its module
    // worker when the worker script response itself carries COEP.
    const extractWorker = await fetch(`${base}/shim/extract/extractor.worker.js`);
    assert.equal(extractWorker.status, 200);
    assert.equal(extractWorker.headers.get("cross-origin-opener-policy"), "same-origin");
    assert.equal(extractWorker.headers.get("cross-origin-embedder-policy"), "require-corp");
    for (const assetPackPath of ["/shim/asset-pack.worker.js", "/shim/asset-pack.mjs"]) {
      const assetPack = await fetch(`${base}${assetPackPath}`);
      assert.equal(assetPack.status, 200, assetPackPath);
      assert.equal(assetPack.headers.get("cross-origin-embedder-policy"), "require-corp", assetPackPath);
      assert.equal(assetPack.headers.get("cross-origin-opener-policy"), null, assetPackPath);
    }
    const touchCss = await fetch(`${base}/shim/touch.css`);
    assert.equal(touchCss.status, 200);
  } finally {
    try {
      child.kill("SIGTERM");
    } catch {
      // Already gone.
    }
    await new Promise((resolve) => {
      if (child.exitCode !== null) {
        resolve();
        return;
      }
      const timer = setTimeout(resolve, 1000);
      child.once("exit", () => {
        clearTimeout(timer);
        resolve();
      });
    });
  }
});
