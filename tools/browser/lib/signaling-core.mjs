// Pure signaling room core for P2P asset sync (`/ws-signal` protocol).
//
// No I/O here: rooms hold opaque socket tokens, and every operation returns a
// plain result object. The websocket host (signaling-dev.mjs for the dev
// harness, the private server for production) performs the actual sends and
// closes. Time is injected via `now` so TTL/rate-limit behavior is testable.
import { randomInt, randomBytes } from "node:crypto";

export const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const CODE_LENGTH = 6;
export const MAX_MESSAGE_BYTES = 16 * 1024;
export const DEFAULT_TTL_MS = 120000;
export const DEFAULT_SWEEP_MS = 30000;
export const DETACH_GRACE_MS = 30000;
export const MAX_ROOM_AGE_MS = 30 * 60 * 1000;
export const RATE_LIMIT_MAX = 20;
export const RATE_LIMIT_WINDOW_MS = 60000;

export const PROTOCOL_TYPES = Object.freeze([
  "CREATE_ROOM",
  "JOIN_ROOM",
  "ROOM_CREATED",
  "PEER_JOINED",
  "SIGNAL",
  "ERROR",
  "PING",
  "PONG",
  "LEAVE",
  "REATTACH",
  "ROOM_REATTACHED",
  "PEER_DETACHED",
  "PEER_ATTACHED",
]);
const PROTOCOL_TYPE_SET = new Set(PROTOCOL_TYPES);

const isPlainObject = (v) => typeof v === "object" && v !== null && !Array.isArray(v);

const defaultRandom = (max) => randomInt(0, max);
const defaultToken = () => randomBytes(16).toString("hex");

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
  if (msg.type === "REATTACH") {
    if (typeof msg.roomId !== "string" || typeof msg.token !== "string" || !msg.token) {
      return { ok: false, code: "invalid_message", message: "REATTACH needs roomId and token" };
    }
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
 *          token?: () => string, detachGraceMs?: number, maxAgeMs?: number,
 *          rateMax?: number, rateWindowMs?: number}} [options]
 */
export function createRooms({
  now = Date.now,
  ttlMs = DEFAULT_TTL_MS,
  sweepMs = DEFAULT_SWEEP_MS,
  random = defaultRandom,
  token: tokenFn = defaultToken,
  detachGraceMs = DETACH_GRACE_MS,
  maxAgeMs = MAX_ROOM_AGE_MS,
  rateMax = RATE_LIMIT_MAX,
  rateWindowMs = RATE_LIMIT_WINDOW_MS,
} = {}) {
  /** @type {Map<string, any>} */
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
    createdAt: room.createdAt,
    maxExpiresAt: room.maxExpiresAt,
    senderToken: room.senderToken,
    receiverToken: room.receiverToken,
    senderDetachedAt: room.senderDetachedAt,
    receiverDetachedAt: room.receiverDetachedAt,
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

  const bothAttached = (room) =>
    room.receiverToken != null &&
    room.sender != null &&
    room.receiver != null &&
    room.senderDetachedAt == null &&
    room.receiverDetachedAt == null;

  // Sliding TTL while both peers are attached; waiting rooms keep the fixed
  // creation TTL and detached rooms keep their detach-grace expiry.
  const touch = (room, at) => {
    if (bothAttached(room)) {
      room.expiresAt = Math.min(room.maxExpiresAt, at + ttlMs);
    }
    return room.expiresAt;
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
    const room = {
      roomId,
      sender,
      receiver: null,
      expiresAt: at + ttlMs,
      createdAt: at,
      maxExpiresAt: at + maxAgeMs,
      senderToken: tokenFn(),
      receiverToken: null,
      senderDetachedAt: null,
      receiverDetachedAt: null,
    };
    rooms.set(roomId, room);
    socketRoom.set(sender, roomId);
    return { roomId, expiresAt: room.expiresAt, token: room.senderToken };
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
    if (room.receiverToken != null && room.receiver !== receiver) {
      return { error: "room_full", message: "room already has two peers" };
    }
    const prev = socketRoom.get(receiver);
    if (prev && prev !== room.roomId) {
      const prevRoom = rooms.get(prev);
      if (prevRoom) dropRoom(prevRoom);
      else socketRoom.delete(receiver);
    }
    room.receiver = receiver;
    if (room.receiverToken == null) room.receiverToken = tokenFn();
    room.receiverDetachedAt = null;
    socketRoom.set(receiver, room.roomId);
    touch(room, at);
    return {
      roomId: room.roomId,
      sender: room.sender,
      receiver: room.receiver,
      expiresAt: room.expiresAt,
      token: room.receiverToken,
    };
  }

  function ping(socket) {
    const id = socketRoom.get(socket);
    if (!id) return { error: "not_in_room", message: "socket is not in a room" };
    const at = now();
    const room = freshRoom(id, at);
    if (!room) return { error: "not_found", message: "room not found or expired" };
    return { roomId: room.roomId, expiresAt: touch(room, at) };
  }

  function detach(socket) {
    const id = socketRoom.get(socket);
    if (!id) return null;
    socketRoom.delete(socket);
    const room = rooms.get(id);
    if (!room) return null;
    const at = now();
    let role = null;
    if (room.sender === socket) {
      room.sender = null;
      room.senderDetachedAt = at;
      role = "sender";
    } else if (room.receiver === socket) {
      room.receiver = null;
      room.receiverDetachedAt = at;
      role = "receiver";
    } else {
      return null;
    }
    if (room.receiverToken == null) {
      // The receiver never joined: no one to resume, drop the waiting room.
      const expiresAt = room.expiresAt;
      dropRoom(room);
      return { detached: true, roomId: room.roomId, role, peer: null, dropped: true, expiresAt };
    }
    const peer = role === "sender" ? room.receiver : room.sender;
    room.expiresAt = Math.min(room.expiresAt, at + detachGraceMs);
    return {
      detached: true,
      roomId: room.roomId,
      role,
      peer,
      dropped: false,
      expiresAt: room.expiresAt,
    };
  }

  function reattach(roomId, token, socket) {
    const id = normalizeRoomId(roomId);
    if (!id) return { error: "not_found", message: "room not found or expired" };
    if (typeof token !== "string" || !token) {
      return { error: "invalid_token", message: "reattach token is required" };
    }
    const at = now();
    const room = freshRoom(id, at);
    if (!room) return { error: "not_found", message: "room not found or expired" };
    let role;
    let previous;
    let peer;
    if (room.senderToken === token) {
      role = "sender";
      previous = room.sender;
      room.sender = socket;
      room.senderDetachedAt = null;
      peer = room.receiver;
    } else if (room.receiverToken === token) {
      role = "receiver";
      previous = room.receiver;
      room.receiver = socket;
      room.receiverDetachedAt = null;
      peer = room.sender;
    } else {
      return { error: "invalid_token", message: "reattach token does not match" };
    }
    const current = socketRoom.get(socket);
    if (current && current !== room.roomId) {
      const currentRoom = rooms.get(current);
      if (currentRoom) dropRoom(currentRoom);
      else socketRoom.delete(socket);
    }
    if (previous && previous !== socket && socketRoom.get(previous) === room.roomId) {
      socketRoom.delete(previous);
    }
    socketRoom.set(socket, room.roomId);
    const expiresAt = touch(room, at);
    return {
      roomId: room.roomId,
      role,
      peerAttached: Boolean(peer),
      expiresAt,
      previous: previous && previous !== socket ? previous : null,
      peer,
    };
  }

  function relay(from, msg) {
    const parsed = parseMessage(msg);
    if (!parsed.ok) return { error: parsed.code, message: parsed.message };
    if (parsed.msg.type !== "SIGNAL") {
      return { error: "invalid_type", message: "relay only accepts SIGNAL messages" };
    }
    const id = socketRoom.get(from);
    if (!id) return { error: "not_in_room", message: "socket is not in a room" };
    const at = now();
    const room = freshRoom(id, at);
    if (!room) return { error: "not_found", message: "room not found or expired" };
    if (from !== room.sender && from !== room.receiver) {
      return { error: "not_in_room", message: "socket is not in the room" };
    }
    const fromSender = from === room.sender;
    const peerJoined = fromSender ? room.receiverToken != null : room.senderToken != null;
    if (!peerJoined) return { error: "no_peer", message: "no peer has joined yet" };
    const to = fromSender ? room.receiver : room.sender;
    if (to == null) return { error: "peer_offline", message: "peer is reconnecting" };
    touch(room, at);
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

  return {
    create,
    join,
    relay,
    ping,
    detach,
    reattach,
    leave,
    sweep,
    get,
    allow,
    ttlMs,
    sweepMs,
    detachGraceMs,
    maxAgeMs,
    rateMax,
    rateWindowMs,
  };
}
