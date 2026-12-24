import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { resolveRoute } from "../lib/routes.mjs";

const webDir = path.resolve("extracted/desktop/dist/web");
const kitDir = path.resolve("extracted/desktop/dist/replay-kit");
const dataDir = path.resolve("extracted/desktop/dist/replay-kit"); // any existing dir for /d2/*

test("maps the game page and assets", () => {
  assert.equal(resolveRoute("/play/index.html", { webDir }).file, path.join(webDir, "play/index.html"));
  assert.equal(resolveRoute("/play/", { webDir }).file, path.join(webDir, "play/index.html"));
  assert.equal(resolveRoute("/", { webDir }).file, path.join(webDir, "play/index.html"));
  assert.equal(resolveRoute("/assets/game-CDVx6gyk.js", { webDir }).type, "text/javascript; charset=utf-8");
  assert.equal(
    resolveRoute("/assets/game-CDVx6gyk.js", { webDir }).file,
    path.join(webDir, "assets/game-CDVx6gyk.js"),
  );
});

test("serves kit files only when kitDir is set", () => {
  assert.equal(resolveRoute("/kit/kit.json", { webDir }), null);
  assert.equal(resolveRoute("/kit/kit.json", { webDir, kitDir }).file, path.join(kitDir, "kit.json"));
  assert.equal(resolveRoute("/kit/kit.json", { webDir, kitDir }).type, "application/json; charset=utf-8");
});

test("serves /d2 files only when dataDir is set", () => {
  assert.equal(resolveRoute("/d2/items.json", { webDir }), null);
  assert.equal(resolveRoute("/d2/kit.json", { webDir, dataDir }).file, path.join(dataDir, "kit.json"));
});

test("refuses traversal and unknown paths", () => {
  assert.equal(resolveRoute("/../etc/passwd", { webDir, kitDir, dataDir }), null);
  assert.equal(resolveRoute("/assets/../../etc/passwd", { webDir, kitDir, dataDir }), null);
  assert.equal(resolveRoute("/kit/../../package.json", { webDir, kitDir }), null);
  assert.equal(resolveRoute("/nope", { webDir, kitDir, dataDir }), null);
  assert.equal(resolveRoute("/nope", { webDir }), null);
});
