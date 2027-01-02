// Native /ws-game WebSocket transport: first-frame auth, gzip >4KiB with 0x01 prefix and 1 MiB cap,
// exponential backoff reconnect, reqId retry buffer and server push dispatch.
import { WS_PROTO_VERSION, WS_GZIP_PREFIX, WS_MAX_DECOMPRESSED_BYTES, WS_MAX_FRAME_BYTES } from "./ws-game-protocol.js";
const GZIP_ABOVE = 4 * 1024;
const MAX_RETRY_BUFFER = 32;
export async function encodeFrame(message, { gzip = typeof CompressionStream === "function" } = {}) {
  const bytes = new TextEncoder().encode(JSON.stringify(message));
  if (bytes.length <= GZIP_ABOVE || !gzip) return bytes;
  try {
    const cs = new CompressionStream("gzip");
    const stream = new Blob([bytes]).stream().pipeThrough(cs);
    const zipped = new Uint8Array(await new Response(stream).arrayBuffer());
    const out = new Uint8Array(zipped.length + 1);
    out[0] = WS_GZIP_PREFIX;
    out.set(zipped, 1);
    return out;
  } catch (err) {
    if (bytes.length <= WS_MAX_FRAME_BYTES) return bytes;
    throw err;
  }
}
export async function decodeFrameBytes(data, cap = WS_MAX_DECOMPRESSED_BYTES) {
  let bytes;
  if (data instanceof Uint8Array) bytes = data;
  else if (data instanceof ArrayBuffer) bytes = new Uint8Array(data);
  else if (typeof Blob !== "undefined" && data instanceof Blob) bytes = new Uint8Array(await data.arrayBuffer());
  else bytes = new TextEncoder().encode(String(data));
  if (bytes.length > cap) throw Object.assign(new Error("frame_too_large"), { code: "frame_too_large" });
  if (bytes[0] !== WS_GZIP_PREFIX) return JSON.parse(new TextDecoder().decode(bytes));
  if (typeof DecompressionStream !== "function") throw Object.assign(new Error("gzip_unsupported"), { code: "gzip_unsupported" });
  const ds = new DecompressionStream("gzip");
  const writer = ds.writable.getWriter();
  writer.write(bytes.slice(1)).catch(() => {});
  writer.close().catch(() => {});
  const reader = ds.readable.getReader();
  const chunks = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > cap) { try { await reader.cancel(); } catch {} throw Object.assign(new Error("decompressed_too_large"), { code: "decompressed_too_large", limit: cap }); }
    chunks.push(value);
  }
  const all = new Uint8Array(total); let at = 0;
  for (const c of chunks) { all.set(c, at); at += c.byteLength; }
  return JSON.parse(new TextDecoder().decode(all));
}
export function createWsTransport({ wsUrl, getAuth, onPush = () => {}, WebSocket: WebSocketImpl, schedule = (fn, ms) => setTimeout(fn, ms), clearSchedule = (id) => clearTimeout(id), maxBackoffMs = 30_000, window: win = globalThis.window, document: doc = globalThis.document } = {}) {
  const Ctor = WebSocketImpl ?? globalThis.WebSocket;
  if (typeof Ctor !== "function") throw new Error("ws_transport: WebSocket is not available");
  const pending = new Map();
  const retry = new Map();
  let ws = null, closed = false, authed = false, backoff = 500, reconnectTimer = null, authWaiters = [], connectPromise = null;
  function hiddenWithoutKeepAlive() {
    let hidden = false;
    try { hidden = Boolean(doc?.hidden); } catch { hidden = false; }
    if (!hidden) return false;
    let keepAlive = false;
    try { keepAlive = Boolean(globalThis.__d2sKeepAlive); } catch { keepAlive = false; }
    return !keepAlive;
  }
  function resetBackoffAndReconnect() {
    backoff = 500;
    if (closed) return;
    if (ws && ws.readyState === 1 && authed) return;
    if (reconnectTimer !== null) {
      clearSchedule(reconnectTimer);
      reconnectTimer = null;
    }
    connect().catch(() => {});
  }
  const onOnline = () => { resetBackoffAndReconnect(); };
  const onVisibilityChange = () => {
    let hidden = false;
    try { hidden = Boolean(doc?.hidden); } catch { hidden = false; }
    if (!hidden) resetBackoffAndReconnect();
  };
  try {
    if (win && typeof win.addEventListener === "function") win.addEventListener("online", onOnline);
  } catch {}
  try {
    if (doc && typeof doc.addEventListener === "function") doc.addEventListener("visibilitychange", onVisibilityChange);
  } catch {}
  function detachConnectivityListeners() {
    try {
      if (win && typeof win.removeEventListener === "function") win.removeEventListener("online", onOnline);
    } catch {}
    try {
      if (doc && typeof doc.removeEventListener === "function") doc.removeEventListener("visibilitychange", onVisibilityChange);
    } catch {}
  }
  function wsNotOpenError() {
    return Object.assign(new Error("ws_not_open"), { code: "ws_not_open" });
  }
  function wsClosedError() {
    return Object.assign(new Error("ws_closed"), { code: "ws_closed" });
  }
  function sendRaw(message) {
    if (!ws || ws.readyState !== 1) return Promise.reject(wsNotOpenError());
    const wsRef = ws;
    // Small frames go out synchronously so a pagehide/visibility keepalive reaches the socket before teardown.
    try {
      const text = JSON.stringify(message);
      if (typeof text === "string") {
        const bytes = new TextEncoder().encode(text);
        if (bytes.length <= GZIP_ABOVE) {
          try {
            ws.send(bytes);
            return Promise.resolve(bytes.length);
          } catch {
            return Promise.reject(wsNotOpenError());
          }
        }
      }
    } catch (err) {
      if (err?.code === "ws_not_open") return Promise.reject(err);
      /* fall back to the async encoder */
    }
    return encodeFrame(message).then((bytes) => {
      if (ws !== wsRef || ws.readyState !== 1) throw wsNotOpenError();
      try {
        ws.send(bytes);
      } catch {
        throw wsNotOpenError();
      }
      return bytes.length;
    });
  }
  function sendNow(message) {
    if (!ws || ws.readyState !== 1) return false;
    try {
      const out = setReqId(message);
      const bytes = new TextEncoder().encode(JSON.stringify(out));
      if (bytes.length > WS_MAX_FRAME_BYTES) return false;
      ws.send(bytes);
      noteRetry(out);
      return true;
    } catch { return false; }
  }
  function setReqId(msg, reqId) {
    const out = { v: WS_PROTO_VERSION, ...msg };
    if (reqId !== undefined || (out.type !== "auth" && out.type !== "worker_ready")) out.reqId = reqId ?? (out.reqId ?? `r${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`);
    return out;
  }
  function noteRetry(message) {
    if (message.reqId) {
      retry.set(message.reqId, message);
      while (retry.size > MAX_RETRY_BUFFER) retry.delete(retry.keys().next().value);
    }
  }
  function resolveWaiter(msg) {
    if (msg.reqId && pending.has(msg.reqId)) {
      const p = pending.get(msg.reqId);
      pending.delete(msg.reqId); retry.delete(msg.reqId);
      if (msg.type === "error") {
        const err = new Error(msg.code || "ws_error");
        err.code = msg.code; err.retryAfter = msg.retryAfter; p.reject(err);
      } else p.resolve(msg);
      return true;
    }
    return false;
  }
  async function handleMessage(event) {
    const data = event && typeof event === "object" && "data" in event ? event.data : event;
    let msg;
    try { msg = await decodeFrameBytes(data); }
    catch (err) {
      const failure = Object.assign(new Error(err?.code || "bad_frame"), { code: err?.code || "bad_frame" });
      for (const p of pending.values()) p.reject(failure);
      pending.clear();
      try { ws?.close(1009, "frame_too_large"); } catch {}
      return;
    }
    if (!msg || typeof msg !== "object") return;
    if (msg.type === "auth_ok") {
      authed = true; backoff = 500;
      const waiters = authWaiters; authWaiters = [];
      for (const w of waiters) w.resolve(msg);
      for (const m of retry.values()) void sendRaw(m).catch(() => {});
      onPush(msg);
      return;
    }
    if (resolveWaiter(msg)) return;
    onPush(msg);
  }
  function connect() {
    if (closed) return Promise.reject(wsClosedError());
    if (ws && ws.readyState === 1 && authed) return Promise.resolve();
    if (connectPromise) return connectPromise;
    connectPromise = new Promise((resolve, reject) => {
      let authResolved = false;
      const authTimer = schedule(() => { if (!authResolved) { try { ws?.close(4001, "auth_timeout"); } catch {} } }, 5000);
      const sock = new Ctor(wsUrl);
      ws = sock;
      sock.binaryType = "arraybuffer";
      sock.onopen = async () => {
        try {
          const auth = getAuth?.() ?? {};
          await sendRaw({ v: WS_PROTO_VERSION, type: "auth", token: auth.token ?? "", build: auth.build ?? "", lockId: auth.lockId ?? "", engineFamily: auth.engineFamily ?? "browser" });
        } catch (err) { reject(err); }
      };
      sock.onmessage = (ev) => { void handleMessage(ev); };
      sock.onerror = () => {};
      sock.onclose = () => {
        clearSchedule(authTimer); authed = false; connectPromise = null;
        authWaiters = authWaiters.filter((w) => { w.reject(wsClosedError()); return false; });
        if (!closed) {
          backoff = Math.min(maxBackoffMs, backoff * 2);
          if (!hiddenWithoutKeepAlive()) {
            reconnectTimer = schedule(() => { reconnectTimer = null; connect().catch(() => {}); }, backoff);
          } else {
            reconnectTimer = null;
          }
        }
      };
      authWaiters.push({
        resolve: (m) => { authResolved = true; clearSchedule(authTimer); resolve(m); },
        reject: (e) => { if (!authResolved) { authResolved = true; clearSchedule(authTimer); reject(e); } },
      });
    });
    connectPromise.catch(() => {});
    return connectPromise;
  }
  async function send(message, { isCancelled } = {}) {
    const out = setReqId(message);
    if (!ws || ws.readyState !== 1 || !authed) await connect().catch(() => {});
    if (isCancelled?.()) return out.reqId;
    noteRetry(out);
    await sendRaw(out);
    return out.reqId;
  }
  async function request(message, { timeoutMs = 30_000 } = {}) {
    const out = setReqId(message);
    return new Promise((resolve, reject) => {
      const timer = schedule(() => {
        retry.delete(out.reqId);
        if (pending.delete(out.reqId)) reject(Object.assign(new Error("ws_timeout"), { code: "ws_timeout" }));
      }, timeoutMs);
      pending.set(out.reqId, { resolve: (m) => { clearSchedule(timer); resolve(m); }, reject: (e) => { clearSchedule(timer); reject(e); } });
      send(out, { isCancelled: () => !pending.has(out.reqId) }).catch((err) => {
        retry.delete(out.reqId);
        if (pending.delete(out.reqId)) { clearSchedule(timer); reject(err); }
      });
    });
  }
  function close(code = 1000, reason = "client_close") {
    closed = true;
    if (reconnectTimer !== null) { clearSchedule(reconnectTimer); reconnectTimer = null; }
    detachConnectivityListeners();
    for (const p of pending.values()) p.reject(wsClosedError());
    pending.clear();
    try { ws?.close(code, reason); } catch {}
  }
  return { connect, send, request, close, handleMessage, sendNow, get state() { return { closed, authed, readyState: ws?.readyState ?? 0, pending: pending.size, retry: retry.size }; }, async sendPush(type, payload = {}) { return send({ type, ...payload }); } };
}
