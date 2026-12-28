// The Electrobun shell loads the deployed browser port. Releases carry no game
// or Diablo II files: extraction data stays in this app's persistent webview
// profile (OPFS) on the player's machine, as in the browser build.
export const DEFAULT_GAME_URL = "https://d2s.smurfiez.com/play/";

// Origins the game's own sign-in flow navigates the main view through:
// the private server's /auth start + callback and the two OAuth providers the
// sign-in screen offers.
export const AUTH_ORIGINS = [
  "https://d2s-api.smurfiez.com/",
  "https://accounts.google.com/",
  "https://discord.com/",
] as const;

function assertWebUrl(raw: string, label: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error(`${label} is not a valid URL: ${raw}`);
  }
  if (!["https:", "http:"].includes(url.protocol)) {
    throw new Error(`${label} must use http or https: ${raw}`);
  }
  if (url.username || url.password) {
    throw new Error(`${label} must not contain credentials`);
  }
  if (/[*?{}\\]/.test(url.hostname)) {
    throw new Error(`${label} must not contain wildcard host characters`);
  }
  return url;
}

export function resolveGameUrl(env: Record<string, string | undefined> = process.env): string {
  const raw = env["D2S_GAME_URL"]?.trim();
  if (!raw) return DEFAULT_GAME_URL;
  return assertWebUrl(raw, "D2S_GAME_URL").href;
}

// Rules are evaluated in order: deny every navigation, then allow the game
// origin and the sign-in origins. Subresource requests (API calls, Turnstile,
// WebSocket, WebRTC signaling) are not top-level navigations and stay unaffected.
export function navigationRulesFor(
  gameUrl: string,
  extraOrigins: readonly string[] = AUTH_ORIGINS,
): string[] {
  const origins = [gameUrl, ...extraOrigins].map((value) => assertWebUrl(value, "origin").origin);
  return ["^*", ...new Set(origins.map((origin) => `${origin}/*`))];
}

// Native new-window-open events carry either a JSON string or an already
// parsed object (Electrobun parses it in the main-process event bridge).
export function parseExternalUrl(detail: unknown): string | null {
  let candidate: unknown = detail;
  if (typeof candidate === "string") {
    try {
      candidate = JSON.parse(candidate);
    } catch {
      candidate = detail;
    }
  }
  if (candidate && typeof candidate === "object" && "url" in candidate) {
    candidate = (candidate as { url?: unknown }).url;
  }
  if (typeof candidate !== "string") return null;
  try {
    const url = new URL(candidate);
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : null;
  } catch {
    return null;
  }
}
