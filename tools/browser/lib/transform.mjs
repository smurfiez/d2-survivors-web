// Build/serve-time transforms of the source-built site pages. The fork's game,
// landing, wiki and setup features live in TypeScript source; only page-level
// wiring (boot shim, runtime config, setup CSP/sync link) remains here. Each
// transform throws when its anchor is missing so a page change fails loudly.
import { hardenSetupCsp } from "./csp.mjs";

const GAME_SCRIPT_RE = /<script type="module" crossorigin src="(\.\.\/assets\/game-[A-Za-z0-9_-]+\.js)"><\/script>/g;
export const BOOT_TAG = '<script type="module" src="/boot.js"></script>';
const SETUP_SCRIPT_TAGS = [
  '<script type="module" src="setup.js"></script>',
  '<script type="module" src="/setup/setup.js"></script>',
];
const SETUP_BOOTSTRAP_TAG =
  '<script type="module">import { initSetup } from "/shim/index.js?v=3"; await initSetup();</script>\n    ';
export const SETUP_SYNC_LINK =
  '<p id="d2s-sync-link" style="margin: calc(10 * var(--u, 1px)) 0 0; font-size: calc(12 * var(--u, 1px));">' +
  '<a href="/shim/sync.html" style="color: var(--gold, #d9b867);">Send/receive files from another device</a>' +
  "</p>\n    ";

// The stock game HUD is in the HTML before the JS modules load, and its
// visibility rule lives in the game's CSS which is fetched by the JS graph.
// Until that CSS arrives, a hard refresh paints the bare HUD (0:00, red orb)
// over the black stage. Hide it from first paint while body.no-run is set; the
// game removes no-run only once a run/camp is ready. Keep html/body black so
// the pre-CSS frame is black rather than white.
const BOOT_HIDE_STYLE =
  "<style>body.no-run #hud, body.no-run #ctrlpnl, body.no-run #touch { visibility: hidden; } " +
  "html, body { background: #000; }</style>";
const NO_RUN_BODY_RE = /<body\b[^>]*\bclass=(["'])[^"']*\bno-run\b[^"']*\1/i;

function jsString(value) {
  return JSON.stringify(String(value ?? "")).replace(/</g, "\\u003c");
}

/**
 * Replace the game module script tag with boot.js, carrying the module path
 * in window.__d2GameModule.
 * @param {string} html
 * @returns {string}
 */
export function transformPlayHtml(html) {
  const matches = html.match(GAME_SCRIPT_RE) ?? [];
  if (matches.length !== 1) {
    throw new Error("transformPlayHtml: game script tag not found - game build changed");
  }
  if (!NO_RUN_BODY_RE.test(html)) {
    throw new Error("transformPlayHtml: no-run body not found - game build changed");
  }
  return html.replace(GAME_SCRIPT_RE, (_, rel) => {
    const assetPath = rel.replace(/^\.\.\//, "/");
    return (
      `${BOOT_HIDE_STYLE}\n    ` +
      `<script>window.__d2GameModule = ${JSON.stringify(assetPath)};</script>\n    ${BOOT_TAG}`
    );
  });
}

/**
 * Inject window.__d2Build before the boot script tag.
 * @param {string} html
 * @param {string} build
 * @returns {string}
 */
export function injectBuild(html, build) {
  const idx = html.indexOf(BOOT_TAG);
  if (idx === -1) {
    throw new Error("injectBuild: boot script tag not found - game build changed");
  }
  const value = String(build).replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/</g, "\\u003c");
  const tag = `<script>window.__d2Build = "${value}";</script>\n    `;
  return html.slice(0, idx) + tag + html.slice(idx);
}

/**
 * Runtime config script tag: API base, signaling URL and optional build/kit.
 * @param {string} apiBase
 * @param {string} signalUrl
 * @param {string|null} [build]
 * @param {string|null} [kitId]
 * @returns {string}
 */
export function runtimeConfigTag(apiBase, signalUrl, build = null, kitId = null) {
  const buildPart = build ? ` window.__d2Build = ${jsString(build)};` : "";
  const kitPart = kitId ? ` window.__d2KitId = ${jsString(kitId)};` : "";
  return `<script>window.__d2ApiBase = ${jsString(apiBase)}; window.__d2SignalUrl = ${jsString(signalUrl)};${buildPart}${kitPart}</script>\n    `;
}

/**
 * Inject the runtime config tag before boot.js / the setup bundle / </head>.
 * @param {string} html
 * @param {string} apiBase
 * @param {string} signalUrl
 * @param {string|null} [build]
 * @param {string|null} [kitId]
 * @returns {string}
 */
export function injectRuntimeConfig(html, apiBase, signalUrl, build = null, kitId = null) {
  const tag = runtimeConfigTag(apiBase, signalUrl, build, kitId);
  let idx = html.indexOf(BOOT_TAG);
  if (idx === -1) {
    for (const setupTag of SETUP_SCRIPT_TAGS) {
      const found = html.indexOf(setupTag);
      if (found !== -1) {
        idx = found;
        break;
      }
    }
  }
  if (idx === -1) idx = html.indexOf("</head>");
  if (idx === -1) {
    throw new Error("runtime config anchor not found in HTML");
  }
  return html.slice(0, idx) + tag + html.slice(idx);
}

/**
 * Add an anchor to the sync page inside the setup card. The setup CSS pins
 * .stage to the viewport, so the link must live inside <main> (before the
 * legal footer) to be visible; appending to <body> would hide it behind it.
 * @param {string} html
 * @returns {string}
 */
export function injectSyncLink(html) {
  if (html.includes('href="/shim/sync.html"')) return html;
  for (const marker of ['<p class="legal"', "</main>", "</body>"]) {
    const idx = html.indexOf(marker);
    if (idx !== -1) return html.slice(0, idx) + SETUP_SYNC_LINK + html.slice(idx);
  }
  return html + SETUP_SYNC_LINK;
}

/**
 * Setup page: keep its assets under /setup/* so they are served by the setup
 * route with the isolation headers, harden its CSP for the injected inline
 * config/bootstrap/sync link and API origin, inject runtime config and the
 * sync link, and install window.d2desktop before the setup bundle runs.
 * @param {string} html
 * @param {{apiBase?: string, signalUrl?: string, build?: string|null, kitId?: string|null}} [options]
 * @returns {string}
 */
export function transformSetupHtml(html, options = {}) {
  const { apiBase = "", signalUrl = "", build = null, kitId = null } = options;
  if (!/(<meta\s+http-equiv="Content-Security-Policy"\s+content=")([^"]*)(")/i.test(html)) {
    throw new Error("build-web: setup CSP meta tag not found - setup build changed");
  }
  let out = html.replace(
    /(<(?:link|script|img)\b[^>]*?\b(?:href|src)=")(?!\/|https?:|data:|#|\?)([^"]*)(")/gi,
    (_, pre, rel, post) => `${pre}/setup/${rel}${post}`,
  );
  out = out.replace(
    /(<meta\s+http-equiv="Content-Security-Policy"\s+content=")([^"]*)(")/i,
    (match, pre, policy, post) => `${pre}${hardenSetupCsp(policy, { apiBase })}${post}`,
  );
  if (!SETUP_SCRIPT_TAGS.some((tag) => out.includes(tag))) {
    throw new Error("build-web: setup script tag not found - setup build changed");
  }
  out = injectRuntimeConfig(out, apiBase, signalUrl, build, kitId);
  out = injectSyncLink(out);
  let idx = -1;
  for (const setupTag of SETUP_SCRIPT_TAGS) {
    const found = out.indexOf(setupTag);
    if (found !== -1) {
      idx = found;
      break;
    }
  }
  if (idx === -1) {
    throw new Error("build-web: setup script tag not found - setup build changed");
  }
  return out.slice(0, idx) + SETUP_BOOTSTRAP_TAG + out.slice(idx);
}

/**
 * True when `source` still resolves a setup.html URL against document.baseURI.
 * Used by build-web and serve to fail loudly if a game asset was not fixed in
 * source.
 * @param {string} source
 * @returns {boolean}
 */
export function hasRelativeSetupLink(source) {
  const text = String(source ?? "");
  let idx = text.indexOf("document.baseURI");
  while (idx !== -1) {
    const start = text.lastIndexOf("new URL(", idx);
    if (start !== -1) {
      const between = text.slice(start, idx);
      if (!between.includes(");") && between.includes("setup.html")) return true;
    }
    idx = text.indexOf("document.baseURI", idx + 1);
  }
  return false;
}
