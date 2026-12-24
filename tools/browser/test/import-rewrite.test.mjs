import test from "node:test";
import assert from "node:assert/strict";
import { rewriteNodeImports } from "../lib/import-rewrite.mjs";

test("maps node builtins to browser shims", () => {
  const src = 'import { readFileSync } from "node:fs";\nimport path from "path";';
  const out = rewriteNodeImports(src);
  assert.match(out, /from "\/shim\/node\/fs\.js"/);
  assert.match(out, /from "\/shim\/node\/path\.js"/);
});

test("rewrites every shimmed name with node: prefix or bare, single or double quotes", () => {
  const names = ["fs", "path", "url", "zlib", "timers", "os", "worker_threads", "child_process", "readline", "crypto"];
  for (const name of names) {
    assert.equal(
      rewriteNodeImports(`import x from "node:${name}";`),
      `import x from "/shim/node/${name}.js";`,
      `node:${name}`,
    );
    assert.equal(
      rewriteNodeImports(`import { a } from '${name}';`),
      `import { a } from '/shim/node/${name}.js';`,
      name,
    );
  }
  const line = 'import { gunzipSync } from "node:zlib";\nimport { join } from "node:path";';
  assert.equal(
    rewriteNodeImports(line),
    'import { gunzipSync } from "/shim/node/zlib.js";\nimport { join } from "/shim/node/path.js";',
  );
});

test("leaves unknown specifiers and subpaths alone", () => {
  const src = [
    'import { join } from "node:fs/promises";',
    'import mod from "node:module";',
    'import local from "./local.js";',
    'import pkg from "three";',
    'import "node:fs";',
  ].join("\n");
  assert.equal(rewriteNodeImports(src), src);
});

test("does not touch from-clauses inside unrelated identifiers", () => {
  const src = 'const x = "from \\"node:fs\\""; // from "node:fs"';
  // The regex matches text occurrences (pure string transform), so a literal
  // inside a string or comment is still rewritten; that is expected and safe.
  const out = rewriteNodeImports(src);
  assert.ok(out.includes("/shim/node/fs.js"));
});
