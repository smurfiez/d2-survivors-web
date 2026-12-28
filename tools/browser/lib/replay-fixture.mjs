// Dev-harness replay lease fixture: answers /v1/replays/* against a fixture dir.
// Mirrors the replay manager protocol in desktop/replays.ts and desktop/gateway.ts:
//   GET  /v1/replays/kit/:build      -> kit.pack bytes
//   POST /v1/replays/lease           -> { lease, job, due } (job from job.json)
//   POST /v1/replays/lease/:id       -> record { verdict }, answer { again: 5 }
//   POST /v1/replays/lease/:id/drop  -> release the lease
import fs from "node:fs";
import path from "node:path";

const LEASE_MS = 60_000;
const AGAIN_SECONDS = 5;

function sendJson(res, status, value) {
  const body = JSON.stringify(value);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(body),
    "cache-control": "no-store",
  });
  res.end(body);
}

function sendBytes(res, status, bytes) {
  res.writeHead(status, {
    "content-type": "application/octet-stream",
    "content-length": bytes.length,
    "cache-control": "no-store",
  });
  res.end(bytes);
}

function parseBody(body) {
  if (body == null) return {};
  const text = typeof body === "string" ? body : Buffer.from(body).toString("utf8");
  if (!text.trim()) return {};
  try {
    const value = JSON.parse(text);
    return value && typeof value === "object" ? value : {};
  } catch {
    return null;
  }
}

function decode(segment) {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

export function createReplayFixture(dir) {
  const job = JSON.parse(fs.readFileSync(path.join(dir, "job.json"), "utf8"));
  const verdicts = [];
  let nextLease = 1;

  function handle(req, res) {
    let pathname;
    try {
      pathname = new URL(req?.url ?? "/", "http://fixture").pathname;
    } catch {
      return false;
    }
    if (!pathname.startsWith("/v1/replays/")) return false;
    const method = String(req?.method ?? "GET").toUpperCase();

    // GET /v1/replays/kit/:build
    let m = pathname.match(/^\/v1\/replays\/kit\/([^/]+)$/);
    if (m) {
      if (method !== "GET") {
        sendJson(res, 405, { error: "method_not_allowed" });
        return true;
      }
      let bytes;
      try {
        bytes = fs.readFileSync(path.join(dir, "kit.pack"));
      } catch {
        sendJson(res, 404, { error: "no_kit" });
        return true;
      }
      sendBytes(res, 200, bytes);
      return true;
    }

    // POST /v1/replays/lease
    if (pathname === "/v1/replays/lease") {
      if (method !== "POST") {
        sendJson(res, 405, { error: "method_not_allowed" });
        return true;
      }
      const lease = String(nextLease++);
      sendJson(res, 200, { lease, job, due: Date.now() + LEASE_MS });
      return true;
    }

    // POST /v1/replays/lease/:id/drop
    m = pathname.match(/^\/v1\/replays\/lease\/([^/]+)\/drop$/);
    if (m) {
      if (method !== "POST") {
        sendJson(res, 405, { error: "method_not_allowed" });
        return true;
      }
      sendJson(res, 200, { ok: true });
      return true;
    }

    // POST /v1/replays/lease/:id
    m = pathname.match(/^\/v1\/replays\/lease\/([^/]+)$/);
    if (m) {
      if (method !== "POST") {
        sendJson(res, 405, { error: "method_not_allowed" });
        return true;
      }
      const parsed = parseBody(req?.body);
      if (!parsed) {
        sendJson(res, 400, { error: "bad_json" });
        return true;
      }
      verdicts.push({ lease: decode(m[1]), verdict: parsed.verdict });
      sendJson(res, 200, { again: AGAIN_SECONDS });
      return true;
    }

    sendJson(res, 404, { error: "not_found" });
    return true;
  }

  return { handle, verdicts };
}
