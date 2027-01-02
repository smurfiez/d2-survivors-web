// WebRTC asset sync + signaling client (browser-only logic, import-safe in Node).
//
// Public surface (see the browser-port plan, task N4):
//   connectSignaling(url, { WebSocket? }) -> {
//     createRoom(), joinRoom(code), signal(payload, pc?), close(), onMessage(fn)
//   }
//   sendAssets({ ws, root, onProgress, offset?, parallel?, timeoutMs? })
//     -> Promise<{ done: boolean, fallback?: "manual" }>
//   receiveAssets({ ws, roomId, root, onProgress, workerFactory?, staging?, timeoutMs? })
//     -> Promise<{ manifestHash: string | null, fallback?: "manual" }>
//   preferParallel(rateMBps) -> 1 | 2 | 4
//
// Protocol:
//   signaling (JSON over the /ws-signal websocket from N2/P2):
//     CREATE_ROOM -> ROOM_CREATED {roomId, expiresAt}
//     JOIN_ROOM {roomId} -> PEER_JOINED {roomId} on both peers
//     SIGNAL {payload, pc?} relayed verbatim; `pc` is an optional 1-based index
//     for the parallel RTCPeerConnection streams (omitted when there is one).
//   WebRTC handshake (SIGNAL payloads):
//     { kind: "offer", sdp, count } | { kind: "answer", sdp }
//     | { kind: "candidate", candidate }
//   DataChannel text/binary protocol (one channel per RTCPeerConnection):
//     text META { type: "META", version: 1, totalBytes, manifestHash, offset, range? }
//       totalBytes = manifest.totalBytes (raw asset bytes, also the worker's
//       import total for quota checks); offset = pack-stream byte offset of
//       this stream; range = { index, count, start, end } only for parallel
//       streams (bytes of the pack stream are partitioned across the PCs).
//       Receiver -> sender control: { type: "RESUME", offset } asks the sender
//       to restart the stream at `offset` (new META with that offset).
//     binary chunks = pack bytes starting at `offset` (each <= chunkSizeFor(pc))
//     text { type: "EOF" } (the literal string "EOF" is accepted on receive)
//
// Tuning: STUN only (no TURN), ordered DataChannels, chunk size
// min(pc.sctp.maxMessageSize, 65536), pause when bufferedAmount > 1 MiB,
// bufferedAmountLowThreshold = 256 KiB (resume <= threshold), close the
// signaling websocket once every RTCPeerConnection is "connected", and an
// 8 s no-peer/connect timeout resolves { fallback: "manual" }.
//
// Resume: the receiver keeps the unactivated staging generation (the pack
// worker is still waiting for more import-chunks) in a staging store keyed by
// manifestHash. When a later receiveAssets call receives a META for the same
// manifest, it sends RESUME with its contiguous staging boundary and the
// sender restarts from that byte offset. Mid-stream drops therefore leave the
// old active generation untouched until the resumed transfer activates the
// new one.

import { exportPack } from "./asset-pack.mjs";

export const SYNC_VERSION = 1;
export const STUN_SERVERS = Object.freeze([
  Object.freeze({ urls: "stun:stun.l.google.com:19302" }),
  Object.freeze({ urls: "stun:stun.cloudflare.com:3478" }),
]);
export const MAX_CHUNK_SIZE = 65536;
export const CHUNK_SIZE_FALLBACK = 65536;
export const MAX_BUFFERED_AMOUNT = 1048576;
export const BUFFERED_LOW_THRESHOLD = 262144;
export const CONNECT_TIMEOUT_MS = 20000;
export const DISCONNECT_GRACE_MS = 5000;
export const RECOVERY_BUDGET_MS = 60000;
export const STALL_TIMEOUT_MS = 15000;
export const ACK_INTERVAL_MS = 250;
export const BENCHMARK_SECONDS = 5;

const WS_OPEN = 1;
const DATA_CHANNEL_LABEL = "d2-assets";

// ---------------------------------------------------------------------------
// Pure helpers
// ---------------------------------------------------------------------------

/**
 * Parallel RTCPeerConnection count for a measured transfer rate (MB/s).
 * Mapping (documented in the task brief):
 *   unknown / non-finite rate, or rate >= 3 MB/s -> 1
 *   1 MB/s <= rate < 3 MB/s (benchmark below 3 MB/s) -> 2
 *   rate < 1 MB/s -> 4
 * The caller runs the optional 5 s benchmark (BENCHMARK_SECONDS) first.
 */
export function preferParallel(rateMBps) {
  if (rateMBps === null || rateMBps === undefined) return 1;
  if (typeof rateMBps !== "number" || !Number.isFinite(rateMBps)) return 1;
  if (rateMBps < 1) return 4;
  if (rateMBps < 3) return 2;
  return 1;
}

/** Chunk size for a connection: min(pc.sctp.maxMessageSize, 65536). */
export function chunkSizeFor(pc) {
  const max = pc && pc.sctp && typeof pc.sctp.maxMessageSize === "number"
    ? pc.sctp.maxMessageSize
    : 0;
  if (!Number.isFinite(max) || max <= 0) return CHUNK_SIZE_FALLBACK;
  return Math.min(Math.floor(max), MAX_CHUNK_SIZE);
}

/** Partition [0, totalBytes) into `count` contiguous byte ranges. */
export function splitRanges(totalBytes, count) {
  if (!Number.isSafeInteger(totalBytes) || totalBytes < 0) {
    throw new TypeError("splitRanges: totalBytes must be a non-negative integer");
  }
  if (!Number.isInteger(count) || count < 1) {
    throw new TypeError("splitRanges: count must be a positive integer");
  }
  const ranges = [];
  for (let index = 0; index < count; index++) {
    const start = Math.floor((totalBytes * index) / count);
    const end = Math.floor((totalBytes * (index + 1)) / count);
    ranges.push({ index, count, start, end });
  }
  return ranges;
}

export function makeMeta({ totalBytes, manifestHash, offset = 0, version = SYNC_VERSION, range } = {}) {
  const meta = {
    type: "META",
    version,
    totalBytes,
    manifestHash,
    offset,
  };
  if (range !== undefined && range !== null) {
    meta.range = { index: range.index, count: range.count, start: range.start, end: range.end };
  }
  return meta;
}

/** Parse a DataChannel text frame into a control object, or null when invalid. */
export function parseControlMessage(text) {
  if (typeof text !== "string") return null;
  const trimmed = text.trim();
  if (!trimmed) return null;
  if (trimmed === "EOF") return { type: "EOF" };
  let msg;
  try {
    msg = JSON.parse(trimmed);
  } catch {
    return null;
  }
  if (!msg || typeof msg !== "object" || Array.isArray(msg)) return null;
  return msg;
}

function validateMeta(msg) {
  if (!msg || msg.type !== "META") throw new Error("asset-sync: not a META message");
  if (msg.version !== SYNC_VERSION) {
    throw new Error(`asset-sync: unsupported sync version ${String(msg.version)}`);
  }
  if (!Number.isSafeInteger(msg.totalBytes) || msg.totalBytes < 0) {
    throw new Error("asset-sync: invalid META totalBytes");
  }
  if (typeof msg.manifestHash !== "string" || msg.manifestHash.length === 0) {
    throw new Error("asset-sync: invalid META manifestHash");
  }
  if (!Number.isSafeInteger(msg.offset) || msg.offset < 0) {
    throw new Error("asset-sync: invalid META offset");
  }
  if (msg.range !== undefined && msg.range !== null) {
    const range = msg.range;
    if (!range || typeof range !== "object" || Array.isArray(range)) {
      throw new Error("asset-sync: invalid META range");
    }
    for (const key of ["index", "count", "start", "end"]) {
      if (!Number.isSafeInteger(range[key]) || range[key] < 0) {
        throw new Error(`asset-sync: invalid META range.${key}`);
      }
    }
    if (range.count < 1 || range.index >= range.count) {
      throw new Error("asset-sync: invalid META range index/count");
    }
    if (range.start > range.end || msg.offset !== range.start) {
      throw new Error("asset-sync: invalid META range bounds");
    }
  }
  return msg;
}

function statsEntries(stats) {
  if (!stats) return [];
  if (typeof stats.forEach === "function") {
    const out = [];
    stats.forEach((value, key) => out.push([key, value]));
    return out;
  }
  if (typeof stats === "object") return Object.entries(stats);
  return [];
}

/**
 * Inspect an RTCStatsReport-like value and return the selected candidate pair
 * candidate types, or null when no selected pair is present.
 * @returns {{localType: string|null, remoteType: string|null, host: boolean} | null}
 */
export function candidatePairTypes(stats) {
  const entries = statsEntries(stats);
  const byId = new Map(entries.map(([id, value]) => [id, value]));
  const values = entries.map(([, value]) => value);
  const transport = values.find((v) => v && v.type === "transport" && v.selectedCandidatePairId);
  let pair = transport ? byId.get(transport.selectedCandidatePairId) : null;
  if (!pair) {
    const pairs = values.filter((v) => v && v.type === "candidate-pair");
    pair =
      pairs.find((p) => p.selected) ||
      pairs.find((p) => p.state === "succeeded" && p.nominated) ||
      pairs.find((p) => p.state === "succeeded") ||
      null;
  }
  if (!pair) return null;
  const local = byId.get(pair.localCandidateId);
  const remote = byId.get(pair.remoteCandidateId);
  if (!local || !remote) return null;
  const localType = local.candidateType ?? null;
  const remoteType = remote.candidateType ?? null;
  return { localType, remoteType, host: localType === "host" && remoteType === "host" };
}

function normalizeProgress(onProgress) {
  if (onProgress == null) return () => {};
  if (typeof onProgress !== "function") throw new TypeError("asset-sync: onProgress must be a function");
  return (event) => {
    try {
      onProgress(event);
    } catch {
      // UI callbacks must never break the transfer.
    }
  };
}

function listen(target, type, fn) {
  if (target && typeof target.addEventListener === "function") {
    target.addEventListener(type, fn);
    return () => {
      try {
        if (typeof target.removeEventListener === "function") target.removeEventListener(type, fn);
      } catch {
        // ignore
      }
    };
  }
  if (target) {
    const prop = `on${type}`;
    const prev = target[prop];
    target[prop] = function wrapped(...args) {
      if (typeof prev === "function") prev.apply(this, args);
      return fn.apply(this, args);
    };
    return () => {
      if (target[prop] === wrapped) target[prop] = prev ?? null;
    };
  }
  return () => {};
}

function waitUntil(target, type, predicate, extraTypes = []) {
  return new Promise((resolve) => {
    let settled = false;
    const unlisteners = [];
    const finish = () => {
      if (settled) return;
      settled = true;
      for (const unlisten of unlisteners.splice(0)) unlisten();
      resolve();
    };
    const check = () => {
      if (predicate()) finish();
    };
    if (predicate()) {
      finish();
      return;
    }
    for (const eventName of [type, ...extraTypes]) {
      unlisteners.push(listen(target, eventName, check));
    }
    if (predicate()) finish();
  });
}

function closeWs(ws) {
  try {
    if (ws && typeof ws.close === "function") ws.close();
  } catch {
    // already closed
  }
}

function onAbort(signal, fn) {
  if (!signal) return () => {};
  if (signal.aborted) {
    try {
      fn();
    } catch {
      // ignore
    }
    return () => {};
  }
  if (typeof signal.addEventListener !== "function") return () => {};
  const listener = () => {
    try {
      fn();
    } catch {
      // ignore
    }
  };
  try {
    signal.addEventListener("abort", listener, { once: true });
  } catch {
    return () => {};
  }
  return () => {
    try {
      if (typeof signal.removeEventListener === "function") {
        signal.removeEventListener("abort", listener);
      }
    } catch {
      // ignore
    }
  };
}

function signalPcArg(count, index) {
  return count > 1 ? index : undefined;
}

function serializeCandidate(candidate) {
  if (candidate && typeof candidate.toJSON === "function") {
    try {
      return candidate.toJSON();
    } catch {
      // fall through
    }
  }
  return candidate;
}

function warnIfRemotePath(pc, index, progress, warned) {
  if (!pc || typeof pc.getStats !== "function" || warned.has(pc)) return;
  warned.add(pc);
  Promise.resolve()
    .then(() => pc.getStats())
    .then((stats) => {
      const pair = candidatePairTypes(stats);
      if (!pair || pair.host) return;
      const message =
        `asset-sync: selected candidate pair is not host ` +
        `(local=${pair.localType ?? "unknown"}, remote=${pair.remoteType ?? "unknown"}); using internet path`;
      progress({
        type: "warning",
        message,
        localType: pair.localType,
        remoteType: pair.remoteType,
        pc: index,
      });
      if (globalThis.console && typeof globalThis.console.warn === "function") {
        globalThis.console.warn(message);
      }
    })
    .catch(() => {
      // getStats is best-effort.
    });
}

// ---------------------------------------------------------------------------
// Signaling client
// ---------------------------------------------------------------------------

/**
 * Connect to the /ws-signal websocket host.
 * @param {string} url
 * @param {{ WebSocket?: any }} [options]
 */
export const PING_INTERVAL_MS = 20000;
export const RECONNECT_DELAYS_MS = Object.freeze([500, 1000, 2000, 4000, 8000]);

export function connectSignaling(url, options = {}) {
  if (typeof url !== "string" || url.length === 0) {
    throw new TypeError("connectSignaling: url must be a non-empty string");
  }
  const WS = options.WebSocket ?? globalThis.WebSocket;
  if (typeof WS !== "function") throw new Error("connectSignaling: WebSocket is unavailable");
  const pingIntervalMs = options.pingIntervalMs ?? PING_INTERVAL_MS;
  const reconnectDelays = Array.isArray(options.reconnectDelaysMs) && options.reconnectDelaysMs.length
    ? options.reconnectDelaysMs
    : RECONNECT_DELAYS_MS;

  const listeners = new Set();
  let socket = null;
  let pendingCreate = null;
  let pendingJoin = null;
  let peerJoined = false;
  let peerAttached = false;
  let closed = false;
  let session = null;
  let reconnecting = false;
  let awaitingReattach = false;
  let reconnectAttempt = 0;
  let reconnectTimer = null;
  let pingTimer = null;
  let signalQueue = [];

  const closedError = () => {
    const err = new Error("signaling closed");
    err.code = "closed";
    return err;
  };

  let openResolve;
  let openReject;
  const openPromise = new Promise((resolve, reject) => {
    openResolve = resolve;
    openReject = reject;
  });
  openPromise.catch(() => {});

  const rejectPending = (err) => {
    if (pendingCreate) {
      const p = pendingCreate;
      pendingCreate = null;
      p.reject(err);
    }
    if (pendingJoin) {
      const p = pendingJoin;
      pendingJoin = null;
      p.reject(err);
    }
  };

  const emitLocal = (msg) => {
    for (const fn of [...listeners]) {
      try {
        fn(msg);
      } catch {
        // listener errors are isolated
      }
    }
  };

  const stopPing = () => {
    if (pingTimer !== null) {
      clearInterval(pingTimer);
      pingTimer = null;
    }
  };

  const startPing = () => {
    stopPing();
    if (!(pingIntervalMs > 0)) return;
    pingTimer = setInterval(() => {
      if (closed || reconnecting || !socket || socket.readyState !== WS_OPEN) return;
      try {
        socket.send(JSON.stringify({ type: "PING" }));
      } catch {
        // the close handler schedules recovery
      }
    }, pingIntervalMs);
    if (typeof pingTimer.unref === "function") pingTimer.unref();
  };

  const clearReconnectTimer = () => {
    if (reconnectTimer !== null) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
  };

  const flushSignals = () => {
    if (closed || reconnecting || !session || !peerAttached || !socket || socket.readyState !== WS_OPEN) return;
    while (signalQueue.length > 0) {
      const msg = signalQueue[0];
      try {
        socket.send(JSON.stringify(msg));
      } catch {
        return;
      }
      signalQueue.shift();
    }
  };

  const handleMessage = (ws, event) => {
    if (ws !== socket || closed) return;
    let raw = event && typeof event === "object" && "data" in event ? event.data : event;
    if (typeof raw !== "string") {
      if (raw instanceof ArrayBuffer) raw = new TextDecoder().decode(raw);
      else if (ArrayBuffer.isView(raw)) {
        raw = new TextDecoder().decode(new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength));
      } else return;
    }
    let msg;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }
    if (!msg || typeof msg !== "object" || Array.isArray(msg)) return;

    if (msg.type === "ROOM_CREATED") {
      const p = pendingCreate;
      pendingCreate = null;
      session = { roomId: msg.roomId, token: msg.token ?? null, role: "sender" };
      startPing();
      if (p) p.resolve({ roomId: msg.roomId, expiresAt: msg.expiresAt });
      else emitLocal(msg);
      return;
    }
    if (msg.type === "PEER_JOINED") {
      peerJoined = true;
      peerAttached = true;
      const p = pendingJoin;
      pendingJoin = null;
      if (p) {
        session = { roomId: msg.roomId, token: msg.token ?? null, role: "receiver" };
        startPing();
        p.resolve({ roomId: msg.roomId });
      }
      emitLocal(msg);
      flushSignals();
      return;
    }
    if (msg.type === "ROOM_REATTACHED") {
      reconnecting = false;
      awaitingReattach = false;
      reconnectAttempt = 0;
      peerAttached = Boolean(msg.peerAttached);
      peerJoined = peerJoined || peerAttached;
      startPing();
      emitLocal(msg);
      flushSignals();
      return;
    }
    if (msg.type === "PEER_ATTACHED") {
      peerJoined = true;
      peerAttached = true;
      emitLocal(msg);
      flushSignals();
      return;
    }
    if (msg.type === "PEER_DETACHED") {
      peerAttached = false;
      emitLocal(msg);
      return;
    }
    if (msg.type === "PONG") return;
    if (msg.type === "ERROR") {
      const err = new Error(msg.message || msg.code || "signaling error");
      err.code = msg.code;
      if (pendingCreate) {
        const p = pendingCreate;
        pendingCreate = null;
        p.reject(err);
      } else if (pendingJoin) {
        const p = pendingJoin;
        pendingJoin = null;
        p.reject(err);
      } else if (awaitingReattach) {
        awaitingReattach = false;
        giveUp(err);
        return;
      } else if (session && (msg.code === "not_in_room" || msg.code === "not_found")) {
        giveUp(err);
        return;
      }
      emitLocal(msg);
      return;
    }
    emitLocal(msg);
  };

  const markClosed = (event) => {
    if (closed) return;
    closed = true;
    stopPing();
    clearReconnectTimer();
    const err = closedError();
    if (event && typeof event.code === "number") err.wsCode = event.code;
    rejectPending(err);
    openReject(err);
    const notice = { type: "CLOSE", code: event?.code, reason: event?.reason };
    emitLocal(notice);
    listeners.clear();
  };

  const giveUp = (err) => {
    if (closed) return;
    reconnecting = false;
    awaitingReattach = false;
    try {
      if (socket && (socket.readyState === 0 || socket.readyState === 1)) socket.close();
    } catch {
      // ignore
    }
    markClosed({ type: "CLOSE", code: err?.code, reason: err?.message || "signaling closed" });
  };

  const scheduleReconnect = () => {
    if (closed || !session) return;
    if (reconnectAttempt >= reconnectDelays.length) {
      giveUp(new Error("signaling reconnect failed"));
      return;
    }
    if (!reconnecting) {
      reconnecting = true;
      emitLocal({ type: "SIGNALING_RECONNECTING" });
    }
    stopPing();
    const delay = reconnectDelays[Math.min(reconnectAttempt, reconnectDelays.length - 1)];
    clearReconnectTimer();
    reconnectTimer = setTimeout(attemptReconnect, delay);
    if (typeof reconnectTimer.unref === "function") reconnectTimer.unref();
  };

  const attemptReconnect = () => {
    reconnectTimer = null;
    if (closed || !session) return;
    if (reconnectAttempt >= reconnectDelays.length) {
      giveUp(new Error("signaling reconnect failed"));
      return;
    }
    reconnectAttempt++;
    awaitingReattach = true;
    let ws;
    try {
      ws = new WS(url);
    } catch {
      awaitingReattach = false;
      scheduleReconnect();
      return;
    }
    socket = ws;
    const onOpen = () => {
      if (ws !== socket || closed) return;
      try {
        ws.send(JSON.stringify({ type: "REATTACH", roomId: session.roomId, token: session.token ?? "" }));
      } catch {
        try {
          ws.close();
        } catch {
          // ignore
        }
      }
    };
    listen(ws, "open", onOpen);
    listen(ws, "message", (event) => handleMessage(ws, event));
    listen(ws, "close", (event) => {
      if (ws !== socket || closed) return;
      awaitingReattach = false;
      const reason = String(event?.reason ?? "");
      if (reason === "room expired" || reason === "replaced") {
        const err = new Error(reason || "signaling closed");
        err.code = reason || "closed";
        giveUp(err);
        return;
      }
      scheduleReconnect();
    });
    listen(ws, "error", () => {});
    if (ws.readyState === WS_OPEN) onOpen();
  };

  const initial = new WS(url);
  socket = initial;
  const handleInitialOpen = () => {
    if (socket !== initial || closed) return;
    openResolve();
  };
  const handleInitialClose = (event) => {
    if (socket !== initial || closed) return;
    if (session && !reconnecting) {
      const reason = String(event?.reason ?? "");
      if (reason !== "room expired" && reason !== "replaced") {
        scheduleReconnect();
        return;
      }
    }
    markClosed(event);
  };
  listen(initial, "open", handleInitialOpen);
  listen(initial, "message", (event) => handleMessage(initial, event));
  listen(initial, "close", handleInitialClose);
  listen(initial, "error", () => {});
  if (initial.readyState === WS_OPEN) handleInitialOpen();

  const sendRaw = (obj) => {
    if (closed) throw closedError();
    if (!socket || socket.readyState !== WS_OPEN) throw new Error("signaling is not open");
    socket.send(JSON.stringify(obj));
  };

  async function createRoom() {
    if (closed) throw closedError();
    if (pendingCreate) {
      const p = pendingCreate;
      pendingCreate = null;
      p.reject(new Error("createRoom superseded"));
    }
    peerJoined = false;
    peerAttached = false;
    await openPromise;
    if (closed) throw closedError();
    return await new Promise((resolve, reject) => {
      pendingCreate = { resolve, reject };
      try {
        sendRaw({ type: "CREATE_ROOM" });
      } catch (err) {
        pendingCreate = null;
        reject(err);
      }
    });
  }

  async function joinRoom(code) {
    if (closed) throw closedError();
    const roomId = String(code ?? "").trim().toUpperCase();
    if (!roomId) throw new TypeError("joinRoom: code is required");
    await openPromise;
    if (closed) throw closedError();
    return await new Promise((resolve, reject) => {
      pendingJoin = { resolve, reject };
      try {
        sendRaw({ type: "JOIN_ROOM", roomId });
      } catch (err) {
        pendingJoin = null;
        reject(err);
      }
    });
  }

  function signal(payload, pc) {
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
      throw new TypeError("signal: payload must be an object");
    }
    if (pc !== undefined && pc !== null) {
      if (!Number.isInteger(pc) || pc < 1) throw new TypeError("signal: pc must be a positive integer");
    }
    if (closed) throw closedError();
    const msg = { type: "SIGNAL", payload };
    if (pc !== undefined && pc !== null) msg.pc = pc;
    if (session && (reconnecting || !peerAttached || !socket || socket.readyState !== WS_OPEN)) {
      signalQueue.push(msg);
      return;
    }
    sendRaw(msg);
  }

  function close() {
    if (closed) return;
    closed = true;
    stopPing();
    clearReconnectTimer();
    rejectPending(closedError());
    openReject(closedError());
    signalQueue = [];
    if (socket && socket.readyState === WS_OPEN) {
      try {
        socket.send(JSON.stringify({ type: "LEAVE" }));
      } catch {
        // ignore
      }
    }
    emitLocal({ type: "CLOSE", code: 1000, reason: "client" });
    listeners.clear();
    try {
      if (socket && (socket.readyState === 0 || socket.readyState === 1)) socket.close();
    } catch {
      // ignore
    }
  }

  function onMessage(fn) {
    if (typeof fn !== "function") throw new TypeError("onMessage: handler must be a function");
    if (closed) return () => {};
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  }

  return {
    createRoom,
    joinRoom,
    signal,
    close,
    onMessage,
    hasPeer: () => peerJoined && !closed,
    isReconnecting: () => reconnecting,
  };
}

// ---------------------------------------------------------------------------
// Staging store for resumable imports
// ---------------------------------------------------------------------------

const defaultStagingStore = new Map();

/** Create a fresh staging store (a Map keyed by manifestHash); tests/UI can pass it to receiveAssets. */
export function createStagingStore() {
  return new Map();
}

function disposeStage(stage, store, abortImport) {
  if (!stage || stage.disposed) return;
  stage.disposed = true;
  stage.handlers = null;
  try {
    if (store && store.get(stage.key) === stage) store.delete(stage.key);
  } catch {
    // ignore
  }
  const worker = stage.worker;
  if (!worker) return;
  const terminate = () => {
    try {
      if (typeof worker.terminate === "function") worker.terminate();
    } catch {
      // ignore
    }
  };
  if (!abortImport) {
    terminate();
    return;
  }
  if (typeof worker.postMessage !== "function") {
    terminate();
    return;
  }
  // Ask the pack worker to cancel the import stream so importPack rejects and
  // removes its unactivated generation (old active pointer stays intact), then
  // terminate the worker once it reports the error (or after a short grace).
  let finished = false;
  let timer = null;
  let unlisten = () => {};
  const finish = () => {
    if (finished) return;
    finished = true;
    if (timer !== null) clearTimeout(timer);
    try {
      unlisten();
    } catch {
      // ignore
    }
    terminate();
  };
  try {
    unlisten = listen(worker, "message", (event) => {
      const data = workerMessageData(event);
      if (data && typeof data === "object" && data.type === "error") finish();
    });
  } catch {
    // If we cannot observe the cancel completion, terminate below.
  }
  timer = setTimeout(finish, 1500);
  if (timer && typeof timer.unref === "function") timer.unref();
  try {
    worker.postMessage({ type: "cancel" });
  } catch {
    finish();
  }
}

/** Abort and remove every kept staging worker (e.g. when leaving the sync page). */
export function clearSyncStaging(store = defaultStagingStore) {
  if (!store) return;
  for (const stage of [...store.values()]) disposeStage(stage, store, true);
  store.clear();
}

function workerMessageData(event) {
  if (event && typeof event === "object" && "data" in event) return event.data;
  return event;
}

function defaultWorkerFactory() {
  if (typeof globalThis.Worker !== "function") {
    throw new Error("asset-sync: Worker is unavailable; pass workerFactory");
  }
  return new globalThis.Worker(new URL("./asset-pack.worker.js", import.meta.url), {
    type: "module",
  });
}

// ---------------------------------------------------------------------------
// Sender
// ---------------------------------------------------------------------------

const SPOOL_DIR_PREFIX = "d2s-sync-spool-";

async function createSpoolTarget(root) {
  if (!root || typeof root.getDirectoryHandle !== "function") return null;
  const dirName = `${SPOOL_DIR_PREFIX}${Date.now().toString(36)}-${Math.random()
    .toString(36)
    .slice(2, 10)}`;
  let dir = null;
  try {
    dir = await root.getDirectoryHandle(dirName, { create: true });
  } catch {
    return null;
  }
  const cleanup = async () => {
    try {
      if (typeof root.removeEntry === "function") {
        await root.removeEntry(dirName, { recursive: true });
      }
    } catch {
      // Best-effort cleanup of the temp spool directory.
    }
  };
  try {
    const handle = await dir.getFileHandle("pack.zip", { create: true });
    if (typeof handle.createWritable !== "function") {
      await cleanup();
      return null;
    }
    const writable = await handle.createWritable();
    return { dirName, handle, writable, cleanup };
  } catch {
    await cleanup();
    return null;
  }
}

async function collectPack(root, opts = {}) {
  const abortError = () => {
    const err = new Error("asset-sync: export cancelled");
    err.name = "AbortError";
    return err;
  };
  const shouldAbort = () => Boolean(opts.signal?.aborted || opts.shouldAbort?.());

  // Prefer spooling export chunks to a temporary OPFS file so the ~1 GB pack
  // is never buffered in memory; fall back to memory for roots without
  // writable file support (test fakes / unusual implementations).
  const spool = await createSpoolTarget(root);
  if (spool) {
    let closed = false;
    let bytesWritten = 0;
    try {
      const result = await exportPack(root, async (chunk) => {
        if (shouldAbort()) throw abortError();
        await spool.writable.write(chunk);
        bytesWritten += chunk.length;
      });
      await spool.writable.close();
      closed = true;
      const file = await spool.handle.getFile();
      if (file.size !== bytesWritten) {
        throw new Error("asset-sync: spool size mismatch");
      }
      let cleanupDone = false;
      return {
        length: file.size,
        manifestHash: result.manifestHash,
        totalBytes: result.totalBytes,
        async read(start, end) {
          const slice = file.slice(start, end);
          return new Uint8Array(await slice.arrayBuffer());
        },
        cleanup() {
          if (cleanupDone) return;
          cleanupDone = true;
          return spool.cleanup();
        },
      };
    } catch (err) {
      if (!closed) {
        try {
          if (typeof spool.writable.abort === "function") await spool.writable.abort();
          else if (typeof spool.writable.close === "function") await spool.writable.close();
        } catch {
          // Writer may already be errored.
        }
      }
      await spool.cleanup();
      throw err;
    }
  }

  const parts = [];
  let length = 0;
  try {
    const result = await exportPack(root, (chunk) => {
      if (shouldAbort()) throw abortError();
      const copy = chunk.slice();
      parts.push(copy);
      length += copy.length;
    });
    const bytes = new Uint8Array(length);
    let offset = 0;
    for (const part of parts) {
      bytes.set(part, offset);
      offset += part.length;
    }
    parts.length = 0;
    return {
      length,
      manifestHash: result.manifestHash,
      totalBytes: result.totalBytes,
      async read(start, end) {
        return bytes.subarray(start, end);
      },
      cleanup() {},
    };
  } catch (err) {
    parts.length = 0;
    throw err;
  }
}

/**
 * Send the active OPFS generation as a pack over WebRTC.
 * @param {object} opts
 * @param {ReturnType<typeof connectSignaling>} opts.ws
 * @param {FileSystemDirectoryHandle} opts.root
 * @param {(event: object) => void} [opts.onProgress]
 * @param {number} [opts.offset] start sending at this pack byte offset
 * @param {number} [opts.parallel] 1..4 RTCPeerConnections (default 1)
 * @param {number} [opts.timeoutMs] no-peer/connect timeout (default 20000)
 * @param {{requestRetry?: Function, denyRetry?: Function}} [opts.control] LAN retry callbacks filled by sendAssets
 * @param {number} [opts.recoveryBudgetMs] mid-transfer auto-recovery budget (default 60000)
 * @param {number} [opts.disconnectGraceMs] disconnected grace before recovery (default 5000)
 * @param {number} [opts.stallTimeoutMs] missing-ACK stall threshold (default 15000)
 * @param {any} [opts.RTCPeerConnection] override for tests
 */
export function sendAssets(opts = {}) {
  const {
    ws,
    root,
    onProgress,
    offset = 0,
    parallel = 1,
    timeoutMs = CONNECT_TIMEOUT_MS,
    control = null,
    recoveryBudgetMs = RECOVERY_BUDGET_MS,
    disconnectGraceMs = DISCONNECT_GRACE_MS,
    stallTimeoutMs = STALL_TIMEOUT_MS,
    recoveryDelaysMs = null,
  } = opts;
  const recoveryDelays = Array.isArray(recoveryDelaysMs) && recoveryDelaysMs.length
    ? recoveryDelaysMs
    : [1000, 2000, 4000, 8000];
  const RTC = opts.RTCPeerConnection ?? globalThis.RTCPeerConnection;
  const progress = normalizeProgress(onProgress);

  return new Promise((resolve, reject) => {
    if (!ws || typeof ws.signal !== "function" || typeof ws.onMessage !== "function") {
      throw new TypeError("sendAssets: ws must be a signaling client");
    }
    if (!root || typeof root.getDirectoryHandle !== "function") {
      throw new TypeError("sendAssets: root must be an OPFS directory handle");
    }
    if (typeof RTC !== "function") throw new Error("sendAssets: RTCPeerConnection is unavailable");
    if (!Number.isSafeInteger(offset) || offset < 0) {
      throw new TypeError("sendAssets: offset must be a non-negative integer");
    }
    if (!Number.isInteger(parallel) || parallel < 1 || parallel > 4) {
      throw new TypeError("sendAssets: parallel must be an integer from 1 to 4");
    }

    let settled = false;
    let pack = null;
    let packPromise = null;
    let packCleanupDone = false;
    let timerId = null;
    let timerPhase = "idle";
    let unsub = () => {};
    let abortUnsub = () => {};
    let wsClosedByUs = false;
    let peerResolve = null;
    let peerKnown = typeof ws.hasPeer === "function" && ws.hasPeer();
    let streams = [];
    const warned = new WeakSet();
    let connectedOnce = false;
    let retriedOnce = false;
    let awaitingRetry = false;
    let genSeq = 0;
    let recoveryTimer = null;
    let recoveryStartedAt = null;
    let recoveryAttempt = 0;
    let stallTimer = null;
    let lastAckAt = 0;

    const cleanupPack = (value) => {
      if (packCleanupDone) return;
      packCleanupDone = true;
      if (value && typeof value.cleanup === "function") {
        try {
          const pending = value.cleanup();
          if (pending && typeof pending.catch === "function") pending.catch(() => {});
        } catch {
          // Pack cleanup is best-effort.
        }
      }
    };

    const clearStallTimer = () => {
      if (stallTimer !== null) {
        clearInterval(stallTimer);
        stallTimer = null;
      }
    };

    const clearRecoveryTimers = () => {
      if (recoveryTimer !== null) {
        clearTimeout(recoveryTimer);
        recoveryTimer = null;
      }
      clearStallTimer();
      for (const stream of streams) {
        if (stream.graceTimer) {
          clearTimeout(stream.graceTimer);
          stream.graceTimer = null;
        }
      }
    };

    const cleanup = ({ keepPcs = false } = {}) => {
      if (timerId !== null) {
        clearTimeout(timerId);
        timerId = null;
      }
      timerPhase = "idle";
      clearRecoveryTimers();
      if (control && typeof control === "object") {
        if (control.requestRetry === requestRetry) control.requestRetry = null;
        if (control.denyRetry === denyRetry) control.denyRetry = null;
      }
      try {
        unsub();
      } catch {
        // ignore
      }
      try {
        abortUnsub();
      } catch {
        // ignore
      }
      if (pack) cleanupPack(pack);
      else if (packPromise) packPromise.then(cleanupPack, () => {});
      if (!keepPcs) {
        for (const stream of streams) {
          try {
            if (stream.pc && typeof stream.pc.close === "function") stream.pc.close();
          } catch {
            // ignore
          }
        }
      }
      if (!wsClosedByUs) {
        wsClosedByUs = true;
        closeWs(ws);
      }
    };

    const finishResolve = (value, opts) => {
      if (settled) return;
      settled = true;
      cleanup(opts);
      resolve(value);
    };

    const finishReject = (error) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(error);
    };

    const closeSignalingForConnected = () => {
      if (wsClosedByUs) return;
      wsClosedByUs = true;
      closeWs(ws);
    };

    let fallbackResolve = null;
    const fallbackSignal = new Promise((res) => {
      fallbackResolve = res;
    });

    const fallback = (reason, extra = null) => {
      if (settled) return;
      if (fallbackResolve) {
        const r = fallbackResolve;
        fallbackResolve = null;
        r({ kind: "fallback", reason });
      }
      progress({ type: "fallback", reason });
      finishResolve({ done: false, fallback: "manual", ...(extra ?? {}) });
    };

    const allConnected = () =>
      streams.length > 0 && streams.every((s) => s.connected);
    const allEofSent = () => streams.length > 0 && streams.every((s) => s.eofSent);

    const clearConnectTimer = () => {
      if (timerId !== null) {
        clearTimeout(timerId);
        timerId = null;
      }
      timerPhase = "idle";
    };

    const closeStreams = () => {
      for (const stream of streams) {
        stream.superseded = true;
        stream.closed = true;
        if (stream.graceTimer) {
          clearTimeout(stream.graceTimer);
          stream.graceTimer = null;
        }
        try {
          if (stream.channel && typeof stream.channel.close === "function") stream.channel.close();
        } catch {
          // ignore
        }
        try {
          if (stream.pc && typeof stream.pc.close === "function") stream.pc.close();
        } catch {
          // ignore
        }
      }
      streams = [];
    };

    function requestRetry() {
      if (settled || !awaitingRetry) return false;
      awaitingRetry = false;
      retriedOnce = true;
      if (control && typeof control === "object") {
        control.requestRetry = null;
        control.denyRetry = null;
      }
      recoveryStartedAt = null;
      recoveryAttempt = 0;
      progress({ type: "state", state: "retrying" });
      startOffers();
      return true;
    }

    function denyRetry(reason = "lan-denied") {
      if (settled || !awaitingRetry) return;
      awaitingRetry = false;
      retriedOnce = true;
      if (control && typeof control === "object") {
        control.requestRetry = null;
        control.denyRetry = null;
      }
      fallback(reason);
    }

    const enterAwaitRetry = (reason) => {
      awaitingRetry = true;
      clearConnectTimer();
      clearStallTimer();
      closeStreams();
      if (control && typeof control === "object") {
        control.requestRetry = requestRetry;
        control.denyRetry = denyRetry;
      } else {
        fallback(reason);
        return;
      }
      progress({ type: "state", state: "awaiting-retry", reason });
    };

    const startStallTimer = () => {
      if (!(stallTimeoutMs > 0)) return;
      clearStallTimer();
      const tick = Math.max(10, Math.min(1000, Math.floor(stallTimeoutMs / 3)));
      stallTimer = setInterval(() => {
        if (settled || awaitingRetry || !connectedOnce) return;
        if (streams.length > 0 && streams.every((s) => s.eofSent)) return;
        if (Date.now() - lastAckAt > stallTimeoutMs) {
          failTransfer("stall");
        }
      }, tick);
      if (typeof stallTimer.unref === "function") stallTimer.unref();
    };

    const scheduleRecovery = (reason) => {
      if (settled) return;
      const now = Date.now();
      if (recoveryStartedAt === null) recoveryStartedAt = now;
      const delay = recoveryDelays[Math.min(recoveryAttempt, recoveryDelays.length - 1)];
      if (now - recoveryStartedAt > recoveryBudgetMs || recoveryAttempt >= 8) {
        fallback(reason);
        return;
      }
      closeStreams();
      clearConnectTimer();
      clearStallTimer();
      recoveryAttempt++;
      progress({ type: "state", state: "reconnecting", reason, attempt: recoveryAttempt });
      recoveryTimer = setTimeout(() => {
        recoveryTimer = null;
        if (settled || awaitingRetry) return;
        startOffers();
      }, delay);
    };

    const failTransfer = (reason) => {
      if (settled || awaitingRetry) return;
      if (!connectedOnce) {
        if (control && typeof control === "object" && !retriedOnce) {
          enterAwaitRetry(reason);
          return;
        }
        fallback(reason);
        return;
      }
      if (!control || typeof control !== "object") {
        fallback(reason);
        return;
      }
      scheduleRecovery(reason);
    };

    // Two separate deadlines share one timer slot:
    //   "peer"    - wait at most timeoutMs for PEER_JOINED.
    //   "connect" - armed only once the pack export finished and offers are
    //               being created, so a large/slow export never trips it.
    const armConnectTimer = (phase) => {
      if (settled) return;
      clearConnectTimer();
      timerPhase = phase;
      timerId = setTimeout(() => {
        const wasPhase = timerPhase;
        timerId = null;
        timerPhase = "idle";
        if (settled) return;
        if (!allConnected()) {
          if (wasPhase === "connect") failTransfer("timeout");
          else fallback("timeout");
        }
      }, timeoutMs);
    };

    if (!peerKnown) armConnectTimer("peer");

    const peerWait = new Promise((res) => {
      peerResolve = res;
    });

    let signalChain = Promise.resolve();

    const sendSignal = (stream, payload) => {
      if (settled || wsClosedByUs || stream.superseded) return;
      try {
        ws.signal({ ...payload, gen: stream.gen }, signalPcArg(stream.count, stream.index));
      } catch {
        failTransfer("signal-error");
      }
    };

    const flushLocalCandidates = (stream) => {
      stream.allowLocalCandidates = true;
      const queued = stream.localCandidates.splice(0);
      for (const payload of queued) {
        if (settled) return;
        sendSignal(stream, payload);
      }
    };

    const addRemoteCandidate = async (stream, candidate) => {
      try {
        await stream.pc.addIceCandidate(candidate);
      } catch {
        // A stray ICE candidate must not abort the transfer.
      }
    };

    const flushRemoteCandidates = (stream) => {
      const queued = stream.remoteCandidates.splice(0);
      for (const candidate of queued) {
        addRemoteCandidate(stream, candidate);
      }
    };

    const streamDone = () => streams.every((s) => s.eofSent);

    const wirePc = (stream) => {
      const { pc } = stream;
      pc.onicecandidate = (event) => {
        if (settled || stream.superseded) return;
        const candidate = event && event.candidate;
        if (!candidate) return;
        const payload = { kind: "candidate", candidate: serializeCandidate(candidate) };
        if (stream.allowLocalCandidates) {
          sendSignal(stream, payload);
        } else {
          stream.localCandidates.push(payload);
        }
      };
      pc.onconnectionstatechange = () => {
        if (settled || stream.superseded) return;
        const state = pc.connectionState;
        if (state === "connected") {
          if (stream.graceTimer) {
            clearTimeout(stream.graceTimer);
            stream.graceTimer = null;
          }
          connectedOnce = true;
          if (stream.connected) return;
          stream.connected = true;
          lastAckAt = Date.now();
          progress({ type: "state", state: "connected", pc: stream.index });
          warnIfRemotePath(pc, stream.index, progress, warned);
          if (allConnected()) {
            clearConnectTimer();
            startStallTimer();
          }
        } else if (state === "disconnected") {
          if (!stream.connected || stream.superseded) return;
          if (!stream.graceTimer) {
            stream.graceTimer = setTimeout(() => {
              stream.graceTimer = null;
              if (settled || stream.superseded) return;
              if (pc.connectionState === "connected") return;
              failTransfer("pc-disconnected");
            }, disconnectGraceMs);
          }
        } else if (state === "failed" || state === "closed") {
          if (!streamDone()) failTransfer(`pc-${state}`);
        }
      };
      pc.ondatachannel = () => {
        // Sender is the offerer and owns the data channel; ignore unexpected ones.
      };
    };

    const channelSendText = (stream, obj) => {
      const channel = stream.channel;
      if (!channel || channel.readyState !== "open") throw new Error("asset-sync: data channel is not open");
      channel.send(JSON.stringify(obj));
    };

    const maybeFinishAfterFlush = async () => {
      if (settled) return;
      let ok = true;
      try {
        const results = await Promise.all(
          streams.map((s) => flushChannel(s.channel, () => s.closed || s.failed)),
        );
        ok = results.every(Boolean);
      } catch {
        ok = false;
      }
      if (settled) return;
      if (!streams.every((s) => s.eofSent)) return;
      if (ok) {
        // Keep the peer connections alive briefly so the peer's SCTP stack can
        // drain the final chunks + EOF; the receiver closes its side after
        // activating the pack, which closes these channels too.
        finishResolve({ done: true }, { keepPcs: true });
      } else {
        fallback("channel-closed");
      }
    };

    const restartStream = (stream, startOffset) => {
      stream.token++;
      stream.eofSent = false;
      stream.transmitted = 0;
      const token = stream.token;
      (async () => {
        let currentPack;
        try {
          currentPack = await packPromise;
        } catch (err) {
          if (!settled && token === stream.token) finishReject(err);
          return;
        }
        if (settled || stream.superseded || token !== stream.token) return;
        pack = currentPack;
        const channel = stream.channel;
        if (!channel || channel.readyState !== "open") {
          failTransfer("channel-closed");
          return;
        }
        const totalPack = currentPack.length;
        let start = startOffset;
        let range = stream.range ? { ...stream.range } : undefined;
        if (start < 0) start = 0;
        if (range) {
          if (start < range.start) start = range.start;
          if (start > range.end) start = range.end;
          range = { ...range, start };
        }
        if (start > totalPack) start = totalPack;
        if (range && range.start > totalPack) range.start = totalPack;
        if (range && range.end > totalPack) range.end = totalPack;

        const meta = makeMeta({
          totalBytes: currentPack.totalBytes,
          manifestHash: currentPack.manifestHash,
          offset: range ? range.start : start,
          range,
        });
        try {
          channelSendText(stream, meta);
        } catch {
          failTransfer("channel-closed");
          return;
        }

        const end = range ? range.end : totalPack;
        let cursor = range ? range.start : start;
        while (cursor < end) {
          if (settled || stream.superseded || token !== stream.token) return;
          while (
            channel.readyState === "open" &&
            !stream.closed &&
            !stream.failed &&
            channel.bufferedAmount > MAX_BUFFERED_AMOUNT &&
            token === stream.token &&
            !settled
          ) {
            await waitUntil(
              channel,
              "bufferedamountlow",
              () =>
                stream.closed ||
                stream.failed ||
                stream.superseded ||
                channel.readyState !== "open" ||
                channel.bufferedAmount <= BUFFERED_LOW_THRESHOLD ||
                token !== stream.token ||
                settled,
              ["close", "error"],
            );
          }
          if (settled || stream.superseded || token !== stream.token) return;
          if (channel.readyState !== "open" || stream.closed || stream.failed) {
            failTransfer("channel-closed");
            return;
          }
          const size = Math.min(chunkSizeFor(stream.pc), end - cursor);
          let chunk;
          try {
            chunk = await currentPack.read(cursor, cursor + size);
          } catch {
            failTransfer("pack-read");
            return;
          }
          if (settled || stream.superseded || token !== stream.token) return;
          if (!chunk || chunk.length === 0) {
            failTransfer("pack-read");
            return;
          }
          try {
            channel.send(chunk);
          } catch {
            failTransfer("send-error");
            return;
          }
          cursor += chunk.length;
          stream.transmitted += chunk.length;
          const sent = streams.reduce((sum, s) => sum + s.transmitted, 0);
          progress({
            type: "progress",
            direction: "send",
            bytes: sent,
            total: totalPack,
          });
          await Promise.resolve();
        }
        if (settled || stream.superseded || token !== stream.token) return;
        try {
          channelSendText(stream, { type: "EOF" });
        } catch {
          failTransfer("channel-closed");
          return;
        }
        stream.eofSent = true;
        if (allEofSent()) {
          progress({ type: "state", state: "eof" });
          maybeFinishAfterFlush();
        }
      })();
    };

    const setupSenderChannel = (stream, channel) => {
      try {
        channel.binaryType = "arraybuffer";
      } catch {
        // ignore
      }
      channel.bufferedAmountLowThreshold = BUFFERED_LOW_THRESHOLD;
      let opened = false;
      const onOpen = () => {
        if (settled || opened || stream.superseded) return;
        opened = true;
        lastAckAt = Date.now();
        progress({ type: "state", state: "ready", pc: stream.index });
        if (stream.pendingResume !== null) {
          const start = stream.pendingResume;
          stream.pendingResume = null;
          restartStream(stream, start);
        } else {
          restartStream(stream, offset);
        }
      };
      listen(channel, "open", onOpen);
      listen(channel, "message", (event) => {
        if (settled || stream.superseded) return;
        const data = event && typeof event === "object" && "data" in event ? event.data : event;
        if (typeof data !== "string") return;
        const msg = parseControlMessage(data);
        if (msg && msg.type === "ACK") {
          lastAckAt = Date.now();
          return;
        }
        if (
          msg &&
          msg.type === "RESUME" &&
          Number.isSafeInteger(msg.offset) &&
          msg.offset >= 0
        ) {
          const start = msg.offset;
          if (pack) restartStream(stream, start);
          else stream.pendingResume = start;
        }
      });
      listen(channel, "close", () => {
        if (settled || stream.superseded) {
          try {
            if (stream.pc && typeof stream.pc.close === "function") stream.pc.close();
          } catch {
            // ignore
          }
          return;
        }
        stream.closed = true;
        if (!allEofSent()) failTransfer("channel-closed");
        // If EOF was already sent, flushChannel() wakes on this close event
        // and maybeFinishAfterFlush() settles done or manual fallback.
      });
      listen(channel, "error", () => {
        if (settled || stream.superseded) return;
        stream.failed = true;
        failTransfer("channel-error");
      });
      if (channel.readyState === "open") onOpen();
    };

    const routeSignal = async (msg) => {
      if (settled) return;
      const payload = msg.payload;
      if (!payload || typeof payload !== "object") return;
      if (payload.kind === "recover") {
        failTransfer(payload.reason || "peer-stall");
        return;
      }
      const pcIndex = msg.pc ?? 1;
      const stream = streams.find((s) => s.index === pcIndex);
      if (!stream || stream.superseded) return;
      if (payload.gen !== undefined && payload.gen !== stream.gen) return;
      if (payload.kind === "answer") {
        await stream.pc.setRemoteDescription({ type: "answer", sdp: payload.sdp });
        flushRemoteCandidates(stream);
      } else if (payload.kind === "candidate") {
        if (stream.pc.remoteDescription) await addRemoteCandidate(stream, payload.candidate);
        else stream.remoteCandidates.push(payload.candidate);
      }
    };

    unsub = ws.onMessage((msg) => {
      if (settled || !msg || typeof msg !== "object") return;
      if (msg.type === "CLOSE") {
        if (!wsClosedByUs) fallback("ws-closed");
        return;
      }
      if (msg.type === "PEER_JOINED") {
        peerKnown = true;
        if (timerPhase === "peer") clearConnectTimer();
        if (peerResolve) {
          const r = peerResolve;
          peerResolve = null;
          r();
        }
        return;
      }
      if (msg.type === "SIGNAL") {
        signalChain = signalChain
          .then(() => routeSignal(msg))
          .catch(() => {
            if (!settled) failTransfer("signal-error");
          });
      }
    });

    packPromise = collectPack(root, { signal: opts.signal, shouldAbort: () => settled });
    packPromise.catch(() => {});
    abortUnsub = onAbort(opts.signal, () => {
      if (settled) return;
      fallback("cancelled", { cancelled: true });
    });

    const startOffers = async () => {
      if (settled) return;
      let currentPack;
      try {
        currentPack = await packPromise;
      } catch (err) {
        if (!settled) finishReject(err);
        return;
      }
      if (settled) return;
      pack = currentPack;
      streams = [];
      const gen = ++genSeq;
      // The pack is ready: connection setup starts now, so arm the
      // no-peer/connect deadline here (not while collectPack/exportPack runs).
      armConnectTimer("connect");
      const totalBytes = currentPack.length;
      const ranges = parallel > 1 ? splitRanges(totalBytes, parallel) : null;

      try {
        for (let i = 1; i <= parallel; i++) {
          if (settled) return;
          const stream = {
            index: i,
            count: parallel,
            gen,
            range: ranges ? { ...ranges[i - 1] } : undefined,
            pc: null,
            channel: null,
            token: 0,
            transmitted: 0,
            eofSent: false,
            connected: false,
            localCandidates: [],
            remoteCandidates: [],
            allowLocalCandidates: false,
            pendingResume: null,
            closed: false,
            failed: false,
            superseded: false,
            graceTimer: null,
          };
          streams.push(stream);
          const pc = new RTC({ iceServers: STUN_SERVERS });
          stream.pc = pc;
          wirePc(stream);
          const channel = pc.createDataChannel(DATA_CHANNEL_LABEL, { ordered: true });
          stream.channel = channel;
          setupSenderChannel(stream, channel);
        }

        for (const stream of streams) {
          if (settled) return;
          const offer = await stream.pc.createOffer();
          if (settled) return;
          await stream.pc.setLocalDescription(offer);
          if (settled) return;
          const desc = stream.pc.localDescription ?? offer;
          sendSignal(stream, { kind: "offer", sdp: desc.sdp, count: parallel });
          if (settled) return;
          flushLocalCandidates(stream);
        }

        // Local candidates emitted during setLocalDescription are flushed above;
        // make sure any that were queued before the offer signal go out now.
        for (const stream of streams) {
          if (settled) return;
          if (!stream.allowLocalCandidates) flushLocalCandidates(stream);
        }
      } catch {
        if (!settled) failTransfer("offer-error");
      }
    };

    // Wait for a peer before building the connection so the offer can be
    // signaled without a no_peer error. The pack export runs concurrently.
    (async () => {
      if (!peerKnown) {
        await Promise.race([peerWait, fallbackSignal]);
        if (settled) return;
        // Fallback can also happen via CLOSE while waiting.
        if (!peerKnown) {
          if (ws.hasPeer && ws.hasPeer()) peerKnown = true;
          else return;
        }
      }
      if (settled) return;
      if (timerPhase === "peer") clearConnectTimer();
      progress({ type: "state", state: "connecting" });
      await startOffers();
    })();

  });
}

async function flushChannel(channel, isStopped = () => false) {
  if (!channel) return true;
  while (channel.readyState === "open" && channel.bufferedAmount > 0 && !isStopped()) {
    channel.bufferedAmountLowThreshold = 0;
    await waitUntil(
      channel,
      "bufferedamountlow",
      () =>
        channel.readyState !== "open" ||
        channel.bufferedAmount <= 0 ||
        isStopped(),
      ["close", "error"],
    );
  }
  if (isStopped() && channel.bufferedAmount > 0) return false;
  return channel.readyState === "open" || channel.bufferedAmount <= 0;
}

// ---------------------------------------------------------------------------
// Receiver
// ---------------------------------------------------------------------------

async function toChunkBytes(data) {
  if (data instanceof ArrayBuffer) {
    const copy = new Uint8Array(data.byteLength);
    copy.set(new Uint8Array(data));
    return copy;
  }
  if (ArrayBuffer.isView(data)) {
    const copy = new Uint8Array(data.byteLength);
    copy.set(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
    return copy;
  }
  if (typeof Blob !== "undefined" && data instanceof Blob) {
    return new Uint8Array(await data.arrayBuffer());
  }
  throw new TypeError("asset-sync: unsupported binary chunk data");
}

function feedStage(stage, bytes) {
  const length = bytes.byteLength;
  if (length === 0) return Promise.resolve(0);
  let owned = bytes;
  if (bytes.byteOffset !== 0 || bytes.byteLength !== bytes.buffer.byteLength) {
    owned = bytes.slice();
  }
  stage.worker.postMessage({ type: "import-chunk", data: owned.buffer }, [owned.buffer]);
  // The pack worker has no per-chunk ack; yield a microtask so the worker's
  // message loop and progress events get a chance to run between chunks.
  return Promise.resolve().then(() => length);
}

async function drainPending(stage) {
  for (;;) {
    if (stage.pending.size === 0) return;
    for (const [offset, chunk] of stage.pending) {
      if (offset + chunk.length <= stage.nextOffset) stage.pending.delete(offset);
    }
    if (!stage.pending.has(stage.nextOffset)) return;
    const chunk = stage.pending.get(stage.nextOffset);
    stage.pending.delete(stage.nextOffset);
    const fed = await feedStage(stage, chunk);
    stage.nextOffset += fed;
  }
}

async function acceptChunk(stage, offset, bytes) {
  let chunk = bytes;
  let abs = offset;
  let end = abs + chunk.length;
  if (end <= stage.nextOffset) return;
  if (abs < stage.nextOffset) {
    const skip = stage.nextOffset - abs;
    chunk = chunk.subarray(skip);
    abs = stage.nextOffset;
  }
  if (abs > stage.nextOffset) {
    if (!stage.pending.has(abs)) stage.pending.set(abs, chunk);
    return;
  }
  const fed = await feedStage(stage, chunk);
  stage.nextOffset += fed;
  await drainPending(stage);
}

/**
 * Receive an asset pack over WebRTC and import it into OPFS via the pack worker.
 * @param {object} opts
 * @param {ReturnType<typeof connectSignaling>} opts.ws
 * @param {string} opts.roomId
 * @param {FileSystemDirectoryHandle} opts.root
 * @param {(event: object) => void} [opts.onProgress]
 * @param {(opts?: {root?: any}) => any} [opts.workerFactory]
 * @param {Map} [opts.staging]
 * @param {number} [opts.timeoutMs]
 * @param {boolean} [opts.waitForRetry] keep listening after an initial connect failure
 * @param {number} [opts.recoveryBudgetMs] mid-transfer auto-recovery budget (default 60000)
 * @param {any} [opts.RTCPeerConnection]
 */
export function receiveAssets(opts = {}) {
  const {
    ws,
    roomId,
    root,
    onProgress,
    workerFactory,
    timeoutMs = CONNECT_TIMEOUT_MS,
    joined = false,
    waitForRetry = false,
    recoveryBudgetMs = RECOVERY_BUDGET_MS,
    disconnectGraceMs = DISCONNECT_GRACE_MS,
  } = opts;
  const RTC = opts.RTCPeerConnection ?? globalThis.RTCPeerConnection;
  const store = opts.staging ?? defaultStagingStore;
  const progress = normalizeProgress(onProgress);

  return new Promise((resolve, reject) => {
    if (!ws || typeof ws.onMessage !== "function" || typeof ws.joinRoom !== "function") {
      throw new TypeError("receiveAssets: ws must be a signaling client");
    }
    if (!root || typeof root.getDirectoryHandle !== "function") {
      throw new TypeError("receiveAssets: root must be an OPFS directory handle");
    }
    if (typeof RTC !== "function") throw new Error("receiveAssets: RTCPeerConnection is unavailable");
    if (typeof roomId !== "string" || roomId.length === 0) {
      throw new TypeError("receiveAssets: roomId is required");
    }
    if (workerFactory != null && typeof workerFactory !== "function") {
      throw new TypeError("receiveAssets: workerFactory must be a function");
    }

    let settled = false;
    let timerId = null;
    let unsub = () => {};
    let abortUnsub = () => {};
    let wsClosedByUs = false;
    const pcs = new Map(); // pc index -> rec
    let expectedCount = 0;
    let connectedCount = 0;
    let earlyRemoteCandidates = new Map();
    const warned = new WeakSet();
    let stage = null;
    let queue = Promise.resolve();
    let signalChain = Promise.resolve();
    let attemptGen = null;
    let connectedOnce = false;
    let retriedAttempt = false;
    let recoveryStartedAt = null;
    let recoveryDeadlineTimer = null;
    let silenceTimer = null;
    let lastChunkAt = 0;
    let lastAckAt = 0;
    let lastAckOffset = -1;

    const stopTimers = () => {
      if (timerId !== null) {
        clearTimeout(timerId);
        timerId = null;
      }
      if (recoveryDeadlineTimer !== null) {
        clearTimeout(recoveryDeadlineTimer);
        recoveryDeadlineTimer = null;
      }
      if (silenceTimer !== null) {
        clearInterval(silenceTimer);
        silenceTimer = null;
      }
    };

    const cleanup = () => {
      stopTimers();
      try {
        unsub();
      } catch {
        // ignore
      }
      try {
        abortUnsub();
      } catch {
        // ignore
      }
      for (const rec of pcs.values()) {
        if (rec.graceTimer) clearTimeout(rec.graceTimer);
        try {
          if (rec.pc && typeof rec.pc.close === "function") rec.pc.close();
        } catch {
          // ignore
        }
      }
      if (!wsClosedByUs) {
        wsClosedByUs = true;
        closeWs(ws);
      }
    };

    const settleSuccess = (manifestHash) => {
      if (settled) return;
      settled = true;
      if (stage) {
        disposeStage(stage, store, false);
        stage = null;
      }
      cleanup();
      resolve({ manifestHash });
    };

    const settleFallback = (reason) => {
      if (settled) return;
      settled = true;
      // Keep the unactivated staging generation + worker alive for resume.
      if (stage && stage.handlers === handlers) stage.handlers = null;
      progress({ type: "fallback", reason });
      cleanup();
      resolve({ manifestHash: null, fallback: "manual" });
    };

    const settleReject = (error) => {
      if (settled) return;
      settled = true;
      if (stage) {
        disposeStage(stage, store, true);
        stage = null;
      }
      cleanup();
      reject(error);
    };

    const settleCancelled = (reason = "cancelled") => {
      if (settled) return;
      settled = true;
      // Cancellation is terminal: cancel the worker import so its unactivated
      // staging generation is removed (old active pointer stays intact).
      if (stage) {
        disposeStage(stage, store, true);
        stage = null;
      }
      progress({ type: "fallback", reason });
      cleanup();
      resolve({ manifestHash: null, fallback: "manual", cancelled: true });
    };

    const clearConnectTimer = () => {
      if (timerId !== null) {
        clearTimeout(timerId);
        timerId = null;
      }
    };

    const closeAttempt = () => {
      for (const rec of pcs.values()) {
        rec.superseded = true;
        if (rec.graceTimer) {
          clearTimeout(rec.graceTimer);
          rec.graceTimer = null;
        }
        try {
          if (rec.pc && typeof rec.pc.close === "function") rec.pc.close();
        } catch {
          // ignore
        }
      }
      pcs.clear();
      expectedCount = 0;
      connectedCount = 0;
      earlyRemoteCandidates = new Map();
      if (timerId !== null) {
        clearTimeout(timerId);
        timerId = null;
      }
      if (silenceTimer !== null) {
        clearInterval(silenceTimer);
        silenceTimer = null;
      }
    };

    const handleConnectionFailure = (reason) => {
      if (settled) return;
      if (stage && stage.importEnded) {
        closeAttempt();
        return;
      }
      const hadProgress = connectedOnce || Boolean(stage && stage.nextOffset > 0);
      closeAttempt();
      if (hadProgress) {
        if (!waitForRetry) {
          settleFallback(reason);
          return;
        }
        const now = Date.now();
        if (recoveryStartedAt === null) recoveryStartedAt = now;
        if (now - recoveryStartedAt > recoveryBudgetMs) {
          settleFallback(reason);
          return;
        }
        progress({ type: "state", state: "reconnecting", reason });
        if (recoveryDeadlineTimer === null) {
          const remaining = Math.max(0, recoveryBudgetMs - (now - recoveryStartedAt));
          recoveryDeadlineTimer = setTimeout(() => {
            recoveryDeadlineTimer = null;
            if (!settled) settleFallback("recovery-timeout");
          }, remaining);
        }
        return;
      }
      if (recoveryDeadlineTimer !== null) {
        clearTimeout(recoveryDeadlineTimer);
        recoveryDeadlineTimer = null;
      }
      if (waitForRetry && !retriedAttempt) {
        progress({ type: "state", state: "awaiting-retry", reason });
        return;
      }
      settleFallback(reason);
    };

    const startSilenceTimer = () => {
      if (silenceTimer !== null) return;
      const tick = Math.max(10, Math.min(1000, Math.floor(STALL_TIMEOUT_MS / 3)));
      silenceTimer = setInterval(() => {
        if (settled || (stage && stage.importEnded)) return;
        if (Date.now() - lastChunkAt <= STALL_TIMEOUT_MS) return;
        lastChunkAt = Date.now();
        const rec = [...pcs.values()].find((r) => r.channel && r.channel.readyState === "open");
        if (!rec) return;
        try {
          ws.signal({ kind: "recover", reason: "peer-stall" }, rec.pcTag);
        } catch {
          // signaling reconnect will retry; the recovery timer bounds waiting
        }
      }, tick);
      if (typeof silenceTimer.unref === "function") silenceTimer.unref();
    };

    const maybeConnectedEnough = () => {
      if (settled) return;
      if (
        expectedCount > 0 &&
        pcs.size >= expectedCount &&
        connectedCount >= expectedCount
      ) {
        clearConnectTimer();
        if (recoveryDeadlineTimer !== null) {
          clearTimeout(recoveryDeadlineTimer);
          recoveryDeadlineTimer = null;
        }
      }
    };

    // The receiver's connect deadline starts when the sender actually starts
    // connection setup (first offer arrives), not while the sender is still
    // exporting a large pack.
    const armConnectTimer = () => {
      if (settled || timerId !== null) return;
      timerId = setTimeout(() => {
        timerId = null;
        if (settled) return;
        const ready =
          expectedCount > 0 && pcs.size >= expectedCount && connectedCount >= expectedCount;
        if (!ready) handleConnectionFailure("timeout");
      }, timeoutMs);
    };

    const handlers = {
      onProgress(msg) {
        if (settled) return;
        progress({
          type: "progress",
          direction: "receive",
          bytes: msg.bytes,
          total: msg.total,
        });
      },
      onPackDone(hash) {
        if (settled) return;
        if (stage && hash !== stage.manifestHash) {
          settleReject(new Error("asset-sync: manifest hash mismatch from import worker"));
          return;
        }
        progress({ type: "state", state: "done", manifestHash: hash });
        settleSuccess(hash);
      },
      onWorkerError(message) {
        if (settled) return;
        settleReject(new Error(`asset-sync: import failed: ${message}`));
      },
    };

    const enqueue = (task) => {
      queue = queue
        .then(async () => {
          if (settled) return;
          await task();
        })
        .catch((err) => {
          if (!settled) settleReject(err);
        });
    };

    const workerDispatch = (st, event) => {
      const msg = workerMessageData(event);
      if (!st || !msg || typeof msg !== "object") return;
      const h = st.handlers;
      if (!h) return;
      if (msg.type === "progress") h.onProgress(msg);
      else if (msg.type === "pack-done") h.onPackDone(msg.manifestHash);
      else if (msg.type === "error") h.onWorkerError(msg.message);
    };

    const attachWorker = (st, worker) => {
      st.worker = worker;
      listen(worker, "message", (event) => workerDispatch(st, event));
    };

    const createStage = (meta) => {
      const worker = workerFactory ? workerFactory({ root }) : defaultWorkerFactory();
      if (!worker || typeof worker.postMessage !== "function") {
        throw new Error("asset-sync: workerFactory must return a Worker-like object");
      }
      const st = {
        key: meta.manifestHash,
        root,
        worker: null,
        manifestHash: meta.manifestHash,
        version: meta.version,
        totalBytes: meta.totalBytes,
        nextOffset: 0,
        pending: new Map(),
        streams: new Map(),
        ranges: new Map(),
        eofReceived: new Set(),
        handlers: handlers,
        disposed: false,
        importEnded: false,
        resumeRequested: false,
      };
      attachWorker(st, worker);
      try {
        worker.postMessage({ type: "import-begin", totalBytes: meta.totalBytes });
      } catch (err) {
        disposeStage(st, store, true);
        throw new Error(`asset-sync: failed to start import worker: ${err?.message ?? err}`);
      }
      store.set(st.key, st);
      return st;
    };

    const ensureStage = (meta) => {
      if (stage) {
        if (
          meta.manifestHash !== stage.manifestHash ||
          meta.version !== stage.version ||
          meta.totalBytes !== stage.totalBytes
        ) {
          throw new Error("asset-sync: inconsistent META across streams");
        }
        return stage;
      }
      const existing = store.get(meta.manifestHash);
      if (
        existing &&
        !existing.disposed &&
        existing.worker &&
        existing.root === root &&
        existing.manifestHash === meta.manifestHash &&
        existing.version === meta.version &&
        existing.totalBytes === meta.totalBytes
      ) {
        stage = existing;
        // Fresh connection attempt: reset per-attempt stream tracking but keep
        // nextOffset, pending chunks and the live worker/staging generation.
        stage.streams.clear();
        stage.ranges.clear();
        stage.eofReceived.clear();
        stage.importEnded = false;
        stage.resumeRequested = false;
        stage.handlers = handlers;
        return stage;
      }
      if (existing) disposeStage(existing, store, true);
      stage = createStage(meta);
      return stage;
    };

    const handleMeta = (rec, rawMeta) => {
      const meta = validateMeta(rawMeta);
      if (rec.metaHash && rec.metaHash !== meta.manifestHash) {
        throw new Error("asset-sync: manifestHash changed mid-transfer");
      }
      rec.metaHash = meta.manifestHash;
      const st = ensureStage(meta);
      progress({
        type: "meta",
        version: meta.version,
        totalBytes: meta.totalBytes,
        manifestHash: meta.manifestHash,
        offset: meta.offset,
        ...(meta.range ? { range: { ...meta.range } } : {}),
      });

      const range = meta.range
        ? {
            index: meta.range.index,
            count: meta.range.count,
            start: meta.range.start,
            end: meta.range.end,
          }
        : null;
      if (range) st.ranges.set(rec.index, range);
      else st.ranges.delete(rec.index);
      st.eofReceived.delete(rec.index);
      rec.stream = {
        baseOffset: meta.offset,
        consumed: 0,
        range,
        eof: false,
      };

      // Resume: if our staging already holds a contiguous prefix past this
      // stream's start, ask the sender to resume from the last boundary.
      if (!st.resumeRequested && st.nextOffset > 0 && rec.channel && rec.channel.readyState === "open") {
        const boundary = st.nextOffset;
        let wantsResume = false;
        if (range) {
          wantsResume = range.start < boundary && boundary < range.end;
        } else {
          wantsResume = meta.offset < boundary;
        }
        if (wantsResume) {
          st.resumeRequested = true;
          try {
            rec.channel.send(JSON.stringify({ type: "RESUME", offset: boundary }));
          } catch {
            // channel closed; the close handler will fall back
          }
        }
      }
      return st;
    };

    const maybeSendAck = (rec) => {
      if (!rec || !rec.channel || rec.channel.readyState !== "open" || !stage) return;
      const offset = stage.nextOffset;
      if (offset === lastAckOffset) return;
      const now = Date.now();
      if (lastAckOffset >= 0 && now - lastAckAt < ACK_INTERVAL_MS && offset - lastAckOffset < 262144) {
        return;
      }
      lastAckAt = now;
      lastAckOffset = offset;
      try {
        rec.channel.send(JSON.stringify({ type: "ACK", offset }));
      } catch {
        // channel closed; the close handler starts recovery
      }
    };

    const handleBinary = async (rec, data) => {
      if (!rec.stream) throw new Error("asset-sync: binary chunk before META");
      const bytes = await toChunkBytes(data);
      if (bytes.length === 0) return;
      lastChunkAt = Date.now();
      const absOffset = rec.stream.baseOffset + rec.stream.consumed;
      rec.stream.consumed += bytes.length;
      if (!stage) throw new Error("asset-sync: chunk received without staging import");
      await acceptChunk(stage, absOffset, bytes);
      maybeSendAck(rec);
    };

    const handleEof = async (rec) => {
      if (!rec.stream) throw new Error("asset-sync: EOF before META");
      if (rec.stream.eof) return;
      rec.stream.eof = true;
      if (!stage) throw new Error("asset-sync: EOF without staging import");
      stage.eofReceived.add(rec.index);
      await checkComplete();
      maybeSendAck(rec);
    };

    const checkComplete = async () => {
      if (!stage || stage.importEnded) return;
      const ranges = [...stage.ranges.values()];
      if (ranges.length > 0) {
        const count = ranges[0].count;
        if (ranges.some((r) => r.count !== count)) {
          throw new Error("asset-sync: inconsistent parallel range count");
        }
        let eofRanges = 0;
        for (const key of stage.ranges.keys()) {
          if (stage.eofReceived.has(key)) eofRanges++;
        }
        if (eofRanges < count) return;
        const totalPack = Math.max(...ranges.map((r) => r.end));
        if (stage.nextOffset !== totalPack) {
          throw new Error(
            `asset-sync: incomplete parallel transfer (${stage.nextOffset}/${totalPack} bytes)`,
          );
        }
      } else {
        const need = Math.max(1, expectedCount);
        if (stage.eofReceived.size < need) return;
      }
      stage.importEnded = true;
      try {
        stage.worker.postMessage({ type: "import-end" });
      } catch (err) {
        throw new Error(`asset-sync: failed to finish import worker: ${err?.message ?? err}`);
      }
    };

    const handleText = async (rec, text) => {
      const msg = parseControlMessage(text);
      if (!msg) return;
      if (msg.type === "META") {
        handleMeta(rec, msg);
      } else if (msg.type === "EOF") {
        await handleEof(rec);
      }
    };

    const setupReceiverChannel = (rec, channel) => {
      rec.channel = channel;
      try {
        channel.binaryType = "arraybuffer";
      } catch {
        // ignore
      }
      listen(channel, "message", (event) => {
        if (settled || rec.superseded) return;
        const data = event && typeof event === "object" && "data" in event ? event.data : event;
        if (typeof data === "string") {
          enqueue(() => handleText(rec, data));
        } else {
          enqueue(() => handleBinary(rec, data));
        }
      });
      listen(channel, "close", () => {
        enqueue(() => {
          if (settled || rec.superseded) return;
          if (stage && stage.importEnded) return;
          handleConnectionFailure("channel-closed");
        });
      });
      listen(channel, "error", () => {
        enqueue(() => {
          if (settled || rec.superseded) return;
          if (stage && stage.importEnded) return;
          handleConnectionFailure("channel-error");
        });
      });
    };

    const wireReceiverPc = (rec) => {
      const { pc, index } = rec;
      pc.onicecandidate = (event) => {
        if (settled || rec.superseded) return;
        const candidate = event && event.candidate;
        if (!candidate) return;
        const payload = { kind: "candidate", candidate: serializeCandidate(candidate) };
        if (rec.allowLocalCandidates) {
          sendReceiverSignal(rec, payload);
        } else {
          rec.localCandidates.push(payload);
        }
      };
      pc.onconnectionstatechange = () => {
        if (settled || rec.superseded) return;
        const state = pc.connectionState;
        if (state === "connected") {
          if (rec.graceTimer) {
            clearTimeout(rec.graceTimer);
            rec.graceTimer = null;
          }
          connectedOnce = true;
          lastChunkAt = Date.now();
          if (rec.connected) return;
          rec.connected = true;
          connectedCount++;
          progress({ type: "state", state: "connected", pc: index });
          warnIfRemotePath(pc, index, progress, warned);
          maybeConnectedEnough();
          startSilenceTimer();
        } else if (state === "disconnected") {
          if (!rec.connected || rec.superseded) return;
          if (!rec.graceTimer) {
            rec.graceTimer = setTimeout(() => {
              rec.graceTimer = null;
              if (settled || rec.superseded) return;
              if (pc.connectionState === "connected") return;
              handleConnectionFailure("pc-disconnected");
            }, disconnectGraceMs);
          }
        } else if (state === "failed" || state === "closed") {
          if (!(stage && stage.importEnded)) handleConnectionFailure(`pc-${state}`);
        }
      };
      pc.ondatachannel = (event) => {
        if (settled || rec.superseded) return;
        const channel = event && event.channel;
        if (!channel) return;
        setupReceiverChannel(rec, channel);
      };
    };

    const sendReceiverSignal = (rec, payload) => {
      if (settled || wsClosedByUs || rec.superseded) return;
      try {
        ws.signal({ ...payload, gen: rec.gen }, rec.pcTag);
      } catch {
        if (!settled) settleFallback("signal-error");
      }
    };

    const flushReceiverLocalCandidates = (rec) => {
      rec.allowLocalCandidates = true;
      const queued = rec.localCandidates.splice(0);
      for (const payload of queued) sendReceiverSignal(rec, payload);
    };

    const addRemoteCandidate = async (rec, candidate) => {
      try {
        await rec.pc.addIceCandidate(candidate);
      } catch {
        // ignore stray candidates
      }
    };

    const flushReceiverRemoteCandidates = (rec) => {
      const queued = rec.remoteCandidates.splice(0);
      for (const candidate of queued) addRemoteCandidate(rec, candidate);
    };

    const handleOffer = async (payload, msg) => {
      if (settled) return;
      const index = msg.pc ?? 1;
      const gen = payload.gen ?? 1;
      if (attemptGen === null) {
        attemptGen = gen;
      } else if (gen !== attemptGen) {
        const hadAttempt = pcs.size > 0;
        closeAttempt();
        attemptGen = gen;
        retriedAttempt = true;
        if (stage) {
          stage.streams.clear();
          stage.ranges.clear();
          stage.eofReceived.clear();
          stage.importEnded = false;
          stage.resumeRequested = false;
          stage.handlers = handlers;
        }
        lastAckOffset = -1;
        if (!hadAttempt) {
          // A new generation after awaiting a retry.
        }
      }
      if (pcs.has(index)) return;
      armConnectTimer();
      if (payload.count !== undefined) {
        if (!Number.isInteger(payload.count) || payload.count < 1 || payload.count > 8) {
          throw new Error("asset-sync: invalid offer count");
        }
        expectedCount = Math.max(expectedCount, payload.count);
      } else {
        expectedCount = Math.max(expectedCount, index);
      }
      const pc = new RTC({ iceServers: STUN_SERVERS });
      const rec = {
        index,
        gen,
        pc,
        pcTag: msg.pc,
        channel: null,
        connected: false,
        superseded: false,
        graceTimer: null,
        stream: null,
        metaHash: null,
        localCandidates: [],
        remoteCandidates: [],
        allowLocalCandidates: false,
      };
      pcs.set(index, rec);
      wireReceiverPc(rec);
      const earlyKey = `${index}:${gen}`;
      const early = earlyRemoteCandidates.get(earlyKey);
      if (early) {
        rec.remoteCandidates.push(...early);
        earlyRemoteCandidates.delete(earlyKey);
      }
      await pc.setRemoteDescription({ type: "offer", sdp: payload.sdp });
      if (settled || rec.superseded) return;
      flushReceiverRemoteCandidates(rec);
      const answer = await pc.createAnswer();
      if (settled || rec.superseded) return;
      await pc.setLocalDescription(answer);
      if (settled || rec.superseded) return;
      const desc = pc.localDescription ?? answer;
      sendReceiverSignal(rec, { kind: "answer", sdp: desc.sdp });
      flushReceiverLocalCandidates(rec);
    };

    const handleSignal = async (msg) => {
      if (settled) return;
      const payload = msg.payload;
      if (!payload || typeof payload !== "object") return;
      const pcIndex = msg.pc ?? 1;
      if (payload.kind === "offer") {
        await handleOffer(payload, msg);
        return;
      }
      if (payload.kind === "candidate") {
        const gen = payload.gen ?? 1;
        const rec = pcs.get(pcIndex);
        if (rec) {
          if (rec.gen !== gen) return;
          if (rec.pc.remoteDescription) await addRemoteCandidate(rec, payload.candidate);
          else rec.remoteCandidates.push(payload.candidate);
          return;
        }
        const earlyKey = `${pcIndex}:${gen}`;
        let list = earlyRemoteCandidates.get(earlyKey);
        if (!list) {
          list = [];
          earlyRemoteCandidates.set(earlyKey, list);
        }
        list.push(payload.candidate);
      }
    };

    unsub = ws.onMessage((msg) => {
      if (settled || !msg || typeof msg !== "object") return;
      if (msg.type === "CLOSE") {
        if (!wsClosedByUs) settleFallback("ws-closed");
        return;
      }
      if (msg.type === "SIGNAL") {
        signalChain = signalChain
          .then(() => handleSignal(msg))
          .catch(() => {
            if (!settled) settleFallback("signal-error");
          });
      }
    });

    abortUnsub = onAbort(opts.signal, () => {
      if (!settled) settleCancelled("cancelled");
    });

    (async () => {
      try {
        if (settled) return;
        const alreadyJoined =
          joined === true || (typeof ws.hasPeer === "function" && ws.hasPeer());
        if (!alreadyJoined) await ws.joinRoom(roomId);
      } catch (err) {
        if (!settled) settleReject(err);
      }
    })();
  });
}
