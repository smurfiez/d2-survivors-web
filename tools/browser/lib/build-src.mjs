// Source-build helper: ensures the pre-bundled @d2s/replay browser worker is present in work/dist.
// Usage: node tools/browser/lib/build-src.mjs [--build <id>]
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, "../../..");
const REPLAY_ROOT = path.resolve(REPO_ROOT, "../d2-replay");
function argValue(name) { const i = process.argv.indexOf(name); return i >= 0 ? process.argv[i + 1] : null; }
const build = argValue("--build") || process.env.D2S_BUILD || "dev";
const workerSrc = path.join(REPLAY_ROOT, "dist", "browser-worker.js");
if (!fs.existsSync(workerSrc)) {
  const r = spawnSync("bun", ["run", "src/runtimes/buildRuntimes.ts"], { cwd: REPLAY_ROOT, stdio: "inherit" });
  if (r.status !== 0) throw new Error("build-src: failed to build @d2s/replay browser worker");
}
if (!fs.existsSync(workerSrc)) throw new Error(`build-src: missing ${workerSrc}`);
const out = path.join(REPO_ROOT, "work", "dist", "replay-worker.js");
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.copyFileSync(workerSrc, out);
fs.writeFileSync(path.join(REPO_ROOT, "work", "dist", "build.json"), `${JSON.stringify({ build, replayWorker: "replay-worker.js" }, null, 2)}\n`);
console.log(`build-src: ${path.relative(REPO_ROOT, out)} (build ${build})`);
