import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, "../../..");

function write(file, content) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}

test("game source keeps the gate anchors the shim targets", () => {
  const gate = fs.readFileSync(path.join(repoRoot, "src/game/ownFiles/gate.ts"), "utf8");
  const choice = fs.readFileSync(path.join(repoRoot, "src/game/ownFiles/choice.ts"), "utf8");
  const importer = fs.readFileSync(path.join(repoRoot, "src/game/ownFiles/importer.ts"), "utf8");

  // Boot gate + setup redirect + fetch wrapper.
  assert.match(gate, /hostedFiles/);
  assert.match(gate, /\/setup\.html/);
  assert.match(gate, /serviceWorker\.register/);
  assert.match(gate, /serviceWorker\.controller/);
  // Own-files choice + SW controller requirement.
  assert.match(choice, /d2s:files/);
  assert.match(choice, /navigator\.serviceWorker\?\.controller/);
  // Stock import worker status check.
  assert.match(importer, /import\/worker\.js/);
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

const PLAY_ORIGINAL =
  '<!doctype html><html><head>\n' +
  '<script type="module" crossorigin src="../assets/game-Test123.js"></script>\n' +
  '</head><body class="no-run"><div id="hud"></div></body></html>\n';
const SETUP_ORIGINAL =
  '<!doctype html><html><head>\n' +
  '<meta http-equiv="Content-Security-Policy" content="default-src \'self\'; style-src \'self\' \'unsafe-inline\'; font-src \'self\'" />\n' +
  '<link rel="stylesheet" href="setup.css" />\n' +
  '<script type="module" src="setup.js"></script>\n' +
  '</head><body><main><p class="legal">legal</p></main></body></html>\n';

function makeServeFixture(t) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "d2s-serve-"));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const web = path.join(tmp, "web");
  const setup = path.join(tmp, "setup");
  const kit = path.join(tmp, "kit");
  const extractWorker = path.join(tmp, "extract-worker.cjs");
  write(path.join(web, "play/index.html"), PLAY_ORIGINAL);
  write(
    path.join(web, "assets/game-Test123.js"),
    'const hostedFiles = true; // source-built game chunk\n',
  );
  write(path.join(setup, "index.html"), SETUP_ORIGINAL);
  write(path.join(setup, "setup.js"), "export const setup = 1;\n");
  write(path.join(setup, "setup.css"), "body{}\n");
  write(path.join(kit, "kit.json"), '{"build":"test"}\n');
  write(extractWorker, "module.exports = {};\n");
  return { tmp, web, setup, kit, extractWorker };
}

test("serve.mjs imports the page transforms and no longer patches minified game assets", () => {
  const serve = fs.readFileSync(path.join(here, "../serve.mjs"), "utf8");
  assert.match(serve, /import\s*\{[\s\S]*?\btransformPlayHtml\b[\s\S]*?\btransformSetupHtml\b[\s\S]*?\}\s*from\s*"\.\/lib\/transform\.mjs"/);
  assert.equal(serve.includes("transformGameAsset"), false);
  assert.equal(serve.includes("missingGamePatches"), false);
  assert.equal(serve.includes("work/deminified"), false);
  assert.equal(serve.includes("extracted/desktop/dist"), false);
});

test("serve.mjs keeps the boot contract and fails closed for /d2 without a service worker", async (t) => {
  const fx = makeServeFixture(t);
  const port = await freePort();
  const buildId = "20261222.1-fork.1";
  const child = spawn(
    process.execPath,
    [
      path.join(here, "../serve.mjs"),
      "--port",
      String(port),
      "--build",
      buildId,
      "--web",
      fx.web,
      "--setup",
      fx.setup,
      "--extract-worker",
      fx.extractWorker,
      "--kit",
      fx.kit,
    ],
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
    assert.match(playHtml, /<script>window\.__d2GameModule = "\/assets\/game-Test123\.js";<\/script>/);
    assert.match(playHtml, /<script type="module" src="\/boot\.js"><\/script>/);
    assert.equal(playHtml.includes('src="../assets/game-'), false);
    assert.match(playHtml, new RegExp(`window\\.__d2ApiBase = ""; window\\.__d2SignalUrl = "ws://127\\.0\\.0\\.1:${port}/ws-signal";`));
    assert.match(playHtml, new RegExp(`window\\.__d2Build = "${buildId.replace(/\./g, "\\.")}"`));

    const moduleMatch = playHtml.match(/window\.__d2GameModule = "([^"]+)"/);
    const gameRes = await fetch(`${base}${moduleMatch[1]}`);
    assert.equal(gameRes.status, 200);
    assert.equal(await gameRes.text(), 'const hostedFiles = true; // source-built game chunk\n');

    const swRes = await fetch(`${base}/sw.js`);
    assert.equal(swRes.status, 200);
    const swSrc = await swRes.text();
    assert.match(swSrc, /handleD2Asset/);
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
    const obsoleteSetup = await fetch(`${base}/play/setup.html`);
    assert.equal(obsoleteSetup.status, 404);

    // Dev setup output hardens CSP (inline bootstrap + same-origin touch.css).
    const setupHtml = await fetch(`${base}/setup.html`);
    assert.equal(setupHtml.status, 200);
    const setupText = await setupHtml.text();
    assert.match(setupText, /script-src 'self' 'unsafe-inline'/);
    assert.match(setupText, /style-src 'self' 'unsafe-inline'/);
    assert.match(setupText, /import \{ initSetup \} from "\/shim\/index\.js\?v=3"/);
    assert.match(setupText, /src="\/setup\/setup\.js"/);
    assert.ok(setupText.includes('href="/shim/sync.html"'));
    assert.equal(setupHtml.headers.get("cross-origin-opener-policy"), "same-origin");
    assert.equal(setupHtml.headers.get("cross-origin-embedder-policy"), "require-corp");
    assert.match(setupText, new RegExp(`window\\.__d2Build = "${buildId.replace(/\./g, "\\.")}";`));

    // The setup page is cross-origin isolated, so Chrome only loads its module
    // worker when the worker script response itself carries COEP.
    const extractWorker = await fetch(`${base}/shim/extract/extractor.worker.js`);
    assert.equal(extractWorker.status, 200);
    assert.equal(extractWorker.headers.get("cross-origin-opener-policy"), "same-origin");
    assert.equal(extractWorker.headers.get("cross-origin-embedder-policy"), "require-corp");
    const touchCss = await fetch(`${base}/shim/touch.css`);
    assert.equal(touchCss.status, 200);

    // Extract worker and replay kit routes point at the source-built outputs.
    const workerFile = await fetch(`${base}/extract-worker.cjs`);
    assert.equal(workerFile.status, 200);
    assert.match(workerFile.headers.get("content-type"), /javascript/);
    assert.equal(await workerFile.text(), "module.exports = {};\n");
    const kitJson = await fetch(`${base}/kit/kit.json`);
    assert.equal(kitJson.status, 200);
    assert.equal(await kitJson.text(), '{"build":"test"}\n');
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
