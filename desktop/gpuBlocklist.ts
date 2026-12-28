// A Mac whose GPU Chromium leaves off by its own choice (HOR-9279). Chromium 152 keeps a list of GPUs and drivers it
// won't draw on; on such a Mac the page gets no WebGL at all, and Pixi falls back to its canvas renderer, which draws
// on the CPU. A 2015 iMac's Intel Iris Pro 6200 (macOS 13) played so: "GPU webgl disabled_off, compositing
// disabled_software ... processes gone: none", 13 fps, its units washed out (the canvas renderer skips the game's
// filters and blends) and its corner map black. The browser it had played in before drew the same game smoothly.
//
// On a Mac there's no other backend to give it: Chromium 152 draws only through ANGLE on Metal with Skia Graphite
// (`--use-angle=gl` and `--disable-features=SkiaGraphite` each leave no GPU at all, tried 8 Dec on an M4). So where
// WebGL is off with no GPU process gone (Chromium chose it: a crash would be a driver failing), the app writes
// `gpuBlocklist: trying` to desktop.json and starts again with --ignore-gpu-blocklist. WebGL then on the GPU keeps it
// (`on`, in later versions too); still off, or the GPU process failing to launch or crashing twice in its first 30 s,
// goes back without it (`off`) for the rest of that version, and the next version tries once more. In play (a GPU
// process gone after the page loaded), it only writes `off` for the next launch and never starts the app again.
//
// Only on a Mac: Windows has its own backend fall back (angle.ts), and on Linux the blocklist is what keeps WebGL off
// Mesa's llvmpipe, which draws on the CPU too (docs/reference/desktop.md).
import { STARTUP_CRASHES, STARTUP_SECONDS, type FeatureStatus } from './angle.ts';

/** Chromium's switch to draw on a GPU its list would leave off. */
export const SWITCH = 'ignore-gpu-blocklist';

/** What desktop.json keeps of it: the version that last changed it, where it stands, and the facts that moved it there. */
export interface BlocklistSetting {
  version: string;
  /** trying: this version starts ignoring it, to see; on: WebGL drew on the GPU so; off: it didn't, in that version. */
  state: 'trying' | 'on' | 'off';
  reason: string;
}

/** A GPU process gone, as main.ts's watch notes it: why, and how long after launch. */
export interface GpuGone {
  reason: string;
  atSeconds: number;
}

/** Whether WebGL and compositing draw on the GPU, by Chromium's feature status. */
function onGpu(status: FeatureStatus) {
  return (status.webgl ?? '').startsWith('enabled') && !(status.gpu_compositing ?? '').includes('software');
}

/** The facts behind the GPU being off, as the setting keeps them. */
function offReason(status: FeatureStatus) {
  return `webgl ${status.webgl || '?'}, compositing ${status.gpu_compositing || '?'}`;
}

/** Why the GPU process failed at launch (as angle.ts fallBack reads it), or null. */
function failedAtLaunch(gpuGone: GpuGone[]) {
  const failed = gpuGone.find((g) => g.reason === 'launch-failed');
  if (failed) return `GPU process launch-failed at ${failed.atSeconds} s`;
  const crashes = gpuGone.filter((g) => g.reason === 'crashed' && g.atSeconds < STARTUP_SECONDS);
  return crashes.length >= STARTUP_CRASHES ? `GPU process crashed ${crashes.length} times, at ${crashes.map((g) => g.atSeconds).join(', ')} s` : null;
}

/**
 * Whether this launch starts Chromium with --ignore-gpu-blocklist: `D2S_GPU_BLOCKLIST` (a test switch: `ignore` or
 * `keep`) over desktop.json's `gpuBlocklist`, on a Mac only: `on`, or `trying` in this version.
 */
export function ignoresBlocklist(platform: string, env: string | undefined, setting: BlocklistSetting | undefined, version: string): boolean {
  if (env === 'ignore') return true;
  if (env === 'keep' || platform !== 'darwin' || !setting) return false;
  return setting.state === 'on' || (setting.state === 'trying' && setting.version === version);
}

/** What the app does once Chromium has its GPU's facts: the setting to write, and whether to start again with it. */
export interface BlocklistStep {
  save: BlocklistSetting;
  relaunch: boolean;
}

/**
 * The next step, looked at when the game's page has loaded (`onLoad`) and when a GPU process goes away, or null for
 * none. Nothing where `D2S_GPU_BLOCKLIST` decides, nor off a Mac.
 */
export function blocklistStep(o: {
  platform: string;
  env: string | undefined;
  ignoring: boolean;
  setting: BlocklistSetting | undefined;
  version: string;
  status: FeatureStatus;
  gpuGone: GpuGone[];
  onLoad: boolean;
}): BlocklistStep | null {
  if (o.env || o.platform !== 'darwin') return null;
  if (o.ignoring) {
    const failed = failedAtLaunch(o.gpuGone) ?? (onGpu(o.status) ? null : offReason(o.status));
    if (failed) return { save: { version: o.version, state: 'off', reason: failed }, relaunch: o.onLoad };
    return o.setting?.state === 'trying' ? { save: { ...o.setting, state: 'on' }, relaunch: false } : null;
  }
  // Chromium's own choice only: a GPU process gone first is a driver failing, which forcing would crash again.
  if (!o.onLoad || onGpu(o.status) || o.gpuGone.length) return null;
  // Tried in this version already, and gone back.
  if (o.setting?.version === o.version && o.setting.state !== 'on') return null;
  return { save: { version: o.version, state: 'trying', reason: offReason(o.status) }, relaunch: true };
}

/** How COPY DIAGNOSTICS names it, on its `desktop:` line's GPU part; null where the app never touched it. */
export function describeBlocklist(ignoring: boolean, env: string | undefined, setting: BlocklistSetting | undefined): string | null {
  if (ignoring && env) return 'ignored (D2S_GPU_BLOCKLIST)';
  if (ignoring && setting?.state === 'on') return `ignored since ${setting.version} (${setting.reason})`;
  if (ignoring && setting) return `ignored, trying (${setting.reason})`;
  if (!ignoring && setting?.state === 'off') return `kept (ignoring it failed in ${setting.version}: ${setting.reason})`;
  return null;
}
