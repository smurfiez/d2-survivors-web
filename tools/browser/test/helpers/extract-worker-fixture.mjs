// Builds the source extract-worker.cjs (desktop/extract-worker.ts) once per
// test process into a temp dir, without depending on work/dist existing.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildExtractWorker } from "../../lib/build-src.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, "../../../..");

let cached = null;

export async function extractWorkerSource() {
  if (!cached) {
    cached = (async () => {
      const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "d2s-extract-worker-"));
      const outfile = path.join(tmp, "extract-worker.cjs");
      try {
        await buildExtractWorker(repoRoot, outfile);
        return fs.readFileSync(outfile, "utf8");
      } finally {
        fs.rmSync(tmp, { recursive: true, force: true });
      }
    })();
  }
  return cached;
}
