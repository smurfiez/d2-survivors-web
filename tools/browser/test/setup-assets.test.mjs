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
    const backTag = html.match(/<[^>]*id="back-to-game"[^>]*>/)?.[0] ?? "";
    assert.ok(backTag, "missing #back-to-game");
    assert.match(backTag, /href="\/play\/"/);
    assert.match(backTag, /\bhidden\b/);
    assert.match(html, /id="mode-tabs"/);
    for (const id of [
      "tab-import",
      "tab-send",
      "tab-receive",
      "panel-import",
      "heading",
      "lines",
      "progress",
      "fill",
      "caption",
      "actions",
      "panel-send",
      "send-state-text",
      "send-progress",
      "send-bar",
      "send-room",
      "qr",
      "room-code",
      "share-url",
      "copy-link",
      "send-new-code",
      "send-warning",
      "lan-retry-card",
      "lan-retry",
      "download-zip",
      "download-status",
      "panel-receive",
      "receive-state-text",
      "receive-progress",
      "receive-bar",
      "receive-message",
      "receive-fallback-note",
      "add-home",
      "add-home-steps",
      "continue-game",
      "manual-code-form",
      "manual-code",
      "manual-submit",
      "manual-code-error",
      "zip-input",
      "zip-status",
    ]) {
      assert.match(html, new RegExp(`id="${id}"`), `missing #${id}`);
    }
    assert.match(html, /<p class="legal">/);
    const parts = JSON.parse(fs.readFileSync(path.join(out, "extract-parts.json"), "utf8"));
    assert.ok(parts.parts && typeof parts.parts === "object");
    assert.ok(parts.frontEnd && typeof parts.frontEnd === "object");
    const setupCss = fs.readFileSync(path.join(out, "setup/setup.css"), "utf8");
    assert.match(setupCss, /@font-face/);
    assert.match(setupCss, /\.woff2/);
    assert.ok(fs.readdirSync(path.join(out, "setup")).some((name) => name.endsWith(".woff2")));
    assert.match(setupCss, /body\.receive-only\s+#tab-send\s*\{[^}]*display\s*:\s*none/i);
    assert.match(setupCss, /body\.receive-only\s+#panel-send\s*\{[^}]*display\s*:\s*none/i);
    assert.doesNotMatch(setupCss, /html\s*,\s*body\s*\{[^}]*overflow\s*:\s*hidden/is);
    const setupJs = fs.readFileSync(path.join(out, "setup/setup.js"), "utf8");
    assert.doesNotMatch(setupJs, /frontend\.json|loadD2Look|wearD2/);
  } finally {
    fs.rmSync(out, { recursive: true, force: true });
  }
});
