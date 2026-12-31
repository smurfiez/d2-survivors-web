// Build the setup screen, extractor worker and part fingerprints into work/dist.
// These are the non-Electron assets build-web.mjs and serve.mjs serve under
// /setup.html, /setup/*, /extract-worker.cjs and extract-parts.json.
//
//   node tools/browser/lib/build-setup-assets.mjs [--out <dir>]
//
// Defaults: --out work/dist
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { setupBuild } from "../../setup-build.ts";
import { extractParts } from "../../extract-parts.ts";
import { codeBanner } from "../../code-notice.ts";
import { buildCommit, markHtml, releaseMark } from "../../provenance/notice.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const argv = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = argv.indexOf(name);
  if (i < 0) return fallback;
  if (argv[i + 1] === undefined || argv[i + 1].startsWith("--")) {
    throw new Error(`build-setup-assets: ${name} requires a value`);
  }
  return argv[i + 1];
};
const out = path.resolve(root, arg("--out", path.join(root, "work", "dist")));

rmSync(path.join(out, "setup"), { recursive: true, force: true });
mkdirSync(path.join(out, "setup"), { recursive: true });

const commit = buildCommit(root);
const mark = releaseMark(commit);
const node = {
  bundle: true,
  platform: "node",
  target: "node22",
  format: "cjs",
  logLevel: "warning",
  banner: { js: codeBanner(mark) },
};

await Promise.all([
  build({
    ...node,
    entryPoints: [path.join(root, "tools", "extract", "worker.ts")],
    outfile: path.join(out, "extract-worker.cjs"),
    define: { "process.env.NODE_ENV": '"production"' },
    logOverride: { "empty-import-meta": "silent" },
  }),
  build({ ...setupBuild(root, out), absWorkingDir: root }),
]);

writeFileSync(
  path.join(out, "setup", "index.html"),
  markHtml(readFileSync(path.join(root, "src", "setup", "index.html"), "utf8"), mark),
);
copyFileSync(path.join(root, "public", "icon-512.png"), path.join(out, "setup", "icon-512.png"));

const parts = await extractParts(root);
writeFileSync(path.join(out, "extract-parts.json"), `${JSON.stringify(parts, null, 2)}\n`);
console.log(`Built setup assets into ${path.relative(root, out)}`);
