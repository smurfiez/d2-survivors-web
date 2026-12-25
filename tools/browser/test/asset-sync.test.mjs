import test from "node:test";
import assert from "node:assert/strict";
import { fakeDirHandle } from "./helpers/fake-opfs.mjs";
import {
  activate,
  genPath,
  newGeneration,
  readActive,
  readOpfsFile,
  writeOpfsFile,
} from "../shim/opfs.js";
import { buildManifest, exportPack } from "../shim/asset-pack.mjs";
import { createPackWorker } from "../shim/asset-pack.worker.js";
import {
  BUFFERED_LOW_THRESHOLD,
  CONNECT_TIMEOUT_MS,
  ICE_SERVERS,
  MAX_BUFFERED_AMOUNT,
  MAX_CHUNK_SIZE,
  SYNC_VERSION,
  candidatePairTypes,
  chunkSizeFor,
  clearSyncStaging,
  connectSignaling,
  createStagingStore,
  isLanAddress,
  isLanCandidate,
  lanOnlySdp,
  makeMeta,
  parseControlMessage,
  preferParallel,
  receiveAssets,
  sendAssets,
  splitRanges,
} from "../shim/asset-sync.js";

const enc = new TextEncoder();
const dec = new TextDecoder();

// ---------------------------------------------------------------------------
// Fake OPFS root (fake-opfs.mjs + the createWritable() writeOpfsFile needs)
// ---------------------------------------------------------------------------

function wrapFile(raw, state, path) {
  return {
    kind: "file",
    get name() {
      return raw.name;
    },
    getFile() {
      return raw.getFile();
    },
    createSyncAccessHandle() {
      return raw.createSyncAccessHandle();
    },
    async createWritable() {
      let buf = new Uint8Array(0);
      const append = (data) => {
        let bytes;
        if (typeof data === "string") bytes = enc.encode(data);
        else if (data instanceof Uint8Array) bytes = data.slice();
        else bytes = new Uint8Array(data).slice();
        const next = new Uint8Array(buf.length + bytes.length);
        next.set(buf);
        next.set(bytes, buf.length);
        buf = next;
      };
      return {
        async write(data) {
          append(data);
        },
        async close() {
          state.files.set(path, buf.slice());
        },
        async abort() {
          buf = new Uint8Array(0);
        },
      };
    },
  };
}

function wrapDir(raw, state, prefix = "") {
  const childPath = (name) => (prefix ? `${prefix}/${name}` : name);
  const wrapped = {
    kind: "directory",
    get name() {
      return raw.name;
    },
    async getDirectoryHandle(name, opts) {
      return wrapDir(await raw.getDirectoryHandle(name, opts), state, childPath(name));
    },
    async getFileHandle(name, opts) {
      return wrapFile(await raw.getFileHandle(name, opts), state, childPath(name));
    },
    removeEntry(name, opts) {
      return raw.removeEntry(name, opts);
    },
    async *entries() {
      for await (const [name, handle] of raw.entries()) {
        const rel = childPath(name);
        yield [name, handle.kind === "directory" ? wrapDir(handle, state, rel) : wrapFile(handle, state, rel)];
      }
    },
    async *keys() {
      for await (const name of raw.keys()) yield name;
    },
    async *values() {
      for await (const [, handle] of wrapped.entries()) yield handle;
    },
    [Symbol.asyncIterator]() {
      return wrapped.entries();
    },
  };
  return wrapped;
}

function makeRoot() {
  const state = { files: new Map(), dirs: new Set([""]) };
  const root = wrapDir(fakeDirHandle(state), state);
  return { root, state };
}

function concatBytes(list) {
  const out = new Uint8Array(list.reduce((sum, part) => sum + part.length, 0));
  let off = 0;
  for (const part of list) {
    out.set(part, off);
    off += part.length;
  }
  return out;
}

async function seedActive(root, files, build) {
  const gen = await newGeneration(root, { build });
  const map = new Map();
  for (const [path, value] of Object.entries(files)) {
    const bytes = typeof value === "string" ? enc.encode(value) : value;
    map.set(path, bytes);
    await writeOpfsFile(root, `${genPath(gen)}/${path}`, bytes);
  }
  const { manifest, manifestHash } = await buildManifest(map, { build });
  await activate(root, { gen, build, manifestHash });
  return { gen, manifest, manifestHash };
}

async function exportPackBytes(root) {
  const parts = [];
  const result = await exportPack(root, (chunk) => {
    parts.push(chunk.slice());
  });
  return { bytes: concatBytes(parts), manifestHash: result.manifestHash, totalBytes: result.totalBytes };
}

function listGens(state) {
  return [...state.dirs].filter((dir) => /^d2\/g-[^/]+$/.test(dir)).sort();
}

function makeBytes(length, seed = 1) {
  const out = new Uint8Array(length);
  for (let i = 0; i < length; i++) out[i] = (i * 31 + seed * 17) & 0xff;
  return out;
}

const settle = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitFor(predicate, { timeout = 2000, interval = 1 } = {}) {
  const deadline = Date.now() + timeout;
  for (;;) {
    const value = predicate();
    if (value) return value;
    if (Date.now() > deadline) throw new Error("waitFor timed out");
    await settle(interval);
  }
}

async function withDeadline(promise, ms, label = "operation") {
  let timer;
  try {
    return await Promise.race([
      promise,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error(`timed out: ${label}`)), ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

// Wrap an OPFS root so every file read waits delayMs (simulates a slow export).
function makeSlowRoot(root, delayMs) {
  const wrapFile = (handle) => ({
    kind: "file",
    async getFile() {
      const file = await handle.getFile();
      return {
        size: file.size,
        async arrayBuffer() {
          await settle(delayMs);
          return file.arrayBuffer();
        },
        async text() {
          await settle(delayMs);
          return file.text();
        },
      };
    },
  });
  const wrap = (dir) => {
    const wrapped = {
      kind: "directory",
      async getDirectoryHandle(name, opts) {
        return wrap(await dir.getDirectoryHandle(name, opts));
      },
      async getFileHandle(name, opts) {
        return wrapFile(await dir.getFileHandle(name, opts));
      },
      removeEntry(name, opts) {
        return dir.removeEntry(name, opts);
      },
      async *entries() {
        for await (const [name, handle] of dir.entries()) {
          yield [name, handle.kind === "directory" ? wrap(handle) : wrapFile(handle)];
        }
      },
      async *keys() {
        for await (const name of dir.keys()) yield name;
      },
      async *values() {
        for await (const [, handle] of wrapped.entries()) yield handle;
      },
      [Symbol.asyncIterator]() {
        return wrapped.entries();
      },
    };
    return wrapped;
  };
  return wrap(root);
}

// Worker whose messages are controlled by the test (no OPFS writes), for
// deterministic post-EOF close/error scenarios.
function makeControllableWorkerFactory() {
  const workers = [];
  const factory = () => {
    const listeners = [];
    let terminated = false;
    const worker = {
      posts: [],
      terminated: false,
      postMessage(message) {
        if (terminated) return;
        worker.posts.push(message);
      },
      addEventListener(type, fn) {
        if (type === "message") listeners.push(fn);
      },
      removeEventListener(type, fn) {
        const i = listeners.indexOf(fn);
        if (i >= 0) listeners.splice(i, 1);
      },
      terminate() {
        terminated = true;
        worker.terminated = true;
      },
      emit(message) {
        if (terminated) return;
        queueMicrotask(() => {
          if (terminated) return;
          const event = { data: message };
          for (const fn of [...listeners]) fn(event);
        });
      },
    };
    workers.push(worker);
    return worker;
  };
  factory.workers = workers;
  return factory;
}

// ---------------------------------------------------------------------------
// Fake signaling host (in-memory /ws-signal relay speaking the N2 protocol)
// ---------------------------------------------------------------------------

function createSignalingHub() {
  const rooms = new Map();
  let roomSeq = 0;
  const sockets = [];

  class FakeWebSocket {
    constructor(url) {
      this.url = url;
      this.readyState = 0;
      this.sent = [];
      this.closed = false;
      this.closeCalls = 0;
      this.listeners = new Map();
      sockets.push(this);
      queueMicrotask(() => {
        if (this.readyState !== 0) return;
        this.readyState = 1;
        this.emit("open", {});
      });
    }
    addEventListener(type, fn) {
      let set = this.listeners.get(type);
      if (!set) {
        set = new Set();
        this.listeners.set(type, set);
      }
      set.add(fn);
    }
    removeEventListener(type, fn) {
      this.listeners.get(type)?.delete(fn);
    }
    emit(type, event) {
      const set = this.listeners.get(type);
      if (set) for (const fn of [...set]) fn(event);
    }
    send(text) {
      if (this.readyState !== 1) throw new Error("socket is not open");
      this.sent.push(text);
      hub.receive(this, text);
    }
    close(code = 1000, reason = "") {
      this.closeCalls++;
      if (this.readyState === 3) return;
      this.readyState = 3;
      this.closed = true;
      hub.leave(this);
      this.emit("close", { code, reason });
    }
    deliver(msg) {
      const text = JSON.stringify(msg);
      queueMicrotask(() => {
        if (this.readyState !== 1) return;
        this.emit("message", { data: text });
      });
    }
  }

  const hub = {
    WebSocket: FakeWebSocket,
    rooms,
    sockets,
    sentMessages(socket) {
      return socket.sent.map((text) => JSON.parse(text));
    },
    leave(socket) {
      if (socket.roomId && rooms.get(socket.roomId)) {
        rooms.delete(socket.roomId);
        socket.roomId = null;
      }
    },
    receive(socket, text) {
      let msg;
      try {
        msg = JSON.parse(text);
      } catch {
        socket.deliver({ type: "ERROR", code: "invalid_json", message: "bad json" });
        return;
      }
      if (msg.type === "CREATE_ROOM") {
        if (socket.roomId) hub.leave(socket);
        const roomId = `ROOM${String(++roomSeq).padStart(2, "0")}`;
        rooms.set(roomId, { roomId, sender: socket, receiver: null });
        socket.roomId = roomId;
        socket.deliver({ type: "ROOM_CREATED", roomId, expiresAt: Date.now() + 120000 });
        return;
      }
      if (msg.type === "JOIN_ROOM") {
        const roomId = String(msg.roomId ?? msg.code ?? "").trim().toUpperCase();
        const room = rooms.get(roomId);
        if (!room) {
          socket.deliver({ type: "ERROR", code: "not_found", message: "room not found or expired" });
          return;
        }
        if (room.receiver && room.receiver !== socket) {
          socket.deliver({ type: "ERROR", code: "room_full", message: "room already has two peers" });
          return;
        }
        room.receiver = socket;
        socket.roomId = roomId;
        room.sender.deliver({ type: "PEER_JOINED", roomId });
        socket.deliver({ type: "PEER_JOINED", roomId });
        return;
      }
      if (msg.type === "SIGNAL") {
        const room = socket.roomId ? rooms.get(socket.roomId) : null;
        if (!room) {
          socket.deliver({ type: "ERROR", code: "not_in_room", message: "not in a room" });
          return;
        }
        const to = socket === room.sender ? room.receiver : room.sender;
        if (!to) {
          socket.deliver({ type: "ERROR", code: "no_peer", message: "no peer has joined yet" });
          return;
        }
        const out = { type: "SIGNAL", payload: msg.payload };
        if (msg.pc !== undefined) out.pc = msg.pc;
        to.deliver(out);
        return;
      }
      socket.deliver({ type: "ERROR", code: "invalid_type", message: "unknown type" });
    },
  };
  return hub;
}

async function makeRoomPair(hub) {
  const sender = connectSignaling("ws://fake/ws-signal", { WebSocket: hub.WebSocket });
  const receiver = connectSignaling("ws://fake/ws-signal", { WebSocket: hub.WebSocket });
  const { roomId } = await sender.createRoom();
  return { sender, receiver, roomId };
}

// ---------------------------------------------------------------------------
// Fake RTCPeerConnection / RTCDataChannel pair
// ---------------------------------------------------------------------------

function withSdpCandidateLines(base, lines) {
  if (!Array.isArray(lines) || lines.length === 0) return base;
  return [base, ...lines.map((line) => `a=${String(line).replace(/^a=/, "")}`)].join("\r\n");
}

function candidateText(candidate) {
  return candidate && typeof candidate === "object" ? candidate.candidate : candidate;
}

function makeFakeWebRTC(initial = {}) {
  const state = {
    options: {
      maxMessageSize: 65536,
      emitCandidates: true,
      candidateType: "host",
      remoteCandidateType: "host",
      neverConnect: false,
      autoDrain: true,
      onChannel: null,
      ...initial,
    },
    seq: 0,
    instances: [],
    byId: new Map(),
    channels: [],
  };

  function deliverToPeer(peer, copy) {
    peer.peerMessage(copy);
  }

  class FakeDataChannel {
    constructor(owner, label, opts, side) {
      this.owner = owner;
      this.label = label;
      this.ordered = opts?.ordered;
      this.side = side;
      this.readyState = "connecting";
      this.binaryType = "blob";
      this.bufferedAmount = 0;
      this.bufferedAmountLowThreshold = 0;
      this.autoDrain = state.options.autoDrain;
      this.peer = null;
      this.listeners = new Map();
      this.received = [];
      this.sent = [];
      this.held = [];
      this.holdDelivery = false;
      state.channels.push(this);
    }
    addEventListener(type, fn) {
      let set = this.listeners.get(type);
      if (!set) {
        set = new Set();
        this.listeners.set(type, set);
      }
      set.add(fn);
    }
    removeEventListener(type, fn) {
      this.listeners.get(type)?.delete(fn);
    }
    emit(type, event = {}) {
      const set = this.listeners.get(type);
      if (set) for (const fn of [...set]) fn(event);
      const prop = this[`on${type}`];
      if (typeof prop === "function") prop.call(this, event);
    }
    send(data) {
      if (this.readyState !== "open") throw new Error("data channel is not open");
      if (this.ordered !== true) throw new Error("data channel must be ordered");
      let copy;
      let bytes;
      if (typeof data === "string") {
        copy = data;
        bytes = enc.encode(data).length;
      } else if (data instanceof ArrayBuffer) {
        copy = data.slice(0);
        bytes = data.byteLength;
      } else if (ArrayBuffer.isView(data)) {
        const view = new Uint8Array(data.byteLength);
        view.set(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
        copy = view.buffer;
        bytes = data.byteLength;
      } else {
        throw new TypeError("unsupported fake send data");
      }
      this.sent.push(typeof copy === "string" ? copy : copy.slice(0));
      this.bufferedAmount += bytes;
      if (this.autoDrain) {
        queueMicrotask(() => this.drainTo(0));
      }
      const peer = this.peer;
      if (peer) {
        if (this.holdDelivery) this.held.push(copy);
        else deliverToPeer(peer, copy);
      }
    }
    drainTo(amount) {
      const prev = this.bufferedAmount;
      const next = Math.max(0, Math.min(prev, amount));
      this.bufferedAmount = next;
      if (prev > this.bufferedAmountLowThreshold && next <= this.bufferedAmountLowThreshold) {
        this.emit("bufferedamountlow", {});
      }
    }
    release() {
      const peer = this.peer;
      if (!peer) return;
      const items = this.held.splice(0);
      for (const copy of items) deliverToPeer(peer, copy);
    }
    peerMessage(copy) {
      this.received.push(copy);
      this.emit("message", { data: copy });
    }
    close() {
      if (this.readyState === "closed") return;
      this.readyState = "closing";
      const peer = this.peer;
      this.markClosed();
      if (peer && peer.readyState !== "closed") peer.markClosed();
    }
    markClosed() {
      if (this.readyState === "closed") return;
      this.readyState = "closed";
      this.emit("close", {});
    }
  }

  class FakeRTCPeerConnection {
    constructor(config) {
      this.config = config;
      this.id = ++state.seq;
      this.connectionState = "new";
      this.iceConnectionState = "new";
      this.localDescription = null;
      this.remoteDescription = null;
      this.peer = null;
      this.closed = false;
      this.channels = [];
      this.iceCandidates = [];
      this.sctp = { maxMessageSize: state.options.maxMessageSize };
      state.instances.push(this);
      state.byId.set(this.id, this);
    }
    createDataChannel(label, opts) {
      const channel = new FakeDataChannel(this, label, opts, "creator");
      this.channels.push(channel);
      if (state.options.onChannel) state.options.onChannel(channel, this, "creator");
      return channel;
    }
    async createOffer() {
      return {
        type: "offer",
        sdp: withSdpCandidateLines(`fake-offer:${this.id}`, state.options.sdpCandidateLines),
      };
    }
    async createAnswer() {
      return {
        type: "answer",
        sdp: withSdpCandidateLines(`fake-answer:${this.id}`, state.options.sdpCandidateLines),
      };
    }
    async setLocalDescription(desc) {
      this.localDescription = desc;
      if (state.options.emitCandidates && typeof this.onicecandidate === "function") {
        const lines = Array.isArray(state.options.candidateLines)
          ? state.options.candidateLines
          : [`candidate:${this.id} 1 udp 2122260223 10.0.0.${this.id % 250} 5000 typ host`];
        for (const candidate of lines) {
          this.onicecandidate({
            candidate: {
              candidate: String(candidate).replace(/^a=/, ""),
              sdpMid: "0",
              sdpMLineIndex: 0,
            },
          });
        }
      }
    }
    async setRemoteDescription(desc) {
      this.remoteDescription = desc;
      if (desc.type === "answer") {
        const id = Number(String(desc.sdp).split(/\r?\n/, 1)[0].split(":")[1]);
        const other = state.byId.get(id);
        if (other && other !== this && !this.peer) this.link(other);
      }
    }
    async addIceCandidate(candidate) {
      this.iceCandidates.push(candidate);
    }
    async getStats() {
      const local = state.options.candidateType;
      const remote = state.options.remoteCandidateType;
      return new Map([
        ["T1", { id: "T1", type: "transport", selectedCandidatePairId: "CP1" }],
        [
          "CP1",
          {
            id: "CP1",
            type: "candidate-pair",
            localCandidateId: "L1",
            remoteCandidateId: "R1",
            state: "succeeded",
            nominated: true,
            selected: true,
          },
        ],
        ["L1", { id: "L1", type: "local-candidate", candidateType: local }],
        ["R1", { id: "R1", type: "remote-candidate", candidateType: remote }],
      ]);
    }
    link(other) {
      // `this` is the sender/offerer peer, `other` the receiver/answerer.
      this.peer = other;
      other.peer = this;
      queueMicrotask(() => {
        if (this.closed || other.closed) return;
        if (state.options.neverConnect) return;
        this.connectionState = "connected";
        other.connectionState = "connected";
        this.emitConnectionState();
        other.emitConnectionState();
        for (const creator of [...this.channels]) {
          if (creator.side !== "creator") continue;
          const mirrored = new FakeDataChannel(other, creator.label, { ordered: creator.ordered }, "mirrored");
          other.channels.push(mirrored);
          creator.peer = mirrored;
          mirrored.peer = creator;
          if (state.options.onChannel) state.options.onChannel(mirrored, other, "mirrored");
          creator.readyState = "open";
          mirrored.readyState = "open";
          if (typeof other.ondatachannel === "function") other.ondatachannel({ channel: mirrored });
          queueMicrotask(() => {
            if (creator.readyState === "open") creator.emit("open", {});
            if (mirrored.readyState === "open") mirrored.emit("open", {});
          });
        }
      });
    }
    emitConnectionState() {
      if (typeof this.onconnectionstatechange === "function") this.onconnectionstatechange({});
    }
    close() {
      if (this.closed) return;
      this.closed = true;
      for (const channel of [...this.channels]) {
        const peer = channel.peer;
        channel.close();
        if (peer && peer.readyState !== "closed") peer.close();
      }
      this.connectionState = "closed";
    }
  }

  return {
    RTCPeerConnection: FakeRTCPeerConnection,
    state,
    instances: state.instances,
    channels: state.channels,
  };
}

// ---------------------------------------------------------------------------
// Fake pack worker: the real N3 worker protocol over the R3 codec on fake OPFS
// ---------------------------------------------------------------------------

function makeFakeWorkerFactory(root) {
  const workers = [];
  const factory = ({ root: injectedRoot } = {}) => {
    const listeners = [];
    let terminated = false;
    const worker = {
      terminated: false,
      posts: [],
      addEventListener(type, fn) {
        if (type === "message") listeners.push(fn);
      },
      removeEventListener(type, fn) {
        const i = listeners.indexOf(fn);
        if (i >= 0) listeners.splice(i, 1);
      },
      postMessage(message) {
        if (terminated) return;
        worker.posts.push(message);
        packs.handleMessage(message);
      },
      terminate() {
        terminated = true;
        worker.terminated = true;
      },
    };
    const packs = createPackWorker({
      root: injectedRoot ?? root,
      post(message) {
        if (terminated) return;
        queueMicrotask(() => {
          if (terminated) return;
          const event = { data: message };
          for (const fn of [...listeners]) fn(event);
          if (typeof worker.onmessage === "function") worker.onmessage(event);
        });
      },
    });
    workers.push(worker);
    return worker;
  };
  factory.workers = workers;
  return factory;
}

// ---------------------------------------------------------------------------
// Small decode helpers for assertions
// ---------------------------------------------------------------------------

function receivedTexts(channel) {
  return channel.received
    .filter((item) => typeof item === "string")
    .map((text) => parseControlMessage(text))
    .filter(Boolean);
}

function receivedBinaryParts(channel) {
  return channel.received
    .filter((item) => item instanceof ArrayBuffer)
    .map((buf) => new Uint8Array(buf));
}

// ---------------------------------------------------------------------------
// Pure helpers / tuning
// ---------------------------------------------------------------------------

test("tuning constants, empty ICE_SERVERS and preferParallel mapping", () => {
  assert.equal(SYNC_VERSION, 1);
  assert.equal(MAX_CHUNK_SIZE, 65536);
  assert.equal(MAX_BUFFERED_AMOUNT, 1048576);
  assert.equal(BUFFERED_LOW_THRESHOLD, 262144);
  assert.equal(CONNECT_TIMEOUT_MS, 8000);
  assert.deepEqual(ICE_SERVERS, []);

  // unknown / fast -> 1; 1..<3 MB/s -> 2; <1 MB/s -> 4.
  assert.equal(preferParallel(undefined), 1);
  assert.equal(preferParallel(null), 1);
  assert.equal(preferParallel(Number.NaN), 1);
  assert.equal(preferParallel(Number.POSITIVE_INFINITY), 1);
  assert.equal(preferParallel(10), 1);
  assert.equal(preferParallel(3), 1);
  assert.equal(preferParallel(2.99), 2);
  assert.equal(preferParallel(1), 2);
  assert.equal(preferParallel(0.99), 4);
  assert.equal(preferParallel(0), 4);
});

test("chunkSizeFor, splitRanges and META / control message helpers", () => {
  assert.equal(chunkSizeFor({ sctp: { maxMessageSize: 16384 } }), 16384);
  assert.equal(chunkSizeFor({ sctp: { maxMessageSize: 262144 } }), 65536);
  assert.equal(chunkSizeFor({ sctp: { maxMessageSize: 65536 } }), 65536);
  assert.equal(chunkSizeFor({ sctp: null }), 65536);
  assert.equal(chunkSizeFor({}), 65536);
  assert.equal(chunkSizeFor({ sctp: { maxMessageSize: 0 } }), 65536);

  for (const count of [1, 2, 4]) {
    const ranges = splitRanges(1000, count);
    assert.equal(ranges.length, count);
    assert.equal(ranges[0].start, 0);
    assert.equal(ranges.at(-1).end, 1000);
    for (let i = 0; i < count; i++) {
      assert.equal(ranges[i].index, i);
      assert.equal(ranges[i].count, count);
      assert.ok(ranges[i].start <= ranges[i].end);
      if (i > 0) assert.equal(ranges[i].start, ranges[i - 1].end);
      assert.equal(ranges[i].end - ranges[i].start, Math.floor(1000 / count) + (i < 1000 % count ? 1 : 0));
    }
  }
  const small = splitRanges(2, 4);
  assert.equal(small.reduce((sum, r) => sum + (r.end - r.start), 0), 2);
  assert.deepEqual(small.map((r) => [r.start, r.end]), [[0, 0], [0, 1], [1, 1], [1, 2]]);

  assert.deepEqual(makeMeta({ totalBytes: 10, manifestHash: "abc", offset: 0 }), {
    type: "META",
    version: 1,
    totalBytes: 10,
    manifestHash: "abc",
    offset: 0,
  });
  assert.deepEqual(
    makeMeta({
      totalBytes: 10,
      manifestHash: "abc",
      offset: 4,
      range: { index: 1, count: 2, start: 4, end: 10 },
    }),
    {
      type: "META",
      version: 1,
      totalBytes: 10,
      manifestHash: "abc",
      offset: 4,
      range: { index: 1, count: 2, start: 4, end: 10 },
    },
  );

  assert.deepEqual(parseControlMessage("EOF"), { type: "EOF" });
  assert.deepEqual(parseControlMessage('{"type":"EOF"}'), { type: "EOF" });
  assert.deepEqual(parseControlMessage('{"type":"META","offset":2}'), { type: "META", offset: 2 });
  assert.equal(parseControlMessage(""), null);
  assert.equal(parseControlMessage("not json"), null);
  assert.equal(parseControlMessage("[]"), null);
  assert.equal(parseControlMessage(null), null);
});

test("candidatePairTypes identifies host vs relayed/srflx selected pairs", () => {
  const make = (localType, remoteType) =>
    new Map([
      ["T1", { id: "T1", type: "transport", selectedCandidatePairId: "CP1" }],
      [
        "CP1",
        {
          id: "CP1",
          type: "candidate-pair",
          localCandidateId: "L1",
          remoteCandidateId: "R1",
          state: "succeeded",
          nominated: true,
        },
      ],
      ["L1", { id: "L1", type: "local-candidate", candidateType: localType }],
      ["R1", { id: "R1", type: "remote-candidate", candidateType: remoteType }],
    ]);
  assert.deepEqual(candidatePairTypes(make("host", "host")), {
    localType: "host",
    remoteType: "host",
    host: true,
  });
  const srflx = candidatePairTypes(make("host", "srflx"));
  assert.equal(srflx.host, false);
  assert.equal(srflx.remoteType, "srflx");
  assert.equal(candidatePairTypes(new Map()), null);
  assert.equal(candidatePairTypes(null), null);
});

test("isLanAddress accepts private LAN, loopback, link-local, ULA and mDNS addresses", () => {
  for (const address of [
    "10.0.0.5",
    "172.16.0.1",
    "172.31.255.254",
    "192.168.1.20",
    "127.0.0.1",
    "169.254.10.2",
    "::1",
    "fc00::1",
    "fd12:3456::1",
    "fe80::1",
    "fe80::1%en0",
    "::ffff:192.168.1.5",
    "laptop.local",
  ]) {
    assert.equal(isLanAddress(address), true, `expected ${JSON.stringify(address)} to be LAN`);
  }
});

test("isLanAddress rejects public and malformed addresses", () => {
  for (const address of [
    "8.8.8.8",
    "1.1.1.1",
    "172.15.255.255",
    "172.32.0.1",
    "192.169.0.1",
    "100.64.0.1",
    "203.0.113.9",
    "2001:4860:4860::8888",
    "example.com",
    "",
    null,
    "999.1.1.1",
  ]) {
    assert.equal(isLanAddress(address), false, `expected ${JSON.stringify(address)} not to be LAN`);
  }
});

test("isLanCandidate accepts only LAN host candidates", () => {
  const lanHost = "candidate:1 1 udp 2122260223 192.168.1.5 5000 typ host";
  assert.equal(isLanCandidate({ candidate: lanHost }), true);
  assert.equal(isLanCandidate(lanHost), true);
  assert.equal(isLanCandidate("candidate:2 1 udp 1 abc.local 5000 typ host"), true);
  assert.equal(isLanCandidate("candidate:3 1 udp 1 fd12:3456::1 5000 typ host"), true);
  assert.equal(
    isLanCandidate("a=candidate:4 1 udp 2122260223 10.1.2.3 5000 typ host"),
    true,
  );

  for (const candidate of [
    { candidate: "candidate:5 1 udp 2122260223 8.8.8.8 5000 typ host" },
    "candidate:6 1 udp 1686052607 192.168.1.5 5000 typ srflx raddr 192.168.1.5 rport 5000",
    "candidate:7 1 udp 2122260223 192.168.1.5 5000 typ prflx raddr 192.168.1.5 rport 5000",
    "candidate:8 1 udp 41885439 203.0.113.9 5000 typ relay raddr 203.0.113.9 rport 5000",
    "candidate:9 1 udp 2122260223 5000 typ host",
    "candidate:10 1 udp 2122260223  5000 typ host",
    "",
    null,
    undefined,
    "not a candidate",
  ]) {
    assert.equal(
      isLanCandidate(candidate),
      false,
      `expected ${JSON.stringify(candidate)} not to be a LAN candidate`,
    );
  }
});

test("lanOnlySdp strips non-LAN a=candidate lines and preserves the rest", () => {
  const sdp = [
    "v=0",
    "o=- 1 2 IN IP4 127.0.0.1",
    "s=-",
    "t=0 0",
    "a=group:BUNDLE 0",
    "m=application 9 UDP/DTLS/SCTP webrtc-datachannel",
    "a=mid:0",
    "a=candidate:1 1 udp 2122260223 192.168.1.20 5000 typ host",
    "a=candidate:2 1 udp 2122260223 laptop.local 5001 typ host",
    "a=candidate:3 1 udp 2122260223 8.8.8.8 5002 typ host",
    "a=candidate:4 1 udp 1686052607 203.0.113.9 5003 typ srflx raddr 192.168.1.20 rport 5000",
    "a=candidate:5 1 udp 41885439 203.0.113.9 5004 typ relay raddr 203.0.113.9 rport 5000",
    "a=end-of-candidates",
    "",
  ].join("\r\n");
  const expected = [
    "v=0",
    "o=- 1 2 IN IP4 127.0.0.1",
    "s=-",
    "t=0 0",
    "a=group:BUNDLE 0",
    "m=application 9 UDP/DTLS/SCTP webrtc-datachannel",
    "a=mid:0",
    "a=candidate:1 1 udp 2122260223 192.168.1.20 5000 typ host",
    "a=candidate:2 1 udp 2122260223 laptop.local 5001 typ host",
    "a=end-of-candidates",
    "",
  ].join("\r\n");
  assert.equal(lanOnlySdp(sdp), expected);
  assert.equal(lanOnlySdp(""), "");
  assert.equal(lanOnlySdp(null), "");
  assert.equal(lanOnlySdp(undefined), "");
  assert.equal(lanOnlySdp(42), "");
  assert.equal(lanOnlySdp({}), "");
});

// ---------------------------------------------------------------------------
// Signaling client
// ---------------------------------------------------------------------------

test("connectSignaling creates/joins rooms, relays SIGNAL with pc tag and closes", async () => {
  const hub = createSignalingHub();
  const sender = connectSignaling("ws://fake/ws-signal", { WebSocket: hub.WebSocket });
  const receiver = connectSignaling("ws://fake/ws-signal", { WebSocket: hub.WebSocket });
  const received = [];
  const unsubscribe = receiver.onMessage((msg) => received.push(msg));

  const created = await sender.createRoom();
  assert.match(created.roomId, /^ROOM\d\d$/);
  assert.equal(typeof created.expiresAt, "number");
  assert.equal(sender.hasPeer(), false);

  // roomId (lowercase) is normalized; server sends PEER_JOINED to both peers.
  const joined = await receiver.joinRoom(created.roomId.toLowerCase());
  assert.deepEqual(joined, { roomId: created.roomId });

  sender.signal({ kind: "offer", sdp: "x" });
  sender.signal({ kind: "candidate", candidate: { candidate: "c" } }, 2);
  await waitFor(() => received.length >= 3);
  const signals = received.filter((msg) => msg.type === "SIGNAL");
  assert.equal(signals.length, 2);
  assert.deepEqual(signals[0], { type: "SIGNAL", payload: { kind: "offer", sdp: "x" } });
  assert.equal("pc" in signals[0], false);
  assert.deepEqual(signals[1], {
    type: "SIGNAL",
    payload: { kind: "candidate", candidate: { candidate: "c" } },
    pc: 2,
  });
  assert.ok(received.some((msg) => msg.type === "PEER_JOINED"));
  assert.ok(sender.hasPeer());
  assert.throws(() => sender.signal("nope"), /payload/);
  assert.throws(() => sender.signal({ ok: 1 }, 0), /pc/);

  unsubscribe();
  const before = received.length;
  sender.signal({ kind: "answer", sdp: "y" });
  await settle(10);
  assert.equal(received.length, before);

  // Errors surface with the server code.
  const third = connectSignaling("ws://fake/ws-signal", { WebSocket: hub.WebSocket });
  await assert.rejects(
    third.joinRoom(created.roomId),
    (err) => err.code === "room_full",
  );
  const stranger = connectSignaling("ws://fake/ws-signal", { WebSocket: hub.WebSocket });
  await assert.rejects(
    stranger.joinRoom("NOPE99"),
    (err) => err.code === "not_found",
  );
  third.close();
  stranger.close();

  // Closing the sender closes the socket and removes the room.
  sender.close();
  const senderSocket = hub.sockets[0];
  assert.equal(senderSocket.closed, true);
  assert.equal(senderSocket.readyState, 3);
  assert.equal(hub.rooms.size, 0);

  // A pending join rejects when closed before open.
  const late = connectSignaling("ws://fake/ws-signal", { WebSocket: hub.WebSocket });
  const pending = late.joinRoom("AAAAAA");
  late.close();
  await assert.rejects(pending, /closed/);
  receiver.close();
});

test("connectSignaling.close notifies listeners before clearing and wakes pending transfers", async () => {
  const hub = createSignalingHub();
  const sender = connectSignaling("ws://fake/ws-signal", { WebSocket: hub.WebSocket });
  await sender.createRoom();
  const received = [];
  sender.onMessage((msg) => received.push(msg));
  const source = makeRoot();
  await seedActive(source.root, { "a.json": "{}" }, "build-close-wake");
  const rtc = makeFakeWebRTC();
  const events = [];
  const started = Date.now();
  const sendPromise = sendAssets({
    ws: sender,
    root: source.root,
    onProgress: (event) => events.push(event),
    RTCPeerConnection: rtc.RTCPeerConnection,
    timeoutMs: 5000,
  });
  await settle(5);
  sender.close();
  const result = await withDeadline(sendPromise, 500, "sendAssets close wake");
  assert.deepEqual(result, { done: false, fallback: "manual" });
  assert.ok(Date.now() - started < 500);
  assert.ok(received.some((msg) => msg.type === "CLOSE"));
  assert.ok(events.some((e) => e.type === "fallback" && e.reason === "ws-closed"));

  // Receiver waiting for an offer wakes on close too.
  const pair = await makeRoomPair(hub);
  const dest = makeRoot();
  await seedActive(dest.root, { "old.json": "{}" }, "build-close-wake-dest");
  const recvEvents = [];
  const recvPromise = receiveAssets({
    ws: pair.receiver,
    roomId: pair.roomId,
    root: dest.root,
    joined: true,
    onProgress: (event) => recvEvents.push(event),
    workerFactory: makeFakeWorkerFactory(dest.root),
    RTCPeerConnection: rtc.RTCPeerConnection,
    timeoutMs: 5000,
    staging: createStagingStore(),
  });
  await settle(5);
  pair.receiver.close();
  const recvResult = await withDeadline(recvPromise, 500, "receiveAssets close wake");
  assert.deepEqual(recvResult, { manifestHash: null, fallback: "manual" });
  assert.ok(recvEvents.some((e) => e.type === "fallback" && e.reason === "ws-closed"));
  pair.sender.close();
});

test("sendAssets abort signal cancels quickly and closes signaling", async () => {
  const source = makeRoot();
  await seedActive(source.root, { "a.json": "{}" }, "build-abort-send");
  const hub = createSignalingHub();
  const sender = connectSignaling("ws://fake/ws-signal", { WebSocket: hub.WebSocket });
  await sender.createRoom();
  const controller = new AbortController();
  const rtc = makeFakeWebRTC();
  const started = Date.now();
  const sendPromise = sendAssets({
    ws: sender,
    root: source.root,
    signal: controller.signal,
    RTCPeerConnection: rtc.RTCPeerConnection,
    timeoutMs: 5000,
  });
  await settle(5);
  controller.abort();
  const result = await withDeadline(sendPromise, 500, "sendAssets abort");
  assert.deepEqual(result, { done: false, fallback: "manual", cancelled: true });
  assert.ok(Date.now() - started < 500);
  assert.equal(hub.sockets[0].closed, true);
});

test("receiveAssets abort mid-receive cancels the worker, leaves old active and no orphan gen", async () => {
  const source = makeRoot();
  const big = makeBytes(200000, 31);
  const seeded = await seedActive(
    source.root,
    { "a.json": '{"a":1}', "big.bin": big },
    "build-abort-recv",
  );
  const dest = makeRoot();
  const old = await seedActive(dest.root, { "old.json": '{"old":true}' }, "build-abort-old");
  const activeBefore = dest.state.files.get("d2/active.json").slice();
  const staging = createStagingStore();
  const factory = makeFakeWorkerFactory(dest.root);
  const hub = createSignalingHub();
  const { sender, receiver, roomId } = await makeRoomPair(hub);
  let creatorChannel = null;
  let binarySent = 0;
  const rtc = makeFakeWebRTC({
    onChannel(channel, _pc, side) {
      if (side !== "creator" || creatorChannel) return;
      creatorChannel = channel;
      const origSend = channel.send.bind(channel);
      channel.send = (data) => {
        if (typeof data !== "string") {
          if (binarySent > 0) channel.holdDelivery = true;
          binarySent++;
        }
        return origSend(data);
      };
    },
  });
  const controller = new AbortController();
  const recvPromise = receiveAssets({
    ws: receiver,
    roomId,
    root: dest.root,
    signal: controller.signal,
    workerFactory: factory,
    RTCPeerConnection: rtc.RTCPeerConnection,
    timeoutMs: 5000,
    staging,
  });
  const sendPromise = sendAssets({
    ws: sender,
    root: source.root,
    RTCPeerConnection: rtc.RTCPeerConnection,
    timeoutMs: 5000,
  });

  await waitFor(
    () =>
      staging.size === 1 &&
      listGens(dest.state).some((dir) => dir !== `d2/${old.gen}`),
    { timeout: 3000 },
  );
  assert.deepEqual(dest.state.files.get("d2/active.json"), activeBefore);

  controller.abort();
  const recvResult = await withDeadline(recvPromise, 1000, "receiveAssets abort");
  assert.deepEqual(recvResult, {
    manifestHash: null,
    fallback: "manual",
    cancelled: true,
  });
  assert.equal(staging.size, 0);
  await waitFor(() => listGens(dest.state).length === 1, { timeout: 2000 });
  assert.deepEqual(listGens(dest.state), [`d2/${old.gen}`]);
  assert.deepEqual(dest.state.files.get("d2/active.json"), activeBefore);
  assert.equal((await readActive(dest.root)).gen, old.gen);
  await waitFor(() => factory.workers[0]?.terminated === true, { timeout: 2000 });
  assert.ok(rtc.instances.every((pc) => pc.closed === true));

  sender.close();
  const sendResult = await withDeadline(sendPromise, 1000, "sendAssets after abort");
  assert.ok(
    sendResult.done === true || sendResult.fallback === "manual",
    "sender settles after receiver cancel",
  );
});

// ---------------------------------------------------------------------------
// End-to-end single-stream transfer
// ---------------------------------------------------------------------------

test("sendAssets/receiveAssets transfer a pack with META, chunks and EOF and close WS on connected", async () => {
  const source = makeRoot();
  const seeded = await seedActive(
    source.root,
    {
      "units/a.json": JSON.stringify({ units: [{ id: "u1" }] }),
      "img/pic.bin": makeBytes(12000, 3),
      "nested/z.json": '{"z":true}',
    },
    "build-sync-1",
  );
  const dest = makeRoot();
  const old = await seedActive(dest.root, { "old.json": '{"old":true}', "img/old.bin": makeBytes(64, 9) }, "build-old");
  const expectedPack = await exportPackBytes(source.root);
  assert.equal(expectedPack.manifestHash, seeded.manifestHash);
  assert.equal(expectedPack.totalBytes, seeded.manifest.totalBytes);
  assert.ok(expectedPack.bytes.length > 12000);

  const hub = createSignalingHub();
  const { sender, receiver, roomId } = await makeRoomPair(hub);
  const rtc = makeFakeWebRTC({ maxMessageSize: 4096 });
  const factory = makeFakeWorkerFactory(dest.root);
  const senderEvents = [];
  const receiverEvents = [];

  const recvPromise = receiveAssets({
    ws: receiver,
    roomId,
    root: dest.root,
    onProgress: (event) => receiverEvents.push(event),
    workerFactory: factory,
    RTCPeerConnection: rtc.RTCPeerConnection,
    timeoutMs: 2000,
    staging: createStagingStore(),
  });
  const sendPromise = sendAssets({
    ws: sender,
    root: source.root,
    onProgress: (event) => senderEvents.push(event),
    RTCPeerConnection: rtc.RTCPeerConnection,
    timeoutMs: 2000,
  });

  const [sendResult, recvResult] = await Promise.all([sendPromise, recvPromise]);
  assert.deepEqual(sendResult, { done: true });
  assert.deepEqual(recvResult, { manifestHash: seeded.manifestHash });

  // Destination generation activated with source content; old generation gone.
  const active = await readActive(dest.root);
  assert.equal(active.manifestHash, seeded.manifestHash);
  assert.equal(active.build, "build-sync-1");
  assert.notEqual(active.gen, old.gen);
  assert.equal(
    await (await readOpfsFile(dest.root, `${genPath(active.gen)}/units/a.json`)).text(),
    '{"units":[{"id":"u1"}]}',
  );
  assert.deepEqual(
    [...new Uint8Array(await (await readOpfsFile(dest.root, `${genPath(active.gen)}/img/pic.bin`)).arrayBuffer())],
    [...makeBytes(12000, 3)],
  );
  assert.equal(listGens(dest.state).length, 1);

  // RTC configuration: no STUN/TURN (LAN-only host candidates), ordered
  // datachannel, bounded chunk size.
  assert.ok(rtc.instances.length >= 2);
  for (const pc of rtc.instances) {
    assert.deepEqual(pc.config.iceServers, ICE_SERVERS);
    assert.deepEqual(pc.config.iceServers, []);
    const config = JSON.stringify(pc.config);
    assert.equal(config.includes("stun:"), false);
    assert.equal(config.includes("turn:"), false);
    assert.equal(pc.closed, true);
  }
  const creator = rtc.channels.find((channel) => channel.side === "creator");
  const mirrored = rtc.channels.find((channel) => channel.side === "mirrored");
  assert.equal(creator.label, "d2-assets");
  assert.equal(creator.ordered, true);
  assert.equal(creator.binaryType, "arraybuffer");
  assert.equal(mirrored.binaryType, "arraybuffer");

  // META -> binary chunks -> EOF on the wire; chunks are <= 4096 and reassemble.
  const messages = mirrored.received;
  assert.equal(typeof messages[0], "string");
  const meta = JSON.parse(messages[0]);
  assert.deepEqual(meta, {
    type: "META",
    version: 1,
    totalBytes: seeded.manifest.totalBytes,
    manifestHash: seeded.manifestHash,
    offset: 0,
  });
  assert.equal("range" in meta, false);
  assert.equal(typeof messages.at(-1), "string");
  assert.deepEqual(JSON.parse(messages.at(-1)), { type: "EOF" });
  const binaryParts = receivedBinaryParts(mirrored);
  assert.ok(binaryParts.length >= 3);
  for (const part of binaryParts) {
    assert.ok(part.length > 0 && part.length <= 4096);
  }
  assert.deepEqual(concatBytes(binaryParts), expectedPack.bytes);
  assert.deepEqual(receivedTexts(mirrored).map((m) => m.type), ["META", "EOF"]);

  // WS closed on connectionState === "connected" on both sides.
  const senderSocket = hub.sockets[0];
  const receiverSocket = hub.sockets[1];
  assert.equal(senderSocket.closed, true);
  assert.equal(receiverSocket.closed, true);
  assert.equal(hub.rooms.size, 0);

  // ICE candidates were trickled through signaling and applied.
  assert.ok(rtc.instances.some((pc) => pc.iceCandidates.length > 0));

  // Pack worker protocol: import-begin -> import-chunk* -> import-end -> done.
  assert.equal(factory.workers.length, 1);
  const worker = factory.workers[0];
  assert.equal(worker.posts[0].type, "import-begin");
  assert.equal(worker.posts[0].totalBytes, seeded.manifest.totalBytes);
  assert.ok(worker.posts.filter((m) => m.type === "import-chunk").length >= 3);
  assert.equal(worker.posts.at(-1).type, "import-end");
  assert.equal(worker.terminated, true);

  // Progress reporting.
  assert.ok(senderEvents.some((e) => e.type === "state" && e.state === "connected"));
  assert.ok(senderEvents.some((e) => e.type === "progress" && e.direction === "send" && e.total === expectedPack.bytes.length));
  const lastSendProgress = senderEvents.filter((e) => e.type === "progress").at(-1);
  assert.equal(lastSendProgress.bytes, expectedPack.bytes.length);
  const sendProgressValues = senderEvents.filter((e) => e.type === "progress").map((e) => e.bytes);
  assert.deepEqual([...sendProgressValues].sort((a, b) => a - b), sendProgressValues);
  const metaEvent = receiverEvents.find((e) => e.type === "meta");
  assert.deepEqual(metaEvent, {
    type: "meta",
    version: 1,
    totalBytes: seeded.manifest.totalBytes,
    manifestHash: seeded.manifestHash,
    offset: 0,
  });
  assert.ok(receiverEvents.some((e) => e.type === "progress" && e.direction === "receive" && e.total === seeded.manifest.totalBytes));
  assert.ok(receiverEvents.some((e) => e.type === "state" && e.state === "done"));
  assert.equal(senderEvents.some((e) => e.type === "warning"), false);
  assert.equal(receiverEvents.some((e) => e.type === "warning"), false);
});

test("LAN-only sync signals only private/mDNS host candidates and strips non-LAN SDP candidates", async () => {
  const PUBLIC_HOST = "candidate:11 1 udp 2122260223 8.8.8.8 5000 typ host";
  const SRFLX =
    "candidate:12 1 udp 1686052607 203.0.113.9 5001 typ srflx raddr 192.168.1.5 rport 5000";
  const PRFLX =
    "candidate:13 1 udp 2122260223 192.168.1.5 5002 typ prflx raddr 192.168.1.5 rport 5000";
  const RELAY =
    "candidate:14 1 udp 41885439 203.0.113.9 5003 typ relay raddr 203.0.113.9 rport 5000";
  const PRIVATE_HOST = "candidate:15 1 udp 2122260223 192.168.1.20 5004 typ host";
  const MDNS_HOST = "candidate:16 1 udp 2122260223 laptop.local 5005 typ host";

  const source = makeRoot();
  const seeded = await seedActive(
    source.root,
    { "a.json": '{"a":1}', "b.bin": makeBytes(6000, 7) },
    "build-lan-only",
  );
  const dest = makeRoot();
  await seedActive(dest.root, { "old.json": "{}" }, "build-lan-only-old");
  const hub = createSignalingHub();
  const { sender, receiver, roomId } = await makeRoomPair(hub);
  const rtc = makeFakeWebRTC({
    maxMessageSize: 4096,
    emitCandidates: true,
    candidateLines: [PUBLIC_HOST, SRFLX, PRFLX, RELAY, PRIVATE_HOST, MDNS_HOST],
    sdpCandidateLines: [PUBLIC_HOST, SRFLX, PRIVATE_HOST],
  });
  const [sendResult, recvResult] = await Promise.all([
    sendAssets({
      ws: sender,
      root: source.root,
      RTCPeerConnection: rtc.RTCPeerConnection,
      timeoutMs: 2000,
    }),
    receiveAssets({
      ws: receiver,
      roomId,
      root: dest.root,
      workerFactory: makeFakeWorkerFactory(dest.root),
      RTCPeerConnection: rtc.RTCPeerConnection,
      timeoutMs: 2000,
      staging: createStagingStore(),
    }),
  ]);
  assert.deepEqual(sendResult, { done: true });
  assert.deepEqual(recvResult, { manifestHash: seeded.manifestHash });
  assert.equal((await readActive(dest.root)).manifestHash, seeded.manifestHash);

  for (const pc of rtc.instances) {
    assert.deepEqual(pc.config.iceServers, []);
    assert.ok(pc.remoteDescription, "remote description was set");
  }

  const signaled = hub.sockets.flatMap((socket) => hub.sentMessages(socket));
  const candidateSignals = signaled
    .filter((msg) => msg.type === "SIGNAL" && msg.payload?.kind === "candidate")
    .map((msg) => candidateText(msg.payload.candidate));
  assert.ok(candidateSignals.length >= 2);
  for (const line of candidateSignals) {
    assert.ok(
      line === PRIVATE_HOST || line === MDNS_HOST,
      `unexpected candidate signaled: ${line}`,
    );
  }

  const added = rtc.instances.flatMap((pc) => pc.iceCandidates.map(candidateText));
  assert.ok(added.includes(PRIVATE_HOST));
  assert.ok(added.includes(MDNS_HOST));
  for (const line of added) {
    assert.ok(line === PRIVATE_HOST || line === MDNS_HOST, `unexpected candidate added: ${line}`);
  }

  const sdpSignals = signaled.filter(
    (msg) =>
      msg.type === "SIGNAL" && (msg.payload?.kind === "offer" || msg.payload?.kind === "answer"),
  );
  assert.ok(sdpSignals.length >= 2);
  for (const msg of sdpSignals) {
    const sdp = String(msg.payload.sdp);
    assert.equal(sdp.includes(`a=${PUBLIC_HOST}`), false);
    assert.equal(sdp.includes(`a=${SRFLX}`), false);
    assert.ok(sdp.includes(`a=${PRIVATE_HOST}`), "signaled SDP keeps the private host candidate");
  }

  for (const pc of rtc.instances) {
    const sdp = String(pc.remoteDescription.sdp);
    assert.equal(sdp.includes(PUBLIC_HOST), false);
    assert.equal(sdp.includes(SRFLX), false);
    assert.ok(sdp.includes(`a=${PRIVATE_HOST}`), "remote SDP keeps the private host candidate");
  }
});

test("receiver drops non-LAN remote candidates before and after the offer", async () => {
  const PUBLIC_HOST = "candidate:21 1 udp 2122260223 8.8.8.8 5000 typ host";
  const SRFLX =
    "candidate:22 1 udp 1686052607 203.0.113.9 5001 typ srflx raddr 192.168.1.5 rport 5000";
  const RELAY =
    "candidate:23 1 udp 41885439 203.0.113.9 5002 typ relay raddr 203.0.113.9 rport 5000";
  const PRIVATE_HOST = "candidate:24 1 udp 2122260223 192.168.1.20 5003 typ host";

  const source = makeRoot();
  await seedActive(source.root, { "a.json": "{}" }, "build-remote-candidate-reject");
  const dest = makeRoot();
  const hub = createSignalingHub();
  const { sender, receiver, roomId } = await makeRoomPair(hub);
  await receiver.joinRoom(roomId);
  const rtc = makeFakeWebRTC({ emitCandidates: false, neverConnect: true });
  const recvPromise = receiveAssets({
    ws: receiver,
    roomId,
    root: dest.root,
    joined: true,
    workerFactory: makeFakeWorkerFactory(dest.root),
    RTCPeerConnection: rtc.RTCPeerConnection,
    timeoutMs: 5000,
    staging: createStagingStore(),
  });
  await settle(5);
  const senderSocket = hub.sockets[0];
  const injectCandidate = (line) => {
    hub.receive(
      senderSocket,
      JSON.stringify({
        type: "SIGNAL",
        payload: {
          kind: "candidate",
          candidate: { candidate: line, sdpMid: "0", sdpMLineIndex: 0 },
        },
      }),
    );
  };

  // Early candidates arrive before the offer creates the receiver peer connection.
  for (const line of [PUBLIC_HOST, SRFLX, RELAY, PRIVATE_HOST]) injectCandidate(line);
  await settle(5);

  const sendPromise = sendAssets({
    ws: sender,
    root: source.root,
    RTCPeerConnection: rtc.RTCPeerConnection,
    timeoutMs: 5000,
  });
  const recvPc = await waitFor(() =>
    rtc.instances.find((pc) => pc.remoteDescription && pc.remoteDescription.type === "offer"),
  );
  await waitFor(() => recvPc.iceCandidates.length >= 1);

  // Candidates arriving after remoteDescription is set take the direct-add path.
  for (const line of [PUBLIC_HOST, SRFLX, RELAY, PRIVATE_HOST]) injectCandidate(line);
  await waitFor(() => recvPc.iceCandidates.length >= 2);
  await settle(10);
  assert.deepEqual(recvPc.iceCandidates.map(candidateText), [PRIVATE_HOST, PRIVATE_HOST]);

  sender.close();
  receiver.close();
  const [sendResult, recvResult] = await Promise.all([
    withDeadline(sendPromise, 500, "sender settle after ws close"),
    withDeadline(recvPromise, 500, "receiver settle after ws close"),
  ]);
  assert.equal(sendResult.fallback, "manual");
  assert.equal(recvResult.fallback, "manual");
});

test("sendAssets spools the pack to an OPFS temp file, cleans it up, and falls back to memory", async () => {
  function trackSpool(root, events) {
    const wrap = (dir, prefix = "") => ({
      kind: "directory",
      async getDirectoryHandle(name, opts) {
        const child = await dir.getDirectoryHandle(name, opts);
        if (name.startsWith("d2s-sync-spool-")) events.spoolDirs.push(name);
        return wrap(child, prefix ? `${prefix}/${name}` : name);
      },
      async getFileHandle(name, opts) {
        const handle = await dir.getFileHandle(name, opts);
        const rel = prefix ? `${prefix}/${name}` : name;
        return {
          kind: "file",
          get name() {
            return handle.name;
          },
          getFile() {
            return handle.getFile();
          },
          createSyncAccessHandle:
            typeof handle.createSyncAccessHandle === "function"
              ? handle.createSyncAccessHandle.bind(handle)
              : undefined,
          async createWritable() {
            const writable = await handle.createWritable();
            const record = { path: rel, writes: 0, closed: false, aborted: false };
            events.writables.push(record);
            return {
              async write(data) {
                record.writes++;
                events.writeSizes.push(data?.byteLength ?? data?.length ?? 0);
                return writable.write(data);
              },
              async close() {
                record.closed = true;
                return writable.close();
              },
              async abort() {
                record.aborted = true;
                return writable.abort?.();
              },
            };
          },
        };
      },
      removeEntry(name, opts) {
        if (name.startsWith("d2s-sync-spool-")) events.removedDirs.push(name);
        return dir.removeEntry(name, opts);
      },
      async *entries() {
        yield* dir.entries();
      },
      async *keys() {
        yield* dir.keys();
      },
      async *values() {
        yield* dir.values();
      },
    });
    return wrap(root);
  }

  const source = makeRoot();
  const big = makeBytes(300000, 41);
  const seeded = await seedActive(
    source.root,
    { "a.json": '{"a":1}', "big.bin": big },
    "build-spool-src",
  );
  const dest = makeRoot();
  await seedActive(dest.root, { "old.json": '{"old":true}' }, "build-spool-old");
  const events = { spoolDirs: [], removedDirs: [], writables: [], writeSizes: [] };
  const trackedRoot = trackSpool(source.root, events);
  const hub = createSignalingHub();
  const { sender, receiver, roomId } = await makeRoomPair(hub);
  const rtc = makeFakeWebRTC();
  const factory = makeFakeWorkerFactory(dest.root);
  const [sendResult, recvResult] = await Promise.all([
    sendAssets({
      ws: sender,
      root: trackedRoot,
      RTCPeerConnection: rtc.RTCPeerConnection,
      timeoutMs: 3000,
    }),
    receiveAssets({
      ws: receiver,
      roomId,
      root: dest.root,
      workerFactory: factory,
      RTCPeerConnection: rtc.RTCPeerConnection,
      timeoutMs: 3000,
      staging: createStagingStore(),
    }),
  ]);
  assert.deepEqual(sendResult, { done: true });
  assert.equal(recvResult.manifestHash, seeded.manifestHash);
  assert.equal(events.spoolDirs.length, 1);
  assert.equal(events.writables.length, 1);
  assert.match(events.writables[0].path, /d2s-sync-spool-.*\/pack\.zip$/);
  assert.ok(events.writables[0].writes > 1, "pack chunks were spooled incrementally");
  assert.equal(events.writables[0].closed, true);
  assert.equal(events.writables[0].aborted, false);
  assert.deepEqual(events.removedDirs, events.spoolDirs);
  assert.equal(
    [...source.state.dirs].some((dir) => dir.startsWith("d2s-sync-spool-")),
    false,
    "spool directory removed on settle",
  );
  assert.equal(
    [...source.state.files.keys()].some((file) => file.startsWith("d2s-sync-spool-")),
    false,
    "spool file removed on settle",
  );

  // Memory fallback: a raw fake root whose file handles lack createWritable().
  const memState = { files: new Map(), dirs: new Set([""]) };
  const memRoot = fakeDirHandle(memState);
  const memSeeded = await seedActive(
    memRoot,
    { "m.json": '{"m":1}', "m.bin": makeBytes(20000, 5) },
    "build-mem-src",
  );
  const dest2 = makeRoot();
  await seedActive(dest2.root, { "old.json": "{}" }, "build-mem-old");
  const hub2 = createSignalingHub();
  const pair2 = await makeRoomPair(hub2);
  const rtc2 = makeFakeWebRTC();
  const factory2 = makeFakeWorkerFactory(dest2.root);
  const [sendResult2, recvResult2] = await Promise.all([
    sendAssets({
      ws: pair2.sender,
      root: memRoot,
      RTCPeerConnection: rtc2.RTCPeerConnection,
      timeoutMs: 3000,
    }),
    receiveAssets({
      ws: pair2.receiver,
      roomId: pair2.roomId,
      root: dest2.root,
      workerFactory: factory2,
      RTCPeerConnection: rtc2.RTCPeerConnection,
      timeoutMs: 3000,
      staging: createStagingStore(),
    }),
  ]);
  assert.deepEqual(sendResult2, { done: true });
  assert.equal(recvResult2.manifestHash, memSeeded.manifestHash);
  assert.equal((await readActive(dest2.root)).manifestHash, memSeeded.manifestHash);
  assert.equal(
    [...memState.dirs].some((dir) => dir.startsWith("d2s-sync-spool-")),
    false,
    "failed spool capability leaves no temp dir",
  );
});

test("non-host selected candidate pair warns via onProgress and console.warn", async () => {
  const source = makeRoot();
  await seedActive(source.root, { "a.json": '{"a":1}' }, "build-warn");
  const dest = makeRoot();
  await seedActive(dest.root, { "a.json": '{"a":0}' }, "build-warn-old");
  const hub = createSignalingHub();
  const { sender, receiver, roomId } = await makeRoomPair(hub);
  const rtc = makeFakeWebRTC({ candidateType: "srflx", remoteCandidateType: "srflx" });
  const factory = makeFakeWorkerFactory(dest.root);
  const events = [];
  const warnings = [];
  const originalWarn = console.warn;
  console.warn = (...args) => warnings.push(args.join(" "));
  try {
    const recvPromise = receiveAssets({
      ws: receiver,
      roomId,
      root: dest.root,
      onProgress: (event) => events.push(event),
      workerFactory: factory,
      RTCPeerConnection: rtc.RTCPeerConnection,
      timeoutMs: 2000,
      staging: createStagingStore(),
    });
    const sendPromise = sendAssets({
      ws: sender,
      root: source.root,
      onProgress: (event) => events.push(event),
      RTCPeerConnection: rtc.RTCPeerConnection,
      timeoutMs: 2000,
    });
    const [sendResult, recvResult] = await Promise.all([sendPromise, recvPromise]);
    assert.deepEqual(sendResult, { done: true });
    assert.equal(recvResult.manifestHash !== null, true);
  } finally {
    console.warn = originalWarn;
  }
  const warningEvents = events.filter((event) => event.type === "warning");
  assert.ok(warningEvents.length >= 1);
  assert.match(warningEvents[0].message, /not host/);
  assert.equal(warningEvents[0].localType, "srflx");
  assert.equal(warningEvents[0].remoteType, "srflx");
  assert.ok(warnings.some((line) => /not host/.test(line)));
});

// ---------------------------------------------------------------------------
// Backpressure
// ---------------------------------------------------------------------------

test("sender pauses above 1 MiB buffered and resumes at the 256 KiB threshold", async () => {
  const source = makeRoot();
  const big = makeBytes(1_310_720, 5);
  await seedActive(source.root, { "big.bin": big }, "build-pause");
  const dest = makeRoot();
  await seedActive(dest.root, { "x.json": "{}" }, "build-pause-old");
  const expectedPack = await exportPackBytes(source.root);
  assert.ok(expectedPack.bytes.length > MAX_BUFFERED_AMOUNT);

  const hub = createSignalingHub();
  const { sender, receiver, roomId } = await makeRoomPair(hub);
  let creatorChannel = null;
  const rtc = makeFakeWebRTC({
    autoDrain: true,
    onChannel(channel, _pc, side) {
      if (side === "creator" && !creatorChannel) {
        creatorChannel = channel;
        channel.autoDrain = false; // manual drain for backpressure assertions
      }
    },
  });
  const factory = makeFakeWorkerFactory(dest.root);

  const recvPromise = receiveAssets({
    ws: receiver,
    roomId,
    root: dest.root,
    workerFactory: factory,
    RTCPeerConnection: rtc.RTCPeerConnection,
    timeoutMs: 2000,
    staging: createStagingStore(),
  });
  const sendPromise = sendAssets({
    ws: sender,
    root: source.root,
    RTCPeerConnection: rtc.RTCPeerConnection,
    timeoutMs: 2000,
  });

  await waitFor(() => creatorChannel && creatorChannel.bufferedAmount > MAX_BUFFERED_AMOUNT, {
    timeout: 3000,
  });
  assert.equal(creatorChannel.bufferedAmountLowThreshold, BUFFERED_LOW_THRESHOLD);
  const binaryCount = () => creatorChannel.sent.filter((item) => typeof item !== "string").length;
  const pausedAt = binaryCount();
  const pausedAmount = creatorChannel.bufferedAmount;
  await settle(20);
  assert.equal(binaryCount(), pausedAt, "no chunks sent while bufferedAmount > 1 MiB");
  assert.ok(creatorChannel.bufferedAmount >= pausedAmount);
  assert.ok(creatorChannel.readyState === "open");

  // Draining to 500 KB is still above the 256 KB low threshold: stays paused.
  creatorChannel.drainTo(500_000);
  await settle(20);
  assert.equal(binaryCount(), pausedAt, "still paused above the low threshold");

  // Cross the low threshold -> bufferedamountlow -> resumes; let autoDrain finish.
  creatorChannel.autoDrain = true;
  creatorChannel.drainTo(200_000);
  const [sendResult, recvResult] = await Promise.all([sendPromise, recvPromise]);
  assert.deepEqual(sendResult, { done: true });
  assert.equal(recvResult.manifestHash, expectedPack.manifestHash);
  assert.ok(binaryCount() > pausedAt);
  const active = await readActive(dest.root);
  assert.equal(active.manifestHash, expectedPack.manifestHash);
  const written = await (await readOpfsFile(dest.root, `${genPath(active.gen)}/big.bin`)).arrayBuffer();
  assert.deepEqual([...new Uint8Array(written)], [...big]);
  clearSyncStaging();
});

// ---------------------------------------------------------------------------
// Timeouts -> manual fallback
// ---------------------------------------------------------------------------

test("8 s no-peer/connect timeout resolves fallback manual and cleans up", async () => {
  assert.equal(CONNECT_TIMEOUT_MS, 8000);
  const source = makeRoot();
  await seedActive(source.root, { "a.json": "{}" }, "build-timeout");

  // Sender waiting for a peer.
  {
    const hub = createSignalingHub();
    const sender = connectSignaling("ws://fake/ws-signal", { WebSocket: hub.WebSocket });
    await sender.createRoom();
    const rtc = makeFakeWebRTC();
    const events = [];
    const started = Date.now();
    const result = await sendAssets({
      ws: sender,
      root: source.root,
      onProgress: (event) => events.push(event),
      RTCPeerConnection: rtc.RTCPeerConnection,
      timeoutMs: 40,
    });
    assert.deepEqual(result, { done: false, fallback: "manual" });
    assert.ok(Date.now() - started < 1000);
    assert.equal(hub.sockets[0].closed, true);
    assert.ok(events.some((e) => e.type === "fallback" && e.reason === "timeout"));
  }

  // Peer joins but WebRTC never reaches "connected" (connect timeout).
  {
    const dest = makeRoot();
    const old = await seedActive(dest.root, { "a.json": '{"old":2}' }, "build-connect-old");
    const hub = createSignalingHub();
    const { sender, receiver, roomId } = await makeRoomPair(hub);
    const rtc = makeFakeWebRTC({ neverConnect: true });
    const factory = makeFakeWorkerFactory(dest.root);
    const sendPromise = sendAssets({
      ws: sender,
      root: source.root,
      RTCPeerConnection: rtc.RTCPeerConnection,
      timeoutMs: 50,
    });
    const recvPromise = receiveAssets({
      ws: receiver,
      roomId,
      root: dest.root,
      workerFactory: factory,
      RTCPeerConnection: rtc.RTCPeerConnection,
      timeoutMs: 50,
      staging: createStagingStore(),
    });
    const [sendResult, recvResult] = await Promise.all([sendPromise, recvPromise]);
    assert.deepEqual(sendResult, { done: false, fallback: "manual" });
    assert.deepEqual(recvResult, { manifestHash: null, fallback: "manual" });
    assert.ok(rtc.instances.length >= 2);
    assert.ok(rtc.instances.every((pc) => pc.closed === true));
    assert.equal((await readActive(dest.root)).gen, old.gen);
    assert.equal(factory.workers.length, 0);
    assert.ok(hub.sockets.every((s) => s.closed));
  }
});

test("slow pack export longer than timeoutMs does not trip peer/connect deadlines", async () => {
  const source = makeRoot();
  const seeded = await seedActive(
    source.root,
    {
      "a.json": '{"a":1}',
      "b.json": '{"b":2}',
      "c.bin": makeBytes(2048, 13),
    },
    "build-slow-export",
  );
  // Each file read is delayed 35 ms; export reads active.json + 3 files (~140 ms),
  // well past timeoutMs = 30 ms.
  const slowRoot = makeSlowRoot(source.root, 35);
  const dest = makeRoot();
  await seedActive(dest.root, { "old.json": "{}" }, "build-slow-old");
  const hub = createSignalingHub();
  const { sender, receiver, roomId } = await makeRoomPair(hub);
  const rtc = makeFakeWebRTC();
  const factory = makeFakeWorkerFactory(dest.root);
  const senderEvents = [];
  const receiverEvents = [];
  const started = Date.now();

  const recvPromise = withDeadline(
    receiveAssets({
      ws: receiver,
      roomId,
      root: dest.root,
      onProgress: (event) => receiverEvents.push(event),
      workerFactory: factory,
      RTCPeerConnection: rtc.RTCPeerConnection,
      timeoutMs: 30,
      staging: createStagingStore(),
    }),
    3000,
    "receiveAssets slow export",
  );
  const sendPromise = withDeadline(
    sendAssets({
      ws: sender,
      root: slowRoot,
      onProgress: (event) => senderEvents.push(event),
      RTCPeerConnection: rtc.RTCPeerConnection,
      timeoutMs: 30,
    }),
    3000,
    "sendAssets slow export",
  );
  const [sendResult, recvResult] = await Promise.all([sendPromise, recvPromise]);
  assert.deepEqual(sendResult, { done: true });
  assert.deepEqual(recvResult, { manifestHash: seeded.manifestHash });
  assert.ok(Date.now() - started >= 60, "export outlasted timeoutMs before offers");
  assert.equal(senderEvents.some((e) => e.type === "fallback" && e.reason === "timeout"), false);
  assert.equal(receiverEvents.some((e) => e.type === "fallback" && e.reason === "timeout"), false);
  assert.equal((await readActive(dest.root)).manifestHash, seeded.manifestHash);
});

test("sender settles when peer closes or errors after EOF while bufferedAmount > 0", async () => {
  const source = makeRoot();
  const seeded = await seedActive(source.root, { "a.json": '{"a":1}' }, "build-eof-buffer");

  // Peer closes the channel after sender sent EOF, while bufferedAmount stays
  // non-zero and no bufferedamountlow event ever fires.
  {
    const dest = makeRoot();
    await seedActive(dest.root, { "old.json": "{}" }, "build-eof-buffer-old");
    const hub = createSignalingHub();
    const { sender, receiver, roomId } = await makeRoomPair(hub);
    let creatorChannel = null;
    const rtc = makeFakeWebRTC({
      onChannel(channel, _pc, side) {
        if (side === "creator" && !creatorChannel) {
          creatorChannel = channel;
          channel.autoDrain = false; // bufferedAmount never drains on its own
        }
      },
    });
    const factory = makeControllableWorkerFactory();
    const recvPromise = withDeadline(
      receiveAssets({
        ws: receiver,
        roomId,
        root: dest.root,
        workerFactory: factory,
        RTCPeerConnection: rtc.RTCPeerConnection,
        timeoutMs: 2000,
        staging: createStagingStore(),
      }),
      1500,
      "receiveAssets peer-close",
    );
    const sendPromise = sendAssets({
      ws: sender,
      root: source.root,
      RTCPeerConnection: rtc.RTCPeerConnection,
      timeoutMs: 2000,
    });
    await waitFor(
      () =>
        creatorChannel &&
        creatorChannel.readyState === "open" &&
        creatorChannel.bufferedAmount > 0 &&
        creatorChannel.sent.some((item) => typeof item === "string" && item.includes('"EOF"')),
      { timeout: 1000 },
    );
    // Sender is now inside flushChannel waiting on bufferedamountlow.
    const mirrored = rtc.channels.find((channel) => channel.side === "mirrored");
    mirrored.close();
    const sendResult = await withDeadline(sendPromise, 500, "sendAssets peer-close");
    assert.deepEqual(sendResult, { done: false, fallback: "manual" });
    // Let the receiver's import finish normally so its promise also settles.
    await waitFor(() => factory.workers.length === 1);
    factory.workers[0].emit({ type: "pack-done", manifestHash: seeded.manifestHash });
    const recvResult = await recvPromise;
    assert.deepEqual(recvResult, { manifestHash: seeded.manifestHash });
  }

  // Sender's channel emits "error" after EOF while flush is still waiting;
  // the receiver worker then reports a quota-style error.
  {
    const dest = makeRoot();
    await seedActive(dest.root, { "old.json": "{ }" }, "build-eof-buffer-old2");
    const hub = createSignalingHub();
    const { sender, receiver, roomId } = await makeRoomPair(hub);
    let creatorChannel = null;
    const rtc = makeFakeWebRTC({
      onChannel(channel, _pc, side) {
        if (side === "creator" && !creatorChannel) {
          creatorChannel = channel;
          channel.autoDrain = false;
        }
      },
    });
    const factory = makeControllableWorkerFactory();
    const recvPromise = receiveAssets({
      ws: receiver,
      roomId,
      root: dest.root,
      workerFactory: factory,
      RTCPeerConnection: rtc.RTCPeerConnection,
      timeoutMs: 2000,
      staging: createStagingStore(),
    });
    const sendPromise = sendAssets({
      ws: sender,
      root: source.root,
      RTCPeerConnection: rtc.RTCPeerConnection,
      timeoutMs: 2000,
    });
    await waitFor(
      () =>
        creatorChannel &&
        creatorChannel.readyState === "open" &&
        creatorChannel.bufferedAmount > 0 &&
        creatorChannel.sent.some((item) => typeof item === "string" && item.includes('"EOF"')),
      { timeout: 1000 },
    );
    creatorChannel.emit("error", {});
    const sendResult = await withDeadline(sendPromise, 500, "sendAssets channel-error");
    assert.deepEqual(sendResult, { done: false, fallback: "manual" });
    await waitFor(() => factory.workers.length === 1);
    factory.workers[0].emit({ type: "error", message: "QuotaExceededError" });
    await assert.rejects(withDeadline(recvPromise, 1000, "receiveAssets worker error"), /QuotaExceededError/);
  }
});

test("sender paused on backpressure wakes and falls back when the channel closes or errors", async () => {
  const source = makeRoot();
  const big = makeBytes(1_310_720, 17);
  await seedActive(source.root, { "big.bin": big }, "build-pause-abort");

  for (const mode of ["close", "error"]) {
    const dest = makeRoot();
    const old = await seedActive(dest.root, { "old.json": "{}" }, `build-pause-abort-${mode}`);
    const hub = createSignalingHub();
    const { sender, receiver, roomId } = await makeRoomPair(hub);
    let creatorChannel = null;
    const rtc = makeFakeWebRTC({
      onChannel(channel, _pc, side) {
        if (side === "creator" && !creatorChannel) {
          creatorChannel = channel;
          channel.autoDrain = false;
        }
      },
    });
    const factory = makeControllableWorkerFactory();
    const recvPromise = withDeadline(
      receiveAssets({
        ws: receiver,
        roomId,
        root: dest.root,
        workerFactory: factory,
        RTCPeerConnection: rtc.RTCPeerConnection,
        timeoutMs: 2000,
        staging: createStagingStore(),
      }),
      1500,
      `receiveAssets backpressure ${mode}`,
    );
    const sendPromise = sendAssets({
      ws: sender,
      root: source.root,
      RTCPeerConnection: rtc.RTCPeerConnection,
      timeoutMs: 2000,
    });
    await waitFor(
      () => creatorChannel && creatorChannel.bufferedAmount > MAX_BUFFERED_AMOUNT,
      { timeout: 2000 },
    );
    if (mode === "close") creatorChannel.close();
    else creatorChannel.emit("error", {});
    const sendResult = await withDeadline(sendPromise, 500, `sendAssets backpressure ${mode}`);
    assert.deepEqual(sendResult, { done: false, fallback: "manual" });
    const recvResult = await recvPromise;
    assert.deepEqual(recvResult, { manifestHash: null, fallback: "manual" });
    assert.equal((await readActive(dest.root)).gen, old.gen);
  }
  clearSyncStaging();
});

// ---------------------------------------------------------------------------
// Mid-stream failure + resume
// ---------------------------------------------------------------------------

test("mid-stream close leaves old generation active and resume continues from staging offset", async () => {
  const source = makeRoot();
  const big = makeBytes(300_000, 7);
  const seeded = await seedActive(
    source.root,
    {
      "units/a.json": JSON.stringify({ units: [1, 2, 3] }),
      "big.bin": big,
    },
    "build-resume",
  );
  const expectedPack = await exportPackBytes(source.root);
  const dest = makeRoot();
  const old = await seedActive(dest.root, { "old.json": '{"old":"keep"}' }, "build-resume-old");
  const activeBefore = dest.state.files.get("d2/active.json").slice();
  const staging = createStagingStore();
  const factory = makeFakeWorkerFactory(dest.root);

  // --- Session 1: connection dies after 3 chunks --------------------------
  {
    const hub = createSignalingHub();
    const { sender, receiver, roomId } = await makeRoomPair(hub);
    let failedCreator = false;
    const rtc = makeFakeWebRTC({
      onChannel(channel, _pc, side) {
        if (side === "creator" && !failedCreator) {
          failedCreator = true;
          let binaries = 0;
          const origSend = channel.send.bind(channel);
          channel.send = (data) => {
            if (typeof data !== "string") {
              binaries++;
              if (binaries > 3) throw new Error("simulated connection drop");
            }
            return origSend(data);
          };
        }
      },
    });
    const receiverEvents = [];
    const recvPromise = receiveAssets({
      ws: receiver,
      roomId,
      root: dest.root,
      onProgress: (event) => receiverEvents.push(event),
      workerFactory: factory,
      RTCPeerConnection: rtc.RTCPeerConnection,
      timeoutMs: 2000,
      staging,
    });
    const sendPromise = sendAssets({
      ws: sender,
      root: source.root,
      RTCPeerConnection: rtc.RTCPeerConnection,
      timeoutMs: 2000,
    });
    const [sendResult, recvResult] = await Promise.all([sendPromise, recvPromise]);
    assert.deepEqual(sendResult, { done: false, fallback: "manual" });
    assert.deepEqual(recvResult, { manifestHash: null, fallback: "manual" });
    assert.ok(receiverEvents.some((e) => e.type === "fallback"));
    await settle(20);
  }

  // Old generation still active and untouched; staging gen + live worker kept.
  assert.equal((await readActive(dest.root)).gen, old.gen);
  assert.deepEqual(dest.state.files.get("d2/active.json"), activeBefore);
  assert.equal(
    await (await readOpfsFile(dest.root, `${genPath(old.gen)}/old.json`)).text(),
    '{"old":"keep"}',
  );
  const gensAfterDrop = listGens(dest.state);
  assert.ok(gensAfterDrop.includes(`d2/${old.gen}`));
  assert.ok(gensAfterDrop.length >= 2, "unactivated staging generation is kept");
  assert.equal(staging.size, 1);
  const stagingEntry = [...staging.values()][0];
  const resumeOffset = stagingEntry.nextOffset;
  assert.equal(stagingEntry.manifestHash, seeded.manifestHash);
  assert.ok(resumeOffset > 0);
  assert.ok(resumeOffset < expectedPack.bytes.length);
  assert.equal(stagingEntry.worker.terminated, false);
  assert.equal(factory.workers.length, 1);

  // --- Session 2: fresh room, receiver asks sender to RESUME from offset ---
  {
    const hub = createSignalingHub();
    const { sender, receiver, roomId } = await makeRoomPair(hub);
    const rtc = makeFakeWebRTC();
    const recvPromise = receiveAssets({
      ws: receiver,
      roomId,
      root: dest.root,
      workerFactory: factory,
      RTCPeerConnection: rtc.RTCPeerConnection,
      timeoutMs: 3000,
      staging,
    });
    const sendPromise = sendAssets({
      ws: sender,
      root: source.root,
      RTCPeerConnection: rtc.RTCPeerConnection,
      timeoutMs: 3000,
    });
    const [sendResult, recvResult] = await Promise.all([sendPromise, recvPromise]);
    assert.deepEqual(sendResult, { done: true });
    assert.deepEqual(recvResult, { manifestHash: seeded.manifestHash });

    // Same worker/staging generation was resumed, not recreated.
    assert.equal(factory.workers.length, 1);
    assert.equal(staging.size, 0);
    assert.equal(factory.workers[0].terminated, true);

    // Receiver sent {type:"RESUME", offset}; sender restarted META at offset.
    const creator = rtc.channels.find((channel) => channel.side === "creator");
    const mirrored = rtc.channels.find((channel) => channel.side === "mirrored");
    const resumes = receivedTexts(creator).filter((m) => m.type === "RESUME");
    assert.equal(resumes.length, 1);
    assert.equal(resumes[0].offset, resumeOffset);

    const wire = mirrored.received;
    const textIndices = [];
    wire.forEach((item, index) => {
      if (typeof item === "string") {
        const msg = parseControlMessage(item);
        if (msg && msg.type === "META") textIndices.push({ index, msg });
      }
    });
    assert.ok(textIndices.length >= 2);
    const finalMeta = textIndices.at(-1);
    assert.equal(finalMeta.msg.offset, resumeOffset);
    assert.equal(finalMeta.msg.manifestHash, seeded.manifestHash);
    const resumedChunks = wire
      .slice(finalMeta.index + 1)
      .filter((item) => item instanceof ArrayBuffer)
      .map((buf) => new Uint8Array(buf));
    assert.equal(
      resumedChunks.reduce((sum, chunk) => sum + chunk.length, 0),
      expectedPack.bytes.length - resumeOffset,
    );
    const tail = wire.slice(finalMeta.index + 1);
    const lastChunkIndex = tail.map((item) => item instanceof ArrayBuffer).lastIndexOf(true);
    assert.equal(tail.length, lastChunkIndex + 2);
    assert.deepEqual(JSON.parse(tail.at(-1)), { type: "EOF" });
    // Resumed bytes match the pack slice after the staged prefix.
    assert.deepEqual(concatBytes(resumedChunks), expectedPack.bytes.slice(resumeOffset));
  }

  // Final generation active, old + staging generations cleaned up.
  const active = await readActive(dest.root);
  assert.equal(active.build, "build-resume");
  assert.equal(active.manifestHash, seeded.manifestHash);
  assert.equal(listGens(dest.state).length, 1);
  assert.equal(
    await (await readOpfsFile(dest.root, `${genPath(active.gen)}/units/a.json`)).text(),
    '{"units":[1,2,3]}',
  );
  const written = await (await readOpfsFile(dest.root, `${genPath(active.gen)}/big.bin`)).arrayBuffer();
  assert.deepEqual([...new Uint8Array(written)], [...big]);
  clearSyncStaging(staging);
});

// ---------------------------------------------------------------------------
// Parallel connections + byte-range reassembly
// ---------------------------------------------------------------------------

test("parallel connections split byte ranges by offset and reassemble out of order", async () => {
  const source = makeRoot();
  const blob = makeBytes(150_000, 11);
  const seeded = await seedActive(
    source.root,
    { "z.json": '{"z":1}', "mid/blob.bin": blob },
    "build-parallel",
  );
  const expectedPack = await exportPackBytes(source.root);
  const dest = makeRoot();
  await seedActive(dest.root, { "a.json": "{}" }, "build-parallel-old");

  const hub = createSignalingHub();
  const { sender, receiver, roomId } = await makeRoomPair(hub);
  let creatorCount = 0;
  let heldChannel = null;
  const rtc = makeFakeWebRTC({
    maxMessageSize: 16384,
    onChannel(channel, _pc, side) {
      if (side === "creator") {
        creatorCount++;
        if (creatorCount === 1) {
          heldChannel = channel;
          channel.holdDelivery = true; // deliver range 1 only after range 2 finished
        }
      }
    },
  });
  const factory = makeFakeWorkerFactory(dest.root);
  const recvPromise = receiveAssets({
    ws: receiver,
    roomId,
    root: dest.root,
    workerFactory: factory,
    RTCPeerConnection: rtc.RTCPeerConnection,
    timeoutMs: 3000,
    staging: createStagingStore(),
  });
  const sendPromise = sendAssets({
    ws: sender,
    root: source.root,
    parallel: 2,
    RTCPeerConnection: rtc.RTCPeerConnection,
    timeoutMs: 3000,
  });

  // Sender pushes both ranges; range 1 is held in transit, range 2 arrives first.
  const sendResult = await sendPromise;
  assert.deepEqual(sendResult, { done: true });
  await settle(20);
  assert.ok(heldChannel.held.length > 0);
  const heldBytes = heldChannel.held
    .filter((item) => item instanceof ArrayBuffer)
    .reduce((sum, buf) => sum + buf.byteLength, 0);
  assert.ok(heldBytes > 0);
  // Receiver reassembles by offset: range 2 waits in pending until range 1 arrives.
  assert.ok(heldChannel.held[0] !== undefined);

  heldChannel.release();
  const recvResult = await recvPromise;
  assert.equal(recvResult.manifestHash, seeded.manifestHash);

  // Signaling tagged the parallel RTCPeerConnections {pc: 1} and {pc: 2}.
  const senderSignals = hub
    .sentMessages(hub.sockets[0])
    .filter((msg) => msg.type === "SIGNAL" && msg.payload.kind === "offer");
  assert.deepEqual(senderSignals.map((msg) => msg.pc).sort(), [1, 2]);
  assert.ok(senderSignals.every((msg) => msg.payload.count === 2));
  const receiverSignals = hub
    .sentMessages(hub.sockets[1])
    .filter((msg) => msg.type === "SIGNAL" && msg.payload.kind === "answer");
  assert.deepEqual(receiverSignals.map((msg) => msg.pc).sort(), [1, 2]);
  assert.equal(rtc.instances.length, 4);

  // Each stream carried META with its range; chunks stay inside the range.
  const mirroredChannels = rtc.channels.filter((channel) => channel.side === "mirrored");
  assert.equal(mirroredChannels.length, 2);
  const ranges = [];
  for (const channel of mirroredChannels) {
    const wire = channel.received;
    const meta = JSON.parse(wire[0]);
    assert.equal(meta.type, "META");
    assert.equal(meta.version, 1);
    assert.equal(meta.totalBytes, seeded.manifest.totalBytes);
    assert.equal(meta.manifestHash, seeded.manifestHash);
    assert.equal(meta.offset, meta.range.start);
    assert.equal(meta.range.count, 2);
    ranges.push(meta.range);
    const parts = receivedBinaryParts(channel);
    assert.ok(parts.length >= 1);
    for (const part of parts) assert.ok(part.length <= 16384);
    assert.equal(parts.reduce((sum, part) => sum + part.length, 0), meta.range.end - meta.range.start);
    assert.equal(parts.reduce((sum, part) => sum + part.length, 0), meta.range.end - meta.range.start);
    assert.deepEqual(JSON.parse(wire.at(-1)), { type: "EOF" });

    // Byte content of this range matches the pack slice at that offset.
    assert.deepEqual(concatBytes(parts), expectedPack.bytes.slice(meta.range.start, meta.range.end));
  }
  ranges.sort((a, b) => a.start - b.start);
  assert.equal(ranges[0].start, 0);
  assert.equal(ranges[0].index, 0);
  assert.equal(ranges[0].end, ranges[1].start);
  assert.equal(ranges[1].end, expectedPack.bytes.length);
  assert.equal(ranges[1].index, 1);

  // Content activated correctly.
  const active = await readActive(dest.root);
  assert.equal(active.manifestHash, seeded.manifestHash);
  assert.equal(active.build, "build-parallel");
  const written = await (await readOpfsFile(dest.root, `${genPath(active.gen)}/mid/blob.bin`)).arrayBuffer();
  assert.deepEqual([...new Uint8Array(written)], [...blob]);
  assert.equal(hub.sockets[0].closed, true);
  assert.equal(hub.sockets[1].closed, true);
  clearSyncStaging();
});
