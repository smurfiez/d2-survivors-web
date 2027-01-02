import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { devToolsAllowed, hardenProcessArgs } from "../src/bun/replay-bridge.ts";
const root = new URL("../", import.meta.url);
const read = (rel) => readFileSync(new URL(rel, root), "utf8");
test("production Electrobun config preserves sandbox and strips DevTools/remote debugging", () => {
  const index = read("src/bun/index.ts"); const config = read("electrobun.config.ts"); const bridge = read("src/bun/replay-bridge.ts");
  assert.match(index, /sandbox:\s*true/); assert.match(index, /--remote-debugging-port/);
  assert.match(index, /hardenProcessArgs\(process\.argv\)/); assert.match(index, /D2S_DEVTOOLS/);
  assert.match(index, /createReplayBridge/); assert.match(index, /frameGate/);
  assert.match(index, /\bBuildConfig\b/); assert.match(index, /getSync[\s\S]*isPackaged/);
  assert.match(bridge, /@d2s\/replay\/bun-pool/); assert.match(bridge, /FrameGate|frameGate/);
  assert.match(config, /satisfies ElectrobunConfig/);
  // Windows GPU: high-performance GPU + no GPU-helper sandbox crash. ANGLE is
  // supplied in complete replacement argv, not baked into the packaged config.
  assert.doesNotMatch(config, /["']use-angle["']\s*:/);
  assert.doesNotMatch(config, /D2S_ANGLE/); assert.match(config, /force_high_performance_gpu/);
  assert.match(config, /disable-gpu-sandbox/); assert.match(config, /\.\.\.windowsGpuFlags/);
  const gpuFallback = read("src/bun/gpu-fallback.ts");
  assert.match(gpuFallback, /PREFERRED_ANGLE = "d3d11on12"/);
  assert.match(index, /argv:\s*process\.argv\.slice\(2\)/);
  assert.match(index, /createGpuFallback/); assert.match(index, /gpuFallback\.startup\(\)/);
  assert.match(index, /gpuFallback\.handleMessage/); assert.match(gpuFallback, /--disable-direct-composition/);
  assert.match(read("src/bun/preload.js"), /webglcontextlost/);
  assert.deepEqual(hardenProcessArgs(["bun", "--remote-debugging-port=9222", "--keep"], { D2S_PACKAGED: "1" }, true), ["bun", "--keep"]);
  assert.equal(devToolsAllowed({ D2S_PACKAGED: "1" }, true), false);
});
