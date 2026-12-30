import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { applyLaneSeam } from "../shim/extract/lane-seam.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const workerPath = path.join(here, "../../../extracted/desktop/dist/extract-worker.cjs");
const source = fs.existsSync(workerPath) ? fs.readFileSync(workerPath, "utf8") : "";
const maybeTest = (name, fn) =>
  source ? test(name, fn) : test(name, { skip: "requires extracted/desktop/dist/extract-worker.cjs" }, () => {});

maybeTest("lane seam disables the PNG pool but keeps lane scheduling", () => {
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

maybeTest("lane seam shares manifest data between lanes", () => {
  const out = applyLaneSeam(source);
  assert.match(out, /exchange\?\.wrote\(name, data\);/);
  assert.match(out, /wrote: \(name, data\) => post\(\{ type: "share", name, data \}\)/);
});

maybeTest("lane seam rejects on mid-run lane interruption and keeps Warlock on Missiles lane", () => {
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

maybeTest("lane seam fails loudly when an anchor is missing", () => {
  assert.throws(() => applyLaneSeam("const x = 1;"), /lane seam: .* anchor not found/);
});

function loadPatchedScheduler(patched) {
  function block(start, end) {
    const i = patched.indexOf(start);
    const j = patched.indexOf(end, i + start.length);
    assert.ok(i >= 0 && j > i, `missing block ${start}`);
    return patched.slice(i, j);
  }
  const nextStep = block("function nextStep(", "function priority(");
  const priority = block("function priority(", "// tools/lanes.ts");
  const schedule = block("function schedule(", "async function lane(");
  return new Function(
    "onPngWorkerStop",
    "errorFromDetail",
    `${nextStep}\n${priority}\n${schedule}\nreturn { nextStep, priority, schedule };`,
  )(
    () => () => {},
    (detail) => new Error(detail?.message ?? "lane error"),
  );
}

function fakeLaneWorker() {
  const listeners = new Map();
  return {
    posted: [],
    terminated: false,
    on(event, fn) {
      const list = listeners.get(event) ?? [];
      list.push(fn);
      listeners.set(event, list);
      return this;
    },
    postMessage(message) {
      this.posted.push(message);
    },
    terminate() {
      this.terminated = true;
    },
    emit(event, value) {
      for (const fn of listeners.get(event) ?? []) fn(value);
    },
  };
}

maybeTest("patched scheduler keeps Warlock on the Missiles lane when that lane is not first free", async () => {
  const { schedule } = loadPatchedScheduler(applyLaneSeam(source));
  const worker0 = fakeLaneWorker();
  const worker1 = fakeLaneWorker();
  const lanes = [
    { worker: worker0, encodes: { close() {} } },
    { worker: worker1, encodes: { close() {} } },
  ];
  const steps = [
    { name: "A", weight: 100, run: async () => {} },
    { name: "Missiles", weight: 20, run: async () => {} },
    { name: "Warlock", weight: 10, reads: ["A", "Missiles"], laneOf: "Missiles", run: async () => {} },
  ];
  const done = schedule(lanes, steps, () => {});
  const runs = (worker) => worker.posted.filter((m) => m.type === "run").map((m) => m.name);
  assert.deepEqual(runs(worker0), ["A"]);
  assert.deepEqual(runs(worker1), ["Missiles"]);

  // A finishes while Missiles is still running: Warlock is not ready yet.
  worker0.emit("message", { type: "done", name: "A", seconds: 1 });
  assert.deepEqual(runs(worker0), ["A"]);
  assert.deepEqual(runs(worker1), ["Missiles"]);

  // Missiles finishes on lane 1. Lane 0 is free and listed first, but must skip
  // Warlock; lane 1 must receive it in the same assign pass.
  worker1.emit("message", { type: "done", name: "Missiles", seconds: 1 });
  assert.deepEqual(runs(worker0), ["A"]);
  assert.deepEqual(runs(worker1), ["Missiles", "Warlock"]);

  worker1.emit("message", { type: "done", name: "Warlock", seconds: 1 });
  const result = await done;
  assert.deepEqual(result.left, []);
  assert.deepEqual(
    result.timings.map((t) => t.name).sort(),
    ["A", "Missiles", "Warlock"],
  );
});

maybeTest("patched scheduler rejects on a mid-run lane error instead of falling back", async () => {
  const { schedule } = loadPatchedScheduler(applyLaneSeam(source));
  const worker0 = fakeLaneWorker();
  const worker1 = fakeLaneWorker();
  const lanes = [
    { worker: worker0, encodes: { close() {} } },
    { worker: worker1, encodes: { close() {} } },
  ];
  const steps = [
    { name: "A", weight: 10, run: async () => {} },
    { name: "B", weight: 5, run: async () => {} },
  ];
  const pending = schedule(lanes, steps, () => {});
  assert.deepEqual(worker0.posted.map((m) => [m.type, m.name]), [["run", "A"]]);
  assert.deepEqual(worker1.posted.map((m) => [m.type, m.name]), [["run", "B"]]);

  worker0.emit("error", new Error("lane crashed"));
  await assert.rejects(pending, /lane crashed/);
});

maybeTest("patched scheduler rejects when a lane posts an error detail message", async () => {
  const { schedule } = loadPatchedScheduler(applyLaneSeam(source));
  const worker0 = fakeLaneWorker();
  const lanes = [{ worker: worker0, encodes: { close() {} } }];
  const steps = [{ name: "A", weight: 10, run: async () => {} }];
  const pending = schedule(lanes, steps, () => {});
  worker0.emit("message", { type: "error", error: { message: "init failed" } });
  await assert.rejects(pending, /init failed/);
});
