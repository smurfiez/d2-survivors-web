/**
 * The page's platform family (HOR-8091): the browser engine and the kind of device, as `engine/device`, which an online
 * run's act header carries (inputLog.ts ActHeader `platform`, Game.ts beginActLog) so the server can count runs proven
 * and refused by engine (online/src/engines.ts). Some honest runs part from their replays on real phones and never on
 * our own pages (HOR-8019): the replay runs on V8, an iPhone's page on JavaScriptCore. A coarse family alone, read from
 * the user agent: never the user agent itself, a version, a model or a system. The owner's to read, never shown to
 * players. An `ios` or `android` page is another app's copy of the game to the server, as we ship no phone version (HOR-9404,
 * online/src/integrity.ts `phoneCopy`): serve a phone again, and that check goes first.
 *
 * - engine: `webkit` (every browser on iOS and iPadOS, as Apple has them all run on it, and Safari), `blink` (Chrome,
 *   Edge, Samsung Internet, Opera, the Electrobun shell), `gecko` (Firefox off iOS), `other`.
 * - device: `ios` (an iPadOS page asking for the desktop site says it's a Mac: its touch points tell it apart),
 *   `android`, `desktop` (the rest).
 */
export type PlatformFamily = `${'webkit' | 'blink' | 'gecko' | 'other'}/${'ios' | 'android' | 'desktop'}`;

/** The closed set the admin console shows: desktop app, web browser, mobile browser or Android APK. */
export type ClientPlatform = 'desktop' | 'web' | 'mobile' | 'apk';

/**
 * This page's client platform for X-D2S-Client. Safe to call in Node/tests.
 * Order matters: the Android shell exposes __d2sAndroid; Electrobun sets
 * __d2sElectrobunShell / sign-in or replay bridges; everything else uses the
 * platform family (mobile) or is a desktop browser.
 */
export function clientPlatform(scope: any = globalThis): ClientPlatform {
  try {
    if (scope && scope.__d2sAndroid) return 'apk';
  } catch {
    // ignore
  }
  try {
    const loc = scope?.location;
    const policy = typeof loc?.protocol === 'string' ? loc.protocol : '';
    if (
      policy === 'app:' ||
      scope?.__d2sElectrobunShell === true ||
      typeof scope?.__d2sElectrobunSignIn === 'function' ||
      Boolean(scope?.__d2sElectrobunReplay)
    ) {
      return 'desktop';
    }
  } catch {
    // ignore
  }
  const nav = scope?.navigator;
  const ua = typeof nav?.userAgent === 'string' ? nav.userAgent : '';
  if (/D2SurvivorsAndroid/i.test(ua)) return 'apk';
  const touch = typeof nav?.maxTouchPoints === 'number' ? nav.maxTouchPoints : 0;
  const family = platformFamily(ua, touch);
  if (family.endsWith('/ios') || family.endsWith('/android')) return 'mobile';
  // Windows touchscreen desktops can report a coarse-only pointer even with a
  // mouse/trackpad; a Windows browser is desktop web whatever the media query says.
  const nativePlatform = String(nav?.platform ?? '');
  if (/Windows/i.test(ua) || /^Win/i.test(nativePlatform)) return 'web';
  try {
    const mm = scope?.matchMedia;
    if (
      typeof mm === 'function' &&
      mm.call(scope, '(pointer: coarse)')?.matches &&
      !mm.call(scope, '(pointer: fine)')?.matches
    ) {
      return 'mobile';
    }
  } catch {
    // ignore
  }
  return 'web';
}

/** `ua` (navigator.userAgent) and `touchPoints` (navigator.maxTouchPoints) as a family. */
export function platformFamily(ua: string, touchPoints: number): PlatformFamily {
  const ios = /\b(iPhone|iPad|iPod)\b/.test(ua) || (/\bMacintosh\b/.test(ua) && touchPoints > 1);
  const device = ios ? 'ios' : /\bAndroid\b/.test(ua) ? 'android' : 'desktop';
  if (ios) return `webkit/${device}`;
  const engine = /\bFirefox\//.test(ua) ? 'gecko' : /\b(Chrome|Chromium)\//.test(ua) ? 'blink' : /\bAppleWebKit\//.test(ua) && /\bSafari\//.test(ua) ? 'webkit' : 'other';
  return `${engine}/${device}`;
}

/** This page's family; `other/desktop` where there's no browser to ask (Node, a test). */
export function pagePlatform(): PlatformFamily {
  const nav = (globalThis as { navigator?: { userAgent?: unknown; maxTouchPoints?: unknown } }).navigator;
  return platformFamily(typeof nav?.userAgent === 'string' ? nav.userAgent : '', typeof nav?.maxTouchPoints === 'number' ? nav.maxTouchPoints : 0);
}
