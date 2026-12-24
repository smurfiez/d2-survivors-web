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

  if (apiBase) {
    let origin = null;
    try {
      origin = new URL(apiBase).origin;
    } catch {
      // Invalid --api-base: no extra connect-src.
    }
    if (origin) {
      let connectSrc = find("connect-src");
      if (!connectSrc) {
        directives.push({
          name: "connect-src",
          tokens: ["connect-src", "'self'", origin],
        });
      } else if (!connectSrc.tokens.includes(origin)) {
        connectSrc.tokens.push(origin);
      }
    }
  }

  return directives.map((directive) => directive.tokens.join(" ")).join("; ");
}
