// Client-side /ws-game run protocol wrapper: epochs, commit-reveal offer seeds, pauses, silent tamper attachment.
import { EPOCH_TICKS, WS_PROTO_VERSION } from "./ws-game-protocol.js";
export { EPOCH_TICKS };
const NATIVE_RE = /\[native code\]/;
function isNative(fn) {
  if (typeof fn !== "function") return false;
  try { return NATIVE_RE.test(Function.prototype.toString.call(fn)); } catch { return false; }
}
function isAllowedScriptSrc(rawSrc, pageOrigin) {
  if (!rawSrc) return true;
  if (rawSrc.startsWith("/assets/") || rawSrc.startsWith("/shim/") || rawSrc.startsWith("/setup/") || rawSrc === "/boot.js" || rawSrc.startsWith("/boot.js?")) return true;
  try {
    const parsed = new URL(rawSrc, pageOrigin || undefined);
    if (pageOrigin && parsed.origin === pageOrigin) return true;
    if (parsed.hostname === "challenges.cloudflare.com" || parsed.hostname === "static.cloudflareinsights.com") return true;
  } catch { return false; }
  return false;
}
export function detectClientTamper(g = globalThis, doc = g?.document) {
  try {
    const isElectrobunKeepAlive = Boolean(
      g?.__d2sKeepAlive &&
      (typeof g?.__d2sElectrobunReplay === "function" ||
        typeof g?.__d2sElectrobunReplay?.run === "function" ||
        typeof g?.__d2sElectrobunSignIn === "function")
    );
    const isAndroidKeepAlive = Boolean(
      g?.__d2sKeepAlive && typeof g?.__d2sNativeSignIn === "function"
    );
    const patched = [];
    const checks = [
      ...(isElectrobunKeepAlive || isAndroidKeepAlive
        ? []
        : [["requestAnimationFrame", g?.requestAnimationFrame]]),
      ["performance.now", g?.performance?.now],
      ["WeakMap.prototype.get", g?.WeakMap?.prototype?.get],
      ["Storage.prototype.setItem", g?.Storage?.prototype?.setItem],
      ["CanvasRenderingContext2D.prototype.drawImage", g?.CanvasRenderingContext2D?.prototype?.drawImage],
    ];
    for (const [key, fn] of checks) {
      if (fn !== undefined && !isNative(fn)) patched.push(key);
    }
    const d2zh = Boolean(g?.__D2ZH);
    const foreignScripts = [];
    const scripts = doc?.scripts;
    if (scripts) {
      let pageOrigin = "";
      try { pageOrigin = typeof g?.location?.origin === "string" ? g.location.origin : ""; } catch { pageOrigin = ""; }
      for (const el of Array.from(scripts)) {
        if (foreignScripts.length >= 10) break;
        const src = typeof el?.src === "string" ? el.src.trim() : typeof el?.getAttribute === "function" ? String(el.getAttribute("src") ?? "").trim() : "";
        if (!src) continue;
        if (!isAllowedScriptSrc(src, pageOrigin)) foreignScripts.push(src);
      }
    }
    if (patched.length === 0 && !d2zh && foreignScripts.length === 0) return undefined;
    return {
      ...(patched.length ? { patched } : {}),
      ...(d2zh ? { d2zh: true } : {}),
      ...(foreignScripts.length ? { foreignScripts } : {}),
    };
  } catch { return undefined; }
}
if (typeof window !== "undefined" && typeof globalThis !== "undefined") {
  try { globalThis.__d2DiagTamper ??= () => detectClientTamper(globalThis, globalThis.document); } catch {}
}
export function collectTamperSignals(target = globalThis) {
  try {
    const fn = target?.__d2DiagTamper ?? globalThis.__d2DiagTamper;
    if (typeof fn !== "function") return undefined;
    const raw = fn();
    if (!raw || typeof raw !== "object") return undefined;
    const out = {};
    for (const [k, v] of Object.entries(raw)) if (v !== undefined && v !== null && v !== false) out[k] = v;
    return Object.keys(out).length ? out : undefined;
  } catch { return undefined; }
}
function bytesToBase64(bytes) {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}
function normalizeTurns(turns) {
  if (typeof turns === "string") return turns;
  if (turns instanceof Uint8Array) return bytesToBase64(turns);
  return bytesToBase64(new TextEncoder().encode(JSON.stringify(turns ?? [])));
}
async function sha256Hex(text) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
export function createWsRunClient(wsTransport, { target = globalThis, now = () => Date.now() } = {}) {
  let runId = null, nextEpochIdx = 0, offerSeq = 0;
  const request = (msg) => (typeof wsTransport.request === "function" ? wsTransport.request(msg) : wsTransport.send(msg));
  async function tamperField() {
    const signals = collectTamperSignals(target);
    return signals ? { tamperSignals: signals } : {};
  }
  return {
    get runId() { return runId; },
    get nextEpochIdx() { return nextEpochIdx; },
    async startRun({ mode, cls, kind = "run", difficulty = "normal", tier = 0, dataHash = "", build = "", version, hash, key, integrity }) {
      const msg = { v: WS_PROTO_VERSION, type: "run_start", mode, cls, kind, difficulty, tier, dataHash, build };
      if (version !== undefined) msg.version = version;
      if (hash !== undefined) msg.hash = hash;
      if (key !== undefined) msg.key = key;
      if (integrity && typeof integrity === "object") msg.integrity = integrity;
      const res = await request(msg);
      if (res?.runId) { runId = res.runId; nextEpochIdx = 0; offerSeq = 0; }
      return res;
    },
    async commitEpoch({ runId: id = runId, epochIdx = nextEpochIdx, act = 1, tickStart, tickEnd, turns, turnsHash, checkpoints = [], actCompleted, turnsB64, final } = {}) {
      if (!id) throw new Error("commitEpoch: no run");
      const b64 = turnsB64 ?? normalizeTurns(turns);
      const hash = turnsHash ?? await sha256Hex(b64);
      const tEnd = tickEnd ?? tickStart + EPOCH_TICKS;
      const res = await request({ v: WS_PROTO_VERSION, type: "epoch_commit", runId: id, epochIdx, act, tickStart, tickEnd: tEnd, turnsB64: b64, turnsHash: hash, checkpoints, ...(actCompleted !== undefined ? { actCompleted: !!actCompleted } : {}), ...(final !== undefined ? { final: !!final } : {}), ...(await tamperField()) });
      nextEpochIdx = Math.max(nextEpochIdx, epochIdx + 1);
      return res;
    },
    async requestOfferSeed({ runId: id = runId, seq = offerSeq, tick, turnsHash }) {
      if (!id) throw new Error("requestOfferSeed: no run");
      const hash = turnsHash ?? await sha256Hex(`${id}:${seq}:${tick}`);
      const res = await request({ v: WS_PROTO_VERSION, type: "offer_commit", runId: id, seq, tick, turnsHash: hash });
      offerSeq = Math.max(offerSeq, seq + 1);
      return res;
    },
    async pauseStart(reason = "menu", id = runId) { if (!id) return null; return request({ v: WS_PROTO_VERSION, type: "pause_start", runId: id, reason }); },
    async pauseEnd(id = runId) { if (!id) return null; return request({ v: WS_PROTO_VERSION, type: "pause_end", runId: id }); },
    async finishRun(endReason, claimedSummary = {}, { runId: id = runId, tamperSignals, patch, record } = {}) {
      if (!id) throw new Error("finishRun: no run");
      const signals = tamperSignals ?? collectTamperSignals(target);
      return request({ v: WS_PROTO_VERSION, type: "run_finish", runId: id, endReason, claimedSummary: { gold: 0, essences: {}, xp: 0, level: 0, tier: 0, items: [], ...claimedSummary }, ...(signals ? { tamperSignals: signals } : {}), ...(patch && typeof patch === "object" ? { patch } : {}), ...(record && typeof record === "object" ? { record } : {}) });
    },
    async sendTownAction(mode, clientRev, action, payload = {}) { return request({ v: WS_PROTO_VERSION, type: "town_action", mode, clientRev, action, payload }); },
    async workerReady(maxConcurrent = 1, engineFamily = "browser", dataHash = null) {
      const msg = { v: WS_PROTO_VERSION, type: "worker_ready", maxConcurrent, engineFamily };
      if (typeof dataHash === "string" && dataHash) msg.dataHash = dataHash;
      return typeof wsTransport.send === "function" ? wsTransport.send(msg) : request(msg);
    },
    sendNow(type, payload = {}) { if (typeof wsTransport.sendNow !== "function") return false; return wsTransport.sendNow({ v: WS_PROTO_VERSION, type, ...payload }); },
    async sendVerdict(lease, verdict) {
      const msg = { v: WS_PROTO_VERSION, type: "verify_verdict", lease, verdict };
      return typeof wsTransport.send === "function" ? wsTransport.send(msg) : request(msg);
    },
    async dropLease(lease, reason = "dropped") {
      const msg = { v: WS_PROTO_VERSION, type: "verify_drop", lease, reason };
      return typeof wsTransport.send === "function" ? wsTransport.send(msg) : request(msg);
    },
    attachVisibilityPause(doc = globalThis.document) {
      if (!doc || typeof doc.addEventListener !== "function") return () => {};
      const onChange = () => { if (doc.hidden) void this.pauseStart("hidden"); else void this.pauseEnd(); };
      doc.addEventListener("visibilitychange", onChange);
      return () => doc.removeEventListener("visibilitychange", onChange);
    },
  };
}
