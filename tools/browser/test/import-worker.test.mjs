import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { handleImportWorkerMessage } from "../shim/import-worker.js";

const here = path.dirname(fileURLToPath(import.meta.url));

test("import-worker stub answers status ok and acknowledges other messages", () => {
  assert.deepEqual(handleImportWorkerMessage({ type: "status" }), {
    type: "status",
    check: { state: "ok" },
  });
  for (const type of ["enable", "clear", "forget", "extract", "cancel", "anything"]) {
    assert.deepEqual(handleImportWorkerMessage({ type }), { type: "ok" });
  }
  assert.deepEqual(handleImportWorkerMessage({ type: "error", message: "boom" }), {
    type: "error",
    message: "boom",
  });
  assert.equal(handleImportWorkerMessage(null).type, "error");
  assert.equal(handleImportWorkerMessage("nope").type, "error");
});

test("import-worker stub file is static and served as a classic worker script", () => {
  const source = fs.readFileSync(path.join(here, "../shim/import-worker.js"), "utf8");
  assert.match(source, /self\.addEventListener\("message"/);
  assert.match(source, /type: "status", check: \{ state: "ok" \}/);
  assert.equal(source.includes("navigator.storage"), false);
});
