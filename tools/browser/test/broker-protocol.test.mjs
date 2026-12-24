import test from "node:test";
import assert from "node:assert/strict";
import {
  createView,
  encodeRequest,
  decodeRequest,
  encodeResponse,
  decodeResponse,
  READ,
  STAT,
  READDIR,
} from "../shim/extract/protocol.js";

test("requests and responses round-trip in the shared buffer", () => {
  const view = createView(new SharedArrayBuffer(1024));
  encodeRequest(view, { op: READ, path: "/Data/a.data", offset: 2 ** 33, length: 4096 });
  assert.deepEqual(decodeRequest(view), { op: READ, path: "/Data/a.data", offset: 2 ** 33, length: 4096 });
  encodeResponse(view, { status: 0, data: new Uint8Array([1, 2, 3]) });
  assert.deepEqual([...decodeResponse(view).data], [1, 2, 3]);
});

test("header layout and state transitions", () => {
  const view = createView(new SharedArrayBuffer(256));
  encodeRequest(view, { op: READDIR, path: "Data/é", offset: 0, length: 0 });
  assert.equal(view.i32[0], 1);
  assert.equal(view.i32[1], READDIR);
  assert.equal(view.i32[3], new TextEncoder().encode("Data/é").length);
  assert.equal(Atomics.load(view.i32, 0), 1);
  encodeResponse(view, { status: 0, data: new Uint8Array(0) });
  assert.equal(view.i32[0], 2);
  assert.equal(view.i32[2], 0);
  assert.equal(view.i32[7], 0);
});

test("stat and utf-8 paths round-trip", () => {
  const view = createView(new SharedArrayBuffer(128));
  encodeRequest(view, { op: STAT, path: "/данные/файл.bin" });
  assert.deepEqual(decodeRequest(view), { op: STAT, path: "/данные/файл.bin", offset: 0, length: 0 });
});

test("64-bit offsets split into lo/hi", () => {
  const view = createView(new SharedArrayBuffer(256));
  const offset = 5 * 2 ** 32 + 7;
  encodeRequest(view, { op: READ, path: "a", offset, length: 10 });
  assert.equal(view.i32[4], 7);
  assert.equal(view.i32[5], 5);
  assert.equal(decodeRequest(view).offset, offset);
});

test("bounds checks throw on overflow", () => {
  const small = createView(new SharedArrayBuffer(32));
  assert.throws(() => encodeRequest(small, { op: READ, path: "a" }), RangeError);
  const view = createView(new SharedArrayBuffer(64));
  assert.throws(() => encodeResponse(view, { status: 0, data: new Uint8Array(33) }), RangeError);
  encodeResponse(view, { status: 0, data: new Uint8Array([9]) });
  view.i32[3] = 100;
  assert.throws(() => decodeRequest(view), RangeError);
  view.i32[3] = 0;
  view.i32[7] = 1000;
  assert.throws(() => decodeResponse(view), RangeError);
  view.i32[7] = -1;
  assert.throws(() => decodeResponse(view), RangeError);
  assert.throws(() => createView(new SharedArrayBuffer(16)), RangeError);
  assert.throws(() => encodeRequest(view, { op: 99, path: "a" }), RangeError);
});
