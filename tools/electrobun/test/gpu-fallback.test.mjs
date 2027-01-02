import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import {
  DISABLE_DIRECT_COMPOSITION_ARG,
  createGpuFallback,
  directCompositionOverride,
  readGpuFallbackState,
  recordGpuCrash,
  shouldRelaunchForDirectComposition,
} from "../src/bun/gpu-fallback.ts";

const tmp = () => mkdtempSync(join(tmpdir(), "d2s-gpu-fallback-"));

test("two GPU crashes on Windows persist the fallback and relaunch with the flag", () => {
  const dir = tmp();
  try {
    const statePath = join(dir, "gpu-fallback.json");
    const relaunches = [];
    const fallback = createGpuFallback({
      platform: "win32",
      version: "0.2.4",
      statePath,
      argv: ["bun", "main.js"],
      env: {},
      relaunch: (args) => {
        relaunches.push([...args]);
        return "ok";
      },
      log: () => {},
    });
    assert.equal(fallback.handleMessage({ d2s: "other" }), false);
    assert.equal(fallback.handleMessage({ d2sGpu: 1, kind: "context-lost" }), true);
    assert.equal(relaunches.length, 0);
    const afterOne = readGpuFallbackState(statePath, "0.2.4");
    assert.equal(afterOne.crashes, 1);
    assert.equal(afterOne.disableDirectComposition, false);

    assert.equal(fallback.handleMessage({ d2sGpu: 1, kind: "context-lost" }), true);
    const afterTwo = readGpuFallbackState(statePath, "0.2.4");
    assert.equal(afterTwo.crashes, 2);
    assert.equal(afterTwo.disableDirectComposition, true);
    assert.deepEqual(relaunches, [[DISABLE_DIRECT_COMPOSITION_ARG]]);

    // Already falling back: a third crash does not relaunch again.
    fallback.handleMessage({ d2sGpu: 1, kind: "context-lost" });
    assert.equal(relaunches.length, 1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("startup relaunches with the flag only when missing, on Windows, and for the same version", () => {
  const dir = tmp();
  try {
    const statePath = join(dir, "gpu-fallback.json");
    const state = recordGpuCrash(recordGpuCrash(
      { version: "0.2.4", crashes: 0, disableDirectComposition: false, updatedAt: 0 },
      "0.2.4",
      10,
    ), "0.2.4", 20);
    writeFileSync(statePath, JSON.stringify(state));

    const relaunches = [];
    const make = (extra = {}) => createGpuFallback({
      platform: "win32",
      version: "0.2.4",
      statePath,
      argv: ["bun", "main.js"],
      env: {},
      relaunch: (args) => {
        relaunches.push([...args]);
        return "ok";
      },
      log: () => {},
      ...extra,
    });
    assert.equal(make().startup(), true);
    assert.deepEqual(relaunches, [[DISABLE_DIRECT_COMPOSITION_ARG]]);
    assert.equal(make({ argv: ["bun", "main.js", DISABLE_DIRECT_COMPOSITION_ARG] }).startup(), false);
    assert.equal(make({ platform: "darwin" }).startup(), false);
    // A new app version tries DirectComposition again.
    assert.equal(make({ version: "0.2.5" }).startup(), false);
    assert.equal(relaunches.length, 1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("D2S_DISABLE_DIRECT_COMPOSITION forces or suppresses the flag", () => {
  const dir = tmp();
  try {
    const statePath = join(dir, "gpu-fallback.json");
    assert.equal(directCompositionOverride({ D2S_DISABLE_DIRECT_COMPOSITION: "1" }), true);
    assert.equal(directCompositionOverride({ D2S_DISABLE_DIRECT_COMPOSITION: "false" }), false);
    assert.equal(directCompositionOverride({}), undefined);
    const fresh = { version: "0.2.4", crashes: 0, disableDirectComposition: false, updatedAt: 0 };
    const flagged = { ...fresh, crashes: 2, disableDirectComposition: true };
    assert.equal(shouldRelaunchForDirectComposition("win32", [], { D2S_DISABLE_DIRECT_COMPOSITION: "1" }, fresh), true);
    assert.equal(shouldRelaunchForDirectComposition("win32", [], { D2S_DISABLE_DIRECT_COMPOSITION: "0" }, flagged), false);

    const relaunches = [];
    const envFallback = createGpuFallback({
      platform: "win32",
      version: "0.2.4",
      statePath,
      argv: ["bun", "main.js"],
      env: { D2S_DISABLE_DIRECT_COMPOSITION: "1" },
      relaunch: (args) => {
        relaunches.push([...args]);
        return "ok";
      },
      log: () => {},
    });
    assert.equal(envFallback.startup(), true);
    assert.deepEqual(relaunches, [[DISABLE_DIRECT_COMPOSITION_ARG]]);
    // A failed relaunch reports false so main can carry on.
    const failed = createGpuFallback({
      platform: "win32",
      version: "0.2.4",
      statePath: join(dir, "other.json"),
      argv: ["bun", "main.js"],
      env: { D2S_DISABLE_DIRECT_COMPOSITION: "1" },
      relaunch: () => "failed",
      log: () => {},
    });
    assert.equal(failed.startup(), false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("non-Windows ignores crash messages and corrupt state reads fresh", () => {
  const dir = tmp();
  try {
    const statePath = join(dir, "gpu-fallback.json");
    const relaunches = [];
    const fallback = createGpuFallback({
      platform: "darwin",
      version: "0.2.4",
      statePath,
      argv: [],
      env: {},
      relaunch: (args) => {
        relaunches.push(args);
        return "ok";
      },
      log: () => {},
    });
    assert.equal(fallback.handleMessage({ d2sGpu: 1, kind: "context-lost" }), true);
    assert.equal(fallback.handleMessage({ d2sGpu: 1, kind: "context-lost" }), true);
    assert.equal(relaunches.length, 0);
    assert.throws(() => readFileSync(statePath));

    writeFileSync(statePath, "not json");
    assert.deepEqual(readGpuFallbackState(statePath, "0.2.4"), {
      version: "0.2.4",
      crashes: 0,
      disableDirectComposition: false,
      updatedAt: 0,
    });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
