import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { handleProxy } from "../lib/proxy.mjs";

const CORS_ORIGIN = "http://127.0.0.1:5299";

function listen(server) {
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server.address().port)));
}

function close(server) {
  return new Promise((resolve) => server.close(() => resolve()));
}

async function startPair(t, upstreamHandler) {
  let hits = 0;
  const upstream = http.createServer((req, res) => {
    hits += 1;
    if (upstreamHandler) return upstreamHandler(req, res);
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(
        JSON.stringify({
          method: req.method,
          url: req.url,
          auth: req.headers.authorization,
          build: req.headers["x-d2s-build"],
          body: Buffer.concat(chunks).toString("utf8"),
        }),
      );
    });
  });
  const upstreamPort = await listen(upstream);

  const proxy = http.createServer((req, res) => {
    handleProxy(req, res, {
      upstream: `http://127.0.0.1:${upstreamPort}`,
      corsOrigin: CORS_ORIGIN,
    }).catch((err) => {
      if (!res.headersSent) res.writeHead(500);
      res.end(String(err));
    });
  });
  const proxyPort = await listen(proxy);

  t.after(async () => {
    await close(proxy);
    await close(upstream);
  });

  return {
    base: `http://127.0.0.1:${proxyPort}`,
    upstreamPort,
    hits: () => hits,
  };
}

test("forwards method, path, query, headers and body, and adds CORS", async (t) => {
  const { base } = await startPair(t);
  const res = await fetch(`${base}/v1/echo?x=1&y=two`, {
    method: "POST",
    headers: {
      authorization: "Bearer token-123",
      "content-type": "application/json",
      "x-d2s-build": "1.0.0",
    },
    body: JSON.stringify({ hello: "world" }),
  });
  assert.equal(res.status, 200);
  const echo = await res.json();
  assert.equal(echo.method, "POST");
  assert.equal(echo.url, "/v1/echo?x=1&y=two");
  assert.equal(echo.auth, "Bearer token-123");
  assert.equal(echo.build, "1.0.0");
  assert.equal(echo.body, JSON.stringify({ hello: "world" }));

  assert.equal(res.headers.get("access-control-allow-origin"), CORS_ORIGIN);
  assert.equal(res.headers.get("access-control-allow-credentials"), "true");
  assert.equal(res.headers.get("access-control-allow-headers"), "authorization, content-type, x-d2s-build");
});

test("answers OPTIONS preflight with 204 without contacting upstream", async (t) => {
  const { base, hits } = await startPair(t);
  const res = await fetch(`${base}/v1/players`, {
    method: "OPTIONS",
    headers: {
      origin: CORS_ORIGIN,
      "access-control-request-method": "POST",
      "access-control-request-headers": "authorization, content-type, x-d2s-build",
    },
  });
  assert.equal(res.status, 204);
  assert.equal(res.headers.get("access-control-allow-origin"), CORS_ORIGIN);
  assert.equal(res.headers.get("access-control-allow-credentials"), "true");
  assert.equal(res.headers.get("access-control-allow-headers"), "authorization, content-type, x-d2s-build");
  assert.match(res.headers.get("access-control-allow-methods") ?? "", /POST/);
  assert.equal(hits(), 0);
});

test("passes upstream status and headers back minus hop-by-hop and CORS duplicates", async (t) => {
  const { base } = await startPair(t, (req, res) => {
    res.writeHead(201, {
      "content-type": "text/plain",
      "x-upstream": "yes",
      "access-control-allow-origin": "*",
      "access-control-allow-credentials": "false",
      "access-control-allow-headers": "*",
    });
    res.end("created");
  });
  const res = await fetch(`${base}/v1/thing`, { method: "PUT", body: "x" });
  assert.equal(res.status, 201);
  assert.equal(await res.text(), "created");
  assert.equal(res.headers.get("x-upstream"), "yes");
  assert.equal(res.headers.get("access-control-allow-origin"), CORS_ORIGIN);
  assert.equal(res.headers.get("access-control-allow-credentials"), "true");
  assert.equal(res.headers.get("access-control-allow-headers"), "authorization, content-type, x-d2s-build");
});

test("responds 502 when upstream is unreachable", async (t) => {
  const dead = http.createServer();
  const deadPort = await listen(dead);
  await close(dead);

  const proxy = http.createServer((req, res) => {
    handleProxy(req, res, { upstream: `http://127.0.0.1:${deadPort}`, corsOrigin: CORS_ORIGIN });
  });
  const port = await listen(proxy);
  t.after(() => close(proxy));

  const res = await fetch(`http://127.0.0.1:${port}/v1/anything`);
  assert.equal(res.status, 502);
  assert.equal(res.headers.get("access-control-allow-origin"), CORS_ORIGIN);
  await res.text();
});
