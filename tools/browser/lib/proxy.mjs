// Dev proxy: forwards /api/* requests to the D2S private server with CORS.
// Node-only dev harness helper; wired into serve.mjs in Task 8.
import http from "node:http";
import https from "node:https";

const ALLOW_HEADERS = "authorization, content-type, x-d2s-build";
const ALLOW_METHODS = "GET, POST, PUT, PATCH, DELETE, OPTIONS";

const HOP_BY_HOP = new Set([
  "connection",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
]);

const CORS_RESPONSE_RE = /^access-control-/i;

function corsHeaders(corsOrigin) {
  return {
    "access-control-allow-origin": corsOrigin,
    "access-control-allow-credentials": "true",
    "access-control-allow-headers": ALLOW_HEADERS,
  };
}

function forwardHeaders(headers) {
  const out = {};
  for (const [key, value] of Object.entries(headers ?? {})) {
    const lower = key.toLowerCase();
    if (lower === "host" || HOP_BY_HOP.has(lower)) continue;
    out[key] = value;
  }
  return out;
}

function responseHeaders(headers) {
  const out = {};
  for (const [key, value] of Object.entries(headers ?? {})) {
    const lower = key.toLowerCase();
    if (HOP_BY_HOP.has(lower) || CORS_RESPONSE_RE.test(lower)) continue;
    out[key] = value;
  }
  return out;
}

/**
 * Handle one proxied HTTP request.
 * @param {import("node:http").IncomingMessage} req
 * @param {import("node:http").ServerResponse} res
 * @param {{ upstream: string, corsOrigin: string }} options
 * @returns {Promise<void>}
 */
export function handleProxy(req, res, { upstream, corsOrigin }) {
  const cors = corsHeaders(corsOrigin);

  if (req.method === "OPTIONS") {
    req.resume();
    res.writeHead(204, { ...cors, "access-control-allow-methods": ALLOW_METHODS });
    res.end();
    return Promise.resolve();
  }

  return new Promise((resolve) => {
    let settled = false;
    const done = () => {
      if (!settled) {
        settled = true;
        resolve();
      }
    };

    let base;
    try {
      base = new URL(upstream);
    } catch (err) {
      req.resume();
      res.writeHead(502, { ...cors, "content-type": "text/plain; charset=utf-8" });
      res.end(`proxy: invalid upstream: ${err?.message ?? err}`);
      done();
      return;
    }

    const basePath = base.pathname.replace(/\/+$/, "");
    const reqUrl = req.url && req.url.startsWith("/") ? req.url : `/${req.url ?? ""}`;
    const transport = base.protocol === "https:" ? https : http;

    const upstreamReq = transport.request(
      {
        protocol: base.protocol,
        hostname: base.hostname,
        port: base.port || undefined,
        method: req.method,
        path: `${basePath}${reqUrl}`,
        headers: forwardHeaders(req.headers),
      },
      (upstreamRes) => {
        res.writeHead(upstreamRes.statusCode ?? 502, {
          ...responseHeaders(upstreamRes.headers),
          ...cors,
        });
        upstreamRes.pipe(res);
        upstreamRes.on("end", done);
        upstreamRes.on("error", () => {
          res.destroy();
          done();
        });
      },
    );

    upstreamReq.on("error", (err) => {
      if (res.headersSent) {
        res.destroy();
      } else {
        res.writeHead(502, { ...cors, "content-type": "text/plain; charset=utf-8" });
        res.end(`proxy: upstream error: ${err?.message ?? err}`);
      }
      done();
    });

    res.on("close", done);
    res.on("finish", done);
    req.on("error", () => {
      upstreamReq.destroy();
      done();
    });
    req.pipe(upstreamReq);
  });
}
