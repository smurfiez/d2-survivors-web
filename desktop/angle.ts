// Which backend ANGLE (Chromium's WebGL under the game) draws through in the desktop app (HOR-727).
//
// On Windows Chromium's default is Direct3D 11. There, the GPU process's own memory grows for as long as a run is in
// play: 150 MB a minute at 3840x1600 on an RTX 3080, never given back, 7 GB by Nightmare, and frames fall apart past
// 3-5 GB. That is heap memory inside the GPU process (malloc), not textures: WebGL's textures stay at 100-250 MB and
// the GPU's own memory under 600 MB throughout. On the same PC, run and seed, ANGLE's Direct3D 11 on 12, OpenGL and
// Vulkan backends hold it flat; D3D11on12 and OpenGL draw as fast as Direct3D 11, Vulkan at a third of the speed
// (docs/perf/2026-10-18-windows.md). So the app asks for D3D11on12 on Windows.
//
// D3D11on12 needs a Direct3D 12 driver. Where it can't start, Chromium has no GPU for the page (WebGL software or
// off, or its GPU process failing to launch): the app then remembers 'd3d11' in desktop.json, with its version and why,
// and starts again on Chromium's own default (fallBack()). Only for that version: the next one tries D3D11on12 again
// (startSetting()). A fall back used to be for good: one launch without a GPU for the page left an RTX 4080 SUPER on
// Direct3D 11 for every session after, its GPU process at 22 GB an hour in (HOR-3356), and nothing said why.

/** What desktop.json may hold: missing (the app's choice), 'd3d11' (Chromium's default), or a backend to force. */
export type AngleSetting = string | undefined;

/** What desktop.json keeps of a fall back to Chromium's default: the app's version it happened in, and why. */
export interface AngleFallback {
  version: string;
  reason: string;
}

/** The backend D3D11on12 is asked for on Windows: Chromium's --use-angle value. */
export const PREFERRED = 'd3d11on12';
/** Chromium's own default on Windows: no --use-angle at all. */
export const DEFAULT = 'd3d11';

/**
 * The --use-angle value to start Chromium with, or null for Chromium's default: `D2S_ANGLE` (a test switch) over
 * desktop.json's `angle`, over D3D11on12 on Windows.
 */
export function angleSwitch(platform: string, env: string | undefined, setting: AngleSetting): string | null {
  const chosen = env || setting || (platform === 'win32' ? PREFERRED : DEFAULT);
  return chosen === DEFAULT || platform !== 'win32' ? null : chosen;
}

/** Chromium's feature status, as app.getGPUFeatureStatus() gives it. */
export type FeatureStatus = Record<string, string | undefined>;

/**
 * desktop.json's `angle` as this launch of app `version` takes it: a 'd3d11' the app wrote on falling back in another
 * version is dropped, so D3D11on12 is tried again, as it is for one written before the version was kept (HOR-3356). Any
 * other value is kept. Where D3D11on12 still can't start, fallBack() writes 'd3d11' again, for this version.
 */
export function startSetting(setting: AngleSetting, fellBack: AngleFallback | undefined, version: string): AngleSetting {
  return setting === DEFAULT && fellBack?.version !== version ? undefined : setting;
}

/**
 * Why the backend asked for left the page without a GPU, so the app should go back to Chromium's default, or null if it
 * didn't: WebGL not drawn on the GPU (software, or off), the GPU process failing to launch, or crashing STARTUP_CRASHES
 * times in its first STARTUP_SECONDS (a crash later in play is a driver reset, which the game recovers from, HOR-197).
 * One crash alone isn't the backend failing: Chromium starts the GPU process again on it, and where that one draws the
 * page plays on. Falling back for it put an RTX 5090 on Direct3D 11 for a whole version, its GPU process at 6.4 GB and
 * 3 fps an hour in (HOR-4484); a backend that can't start crashes again, or Chromium takes WebGL off the GPU. Only for a
 * backend the app chose itself (no D2S_ANGLE, no setting), so it can't loop.
 */
export function fallBack(asked: string | null, env: string | undefined, setting: AngleSetting, status: FeatureStatus, gpuGone: { reason: string; atSeconds: number }[]): string | null {
  if (asked !== PREFERRED || env || setting) return null;
  const webgl = status.webgl ?? '';
  const compositing = status.gpu_compositing ?? '';
  if (!webgl.startsWith('enabled') || compositing.includes('software')) return `webgl ${webgl || '?'}, compositing ${compositing || '?'}`;
  const failed = gpuGone.find((g) => g.reason === 'launch-failed');
  if (failed) return `GPU process launch-failed at ${failed.atSeconds} s`;
  const crashes = gpuGone.filter((g) => g.reason === 'crashed' && g.atSeconds < STARTUP_SECONDS);
  return crashes.length >= STARTUP_CRASHES ? `GPU process crashed ${crashes.length} times, at ${crashes.map((g) => g.atSeconds).join(', ')} s` : null;
}

/** How COPY DIAGNOSTICS names the backend: the switch asked for, or Chromium's default, with the fall back that chose it. */
export function describeAngle(asked: string | null, setting: AngleSetting, fellBack: AngleFallback | undefined): string {
  if (asked) return asked;
  return setting === DEFAULT && fellBack ? `default (fell back in ${fellBack.version}: ${fellBack.reason})` : 'default';
}

/** A GPU process gone this soon after launch is the backend failing to start, not a reset in play. */
export const STARTUP_SECONDS = 30;
/** Crashes that soon it takes: a lone one is Chromium's to start again (HOR-4484). */
export const STARTUP_CRASHES = 2;
