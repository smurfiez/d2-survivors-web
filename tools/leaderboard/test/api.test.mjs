import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { createClient, DEFAULT_BASE_URL, RequestError } from "../api.mjs";

const ROW = {
  rank: 1,
  id: "run-1",
  player: "p1",
  name: "Alice",
  class: "amazon",
  level: 40,
  time: 123.4,
  endedAt: "2026-12-28T00:00:00Z",
  flags: [],
  continued: false,
  glow: true,
  replay: false,
  act: 5,
  build: [{ skill: "jab", rank: 10 }],
};

const TIERS = {
  highest: 1,
  tiers: [
    {
      tier: 1,
      runs: 50,
      players: 20,
      best: { time: 123.4, name: "Alice", class: "amazon" },
      classes: ["amazon"],
    },
  ],
};

const BOARD = {
  board: "tier-1",
  total: 1,
  rows: [ROW],
  checking: [{ ...ROW, rank: 0, id: "run-pending" }],
};

const LADDER = {
  total: 1,
  rows: [
    {
      rank: 1,
      player: "p1",
      name: "Alice",
      class: "amazon",
      level: 40,
      xp: 1000,
      deep: 10,
      run: "run-1",
    },
  ],
};

const TOP = {
  mode: "softcore",
  computed: "2026-12-28T00:00:00Z",
  most: {},
  classes: { amazon: { runs: [], skills: [], items: [], passives: [] } },
};

async function withServer(handler, fn) {
  const server = http.createServer(handler);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  try {
    return await fn(`http://127.0.0.1:${port}`);
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
}

function jsonHandler(routes, requests = []) {
  return (req, res) => {
    requests.push(req.url);
    const route = routes[req.url];
    if (typeof route === "function") return route(req, res);
    if (route === undefined) {
      res.writeHead(404, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: "not found" }));
      return;
    }
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify(route));
  };
}

function clientFor(baseUrl, extra = {}) {
  return createClient({ baseUrl, retryBaseMs: 5, timeoutMs: 100, ...extra });
}

test("DEFAULT_BASE_URL is the public leaderboard API base", () => {
  assert.equal(DEFAULT_BASE_URL, "https://api.d2survivors.lol/v1/lb");
});

test("endpoint paths and query strings match the API", async () => {
  const requests = [];
  const routes = {
    "/tiers": TIERS,
    "/tiers?mode=hc": TIERS,
    "/boards/hc-tier-7?class=amazon&limit=1": BOARD,
    "/hc/ladder?class=amazon": LADDER,
    "/hc/ladder": LADDER,
    "/top": TOP,
    "/top?mode=hc": { ...TOP, mode: "hardcore" },
  };
  await withServer(jsonHandler(routes, requests), async (baseUrl) => {
    const client = clientFor(baseUrl);
    await client.tiers("sc");
    await client.tiers("hc");
    await client.board("hc:tier-7:amazon", { limit: 1 });
    await client.hcLadder("amazon");
    await client.hcLadder(null);
    await client.top("sc");
    await client.top("hc");
  });
  assert.deepEqual(requests, [
    "/tiers",
    "/tiers?mode=hc",
    "/boards/hc-tier-7?class=amazon&limit=1",
    "/hc/ladder?class=amazon",
    "/hc/ladder",
    "/top",
    "/top?mode=hc",
  ]);
});

test("retries 503 twice then resolves with parsed JSON", async () => {
  let count = 0;
  const handler = (req, res) => {
    count += 1;
    if (count <= 2) {
      res.writeHead(503, { "content-type": "text/plain" });
      res.end("unavailable");
      return;
    }
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify(TIERS));
  };
  await withServer(handler, async (baseUrl) => {
    const result = await clientFor(baseUrl).tiers("sc");
    assert.deepEqual(result, TIERS);
  });
  assert.equal(count, 3);
});

test("honors Retry-After: 0 on 429 then resolves", async () => {
  let count = 0;
  const handler = (req, res) => {
    count += 1;
    if (count === 1) {
      res.writeHead(429, { "retry-after": "0", "content-type": "text/plain" });
      res.end("slow down");
      return;
    }
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify(TIERS));
  };
  await withServer(handler, async (baseUrl) => {
    const result = await clientFor(baseUrl).tiers("sc");
    assert.deepEqual(result, TIERS);
  });
  assert.equal(count, 2);
});

test("400 fails immediately with RequestError status 400 and one request", async () => {
  let count = 0;
  const handler = (req, res) => {
    count += 1;
    res.writeHead(400, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: "bad request" }));
  };
  await withServer(handler, async (baseUrl) => {
    await assert.rejects(
      () => clientFor(baseUrl).tiers("sc"),
      (err) => {
        assert.ok(err instanceof RequestError);
        assert.equal(err.status, 400);
        assert.equal(err.path, "tiers");
        assert.match(err.body, /bad request/);
        return true;
      },
    );
  });
  assert.equal(count, 1);
});

test("malformed JSON rejects with RequestError", async () => {
  const handler = (req, res) => {
    res.writeHead(200, { "content-type": "text/html" });
    res.end("<html>cloudflare error</html>");
  };
  await withServer(handler, async (baseUrl) => {
    await assert.rejects(
      () => clientFor(baseUrl).tiers("sc"),
      (err) => {
        assert.ok(err instanceof RequestError);
        assert.equal(err.status, 200);
        assert.match(err.body, /<html>/);
        return true;
      },
    );
  });
});

test("timeouts retry and reject with RequestError status null", async () => {
  let count = 0;
  const handler = (req, res) => {
    count += 1;
    // intentionally never respond
    void res;
  };
  await withServer(handler, async (baseUrl) => {
    const client = createClient({ baseUrl, retryBaseMs: 5, timeoutMs: 50, retries: 2 });
    await assert.rejects(
      () => client.tiers("sc"),
      (err) => {
        assert.ok(err instanceof RequestError);
        assert.equal(err.status, null);
        assert.equal(err.path, "tiers");
        return true;
      },
    );
  });
  assert.equal(count, 3);
});

test("retries exhausted on 500 reject after 1 + retries requests", async () => {
  let count = 0;
  const handler = (req, res) => {
    count += 1;
    res.writeHead(500, { "content-type": "text/plain" });
    res.end("server error");
  };
  await withServer(handler, async (baseUrl) => {
    const client = createClient({ baseUrl, retryBaseMs: 5, timeoutMs: 100, retries: 2 });
    await assert.rejects(
      () => client.tiers("sc"),
      (err) => {
        assert.ok(err instanceof RequestError);
        assert.equal(err.status, 500);
        return true;
      },
    );
  });
  assert.equal(count, 3);
});

test("validation rejects empty objects for every endpoint", async () => {
  const handler = (req, res) => {
    res.writeHead(200, { "content-type": "application/json" });
    res.end("{}");
  };
  await withServer(handler, async (baseUrl) => {
    const client = clientFor(baseUrl);
    await assert.rejects(() => client.board("sc:tier-1"), RequestError);
    await assert.rejects(() => client.tiers("sc"), RequestError);
    await assert.rejects(() => client.hcLadder(null), RequestError);
    await assert.rejects(() => client.top("sc"), RequestError);
    await assert.rejects(() => client.runDetail("run-1"), RequestError);
  });
});

test("validation rejects unknown class and rank 0 rows in board rows", async () => {
  const badClass = {
    ...BOARD,
    rows: [{ ...ROW, class: "bogus" }],
  };
  const badRank = {
    ...BOARD,
    rows: [{ ...ROW, rank: 0 }],
  };
  for (const payload of [badClass, badRank]) {
    const handler = (req, res) => {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify(payload));
    };
    await withServer(handler, async (baseUrl) => {
      await assert.rejects(() => clientFor(baseUrl).board("sc:tier-1"), RequestError);
    });
  }
});

test("validation rejects unknown class in tiers classes list and malformed ladder", async () => {
  const badTiers = {
    ...TIERS,
    tiers: [{ ...TIERS.tiers[0], classes: ["bogus"] }],
  };
  const badLadder = { total: 1, rows: "nope" };
  const routes = { "/tiers": badTiers, "/hc/ladder": badLadder };
  await withServer(jsonHandler(routes), async (baseUrl) => {
    const client = clientFor(baseUrl);
    await assert.rejects(() => client.tiers("sc"), RequestError);
    await assert.rejects(() => client.hcLadder(null), RequestError);
  });
});

test("valid fixtures pass through parsed JSON", async () => {
  const routes = {
    "/tiers": TIERS,
    "/boards/hc-tier-7?class=amazon&limit=1": BOARD,
    "/hc/ladder": LADDER,
    "/top": TOP,
  };
  await withServer(jsonHandler(routes), async (baseUrl) => {
    const client = clientFor(baseUrl);
    assert.deepEqual(await client.tiers("sc"), TIERS);
    assert.deepEqual(await client.board("hc:tier-7:amazon", { limit: 1 }), BOARD);
    assert.deepEqual(await client.hcLadder(null), LADDER);
    assert.deepEqual(await client.top("sc"), TOP);
  });
});

const DETAIL = {
  v: 6,
  runId: "abc",
  player: "p1",
  name: "Alice",
  board: { kind: "tier", tier: 100 },
  time: 111.2,
  hero: { class: "amazon", level: 99, stats: [], skills: [] },
};

test("runDetail fetches /runs/<id> and validates the payload", async () => {
  const requests = [];
  const routes = { "/runs/run-1": DETAIL };
  await withServer(jsonHandler(routes, requests), async (baseUrl) => {
    const result = await clientFor(baseUrl).runDetail("run-1");
    assert.deepEqual(result, { state: "fetched", detail: DETAIL });
  });
  assert.deepEqual(requests, ["/runs/run-1"]);
});

test("runDetail maps 404 to gone without retrying", async () => {
  let count = 0;
  const handler = (req, res) => {
    count += 1;
    res.writeHead(404, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: "gone", message: "No such run." }));
  };
  await withServer(handler, async (baseUrl) => {
    const result = await clientFor(baseUrl).runDetail("missing");
    assert.deepEqual(result, { state: "gone" });
  });
  assert.equal(count, 1);
});

test("runDetail retries 500 and rejects when retries are exhausted", async () => {
  let count = 0;
  const handler = (req, res) => {
    count += 1;
    res.writeHead(500, { "content-type": "text/plain" });
    res.end("server error");
  };
  await withServer(handler, async (baseUrl) => {
    const client = createClient({ baseUrl, retryBaseMs: 5, timeoutMs: 100, retries: 2 });
    await assert.rejects(() => client.runDetail("run-1"), RequestError);
  });
  assert.equal(count, 3);
});

test("runDetail validation rejects non-object or malformed payloads", async () => {
  for (const payload of [{}, { runId: "x" }, { runId: "x", hero: "nope", board: {} }, { runId: 1, hero: {}, board: {} }]) {
    const handler = (req, res) => {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify(payload));
    };
    await withServer(handler, async (baseUrl) => {
      await assert.rejects(() => clientFor(baseUrl).runDetail("run-1"), RequestError);
    });
  }
});
