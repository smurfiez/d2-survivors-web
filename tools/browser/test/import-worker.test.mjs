import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const workerPath = path.join(here, "../shim/import-worker.js");
const source = fs.readFileSync(workerPath, "utf8");

function loadClassicWorker() {
  const posted = [];
  const self = {
    postMessage(message) {
      posted.push(message);
    },
  };
  // Execute exactly as a classic worker script (Function body, no module syntax).
  const factory = new Function("self", source);
  factory(self);
  return { self, posted };
}

test("import-worker stub is a classic worker script with no module syntax", () => {
  const code = source.replace(/\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "");
  assert.equal(/^\s*(?:export|import)\b/m.test(code), false, "no top-level export/import");
  assert.equal(/\b(?:export|import)\s+/.test(code), false, "no import/export syntax in code");
  assert.doesNotThrow(() => new Function(source), "valid classic-script syntax");
  assert.doesNotThrow(() => new Function("self", source)(undefined), "harmless without self");
  assert.doesNotThrow(() => new Function(source)(), "harmless with no self global");
  assert.match(code, /self\.onmessage\s*=/);
});

test("import-worker stub responds to status, ok and error messages via self.onmessage", () => {
  const { self, posted } = loadClassicWorker();
  assert.equal(typeof self.onmessage, "function");
  self.onmessage({ data: { type: "status" } });
  assert.deepEqual(posted.at(-1), { type: "status", check: { state: "ok" } });
  for (const type of ["enable", "clear", "forget", "extract", "cancel", "anything"]) {
    self.onmessage({ data: { type } });
    assert.deepEqual(posted.at(-1), { type: "ok" }, type);
  }
  self.onmessage({ data: { type: "error", message: "boom" } });
  assert.deepEqual(posted.at(-1), { type: "error", message: "boom" });
  self.onmessage({ data: null });
  assert.equal(posted.at(-1).type, "error");
  self.onmessage({ data: "nope" });
  assert.equal(posted.at(-1).type, "error");
});
