import type { ElectrobunConfig } from "electrobun";

// CEF is bundled on every target so these Chromium flags take effect on all
// platforms. The game must keep simulating while the window is unfocused,
// covered, minimized or hidden; preload.js in the window preload covers the
// Page Visibility API and requestAnimationFrame on top of these flags.
const keepRunningInBackground: Record<string, string | boolean> = {
  "disable-background-timer-throttling": true,
  "disable-renderer-backgrounding": true,
  "disable-backgrounding-occluded-windows": true,
  "disable-background-mode": true,
  // The title music starts before any click, matching the desktop build.
  "autoplay-policy": "no-user-gesture-required",
};

// Windows GPU flags, ported from the Electron desktop's desktop/angle.ts:
// - D3D11on12 is requested through the process argv before CEF initializes.
//   A one-time per-version preload probe saves/relaunches D3D11 only after
//   missing/known-software WebGL. Chromium may recover to hardware D3D11 on
//   its own; that is accepted without forcing the preferred backend again.
//   DirectComposition is independent: AMD/crash and ANGLE flags can combine.
//   The runtime environment retains its diagnostic ANGLE override.
// - force_high_performance_gpu picks the discrete GPU on hybrid laptops.
// - disable-gpu-sandbox keeps the GPU child alive where its sandbox init dies
//   on Windows ("GPU process exited unexpectedly", exit -2147483645 / 0x80000003).
// The window still runs with sandbox: true; only the GPU helper loses its
// inner sandbox.
const windowsGpuFlags: Record<string, string | boolean> = {
  // Electrobun's child argv is replaced on relaunch. gpu-fallback.ts supplies
  // the complete desired angle and DirectComposition argv every time. A baked
  // build-time ANGLE cannot be distinguished from an operator's own override
  // by the host, so ANGLE is deliberately not pinned in this configuration.
  "force_high_performance_gpu": true,
  "disable-gpu-sandbox": true,
};

// macOS signing is opt-in through the environment so fork PRs and builds
// without Apple credentials still produce unsigned DMG and update artifacts.
const macCodesign = Boolean(process.env.ELECTROBUN_DEVELOPER_ID);
const macNotarize = Boolean(
  process.env.ELECTROBUN_APPLEIDPASS ||
    (process.env.ELECTROBUN_APPLEAPIKEY && process.env.ELECTROBUN_APPLEAPIKEYPATH),
);

export default {
  app: {
    name: "D2 Survivors",
    identifier: "dev.smurf.d2-survivors",
    version: "0.2.5",
    description: "D2 Survivors browser port in an Electrobun desktop shell",
  },
  scripts: {
    // CEF helper .app bundles ship without Info.plist; mark them LSUIElement
    // so macOS does not list them in the Dock or app switcher. Runs after the
    // full .app wrapper exists and before update packaging.
    postBuild: "./scripts/post-build.mjs",
  },
  build: {
    mainProcess: "bun",
    bun: { entrypoint: "src/bun/index.ts" },
    copy: {
      "src/bun/preload.js": "views/mainview/preload.js",
    },
    mac: {
      bundleCEF: true,
      defaultRenderer: "cef",
      chromiumFlags: { ...keepRunningInBackground },
      icons: "assets/icon.iconset",
      ...(macCodesign
        ? { codesign: true, notarize: macNotarize, createDmg: true }
        : {}),
    },
    win: {
      bundleCEF: true,
      defaultRenderer: "cef",
      chromiumFlags: { ...keepRunningInBackground, ...windowsGpuFlags },
      icon: "assets/icon.ico",
    },
    linux: {
      bundleCEF: true,
      defaultRenderer: "cef",
      chromiumFlags: { ...keepRunningInBackground },
      icon: "assets/icon.png",
    },
  },
  release: {
    // GitHub excludes prereleases from /releases/latest; canary builds are
    // published as prereleases and are installed manually.
    baseUrl: "https://github.com/smurfiez/d2-survivors-web/releases/latest/download",
  },
} satisfies ElectrobunConfig;
