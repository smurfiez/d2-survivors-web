export const WS_GAME_PATH = "/ws-game";
export const WS_SIGNAL_PATH = "/ws-signal";
export const WS_PROTO_VERSION = 1;
export const WS_MAX_FRAME_BYTES = 256 * 1024;
export const WS_MAX_DECOMPRESSED_BYTES = 1024 * 1024;
export const WS_GZIP_PREFIX = 0x01;
export const WS_KEEPALIVE_MS = 25_000;
export const WS_AUTH_TIMEOUT_MS = 5_000;
export const EPOCH_TICKS = 300;
export const CLIENT_TYPES = Object.freeze(["auth","run_start","epoch_commit","offer_commit","pause_start","pause_end","run_finish","town_action","worker_ready","verify_verdict","verify_drop"]);
export const SERVER_TYPES = Object.freeze(["auth_ok","run_start_ack","epoch_seed","offer_seed","pause_ack","run_queued","run_finalized","save_restored","town_ack","verify_job","hc_grace","error"]);
const isObj = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
const isStr = (v) => typeof v === "string" && v.length > 0;
const isInt = (v) => typeof v === "number" && Number.isInteger(v) && v >= 0;
const isNum = (v) => typeof v === "number" && Number.isFinite(v);
const isMode = (v) => v === "softcore" || v === "hardcore";
const isEngine = (v) => v === "browser" || v === "electrobun";
function validateMessage(m) {
  switch (m.type) {
    case "auth":
      if (!isStr(m.token) || typeof m.build !== "string" || typeof m.lockId !== "string" || !isEngine(m.engineFamily)) return "auth";
      return null;
    case "run_start":
      if (!isMode(m.mode) || !isStr(m.cls) || !isStr(m.kind) || !isStr(m.difficulty) || !isNum(m.tier) || !isStr(m.dataHash)) return "run_start";
      if (m.version !== undefined && !isInt(m.version)) return "run_start";
      if (m.hash !== undefined && typeof m.hash !== "string") return "run_start";
      if (m.key !== undefined && (!isStr(m.key) || m.key.length > 128)) return "run_start";
      return null;
    case "epoch_commit":
      if (!isStr(m.runId) || !isInt(m.epochIdx) || !isInt(m.act) || !isInt(m.tickStart) || !isInt(m.tickEnd) || m.tickEnd < m.tickStart) return "epoch_commit";
      if (typeof m.turnsB64 !== "string" || !isStr(m.turnsHash) || !Array.isArray(m.checkpoints)) return "epoch_commit";
      if (m.actCompleted !== undefined && typeof m.actCompleted !== "boolean") return "epoch_commit";
      if (m.tamperSignals !== undefined && !isObj(m.tamperSignals)) return "epoch_commit";
      return null;
    case "offer_commit":
      if (!isStr(m.runId) || !isInt(m.seq) || !isInt(m.tick) || !isStr(m.turnsHash)) return "offer_commit";
      return null;
    case "pause_start":
      if (!isStr(m.runId) || !["menu","hidden","panel"].includes(m.reason)) return "pause_start";
      return null;
    case "pause_end":
      return isStr(m.runId) ? null : "pause_end";
    case "run_finish": {
      if (!isStr(m.runId) || !["won","death","quit","left"].includes(m.endReason) || !isObj(m.claimedSummary)) return "run_finish";
      const s = m.claimedSummary;
      if (!isNum(s.gold) || !isNum(s.xp) || !isNum(s.level) || !isNum(s.tier) || !isObj(s.essences) || !Array.isArray(s.items)) return "run_finish";
      if (s.clearTime !== undefined && !isNum(s.clearTime)) return "run_finish";
      if (m.tamperSignals !== undefined && !isObj(m.tamperSignals)) return "run_finish";
      return null;
    }
    case "town_action":
      if (!isMode(m.mode) || !isInt(m.clientRev) || !isStr(m.action) || !isObj(m.payload)) return "town_action";
      return null;
    case "worker_ready":
      if (!isInt(m.maxConcurrent) || m.maxConcurrent < 1 || !isEngine(m.engineFamily)) return "worker_ready";
      if (m.dataHash !== undefined && (!isStr(m.dataHash) || m.dataHash.length > 64)) return "worker_ready";
      return null;
    case "verify_verdict":
      if (!isStr(m.lease) || !isObj(m.verdict)) return "verify_verdict";
      return null;
    case "verify_drop":
      if (!isStr(m.lease) || !isStr(m.reason)) return "verify_drop";
      return null;
    default: return "unknown_type";
  }
}
export function validateClientEnvelope(raw) {
  if (!isObj(raw)) return { ok: false, error: "not_object" };
  if (raw.v !== WS_PROTO_VERSION) return { ok: false, error: "bad_version" };
  if (typeof raw.type !== "string" || !CLIENT_TYPES.includes(raw.type)) return { ok: false, error: "unknown_type" };
  if (raw.reqId !== undefined && typeof raw.reqId !== "string") return { ok: false, error: "bad_reqId" };
  const error = validateMessage(raw);
  if (error) return { ok: false, error };
  return { ok: true, msg: raw };
}
