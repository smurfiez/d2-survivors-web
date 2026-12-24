import test from "node:test";
import assert from "node:assert/strict";
import { createMirror } from "../shim/storage.js";

function fakeBackend() {
  const puts = [];
  return { puts, loadAll: async () => ({ save: "old" }), put: async (k, v) => { puts.push([k, v]); } };
}
test("loads, coalesces writes, flushes urgently", async () => {
  const timers = { set: (fn) => { timers.fn = fn; return 1; }, clear: () => {} };
  const backend = fakeBackend();
  const mirror = createMirror(backend, timers);
  await mirror.load();
  assert.equal(mirror.get("save"), "old");
  mirror.set("save", "a");
  mirror.set("save", "b");
  assert.equal(mirror.get("save"), "b");
  await mirror.flush();
  assert.deepEqual(backend.puts, [["save", "b"]]);
  mirror.set("save", "c", true);
  await mirror.flush();
  assert.deepEqual(backend.puts.at(-1), ["save", "c"]);
});

test("debounced timer flush writes multiple keys", async () => {
  const scheduled = [];
  const timers = {
    set: (fn, ms) => { scheduled.push({ fn, ms }); return scheduled.length; },
    clear: (id) => { scheduled[id - 1].cleared = true; },
  };
  const backend = fakeBackend();
  const mirror = createMirror(backend, timers);
  await mirror.load();
  mirror.set("a", "1");
  mirror.set("b", "2");
  mirror.set("a", "3");
  assert.equal(scheduled.length, 1);
  assert.equal(scheduled[0].ms, 250);
  assert.equal(scheduled[0].cleared, undefined);
  assert.equal(mirror.get("a"), "3");
  assert.equal(mirror.get("b"), "2");
  assert.deepEqual(backend.puts, []);
  scheduled[0].fn();
  await mirror.flush();
  const written = Object.fromEntries(backend.puts);
  assert.deepEqual(written, { a: "3", b: "2" });
});

test("missing keys read as undefined", async () => {
  const timers = { set: () => 1, clear: () => {} };
  const mirror = createMirror(fakeBackend(), timers);
  await mirror.load();
  assert.equal(mirror.get("nope"), undefined);
});
