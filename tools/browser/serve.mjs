// Dev harness server: serves the source-built web tree and setup page
// (tools/browser/lib/build-src.mjs output under work/dist/), the shim, the
// replay kit and (for a local run) an extracted d2 data dir. Also hosts the
// dev-only API proxy, replay lease fixture and /ws-signal signaling relay when
// their flags are set.
//
//   node tools/browser/serve.mjs [--port 5299] [--web <dir>] [--setup <dir>]
//     [--extract-worker <file>] [--kit <dir>] [--api-base <url>]
//     [--build <id>] [--replay-fixture <dir>]
//
// Defaults: --web  work/dist/web
//           --setup  work/dist/setup
//           --extract-worker  work/dist/extract-worker.cjs
//           --kit  work/dist/kit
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
  injectBuild,
  injectRuntimeConfig,
  transformSetupHtml,
} from "./lib/transform.mjs";
import { handleProxy } from "./lib/proxy.mjs";
import { createReplayFixture } from "./lib/replay-fixture.mjs";
import { attachSignaling, SIGNAL_PATH } from "./lib/signaling-dev.mjs";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const argv = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = argv.indexOf(name);
  return i >= 0 && argv[i + 1] !== undefined && !argv[i + 1].startsWith("--")
    ? argv[i + 1]
    : fallback;
};

const webDir = path.resolve(repoRoot, arg("--web", "work/dist/web"));
const setupDir = path.resolve(repoRoot, arg("--setup", "work/dist/setup"));
const extractWorkerPath = path.resolve(repoRoot, arg("--extract-worker", "work/dist/extract-worker.cjs"));
const kitDir = path.resolve(repoRoot, arg("--kit", "work/dist/kit"));
const port = Number(arg("--port", process.env.PORT ?? 5299));
const build = arg("--build", null);
const rawApiBase = arg("--api-base", null);
const apiBase = rawApiBase ? String(rawApiBase).replace(/\/+$/, "") : null;
const replayFixtureArg = arg("--replay-fixture", null);
const replayFixtureDir = replayFixtureArg ? path.resolve(repoRoot, replayFixtureArg) : null;
const opts = {
  webDir,
  kitDir: fs.existsSync(kitDir) ? kitDir : null,
  setupDir,
  shimDir: path.join(repoRoot, "tools/browser/shim"),
  libDir: path.join(repoRoot, "tools/browser/lib"),
  extractWorker: fs.existsSync(extractWorkerPath) ? extractWorkerPath : null,
};

// The replay fixture is created at startup so a bad --replay-fixture dir fails
// loudly before the server starts.
const replayFixture = replayFixtureDir ? createReplayFixture(replayFixtureDir) : null;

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

// Setup page: rewrite relative assets to /setup/*, harden CSP for the injected
// inline config/bootstrap/sync link and API origin, inject runtime config, the
// sync link and the setup bootstrap.
function setupHtmlFor(html, req) {
  return transformSetupHtml(html, {
    apiBase: apiBase ?? "",
    signalUrl: signalUrl(req),
    build,
    kitId: null,
  });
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
    const url = new URL(req.url, `http://${req.headers.host ?? "127.0.0.1"}`);
    const pathname = decodeURIComponent(url.pathname);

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
        body = Buffer.from(setupHtmlFor(body.toString("utf8"), req), "utf8");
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
    if (pathname === "/shim/sync.html") {
      // The sync page reads window.__d2ApiBase / window.__d2SignalUrl, so
      // inject the same runtime config as play/setup HTML before its scripts.
      body = Buffer.from(
        injectRuntimeConfig(body.toString("utf8"), apiBase ?? "", signalUrl(req)),
        "utf8",
      );
    } else if (route.file === path.join(webDir, "play", "index.html")) {
      let html = transformPlayHtml(body.toString("utf8"));
      if (build) html = injectBuild(html, build);
      html = injectRuntimeConfig(html, apiBase ?? "", signalUrl(req));
      body = Buffer.from(html, "utf8");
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
  console.log(`  setup: ${path.relative(repoRoot, setupDir) || setupDir}`);
  console.log(`  d2:   service worker only (OPFS active generation; no disk fallback)`);
  console.log(`  kit:  ${opts.kitDir ? path.relative(repoRoot, opts.kitDir) : "(none)"}`);
  console.log(`  api:  ${apiBase ?? "(none - same-origin runtime config)"}`);
  console.log(`  build: ${build ?? "(none - source build label)"}`);
  console.log(`  replay fixture: ${replayFixtureDir ? path.relative(repoRoot, replayFixtureDir) || replayFixtureDir : "(none)"}`);
  console.log(`  signal: ${apiBase ? signalUrl() : `ws://127.0.0.1:${port}${SIGNAL_PATH}`}`);
});
