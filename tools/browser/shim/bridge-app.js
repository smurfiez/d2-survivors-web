// Browser implementation of the `d2app` bridge.
//
// Sync-shaped methods (saveCopy/saveCopies/graves/systemLocale) answer from
// the in-memory mirror created by createMirror() so the game can read a save
// synchronously.

const MAX_REPORT_BODY = 1_500_000;

/** True on Windows desktops, including touchscreens that misreport a coarse-only pointer. */
function isWindowsDesktop(target) {
  try {
    const nav = target?.navigator;
    const ua = String(nav?.userAgent ?? "");
    const platform = String(nav?.platform ?? "");
    const uaDataPlatform = String(nav?.userAgentData?.platform ?? "");
    return /Windows/i.test(ua) || /^Win/i.test(platform) || /^Windows/i.test(uaDataPlatform);
  } catch {
    return false;
  }
}

/** True when the only available pointer is coarse (a phone). */
export function isCoarseOnlyPointer(target) {
  if (isWindowsDesktop(target)) return false;
  try {
    const mm = target?.matchMedia;
    if (typeof mm !== "function") return false;
    const coarse = Boolean(mm.call(target, "(pointer: coarse)")?.matches);
    const fine = Boolean(mm.call(target, "(pointer: fine)")?.matches);
    return coarse && !fine;
  } catch {
    return false;
  }
}

/**
 * True on phones/tablets and in the Android shell: the Android bridge, a
 * mobile UA or mobile client hint, an iPad in desktop-site mode (MacIntel with
 * touch points), or a coarse-only pointer. Mirrors `isHandheldDevice` in sync.js
 * and `isHandheld` in src/game/device.ts.
 */
export function isHandheldTarget(target) {
  try {
    if (target?.__d2sAndroid) return true;
  } catch {
    // A restricted target cannot be read.
  }
  try {
    const nav = target?.navigator;
    const ua = String(nav?.userAgent ?? "");
    if (/Android|iPhone|iPad|iPod/i.test(ua)) return true;
    if (nav?.userAgentData?.mobile === true) return true;
    const platform = String(nav?.platform ?? "");
    if (platform === "MacIntel" && Number(nav?.maxTouchPoints ?? 0) > 1) return true;
  } catch {
    // A restricted target cannot be read.
  }
  return isCoarseOnlyPointer(target);
}

/** Background replay verification is disabled on mobile: phones/tablets and the Android shell. */
export function shouldDisableBackgroundReplays(target) {
  return isHandheldTarget(target);
}

export function installAppBridge(target, deps) {
  const { mirror, locale, fullscreen, online, replays, facts, report } = deps;

  function parseCopies() {
    try {
      const parsed = JSON.parse(mirror.get("saveCopies") ?? "[]");
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  // main.cjs SaveCopy.read(): copies()[0] ?? null.
  function saveCopy() {
    const current = mirror.get("saveCopy") ?? mirror.get("save");
    if (typeof current === "string") return current;
    return parseCopies()[0] ?? null;
  }

  // main.cjs SaveCopy.copies(): the last copy first, then the one before it.
  function saveCopies() {
    return parseCopies();
  }

  // main.cjs app:persist: hold the save text, then write it to disk (urgent
  // flushes now, otherwise the mirror's ~250 ms debounce applies). With no text
  // it only flushes what was already held.
  function persist(urgent, text) {
    const now = urgent === true;
    if (typeof text !== "string") {
      if (now) mirror.flush().catch(() => {});
      return;
    }
    const previous = mirror.get("saveCopy") ?? mirror.get("save");
    mirror.set("save", text, now);
    mirror.set("saveCopy", text, now);
    const copies = [text, ...parseCopies()];
    if (typeof previous === "string") copies.push(previous);
    const next = [...new Set(copies)].slice(0, 2);
    mirror.set("saveCopies", JSON.stringify(next), now);
  }

  // main.cjs app:graves: the record, or null.
  function graves() {
    return mirror.get("graves") ?? null;
  }

  // main.cjs app:keep-graves stores the record and answers true; the browser
  // mirror has no disk to be full, so a string is always kept.
  function keepGraves(text) {
    if (typeof text !== "string") return false;
    mirror.set("graves", text, true);
    return true;
  }

  // main.cjs app:font: the kept player font ({name, bytes}) or null.
  async function font() {
    return mirror.get("font") ?? null;
  }

  // main.cjs app:font-failed drops the font and warns; the browser bridge keeps
  // the no-op behavior from the design (no native dialog / restart flow).
  function fontFailed() {}

  // main.cjs app:system-locale: app.getSystemLocale() || null.
  function systemLocale() {
    const value = locale();
    return value || null;
  }

  // main.cjs app:full-screen (invoke -> Promise<boolean>).
  function fullScreen() {
    return Promise.resolve(fullscreen.is());
  }

  // main.cjs app:set-full-screen (invoke -> Promise<void>).
  function setFullScreen(on) {
    return Promise.resolve(fullscreen.set(on === true));
  }

  // main.cjs app:full-screen event: listener(on === true).
  function onFullScreen(listener) {
    fullscreen.on((on) => {
      if (typeof listener === "function") listener(on === true);
    });
  }

  // main.cjs app:online returns { status, body } (body is a JSON string or null).
  function onlineCall(base, build, method, path, body) {
    return online.request(base, build, method, path, body);
  }

  // main.cjs app:online-sign-in answers { status, body } (or the delegated
  // sign-in result); the browser shim opens the sign-in page and resolves on
  // return.
  function onlineSignIn(base, build, provider, lang) {
    return online.signIn(base, build, provider, lang);
  }

  // Preload callers call .catch() on this, so always return a Promise.
  function onlineSignInCancel() {
    return Promise.resolve(online.cancel());
  }

  // main.cjs app:replays normalizes the state before handing it on. Replay
  // checking stays on for desktop browsers (ignoring a stale disabled state
  // from localStorage or the former Help toggle), but phones and the Android
  // shell disable background verification to save battery.
  function setReplayState(state) {
    if (!state || typeof state !== "object") return;
    replays({
      on: !shouldDisableBackgroundReplays(target),
      free: state.free === true,
      server: typeof state.server === "string" ? state.server : null,
      build: typeof state.build === "string" ? state.build : "",
      frameP95:
        typeof state.frameP95 === "number" && Number.isFinite(state.frameP95)
          ? state.frameP95
          : null,
    });
  }

  function quit() {
    target.close();
  }

  function reextract() {
    target.location.assign("/setup");
  }

  // main.cjs app:facts returns the diagnostics object (platform "web").
  async function appFacts() {
    return facts();
  }

  // main.cjs app:report answers { status, error } and rejects bodies over the
  // 1.5 MB cap with 413/too_large; in the browser it logs locally via deps.
  async function appReport(body) {
    if (typeof body !== "string" || body.length > MAX_REPORT_BODY) {
      return { status: 413, error: "too_large" };
    }
    const result = await report(body);
    if (result && typeof result === "object") return result;
    return { status: 200, error: null };
  }

  target.d2app = {
    saveCopy,
    saveCopies,
    persist,
    graves,
    keepGraves,
    font,
    fontFailed,
    systemLocale,
    fullScreen,
    setFullScreen,
    onFullScreen,
    online: onlineCall,
    onlineSignIn,
    onlineSignInCancel,
    replays: setReplayState,
    quit,
    reextract,
    facts: appFacts,
    report: appReport,
  };
}
