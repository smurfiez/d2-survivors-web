// Dev-only websocket host for the `/ws-signal` P2P signaling protocol.
//
// The production host lives in the private server; this module exists so the
// dev harness (serve.mjs) can exercise the sync flow locally. It upgrades only
// `/ws-signal`, checks Origin (same host, loopback dev, or configured
// allowlist), rate-limits to 20 connections/min per direct remoteAddress, and
// runs a 30 s unref() sweep that closes expired rooms.
import { WebSocketServer } from "ws";
import { createRooms, parseMessage, MAX_MESSAGE_BYTES } from "./signaling-core.mjs";

export const SIGNAL_PATH = "/ws-signal";
const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);
const WS_OPEN = 1;

function normalizeOrigin(origin) {
  if (typeof origin !== "string") return null;
  const trimmed = origin.trim();
  if (!trimmed) return null;
  try {
    return new URL(trimmed).origin.toLowerCase();
  } catch {
    return null;
  }
}

function parseOrigins(origins) {
  if (!origins) return [];
  const list = Array.isArray(origins) ? origins : String(origins).split(",");
  return list.map(normalizeOrigin).filter(Boolean);
}

function hostnameOf(host) {
  if (!host) return null;
  try {
    return new URL(`http://${host}`).hostname.toLowerCase();
  } catch {
    return null;
  }
}

/**
 * Origin check: same host as the request, loopback dev (both sides loopback),
 * or an entry in the configured allowlist (array or comma-separated string).
 */
export function originAllowed(origin, host, origins = "") {
  const normalized = normalizeOrigin(origin);
  if (!normalized) return false;
  let parsed;
  try {
    parsed = new URL(normalized);
  } catch {
    return false;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;
  if (host && parsed.host.toLowerCase() === String(host).toLowerCase()) return true;
  if (LOOPBACK_HOSTS.has(parsed.hostname.toLowerCase()) && LOOPBACK_HOSTS.has(hostnameOf(host))) return true;
  return parseOrigins(origins).includes(normalized);
}

/**
 * Attach the dev signaling host to a Node http server.
 * @param {import("node:http").Server} server
 * @param {{origins?: string|string[], path?: string, now?: () => number, ttlMs?: number, sweepMs?: number}} [opts]
 * @returns {{wss: WebSocketServer, rooms: ReturnType<typeof createRooms>, sweep: () => any[], close: () => void}}
 */
export function attachSignaling(server, opts = {}) {
  const {
    origins = process.env.D2S_WEB_ORIGINS ?? "",
    path = SIGNAL_PATH,
    now = Date.now,
    ttlMs = 120000,
    sweepMs = 30000,
  } = opts;
  const rooms = createRooms({ now, ttlMs, sweepMs });
  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_MESSAGE_BYTES });

  const send = (ws, obj) => {
    if (!ws || ws.readyState !== WS_OPEN) return;
    try {
      ws.send(JSON.stringify(obj));
    } catch {
      // peer vanished between readyState check and send
    }
  };
  const sendError = (ws, code, message) => send(ws, { type: "ERROR", code, message: message ?? code });

  wss.on("connection", (ws) => {
    ws.on("message", (data, isBinary) => {
      if (isBinary) {
        sendError(ws, "invalid_message", "binary frames are not accepted");
        return;
      }
      const parsed = parseMessage(data);
      if (!parsed.ok) {
        if (parsed.code === "too_large") {
          ws.close(1009, "message too large");
          return;
        }
        sendError(ws, parsed.code, parsed.message);
        return;
      }
      const msg = parsed.msg;
      if (msg.type === "CREATE_ROOM") {
        const res = rooms.create(ws);
        if (res.error) return sendError(ws, res.error, res.message);
        send(ws, {
          type: "ROOM_CREATED",
          roomId: res.roomId,
          expiresAt: res.expiresAt,
          ...(res.token !== undefined ? { token: res.token } : {}),
        });
        return;
      }
      if (msg.type === "JOIN_ROOM") {
        const res = rooms.join(msg.roomId ?? msg.code, ws);
        if (res.error) return sendError(ws, res.error, res.message);
        const expiresAt = res.expiresAt;
        send(res.sender, { type: "PEER_JOINED", roomId: res.roomId, expiresAt });
        if (res.receiver !== res.sender) {
          send(res.receiver, {
            type: "PEER_JOINED",
            roomId: res.roomId,
            expiresAt,
            ...(res.token !== undefined ? { token: res.token } : {}),
          });
        }
        return;
      }
      if (msg.type === "PING") {
        const res = rooms.ping(ws);
        if (res.error) return sendError(ws, res.error, res.message);
        send(ws, { type: "PONG", roomId: res.roomId, expiresAt: res.expiresAt });
        return;
      }
      if (msg.type === "LEAVE") {
        rooms.leave(ws);
        return;
      }
      if (msg.type === "REATTACH") {
        const res = rooms.reattach(msg.roomId, msg.token, ws);
        if (res.error) return sendError(ws, res.error, res.message);
        if (res.previous && res.previous.readyState === WS_OPEN) {
          try {
            res.previous.close(1000, "replaced");
          } catch {
            // already closing
          }
        }
        send(ws, {
          type: "ROOM_REATTACHED",
          roomId: res.roomId,
          role: res.role,
          peerAttached: res.peerAttached,
          expiresAt: res.expiresAt,
        });
        if (res.peer) send(res.peer, { type: "PEER_ATTACHED", roomId: res.roomId });
        return;
      }
      if (msg.type === "SIGNAL") {
        const res = rooms.relay(ws, msg);
        if (res.error) return sendError(ws, res.error, res.message);
        send(res.to, res.message);
        return;
      }
      sendError(ws, "invalid_type", `unexpected message type ${msg.type}`);
    });
    const onClose = () => {
      const res = rooms.detach(ws);
      if (res && !res.dropped && res.peer) send(res.peer, { type: "PEER_DETACHED", roomId: res.roomId });
    };
    ws.on("close", onClose);
    ws.on("error", onClose);
  });

  const sweep = () => {
    const removed = rooms.sweep();
    for (const room of removed) {
      for (const ws of [room.sender, room.receiver]) {
        if (ws && ws.readyState === WS_OPEN) {
          try {
            ws.close(1000, "room expired");
          } catch {
            // already closing
          }
        }
      }
    }
    return removed;
  };
  const timer = setInterval(sweep, sweepMs);
  if (typeof timer.unref === "function") timer.unref();

  const rejectUpgrade = (socket, status, reason) => {
    try {
      socket.write(`HTTP/1.1 ${status} ${reason}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
    } catch {
      // socket already gone
    }
    socket.destroy();
  };

  const onUpgrade = (req, socket, head) => {
    socket.on("error", () => socket.destroy());
    let pathname;
    try {
      pathname = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`).pathname;
    } catch {
      rejectUpgrade(socket, 400, "Bad Request");
      return;
    }
    if (pathname !== path) return;
    if (!originAllowed(req.headers.origin, req.headers.host, origins)) {
      rejectUpgrade(socket, 403, "Forbidden");
      return;
    }
    const ip = req.socket?.remoteAddress ?? "unknown";
    if (!rooms.allow(ip)) {
      rejectUpgrade(socket, 429, "Too Many Requests");
      return;
    }
    try {
      wss.handleUpgrade(req, socket, head, (ws) => wss.emit("connection", ws, req));
    } catch {
      socket.destroy();
    }
  };
  server.on("upgrade", onUpgrade);

  const close = () => {
    clearInterval(timer);
    server.off("upgrade", onUpgrade);
    for (const ws of wss.clients) {
      try {
        ws.terminate();
      } catch {
        // ignore
      }
    }
    try {
      wss.close();
    } catch {
      // ignore
    }
  };

  return { wss, rooms, sweep, close };
}
