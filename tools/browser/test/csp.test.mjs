import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { hardenSetupCsp, gameCsp, DEFAULT_GAME_API_BASE } from "../lib/csp.mjs";

test("hardenSetupCsp appends script-src/style-src/connect-src when absent", () => {
  const out = hardenSetupCsp("default-src 'self'; font-src 'self'", {
    apiBase: "https://api.example.com/v1",
  });
  assert.match(out, /script-src 'self' 'unsafe-inline'/);
  assert.match(out, /style-src 'self' 'unsafe-inline'/);
  assert.match(
    out,
    /connect-src 'self' https:\/\/api\.example\.com wss:\/\/api\.example\.com/,
  );
  assert.match(out, /img-src 'self' data: blob:/);
});

test("hardenSetupCsp derives ws origins from http apiBase and keeps img-src", () => {
  const out = hardenSetupCsp("default-src 'self'; img-src 'self'", {
    apiBase: "http://127.0.0.1:8788/v1",
  });
  assert.match(
    out,
    /connect-src 'self' http:\/\/127\.0\.0\.1:8788 ws:\/\/127\.0\.0\.1:8788/,
  );
  assert.match(out, /img-src 'self' data: blob:/);
  assert.equal((out.match(/data:/g) ?? []).length, 1);
});

test("hardenSetupCsp adds unsafe-inline to an existing script-src and keeps style-src self", () => {
  const out = hardenSetupCsp("default-src 'self'; script-src 'self'; style-src 'unsafe-inline'", {
    apiBase: "",
  });
  assert.match(out, /script-src 'self' 'unsafe-inline'/);
  assert.match(out, /style-src 'unsafe-inline' 'self'/);
  assert.equal(out.includes("connect-src"), false);
});

test("hardenSetupCsp does not duplicate existing tokens and extends existing connect-src", () => {
  const out = hardenSetupCsp(
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; connect-src 'self'",
    { apiBase: "https://api.example.com" },
  );
  assert.equal((out.match(/'unsafe-inline'/g) ?? []).length, 2);
  assert.match(
    out,
    /connect-src 'self' https:\/\/api\.example\.com wss:\/\/api\.example\.com/,
  );
});

test("hardenSetupCsp throws when script-src cannot allow unsafe-inline (nonce/hash)", () => {
  assert.throws(
    () => hardenSetupCsp("default-src 'self'; script-src 'nonce-abc123'"),
    /nonce\/hash|unsafe-inline/,
  );
  assert.throws(
    () => hardenSetupCsp("script-src 'sha256-deadbeef'"),
    /nonce\/hash|unsafe-inline/,
  );
});

function parseHeaders(text) {
  const blocks = new Map();
  let current = null;
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    if (!/^\s/.test(line)) {
      current = trimmed;
      blocks.set(current, { detached: new Set() });
    } else if (current) {
      if (trimmed.startsWith("!")) {
        blocks.get(current).detached.add(trimmed.slice(1).trim().toLowerCase());
        continue;
      }
      const idx = line.indexOf(":");
      blocks.get(current)[line.slice(0, idx).trim().toLowerCase()] = line
        .slice(idx + 1)
        .trim();
    }
  }
  return blocks;
}

const headersFile = fs.readFileSync(new URL("../deploy/pages/_headers", import.meta.url), "utf8");
const headerBlocks = parseHeaders(headersFile);
const GAME_ROUTES = ["/play/*", "/shim/*", "/leaderboards/*"];

test("Pages _headers sets global security headers on /*", () => {
  const h = headerBlocks.get("/*");
  assert.ok(h, "/* block present");
  assert.equal(h["x-content-type-options"], "nosniff");
  assert.equal(h["referrer-policy"], "no-referrer");
  assert.equal(h["x-frame-options"], "DENY");
  for (const feature of [
    "camera=()",
    "microphone=()",
    "geolocation=()",
    "payment=()",
    "usb=()",
  ]) {
    assert.ok(h["permissions-policy"].includes(feature), `Permissions-Policy has ${feature}`);
  }
  assert.equal(h["content-security-policy"], undefined);
});

test("gameCsp matches the Pages CSP on play, shim and leaderboards routes", () => {
  const expected = gameCsp();
  for (const route of GAME_ROUTES) {
    assert.equal(
      headerBlocks.get(route)?.["content-security-policy"],
      expected,
      `${route} CSP matches gameCsp()`,
    );
  }
});

test("gameCsp allows self, blob replay workers, API/wss and Turnstile without broad sources", () => {
  const policy = gameCsp();
  const directives = Object.fromEntries(
    policy
      .split(";")
      .map((part) => part.trim().split(/\s+/))
      .map(([name, ...tokens]) => [name, tokens]),
  );
  assert.deepEqual(directives["default-src"], ["'self'"]);
  assert.ok(directives["script-src"].includes("'self'"));
  assert.ok(directives["script-src"].includes("'unsafe-inline'"));
  // PixiJS's startup check and the replay kit's AsyncFunction require eval.
  assert.ok(directives["script-src"].includes("'unsafe-eval'"));
  assert.ok(directives["script-src"].includes("blob:"));
  assert.ok(directives["script-src"].includes("https://challenges.cloudflare.com"));
  assert.deepEqual(directives["connect-src"], [
    "'self'",
    "https://d2s-api.smurfiez.com",
    "wss://d2s-api.smurfiez.com",
    "https://challenges.cloudflare.com",
  ]);
  assert.deepEqual(directives["worker-src"], ["'self'", "blob:"]);
  assert.deepEqual(directives["frame-src"], ["https://challenges.cloudflare.com"]);
  assert.deepEqual(directives["img-src"], ["'self'", "data:", "blob:"]);
  assert.deepEqual(directives["style-src"], ["'self'", "'unsafe-inline'"]);
  assert.deepEqual(directives["font-src"], ["'self'", "data:"]);
  assert.deepEqual(directives["object-src"], ["'none'"]);
  assert.deepEqual(directives["base-uri"], ["'self'"]);
  assert.equal(policy.includes("'unsafe-eval'"), true);
  assert.equal(policy.includes("*"), false);
  assert.equal(policy.includes("http://"), false);
});

test("gameCsp derives API and websocket origins from apiBase", () => {
  const https = gameCsp({ apiBase: "https://api.example.com/v1/" });
  assert.match(
    https,
    /connect-src 'self' https:\/\/api\.example\.com wss:\/\/api\.example\.com https:\/\/challenges\.cloudflare\.com/,
  );
  assert.equal(https.includes("d2s-api.smurfiez.com"), false);

  const http = gameCsp({ apiBase: "http://127.0.0.1:8788" });
  assert.match(
    http,
    /connect-src 'self' http:\/\/127\.0\.0\.1:8788 ws:\/\/127\.0\.0\.1:8788 https:\/\/challenges\.cloudflare\.com/,
  );

  assert.equal(DEFAULT_GAME_API_BASE, "https://d2s-api.smurfiez.com");
  assert.equal(gameCsp({}), gameCsp({ apiBase: "" }));
  assert.equal(gameCsp({ apiBase: "not a url" }), gameCsp());
});

test("Pages _headers keeps COOP/COEP only on setup routes and the extract worker", () => {
  const isolated = new Set(["/setup.html", "/setup", "/setup/*"]);
  const workerEntry = "/shim/extract/extractor.worker.js";
  // WebKit needs COEP + CORP on the worker's imported modules and its fetched
  // extractor bundle too; COEP alone does not isolate a document without COOP.
  const workerGraph = new Set([
    "/shim/extract/*",
    "/shim/node/*",
    "/shim/opfs.js",
    "/shim/audio-aac.js",
    "/shim/vendor/*",
    "/extract-worker.cjs",
  ]);
  const coepOnly = new Set(["/shim/asset-pack.worker.js", "/shim/asset-pack.mjs"]);
  for (const route of [...isolated, workerEntry, ...workerGraph, ...coepOnly]) {
    assert.ok(headerBlocks.has(route), `${route} block present`);
  }
  for (const route of isolated) {
    const h = headerBlocks.get(route);
    assert.equal(h["cross-origin-opener-policy"], "same-origin");
    assert.equal(h["cross-origin-embedder-policy"], "require-corp");
  }
  const workerHeaders = headerBlocks.get(workerEntry);
  assert.equal(workerHeaders["cross-origin-opener-policy"], "same-origin");
  assert.equal(workerHeaders["cross-origin-embedder-policy"], undefined, "COEP comes once from /shim/extract/*");
  for (const route of workerGraph) {
    const h = headerBlocks.get(route);
    assert.equal(h["cross-origin-opener-policy"], undefined, `no COOP on ${route}`);
    assert.equal(h["cross-origin-embedder-policy"], "require-corp");
  }
  for (const route of coepOnly) {
    const h = headerBlocks.get(route);
    assert.equal(h["cross-origin-opener-policy"], undefined, `no COOP on ${route}`);
    assert.equal(h["cross-origin-embedder-policy"], "require-corp");
  }
  for (const [route, h] of headerBlocks) {
    if (isolated.has(route) || route === workerEntry || workerGraph.has(route) || coepOnly.has(route)) continue;
    assert.equal(h["cross-origin-opener-policy"], undefined, `no COOP on ${route}`);
    assert.equal(h["cross-origin-embedder-policy"], undefined, `no COEP on ${route}`);
  }
  assert.equal(headerBlocks.get("/*")["cross-origin-resource-policy"], "same-origin");
  for (const route of GAME_ROUTES) assert.ok(headerBlocks.has(route), `${route} block present`);
  assert.match(headerBlocks.get("/play/*")["cache-control"], /no-cache/);
  assert.match(headerBlocks.get("/shim/*")["cache-control"], /no-cache/);
  assert.match(headerBlocks.get("/assets/*")["cache-control"], /immutable/);
});

test("Pages _headers sends each isolation header once per route", () => {
  function matches(pattern, pathname) {
    if (pattern === pathname) return true;
    if (!pattern.includes("*")) return false;
    const source = pattern
      .split("*")
      .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
      .join(".*");
    return new RegExp(`^${source}$`).test(pathname);
  }
  function valuesFor(pathname, name) {
    const values = [];
    for (const [pattern, block] of headerBlocks) {
      if (matches(pattern, pathname) && Object.hasOwn(block, name)) values.push(block[name]);
    }
    return values;
  }
  const routes = [
    "/setup",
    "/setup.html",
    "/setup/setup.js",
    "/shim/extract/extractor.worker.js",
    "/shim/extract/protocol.js",
    "/shim/extract/setup-deps.js",
    "/shim/index.js",
    "/shim/node/path.js",
    "/shim/opfs.js",
    "/shim/audio-aac.js",
    "/shim/vendor/mp4-muxer.js",
    "/shim/asset-pack.worker.js",
    "/shim/asset-pack.mjs",
    "/extract-worker.cjs",
    "/play/index.html",
    "/",
  ];
  for (const route of routes) {
    for (const name of ["cross-origin-embedder-policy", "cross-origin-opener-policy"]) {
      const values = valuesFor(route, name);
      assert.ok(
        values.length <= 1,
        `${route} ${name} must be set by at most one matching block (got ${JSON.stringify(values)})`,
      );
    }
  }
  // Cloudflare sends every matching block's headers; two COEP lines make
  // Chrome block the module worker with coep-frame-resource-needs-coep-header.
  assert.deepEqual(valuesFor("/shim/extract/extractor.worker.js", "cross-origin-embedder-policy"), ["require-corp"]);
  assert.deepEqual(valuesFor("/shim/extract/extractor.worker.js", "cross-origin-opener-policy"), ["same-origin"]);
  for (const route of ["/shim/asset-pack.worker.js", "/shim/asset-pack.mjs"]) {
    assert.deepEqual(valuesFor(route, "cross-origin-embedder-policy"), ["require-corp"], route);
    assert.deepEqual(valuesFor(route, "cross-origin-opener-policy"), [], route);
  }
});

test("Pages _headers keeps microphone=() globally and allows microphone=(self) on sync routes", () => {
  const routes = [...headerBlocks.keys()];
  const globalHeaders = headerBlocks.get("/*");
  assert.ok(globalHeaders["permissions-policy"].includes("microphone=()"));

  const SELF_MIC = "camera=(), microphone=(self), geolocation=(), payment=(), usb=()";
  for (const setupRoute of ["/setup", "/setup.html", "/setup/*"]) {
    const h = headerBlocks.get(setupRoute);
    assert.ok(h, `${setupRoute} block present`);
    assert.ok(h.detached.has("permissions-policy"), `${setupRoute} detaches /* Permissions-Policy`);
    assert.equal(h["permissions-policy"], SELF_MIC, setupRoute);
  }

  const shimIdx = routes.indexOf("/shim/*");
  assert.ok(shimIdx >= 0, "/shim/* block present");

  for (const syncRoute of ["/shim/sync.html", "/shim/sync"]) {
    const idx = routes.indexOf(syncRoute);
    assert.ok(idx > shimIdx, `${syncRoute} must appear after /shim/* so it overrides /*`);
    const h = headerBlocks.get(syncRoute);
    assert.ok(h, `${syncRoute} block present`);
    assert.ok(
      h.detached.has("permissions-policy"),
      `${syncRoute} detaches /* Permissions-Policy before overriding`,
    );
    assert.equal(
      h["permissions-policy"],
      "camera=(), microphone=(self), geolocation=(), payment=(), usb=()",
    );
    assert.equal(h.detached.has("cache-control"), false);
    assert.equal(h.detached.has("content-security-policy"), false);
  }
  assert.match(headerBlocks.get("/shim/*")["cache-control"], /no-cache/);
  assert.equal(headerBlocks.get("/shim/*")["content-security-policy"], gameCsp());
});
