import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import {
  DISABLE_DIRECT_COMPOSITION_ARG,
  createGpuFallback,
  detectAmdGpuWindows,
  directCompositionOverride,
  readGpuFallbackState,
  recordGpuCrash,
  regOutputHasAmdAdapter,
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

test("AMD adapters force the flag on first launch on Windows", () => {
  const dir = tmp();
  try {
    const statePath = join(dir, "gpu-fallback.json");
    assert.equal(regOutputHasAmdAdapter("MatchingDeviceId    REG_SZ    pci\\ven_1002&dev_1638&subsys_00001002"), true);
    assert.equal(regOutputHasAmdAdapter("MatchingDeviceId    REG_SZ    pci\\ven_10de&dev_2684&subsys_0000"), false);
    assert.equal(regOutputHasAmdAdapter("MatchingDeviceId    REG_SZ    pci\\ven_8086&dev_46a6"), false);
    assert.equal(regOutputHasAmdAdapter(""), false);

    // The probe runs reg.exe once with the adapter class key; failures read as not-AMD.
    let calls = 0;
    const fakeRun = (_file, _args, _opts) => {
      calls += 1;
      return "MatchingDeviceId    REG_SZ    pci\\ven_1002&dev_1638";
    };
    assert.equal(detectAmdGpuWindows("win32", fakeRun), true);
    assert.equal(calls, 1);
    assert.equal(detectAmdGpuWindows("darwin", fakeRun), false);
    const throwingRun = () => {
      throw new Error("reg.exe missing");
    };
    assert.equal(detectAmdGpuWindows("win32", throwingRun), false);

    const fresh = { version: "0.2.4", crashes: 0, disableDirectComposition: false, updatedAt: 0 };
    assert.equal(shouldRelaunchForDirectComposition("win32", [], {}, fresh, true), true);
    assert.equal(shouldRelaunchForDirectComposition("win32", [], { D2S_DISABLE_DIRECT_COMPOSITION: "0" }, fresh, true), false);
    assert.equal(shouldRelaunchForDirectComposition("darwin", [], {}, fresh, true), false);

    const relaunches = [];
    const fallback = createGpuFallback({
      platform: "win32",
      version: "0.2.4",
      statePath,
      argv: ["bun", "main.js"],
      env: {},
      detectAmdGpu: () => true,
      relaunch: (args) => {
        relaunches.push([...args]);
        return "ok";
      },
      log: () => {},
    });
    assert.equal(fallback.startup(), true);
    assert.deepEqual(relaunches, [[DISABLE_DIRECT_COMPOSITION_ARG]]);
    // Relaunched with the flag: no second relaunch.
    assert.equal(createGpuFallback({
      platform: "win32",
      version: "0.2.4",
      statePath,
      argv: ["bun", "main.js", DISABLE_DIRECT_COMPOSITION_ARG],
      env: {},
      detectAmdGpu: () => true,
      relaunch: () => "ok",
      log: () => {},
    }).startup(), false);
    // Non-AMD detectors fall through to crash counting.
    assert.equal(createGpuFallback({
      platform: "win32",
      version: "0.2.4",
      statePath: join(dir, "non-amd.json"),
      argv: ["bun", "main.js"],
      env: {},
      detectAmdGpu: () => false,
      relaunch: () => "ok",
      log: () => {},
    }).startup(), false);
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
