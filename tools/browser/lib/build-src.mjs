// Source-build helper: rebuilds the pre-bundled @d2s/replay browser worker and verifies it against replay.lock.json.
// Usage: node tools/browser/lib/build-src.mjs [--build <id>]
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, "../../..");
const REPLAY_ROOT = path.resolve(REPO_ROOT, "../../packages/replay");
if (!fs.existsSync(path.join(REPLAY_ROOT, "src", "runtimes", "buildRuntimes.ts"))) {
  throw new Error(`build-src: monorepo packages/replay not found at ${REPLAY_ROOT} (standalone exports use the vendored worker)`);
}
function argValue(name) { const i = process.argv.indexOf(name); return i >= 0 ? process.argv[i + 1] : null; }
const lockPath = path.join(REPO_ROOT, "replay.lock.json");
const lock = JSON.parse(fs.readFileSync(lockPath, "utf8"));
const build = argValue("--build") || process.env.D2S_BUILD || lock.build || "dev";
const r = spawnSync("bun", ["run", "src/runtimes/buildRuntimes.ts"], { cwd: REPLAY_ROOT, stdio: "inherit" });
if (r.status !== 0) throw new Error("build-src: failed to build @d2s/replay browser worker");
const workerSrc = path.join(REPLAY_ROOT, "dist", "browser-worker.js");
if (!fs.existsSync(workerSrc)) throw new Error(`build-src: missing ${workerSrc}`);
const actual = createHash("sha256").update(fs.readFileSync(workerSrc)).digest("hex");
if (lock.build !== build) throw new Error(`build-src: replay.lock build ${lock.build} != ${build}`);
if (lock.workerSha256 !== actual) throw new Error(`build-src: worker drift (lock ${lock.workerSha256} != actual ${actual})`);
console.log(`build-src: ${path.relative(REPO_ROOT, workerSrc)} verified against ${lock.lockId}`);
