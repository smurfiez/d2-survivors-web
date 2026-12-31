// Dev harness server: serves the deminified web bundle, the shim, the setup
// page/routes, the replay kit and (for a local run) an extracted d2 data dir.
// Also hosts the dev-only API proxy, replay lease fixture and /ws-signal
// signaling relay when their flags are set.
//
//   node tools/browser/serve.mjs [--port 5299] [--web <dir>]
//     [--kit <dir>] [--api-base <url>] [--build <id>] [--replay-fixture <dir>]
//
// Defaults: --web  work/dist/web (legacy work/deminified/web if present)
//           --kit  work/dist/replay-kit
//           --setup work/dist/setup
// /d2/* is never served from disk here: only the service worker answers it
// from the active OPFS generation (fail closed with no SW). `--data` is
// accepted and ignored for backwards compatibility.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { resolveRoute } from "./lib/routes.mjs";
import { resolveSetupRoute, headersFor } from "./lib/setup-routes.mjs";
import {
  transformPlayHtml,
  rewriteApiBase,
  injectBuild,
  transformGameAsset,
  missingGamePatches,
  hasRelativeSetupLink,
} from "./lib/transform.mjs";
import { handleProxy } from "./lib/proxy.mjs";
import { createReplayFixture } from "./lib/replay-fixture.mjs";
import { attachSignaling, SIGNAL_PATH } from "./lib/signaling-dev.mjs";
import { hardenSetupCsp } from "./lib/csp.mjs";

const STOCK_API = "https://api.d2survivors.lol";
const BOOT_TAG = '<script type="module" src="/boot.js"></script>';
const SETUP_SCRIPT_TAGS = [
  '<script type="module" src="setup.js"></script>',
  '<script type="module" src="/setup/setup.js"></script>',
];
const SETUP_BOOTSTRAP_TAG =
  '<script type="module">import { initSetup } from "/shim/index.js?v=5"; await initSetup();</script>\n    ';
const SETUP_SYNC_LINK =
  '<p id="d2s-sync-link" style="margin: calc(10 * var(--u, 1px)) 0 0; font-size: calc(12 * var(--u, 1px));">' +
  '<a href="/shim/sync.html" style="color: var(--gold, #d9b867);">Send/receive files from another device</a>' +
  "</p>\n    ";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const argv = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = argv.indexOf(name);
  return i >= 0 && argv[i + 1] !== undefined && !argv[i + 1].startsWith("--")
    ? argv[i + 1]
    : fallback;
};
const pickDir = (candidates) => candidates.find((d) => d && fs.existsSync(d)) ?? null;

const workWeb = path.join(repoRoot, "work/dist/web");
const deminified = path.join(repoRoot, "work/deminified/web");
const defaultWeb = fs.existsSync(workWeb) ? workWeb : fs.existsSync(deminified) ? deminified : workWeb;
const webDir = path.resolve(repoRoot, arg("--web", defaultWeb));
const kitDir = path.resolve(repoRoot, arg("--kit", "work/dist/replay-kit"));
const setupDir = path.resolve(repoRoot, arg("--setup", "work/dist/setup"));
const port = Number(arg("--port", process.env.PORT ?? 5299));
const build = arg("--build", null);
const rawApiBase = arg("--api-base", null);
const apiBase = rawApiBase ? String(rawApiBase).replace(/\/+$/, "") : null;
const replayFixtureArg = arg("--replay-fixture", null);
const replayFixtureDir = replayFixtureArg ? path.resolve(repoRoot, replayFixtureArg) : null;
const extractWorkerPath = path.join(repoRoot, "work/dist/extract-worker.cjs");
const opts = {
  webDir,
  kitDir: pickDir([kitDir]),
  shimDir: path.join(repoRoot, "tools/browser/shim"),
  libDir: path.join(repoRoot, "tools/browser/lib"),
  siteDir: path.join(repoRoot, "tools/browser/site"),
  extractWorker: fs.existsSync(extractWorkerPath) ? extractWorkerPath : null,
};

// The replay fixture is created at startup so a bad --replay-fixture dir fails
// loudly before the server starts.
const replayFixture = replayFixtureDir ? createReplayFixture(replayFixtureDir) : null;

// Every /assets/*.js is transformed at serve time. Scan at startup so a game
// update that moves a required anchor fails loudly instead of silently serving
// an unpatched menu or link. Also verify the stock API constant is still
// present when --api-base differs from the stock API host.
function validateGameAssets() {
  const assetsDir = path.join(webDir, "assets");
  const stack = [assetsDir];
  const appliedPatches = new Set();
  let hasStockApi = false;
  while (stack.length) {
    const dir = stack.pop();
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        stack.push(full);
        continue;
      }
      if (!entry.isFile() || !entry.name.endsWith(".js")) continue;
      let source;
      try {
        source = fs.readFileSync(full, "utf8");
      } catch {
        // Unreadable asset; another one may still hold the constant.
        continue;
      }
      const transformed = transformGameAsset(entry.name, source);
      if (hasRelativeSetupLink(transformed.source)) {
        throw new Error(
          `serve: game build changed - relative setup link remains in /assets/${entry.name}`,
        );
      }
      for (const name of transformed.applied) appliedPatches.add(name);
      if (source.includes(STOCK_API)) hasStockApi = true;
    }
  }
  const missing = missingGamePatches(appliedPatches);
  if (missing.length > 0) {
    throw new Error(
      `serve: game build changed - missing game transforms: ${missing.join(", ")}`,
    );
  }
  if (apiBase && apiBase !== STOCK_API && !hasStockApi) {
    throw new Error(
      `serve: no /assets/*.js contains ${STOCK_API} - game build changed; cannot apply --api-base ${apiBase}`,
    );
  }
}
validateGameAssets();

function signalUrl(req) {
  if (apiBase) {
    try {
      const url = new URL(apiBase);
      const proto = url.protocol === "https:" || url.protocol === "wss:" ? "wss:" : "ws:";
      return `${proto}//${url.host}${SIGNAL_PATH}`;
    } catch {
      // Invalid --api-base falls back to same-origin; the proxy reports 502.
    }
  }
  const host = req?.headers?.host ?? `127.0.0.1:${port}`;
  return `ws://${host}${SIGNAL_PATH}`;
}

const jsString = (value) => JSON.stringify(String(value ?? "")).replace(/</g, "\\u003c");

let replayLockId = null;
try {
  const lockPath = path.join(repoRoot, "replay.lock.json");
  const lock = JSON.parse(fs.readFileSync(lockPath, "utf8"));
  if (typeof lock?.lockId === "string" && lock.lockId) replayLockId = lock.lockId;
} catch { replayLockId = null; }

function runtimeConfigTag(req, build = null) {
  const buildPart = build ? ` window.__d2Build = ${jsString(build)};` : "";
  const lockPart = replayLockId ? ` window.__d2LockId = ${jsString(replayLockId)};` : "";
  return `<script>window.__d2ApiBase = ${jsString(apiBase ?? "")}; window.__d2SignalUrl = ${jsString(signalUrl(req))};${buildPart}${lockPart}</script>\n    `;
}

function injectRuntimeConfig(html, req, build = null) {
  const tag = runtimeConfigTag(req, build);
  let idx = html.indexOf(BOOT_TAG);
  if (idx === -1) {
    for (const setupTag of SETUP_SCRIPT_TAGS) {
      const found = html.indexOf(setupTag);
      if (found !== -1) {
        idx = found;
        break;
      }
    }
  }
  if (idx === -1) idx = html.indexOf("</head>");
  if (idx === -1) return tag + html;
  return html.slice(0, idx) + tag + html.slice(idx);
}

// Add an anchor to the sync page inside the setup card. The setup CSS pins
// .stage to the viewport, so the link must live inside <main> (before the
// legal footer) to be visible; appending to <body> would hide it behind it.
function injectSyncLink(html) {
  if (html.includes('href="/shim/sync.html"')) return html;
  for (const marker of ['<p class="legal"', "</main>", "</body>"]) {
    const idx = html.indexOf(marker);
    if (idx !== -1) return html.slice(0, idx) + SETUP_SYNC_LINK + html.slice(idx);
  }
  return html + SETUP_SYNC_LINK;
}

// Setup page: keep its assets under /setup/* so they are served by
// resolveSetupRoute with the isolation headers, then allow the injected inline
// config script (and the API origin for attestation) in its CSP.
function transformSetupHtml(html, req) {
  let out = html.replace(
    /(<(?:link|script|img)\b[^>]*?\b(?:href|src)=")(?!\/|https?:|data:|#|\?)([^"]*)(")/gi,
    (_, pre, rel, post) => `${pre}/setup/${rel}${post}`,
  );
  out = out.replace(
    /(<meta\s+http-equiv="Content-Security-Policy"\s+content=")([^"]*)(")/i,
    (match, pre, policy, post) => `${pre}${hardenSetupCsp(policy, { apiBase })}${post}`,
  );
  out = injectRuntimeConfig(out, req, build);
  out = injectSyncLink(out);
  // Install window.d2desktop before the setup bundle runs.
  let idx = -1;
  for (const setupTag of SETUP_SCRIPT_TAGS) {
    const found = out.indexOf(setupTag);
    if (found !== -1) {
      idx = found;
      break;
    }
  }
  if (idx === -1) idx = out.indexOf("</head>");
  if (idx === -1) return SETUP_BOOTSTRAP_TAG + out;
  return out.slice(0, idx) + SETUP_BOOTSTRAP_TAG + out.slice(idx);
}

function readRequestBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on("data", (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

// Response adapter for the replay fixture (writeHead/end/statusCode/setHeader).
function createResponseAdapter(res) {
  const headers = {};
  let status = 200;
  let ended = false;
  return {
    get statusCode() {
      return status;
    },
    set statusCode(value) {
      status = Number(value) || 200;
    },
    setHeader(name, value) {
      headers[String(name).toLowerCase()] = value;
    },
    writeHead(code, extra) {
      status = Number(code) || status;
      if (extra && typeof extra === "object") {
        for (const [name, value] of Object.entries(extra)) {
          headers[String(name).toLowerCase()] = value;
        }
      }
      return this;
    },
    end(chunk) {
      if (ended) return;
      ended = true;
      const body = chunk == null
        ? Buffer.alloc(0)
        : Buffer.isBuffer(chunk)
          ? chunk
          : Buffer.from(String(chunk));
      if (!res.headersSent) {
        if (headers["content-length"] == null) headers["content-length"] = body.length;
        res.writeHead(status, headers);
      }
      res.end(body);
    },
  };
}

async function handleReplayFixture(req, res, pathname) {
  if (!replayFixture || !pathname.startsWith("/v1/replays/")) return false;
  const hasBody = req.method !== "GET" && req.method !== "HEAD";
  const body = hasBody ? await readRequestBody(req) : (req.resume?.(), undefined);
  const before = replayFixture.verdicts.length;
  const handled = replayFixture.handle(
    { method: req.method, url: req.url, body },
    createResponseAdapter(res),
  );
  if (handled) {
    console.log(`[replay-fixture] ${req.method} ${pathname}`);
    for (const record of replayFixture.verdicts.slice(before)) {
      console.log(
        `[replay-fixture] verdict lease=${record.lease} ${JSON.stringify(record.verdict)}`,
      );
    }
  }
  return handled;
}

const server = http.createServer(async (req, res) => {
  try {
    // WebKit blocks a cross-origin isolated worker's module imports (and its
    // fetch of extract-worker.cjs) unless every response opts in with CORP.
    res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
    const url = new URL(req.url, `http://${req.headers.host ?? "127.0.0.1"}`);
    const pathname = decodeURIComponent(url.pathname);

    // public/changelog.json is the single source of truth in dev too.
    if (pathname === "/changelog.json") {
      const changelogPath = path.join(repoRoot, "public/changelog.json");
      if (fs.existsSync(changelogPath)) {
        const body = fs.readFileSync(changelogPath);
        res.writeHead(200, {
          "content-type": "application/json; charset=utf-8",
          "content-length": body.length,
          "cache-control": "no-store",
        });
        res.end(body);
        return;
      }
    }

    // Replay fixture answers /v1/replays/* before the dev proxy.
    if (await handleReplayFixture(req, res, pathname)) return;

    // Dev proxy for the private server (only /v1/* and /auth/*).
    if (apiBase && (pathname.startsWith("/v1/") || pathname.startsWith("/auth/"))) {
      await handleProxy(req, res, {
        upstream: apiBase,
        corsOrigin: req.headers.origin ?? "*",
      });
      return;
    }

    // Setup page and its assets (COOP/COEP headers only here).
    if (pathname === "/setup.html" || pathname.startsWith("/setup/")) {
      const route = resolveSetupRoute(pathname, setupDir);
      if (!route) {
        res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
        res.end("not found");
        return;
      }
      let body = fs.readFileSync(route.file);
      if (route.type.startsWith("text/html")) {
        body = Buffer.from(transformSetupHtml(body.toString("utf8"), req), "utf8");
      }
      res.writeHead(200, {
        "content-type": route.type,
        "content-length": body.length,
        "cache-control": "no-store",
        ...headersFor(pathname),
      });
      res.end(body);
      return;
    }

    const route = resolveRoute(pathname, opts);
    if (!route) {
      res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
      res.end("not found");
      return;
    }

    let body = fs.readFileSync(route.file);
    if (pathname === "/claim" || pathname === "/claim/") {
      body = Buffer.from(
        injectRuntimeConfig(body.toString("utf8"), req, build),
        "utf8",
      );
    } else if (pathname === "/shim/sync.html") {
      // The sync page reads window.__d2ApiBase / window.__d2SignalUrl, so
      // inject the same runtime config as play/setup HTML before its scripts.
      body = Buffer.from(injectRuntimeConfig(body.toString("utf8"), req), "utf8");
    } else if (route.file === path.join(webDir, "play", "index.html")) {
      let html = transformPlayHtml(body.toString("utf8"));
      if (build) html = injectBuild(html, build);
      html = injectRuntimeConfig(html, req);
      body = Buffer.from(html, "utf8");
    } else if (pathname.startsWith("/assets/") && pathname.endsWith(".js")) {
      const source = body.toString("utf8");
      const transformed = transformGameAsset(path.basename(pathname), source);
      if (hasRelativeSetupLink(transformed.source)) {
        throw new Error(
          `serve: game build changed - relative setup link remains in ${pathname}`,
        );
      }
      let next = transformed.source;
      if (apiBase && source.includes(STOCK_API)) {
        next = rewriteApiBase(next, apiBase);
      }
      if (next !== source) body = Buffer.from(next, "utf8");
    }
    res.writeHead(200, {
      "content-type": route.type,
      "content-length": body.length,
      "cache-control": "no-store",
      ...headersFor(pathname),
    });
    res.end(body);
  } catch (err) {
    if (!res.headersSent) {
      res.writeHead(500, { "content-type": "text/plain; charset=utf-8" });
      res.end(String(err?.stack ?? err));
    } else {
      try {
        res.end();
      } catch {
        // Already closed.
      }
    }
  }
});

// Dev-only /ws-signal host.
const signaling = attachSignaling(server, {
  origins: process.env.D2S_WEB_ORIGINS ?? "",
});
// Close upgrades for any other path instead of leaving the socket hanging.
server.on("upgrade", (req, socket) => {
  let pathname;
  try {
    pathname = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`).pathname;
  } catch {
    pathname = req.url;
  }
  if (pathname === SIGNAL_PATH) return;
  try {
    socket.write("HTTP/1.1 404 Not Found\r\nConnection: close\r\nContent-Length: 0\r\n\r\n");
  } catch {
    // Socket already gone.
  }
  socket.destroy();
});

server.on("close", () => {
  try {
    signaling.close();
  } catch {
    // Already closed.
  }
});

server.listen(port, "127.0.0.1", () => {
  console.log(`d2-survivors-web dev harness on http://127.0.0.1:${port}/play/`);
  console.log(`  web:  ${path.relative(repoRoot, opts.webDir) || opts.webDir}`);
  console.log(`  d2:   service worker only (OPFS active generation; no disk fallback)`);
  console.log(`  kit:  ${opts.kitDir ? path.relative(repoRoot, opts.kitDir) : "(none)"}`);
  console.log(`  api:  ${apiBase ?? "(none - stock API base)"}`);
  console.log(`  build: ${build ?? "(none - game build)"}`);
  console.log(`  replay fixture: ${replayFixtureDir ? path.relative(repoRoot, replayFixtureDir) || replayFixtureDir : "(none)"}`);
  console.log(`  signal: ${apiBase ? signalUrl() : `ws://127.0.0.1:${port}${SIGNAL_PATH}`}`);
});
