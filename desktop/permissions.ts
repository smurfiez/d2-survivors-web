// Which pages the app grants a permission to (HOR-9113, the injection audit of 4 Dec): Electron grants every request
// and check by default (the microphone, the camera, notifications, the clipboard...) to any page in any window. Only the
// app's own pages ask for anything, and they keep all they had; a page from anywhere else (the server's Turnstile page,
// Cloudflare's script, or a page an XSS could bring in) gets none. Runs in the main process, apart from Electron for tests.

const ours = (url: string) => url.startsWith('app://');

/**
 * Whether a permission is granted: `page`, the URL of the window's page asking (empty or absent where Electron gives
 * none: a check from no window); `asker`, the frame's URL or origin that asks. Every one given must be the app's own.
 */
export function permissionAllowed(page: string | null | undefined, asker: string | null | undefined): boolean {
  const given = [page, asker].filter((url): url is string => !!url);
  return given.length > 0 && given.every(ours);
}
