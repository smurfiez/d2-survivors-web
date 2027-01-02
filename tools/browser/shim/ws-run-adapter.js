// HTTP-shape adapter for the older extracted browser bundle: translates POST /v1/run/:mode/*
// into the /ws-game run protocol (epochs, offer seeds, patches, finish) and maps answers back.
import { readTurns, TurnWriter } from "./ws-turn-codec.js";

const EPOCH_TICKS = 300;
const EMPTY_TURNS_HASH = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";
const WS_TRANSPORT_ERRORS = new Set(["ws_timeout", "ws_closed", "ws_not_open", "offline", "rate_limited"]);

function isTransientWsError(err) {
  const code = err && typeof err === "object" && typeof err.code === "string" ? err.code : err?.message;
  return WS_TRANSPORT_ERRORS.has(String(code ?? ""));
}
function wsErrorCode(err, fallback = "refused") {
  const e = err;
  if (e && typeof e === "object" && typeof e.code === "string" && e.code) return e.code;
  if (e && typeof e === "object" && typeof e.message === "string" && e.message) return e.message;
  return fallback;
}
function b64ToBytes(text) {
  const bin = atob(text);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
function bytesToB64(bytes) {
  let text = "";
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
}
function encodeTurnList(turns) {
  const w = new TurnWriter();
  for (const t of turns) w.write(t.intent, t.commands ?? []);
  return bytesToB64(w.bytes());
}
async function sha256Hex(text) {
  const digest = await globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
const isRecord = (v) => !!v && typeof v === "object" && !Array.isArray(v);

function applyPatch(save, ops) {
  const copy = structuredClone(save);
  for (const op of Array.isArray(ops) ? ops : []) {
    if (!Array.isArray(op?.path) || !op.path.length) return null;
    if (op.path.some((p) => typeof p !== "string" || p === "__proto__" || p === "constructor" || p === "prototype")) return null;
    let at = copy;
    for (const key of op.path.slice(0, -1)) {
      if (at[key] === undefined) at[key] = {};
      else if (!isRecord(at[key])) return null;
      at = at[key];
    }
    const last = op.path[op.path.length - 1];
    if ("value" in op && op.value !== undefined) at[last] = structuredClone(op.value);
    else delete at[last];
  }
  return copy;
}

function collectItems(save) {
  const found = new Map();
  const walk = (v) => {
    if (Array.isArray(v)) { for (const x of v) walk(x); return; }
    if (!isRecord(v)) return;
    if (typeof v.id === "string" && typeof v.base === "string") {
      const prev = found.get(v.id);
      if (prev) prev.count++;
      else found.set(v.id, { count: 1, item: v });
    }
    for (const x of Object.values(v)) walk(x);
  };
  walk(save);
  return found;
}

function heroGrowth(save, cls) {
  const hero = isRecord(save) && isRecord(save.heroes) ? save.heroes[cls] : undefined;
  let xp = 0, level = 0;
  if (isRecord(hero)) {
    for (const kept of [hero.run, hero.kept]) {
      const counters = isRecord(kept) && isRecord(kept.run) ? kept.run : null;
      if (!counters) continue;
      if (typeof counters.xp === "number") xp = Math.max(xp, counters.xp);
      if (typeof counters.level === "number") level = Math.max(level, counters.level);
    }
  }
  return { xp, level };
}

function essencesIn(save) {
  const out = {};
  for (const { item } of collectItems(save).values()) {
    if (item.type !== "essence") continue;
    const count = typeof item.count === "number" && Number.isInteger(item.count) && item.count > 1 ? item.count : 1;
    out[item.base] = (out[item.base] ?? 0) + count;
  }
  return out;
}

function claimedSummary(save, initial, cls) {
  const start = heroGrowth(initial, cls), end = heroGrowth(save, cls);
  const essences = {};
  const startEss = essencesIn(initial);
  for (const [kind, count] of Object.entries(essencesIn(save))) {
    const delta = Number(count) - Number(startEss[kind] ?? 0);
    if (delta > 0) essences[kind] = delta;
  }
  const startWhats = new Map([...collectItems(initial)].map(([id, { item }]) => [id, JSON.stringify(item)]));
  const items = [...collectItems(save).entries()]
    .filter(([id, { item }]) => startWhats.get(id) !== JSON.stringify(item))
    .map(([, { item }]) => item);
  const startGold = Number(initial?.gold) || 0;
  const gold = Math.max(0, (Number(save?.gold) || 0) - startGold);
  const startBest = Number(initial?.terror?.[cls]?.best) || 0;
  const endBest = Number(save?.terror?.[cls]?.best) || 0;
  const tier = Math.max(0, Math.max(0, endBest - startBest), Math.max(0, (Number(save?.tier) || 0) - (Number(initial?.tier) || 0)));
  return { gold, essences, xp: Math.max(0, end.xp - start.xp), level: Math.max(0, end.level - start.level), tier, items };
}

export function createRunBridge(deps = {}) {
  const getWsRun = deps.getWsRun ?? (() => (typeof globalThis !== "undefined" ? globalThis.d2app?.wsRun : null));
  let state = null;
  let serverPaused = false;
  let pauseChain = Promise.resolve();
  let hiddenPause = false;
  let visibilityInstalled = false;

  function installVisibility() {
    if (visibilityInstalled) return;
    visibilityInstalled = true;
    try {
      const doc = globalThis.document;
      if (!doc || typeof doc.addEventListener !== "function") return;
      doc.addEventListener("visibilitychange", () => {
        const ws = getWsRun();
        if (!ws || !state) return;
        if (doc.hidden) {
          if (!serverPaused) {
            hiddenPause = true;
            pauseChain = pauseChain.then(async () => {
              try { await ws.pauseStart("hidden", state.runId); serverPaused = true; } catch {}
            }).catch(() => {});
          }
        } else if (hiddenPause) {
          hiddenPause = false;
          pauseChain = pauseChain.then(async () => {
            if (!serverPaused) return;
            try {
              await ws.pauseEnd(state.runId);
              serverPaused = false;
            } catch (err) {
              const code = wsErrorCode(err, "");
              if (code === "run_closed" || code === "no_run") serverPaused = false;
            }
          }).catch(() => {});
        }
      });
    } catch { /* no DOM */ }
  }

  async function endPause(ws, runId) {
    await pauseChain;
    if (!serverPaused) return;
    hiddenPause = false;
    try {
      await ws.pauseEnd(runId);
      serverPaused = false;
    } catch (err) {
      const code = wsErrorCode(err, "");
      if (code === "run_closed" || code === "no_run") serverPaused = false;
    }
  }

  function snapshot(s) {
    return {
      ...s,
      save: s.save,
      pendingTurns: [...s.pendingTurns],
      sources: s.sources.map((src) => ({ ...src, ...(src.patch ? { patch: { ...src.patch, ...(Array.isArray(src.patch.ops) ? { ops: [...src.patch.ops] } : {}) } } : {}) })),
    };
  }
  function restore(s, snap) {
    s.epochIdx = snap.epochIdx; s.ticks = snap.ticks; s.version = snap.version; s.save = snap.save;
    s.pendingAct = snap.pendingAct; s.pendingTurns = snap.pendingTurns; s.sources = snap.sources;
    s.sourceSeq = snap.sourceSeq; s.offerSeq = snap.offerSeq; s.nextActSeed = snap.nextActSeed;
  }

  function sourceSegment(src, slice, last) {
    const seg = { act: src.act, count: slice.length, turnsB64: encodeTurnList(slice), source: src.source, sourceEnd: last };
    if (!last) return seg;
    for (const key of ["sum", "check", "log", "events", "patch", "hash", "builtOn", "ticks", "paused", "loading", "picking"]) {
      if (src[key] !== undefined) seg[key] = src[key];
    }
    return seg;
  }
  function consumeSources(s, chunk) {
    const segments = [];
    const emitZero = () => {
      while (s.sources.length && s.sources[0].count === 0) {
        const src = s.sources.shift();
        segments.push(sourceSegment(src, [], true));
      }
    };
    if (chunk.length === 0) { emitZero(); return segments; }
    let need = chunk.length;
    while (need > 0 && s.sources.length) {
      const src = s.sources[0];
      if (src.count === 0) { s.sources.shift(); segments.push(sourceSegment(src, [], true)); continue; }
      const take = Math.min(need, src.remaining);
      const slice = src.turns.slice(src.offset, src.offset + take);
      src.offset += take; src.remaining -= take; need -= slice.length;
      const last = src.remaining <= 0;
      if (last) s.sources.shift();
      segments.push(sourceSegment(src, slice, last));
    }
    return segments;
  }
  function zeroSourcePatches(s) {
    const ops = [];
    const seen = new Set();
    let base;
    while (s.sources.length && s.sources[0].remaining <= 0) {
      const src = s.sources.shift();
      if (!Array.isArray(src.patch?.ops)) continue;
      if (base === undefined && typeof src.patch?.base === "string") base = src.patch.base;
      for (const op of src.patch.ops) {
        const key = JSON.stringify(op);
        if (seen.has(key)) continue;
        seen.add(key); ops.push(op);
      }
    }
    return ops.length ? { ...(base ? { base } : {}), ops } : null;
  }

  async function commitEpochMessage(ws, msg) {
    let lastError = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      try { return await ws.commitEpoch(msg); }
      catch (err) { lastError = err; if (attempt === 0 && isTransientWsError(err) && wsErrorCode(err) !== "rate_limited") continue; throw err; }
    }
    throw lastError;
  }
  async function commitEpochChunk(ws, s, chunk, act, actCompleted, final, segments) {
    const turnsB64 = encodeTurnList(chunk);
    const meta = { act, count: chunk.length, segmented: true };
    if (segments.length) {
      meta.segments = segments;
      const last = segments[segments.length - 1];
      if ("sum" in last) meta.sum = last.sum;
      if ("check" in last) meta.check = last.check;
      if ("log" in last) meta.log = last.log;
    }
    const tickStart = s.ticks, tickEnd = tickStart + chunk.length;
    const res = await commitEpochMessage(ws, {
      runId: s.runId, epochIdx: s.epochIdx, act, tickStart, tickEnd, turnsB64,
      turnsHash: await sha256Hex(turnsB64), checkpoints: [meta],
      ...(actCompleted ? { actCompleted: true } : {}), ...(final ? { final: true } : {}),
    });
    s.epochIdx += 1; s.ticks = tickEnd;
    if (res && Number.isFinite(Number(res.saveVersion))) s.version = Math.max(s.version, Number(res.saveVersion));
    if (actCompleted && res?.nextActSeed !== undefined) s.nextActSeed = Number(res.nextActSeed);
    return res;
  }
  async function flushPending(ws, s, { actCompleted, final, act }) {
    if (!s.pendingTurns.length) return;
    const chunk = s.pendingTurns.splice(0);
    const segments = consumeSources(s, chunk);
    await commitEpochChunk(ws, s, chunk, act ?? s.pendingAct, actCompleted, final, segments);
  }
  async function commitBatchTurns(ws, s, batch) {
    const act = Number(batch.act ?? 1);
    const count = Number.isInteger(Number(batch.count)) ? Math.max(0, Number(batch.count)) : 0;
    const turnsRaw = String(batch.turns ?? "");
    let decoded = null;
    if (count === 0) decoded = [];
    else {
      try {
        const read = readTurns(b64ToBytes(turnsRaw), count);
        if (read.length === count) decoded = read;
      } catch { decoded = null; }
    }
    if (decoded === null) throw Object.assign(new Error("bad_turns"), { code: "bad_turns" });
    if (s.pendingTurns.length && s.pendingAct !== act) {
      await flushPending(ws, s, { actCompleted: true, final: false, act: s.pendingAct });
    }
    if (!s.pendingTurns.length) s.pendingAct = act;
    s.pendingTurns.push(...decoded);
    const source = {
      act, count, turnsB64: turnsRaw, turns: decoded, offset: 0, remaining: count, source: ++s.sourceSeq,
      ...(batch.sum !== undefined ? { sum: batch.sum } : {}),
      ...(batch.check !== undefined ? { check: batch.check } : {}),
      ...(batch.log !== undefined ? { log: batch.log } : {}),
      ...(batch.events !== undefined ? { events: batch.events } : {}),
      ...(batch.patch !== undefined ? { patch: batch.patch } : {}),
      ...(batch.hash !== undefined ? { hash: batch.hash } : {}),
      ...(batch.builtOn !== undefined ? { builtOn: batch.builtOn } : {}),
      ...(batch.ticks !== undefined ? { ticks: batch.ticks } : {}),
      ...(batch.paused !== undefined ? { paused: batch.paused } : {}),
      ...(batch.loading !== undefined ? { loading: batch.loading } : {}),
      ...(batch.picking !== undefined ? { picking: batch.picking } : {}),
    };
    s.sources.push(source);
    const actEnd = batch.next === true;
    const runEnd = batch.end !== undefined && batch.end !== null;
    const hasPatch = Array.isArray(batch.patch?.ops) && batch.patch.ops.length > 0;
    let actCompletedSent = false;
    while (s.pendingTurns.length >= EPOCH_TICKS) {
      const chunk = s.pendingTurns.splice(0, EPOCH_TICKS);
      const segments = consumeSources(s, chunk);
      const completed = actEnd && s.pendingTurns.length === 0;
      if (completed) actCompletedSent = true;
      await commitEpochChunk(ws, s, chunk, s.pendingAct, completed, false, segments);
    }
    if (actEnd) {
      if (s.pendingTurns.length > 0) {
        const chunk = s.pendingTurns.splice(0);
        const segments = consumeSources(s, chunk);
        await commitEpochChunk(ws, s, chunk, s.pendingAct, true, false, segments);
      } else if (!actCompletedSent) {
        const segments = consumeSources(s, []);
        await commitEpochChunk(ws, s, [], s.pendingAct, true, false, segments);
      }
    } else if (runEnd) {
      if (s.pendingTurns.length > 0) {
        const chunk = s.pendingTurns.splice(0);
        const segments = consumeSources(s, chunk);
        await commitEpochChunk(ws, s, chunk, s.pendingAct, false, true, segments);
      }
    } else if (s.pendingTurns.length > 0) {
      const chunk = s.pendingTurns.splice(0);
      const segments = consumeSources(s, chunk);
      await commitEpochChunk(ws, s, chunk, s.pendingAct, false, false, segments);
    } else if (hasPatch) {
      const segments = consumeSources(s, []);
      await commitEpochChunk(ws, s, [], act, false, false, segments);
    }
  }

  function wsFailure(err, fallback = "refused") {
    const code = wsErrorCode(err, fallback);
    return { status: WS_TRANSPORT_ERRORS.has(code) ? null : 400, body: { error: code } };
  }

  async function call({ wsRun, method, path, body, build }) {
    if (!wsRun || method !== "POST") return null;
    const match = /^\/v1\/run\/(softcore|hardcore)\/(start|batch|tail|end)$/.exec(path);
    if (!match) return null;
    const mode = match[1], action = match[2];
    if (action === "tail") return null;
    let payload = body;
    if (typeof payload === "string") { try { payload = JSON.parse(payload); } catch { payload = null; } }
    if (action === "start") {
      const ask = isRecord(payload) ? payload : {};
      try {
        const ack = await wsRun.startRun({
          mode, cls: ask.cls, kind: ask.kind, difficulty: ask.difficulty,
          tier: Number.isFinite(Number(ask.tier)) ? Number(ask.tier) : 0,
          dataHash: String(ask.data ?? ""), build,
          ...(ask.version !== undefined ? { version: ask.version } : {}),
          ...(ask.hash !== undefined ? { hash: ask.hash } : {}),
          ...(ask.key !== undefined ? { key: ask.key } : {}),
          ...(ask.integrity !== undefined ? { integrity: ask.integrity } : {}),
        });
        if (ack?.type === "run_start_differs" || ack?.error === "differs" || ack?.differs === true) {
          return { status: 409, body: { error: "differs", save: ack.save, version: ack.version } };
        }
        const rawVersion = ack.saveVersion ?? ack.save?.version;
        const parsedVersion = Number(rawVersion);
        const version = rawVersion !== undefined && rawVersion !== null && Number.isFinite(parsedVersion) ? parsedVersion : 0;
        state = {
          mode, cls: String(ask.cls ?? ""), runId: String(ack.runId), epochIdx: 0, ticks: 0, version,
          save: ack.save ?? {}, initialSave: ack.save ?? {}, pendingAct: 1, pendingTurns: [], sources: [],
          sourceSeq: 0, offerSeq: 1,
        };
        serverPaused = false;
        installVisibility();
        try { await wsRun.requestOfferSeed({ runId: state.runId, seq: 0, tick: 0, turnsHash: EMPTY_TURNS_HASH }); } catch {}
        return {
          status: 200,
          body: {
            run: state.runId, cls: String(ask.cls ?? ""), kind: (ask.kind ?? "run"), mode,
            difficulty: String(ask.difficulty ?? "normal"), tier: ask.tier ?? null,
            seed: Number(ack.seed0), act: { n: 1, seed: Number(ack.seed0) }, now: Date.now(), build,
            data: String(ask.data ?? ""), every: 10_000, silence: 60_000,
            pause: Number(ack.pauseBudgetMs ?? 600_000), chain: "",
          },
        };
      } catch (err) {
        return wsFailure(err, "offline");
      }
    }
    if (!state || state.mode !== mode) {
      if (action === "end") {
        const runId = isRecord(payload) ? String(payload.run ?? payload.runId ?? "") : "";
        if (!runId) return { status: 409, body: { error: "no_run" } };
        try {
          const ack = await wsRun.finishRun("quit", {}, { runId });
          const v = Number(ack?.saveVersion);
          return { status: 200, body: Number.isFinite(v) ? { version: v } : {} };
        } catch (err) { return wsFailure(err); }
      }
      return { status: 409, body: { error: "no_run" } };
    }
    const s = state;
    if (action === "end") {
      const snap = snapshot(s);
      try {
        await endPause(wsRun, s.runId);
        if (s.pendingTurns.length > 0) await flushPending(wsRun, s, { actCompleted: false, final: true });
      } catch (err) { restore(s, snap); return wsFailure(err); }
      try {
        const patch = zeroSourcePatches(s);
        const ack = await wsRun.finishRun("quit", claimedSummary(s.save, s.initialSave, s.cls), {
          runId: s.runId, ...(patch ? { patch } : {}),
        });
        const v = Number(ack?.saveVersion);
        state = null; serverPaused = false;
        return { status: 200, body: { version: Number.isFinite(v) ? v : s.version } };
      } catch (err) { return wsFailure(err); }
    }
    const batch = isRecord(payload) ? payload : {};
    let nextSave = s.save;
    if (Array.isArray(batch.patch?.ops)) {
      try {
        const patched = applyPatch(s.save, batch.patch.ops);
        if (patched) nextSave = patched;
      } catch {}
    }
    const snap = snapshot(s);
    try {
      const warEnd = batch.end !== undefined && batch.end !== null;
      if (warEnd) {
        await endPause(wsRun, s.runId);
      } else if (s.pendingTurns.length || Number(batch.count ?? 0) > 0) {
        await endPause(wsRun, s.runId);
      }
      await commitBatchTurns(wsRun, s, batch);
      if (warEnd) {
        const patch = zeroSourcePatches(s);
        const record = batch.end === "won" && isRecord(batch.record) ? batch.record : undefined;
        const ack = await wsRun.finishRun(String(batch.end), claimedSummary(nextSave, s.initialSave, s.cls), {
          runId: s.runId, ...(patch ? { patch } : {}), ...(record ? { record } : {}),
        });
        const v = Number(ack?.saveVersion);
        const version = Number.isFinite(v) ? v : s.version;
        state = null; serverPaused = false;
        return {
          status: 200,
          body: {
            n: Number(batch.n), chain: String(batch.prev ?? ""), ticks: s.ticks, version,
            hash: String(batch.hash ?? ""), ranked: true, pauseLeft: 600_000,
            ended: { reason: batch.end, ranked: true, locked: false },
          },
        };
      }
      s.save = nextSave;
      return {
        status: 200,
        body: {
          n: Number(batch.n), chain: String(batch.prev ?? ""), ticks: s.ticks,
          version: s.version, hash: String(batch.hash ?? ""), ranked: true, pauseLeft: 600_000,
          ...(batch.next && s.nextActSeed !== undefined ? { next: { n: Number(batch.act ?? 1) + 1, seed: s.nextActSeed } } : {}),
        },
      };
    } catch (err) {
      restore(s, snap);
      return wsFailure(err);
    }
  }

  function noteSaveVersion(mode, version) {
    const num = Number(version);
    if (state && state.mode === mode && Number.isFinite(num)) {
      state.version = Math.max(state.version, num);
    }
  }

  return { call, noteSaveVersion };
}
