import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import WebSocket from "ws";
import {
  CODE_ALPHABET,
  CODE_LENGTH,
  MAX_MESSAGE_BYTES,
  PROTOCOL_TYPES,
  createRooms,
  generateCode,
  parseMessage,
  validateMessage,
} from "../lib/signaling-core.mjs";
import { attachSignaling, originAllowed } from "../lib/signaling-dev.mjs";

const waitFor = async (pred, timeoutMs = 2000) => {
  const start = Date.now();
  while (!pred()) {
    if (Date.now() - start > timeoutMs) throw new Error("waitFor timeout");
    await new Promise((r) => setTimeout(r, 5));
  }
};

test("room code alphabet, length and collision-safe allocation", () => {
  assert.equal(CODE_ALPHABET, "ABCDEFGHJKLMNPQRSTUVWXYZ23456789");
  assert.equal(CODE_LENGTH, 6);
  for (let i = 0; i < 50; i++) {
    const code = generateCode();
    assert.equal(code.length, 6);
    for (const ch of code) assert.ok(CODE_ALPHABET.includes(ch), `bad char ${ch}`);
    assert.ok(!/[IO01]/.test(code), `confusable char in ${code}`);
  }
  // Deterministic RNG: first room AAAAAA, second collides then gets AAAAAB.
  const queue = [];
  const push = (code) => {
    for (const ch of code) queue.push(CODE_ALPHABET.indexOf(ch));
  };
  push("AAAAAA");
  push("AAAAAA"); // collision on second create
  push("AAAAAB");
  const random = () => queue.shift() ?? 0;
  const rooms = createRooms({ now: () => 1000, random });
  const a = rooms.create({ name: "a" });
  assert.equal(a.roomId, "AAAAAA");
  assert.equal(a.expiresAt, 1000 + 120000);
  const b = rooms.create({ name: "b" });
  assert.equal(b.roomId, "AAAAAB");
  assert.notEqual(a.roomId, b.roomId);
  assert.equal(rooms.get("AAAAAA").sender.name, "a");
  assert.equal(rooms.get("AAAAAB").sender.name, "b");
});

test("message validation: object, protocol type, SIGNAL payload, raw size limit", () => {
  assert.deepEqual(PROTOCOL_TYPES, [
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
  assert.equal(validateMessage({ type: "CREATE_ROOM" }).ok, true);
  for (const type of PROTOCOL_TYPES) {
    const msg =
      type === "SIGNAL"
        ? { type, payload: {} }
        : type === "REATTACH"
          ? { type, roomId: "AAAAAA", token: "t" }
          : { type };
    assert.equal(validateMessage(msg).ok, true, type);
  }
  assert.equal(validateMessage(null).code, "invalid_message");
  assert.equal(validateMessage([]).code, "invalid_message");
  assert.equal(validateMessage({ type: "NOPE" }).code, "invalid_type");
  assert.equal(validateMessage({ type: 7 }).code, "invalid_type");
  assert.equal(validateMessage({ type: "SIGNAL" }).code, "invalid_payload");
  assert.equal(validateMessage({ type: "SIGNAL", payload: null }).code, "invalid_payload");
  assert.equal(validateMessage({ type: "SIGNAL", payload: [] }).code, "invalid_payload");
  assert.equal(validateMessage({ type: "SIGNAL", payload: "x" }).code, "invalid_payload");

  assert.equal(parseMessage("not json").code, "invalid_json");
  assert.equal(parseMessage("null").code, "invalid_message");
  assert.equal(parseMessage("[1,2]").code, "invalid_message");
  assert.equal(parseMessage("42").code, "invalid_message");
  assert.equal(parseMessage(Buffer.from(JSON.stringify({ type: "SIGNAL", payload: { a: 1 } }))).ok, true);
  assert.equal(parseMessage({ type: "SIGNAL", payload: { a: 1 } }).ok, true);

  const base = { type: "SIGNAL", payload: { d: "" } };
  const overhead = Buffer.byteLength(JSON.stringify(base));
  const exactText = JSON.stringify({
    type: "SIGNAL",
    payload: { d: "x".repeat(MAX_MESSAGE_BYTES - overhead) },
  });
  assert.equal(Buffer.byteLength(exactText), MAX_MESSAGE_BYTES);
  assert.equal(parseMessage(exactText).ok, true);
  const overText = JSON.stringify({
    type: "SIGNAL",
    payload: { d: "x".repeat(MAX_MESSAGE_BYTES - overhead + 1) },
  });
  const over = parseMessage(overText);
  assert.equal(over.ok, false);
  assert.equal(over.code, "too_large");
  assert.equal(parseMessage(Buffer.alloc(MAX_MESSAGE_BYTES + 1, 0x20)).code, "too_large");
  assert.equal(parseMessage({ type: "SIGNAL", payload: { d: "x".repeat(MAX_MESSAGE_BYTES) } }).code, "too_large");
});

test("create/join/relay only between the pair", () => {
  let t = 0;
  const rooms = createRooms({ now: () => t, ttlMs: 120000 });
  const sender = { id: "sender" };
  const receiver = { id: "receiver" };
  const stranger = { id: "stranger" };

  const { roomId, expiresAt } = rooms.create(sender);
  assert.match(roomId, /^[A-Z2-9]{6}$/);
  assert.equal(expiresAt, 120000);
  assert.equal(rooms.get(roomId).sender, sender);
  assert.equal(rooms.get(roomId).receiver, null);

  // no peer yet
  assert.equal(rooms.relay(sender, { type: "SIGNAL", payload: { sdp: "early" } }).error, "no_peer");

  const joined = rooms.join(roomId, receiver);
  assert.equal(joined.roomId, roomId);
  assert.equal(joined.sender, sender);
  assert.equal(joined.receiver, receiver);
  assert.equal(joined.expiresAt, 120000);

  // sender -> receiver
  const toReceiver = rooms.relay(sender, { type: "SIGNAL", payload: { sdp: "offer" } });
  assert.equal(toReceiver.to, receiver);
  assert.deepEqual(toReceiver.message, { type: "SIGNAL", payload: { sdp: "offer" } });
  // receiver -> sender, optional pc tag preserved
  const toSender = rooms.relay(receiver, {
    type: "SIGNAL",
    payload: { sdp: "answer" },
    pc: 2,
  });
  assert.equal(toSender.to, sender);
  assert.deepEqual(toSender.message, { type: "SIGNAL", payload: { sdp: "answer" }, pc: 2 });
  // relay accepts raw JSON text too
  const raw = rooms.relay(sender, JSON.stringify({ type: "SIGNAL", payload: { candidate: "c" } }));
  assert.equal(raw.to, receiver);
  assert.deepEqual(raw.message, { type: "SIGNAL", payload: { candidate: "c" } });

  // stranger cannot relay or inject into the pair
  assert.equal(rooms.relay(stranger, { type: "SIGNAL", payload: {} }).error, "not_in_room");

  // third peer rejected, pair unaffected
  const third = rooms.join(roomId, stranger);
  assert.equal(third.error, "room_full");
  assert.equal(rooms.get(roomId).receiver, receiver);
  assert.equal(rooms.relay(sender, { type: "SIGNAL", payload: { still: true } }).to, receiver);

  // invalid relay payloads rejected
  assert.equal(rooms.relay(sender, { type: "SIGNAL" }).error, "invalid_payload");
  assert.equal(rooms.relay(sender, { type: "SIGNAL", payload: [] }).error, "invalid_payload");
  assert.equal(rooms.relay(sender, { type: "CREATE_ROOM" }).error, "invalid_type");
  assert.equal(rooms.relay(sender, "nope").error, "invalid_json");
  const huge = rooms.relay(sender, JSON.stringify({ type: "SIGNAL", payload: { d: "x".repeat(17000) } }));
  assert.equal(huge.error, "too_large");
});

test("rooms are isolated from each other", () => {
  const rooms = createRooms({ now: () => 0 });
  const s1 = {}, r1 = {}, s2 = {}, r2 = {};
  const one = rooms.create(s1).roomId;
  rooms.join(one, r1);
  const two = rooms.create(s2).roomId;
  rooms.join(two, r2);
  assert.notEqual(one, two);

  assert.equal(rooms.relay(s1, { type: "SIGNAL", payload: { room: 1 } }).to, r1);
  assert.equal(rooms.relay(s2, { type: "SIGNAL", payload: { room: 2 } }).to, r2);

  assert.equal(rooms.leave(r1), true);
  assert.equal(rooms.get(one), null);
  assert.equal(rooms.relay(s1, { type: "SIGNAL", payload: {} }).error, "not_in_room");
  assert.equal(rooms.relay(s2, { type: "SIGNAL", payload: { ok: true } }).to, r2);
  assert.ok(rooms.get(two));
});

test("expiry + sweep removes expired rooms and blocks join/relay", () => {
  let t = 1000;
  const rooms = createRooms({ now: () => t, ttlMs: 5000, sweepMs: 250 });
  const s = {}, r = {}, late = {};

  // Lazy expiry on relay/join before sweep runs.
  const a = rooms.create(s);
  assert.equal(a.expiresAt, 6000);
  rooms.join(a.roomId, r);
  const live = rooms.create({ name: "live" }); // also expires at 6000
  t = 5999;
  assert.ok(rooms.get(a.roomId));
  assert.equal(rooms.relay(s, { type: "SIGNAL", payload: { ok: 1 } }).to, r);
  // Relay with both peers attached slides the TTL.
  assert.equal(rooms.get(a.roomId).expiresAt, 5999 + 5000);

  t = 10999; // expiresAt boundary is expired
  assert.equal(rooms.relay(s, { type: "SIGNAL", payload: {} }).error, "not_found");
  assert.equal(rooms.join(a.roomId, late).error, "not_found");
  assert.equal(rooms.get(a.roomId), null);
  assert.equal(rooms.relay(s, { type: "SIGNAL", payload: {} }).error, "not_in_room");

  // A room created at t=10999 is live and survives the sweep; `live` expires.
  const survivor = rooms.create({ name: "survivor" });
  assert.equal(survivor.expiresAt, 10999 + 5000);
  const removed = rooms.sweep();
  assert.deepEqual(removed.map((x) => x.roomId), [live.roomId]);
  assert.equal(removed[0].sender.name, "live");
  assert.equal(rooms.get(live.roomId), null);
  assert.ok(rooms.get(survivor.roomId));

  // Sweep returns expired rooms (host closes their sockets) with both peers.
  const s2 = {}, r2 = {};
  const b = rooms.create(s2);
  rooms.join(b.roomId, r2);
  t = 15998;
  assert.ok(rooms.get(b.roomId));
  t = 15999;
  const removed2 = rooms.sweep();
  assert.deepEqual(removed2.map((x) => x.roomId).sort(), [survivor.roomId, b.roomId].sort());
  const sweptB = removed2.find((x) => x.roomId === b.roomId);
  assert.equal(sweptB.sender, s2);
  assert.equal(sweptB.receiver, r2);
  assert.equal(sweptB.expiresAt, 15999);
  assert.equal(rooms.get(b.roomId), null);
  assert.equal(rooms.sweep().length, 0);

  // Fresh room created after sweep stays live.
  const fresh = rooms.create({ name: "fresh" });
  assert.equal(fresh.expiresAt, 20999);
  assert.ok(rooms.get(fresh.roomId));
  assert.equal(rooms.sweep().length, 0);
});

test("leave on close removes the whole room", () => {
  const rooms = createRooms({ now: () => 0 });
  const sender = {}, receiver = {};

  const { roomId } = rooms.create(sender);
  rooms.join(roomId, receiver);
  assert.equal(rooms.leave(sender), true);
  assert.equal(rooms.get(roomId), null);
  assert.equal(rooms.join(roomId, {}).error, "not_found");
  assert.equal(rooms.relay(receiver, { type: "SIGNAL", payload: {} }).error, "not_in_room");
  assert.equal(rooms.leave(sender), false);

  const second = rooms.create(sender).roomId;
  rooms.join(second, receiver);
  assert.equal(rooms.leave(receiver), true);
  assert.equal(rooms.get(second), null);
  assert.equal(rooms.relay(sender, { type: "SIGNAL", payload: {} }).error, "not_in_room");
  assert.equal(rooms.leave({}), false);

  // Re-creating from the same socket replaces its old room.
  const old = rooms.create(sender).roomId;
  const neu = rooms.create(sender).roomId;
  if (old !== neu) assert.equal(rooms.get(old), null);
  assert.ok(rooms.get(neu));
});

test("per-IP sliding-window rate limit: 20 per minute", () => {
  let t = 0;
  const rooms = createRooms({ now: () => t });
  for (let i = 0; i < 10; i++) assert.equal(rooms.allow("1.2.3.4"), true, `hit ${i + 1}`);
  t = 30_000;
  for (let i = 0; i < 10; i++) assert.equal(rooms.allow("1.2.3.4"), true, `hit ${i + 11}`);
  assert.equal(rooms.allow("1.2.3.4"), false);
  assert.equal(rooms.allow("5.6.7.8"), true, "other IP unaffected");
  assert.equal(rooms.allow(undefined), true, "missing IP still bounded");

  t = 60_001; // the 10 hits at t=0 age out, the 10 at t=30s remain
  for (let i = 0; i < 10; i++) assert.equal(rooms.allow("1.2.3.4"), true, `refill ${i + 1}`);
  assert.equal(rooms.allow("1.2.3.4"), false);
  t = 90_000; // the t=30s batch ages out (cutoff 30000, strict >)
  assert.equal(rooms.allow("1.2.3.4"), true);

  // sweep prunes idle IP buckets without lifting an active window
  const t2 = 90_000;
  assert.equal(rooms.allow("1.2.3.4", t2), true);
  rooms.sweep();
  assert.equal(rooms.allow("1.2.3.4", t2), true);
});

// --- dev host smoke tests -------------------------------------------------

function wsClient(url, origin) {
  const ws = origin === undefined ? new WebSocket(url) : new WebSocket(url, { origin });
  const messages = [];
  const waiters = [];
  const closeInfo = { code: null, reason: null, ended: false };
  const closeWaiters = [];
  ws.on("message", (data, isBinary) => {
    const msg = isBinary ? data : JSON.parse(data.toString("utf8"));
    const waiter = waiters.shift();
    if (waiter) waiter(msg);
    else messages.push(msg);
  });
  ws.on("error", () => {});
  ws.on("close", (code, reason) => {
    closeInfo.code = code;
    closeInfo.reason = reason.toString();
    closeInfo.ended = true;
    while (closeWaiters.length) closeWaiters.shift()(closeInfo);
  });
  const opened = new Promise((resolve, reject) => {
    ws.once("open", resolve);
    ws.once("unexpected-response", (_req, res) => {
      const err = new Error(`unexpected response ${res.statusCode}`);
      err.statusCode = res.statusCode;
      res.resume();
      reject(err);
    });
    ws.once("error", (err) => {
      err.statusCode ??= -1;
      reject(err);
    });
  });
  return {
    ws,
    opened,
    send: (msg) => ws.send(typeof msg === "string" ? msg : JSON.stringify(msg)),
    next: (timeoutMs = 2000) =>
      messages.length
        ? Promise.resolve(messages.shift())
        : new Promise((resolve, reject) => {
            const timer = setTimeout(() => reject(new Error("timeout waiting for ws message")), timeoutMs);
            waiters.push((msg) => {
              clearTimeout(timer);
              resolve(msg);
            });
          }),
    closed: (timeoutMs = 2000) =>
      closeInfo.ended
        ? Promise.resolve(closeInfo)
        : new Promise((resolve, reject) => {
            const timer = setTimeout(() => reject(new Error("timeout waiting for ws close")), timeoutMs);
            closeWaiters.push((info) => {
              clearTimeout(timer);
              resolve(info);
            });
          }),
    close: () => ws.close(),
    terminate: () => ws.terminate(),
  };
}

async function startHttpServer() {
  const server = http.createServer((req, res) => {
    res.writeHead(404);
    res.end();
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  return {
    server,
    port,
    url: `ws://127.0.0.1:${port}/ws-signal`,
    origin: `http://127.0.0.1:${port}`,
    stop: () => new Promise((resolve) => server.close(resolve)),
  };
}

test("originAllowed: same host, loopback dev, configured allowlist", () => {
  assert.equal(originAllowed("http://127.0.0.1:5299", "127.0.0.1:5299"), true);
  assert.equal(originAllowed("https://app.example", "127.0.0.1:5299", "https://app.example"), true);
  assert.equal(originAllowed("https://other.example", "127.0.0.1:5299", ["https://a.example", "https://other.example"]), true);
  assert.equal(originAllowed("http://localhost:5299", "127.0.0.1:5299"), true);
  assert.equal(originAllowed("http://127.0.0.1:1234", "192.168.1.5:5299"), false);
  assert.equal(originAllowed("https://evil.example", "127.0.0.1:5299", "https://app.example"), false);
  assert.equal(originAllowed(undefined, "127.0.0.1:5299"), false);
  assert.equal(originAllowed("null", "127.0.0.1:5299"), false);
  assert.equal(originAllowed("file://", "127.0.0.1:5299"), false);
});

test("attachSignaling smoke on a Node http server with ws clients", async () => {
  const { server, url: wsUrl, origin: sameOrigin, stop } = await startHttpServer();
  const host = attachSignaling(server, { origins: ["https://app.example"] });
  const clients = [];
  const open = async (o, u = wsUrl) => {
    const c = wsClient(u, o);
    clients.push(c);
    await c.opened;
    return c;
  };
  try {
    const a = await open(sameOrigin);
    const b = await open(sameOrigin);

    a.send({ type: "CREATE_ROOM" });
    const created = await a.next();
    assert.equal(created.type, "ROOM_CREATED");
    assert.match(created.roomId, /^[A-Z2-9]{6}$/);
    assert.equal(typeof created.expiresAt, "number");
    assert.equal(host.rooms.get(created.roomId).sender !== undefined, true);

    // relay before anyone joined
    a.send({ type: "SIGNAL", payload: { sdp: "early" } });
    const noPeer = await a.next();
    assert.equal(noPeer.type, "ERROR");
    assert.equal(noPeer.code, "no_peer");

    // join -> both peers notified
    b.send({ type: "JOIN_ROOM", roomId: created.roomId });
    const peerA = await a.next();
    const peerB = await b.next();
    assert.equal(peerA.type, "PEER_JOINED");
    assert.equal(peerA.roomId, created.roomId);
    assert.equal(peerB.type, "PEER_JOINED");
    assert.equal(peerB.roomId, created.roomId);

    // relay both ways; preserves payload and optional pc tag
    a.send({ type: "SIGNAL", payload: { sdp: "offer", pc: 1 }, pc: 2 });
    assert.deepEqual(await b.next(), { type: "SIGNAL", payload: { sdp: "offer", pc: 1 }, pc: 2 });
    b.send({ type: "SIGNAL", payload: { sdp: "answer" } });
    assert.deepEqual(await a.next(), { type: "SIGNAL", payload: { sdp: "answer" } });

    // third peer -> room_full
    const c = await open(sameOrigin);
    c.send({ type: "JOIN_ROOM", roomId: created.roomId });
    const full = await c.next();
    assert.equal(full.type, "ERROR");
    assert.equal(full.code, "room_full");

    // unknown room -> ERROR not_found
    c.send({ type: "JOIN_ROOM", roomId: "ZZZZZZ" });
    const unknown = await c.next();
    assert.equal(unknown.type, "ERROR");
    assert.equal(unknown.code, "not_found");

    // malformed messages -> ERROR
    c.send("not json");
    assert.equal((await c.next()).code, "invalid_json");
    c.send({ type: "NOPE" });
    assert.equal((await c.next()).code, "invalid_type");
    c.send({ type: "SIGNAL", payload: [] });
    assert.equal((await c.next()).code, "invalid_payload");
    c.send("[1,2]");
    assert.equal((await c.next()).code, "invalid_message");
    c.close();

    // oversize -> close 1009
    const d = await open(sameOrigin);
    d.send(JSON.stringify({ type: "SIGNAL", payload: { pad: "x".repeat(17 * 1024) } }));
    const dClosed = await d.closed();
    assert.equal(dClosed.code, 1009);

    // an unexpected close detaches the peer and keeps the room for reattach
    b.close();
    const detached = await a.next();
    assert.equal(detached.type, "PEER_DETACHED");
    a.send({ type: "SIGNAL", payload: { sdp: "late" } });
    const late = await a.next();
    assert.equal(late.type, "ERROR");
    assert.equal(late.code, "peer_offline");
    // explicit LEAVE drops the room immediately
    a.send({ type: "LEAVE" });
    await waitFor(() => host.rooms.get(created.roomId) === null);
    a.close();

    // configured origin accepted; foreign and missing origins refused
    const good = await open("https://app.example");
    good.close();
    const bad = wsClient(wsUrl, "https://evil.example");
    clients.push(bad);
    await assert.rejects(bad.opened, (err) => err.statusCode === 403);
    bad.terminate();
    const missing = wsClient(wsUrl);
    clients.push(missing);
    await assert.rejects(missing.opened, (err) => err.statusCode === 403);
    missing.terminate();

    // rate limit: exhaust this IP's window, next upgrade gets 429
    let denied = false;
    for (let i = 0; i < 30; i++) {
      if (!host.rooms.allow("127.0.0.1")) {
        denied = true;
        break;
      }
    }
    assert.equal(denied, true);
    const limited = wsClient(wsUrl, sameOrigin);
    clients.push(limited);
    await assert.rejects(limited.opened, (err) => err.statusCode === 429);
    limited.terminate();
  } finally {
    for (const c of clients) {
      try {
        c.terminate();
      } catch {
        // ignore
      }
    }
    host.close();
    await stop();
  }
});

test("attachSignaling sweep closes sockets of expired rooms", async () => {
  const { server, url, origin } = await startHttpServer();
  const handle = attachSignaling(server, { ttlMs: 200, sweepMs: 15 });
  const a = wsClient(url, origin);
  const b = wsClient(url, origin);
  try {
    await Promise.all([a.opened, b.opened]);
    a.send({ type: "CREATE_ROOM" });
    const created = await a.next();
    b.send({ type: "JOIN_ROOM", roomId: created.roomId });
    await a.next();
    await b.next();
    const [ca, cb] = await Promise.all([a.closed(3000), b.closed(3000)]);
    assert.equal(ca.code, 1000);
    assert.equal(cb.code, 1000);
    assert.equal(ca.reason, "room expired");
    assert.equal(handle.rooms.get(created.roomId), null);
  } finally {
    a.terminate();
    b.terminate();
    handle.close();
    await new Promise((resolve) => server.close(resolve));
  }
});
