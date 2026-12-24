// Dev harness server: serves the deminified web bundle, the replay kit and (for a
// local run) an extracted d2 data dir.
//
//   node tools/browser/serve.mjs [--port 5299] [--web <dir>] [--data <dir>] [--kit <dir>] [--build <id>]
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
import { transformPlayHtml, injectBuild } from "./lib/transform.mjs";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const argv = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = argv.indexOf(name);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : fallback;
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
const opts = {
  webDir,
  dataDir: pickDir([dataDir, path.join(os.homedir(), "Library/Application Support/D2 Survivors/d2")]),
  kitDir: pickDir([kitDir]),
  shimDir: path.join(repoRoot, "tools/browser/shim"),
  libDir: path.join(repoRoot, "tools/browser/lib"),
  extractWorker: path.join(repoRoot, "extracted/desktop/dist/extract-worker.cjs"),
};

const server = http.createServer((req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host ?? "127.0.0.1"}`);
    const pathname = decodeURIComponent(url.pathname);
    const route = resolveRoute(pathname, opts);
    if (!route) {
      res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
      res.end("not found");
      return;
    }
    let body = fs.readFileSync(route.file);
    if (route.file === path.join(webDir, "play", "index.html")) {
      let html = transformPlayHtml(body.toString("utf8"));
      if (build) html = injectBuild(html, build);
      body = Buffer.from(html, "utf8");
    }
    res.writeHead(200, {
      "content-type": route.type,
      "content-length": body.length,
      "cache-control": "no-store",
    });
    res.end(body);
  } catch (err) {
    res.writeHead(500, { "content-type": "text/plain; charset=utf-8" });
    res.end(String(err?.stack ?? err));
  }
});

server.listen(port, "127.0.0.1", () => {
  console.log(`d2-survivors-web dev harness on http://127.0.0.1:${port}/play/`);
  console.log(`  web:  ${path.relative(repoRoot, opts.webDir) || opts.webDir}`);
  console.log(`  data: ${opts.dataDir ?? "(none - /d2/* will 404)"}`);
  console.log(`  kit:  ${opts.kitDir ? path.relative(repoRoot, opts.kitDir) : "(none)"}`);
});
