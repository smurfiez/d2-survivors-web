// Pure signaling room core for P2P asset sync (`/ws-signal` protocol).
//
// No I/O here: rooms hold opaque socket tokens, and every operation returns a
// plain result object. The websocket host (signaling-dev.mjs for the dev
// harness, the private server for production) performs the actual sends and
// closes. Time is injected via `now` so TTL/rate-limit behavior is testable.
import { randomInt } from "node:crypto";

export const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const CODE_LENGTH = 6;
export const MAX_MESSAGE_BYTES = 16 * 1024;
export const DEFAULT_TTL_MS = 120000;
export const DEFAULT_SWEEP_MS = 30000;
export const RATE_LIMIT_MAX = 20;
export const RATE_LIMIT_WINDOW_MS = 60000;

export const PROTOCOL_TYPES = Object.freeze([
  "CREATE_ROOM",
  "JOIN_ROOM",
  "ROOM_CREATED",
  "PEER_JOINED",
  "SIGNAL",
  "ERROR",
]);
const PROTOCOL_TYPE_SET = new Set(PROTOCOL_TYPES);

const isPlainObject = (v) => typeof v === "object" && v !== null && !Array.isArray(v);

const defaultRandom = (max) => randomInt(0, max);

/** 6-char room code from CODE_ALPHABET. `random(max)` -> integer in [0, max). */
export function generateCode(random = defaultRandom) {
  let code = "";
  for (let i = 0; i < CODE_LENGTH; i++) {
    code += CODE_ALPHABET[random(CODE_ALPHABET.length)];
  }
  return code;
}

/** Validate a parsed message object against the /ws-signal protocol. */
export function validateMessage(msg) {
  if (!isPlainObject(msg)) {
    return { ok: false, code: "invalid_message", message: "message must be a JSON object" };
  }
  if (typeof msg.type !== "string" || !PROTOCOL_TYPE_SET.has(msg.type)) {
    return { ok: false, code: "invalid_type", message: "unknown message type" };
  }
  if (msg.type === "SIGNAL" && !isPlainObject(msg.payload)) {
    return { ok: false, code: "invalid_payload", message: "SIGNAL.payload must be an object" };
  }
  return { ok: true };
}

/**
 * Size-check, parse and validate a raw websocket frame (string, Buffer,
 * typed array, ArrayBuffer) or an already-parsed object.
 * @returns {{ok: true, msg: object, size: number} | {ok: false, code: string, message?: string}}
 */
export function parseMessage(raw) {
  if (typeof raw === "string") {
    if (Buffer.byteLength(raw, "utf8") > MAX_MESSAGE_BYTES) {
      return { ok: false, code: "too_large", message: "message exceeds 16 KiB" };
    }
    return parseJsonText(raw);
  }
  if (Buffer.isBuffer(raw)) {
    if (raw.length > MAX_MESSAGE_BYTES) return { ok: false, code: "too_large", message: "message exceeds 16 KiB" };
    return parseJsonText(raw.toString("utf8"), raw.length);
  }
  if (ArrayBuffer.isView(raw)) {
    if (raw.byteLength > MAX_MESSAGE_BYTES) return { ok: false, code: "too_large", message: "message exceeds 16 KiB" };
    const bytes = Buffer.from(raw.buffer, raw.byteOffset, raw.byteLength);
    return parseJsonText(bytes.toString("utf8"), raw.byteLength);
  }
  if (raw instanceof ArrayBuffer) {
    if (raw.byteLength > MAX_MESSAGE_BYTES) return { ok: false, code: "too_large", message: "message exceeds 16 KiB" };
    return parseJsonText(Buffer.from(raw).toString("utf8"), raw.byteLength);
  }
  if (isPlainObject(raw)) {
    let text;
    try {
      text = JSON.stringify(raw);
    } catch {
      return { ok: false, code: "invalid_message", message: "message is not serializable" };
    }
    if (text === undefined) return { ok: false, code: "invalid_message", message: "message is not serializable" };
    const size = Buffer.byteLength(text, "utf8");
    if (size > MAX_MESSAGE_BYTES) return { ok: false, code: "too_large", message: "message exceeds 16 KiB" };
    const check = validateMessage(raw);
    return check.ok ? { ok: true, msg: raw, size } : check;
  }
  return { ok: false, code: "invalid_message", message: "message must be JSON text or an object" };
}

function parseJsonText(text, precomputedSize) {
  const size = precomputedSize ?? Buffer.byteLength(text, "utf8");
  if (size > MAX_MESSAGE_BYTES) return { ok: false, code: "too_large", message: "message exceeds 16 KiB" };
  let msg;
  try {
    msg = JSON.parse(text);
  } catch {
    return { ok: false, code: "invalid_json", message: "message is not valid JSON" };
  }
  if (!isPlainObject(msg)) {
    return { ok: false, code: "invalid_message", message: "message must be a JSON object" };
  }
  const check = validateMessage(msg);
  return check.ok ? { ok: true, msg, size } : check;
}

/**
 * @param {{now?: () => number, ttlMs?: number, sweepMs?: number, random?: (max: number) => number,
 *          rateMax?: number, rateWindowMs?: number}} [options]
 */
export function createRooms({
  now = Date.now,
  ttlMs = DEFAULT_TTL_MS,
  sweepMs = DEFAULT_SWEEP_MS,
  random = defaultRandom,
  rateMax = RATE_LIMIT_MAX,
  rateWindowMs = RATE_LIMIT_WINDOW_MS,
} = {}) {
  /** @type {Map<string, {roomId: string, sender: any, receiver: any, expiresAt: number, createdAt: number}>} */
  const rooms = new Map();
  /** @type {Map<any, string>} */
  const socketRoom = new Map();
  /** @type {Map<string, number[]>} */
  const rateHits = new Map();

  const snapshot = (room) => ({
    roomId: room.roomId,
    sender: room.sender,
    receiver: room.receiver,
    expiresAt: room.expiresAt,
  });

  const normalizeRoomId = (roomId) => {
    if (typeof roomId !== "string") return null;
    const id = roomId.trim().toUpperCase();
    return id.length ? id : null;
  };

  const dropRoom = (room) => {
    rooms.delete(room.roomId);
    if (socketRoom.get(room.sender) === room.roomId) socketRoom.delete(room.sender);
    if (room.receiver != null && socketRoom.get(room.receiver) === room.roomId) socketRoom.delete(room.receiver);
  };

  const isExpired = (room, at) => at >= room.expiresAt;

  // Live room lookup; drops expired rooms lazily.
  const freshRoom = (roomId, at) => {
    const id = normalizeRoomId(roomId);
    if (!id) return null;
    const room = rooms.get(id);
    if (!room) return null;
    if (isExpired(room, at)) {
      dropRoom(room);
      return null;
    }
    return room;
  };

  function leave(socket) {
    const id = socketRoom.get(socket);
    if (!id) return false;
    const room = rooms.get(id);
    if (room) dropRoom(room);
    else socketRoom.delete(socket);
    return true;
  }

  function create(sender) {
    if (sender == null) return { error: "invalid_socket", message: "socket required" };
    leave(sender);
    const at = now();
    let roomId = null;
    for (let attempt = 0; attempt < 64; attempt++) {
      const candidate = generateCode(random);
      const existing = rooms.get(candidate);
      if (!existing) {
        roomId = candidate;
        break;
      }
      if (isExpired(existing, at)) {
        dropRoom(existing);
        roomId = candidate;
        break;
      }
    }
    if (!roomId) return { error: "room_exhausted", message: "could not allocate a room code" };
    const room = { roomId, sender, receiver: null, expiresAt: at + ttlMs, createdAt: at };
    rooms.set(roomId, room);
    socketRoom.set(sender, roomId);
    return { roomId, expiresAt: room.expiresAt };
  }

  function join(roomId, receiver) {
    if (receiver == null) return { error: "invalid_socket", message: "socket required" };
    const at = now();
    const room = freshRoom(roomId, at);
    if (!room) return { error: "not_found", message: "room not found or expired" };
    if (receiver === room.sender) return { error: "room_full", message: "cannot join own room" };
    if (room.receiver != null && room.receiver !== receiver) {
      return { error: "room_full", message: "room already has two peers" };
    }
    const prev = socketRoom.get(receiver);
    if (prev && prev !== room.roomId) {
      const prevRoom = rooms.get(prev);
      if (prevRoom) dropRoom(prevRoom);
      else socketRoom.delete(receiver);
    }
    room.receiver = receiver;
    socketRoom.set(receiver, room.roomId);
    return snapshot(room);
  }

  function relay(from, msg) {
    const parsed = parseMessage(msg);
    if (!parsed.ok) return { error: parsed.code, message: parsed.message };
    if (parsed.msg.type !== "SIGNAL") {
      return { error: "invalid_type", message: "relay only accepts SIGNAL messages" };
    }
    const id = socketRoom.get(from);
    if (!id) return { error: "not_in_room", message: "socket is not in a room" };
    const room = freshRoom(id, now());
    if (!room) return { error: "not_found", message: "room not found or expired" };
    if (from !== room.sender && from !== room.receiver) {
      return { error: "not_in_room", message: "socket is not in the room" };
    }
    const to = from === room.sender ? room.receiver : room.sender;
    if (to == null) return { error: "no_peer", message: "no peer has joined yet" };
    const message = { type: "SIGNAL", payload: parsed.msg.payload };
    if (parsed.msg.pc !== undefined) message.pc = parsed.msg.pc;
    return { to, message, roomId: room.roomId };
  }

  function sweep() {
    const at = now();
    const removed = [];
    for (const room of [...rooms.values()]) {
      if (isExpired(room, at)) {
        dropRoom(room);
        removed.push(snapshot(room));
      }
    }
    // Evict stale per-IP rate-limit buckets (including empty arrays) so a long
    // run of one-off IPs cannot grow the map without bound.
    const cutoff = at - rateWindowMs;
    for (const [ip, times] of [...rateHits]) {
      const kept = times.filter((t) => t > cutoff);
      if (kept.length === 0) {
        rateHits.delete(ip);
      } else {
        rateHits.set(ip, kept);
      }
    }
    return removed;
  }

  function get(roomId) {
    const room = freshRoom(roomId, now());
    return room ? snapshot(room) : null;
  }

  // Per-IP sliding window: rateMax hits per rateWindowMs.
  function allow(ip, at = now()) {
    const key = ip ?? "unknown";
    const cutoff = at - rateWindowMs;
    const times = (rateHits.get(key) ?? []).filter((t) => t > cutoff);
    if (times.length >= rateMax) {
      rateHits.set(key, times);
      return false;
    }
    times.push(at);
    rateHits.set(key, times);
    return true;
  }

  return { create, join, relay, leave, sweep, get, allow, ttlMs, sweepMs, rateMax, rateWindowMs };
}
