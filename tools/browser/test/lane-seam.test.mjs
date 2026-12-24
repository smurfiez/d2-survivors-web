import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { applyLaneSeam } from "../shim/extract/lane-seam.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const source = fs.readFileSync(
  path.join(here, "../../../extracted/desktop/dist/extract-worker.cjs"),
  "utf8",
);

test("lane seam disables the PNG pool but keeps lane scheduling", () => {
  const out = applyLaneSeam(source);
  assert.match(out, /  const count = 0;/);
  assert.doesNotMatch(out, /const count = Math\.floor\(\(0, import_node_os2\.availableParallelism\)\(\) \/ 2\) - 1;/);
  assert.doesNotThrow(
    () =>
      new Function(
        "require",
        "module",
        "exports",
        "__dirname",
        "__filename",
        "process",
        "__audioSeam",
        out,
      ),
  );
});

test("lane seam shares manifest data between lanes", () => {
  const out = applyLaneSeam(source);
  assert.match(out, /exchange\?\.wrote\(name, data\);/);
  assert.match(out, /wrote: \(name, data\) => post\(\{ type: "share", name, data \}\)/);
});

test("lane seam rejects on mid-run lane interruption and keeps Warlock on Missiles lane", () => {
  const out = applyLaneSeam(source);
  assert.match(out, /manifests: \["warlock"\], laneOf: "Missiles" \}/);
  assert.match(out, /function nextStep\(steps2, started, finished, freeLanes, lane2, ranOn\)/);
  assert.match(out, /if \(step\.laneOf && steps2\.some\(\(s\) => s\.name === step\.laneOf\) && ranOn\.get\(step\.laneOf\) !== lane2\) continue;/);
  assert.match(out, /const ranOn = new Map\(\);/);
  assert.match(out, /nextStep\(steps2, started, finished, lanes\.length - busy\.size, lane2, ranOn\)/);
  assert.match(out, /ranOn\.set\(step\.name, lane2\);/);
  assert.match(out, /if \(!step\) continue;/);
  assert.match(out, /reject\(error\);/);
  assert.doesNotMatch(out, /resolve2\(\{ timings: timings\(\), left \}\);/);
});

test("lane seam fails loudly when an anchor is missing", () => {
  assert.throws(() => applyLaneSeam("const x = 1;"), /lane seam: .* anchor not found/);
});
