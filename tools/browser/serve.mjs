// Dev harness server: serves the deminified web bundle, the shim, the setup
// page/routes, the replay kit and (for a local run) an extracted d2 data dir.
// Also hosts the dev-only API proxy, replay lease fixture and /ws-signal
// signaling relay when their flags are set.
//
//   node tools/browser/serve.mjs [--port 5299] [--web <dir>] [--data <dir>]
//     [--kit <dir>] [--api-base <url>] [--build <id>] [--replay-fixture <dir>]
//
// Defaults: --web  work/deminified/web if present, else extracted/desktop/dist/web
//           --data D2_DATA_DIR or ~/Library/Application Support/D2 Survivors CDP/d2
//           --kit  extracted/desktop/dist/replay-kit
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { resolveRoute } from "./lib/routes.mjs";
import { resolveSetupRoute, headersFor } from "./lib/setup-routes.mjs";
import { transformPlayHtml, rewriteApiBase, injectBuild } from "./lib/transform.mjs";
import { handleProxy } from "./lib/proxy.mjs";
import { createReplayFixture } from "./lib/replay-fixture.mjs";
import { attachSignaling, SIGNAL_PATH } from "./lib/signaling-dev.mjs";

const STOCK_API = "https://api.d2survivors.lol";
const BOOT_TAG = '<script type="module" src="/boot.js"></script>';
const SETUP_SCRIPT_TAGS = [
  '<script type="module" src="setup.js"></script>',
  '<script type="module" src="/setup/setup.js"></script>',
];
const SETUP_BOOTSTRAP_TAG =
  '<script type="module">import { initSetup } from "/shim/index.js"; await initSetup();</script>\n    ';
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

const deminified = path.join(repoRoot, "work/deminified/web");
const extractedWeb = path.join(repoRoot, "extracted/desktop/dist/web");
const webDir = path.resolve(repoRoot, arg("--web", fs.existsSync(deminified) ? deminified : extractedWeb));
const dataDir = arg("--data", process.env.D2_DATA_DIR
  ?? path.join(os.homedir(), "Library/Application Support/D2 Survivors CDP/d2"));
const kitDir = path.resolve(repoRoot, arg("--kit", "extracted/desktop/dist/replay-kit"));
const port = Number(arg("--port", process.env.PORT ?? 5299));
const build = arg("--build", null);
const rawApiBase = arg("--api-base", null);
const apiBase = rawApiBase ? String(rawApiBase).replace(/\/+$/, "") : null;
const replayFixtureArg = arg("--replay-fixture", null);
const replayFixtureDir = replayFixtureArg ? path.resolve(repoRoot, replayFixtureArg) : null;
const extractWorkerPath = path.join(repoRoot, "extracted/desktop/dist/extract-worker.cjs");
const opts = {
  webDir,
  dataDir: pickDir([dataDir, path.join(os.homedir(), "Library/Application Support/D2 Survivors/d2")]),
  kitDir: pickDir([kitDir]),
  shimDir: path.join(repoRoot, "tools/browser/shim"),
  libDir: path.join(repoRoot, "tools/browser/lib"),
  extractWorker: fs.existsSync(extractWorkerPath) ? extractWorkerPath : null,
};

// The replay fixture is created at startup so a bad --replay-fixture dir fails
// loudly before the server starts.
const replayFixture = replayFixtureDir ? createReplayFixture(replayFixtureDir) : null;

// When --api-base differs from the stock API host, at least one served .js
// asset must still contain the compiled constant or the game build changed and
// the rewrite anchor is gone. Fail at startup instead of silently serving an
// unrewritten game.
function assertApiBaseAnchor() {
  if (!apiBase || apiBase === STOCK_API) return;
  const assetsDir = path.join(webDir, "assets");
  const stack = [assetsDir];
  let found = false;
  while (stack.length && !found) {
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
      try {
        if (fs.readFileSync(full, "utf8").includes(STOCK_API)) {
          found = true;
          break;
        }
      } catch {
        // Unreadable asset; another one may still hold the constant.
      }
    }
  }
  if (!found) {
    throw new Error(
      `serve: no /assets/*.js contains ${STOCK_API} - game build changed; cannot apply --api-base ${apiBase}`,
    );
  }
}
assertApiBaseAnchor();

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

function runtimeConfigTag(req) {
  return `<script>window.__d2ApiBase = ${jsString(apiBase ?? "")}; window.__d2SignalUrl = ${jsString(signalUrl(req))};</script>\n    `;
}

function injectRuntimeConfig(html, req) {
  const tag = runtimeConfigTag(req);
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
    (match, pre, policy, post) => {
      let next = policy.trim();
      if (!/(?:^|;)\s*script-src\b/i.test(next)) next += "; script-src 'self' 'unsafe-inline'";
      if (apiBase) {
        try {
          const origin = new URL(apiBase).origin;
          if (!/(?:^|;)\s*connect-src\b/i.test(next)) next += `; connect-src 'self' ${origin}`;
        } catch {
          // Invalid --api-base: no extra connect-src.
        }
      }
      return `${pre}${next}${post}`;
    },
  );
  out = injectRuntimeConfig(out, req);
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
      const route = resolveSetupRoute(pathname);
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
    if (pathname === "/shim/sync.html") {
      // The sync page reads window.__d2ApiBase / window.__d2SignalUrl, so
      // inject the same runtime config as play/setup HTML before its scripts.
      body = Buffer.from(injectRuntimeConfig(body.toString("utf8"), req), "utf8");
    } else if (route.file === path.join(webDir, "play", "index.html")) {
      let html = transformPlayHtml(body.toString("utf8"));
      if (build) html = injectBuild(html, build);
      html = injectRuntimeConfig(html, req);
      body = Buffer.from(html, "utf8");
    } else if (
      apiBase &&
      pathname.startsWith("/assets/") &&
      pathname.endsWith(".js")
    ) {
      const source = body.toString("utf8");
      // rewriteApiBase throws on sources without the constant; leave those be.
      if (source.includes(STOCK_API)) {
        body = Buffer.from(rewriteApiBase(source, apiBase), "utf8");
      }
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
  console.log(`  data: ${opts.dataDir ?? "(none - /d2/* will 404)"}`);
  console.log(`  kit:  ${opts.kitDir ? path.relative(repoRoot, opts.kitDir) : "(none)"}`);
  console.log(`  api:  ${apiBase ?? "(none - stock API base)"}`);
  console.log(`  build: ${build ?? "(none - game build)"}`);
  console.log(`  replay fixture: ${replayFixtureDir ? path.relative(repoRoot, replayFixtureDir) || replayFixtureDir : "(none)"}`);
  console.log(`  signal: ${apiBase ? signalUrl() : `ws://127.0.0.1:${port}${SIGNAL_PATH}`}`);
});
