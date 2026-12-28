import { createHash } from "node:crypto";

export const CLASSES = Object.freeze([
  "amazon",
  "assassin",
  "barbarian",
  "druid",
  "necromancer",
  "paladin",
  "sorceress",
  "warlock",
]);

const CLASS_SET = new Set(CLASSES);
const KEY_RE = /^(sc|hc):tier-([1-9][0-9]*)(?::(.+))?$/;

function serialize(value, stack) {
  if (value === null) return "null";
  const type = typeof value;
  if (type === "string" || type === "boolean") return JSON.stringify(value);
  if (type === "number") {
    if (!Number.isFinite(value)) throw new TypeError("canonicalJson: non-finite number");
    return JSON.stringify(value);
  }
  if (type !== "object") {
    throw new TypeError(`canonicalJson: unsupported value of type ${type}`);
  }
  if (stack.has(value)) throw new TypeError("canonicalJson: cyclic value");
  stack.add(value);
  try {
    if (Array.isArray(value)) {
      const parts = value.map((item) => serialize(item, stack));
      return `[${parts.join(",")}]`;
    }
    const keys = Object.keys(value).sort();
    const parts = keys.map((key) => {
      const item = value[key];
      if (item === undefined) throw new TypeError(`canonicalJson: undefined value at ${key}`);
      return `${JSON.stringify(key)}:${serialize(item, stack)}`;
    });
    return `{${parts.join(",")}}`;
  } finally {
    stack.delete(value);
  }
}

export function canonicalJson(value) {
  return serialize(value, new Set());
}

export function contentHash(value) {
  return createHash("sha256").update(canonicalJson(value)).digest("hex");
}

export function topContentHash(payload) {
  if (payload === null || typeof payload !== "object" || Array.isArray(payload)) {
    throw new TypeError("topContentHash: payload must be an object");
  }
  const { computed: _computed, ...rest } = payload;
  return contentHash(rest);
}

export function boardKey(mode, tier, cls = null) {
  if (mode !== "sc" && mode !== "hc") throw new TypeError(`invalid mode: ${mode}`);
  if (!Number.isInteger(tier) || tier < 1) throw new TypeError(`invalid tier: ${tier}`);
  if (cls === null || cls === undefined) return `${mode}:tier-${tier}`;
  if (!CLASS_SET.has(cls)) throw new TypeError(`unknown class: ${cls}`);
  return `${mode}:tier-${tier}:${cls}`;
}

export function parseBoardKey(key) {
  if (typeof key !== "string") throw new TypeError("board key must be a string");
  const match = KEY_RE.exec(key);
  if (!match) throw new TypeError(`malformed board key: ${key}`);
  const mode = match[1];
  const tier = Number(match[2]);
  if (!Number.isSafeInteger(tier) || tier < 1) throw new TypeError(`malformed board key: ${key}`);
  let cls = null;
  if (match[3] !== undefined) {
    cls = match[3];
    if (!CLASS_SET.has(cls)) throw new TypeError(`unknown class in board key: ${key}`);
  }
  return { mode, tier, cls };
}

export function boardApiPath(key, opts = {}) {
  const { mode, tier, cls } = parseBoardKey(key);
  const parts = [];
  if (cls !== null) parts.push(`class=${cls}`);
  const limit = opts?.limit;
  if (limit !== undefined) {
    if (!Number.isInteger(limit) || limit < 1) {
      throw new RangeError(`invalid limit: ${limit}`);
    }
    parts.push(`limit=${Math.min(100, limit)}`);
  }
  const base = `boards/${mode === "hc" ? "hc-" : ""}tier-${tier}`;
  return parts.length ? `${base}?${parts.join("&")}` : base;
}

export function computeBoardDelta(prev, next) {
  if (prev === null) return [];
  const prevRank = new Map();
  for (const row of prev.rows) prevRank.set(row.id, row.rank);
  const prevChecking = new Set(prev.checking.map((row) => row.id));
  const nextRank = new Map();
  for (const row of next.rows) nextRank.set(row.id, row.rank);
  const nextChecking = new Set(next.checking.map((row) => row.id));

  const deltas = [];
  for (const row of next.rows) {
    if (prevChecking.has(row.id)) {
      deltas.push({
        runId: row.id,
        change: "promoted",
        oldRank: null,
        newRank: row.rank,
      });
    } else if (!prevRank.has(row.id)) {
      deltas.push({
        runId: row.id,
        change: "entered",
        oldRank: null,
        newRank: row.rank,
      });
    } else if (prevRank.get(row.id) !== row.rank) {
      deltas.push({
        runId: row.id,
        change: "moved",
        oldRank: prevRank.get(row.id),
        newRank: row.rank,
      });
    }
  }

  for (const [id, rank] of prevRank) {
    if (!nextRank.has(id)) {
      deltas.push({ runId: id, change: "exited", oldRank: rank, newRank: null });
    }
  }

  for (const id of nextChecking) {
    if (!prevChecking.has(id) && !nextRank.has(id)) {
      deltas.push({ runId: id, change: "pending_entered", oldRank: null, newRank: null });
    }
  }
  for (const id of prevChecking) {
    if (!nextChecking.has(id) && !nextRank.has(id)) {
      deltas.push({ runId: id, change: "pending_exited", oldRank: null, newRank: null });
    }
  }

  deltas.sort((a, b) => a.change.localeCompare(b.change) || a.runId.localeCompare(b.runId));
  return deltas;
}
