import test from "node:test";
import assert from "node:assert/strict";
import { encodeDetail, decodeDetail } from "../details.mjs";

function sampleDetail() {
  const stats = Array.from({ length: 120 }, (_, i) => ({
    label: `Stat ${i}`,
    value: `${i * 1234}`,
  }));
  return {
    v: 6,
    runId: "abc123",
    player: "p1",
    name: "지겐",
    build: "20261224.1 ·b9cdbd537",
    board: { kind: "tier", tier: 123 },
    time: 111.2,
    affixes: ["Extra Fast", "Might Aura"],
    hero: {
      class: "amazon",
      level: 99,
      stats,
      skills: [{ id: "fireArrow", name: "Fire Arrow", level: 8 }],
      gear: [{ slot: "weapon", item: { n: "Windforce", b: "Hydra Bow", l: 85, s: [["maxhp", 40]] } }],
    },
    merc: { name: "Emilio", level: 99, stats: { lifeMax: 30000 } },
  };
}

test("encodeDetail produces a Buffer that decodeDetail round-trips exactly", () => {
  const detail = sampleDetail();
  const encoded = encodeDetail(detail);
  assert.ok(Buffer.isBuffer(encoded));
  assert.ok(encoded.length > 0);
  assert.deepEqual(decodeDetail(encoded), detail);
});

test("encodeDetail compresses JSON well below its raw size", () => {
  const detail = sampleDetail();
  const rawBytes = Buffer.byteLength(JSON.stringify(detail), "utf8");
  const encoded = encodeDetail(detail);
  assert.ok(encoded.length < rawBytes / 3, `${encoded.length} vs raw ${rawBytes}`);
});

test("decodeDetail preserves non-ASCII text and rejects corrupt input", () => {
  const detail = { name: "아무렇게나", notes: ["한국어"] };
  assert.deepEqual(decodeDetail(encodeDetail(detail)), detail);
  assert.throws(() => decodeDetail(Buffer.from("not brotli")));
});
