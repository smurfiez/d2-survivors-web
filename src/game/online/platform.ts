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
 *   Edge, Samsung Internet, Opera, the desktop app's Electron), `gecko` (Firefox off iOS), `other`.
 * - device: `ios` (an iPadOS page asking for the desktop site says it's a Mac: its touch points tell it apart),
 *   `android`, `electron` (the desktop app), `desktop` (the rest).
 */
export type PlatformFamily = `${'webkit' | 'blink' | 'gecko' | 'other'}/${'ios' | 'android' | 'electron' | 'desktop'}`;

/** `ua` (navigator.userAgent) and `touchPoints` (navigator.maxTouchPoints) as a family. */
export function platformFamily(ua: string, touchPoints: number): PlatformFamily {
  // The desktop app first: a Mac's says Macintosh, and one with a touch screen would read as an iPad (HOR-9404).
  if (/\bElectron\//.test(ua)) return 'blink/electron';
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
