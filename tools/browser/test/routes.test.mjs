import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { resolveRoute } from "../lib/routes.mjs";

function makeFixture(t) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "d2s-routes-"));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const webDir = path.join(tmp, "web");
  const kitDir = path.join(tmp, "kit");
  const shimDir = path.join(tmp, "shim");
  const libDir = path.join(tmp, "lib");
  const dataDir = path.join(tmp, "data");
  const extractWorker = path.join(tmp, "extract-worker.cjs");
  const write = (file, content = "x\n") => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content);
  };
  write(path.join(webDir, "play/index.html"), "<!doctype html>\n");
  write(path.join(webDir, "play/setup.html"), "<!doctype html>\n");
  write(path.join(webDir, "assets/game-Test.js"), "export const x = 1;\n");
  write(path.join(webDir, "favicon-32.png"));
  write(path.join(webDir, "manifest.json"), "{}\n");
  write(path.join(webDir, "download/readme.txt"));
  write(path.join(webDir, "wiki/index.html"), "<!doctype html>\n");
  write(path.join(kitDir, "kit.json"), "{}\n");
  write(path.join(shimDir, "index.js"), "export {};\n");
  write(path.join(shimDir, "touch.css"), "body{}\n");
  write(path.join(shimDir, "boot.js"), "// boot\n");
  write(path.join(shimDir, "sw.js"), "// sw\n");
  write(path.join(shimDir, "import-worker.js"), "// import\n");
  write(path.join(shimDir, "extract/setup-deps.js"), "export {};\n");
  write(path.join(shimDir, "sync.html"), "<!doctype html>\n");
  write(path.join(libDir, "import-rewrite.mjs"), "export {};\n");
  write(path.join(dataDir, "items.json"), "{}\n");
  write(extractWorker, "module.exports = {};\n");
  return { tmp, webDir, kitDir, shimDir, libDir, dataDir, extractWorker };
}

test("maps the game page and assets", (t) => {
  const { webDir } = makeFixture(t);
  assert.equal(resolveRoute("/play/index.html", { webDir }).file, path.join(webDir, "play/index.html"));
  assert.equal(resolveRoute("/play/", { webDir }).file, path.join(webDir, "play/index.html"));
  assert.equal(resolveRoute("/", { webDir }).file, path.join(webDir, "play/index.html"));
  assert.equal(resolveRoute("/assets/game-Test.js", { webDir }).type, "text/javascript; charset=utf-8");
  assert.equal(
    resolveRoute("/assets/game-Test.js", { webDir }).file,
    path.join(webDir, "assets/game-Test.js"),
  );
  assert.equal(resolveRoute("/wiki/index.html", { webDir }).file, path.join(webDir, "wiki/index.html"));
  assert.equal(resolveRoute("/download/readme.txt", { webDir }).file, path.join(webDir, "download/readme.txt"));
  assert.equal(resolveRoute("/manifest.json", { webDir }).file, path.join(webDir, "manifest.json"));
});

test("never serves the obsolete website play/setup.html", (t) => {
  const { webDir } = makeFixture(t);
  assert.equal(resolveRoute("/play/setup.html", { webDir }), null);
  assert.equal(resolveRoute("/play/setup", { webDir }), null);
});

test("serves kit files only when kitDir is set", (t) => {
  const { webDir, kitDir } = makeFixture(t);
  assert.equal(resolveRoute("/kit/kit.json", { webDir }), null);
  assert.equal(resolveRoute("/kit/kit.json", { webDir, kitDir }).file, path.join(kitDir, "kit.json"));
  assert.equal(resolveRoute("/kit/kit.json", { webDir, kitDir }).type, "application/json; charset=utf-8");
});

test("never serves /d2 files from disk (service worker only)", (t) => {
  const { webDir, dataDir } = makeFixture(t);
  assert.equal(resolveRoute("/d2/items.json", { webDir }), null);
  assert.equal(resolveRoute("/d2/items.json", { webDir, dataDir }), null);
  assert.equal(resolveRoute("/d2/kit.json", { webDir, dataDir }), null);
});

test("maps /shim/* under shimDir and /boot.js /sw.js directly", (t) => {
  const { webDir, shimDir, libDir } = makeFixture(t);
  assert.equal(resolveRoute("/shim/index.js", { webDir }), null);
  assert.equal(
    resolveRoute("/shim/index.js", { webDir, shimDir }).file,
    path.join(shimDir, "index.js"),
  );
  assert.equal(
    resolveRoute("/shim/touch.css", { webDir, shimDir }).file,
    path.join(shimDir, "touch.css"),
  );
  assert.equal(
    resolveRoute("/shim/touch.css", { webDir, shimDir }).type,
    "text/css; charset=utf-8",
  );
  assert.equal(
    resolveRoute("/shim/extract/setup-deps.js", { webDir, shimDir }).file,
    path.join(shimDir, "extract/setup-deps.js"),
  );
  assert.equal(
    resolveRoute("/shim/boot.js", { webDir, shimDir }).file,
    path.join(shimDir, "boot.js"),
  );
  assert.equal(
    resolveRoute("/boot.js", { webDir, shimDir }).file,
    path.join(shimDir, "boot.js"),
  );
  assert.equal(resolveRoute("/sw.js", { webDir, shimDir }).file, path.join(shimDir, "sw.js"));
  const importWorker = resolveRoute("/import/worker.js", { webDir, shimDir });
  assert.equal(importWorker.file, path.join(shimDir, "import-worker.js"));
  assert.equal(importWorker.type, "text/javascript; charset=utf-8");
  assert.equal(resolveRoute("/import/worker.js", { webDir }), null);
  assert.equal(
    resolveRoute("/lib/import-rewrite.mjs", { webDir, libDir }).file,
    path.join(libDir, "import-rewrite.mjs"),
  );
  assert.equal(
    resolveRoute("/shim/sync.html", { webDir, shimDir }).file,
    path.join(shimDir, "sync.html"),
  );
});

test("serves /extract-worker.cjs with a JS content type", (t) => {
  const { webDir, extractWorker } = makeFixture(t);
  assert.equal(resolveRoute("/extract-worker.cjs", { webDir }), null);
  const route = resolveRoute("/extract-worker.cjs", { webDir, extractWorker });
  assert.equal(route.file, extractWorker);
  assert.equal(route.type, "text/javascript; charset=utf-8");
});

test("refuses traversal and unknown paths", (t) => {
  const { webDir, kitDir, shimDir, dataDir } = makeFixture(t);
  assert.equal(resolveRoute("/../etc/passwd", { webDir, kitDir, dataDir }), null);
  assert.equal(resolveRoute("/assets/../../etc/passwd", { webDir, kitDir, dataDir }), null);
  assert.equal(resolveRoute("/kit/../../package.json", { webDir, kitDir }), null);
  assert.equal(resolveRoute("/shim/../package.json", { webDir, shimDir }), null);
  assert.equal(resolveRoute("/shim/../../etc/passwd", { webDir, shimDir }), null);
  assert.equal(resolveRoute("/shim/a%00b.js", { webDir, shimDir }), null);
  assert.equal(resolveRoute("/nope", { webDir, kitDir, dataDir }), null);
  assert.equal(resolveRoute("/nope", { webDir }), null);
});
