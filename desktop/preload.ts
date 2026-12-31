// Gives the setup screen its calls into the main process. The game page runs as it does on the website, with two
// additions: the updater's (desktop/updates.ts), for the status line in the corner, the main menu's update notice and
// the Options' UPDATES line; and what the main process knows for COPY DIAGNOSTICS (HOR-466).
import { contextBridge, ipcRenderer } from 'electron';
import type { AppApi, DesktopApi, Progress, UpdateApi, UpdateStatus } from '../src/setup/types.ts';

// The beta app's (HOR-8709, identity.ts): defined by desktop/build.ts for the main process and this preload.
declare const __D2S_BETA__: boolean | undefined;
const beta = typeof __D2S_BETA__ !== 'undefined' && __D2S_BETA__ === true;

if (location.host === 'setup') {
  const api: DesktopApi = {
    state: () => ipcRenderer.invoke('setup:state'),
    pickFolder: () => ipcRenderer.invoke('setup:pick-folder'),
    prepare: (dir) => ipcRenderer.invoke('setup:prepare', dir),
    extract: (dir) => ipcRenderer.invoke('setup:extract', dir),
    cancel: () => ipcRenderer.invoke('setup:cancel'),
    play: () => ipcRenderer.invoke('setup:play'),
    onProgress: (listener) => void ipcRenderer.on('setup:progress', (_event, progress: Progress) => listener(progress)),
    // SEND REPORT on a failed extraction (HOR-1569): the game's REPORT's way out.
    report: (body) => ipcRenderer.invoke('app:report', body),
  };
  contextBridge.exposeInMainWorld('d2desktop', api);
}

if (location.host === 'game') {
  const api: UpdateApi = {
    state: () => ipcRenderer.invoke('update:state'),
    setCheck: (on) => ipcRenderer.invoke('update:set-check', on),
    restart: () => ipcRenderer.invoke('update:restart'),
    onStatus: (listener) => void ipcRenderer.on('update:status', (_event, status: UpdateStatus) => listener(status)),
  };
  contextBridge.exposeInMainWorld('d2update', api);
  // What the main process knows, for COPY DIAGNOSTICS (main.ts desktopFacts, HOR-466), REPORT's way out (HOR-510),
  // the main menu's EXIT, which quits the app (HOR-526), and the save's way to disk (HOR-529, main.ts persist): a
  // message, as the game doesn't wait on it, with the save for its copy outside Chromium (HOR-2418).
  const facts: AppApi = {
    facts: () => ipcRenderer.invoke('app:facts'),
    report: (body) => ipcRenderer.invoke('app:report', body),
    // PLAY ONLINE's calls (HOR-7088, online.ts), the bearer token kept by the main process alone.
    online: (base, build, method, path, body) => ipcRenderer.invoke('app:online', base, build, method, path, body),
    // SIGN IN WITH GOOGLE or DISCORD (HOR-7092): the system browser, then the token kept by the main process alone.
    onlineSignIn: (base, build, provider, lang) => ipcRenderer.invoke('app:online-sign-in', base, build, provider, lang),
    onlineSignInCancel: () => ipcRenderer.invoke('app:online-sign-in-cancel'),
    // The beta app alone (HOR-8709, betaPack.ts): its extraction's sim pack, sent by the main process.
    ...(beta && { betaPack: (base: string, build: string, data: string) => ipcRenderer.invoke('app:beta-pack', base, build, data) }),
    quit: () => ipcRenderer.invoke('app:quit'),
    // RE-EXTRACT on an online refusal of the game files (HOR-8373): the menu's Re-extract game files.
    reextract: () => ipcRenderer.invoke('app:reextract'),
    persist: (urgent, text) => ipcRenderer.send('app:persist', urgent === true, typeof text === 'string' ? text : undefined),
    // The save's copy outside Chromium (HOR-2418, desktop/saveCopy.ts), read as the game loads its save: it waits.
    saveCopy: () => ipcRenderer.sendSync('app:save-copy') as string | null,
    // Both copies, the last first (HOR-7269): the game plays one with progress over a fresh last copy.
    saveCopies: () => ipcRenderer.sendSync('app:save-copies') as string[],
    // The player's own font, from File > Font (HOR-9234, playerFont.ts): read as the game loads its fonts.
    font: () => ipcRenderer.invoke('app:font'),
    fontFailed: () => ipcRenderer.send('app:font-failed'),
    // The computer's regional format (HOR-9160, src/game/numberText.ts): a number's decimal and thousands marks.
    systemLocale: () => ipcRenderer.sendSync('app:system-locale') as string | null,
    // Hardcore's graves outside Chromium (HOR-3539, desktop/graves.ts): read as its save loads, and written before the
    // page goes on, so a death's grave is on disk before her save is written.
    graves: () => ipcRenderer.sendSync('app:graves') as string | null,
    keepGraves: (text) => ipcRenderer.sendSync('app:keep-graves', typeof text === 'string' ? text : '') === true,
    // VIDEO OPTIONS' FULL SCREEN (HOR-4486): the window's, which F11 and the View menu change too.
    fullScreen: () => ipcRenderer.invoke('app:full-screen'),
    setFullScreen: (on) => ipcRenderer.invoke('app:set-full-screen', on === true),
    onFullScreen: (listener) => void ipcRenderer.on('app:full-screen', (_event, on: boolean) => listener(on === true)),
    // HELP CHECK RUNS (HOR-8447, replays.ts): whether the line is on and the page at rest, for the background replays.
    replays: (state) => ipcRenderer.send('app:replays', state),
  };
  contextBridge.exposeInMainWorld('d2app', facts);
}
