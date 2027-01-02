// Windows DirectComposition fallback.
//
// A crashing GPU process loses the page's WebGL context. After two crashes on
// Windows, remember to disable DirectComposition (Chromium's
// --disable-direct-composition switch) for this app version and relaunch with
// it. The state is per app version so a release can try DirectComposition
// again. D2S_DISABLE_DIRECT_COMPOSITION=1/0 overrides the remembered choice.
//
// AMD display adapters need DirectComposition off from the first launch, not
// after two crashes: Chromium's DirectComposition path crashes the GPU process
// on AMD drivers. The active adapter is read from the Windows display-adapter
// class registry key before the GPU process starts.
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

export const DISABLE_DIRECT_COMPOSITION_ARG = "--disable-direct-composition";
export const GPU_CRASH_LIMIT = 2;
const DISPLAY_ADAPTER_CLASS_KEY =
  "HKLM\\SYSTEM\\CurrentControlSet\\Control\\Class\\{4d36e968-e325-11ce-bfc1-08002be10318}";

/** AMD's PCI vendor ID is 0x1002; adapters appear as MatchingDeviceId pci\ven_1002&dev_... */
export function regOutputHasAmdAdapter(output: string): boolean {
  return /ven_1002\b/i.test(output);
}

/** Synchronous Windows-only probe; any failure reads as "not AMD" so crashes still drive the fallback. */
export function detectAmdGpuWindows(
  platform: NodeJS.Platform = process.platform,
  run: typeof execFileSync = execFileSync,
): boolean {
  if (platform !== "win32") return false;
  try {
    const output = run(
      "reg.exe",
      ["query", DISPLAY_ADAPTER_CLASS_KEY, "/s", "/v", "MatchingDeviceId"],
      { encoding: "utf8", timeout: 5000, windowsHide: true, stdio: ["ignore", "pipe", "ignore"] },
    );
    return regOutputHasAmdAdapter(String(output));
  } catch {
    return false;
  }
}

export interface GpuFallbackState {
  version: string;
  crashes: number;
  disableDirectComposition: boolean;
  updatedAt: number;
}

export interface GpuFallbackOptions {
  platform: NodeJS.Platform;
  version: string;
  statePath: string;
  argv: readonly string[];
  env?: NodeJS.ProcessEnv;
  relaunch: (args: readonly string[]) => string;
  log?: (message: string) => void;
  now?: () => number;
  /** Override for tests; defaults to the Windows registry probe. */
  detectAmdGpu?: () => boolean;
}

const freshState = (version: string): GpuFallbackState => ({
  version,
  crashes: 0,
  disableDirectComposition: false,
  updatedAt: 0,
});

export function readGpuFallbackState(path: string, version: string): GpuFallbackState {
  try {
    const parsed = JSON.parse(readFileSync(path, "utf8")) as Partial<GpuFallbackState> | null;
    if (!parsed || typeof parsed !== "object" || parsed.version !== version) return freshState(version);
    const crashes = Number.isInteger(parsed.crashes) && (parsed.crashes as number) > 0 ? (parsed.crashes as number) : 0;
    return {
      version,
      crashes,
      disableDirectComposition: parsed.disableDirectComposition === true,
      updatedAt: typeof parsed.updatedAt === "number" ? parsed.updatedAt : 0,
    };
  } catch {
    return freshState(version);
  }
}

export function writeGpuFallbackState(path: string, state: GpuFallbackState): void {
  mkdirSync(dirname(path), { recursive: true });
  const temp = `${path}.${process.pid}.tmp`;
  writeFileSync(temp, `${JSON.stringify(state, null, 2)}\n`, { mode: 0o600 });
  renameSync(temp, path);
}

export function recordGpuCrash(state: GpuFallbackState, version: string, now: number): GpuFallbackState {
  const base = state.version === version ? state : freshState(version);
  if (base.disableDirectComposition) return base;
  const crashes = base.crashes + 1;
  return {
    version,
    crashes,
    disableDirectComposition: crashes >= GPU_CRASH_LIMIT,
    updatedAt: now,
  };
}

/** The env override, or undefined when it leaves the remembered setting in charge. */
export function directCompositionOverride(env: NodeJS.ProcessEnv = {}): boolean | undefined {
  const raw = String(env["D2S_DISABLE_DIRECT_COMPOSITION"] ?? "").trim().toLowerCase();
  if (raw === "1" || raw === "true") return true;
  if (raw === "0" || raw === "false") return false;
  return undefined;
}

export function shouldRelaunchForDirectComposition(
  platform: NodeJS.Platform,
  argv: readonly string[],
  env: NodeJS.ProcessEnv,
  state: GpuFallbackState,
  amdGpu = false,
): boolean {
  if (platform !== "win32" || argv.includes(DISABLE_DIRECT_COMPOSITION_ARG)) return false;
  return directCompositionOverride(env) ?? (state.disableDirectComposition || amdGpu);
}

export function createGpuFallback(options: GpuFallbackOptions) {
  const env = options.env ?? process.env;
  const log = options.log ?? (() => {});
  const now = options.now ?? (() => Date.now());
  let state = options.platform === "win32"
    ? readGpuFallbackState(options.statePath, options.version)
    : freshState(options.version);
  let relaunching = false;
  let amdGpu: boolean | undefined;
  const isAmdGpu = () => {
    amdGpu ??= (options.detectAmdGpu ?? (() => detectAmdGpuWindows(options.platform)))();
    return amdGpu;
  };

  const relaunchWithFlag = (why: string): boolean => {
    if (relaunching) return true;
    try {
      const status = options.relaunch([DISABLE_DIRECT_COMPOSITION_ARG]);
      if (status === "ok") {
        relaunching = true;
        log(`relaunching with ${DISABLE_DIRECT_COMPOSITION_ARG} (${why})`);
        return true;
      }
      log(`could not relaunch with ${DISABLE_DIRECT_COMPOSITION_ARG}: ${status}`);
    } catch (error) {
      log(`could not relaunch with ${DISABLE_DIRECT_COMPOSITION_ARG}: ${error instanceof Error ? error.message : String(error)}`);
    }
    return false;
  };

  return {
    state: () => state,
    /** True when this launch requested a relaunch and must not create a window. */
    startup(): boolean {
      const amd = options.platform === "win32" && isAmdGpu();
      if (!shouldRelaunchForDirectComposition(options.platform, options.argv, env, state, amd)) return false;
      return relaunchWithFlag(amd ? "AMD display adapter" : "saved GPU fallback");
    },
    handleMessage(detail: unknown): boolean {
      if (!detail || typeof detail !== "object") return false;
      const message = detail as { d2sGpu?: unknown; kind?: unknown };
      if (message.d2sGpu !== 1 || message.kind !== "context-lost") return false;
      if (options.platform !== "win32") return true;
      if (state.disableDirectComposition && directCompositionOverride(env) !== true) return true;
      state = recordGpuCrash(state, options.version, now());
      try {
        writeGpuFallbackState(options.statePath, state);
      } catch (error) {
        log(`could not save GPU fallback state: ${error instanceof Error ? error.message : String(error)}`);
      }
      if (state.disableDirectComposition) {
        log(`GPU crashed ${state.crashes} times`);
        if (directCompositionOverride(env) !== false && !options.argv.includes(DISABLE_DIRECT_COMPOSITION_ARG)) {
          relaunchWithFlag("too many GPU crashes");
        }
      }
      return true;
    },
  };
}
