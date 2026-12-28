// Build the source artifacts the deployable web tree is assembled from, with
// zero dependency on extracted/ or work/deminified/:
//
//   work/dist/web                 Vite build of the site + game (D2_HASHES=off,
//                                 D2_IMPORT=off: the fork shim owns /sw.js and
//                                 /import/worker.js; the website's obsolete
//                                 /play/setup.html is dropped, the fork setup
//                                 page is served as /setup.html)
//   work/dist/setup               Setup screen from desktop/setupBuild.ts plus
//                                 desktop/setup/index.html (marked with the
//                                 ownership notice when tools/provenance is
//                                 available), icon-512.png and emitted fonts
//   work/dist/extract-worker.cjs  desktop/extract-worker.ts bundled for Node
//                                 (platform node, cjs, NODE_ENV=production,
//                                 matching desktop/build.ts)
//   work/dist/kit                 Replay kit from tools/replay/kit.ts for the
//                                 build id (--build, else D2_BUILD_ID, else the
//                                 build/* git tag, else "dev", as desktop/build.ts)
//
// Usage:
//   node tools/browser/lib/build-src.mjs [--build <id>]
//
// Then: node tools/browser/lib/build-web.mjs --api-base <url> --build <id>
// (build-web consumes work/dist/* by default).
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build as esbuild } from "esbuild";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(HERE, "../../..");

function requireFile(file, label) {
  let stat;
  try {
    stat = fs.statSync(file);
  } catch {
    throw new Error(`build-src: missing ${label}: ${file}`);
  }
  if (!stat.isFile()) throw new Error(`build-src: ${label} is not a file: ${file}`);
}

async function loadModule(root, rel) {
  return await import(pathToFileURL(path.join(root, rel)).href);
}

/** Build id rule from desktop/build.ts: a release's id (a fork id resolves to its base simulation build), else "dev". */
export function resolveKitBuild(root, explicit, env = process.env) {
  const baseOf = (named) => {
    const match = /^(\d{8}\.\d{1,4})(?:-fork\.\d+)?$/.exec(named);
    return match ? match[1] : "dev";
  };
  const raw = explicit || env.D2_BUILD_ID;
  if (raw) {
    return baseOf(String(raw).split(/\s/)[0]);
  }
  try {
    const tag = execFileSync("git", ["tag", "--points-at", "HEAD", "--list", "build/*"], {
      cwd: root,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    })
      .split("\n")
      .filter(Boolean)
      .sort()
      .at(-1);
    if (tag) {
      const named = tag.slice("build/".length).split(/\s/)[0];
      if (/^\d{8}\.\d{1,4}/.test(named)) return baseOf(named);
    }
  } catch {
    // Not a git checkout: fall through to dev.
  }
  return "dev";
}

/** esbuild options matching desktop/build.ts's extract-worker.cjs. */
export function extractWorkerOptions(root, outfile, banner = undefined) {
  return {
    bundle: true,
    platform: "node",
    target: "node22",
    format: "cjs",
    logLevel: "warning",
    entryPoints: [path.join(root, "desktop", "extract-worker.ts")],
    outfile,
    define: { "process.env.NODE_ENV": '"production"' },
    logOverride: { "empty-import-meta": "silent" },
    ...(banner ? { banner: { js: banner } } : {}),
  };
}

/** Bundle desktop/extract-worker.ts into a single CommonJS worker file. */
export async function buildExtractWorker(root, outfile) {
  let banner;
  try {
    const [{ codeBanner }, { buildCommit, releaseMark }] = await Promise.all([
      loadModule(root, "tools/code-notice.ts"),
      loadModule(root, "tools/provenance/notice.ts"),
    ]);
    banner = codeBanner(releaseMark(buildCommit(root)));
  } catch {
    // Without provenance (isolated fixture checkout) the worker still builds.
  }
  await esbuild(extractWorkerOptions(root, outfile, banner));
}

/** Vite build of the full site + game into `webOut`. */
function buildWebTree(root, webOut) {
  const viteBin = path.join(root, "node_modules", "vite", "bin", "vite.js");
  requireFile(viteBin, "vite CLI");
  execFileSync(process.execPath, [viteBin, "build", "--outDir", webOut, "--emptyOutDir"], {
    cwd: root,
    stdio: "inherit",
    env: { ...process.env, D2_HASHES: "off", D2_IMPORT: "off" },
  });
  // The website's own setup page (play/setup.html) is obsolete in the fork:
  // setup is served as /setup.html from work/dist/setup (Pages _redirects
  // sends /play/setup.html to /setup). Drop it so the deployable tree never
  // carries the stock setup page.
  fs.rmSync(path.join(webOut, "play", "setup.html"), { force: true });
}

/** Setup screen from desktop/setupBuild.ts + desktop/setup/index.html. */
async function buildSetupScreen(root, distDir) {
  const setupDir = path.join(distDir, "setup");
  fs.mkdirSync(setupDir, { recursive: true });
  const { setupBuild } = await loadModule(root, "desktop/setupBuild.ts");
  await esbuild(setupBuild(root, distDir));
  let html = fs.readFileSync(path.join(root, "desktop", "setup", "index.html"), "utf8");
  try {
    const { buildCommit, markHtml, releaseMark } = await loadModule(root, "tools/provenance/notice.ts");
    html = markHtml(html, releaseMark(buildCommit(root)));
  } catch {
    // Provenance is optional; the page itself is unaffected.
  }
  fs.writeFileSync(path.join(setupDir, "index.html"), html);
  fs.copyFileSync(path.join(root, "public", "icon-512.png"), path.join(setupDir, "icon-512.png"));
}

/** Resolve the d2-replay checkout to build the replay kit from, or null to fall back to in-repo tools/replay/kit.ts. */
export function resolveReplayDir(root, explicit, env = process.env) {
  const override = explicit || env.D2_REPLAY_DIR;
  if (override) {
    const dir = path.resolve(root, String(override));
    requireFile(path.join(dir, "src", "runner", "replay", "kit.ts"), "d2-replay kit.ts");
    return dir;
  }
  const sibling = path.resolve(root, "..", "d2-replay");
  if (fs.existsSync(path.join(sibling, "src", "runner", "replay", "kit.ts"))) {
    return sibling;
  }
  return null;
}

/** Replay kit from d2-replay (when present) or in-repo tools/replay/kit.ts. */
function buildReplayKit(root, kitOut, build, replayDir) {
  if (replayDir) {
    execFileSync(process.execPath, [path.join(replayDir, "src", "runner", "replay", "kit.ts"), kitOut, "--build", build], {
      cwd: replayDir,
      stdio: "inherit",
    });
    return;
  }
  execFileSync(process.execPath, [path.join(root, "tools", "replay", "kit.ts"), kitOut, "--build", build], {
    cwd: root,
    stdio: "inherit",
  });
}

/**
 * Build all source artifacts under `outDir` (default work/dist).
 * @param {{root?: string, outDir?: string, kitBuild?: string, replayDir?: string, log?: (msg: string) => void}} [options]
 */
export async function buildSrc(options = {}) {
  const root = path.resolve(options.root ?? REPO_ROOT);
  const outDir = path.resolve(options.outDir ?? path.join(root, "work", "dist"));
  const log = options.log ?? ((msg) => console.log(msg));
  const kitBuild = resolveKitBuild(root, options.kitBuild);
  const replayDir = resolveReplayDir(root, options.replayDir);
  const webOut = path.join(outDir, "web");
  const setupOut = path.join(outDir, "setup");
  const extractOut = path.join(outDir, "extract-worker.cjs");
  const kitOut = path.join(outDir, "kit");

  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });

  log("build-src: vite build -> work/dist/web");
  buildWebTree(root, webOut);

  log("build-src: setup -> work/dist/setup");
  await buildSetupScreen(root, outDir);

  log("build-src: extract-worker.cjs");
  await buildExtractWorker(root, extractOut);

  log(
    `build-src: replay kit (build ${kitBuild}, source ${replayDir ? `d2-replay (${replayDir})` : "in-repo tools/replay/kit.ts"}) -> work/dist/kit`,
  );
  buildReplayKit(root, kitOut, kitBuild, replayDir);

  for (const [label, target] of [
    ["web", webOut],
    ["setup", setupOut],
    ["extract-worker", extractOut],
    ["kit", kitOut],
  ]) {
    if (!fs.existsSync(target)) throw new Error(`build-src: ${label} output missing: ${target}`);
  }
  return { root, outDir, webOut, setupOut, extractOut, kitOut, kitBuild };
}

function parseArgs(argv) {
  const opts = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--help" || arg === "-h") {
      opts.help = true;
      continue;
    }
    if (arg === "--build") {
      const value = argv[i + 1];
      if (value === undefined || value.startsWith("--")) {
        throw new Error(`build-src: ${arg} requires a value`);
      }
      opts.kitBuild = value;
      i += 1;
      continue;
    }
    if (arg === "--replay-dir") {
      const value = argv[i + 1];
      if (value === undefined || value.startsWith("--")) {
        throw new Error(`build-src: ${arg} requires a value`);
      }
      opts.replayDir = value;
      i += 1;
      continue;
    }
    throw new Error(`build-src: unknown argument: ${arg}`);
  }
  return opts;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const opts = parseArgs(process.argv.slice(2));
    if (opts.help) {
      console.log("Usage: node tools/browser/lib/build-src.mjs [--build <id>] [--replay-dir <dir>]");
    } else {
      const result = await buildSrc(opts);
      console.log(`build-src: built source artifacts under ${path.relative(process.cwd(), result.outDir) || result.outDir}`);
    }
  } catch (err) {
    console.error(String(err?.message ?? err));
    process.exitCode = 1;
  }
}
