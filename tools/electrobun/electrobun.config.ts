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
    version: "0.1.0",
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
      chromiumFlags: { ...keepRunningInBackground },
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
