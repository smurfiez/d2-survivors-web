import type { ApplicationMenuItemConfig } from "electrobun/main";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import {
  AUTH_ORIGINS,
  navigationRulesFor,
  parseExternalUrl,
  resolveGameUrl,
} from "../shared/game";
import { createAuthBridge } from "./auth";
import { createGpuFallback } from "./gpu-fallback.ts";
import { createPickerBridge } from "./picker";
import { createReplayBridge, hardenProcessArgs, isProductionBuild } from "./replay-bridge.ts";
import { createShellUpdater } from "./updater.ts";

// Production builds refuse --remote-debugging-port and DevTools unless D2S_DEVTOOLS=1.
process.argv = hardenProcessArgs(process.argv);

const WINDOW_TITLE = "D2 Survivors";
const GAME_URL = resolveGameUrl();

async function main(): Promise<void> {
const { default: Electrobun, ApplicationMenu, BrowserWindow, BuildConfig, PATHS, Screen, Updater, Utils } = await import("electrobun/main");

// Application version for the GPU fallback state (Resources/version.json in
// packaged builds, "dev" under hutch electrobun dev).
function appVersion(): string {
  try {
    const parsed = JSON.parse(readFileSync(join(PATHS.RESOURCES_FOLDER, "version.json"), "utf8")) as { version?: unknown };
    return typeof parsed.version === "string" && parsed.version ? parsed.version : "dev";
  } catch {
    return "dev";
  }
}

const gpuFallback = createGpuFallback({
  platform: process.platform,
  version: appVersion(),
  statePath: join(Utils.paths.userData, "gpu-fallback.json"),
  argv: process.argv.slice(2),
  env: process.env,
  relaunch: (args) => Utils.relaunch(args),
  log: (line) => console.warn(`[gpu-fallback] ${line}`),
});
if (gpuFallback.startup()) {
  // The relaunch owns shutdown; keep the worker alive until the process exits.
  await new Promise<void>(() => {});
  return;
}

// The desktop build's 4:3 content window: 90% of the primary display height,
// clamped to 800x600 .. 1280x960.
function initialFrame(): { width: number; height: number } {
  const display = Screen.getPrimaryDisplay();
  const available = display.workArea?.height || display.bounds?.height || 960;
  const height = Math.max(600, Math.min(960, Math.round(available * 0.9)));
  return { width: Math.round((height * 4) / 3), height };
}

const mainWindow = new BrowserWindow({
  title: WINDOW_TITLE,
  url: GAME_URL,
  frame: initialFrame(),
  // CEF is bundled on every target so the no-background-throttle Chromium
  // flags in electrobun.config.ts apply consistently. The preload keeps
  // document visibility and rAF alive when Chromium hides the window.
  renderer: "cef",
  preload: "views://mainview/preload.js",
  // BrowserWindow takes the serialized JSON-array form of the rules.
  navigationRules: JSON.stringify(navigationRulesFor(GAME_URL, AUTH_ORIGINS)),
  // Remote content: no Electrobun RPC access from the page.
  sandbox: true,
});

// Native folder picker bridge: CEF on macOS cannot show Chromium's own file
// dialogs. The preload pages this bridge through host-message events and
// executeJavascript; listing/reading is confined to the folder the user picked.
const replyToPage = (script: string) => {
  mainWindow.webview.executeJavascript(script);
};
let replayForegroundActive = true;
// Replay verification runs natively on @d2s/replay/bun-pool worker threads through replay-bridge.
// frameGate returns true while foreground is active (throttle background replays) and false when blurred/backgrounded (run replays).
const replayBridge = createReplayBridge({ reply: replyToPage, frameGate: () => replayForegroundActive });
const pickerBridge = createPickerBridge(replyToPage);
// External-browser sign-in bridge: CEF has no platform authenticator, so the
// system browser runs OAuth/passkey sign-in and this process receives the
// loopback code.
const authBridge = createAuthBridge({
  reply: replyToPage,
  openExternal: (url) => Utils.openExternal(url),
});
const packaged = Boolean(BuildConfig?.getSync?.()?.isPackaged) || isProductionBuild();
const shellUpdater = createShellUpdater({
  updater: Updater,
  reply: replyToPage,
  showMessageBox: Utils.showMessageBox,
  windowTitle: WINDOW_TITLE,
  isPackaged: packaged,
});
shellUpdater.start();
Electrobun.events.on("host-message", (event: unknown) => {
  const detail = (event as { data?: { detail?: unknown } } | undefined)?.data?.detail;
  pickerBridge.handleMessage(detail);
  authBridge.handleMessage(detail);
  replayBridge.handleMessage(detail);
  shellUpdater.handleMessage(detail);
  gpuFallback.handleMessage(detail);
});

// The game opens the wiki, Discord and Ko-fi with window.open(..., "_blank").
// Open every popup request in the system browser; keep the game window on the
// game and its sign-in flow.
Electrobun.events.on("window-focus", () => { replayForegroundActive = true; });
Electrobun.events.on("window-blur", () => { replayForegroundActive = false; });
Electrobun.events.on("new-window-open", (event: unknown) => {
  const detail = (event as { data?: { detail?: unknown } } | undefined)?.data?.detail;
  const url = parseExternalUrl(detail);
  if (url) Utils.openExternal(url);
});

const editMenu: ApplicationMenuItemConfig = {
  label: "Edit",
  submenu: [
    { role: "undo" },
    { role: "redo" },
    { type: "separator" },
    { role: "cut" },
    { role: "copy" },
    { role: "paste" },
    { role: "selectAll" },
  ],
};

const viewMenu: ApplicationMenuItemConfig = {
  label: "View",
  submenu: [
    { label: "Reload", action: "reload", accelerator: "r" },
    { type: "separator" },
    { label: "Toggle Full Screen", action: "toggle-fullscreen" },
  ],
};

function applicationMenu(platform: NodeJS.Platform): ApplicationMenuItemConfig[] {
  if (platform === "darwin") {
    return [
      {
        label: WINDOW_TITLE,
        submenu: [
          { role: "about" },
          { type: "separator" },
          { label: "Check for Updates…", action: "check-for-updates" },
          { type: "separator" },
          { role: "hide" },
          { role: "hideOthers" },
          { role: "showAll" },
          { type: "separator" },
          { role: "quit" },
        ],
      },
      editMenu,
      viewMenu,
      {
        label: "Window",
        submenu: [
          { role: "minimize" },
          { role: "zoom" },
          { type: "separator" },
          { role: "close" },
        ],
      },
    ];
  }
  return [
    {
      label: "Game",
      submenu: [
        { label: "Check for Updates…", action: "check-for-updates" },
        { type: "separator" },
        { role: "close" },
        { role: "quit" },
      ],
    },
    editMenu,
    viewMenu,
  ];
}

// Application menus exist on macOS and Windows in Electrobun; Linux has none.
if (process.platform !== "linux") {
  ApplicationMenu.setApplicationMenu(applicationMenu(process.platform));
  ApplicationMenu.on("application-menu-clicked", (event: unknown) => {
    const action = (event as { data?: { action?: unknown } } | undefined)?.data?.action;
    if (action === "reload") {
      mainWindow.webview.loadURL(GAME_URL);
    } else if (action === "toggle-fullscreen") {
      mainWindow.setFullScreen(!mainWindow.isFullScreen());
    } else if (action === "check-for-updates") {
      void shellUpdater.check({ interactive: true });
    }
  });
}
}

void main().catch((error) => {
  console.error(error);
  process.exit(1);
});
