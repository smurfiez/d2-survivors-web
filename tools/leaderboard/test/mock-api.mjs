import http from "node:http";

export function startMockApi({ fixtures, failPaths, delayMs = 0, onChange } = {}) {
  const failMap = failPaths instanceof Map ? failPaths : new Map();
  if (failPaths && !(failPaths instanceof Map)) {
    for (const p of failPaths) failMap.set(p, 500);
  }
  const requests = [];
  let inFlight = 0;
  let maxInFlight = 0;

  const server = http.createServer((req, res) => {
    const path = req.url;
    requests.push({ path, at: Date.now() });
    inFlight += 1;
    if (inFlight > maxInFlight) maxInFlight = inFlight;

    const respond = () => {
      try {
        if (failMap.has(path)) {
          const status = failMap.get(path);
          const headers = { "content-type": "application/json" };
          if (status === 503) headers["retry-after"] = "0";
          res.writeHead(status, headers);
          res.end(JSON.stringify({ error: "injected failure", path }));
          return;
        }

        let payload;
        if (path === "/tiers") payload = fixtures.tiers.sc;
        else if (path === "/tiers?mode=hc") payload = fixtures.tiers.hc;
        else if (fixtures.boards.has(path)) payload = fixtures.boards.get(path);
        else if (fixtures.ladders.has(path)) payload = fixtures.ladders.get(path);
        else if (fixtures.tops.has(path)) payload = fixtures.tops.get(path);
        else if (fixtures.details?.has(path)) payload = fixtures.details.get(path);
        else if (path.startsWith("/runs/")) {
          res.writeHead(404, { "content-type": "application/json" });
          res.end(JSON.stringify({ error: "gone", message: "No such run.", path }));
          return;
        } else {
          res.writeHead(404, { "content-type": "application/json" });
          res.end(JSON.stringify({ error: "not found", path }));
          return;
        }

        if (onChange) onChange(path, payload);

        // A string fixture simulates a raw non-JSON response body (e.g. a Cloudflare HTML page).
        if (typeof payload === "string") {
          res.writeHead(200, { "content-type": "text/html" });
          res.end(payload);
          return;
        }

        res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" });
        res.end(JSON.stringify(payload));
      } finally {
        inFlight -= 1;
      }
    };

    if (delayMs > 0) setTimeout(respond, delayMs);
    else respond();
  });

  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      resolve({
        url: `http://127.0.0.1:${port}`,
        requests,
        failPaths: failMap,
        get maxInFlight() {
          return maxInFlight;
        },
        close() {
          server.closeAllConnections();
          return new Promise((resolveClose) => server.close(() => resolveClose()));
        },
      });
    });
  });
}
