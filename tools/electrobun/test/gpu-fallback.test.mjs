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
  isSoftwareWebGLRenderer,
} from "../src/bun/gpu-fallback.ts";

const tmp = () => mkdtempSync(join(tmpdir(), "d2s-gpu-fallback-"));
const ANGLE_ARG = "--use-angle=d3d11on12";
const ANGLE_SELECTED_ARG = "--d2s-angle-selected";
const ANGLE_D3D11_ARG = "--use-angle=d3d11";

const harness = (extra = {}) => {
  const dir = tmp();
  const statePath = join(dir, "gpu-fallback.json");
  const relaunches = [];
  const options = {
    platform: "win32",
    version: "0.2.5",
    statePath,
    argv: [],
    env: {},
    detectAmdGpu: () => false,
    relaunch: (args) => {
      relaunches.push([...args]);
      return "ok";
    },
    log: () => {},
    ...extra,
  };
  return {
    dir,
    statePath,
    relaunches,
    make: (more = {}) => createGpuFallback({ ...options, ...more }),
  };
};

test("two GPU crashes on Windows persist the fallback and relaunch with the flag", () => {
  const dir = tmp();
  try {
    const statePath = join(dir, "gpu-fallback.json");
    const relaunches = [];
    const fallback = createGpuFallback({
      platform: "win32",
      version: "0.2.4",
      statePath,
      argv: [],
      env: {},
      detectAmdGpu: () => false,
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
    assert.deepEqual(relaunches, [[ANGLE_ARG, ANGLE_SELECTED_ARG, DISABLE_DIRECT_COMPOSITION_ARG]]);

    // Already falling back: a third crash does not relaunch again.
    fallback.handleMessage({ d2sGpu: 1, kind: "context-lost" });
    assert.equal(relaunches.length, 1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("startup selects D3D11on12 and preserves missing-flag and version behavior", () => {
  const dir = tmp();
  try {
    const statePath = join(dir, "gpu-fallback.json");
    const crashed = recordGpuCrash(recordGpuCrash(
      { version: "0.2.4", crashes: 0, disableDirectComposition: false, updatedAt: 0 },
      "0.2.4", 10,
    ), "0.2.4", 20);
    const state = { ...crashed, angle: "d3d11" };
    writeFileSync(statePath, JSON.stringify(state));
    const relaunches = [];
    const make = (extra = {}) => createGpuFallback({
      platform: "win32", version: "0.2.4", statePath,
      argv: [DISABLE_DIRECT_COMPOSITION_ARG],
      env: {}, detectAmdGpu: () => false,
      relaunch: (args) => { relaunches.push([...args]); return "ok"; },
      log: () => {}, ...extra,
    });
    assert.equal(make().startup(), true);
    assert.deepEqual(relaunches, [[ANGLE_D3D11_ARG, ANGLE_SELECTED_ARG, DISABLE_DIRECT_COMPOSITION_ARG]]);
    // CEF has both flags after the retry; startup is now idempotent.
    assert.equal(make({ argv: [ANGLE_D3D11_ARG, DISABLE_DIRECT_COMPOSITION_ARG] }).startup(), false);
    assert.equal(make({ platform: "darwin" }).startup(), false);
    assert.equal(make({ version: "0.2.5" }).startup(), true);
    assert.deepEqual(relaunches[1], [ANGLE_ARG, ANGLE_SELECTED_ARG, DISABLE_DIRECT_COMPOSITION_ARG]);
    assert.equal(relaunches.length, 2);
  } finally { rmSync(dir, { recursive: true, force: true }); }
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
      argv: [],
      env: { D2S_DISABLE_DIRECT_COMPOSITION: "1" },
      detectAmdGpu: () => false,
      relaunch: (args) => {
        relaunches.push([...args]);
        return "ok";
      },
      log: () => {},
    });
    assert.equal(envFallback.startup(), true);
    assert.deepEqual(relaunches, [[ANGLE_ARG, ANGLE_SELECTED_ARG, DISABLE_DIRECT_COMPOSITION_ARG]]);
    // A failed relaunch reports false so main can carry on.
    const failed = createGpuFallback({
      platform: "win32",
      version: "0.2.4",
      statePath: join(dir, "other.json"),
      argv: [],
      env: { D2S_DISABLE_DIRECT_COMPOSITION: "1" },
      detectAmdGpu: () => false,
      relaunch: () => "failed",
      log: () => {},
    });
    assert.equal(failed.startup(), false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("AMD adapters force the DirectComposition flag on first launch on Windows", () => {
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
      argv: [],
      env: {},
      detectAmdGpu: () => true,
      relaunch: (args) => {
        relaunches.push([...args]);
        return "ok";
      },
      log: () => {},
    });
    assert.equal(fallback.startup(), true);
    assert.deepEqual(relaunches, [[ANGLE_ARG, ANGLE_SELECTED_ARG, DISABLE_DIRECT_COMPOSITION_ARG]]);
    // Relaunched with both flags: no second relaunch.
    assert.equal(createGpuFallback({
      platform: "win32",
      version: "0.2.4",
      statePath,
      argv: [ANGLE_ARG, ANGLE_SELECTED_ARG, DISABLE_DIRECT_COMPOSITION_ARG],
      env: {},
      detectAmdGpu: () => true,
      relaunch: () => "ok",
      log: () => {},
    }).startup(), false);
    // Non-AMD startup and crash behavior is covered independently below.
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("software detection ignores vendor and unknown renderer strings", () => {
  for (const renderer of [
    "ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device), SwiftShader driver)",
    "Microsoft Basic Render Driver",
    "ANGLE (Mesa, llvmpipe)",
    "Gallium 0.4 on softpipe",
    "Software Rasterizer",
  ]) assert.equal(isSoftwareWebGLRenderer(renderer), true);
  for (const renderer of [
    "", "unknown", "ANGLE (AMD, Radeon PRO, D3D11)",
    "ANGLE (Intel, Intel UHD Graphics, D3D11)", "llvm pipe hardware example",
  ]) assert.equal(isSoftwareWebGLRenderer(renderer), false);
});

test("non-AMD starts with only the preferred ANGLE backend", () => {
  const { dir, make, relaunches } = harness({ detectAmdGpu: () => false });
  try {
    assert.equal(make().startup(), true);
    assert.deepEqual(relaunches, [[ANGLE_ARG, ANGLE_SELECTED_ARG]]);
    assert.equal(make({ argv: [ANGLE_ARG, ANGLE_SELECTED_ARG] }).startup(), false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
test("software WebGL at startup saves D3D11 and relaunches only once", () => {
  const { dir, statePath, make, relaunches } = harness();
  try {
    const fallback = make();
    assert.equal(fallback.handleMessage({
      d2sGpu: 1,
      kind: "startup",
      webgl: true,
      renderer: "ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device), SwiftShader driver)",
    }), true);
    assert.deepEqual(relaunches, [[ANGLE_D3D11_ARG, ANGLE_SELECTED_ARG]]);
    const saved = readGpuFallbackState(statePath, "0.2.5");
    assert.equal(saved.angle, "d3d11");
    assert.equal(saved.disableDirectComposition, false);

    fallback.handleMessage({ d2sGpu: 1, kind: "startup", webgl: false, renderer: null });
    assert.equal(relaunches.length, 1);
    const relaunched = make({ argv: [ANGLE_D3D11_ARG, ANGLE_SELECTED_ARG] });
    relaunched.handleMessage({ d2sGpu: 1, kind: "startup", webgl: false, renderer: null });
    assert.equal(relaunches.length, 1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("missing WebGL falls back but healthy or malformed startup reports do not", () => {
  const missing = harness();
  const healthy = harness();
  try {
    assert.equal(missing.make().handleMessage({
      d2sGpu: 1, kind: "startup", webgl: false, renderer: null,
    }), true);
    assert.deepEqual(missing.relaunches, [[ANGLE_D3D11_ARG, ANGLE_SELECTED_ARG]]);

    const fallback = healthy.make();
    assert.equal(fallback.handleMessage({
      d2sGpu: 1,
      kind: "startup",
      webgl: true,
      renderer: "ANGLE (AMD, AMD Radeon RX 7800 XT Direct3D11on12 vs_5_0 ps_5_0)",
    }), true);
    fallback.handleMessage({ d2sGpu: 1, kind: "startup", webgl: false, renderer: null });
    assert.equal(fallback.handleMessage({ d2sGpu: 1, kind: "context-lost" }), true);
    assert.equal(fallback.handleMessage({ d2sGpu: 1, kind: "other", webgl: false }), false);
    assert.deepEqual(healthy.relaunches, []);
    assert.equal(readGpuFallbackState(healthy.statePath, "0.2.5").crashes, 1);
    assert.equal(readGpuFallbackState(healthy.statePath, "0.2.5").angle, "d3d11on12");
  } finally {
    rmSync(missing.dir, { recursive: true, force: true });
    rmSync(healthy.dir, { recursive: true, force: true });
  }
});

test("saved D3D11 composes with saved and AMD DirectComposition fallbacks", () => {
  const saved = harness();
  const amd = harness({ detectAmdGpu: () => true });
  try {
    const state = {
      version: "0.2.5",
      crashes: 0,
      disableDirectComposition: false,
      angle: "d3d11",
      updatedAt: 20,
    };
    writeFileSync(saved.statePath, JSON.stringify({ ...state, crashes: 2, disableDirectComposition: true }));
    writeFileSync(amd.statePath, JSON.stringify(state));
    assert.equal(saved.make().startup(), true);
    assert.equal(amd.make().startup(), true);
    assert.deepEqual(saved.relaunches, [[ANGLE_D3D11_ARG, ANGLE_SELECTED_ARG, DISABLE_DIRECT_COMPOSITION_ARG]]);
    assert.deepEqual(amd.relaunches, [[ANGLE_D3D11_ARG, ANGLE_SELECTED_ARG, DISABLE_DIRECT_COMPOSITION_ARG]]);
    assert.equal(saved.make({ version: "0.2.6" }).startup(), true);
    assert.equal(amd.make({ argv: [ANGLE_D3D11_ARG, DISABLE_DIRECT_COMPOSITION_ARG] }).startup(), false);
  } finally {
    rmSync(saved.dir, { recursive: true, force: true });
    rmSync(amd.dir, { recursive: true, force: true });
  }
});

test("inherited host ANGLE does not suppress automatic D3D11 fallback", () => {
  const overridden = harness({ env: { D2S_ANGLE: "d3d11on12" } });
  const commandLine = harness({ argv: ["--use-angle=gl"] });
  try {
    writeFileSync(overridden.statePath, JSON.stringify({
      version: "0.2.5", crashes: 0, disableDirectComposition: false, angle: "d3d11", updatedAt: 0,
    }));
    const fallback = overridden.make({ detectAmdGpu: () => true });
    assert.equal(fallback.startup(), true);
    assert.deepEqual(overridden.relaunches, [[ANGLE_ARG, DISABLE_DIRECT_COMPOSITION_ARG]]);
    assert.equal(readGpuFallbackState(overridden.statePath, "0.2.5").angle, "d3d11");
    fallback.handleMessage({
      d2sGpu: 1,
      kind: "startup",
      webgl: true,
      renderer: "ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device), SwiftShader driver)",
    });
    assert.equal(overridden.relaunches.length, 1);
    assert.equal(readGpuFallbackState(overridden.statePath, "0.2.5").angle, "d3d11");

    const d3d11 = harness({ env: { D2S_ANGLE: "d3d11" } });
    try {
      assert.equal(d3d11.make().startup(), true);
      assert.deepEqual(d3d11.relaunches, [[ANGLE_D3D11_ARG]]);
    } finally { rmSync(d3d11.dir, { recursive: true, force: true }); }
    const gl = harness({ env: { D2S_ANGLE: "gl" } });
    try {
      assert.equal(gl.make().startup(), true);
      assert.deepEqual(gl.relaunches, [["--use-angle=gl"]]);
    } finally { rmSync(gl.dir, { recursive: true, force: true }); }
    assert.equal(commandLine.make().startup(), false);
    commandLine.make().handleMessage({ d2sGpu: 1, kind: "startup", webgl: false, renderer: null });
    assert.deepEqual(commandLine.relaunches, []);
    writeFileSync(commandLine.statePath, JSON.stringify({
      version: "0.2.5", crashes: 2, disableDirectComposition: true, angle: "d3d11", updatedAt: 0,
    }));
    const preserveDirectComposition = commandLine.make();
    assert.equal(preserveDirectComposition.startup(), true);
    assert.deepEqual(commandLine.relaunches, [["--use-angle=gl", DISABLE_DIRECT_COMPOSITION_ARG]]);
    preserveDirectComposition.handleMessage({ d2sGpu: 1, kind: "startup", webgl: false, renderer: null });
    assert.deepEqual(commandLine.relaunches, [["--use-angle=gl", DISABLE_DIRECT_COMPOSITION_ARG]]);

    const inherited = harness({ argv: [ANGLE_ARG, ANGLE_SELECTED_ARG] });
    try {
      inherited.make().handleMessage({
        d2sGpu: 1, kind: "startup", webgl: true, renderer: "Google SwiftShader",
      });
      assert.deepEqual(inherited.relaunches, [[ANGLE_D3D11_ARG, ANGLE_SELECTED_ARG]]);
      const d3d11Child = inherited.make({ argv: [ANGLE_D3D11_ARG, ANGLE_SELECTED_ARG] });
      d3d11Child.handleMessage({ d2sGpu: 1, kind: "startup", webgl: false, renderer: null });
      assert.equal(inherited.relaunches.length, 1);
    } finally { rmSync(inherited.dir, { recursive: true, force: true }); }
  } finally {
    rmSync(overridden.dir, { recursive: true, force: true });
    rmSync(commandLine.dir, { recursive: true, force: true });
  }
});

test("crash counting preserves D3D11 and startup state resets with the app version", () => {
  const { dir, statePath, make, relaunches } = harness();
  try {
    const state = recordGpuCrash({
      version: "0.2.5",
      crashes: 0,
      disableDirectComposition: false,
      angle: "d3d11",
      updatedAt: 0,
    }, "0.2.5", 10);
    assert.equal(state.angle, "d3d11");
    assert.deepEqual(readGpuFallbackState(statePath, "0.2.6"), {
      version: "0.2.6",
      crashes: 0,
      disableDirectComposition: false,
      angle: "d3d11on12",
      updatedAt: 0,
    });
    writeFileSync(statePath, JSON.stringify(state));
    assert.equal(make({ version: "0.2.6" }).startup(), true);
    assert.deepEqual(relaunches, [[ANGLE_ARG, ANGLE_SELECTED_ARG]]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("D2S_ANGLE and explicit command-line backends override automatic fallback", () => {
  const overridden = harness({ env: { D2S_ANGLE: "d3d11on12" } });
  const d3d11 = harness({ env: { D2S_ANGLE: "d3d11" } });
  const gl = harness({ env: { D2S_ANGLE: "gl" } });
  const commandLine = harness({ argv: ["--use-angle=gl"] });
  try {
    writeFileSync(overridden.statePath, JSON.stringify({
      version: "0.2.5", crashes: 0, disableDirectComposition: false, angle: "d3d11", updatedAt: 0,
    }));
    const fallback = overridden.make();
    assert.equal(fallback.startup(), true);
    assert.deepEqual(overridden.relaunches, [[ANGLE_ARG]]);
    assert.equal(readGpuFallbackState(overridden.statePath, "0.2.5").angle, "d3d11");
    fallback.handleMessage({
      d2sGpu: 1,
      kind: "startup",
      webgl: true,
      renderer: "ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device), SwiftShader driver)",
    });
    assert.equal(overridden.relaunches.length, 1);
    assert.equal(readGpuFallbackState(overridden.statePath, "0.2.5").angle, "d3d11");

    assert.equal(d3d11.make().startup(), true);
    assert.deepEqual(d3d11.relaunches, [[ANGLE_D3D11_ARG]]);
    assert.equal(gl.make().startup(), true);
    assert.deepEqual(gl.relaunches, [["--use-angle=gl"]]);
    assert.equal(commandLine.make().startup(), false);
    commandLine.make().handleMessage({ d2sGpu: 1, kind: "startup", webgl: false, renderer: null });
    assert.deepEqual(commandLine.relaunches, []);
    writeFileSync(commandLine.statePath, JSON.stringify({
      version: "0.2.5", crashes: 2, disableDirectComposition: true, angle: "d3d11", updatedAt: 0,
    }));
    const preserveDirectComposition = commandLine.make();
    assert.equal(preserveDirectComposition.startup(), true);
    assert.deepEqual(commandLine.relaunches, [["--use-angle=gl", DISABLE_DIRECT_COMPOSITION_ARG]]);
    preserveDirectComposition.handleMessage({ d2sGpu: 1, kind: "startup", webgl: false, renderer: null });
    assert.deepEqual(commandLine.relaunches, [["--use-angle=gl", DISABLE_DIRECT_COMPOSITION_ARG]]);
  } finally {
    for (const item of [overridden, d3d11, gl, commandLine]) rmSync(item.dir, { recursive: true, force: true });
  }
});

test("cold start to child to probe to D3D11 terminates with AMD and without AMD", () => {
  for (const amd of [false, true]) {
    const { dir, statePath } = harness();
    try {
      let argv = [];
      const relaunches = [];
      const launch = () => {
        const launchedArgv = [...argv];
        return createGpuFallback({
          platform: "win32", version: "0.2.5", statePath, argv: launchedArgv,
          env: {}, detectAmdGpu: () => amd,
          relaunch: (args) => {
            argv = [...args];
            relaunches.push(args);
            return "ok";
          },
          log: () => {},
        });
      };
      const initialFlags = [ANGLE_ARG, ANGLE_SELECTED_ARG, ...(amd ? [DISABLE_DIRECT_COMPOSITION_ARG] : [])];
      assert.equal(launch().startup(), true);
      assert.deepEqual(argv, [...initialFlags]);
      const automaticChild = launch();
      assert.equal(automaticChild.startup(), false);
      automaticChild.handleMessage({
        d2sGpu: 1, kind: "startup", webgl: true, renderer: "Google SwiftShader",
      });
      assert.deepEqual(relaunches, [
        initialFlags,
        [ANGLE_D3D11_ARG, ANGLE_SELECTED_ARG, ...(amd ? [DISABLE_DIRECT_COMPOSITION_ARG] : [])],
      ]);
      assert.equal(readGpuFallbackState(statePath, "0.2.5").angle, "d3d11");

      const savedChild = launch();
      assert.equal(savedChild.startup(), false);
      assert.deepEqual(relaunches, [
        initialFlags,
        [ANGLE_D3D11_ARG, ANGLE_SELECTED_ARG, ...(amd ? [DISABLE_DIRECT_COMPOSITION_ARG] : [])],
      ]);
      assert.equal(launch().startup(), false);
      assert.equal(launch().handleMessage({ d2sGpu: 1, kind: "startup", webgl: false, renderer: null }), true);
      assert.equal(relaunches.length, 2);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  }
});

test("a failed state save cannot loop the actual D3D11 child argv", () => {
  const { dir, make, relaunches } = harness();
  try {
    const unreadableStatePath = dir; // rename(temp, directory) fails without OS permissions.
    const initial = make({
      statePath: unreadableStatePath,
      argv: [ANGLE_ARG, ANGLE_SELECTED_ARG],
    });
    initial.handleMessage({
      d2sGpu: 1, kind: "startup", webgl: true, renderer: "Google SwiftShader",
    });
    assert.deepEqual(relaunches, [[ANGLE_D3D11_ARG, ANGLE_SELECTED_ARG]]);
    const child = make({
      statePath: unreadableStatePath,
      argv: [ANGLE_D3D11_ARG, ANGLE_SELECTED_ARG],
    });
    assert.equal(child.state().angle, "d3d11on12");
    child.handleMessage({
      d2sGpu: 1, kind: "startup", webgl: true, renderer: "Google SwiftShader",
    });
    assert.equal(relaunches.length, 1);
    assert.equal(child.startup(), false);
    child.handleMessage({ d2sGpu: 1, kind: "context-lost" });
    child.handleMessage({ d2sGpu: 1, kind: "context-lost" });
    assert.deepEqual(relaunches[1], [ANGLE_D3D11_ARG, ANGLE_SELECTED_ARG, DISABLE_DIRECT_COMPOSITION_ARG]);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("non-Windows ignores startup software reports without saving or relaunching", () => {
  const { dir, statePath, make, relaunches } = harness({ platform: "darwin" });
  try {
    const fallback = make();
    assert.equal(fallback.handleMessage({ d2sGpu: 1, kind: "startup", webgl: false, renderer: null }), true);
    assert.deepEqual(relaunches, []);
    assert.throws(() => readFileSync(statePath));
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
      angle: "d3d11on12",
      updatedAt: 0,
    });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
