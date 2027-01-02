import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, statSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { writeSessionFiles } from "../lib/chrome-cookies.mjs";

test("writeSessionFiles writes header and json with owner-only permissions", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "d2s-cookies-test-"));
  try {
    const headerPath = path.join(dir, "header.txt");
    const jsonPath = path.join(dir, "cookies.json");
    const cookies = [
      { name: "reddit_session", value: "abc", domain: ".reddit.com" },
      { name: "empty", value: "", domain: ".reddit.com" },
    ];
    writeSessionFiles(cookies, { headerPath, jsonPath });
    // Windows exposes read/write flags here, not POSIX permission bits.
    if (process.platform !== "win32") {
      assert.equal(statSync(headerPath).mode & 0o777, 0o600);
      assert.equal(statSync(jsonPath).mode & 0o777, 0o600);
    }
    assert.equal(readFileSync(headerPath, "utf8"), "reddit_session=abc");
    assert.equal(JSON.parse(readFileSync(jsonPath, "utf8")).length, 2);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
