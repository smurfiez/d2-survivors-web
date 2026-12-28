// Pure helpers for the Electrobun external-browser sign-in bridge.
//
// CEF has no platform authenticator, so Google/Apple passkeys cannot run inside
// the app window. The main process opens the system browser to the server's
// /auth/<provider>/start flow with a desktop loopback target, waits for the
// one-time code on 127.0.0.1, and hands it back to the page.

export type SignInRequest = {
  base: string;
  provider: string;
  challenge: string;
};

export type SignInResult = { code: string } | { error: string };

const PROVIDER_RE = /^[a-z][a-z0-9-]{0,32}$/;
const CHALLENGE_RE = /^[A-Za-z0-9_-]{16,128}$/;
const CODE_RE = /^[A-Za-z0-9_-]{43}$/;
const ERROR_RE = /^[a-z_]{1,20}$/;

export function validateSignInRequest(raw: unknown): SignInRequest | null {
  if (!raw || typeof raw !== "object") return null;
  const request = raw as Record<string, unknown>;
  const baseRaw = request["base"];
  const provider = request["provider"];
  const challenge = request["challenge"];
  if (
    typeof baseRaw !== "string" ||
    typeof provider !== "string" ||
    typeof challenge !== "string"
  ) {
    return null;
  }
  if (!PROVIDER_RE.test(provider) || !CHALLENGE_RE.test(challenge)) return null;
  let url: URL;
  try {
    url = new URL(baseRaw);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  if (url.username || url.password) return null;
  const base = `${url.origin}${url.pathname.replace(/\/+$/, "")}`;
  return { base, provider, challenge };
}

export function buildDesktopStartUrl(request: SignInRequest, port: number): string {
  const params = new URLSearchParams({
    to: `desktop:${port}`,
    app: request.challenge,
  });
  return `${request.base}/auth/${encodeURIComponent(request.provider)}/start?${params.toString()}`;
}

export function parseLoopbackCallback(search: string | URLSearchParams): SignInResult {
  const params = typeof search === "string" ? new URLSearchParams(search) : search;
  const code = params.get("code");
  if (code && CODE_RE.test(code)) return { code };
  const error = params.get("error");
  if (error && ERROR_RE.test(error)) return { error };
  return { error: "failed" };
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function callbackHtml(result: SignInResult): string {
  const ok = "code" in result;
  const title = ok ? "Signed in" : "Sign-in failed";
  const message = ok
    ? "You can close this tab and return to D2 Survivors."
    : "Return to D2 Survivors and try again.";
  const detail = ok ? "" : `<p>${escapeHtml(result.error)}</p>`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title} — D2 Survivors</title>
<style>
  body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #0b0a08; color: #e8dfc2; font-family: system-ui, sans-serif; }
  main { max-width: 420px; padding: 28px; text-align: center; }
  h1 { color: ${ok ? "#f0d895" : "#ffd0d0"}; font-size: 22px; }
  p { color: #a99a78; }
</style>
</head>
<body><main><h1>${title}</h1><p>${message}</p>${detail}</main></body>
</html>
`;
}
