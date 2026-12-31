import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { resolveRoute } from "../lib/routes.mjs";

const tmp = mkdtempSync(path.join(os.tmpdir(), "d2s-routes-"));
process.on("exit", () => rmSync(tmp, { recursive: true, force: true }));
const webDir = path.join(tmp, "web");
const kitDir = path.join(tmp, "replay-kit");
const dataDir = kitDir; // any existing dir for /d2/*
mkdirSync(path.join(webDir, "play"), { recursive: true });
mkdirSync(path.join(webDir, "assets"), { recursive: true });
mkdirSync(kitDir, { recursive: true });
writeFileSync(path.join(webDir, "play/index.html"), "");
writeFileSync(path.join(webDir, "assets/game-BY9nUTq1.js"), "");
mkdirSync(path.join(webDir, "claim"), { recursive: true });
writeFileSync(path.join(webDir, "claim/index.html"), "<!doctype html><title>claim</title>");
writeFileSync(path.join(webDir, "assets/notes-EV4SWQPN.css"), "body{}");
writeFileSync(path.join(kitDir, "kit.json"), "{}");
const shimDir = path.resolve("tools/browser/shim");
const libDir = path.resolve("tools/browser/lib");

test("maps the game page and assets", () => {
  assert.equal(resolveRoute("/play/index.html", { webDir }).file, path.join(webDir, "play/index.html"));
  assert.equal(resolveRoute("/play/", { webDir }).file, path.join(webDir, "play/index.html"));
  assert.equal(resolveRoute("/", { webDir }).file, path.join(webDir, "play/index.html"));
  assert.equal(resolveRoute("/assets/game-BY9nUTq1.js", { webDir }).type, "text/javascript; charset=utf-8");
  assert.equal(
    resolveRoute("/assets/game-BY9nUTq1.js", { webDir }).file,
    path.join(webDir, "assets/game-BY9nUTq1.js"),
  );
});

test("serves kit files only when kitDir is set", () => {
  assert.equal(resolveRoute("/kit/kit.json", { webDir }), null);
  assert.equal(resolveRoute("/kit/kit.json", { webDir, kitDir }).file, path.join(kitDir, "kit.json"));
  assert.equal(resolveRoute("/kit/kit.json", { webDir, kitDir }).type, "application/json; charset=utf-8");
});

test("never serves /d2 files from disk (service worker only)", () => {
  assert.equal(resolveRoute("/d2/items.json", { webDir }), null);
  assert.equal(resolveRoute("/d2/items.json", { webDir, dataDir }), null);
  assert.equal(resolveRoute("/d2/kit.json", { webDir, dataDir }), null);
});

test("maps /shim/* under shimDir and /boot.js /sw.js directly", () => {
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
  // sync.html is served only when present (T26 creates it later).
  const sync = resolveRoute("/shim/sync.html", { webDir, shimDir });
  if (sync) assert.equal(sync.file, path.join(shimDir, "sync.html"));
});

test("serves /claim and site assets from webDir", () => {
  for (const pathname of ["/claim", "/claim/"]) {
    const route = resolveRoute(pathname, { webDir });
    assert.ok(route, pathname);
    assert.equal(route.file, path.join(webDir, "claim/index.html"));
    assert.equal(route.type, "text/html; charset=utf-8");
  }
  const siteAsset = resolveRoute("/assets/notes-EV4SWQPN.css", { webDir });
  assert.ok(siteAsset);
  assert.equal(siteAsset.file, path.join(webDir, "assets/notes-EV4SWQPN.css"));
  assert.equal(siteAsset.type, "text/css; charset=utf-8");
  assert.equal(resolveRoute("/claim", { webDir: path.join(tmp, "empty") }), null);
});

test("serves /extract-worker.cjs with a JS content type", () => {
  const extractWorker = path.resolve("work/dist/extract-worker.cjs");
  assert.equal(resolveRoute("/extract-worker.cjs", { webDir }), null);
  const route = resolveRoute("/extract-worker.cjs", { webDir, extractWorker });
  assert.equal(route.file, extractWorker);
  assert.equal(route.type, "text/javascript; charset=utf-8");
});

test("refuses traversal and unknown paths", () => {
  assert.equal(resolveRoute("/../etc/passwd", { webDir, kitDir, dataDir }), null);
  assert.equal(resolveRoute("/assets/../../etc/passwd", { webDir, kitDir, dataDir }), null);
  assert.equal(resolveRoute("/kit/../../package.json", { webDir, kitDir }), null);
  assert.equal(resolveRoute("/shim/../package.json", { webDir, shimDir }), null);
  assert.equal(resolveRoute("/shim/../../etc/passwd", { webDir, shimDir }), null);
  assert.equal(resolveRoute("/shim/a%00b.js", { webDir, shimDir }), null);
  assert.equal(resolveRoute("/nope", { webDir, kitDir, dataDir }), null);
  assert.equal(resolveRoute("/nope", { webDir }), null);
});
