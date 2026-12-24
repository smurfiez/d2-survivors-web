import test from "node:test";
import assert from "node:assert/strict";
import {
  ATTEST_PATH,
  attestUrl,
  attestPayload,
  postAttest,
  resolveBuild,
  resolveToken,
} from "../shim/attest.js";
import { createSetupDeps, hashGeneration } from "../shim/extract/setup-deps.js";
import { createOpfsWriter } from "../shim/extract/opfs-writer.js";
import { readActive } from "../shim/opfs.js";
import { createOnline } from "../shim/online.js";
import { createMirror } from "../shim/storage.js";
import { fakeDirHandle } from "./helpers/fake-opfs.mjs";

const enc = new TextEncoder();

function fakeFetchRecorder(responder = () => ({ ok: true, status: 200, json: async () => ({ linked: true }) })) {
  const calls = [];
  async function fakeFetch(url, init) {
    calls.push({ url, init });
    return await responder(url, init);
  }
  return { calls, fakeFetch };
}

// --- postAttest / helpers ---------------------------------------------------

test("postAttest POSTs the attestation body with bearer auth and build headers", async () => {
  const { calls, fakeFetch } = fakeFetchRecorder();
  const result = await postAttest({
    fetch: fakeFetch,
    base: "https://d2s.example/",
    build: "20261224.1-fork.1",
    token: "tok-123",
    manifestHash: "abc123",
    installKind: "classic",
    now: () => 1700000000000,
  });

  assert.equal(calls.length, 1);
  const { url, init } = calls[0];
  assert.equal(url, "https://d2s.example/v1/files/attest");
  assert.equal(init.method, "POST");
  assert.equal(init.headers.authorization, "Bearer tok-123");
  assert.equal(init.headers["content-type"], "application/json");
  assert.equal(init.headers["x-d2s-build"], "20261224.1-fork.1");
  assert.deepEqual(JSON.parse(init.body), {
    manifestHash: "abc123",
    build: "20261224.1-fork.1",
    installKind: "classic",
    at: 1700000000000,
  });
  assert.equal(result.ok, true);
  assert.equal(result.status, 200);
  assert.equal(result.linked, true);
});

test("postAttest defaults installKind to browser, base to same-origin and at to Date.now()", async () => {
  const { calls, fakeFetch } = fakeFetchRecorder();
  const before = Date.now();
  const result = await postAttest({
    fetch: fakeFetch,
    base: "",
    build: "b1",
    token: "t",
    manifestHash: "h",
  });
  const after = Date.now();

  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "/v1/files/attest");
  const body = JSON.parse(calls[0].init.body);
  assert.equal(body.installKind, "browser");
  assert.equal(body.build, "b1");
  assert.equal(body.manifestHash, "h");
  assert.equal(typeof body.at, "number");
  assert.ok(body.at >= before && body.at <= after);
  assert.equal(result.ok, true);
  assert.equal(result.linked, true);
});

test("postAttest is a silent no-op when no token is present", async () => {
  let calls = 0;
  const fakeFetch = async () => {
    calls += 1;
    return { ok: true, status: 200 };
  };
  for (const token of [undefined, null, "", "   ", () => null, () => ""]) {
    const result = await postAttest({
      fetch: fakeFetch,
      base: "https://d2s.example",
      build: "b1",
      token,
      manifestHash: "h",
    });
    assert.equal(result.skipped, true);
    assert.equal(result.ok, false);
  }
  assert.equal(calls, 0);
});

test("postAttest ignores network failures and non-ok responses without throwing", async () => {
  const network = await postAttest({
    fetch: async () => {
      throw new Error("offline");
    },
    base: "",
    build: "b1",
    token: "t",
    manifestHash: "h",
  });
  assert.equal(network.ok, false);
  assert.equal(network.status, null);
  assert.match(network.error, /offline/);

  const badRequest = await postAttest({
    fetch: async () => ({ ok: false, status: 400, json: async () => ({ error: "bad_request" }) }),
    base: "",
    build: "b1",
    token: "t",
    manifestHash: "h",
  });
  assert.equal(badRequest.ok, false);
  assert.equal(badRequest.status, 400);

  const serverError = await postAttest({
    fetch: async () => ({ ok: false, status: 500 }),
    base: "",
    build: "b1",
    token: "t",
    manifestHash: "h",
  });
  assert.equal(serverError.ok, false);
  assert.equal(serverError.status, 500);

  const badJson = await postAttest({
    fetch: async () => ({
      ok: true,
      status: 200,
      json: async () => {
        throw new Error("not json");
      },
    }),
    base: "",
    build: "b1",
    token: "t",
    manifestHash: "h",
  });
  assert.equal(badJson.ok, true);
  assert.equal(badJson.status, 200);
  assert.equal(badJson.linked, null);
});

test("attest helpers normalize base, payload and token", () => {
  assert.equal(ATTEST_PATH, "/v1/files/attest");
  assert.equal(attestUrl(""), "/v1/files/attest");
  assert.equal(attestUrl("https://api.example/"), "https://api.example/v1/files/attest");
  assert.equal(attestUrl("https://api.example///"), "https://api.example/v1/files/attest");
  assert.deepEqual(attestPayload({ manifestHash: "h", build: "b", at: 42 }), {
    manifestHash: "h",
    build: "b",
    installKind: "browser",
    at: 42,
  });
  assert.equal(attestPayload({ manifestHash: "h", build: "b", installKind: "" }).installKind, "browser");

  assert.equal(resolveToken("  tok  "), "tok");
  assert.equal(resolveToken(() => "tok2"), "tok2");
  assert.equal(resolveToken(() => null), null);
  assert.equal(
    resolveToken(() => {
      throw new Error("boom");
    }),
    null,
  );
  assert.equal(resolveToken(""), null);
  assert.equal(resolveBuild("explicit"), "explicit");
});

// --- setup-deps integration -------------------------------------------------

function createFakeWorkerHarness(behavior) {
  const instances = [];
  function createWorker(url, options) {
    const listeners = { message: [], error: [] };
    const worker = {
      url,
      options,
      posted: [],
      terminated: false,
      addEventListener(type, fn) {
        (listeners[type] ??= []).push(fn);
      },
      postMessage(message) {
        this.posted.push(message);
        if (behavior) {
          behavior({
            worker: this,
            message,
            emit: (data) => {
              for (const fn of listeners.message) fn({ data });
            },
            emitError: (error) => {
              for (const fn of listeners.error) fn(error);
            },
          });
        }
      },
      terminate() {
        this.terminated = true;
      },
    };
    instances.push(worker);
    return worker;
  }
  return { createWorker, instances };
}

function fakeSource() {
  return {
    kind: "dir",
    dir: "Diablo II",
    names: ["d2data.mpq"],
    dirSource: {
      async read() {
        return new Uint8Array(0);
      },
      async stat() {
        return { size: 0 };
      },
      async readdir() {
        return [];
      },
    },
  };
}

function doneAfterWriting(root, files = { "items.json": "{}" }) {
  return ({ message, emit }) => {
    if (message.type !== "start") return;
    void (async () => {
      const writer = createOpfsWriter(root, message.gen);
      for (const [path, content] of Object.entries(files)) {
        await writer.writeFile(path, enc.encode(content));
      }
      emit({ type: "done", count: Object.keys(files).length, gen: message.gen, audio: "m4a", includeMusic: true });
    })().catch((err) => emit({ type: "error", message: String(err) }));
  };
}

async function makeSignedInOnline(token) {
  const backend = {
    puts: [],
    loadAll: async () => (token ? { session: token } : {}),
    put: async (key, value) => {
      backend.puts.push([key, value]);
    },
  };
  const mirror = createMirror(backend);
  await mirror.load();
  return createOnline({ mirror });
}

test("setup-deps attests a successful local extraction with the done manifestHash", async () => {
  const root = fakeDirHandle();
  const harness = createFakeWorkerHarness(doneAfterWriting(root));
  const { calls, fakeFetch } = fakeFetchRecorder();
  const online = await makeSignedInOnline("tok-abc");
  const deps = createSetupDeps({
    build: "b1",
    root,
    gen: "g-1",
    source: fakeSource(),
    createWorker: harness.createWorker,
    brokerIntervalMs: 5,
    fetch: fakeFetch,
    apiBase: "https://api.example/",
    online,
    now: () => 1234567890,
  });

  const result = await deps.extract("Diablo II");

  assert.equal(calls.length, 1);
  const { url, init } = calls[0];
  assert.equal(url, "https://api.example/v1/files/attest");
  assert.equal(init.method, "POST");
  assert.equal(init.headers.authorization, "Bearer tok-abc");
  assert.equal(init.headers["content-type"], "application/json");
  assert.equal(init.headers["x-d2s-build"], "b1");
  assert.deepEqual(JSON.parse(init.body), {
    manifestHash: result.manifestHash,
    build: "b1",
    installKind: "browser",
    at: 1234567890,
  });
  const active = await readActive(root);
  assert.equal(active.gen, "g-1");
  assert.equal(active.manifestHash, result.manifestHash);
  const { manifestHash: expected } = await hashGeneration(root, "g-1");
  assert.equal(result.manifestHash, expected);
});

test("setup-deps resolves done without waiting when the attest fetch hangs", async () => {
  const root = fakeDirHandle();
  const harness = createFakeWorkerHarness(doneAfterWriting(root));
  const calls = [];
  const hangingFetch = (url, init) => {
    calls.push({ url, init });
    return new Promise(() => {});
  };
  const online = await makeSignedInOnline("tok-slow");
  const deps = createSetupDeps({
    build: "b3",
    root,
    gen: "g-3",
    source: fakeSource(),
    createWorker: harness.createWorker,
    brokerIntervalMs: 5,
    fetch: hangingFetch,
    apiBase: "https://api.example",
    online,
    now: () => 7,
  });
  const progress = [];

  const result = await deps.extract("Diablo II", (event) => progress.push(event));

  assert.equal(result.gen, "g-3");
  assert.ok(progress.some((event) => event.type === "done"));
  const active = await readActive(root);
  assert.equal(active.gen, "g-3");
  assert.equal(active.manifestHash, result.manifestHash);
  // Attest was still started (once) with the signed-in token and done hash.
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "https://api.example/v1/files/attest");
  assert.equal(calls[0].init.headers.authorization, "Bearer tok-slow");
  assert.deepEqual(JSON.parse(calls[0].init.body), {
    manifestHash: result.manifestHash,
    build: "b3",
    installKind: "browser",
    at: 7,
  });
});

test("setup-deps uses getToken/global api base/installKind seams and ignores attest failure", async () => {
  const root = fakeDirHandle();
  const harness = createFakeWorkerHarness(doneAfterWriting(root));
  const { calls, fakeFetch } = fakeFetchRecorder(async () => {
    throw new Error("server unreachable");
  });
  const hadBase = Object.prototype.hasOwnProperty.call(globalThis, "__d2ApiBase");
  const oldBase = globalThis.__d2ApiBase;
  globalThis.__d2ApiBase = "https://global.example";
  try {
    const deps = createSetupDeps({
      build: "b2",
      root,
      gen: "g-2",
      source: fakeSource(),
      createWorker: harness.createWorker,
      brokerIntervalMs: 5,
      fetch: fakeFetch,
      getToken: () => "seam-tok",
      installKind: "d2r",
      now: () => 99,
    });

    const result = await deps.extract("Diablo II");

    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, "https://global.example/v1/files/attest");
    assert.equal(calls[0].init.headers.authorization, "Bearer seam-tok");
    assert.deepEqual(JSON.parse(calls[0].init.body), {
      manifestHash: result.manifestHash,
      build: "b2",
      installKind: "d2r",
      at: 99,
    });
    const active = await readActive(root);
    assert.equal(active.gen, "g-2");
    assert.equal(active.build, "b2");
  } finally {
    if (hadBase) globalThis.__d2ApiBase = oldBase;
    else delete globalThis.__d2ApiBase;
  }
});

test("setup-deps skips attestation when signed out (extraction still succeeds)", async () => {
  const root = fakeDirHandle();
  const harness = createFakeWorkerHarness(doneAfterWriting(root));
  const { calls, fakeFetch } = fakeFetchRecorder();
  const online = await makeSignedInOnline(null);
  const deps = createSetupDeps({
    build: "b1",
    root,
    gen: "g-1",
    source: fakeSource(),
    createWorker: harness.createWorker,
    brokerIntervalMs: 5,
    fetch: fakeFetch,
    apiBase: "https://api.example",
    online,
  });

  const result = await deps.extract("Diablo II");

  assert.equal(calls.length, 0);
  assert.equal(result.gen, "g-1");
  const active = await readActive(root);
  assert.equal(active.gen, "g-1");
  assert.equal(active.manifestHash, result.manifestHash);
});

test("setup-deps does not attest failed, cancelled or hash-failed extractions", async () => {
  // Worker error path.
  {
    const root = fakeDirHandle();
    const harness = createFakeWorkerHarness(({ message, emit }) => {
      if (message.type !== "start") return;
      void (async () => {
        const writer = createOpfsWriter(root, message.gen);
        await writer.writeFile("partial.bin", enc.encode("partial"));
        emit({ type: "error", message: "extraction exploded" });
      })();
    });
    const { calls, fakeFetch } = fakeFetchRecorder();
    const online = await makeSignedInOnline("tok");
    const deps = createSetupDeps({
      build: "b1",
      root,
      gen: "g-new",
      source: fakeSource(),
      createWorker: harness.createWorker,
      brokerIntervalMs: 5,
      fetch: fakeFetch,
      online,
    });
    await assert.rejects(() => deps.extract("Diablo II"), /extraction exploded/);
    assert.equal(calls.length, 0);
  }

  // Cancel path.
  {
    const root = fakeDirHandle();
    const harness = createFakeWorkerHarness(({ message }) => {
      if (message.type !== "start") return;
      void (async () => {
        const writer = createOpfsWriter(root, message.gen);
        await writer.writeFile("partial.bin", enc.encode("partial"));
      })();
    });
    const { calls, fakeFetch } = fakeFetchRecorder();
    const online = await makeSignedInOnline("tok");
    const deps = createSetupDeps({
      build: "b1",
      root,
      source: fakeSource(),
      createWorker: harness.createWorker,
      brokerIntervalMs: 5,
      fetch: fakeFetch,
      online,
    });
    const pending = deps.extract("Diablo II");
    await new Promise((resolve) => setTimeout(resolve, 10));
    deps.cancel();
    assert.deepEqual(await pending, { cancelled: true });
    assert.equal(calls.length, 0);
  }

  // Hash failure path.
  {
    const root = fakeDirHandle();
    const harness = createFakeWorkerHarness(doneAfterWriting(root));
    const { calls, fakeFetch } = fakeFetchRecorder();
    const online = await makeSignedInOnline("tok");
    const deps = createSetupDeps({
      build: "b1",
      root,
      gen: "g-new",
      source: fakeSource(),
      createWorker: harness.createWorker,
      brokerIntervalMs: 5,
      fetch: fakeFetch,
      online,
      sha256: async () => {
        throw new Error("hash boom");
      },
    });
    await assert.rejects(() => deps.extract("Diablo II"), /hash boom/);
    assert.equal(calls.length, 0);
  }
});
