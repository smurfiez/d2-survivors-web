// Setup page Content-Security-Policy hardening shared by serve.mjs and
// build-web.mjs. The setup page gets injected inline scripts (runtime config +
// initSetup bootstrap), an injected inline-styled sync link and the dynamic
// shim/touch.css stylesheet link; keep all of those allowed while failing
// loudly if an existing script-src cannot permit injected inline code.
export function hardenSetupCsp(policy, { apiBase = "" } = {}) {
  const raw = String(policy ?? "").trim();
  const parts = raw
    ? raw
        .split(";")
        .map((part) => part.trim())
        .filter(Boolean)
    : [];
  const directives = parts.map((part) => {
    const tokens = part.split(/\s+/).filter(Boolean);
    return { name: tokens[0].toLowerCase(), tokens };
  });
  const find = (name) => directives.find((directive) => directive.name === name);
  const hasToken = (directive, value) =>
    directive.tokens.some((token) => token.toLowerCase() === value.toLowerCase());
  const addToken = (directive, value) => {
    if (!hasToken(directive, value)) directive.tokens.push(value);
  };

  let scriptSrc = find("script-src");
  if (!scriptSrc) {
    directives.push({
      name: "script-src",
      tokens: ["script-src", "'self'", "'unsafe-inline'"],
    });
  } else {
    if (
      scriptSrc.tokens.some((token) => /^'(?:nonce|sha256|sha384|sha512)-/i.test(token))
    ) {
      throw new Error(
        "hardenSetupCsp: setup script-src uses nonce/hash sources; cannot allow injected inline scripts with 'unsafe-inline'",
      );
    }
    addToken(scriptSrc, "'unsafe-inline'");
  }

  let styleSrc = find("style-src");
  if (!styleSrc) {
    directives.push({
      name: "style-src",
      tokens: ["style-src", "'self'", "'unsafe-inline'"],
    });
  } else {
    // Same-origin /shim/touch.css + the injected sync link's inline style.
    addToken(styleSrc, "'self'");
    addToken(styleSrc, "'unsafe-inline'");
  }

  let imgSrc = find("img-src");
  if (!imgSrc) {
    directives.push({
      name: "img-src",
      tokens: ["img-src", "'self'", "data:", "blob:"],
    });
  } else {
    addToken(imgSrc, "'self'");
    addToken(imgSrc, "data:");
    addToken(imgSrc, "blob:");
  }

  if (apiBase) {
    let origins = [];
    try {
      const url = new URL(apiBase);
      origins = [url.origin];
      const wsProtocol =
        url.protocol === "https:" ? "wss:" : url.protocol === "http:" ? "ws:" : null;
      if (wsProtocol) origins.push(`${wsProtocol}//${url.host}`);
    } catch {
      // Invalid --api-base: no extra connect-src.
    }
    if (origins.length) {
      let connectSrc = find("connect-src");
      if (!connectSrc) {
        directives.push({
          name: "connect-src",
          tokens: ["connect-src", "'self'", ...origins],
        });
      } else {
        for (const origin of origins) addToken(connectSrc, origin);
      }
    }
  }

  return directives.map((directive) => directive.tokens.join(" ")).join("; ");
}

export const DEFAULT_GAME_API_BASE = "https://d2s-api.smurfiez.com";
const TURNSTILE_ORIGIN = "https://challenges.cloudflare.com";

function apiOrigins(apiBase) {
  const raw =
    typeof apiBase === "string" && apiBase.trim() ? apiBase.trim() : DEFAULT_GAME_API_BASE;
  let url;
  try {
    url = new URL(raw);
  } catch {
    url = new URL(DEFAULT_GAME_API_BASE);
  }
  const wsProtocol =
    url.protocol === "https:" ? "wss:" : url.protocol === "http:" ? "ws:" : url.protocol;
  return { http: url.origin, ws: `${wsProtocol}//${url.host}` };
}

/**
 * Content-Security-Policy for the built game pages (/play/*, /shim/*,
 * /leaderboards/*). Must stay in parity with deploy/pages/_headers so the dev
 * server and deployed Pages site enforce the same policy.
 */
export function gameCsp({ apiBase } = {}) {
  const { http, ws } = apiOrigins(apiBase);
  return [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline' 'unsafe-eval' blob: ${TURNSTILE_ORIGIN}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    `connect-src 'self' ${http} ${ws} ${TURNSTILE_ORIGIN}`,
    "worker-src 'self' blob:",
    `frame-src ${TURNSTILE_ORIGIN}`,
    "object-src 'none'",
    "base-uri 'self'",
  ].join("; ");
}
