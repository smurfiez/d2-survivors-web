// Deminify the extracted D2 Survivors web bundle for local fork work.
//
//   node tools/deminify/deminify.mjs [--in <web dir>] [--out <dir>]
//
// Defaults: in  extracted/desktop/dist/web  (local extract, gitignored)
//           out work/deminified/web        (gitignored - never commit output)
//
// Each JS chunk gets two passes: a scope-aware rename of mangled bindings
// (rename.mjs), then webcrack's unminify formatting. The output keeps the same
// file names and ESM export names, so the page still loads it as-is.
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { webcrack } from "webcrack";
import { renameBindings } from "./rename.mjs";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const argv = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = argv.indexOf(name);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : fallback;
};
const IN = path.resolve(repoRoot, arg("--in", "extracted/desktop/dist/web"));
const OUT = path.resolve(repoRoot, arg("--out", "work/deminified/web"));

async function jsFiles(dir) {
  const out = [];
  for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...await jsFiles(p));
    else if (entry.name.endsWith(".js")) out.push(p);
  }
  return out;
}

await fs.rm(OUT, { recursive: true, force: true });
await fs.mkdir(path.dirname(OUT), { recursive: true });
await fs.cp(IN, OUT, { recursive: true });

const files = await jsFiles(OUT);
let done = 0, failed = 0;
const started = Date.now();
for (const file of files) {
  const rel = path.relative(OUT, file);
  try {
    const source = await fs.readFile(file, "utf8");
    const renamed = renameBindings(source);
    const result = await webcrack(renamed, { unpack: false, deobfuscate: false, jsx: false });
    await fs.writeFile(file, result.code);
    done++;
    console.log(`ok   ${rel}  ${source.length} -> ${result.code.length}`);
  } catch (err) {
    failed++;
    console.error(`FAIL ${rel}: ${err.message}`);
  }
}
console.log(`\n${done}/${files.length} chunks deminified (${failed} failed) in ${((Date.now() - started) / 1000).toFixed(1)}s -> ${path.relative(repoRoot, OUT)}`);
process.exit(failed ? 1 : 0);
