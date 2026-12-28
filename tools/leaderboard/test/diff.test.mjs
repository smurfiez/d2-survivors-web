import test from "node:test";
import assert from "node:assert/strict";
import {
  CLASSES,
  canonicalJson,
  contentHash,
  topContentHash,
  boardKey,
  parseBoardKey,
  boardApiPath,
  computeBoardDelta,
} from "../diff.mjs";

test("CLASSES lists the eight board classes", () => {
  assert.deepEqual([...CLASSES], [
    "amazon",
    "assassin",
    "barbarian",
    "druid",
    "necromancer",
    "paladin",
    "sorceress",
    "warlock",
  ]);
});

test("boardKey formats sc and hc keys with optional class", () => {
  assert.equal(boardKey("sc", 100), "sc:tier-100");
  assert.equal(boardKey("hc", 7, "amazon"), "hc:tier-7:amazon");
});

test("parseBoardKey round-trips boardKey", () => {
  assert.deepEqual(parseBoardKey(boardKey("sc", 100)), {
    mode: "sc",
    tier: 100,
    cls: null,
  });
  assert.deepEqual(parseBoardKey(boardKey("hc", 7, "amazon")), {
    mode: "hc",
    tier: 7,
    cls: "amazon",
  });
});

test("parseBoardKey rejects malformed keys and unknown classes", () => {
  for (const bad of ["sc:tier-0", "sc:tier-1:bogus", "tier-1", "sc:1", "", "xx:tier-1", "sc:tier-1:amazon:extra"]) {
    assert.throws(() => parseBoardKey(bad), undefined, `expected throw for ${JSON.stringify(bad)}`);
  }
});

test("boardApiPath builds API paths with class and clamped limit", () => {
  assert.equal(boardApiPath("sc:tier-100"), "boards/tier-100");
  assert.equal(
    boardApiPath("hc:tier-100:amazon", { limit: 100 }),
    "boards/hc-tier-100?class=amazon&limit=100",
  );
  assert.equal(
    boardApiPath("hc:tier-100:amazon", { limit: 1000 }),
    "boards/hc-tier-100?class=amazon&limit=100",
  );
  assert.equal(boardApiPath("sc:tier-100", { limit: 1 }), "boards/tier-100?limit=1");
  assert.throws(() => boardApiPath("sc:tier-100", { limit: 0 }));
});

test("canonicalJson sorts object keys recursively without whitespace", () => {
  assert.equal(canonicalJson({ b: 1, a: { d: 2, c: 3 } }), '{"a":{"c":3,"d":2},"b":1}');
  assert.equal(canonicalJson([{ z: 1, a: 2 }]), '[{"a":2,"z":1}]');
});

test("canonicalJson throws on non-JSON values", () => {
  assert.throws(() => canonicalJson({ a: undefined }));
  assert.throws(() => canonicalJson(10n));
  assert.throws(() => canonicalJson(Number.NaN));
});

test("contentHash is order-independent and value-sensitive", () => {
  assert.equal(contentHash({ b: 1, a: { d: 2, c: 3 } }), contentHash({ a: { c: 3, d: 2 }, b: 1 }));
  assert.notEqual(contentHash({ a: 1 }), contentHash({ a: 2 }));
  assert.match(contentHash({ a: 1 }), /^[0-9a-f]{64}$/);
});

test("topContentHash ignores computed but differs on content", () => {
  const a = topContentHash({ computed: "2026-12-28T15:00:00Z", mode: "softcore", classes: {} });
  const b = topContentHash({ computed: "2026-12-29T15:00:00Z", mode: "softcore", classes: {} });
  const c = topContentHash({ computed: "2026-12-28T15:00:00Z", mode: "softcore", classes: { amazon: {} } });
  assert.equal(a, b);
  assert.notEqual(a, c);
});

test("computeBoardDelta returns empty for first capture", () => {
  assert.deepEqual(computeBoardDelta(null, { rows: [{ rank: 1, id: "a" }], checking: [] }), []);
});

test("computeBoardDelta reports entered, exited, moved, and pending deltas sorted", () => {
  const prev = {
    rows: [
      { rank: 1, id: "a" },
      { rank: 2, id: "b" },
      { rank: 3, id: "c" },
    ],
    checking: [{ id: "p" }],
  };
  const next = {
    rows: [
      { rank: 1, id: "b" },
      { rank: 2, id: "a" },
      { rank: 3, id: "new" },
    ],
    checking: [{ id: "q" }],
  };
  assert.deepEqual(computeBoardDelta(prev, next), [
    { runId: "new", change: "entered", oldRank: null, newRank: 3 },
    { runId: "c", change: "exited", oldRank: 3, newRank: null },
    { runId: "a", change: "moved", oldRank: 1, newRank: 2 },
    { runId: "b", change: "moved", oldRank: 2, newRank: 1 },
    { runId: "q", change: "pending_entered", oldRank: null, newRank: null },
    { runId: "p", change: "pending_exited", oldRank: null, newRank: null },
  ]);
});

test("computeBoardDelta reports promotion once, without entered or pending_exited", () => {
  const prev = { rows: [{ rank: 1, id: "a" }], checking: [{ id: "x" }] };
  const next = { rows: [{ rank: 1, id: "a" }, { rank: 2, id: "x" }], checking: [] };
  assert.deepEqual(computeBoardDelta(prev, next), [
    { runId: "x", change: "promoted", oldRank: null, newRank: 2 },
  ]);
});

test("computeBoardDelta is empty for identical boards", () => {
  const board = { rows: [{ rank: 1, id: "a" }, { rank: 2, id: "b" }], checking: [{ id: "x" }] };
  assert.deepEqual(computeBoardDelta(board, board), []);
});

test("computeBoardDelta reports exited and pending_entered when a ranked run moves to checking", () => {
  const prev = { rows: [{ rank: 1, id: "a" }, { rank: 2, id: "b" }], checking: [] };
  const next = { rows: [{ rank: 1, id: "a" }], checking: [{ id: "b" }] };
  assert.deepEqual(computeBoardDelta(prev, next), [
    { runId: "b", change: "exited", oldRank: 2, newRank: null },
    { runId: "b", change: "pending_entered", oldRank: null, newRank: null },
  ]);
});
