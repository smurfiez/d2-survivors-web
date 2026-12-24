import test from "node:test";
import assert from "node:assert/strict";
import { deflateRawSync, crc32 } from "node:zlib";
import { readZip, writeZip } from "../lib/zip.mjs";

const enc = new TextEncoder();
const dec = new TextDecoder();

test("round-trips stored entries", async () => {
  const entries = [{ name: "a/b.json", data: new TextEncoder().encode("{\"x\":1}") }];
  const parsed = await readZip(writeZip(entries));
  assert.deepEqual(parsed.map((e) => e.name), ["a/b.json"]);
  assert.equal(new TextDecoder().decode(parsed[0].data), "{\"x\":1}");
});

test("round-trips multiple entries and empty archive", async () => {
  const entries = [
    { name: "items.json", data: enc.encode("[1,2,3]") },
    { name: "assets/hero.png", data: new Uint8Array([0, 1, 2, 253, 254, 255]) },
    { name: "empty.bin", data: new Uint8Array() },
  ];
  const parsed = await readZip(writeZip(entries));
  assert.deepEqual(parsed.map((e) => e.name), ["items.json", "assets/hero.png", "empty.bin"]);
  assert.deepEqual(parsed[1].data, entries[1].data);
  assert.equal(parsed[2].data.length, 0);
  assert.deepEqual(await readZip(writeZip([])), []);
});

test("reads deflate-compressed entries", async () => {
  const nameBytes = enc.encode("dir/hello.txt");
  const data = enc.encode("hello deflate world ".repeat(20));
  const comp = deflateRawSync(data);
  const crc = crc32(data);
  const localSize = 30 + nameBytes.length + comp.length;
  const centralSize = 46 + nameBytes.length;
  const out = new Uint8Array(localSize + centralSize + 22);
  const view = new DataView(out.buffer);
  view.setUint32(0, 0x04034b50, true);
  view.setUint16(4, 20, true);
  view.setUint16(6, 0x0800, true);
  view.setUint16(8, 8, true);
  view.setUint32(14, crc, true);
  view.setUint32(18, comp.length, true);
  view.setUint32(22, data.length, true);
  view.setUint16(26, nameBytes.length, true);
  out.set(nameBytes, 30);
  out.set(comp, 30 + nameBytes.length);
  let pos = localSize;
  view.setUint32(pos, 0x02014b50, true);
  view.setUint16(pos + 4, 20, true);
  view.setUint16(pos + 6, 20, true);
  view.setUint16(pos + 8, 0x0800, true);
  view.setUint16(pos + 10, 8, true);
  view.setUint32(pos + 16, crc, true);
  view.setUint32(pos + 20, comp.length, true);
  view.setUint32(pos + 24, data.length, true);
  view.setUint16(pos + 28, nameBytes.length, true);
  view.setUint32(pos + 42, 0, true);
  pos += 46;
  out.set(nameBytes, pos);
  pos += nameBytes.length;
  view.setUint32(pos, 0x06054b50, true);
  view.setUint16(pos + 8, 1, true);
  view.setUint16(pos + 10, 1, true);
  view.setUint32(pos + 12, centralSize, true);
  view.setUint32(pos + 16, localSize, true);

  const parsed = await readZip(out);
  assert.deepEqual(parsed.map((e) => e.name), ["dir/hello.txt"]);
  assert.equal(dec.decode(parsed[0].data), dec.decode(data));
});

test("rejects non-zip bytes", async () => {
  await assert.rejects(() => readZip(new Uint8Array(10)), /not a zip/);
  await assert.rejects(() => readZip(new Uint8Array(64)), /central directory not found/);
});
