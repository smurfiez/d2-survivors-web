import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, "../../..");
const script = path.join(repoRoot, "tools/browser/lib/build-setup-assets.mjs");

test("build-setup-assets writes the setup screen, extractor worker and part fingerprints", () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), "d2s-setup-assets-"));
  try {
    execFileSync(process.execPath, [script, "--out", out], { cwd: repoRoot, stdio: "pipe" });
    for (const rel of [
      "setup/index.html",
      "setup/setup.js",
      "setup/setup.css",
      "setup/icon-512.png",
      "extract-worker.cjs",
      "extract-parts.json",
    ]) {
      assert.ok(fs.existsSync(path.join(out, rel)), `missing ${rel}`);
    }
    const html = fs.readFileSync(path.join(out, "setup/index.html"), "utf8");
    assert.match(html, /name="d2s-origin"/);
    assert.match(html, /<script type="module" src="setup\.js"><\/script>/);
    const parts = JSON.parse(fs.readFileSync(path.join(out, "extract-parts.json"), "utf8"));
    assert.ok(parts.parts && typeof parts.parts === "object");
    assert.ok(parts.frontEnd && typeof parts.frontEnd === "object");
    const setupCss = fs.readFileSync(path.join(out, "setup/setup.css"), "utf8");
    assert.match(setupCss, /@font-face/);
    assert.ok(fs.readdirSync(path.join(out, "setup")).some((name) => name.endsWith(".woff2")));
  } finally {
    fs.rmSync(out, { recursive: true, force: true });
  }
});
