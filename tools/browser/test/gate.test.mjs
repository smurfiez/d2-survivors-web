import test from "node:test";
import assert from "node:assert/strict";
import { shouldGate, initShim } from "../shim/index.js";

test("gates until a manifest exists", () => {
  assert.equal(shouldGate(null), true);
  assert.equal(shouldGate(undefined), true);
  assert.equal(shouldGate({}), true);
  assert.equal(shouldGate({ manifestHash: "" }), true);
  assert.equal(shouldGate({ manifestHash: "abc" }), false);
});

test("only a different extraction fingerprint gates; game builds never do", () => {
  const active = {
    build: "old-build",
    manifestHash: "abc",
    gen: "g-1",
    at: 1,
    extractor: "ext-a",
    parts: { Items: "p1" },
  };
  assert.equal(shouldGate(active, "ext-a"), false, "same extractor passes across builds");
  assert.equal(shouldGate(active, "ext-b"), true, "new extractor code gates");
  assert.equal(shouldGate({ manifestHash: "abc" }, "ext-b"), false, "legacy generation without a tag is accepted");
  assert.equal(shouldGate({ ...active, extractor: "ext-b" }, null), false);
});

test("initShim gates without an active generation", async () => {
  assert.equal(await initShim({ root: fakeRoot() }), false);
  assert.equal(await initShim({ root: fakeRoot({ active: "{not json" }) }), false);
  assert.equal(await initShim({ root: fakeRoot({ active: { gen: "g-1" } }) }), false);
});

test("initShim passes once an active generation is present", async () => {
  const active = { build: "dev", manifestHash: "abc", gen: "g-1", at: 123 };
  assert.equal(await initShim({ root: fakeRoot({ active }) }), true);
  const tagged = { ...active, extractor: "ext-a" };
  assert.equal(await initShim({ root: fakeRoot({ active: tagged }), extractor: "ext-a" }), true);
  assert.equal(await initShim({ root: fakeRoot({ active: tagged }), extractor: "ext-b" }), false);
});

// Minimal OPFS root fake that serves only d2/active.json.
function fakeRoot({ active } = {}) {
  return {
    async getDirectoryHandle(name) {
      if (name !== "d2") throw new Error(`NotFoundError: ${name}`);
      return {
        async getFileHandle(file) {
          if (file !== "active.json" || active === undefined) {
            throw new Error(`NotFoundError: ${file}`);
          }
          return {
            async getFile() {
              const text = typeof active === "string" ? active : JSON.stringify(active);
              return { async text() { return text; } };
            },
          };
        },
      };
    },
  };
}
