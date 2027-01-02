// Windows ANGLE and DirectComposition fallbacks.
//
// D3D11on12 is the default Windows WebGL backend. After the page loads, a
// missing WebGL context or a known software renderer records D3D11 for this app
// version and relaunches with --use-angle=d3d11. A hardware renderer leaves the
// backend alone, including one where Chromium already recovered by itself.
// D2S_ANGLE or an explicit --use-angle argument overrides the automatic retry.
//
// A crashing GPU process loses the page's WebGL context. After two crashes on
// Windows, remember to disable DirectComposition (Chromium's
// --disable-direct-composition switch) for this app version and relaunch with
// it. The state is per app version so a release can try both preferred paths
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
export const PREFERRED_ANGLE = "d3d11on12";
export const FALLBACK_ANGLE = "d3d11";
export const FALLBACK_ANGLE_ARG = `--use-angle=${FALLBACK_ANGLE}`;
const ANGLE_SELECTED_ARG = "--d2s-angle-selected";
export type AngleSetting = typeof PREFERRED_ANGLE | typeof FALLBACK_ANGLE;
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
  angle: AngleSetting;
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
  angle: PREFERRED_ANGLE,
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
      angle: parsed.angle === FALLBACK_ANGLE ? FALLBACK_ANGLE : PREFERRED_ANGLE,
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
    ...base,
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

/** The explicitly requested backend, or undefined for the saved/default choice. */
export function angleOverride(env: NodeJS.ProcessEnv = {}): string | undefined {
  return String(env["D2S_ANGLE"] ?? "").trim() || undefined;
}

/** An explicit command-line backend takes priority over the environment and saved state. */
function commandLineAngle(argv: readonly string[]): string | undefined {
  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index];
    if (arg === "--use-angle") return argv[index + 1] ?? "";
    if (arg.startsWith("--use-angle=")) return arg.slice("--use-angle=".length);
  }
  return undefined;
}

function explicitHostAngle(argv: readonly string[]): boolean {
  return commandLineAngle(argv) !== undefined && argv.includes(ANGLE_SELECTED_ARG);
}

export function isSoftwareWebGLRenderer(renderer: string): boolean {
  return /swiftshader|basic render driver|llvmpipe|lavapipe|softpipe|software renderer|software rasterizer/i.test(renderer);
}

/** The full value needed to apply this launch's ANGLE choice. */
function startupAngleArg(
  platform: NodeJS.Platform,
  argv: readonly string[],
  env: NodeJS.ProcessEnv,
  state: GpuFallbackState,
): string | null {
  if (platform !== "win32") return null;
  const explicit = commandLineAngle(argv);
  // An unmarked angle is an operator override. Preserve it literally whenever
  // an independent ANGLE or DirectComposition change requires a relaunch.
  if (explicit !== undefined && !argv.includes(ANGLE_SELECTED_ARG)) {
    return `--use-angle=${explicit}`;
  }
  const overridden = angleOverride(env);
  // Keep the active selected backend if persistence failed or a version reset
  // lost the saved bit, including an independent DirectComposition relaunch.
  const selected = overridden ?? (
    explicit === PREFERRED_ANGLE && state.angle === FALLBACK_ANGLE
      ? state.angle
      : (explicit ?? state.angle)
  );
  return `--use-angle=${selected}`;
}

/** Electrobun replaces, rather than extends, the suffix after its launcher prefix. */
function relaunchArgv(argv: readonly string[], args: readonly string[]): string[] {
  const preserved: string[] = [];
  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index];
    if (arg === ANGLE_SELECTED_ARG || arg === DISABLE_DIRECT_COMPOSITION_ARG) continue;
    if (arg === "--use-angle") {
      index++;
      continue;
    }
    if (arg.startsWith("--use-angle=")) continue;
    preserved.push(arg);
  }
  return [...preserved, ...args];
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
  let startupReportReceived = false;
  let amdGpu: boolean | undefined;
  const isAmdGpu = () => {
    amdGpu ??= (options.detectAmdGpu ?? (() => detectAmdGpuWindows(options.platform)))();
    return amdGpu;
  };

  const relaunchWithFlags = (args: readonly string[], why: string): boolean => {
    if (relaunching) return true;
    try {
      const status = options.relaunch(args);
      if (status === "ok") {
        relaunching = true;
        log(`relaunching with ${args.join(" ")} (${why})`);
        return true;
      }
      log(`could not relaunch with ${args.join(" ")}: ${status}`);
    } catch (error) {
      log(`could not relaunch with ${args.join(" ")}: ${error instanceof Error ? error.message : String(error)}`);
    }
    return false;
  };

  const startupFlags = (): string[] => {
    const amd = options.platform === "win32" && isAmdGpu();
    const angle = startupAngleArg(options.platform, options.argv, env, state);
    const preservedDirectComposition = options.argv.includes(DISABLE_DIRECT_COMPOSITION_ARG);
    const directComposition = shouldRelaunchForDirectComposition(
      options.platform, options.argv, env, state, amd,
    ) || preservedDirectComposition;
    const markAutomaticAngle = !angleOverride(env) && (
      commandLineAngle(options.argv) === undefined || explicitHostAngle(options.argv)
    );
    return relaunchArgv(options.argv, [
      ...(angle ? [angle, ...(markAutomaticAngle ? [ANGLE_SELECTED_ARG] : [])] : []),
      ...(directComposition ? [DISABLE_DIRECT_COMPOSITION_ARG] : []),
    ]);
  };

  const saveState = () => {
    try {
      writeGpuFallbackState(options.statePath, state);
    } catch (error) {
      log(`could not save GPU fallback state: ${error instanceof Error ? error.message : String(error)}`);
    }
  };

  return {
    state: () => state,
    /** True when this launch requested a relaunch and must not create a window. */
    startup(): boolean {
      if (options.platform !== "win32") return false;
      const amd = options.platform === "win32" && isAmdGpu();
      const flags = startupFlags();
      const needDirectComposition = shouldRelaunchForDirectComposition(
        options.platform, options.argv, env, state, amd,
      );
      if (commandLineAngle(options.argv) !== undefined && !needDirectComposition) return false;
      if (flags.length === 0 && !needDirectComposition) return false;
      return relaunchWithFlags(flags, amd ? "saved GPU fallback and AMD display adapter" : "saved GPU fallback");
    },
    handleMessage(detail: unknown): boolean {
      if (!detail || typeof detail !== "object") return false;
      const message = detail as { d2sGpu?: unknown; kind?: unknown; webgl?: unknown; renderer?: unknown };
      if (message.d2sGpu !== 1) return false;
      if (message.kind === "startup") {
        if (options.platform !== "win32" || startupReportReceived) return true;
        startupReportReceived = true;
        const renderer = typeof message.renderer === "string" ? message.renderer.slice(0, 240) : "";
        const softwareRenderer = isSoftwareWebGLRenderer(renderer);
        const unavailable = message.webgl === false && !softwareRenderer;
        const software = unavailable || softwareRenderer;
        log(`startup WebGL: ${unavailable ? "unavailable" : softwareRenderer ? `software (${renderer})` : `hardware (${renderer})`}`);
        if (!software || angleOverride(env) || (commandLineAngle(options.argv) !== undefined && !options.argv.includes(ANGLE_SELECTED_ARG))) return true;
        if (state.angle === FALLBACK_ANGLE || commandLineAngle(options.argv) === FALLBACK_ANGLE) return true;
        state = { ...state, angle: FALLBACK_ANGLE, updatedAt: now() };
        saveState();
        const flags = startupFlags();
        if (flags.length > 0) {
          relaunchWithFlags(flags, unavailable ? "WebGL unavailable" : `software WebGL: ${renderer}`);
        }
        return true;
      }
      if (message.kind !== "context-lost") return false;
      if (options.platform !== "win32") return true;
      if (state.disableDirectComposition && directCompositionOverride(env) !== true) return true;
      state = recordGpuCrash(state, options.version, now());
      saveState();
      if (state.disableDirectComposition) {
        log(`GPU crashed ${state.crashes} times`);
        if (directCompositionOverride(env) !== false && !options.argv.includes(DISABLE_DIRECT_COMPOSITION_ARG)) {
          relaunchWithFlags(startupFlags(), "too many GPU crashes");
        }
      }
      return true;
    },
  };
}
