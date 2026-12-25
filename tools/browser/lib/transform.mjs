// Serve-time transforms of the shipped web bundle. Nothing is edited on disk;
// each transform throws when its anchor is missing so a game update fails loudly.

const STOCK_API = "https://api.d2survivors.lol";
const GAME_SCRIPT_RE = /<script type="module" crossorigin src="(\.\.\/assets\/game-[A-Za-z0-9_-]+\.js)"><\/script>/g;
const BOOT_TAG = '<script type="module" src="/boot.js"></script>';
// The stock game HUD is in the HTML before the JS modules load, and its
// visibility rule lives in screens-*.css which is fetched by the JS graph.
// Until that CSS arrives, a hard refresh paints the bare HUD (0:00, red orb)
// over the black stage. Hide it from first paint while body.no-run is set; the
// game removes no-run only once a run/camp is ready. Keep html/body black so
// the pre-CSS frame is black rather than white.
const BOOT_HIDE_STYLE =
  "<style>body.no-run #hud, body.no-run #ctrlpnl, body.no-run #touch { visibility: hidden; } " +
  "html, body { background: #000; }</style>";
const NO_RUN_BODY_RE = /<body\b[^>]*\bclass=(["'])[^"']*\bno-run\b[^"']*\1/i;

export const REQUIRED_GAME_PATCHES = Object.freeze([
  "play-on-mobile",
  "hide-help-check-runs",
  "setup-links",
  "mobile-nav",
]);

const SCREENS_ASSET_RE = /^screens-[A-Za-z0-9_-]+\.js$/;
const GAME_ASSET_RE = /^Game-[A-Za-z0-9_-]+\.js$/;
const SETUP_ASSET_RE = /^(?:screens|Game|game|plain|report)-[A-Za-z0-9_-]+\.js$/;

// The copied official home and leaderboard pages pick the stock API origin
// from the hostname; the built site instead takes window.__d2ApiBase (set by
// the runtime config tag, empty for same origin).
const SITE_API_ASSET_RE = /^(?:home|leaderboard)-[A-Za-z0-9_-]+\.js$/;
const SITE_API_RE =
  /globalThis\.location\?\.hostname==="d2survivors\.lol"\?"https:\/\/api\.d2survivors\.lol\/v1\/lb":`\$\{globalThis\.location\?\.origin\?\?""\}\/v1\/lb`/g;
const SITE_API_REPLACEMENT = '`${globalThis.__d2ApiBase || (globalThis.location?.origin ?? "")}/v1/lb`';

const PLAY_MENU_SOURCE =
  "(let\\s+[A-Za-z_$][\\w$]*\\s*=\\s*[A-Za-z_$][\\w$]*\\.online\\s*\\?\\s*\\[\\s*)" +
  "([A-Za-z_$][\\w$]*)\\(`PLAY ONLINE`,\\s*([A-Za-z_$][\\w$]*)\\.playOnline\\s*\\?\\?\\s*\\3\\.online\\),\\s*" +
  "\\2\\(`PLAY OFFLINE`,\\s*\\3\\.offline\\)(\\s*\\]\\s*:\\s*\\[\\s*)(\\2\\(`PLAY`,\\s*\\3\\.offline\\))(\\s*\\])";

const HELP_CHECK_RUNS_SOURCE =
  "\\.\\.\\.\\([A-Za-z_$][\\w$]*\\.replays\\s*\\?\\s*\\[\\s*\\{\\s*" +
  "label:\\s*`HELP CHECK RUNS`\\s*,\\s*toggle:\\s*`replays`\\s*,\\s*hint:\\s*[A-Za-z_$][\\w$]*\\s*" +
  "\\}\\s*\\]\\s*:\\s*\\[\\s*\\]\\s*\\),\\s*";

const HELP_CHECK_RUNS_LABEL_SOURCE =
  "[A-Za-z_$][\\w$]*\\.toggle\\s*===\\s*`replays`\\s*\\?\\s*" +
  "`HELP CHECK RUNS: \\$\\{[^{}]*?(?:`[^`]*`[^{}]*?)*\\}`\\s*:\\s*";

const SETUP_URL_SOURCE = "new URL\\(`(setup\\.html[\\s\\S]*?)`, document\\.baseURI\\)";

const OWN_FILES_SOURCE =
  "^([ \\t]*)ownFiles:\\s*\\(\\)\\s*=>\\s*lang_g\\(\\(\\)\\s*=>\\s*location\\.assign\\(" +
  "new URL\\(`\\/setup\\.html`, location\\.origin\\)\\)\\),";

function replaceExactlyOne(source, patternSource, flags, name, replacer) {
  const globalFlags = flags.includes("g") ? flags : `${flags}g`;
  const matches = [...source.matchAll(new RegExp(patternSource, globalFlags))];
  if (matches.length !== 1) {
    throw new Error(`${name}: anchor not found - game build changed`);
  }
  const match = matches[0];
  return source.slice(0, match.index) + replacer(...match) + source.slice(match.index + match[0].length);
}

/**
 * Add PLAY ON MOBILE under PLAY ONLINE/OFFLINE (and under PLAY when online is absent).
 * @param {string} source
 * @returns {string}
 */
export function addPlayOnMobileButton(source) {
  return replaceExactlyOne(source, PLAY_MENU_SOURCE, "", "addPlayOnMobileButton", (match, prefix, factory, nav, between, fallback, end) => {
    const mobile = `${factory}(\`PLAY ON MOBILE\`, ${nav}.mobile)`;
    return (
      `${prefix}${factory}(\`PLAY ONLINE\`, ${nav}.playOnline ?? ${nav}.online), ` +
      `${factory}(\`PLAY OFFLINE\`, ${nav}.offline), ${mobile}` +
      `${between}${fallback}, ${mobile}${end}`
    );
  });
}

/**
 * Remove the Help GAME OPTIONS "HELP CHECK RUNS" row spread (and its dead label).
 * @param {string} source
 * @returns {string}
 */
export function removeHelpCheckRuns(source) {
  let out = replaceExactlyOne(source, HELP_CHECK_RUNS_SOURCE, "", "removeHelpCheckRuns", () => "");
  const labelMatches = [...out.matchAll(new RegExp(HELP_CHECK_RUNS_LABEL_SOURCE, "g"))];
  if (labelMatches.length > 1) {
    throw new Error("removeHelpCheckRuns: anchor not found - game build changed");
  }
  if (labelMatches.length === 1) {
    const [match] = labelMatches;
    out = out.slice(0, match.index) + out.slice(match.index + match[0].length);
  }
  return out;
}

/**
 * Rewrite relative setup.html URLs to root-relative /setup.html on location.origin.
 * @param {string} source
 * @returns {string}
 */
export function fixSetupLinks(source) {
  const matches = [...source.matchAll(new RegExp(SETUP_URL_SOURCE, "g"))];
  if (matches.length === 0) {
    throw new Error("fixSetupLinks: anchor not found - game build changed");
  }
  return source.replace(new RegExp(SETUP_URL_SOURCE, "g"), (_, rel) => `new URL(\`/${rel}\`, location.origin)`);
}

/**
 * True when `source` still resolves a setup.html URL against document.baseURI.
 * Used by build-web and serve to fail loudly if an asset was not rewritten.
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

/**
 * Add nav.mobile after ownFiles (expects fixSetupLinks applied first).
 * @param {string} source
 * @returns {string}
 */
export function addMobileNav(source) {
  return replaceExactlyOne(source, OWN_FILES_SOURCE, "m", "addMobileNav", (match, indent) => {
    return (
      `${match}\n${indent}mobile: () => lang_g(() => location.assign(` +
      "new URL(`/shim/sync.html?mode=send&from=play`, location.origin))),"
    );
  });
}

/**
 * Apply the right game UI transforms for a /assets file name.
 * @param {string} fileName
 * @param {string} source
 * @returns {{source: string, applied: string[]}}
 */
export function transformGameAsset(fileName, source) {
  let out = source;
  const applied = [];
  if (SCREENS_ASSET_RE.test(fileName)) {
    out = addPlayOnMobileButton(out);
    applied.push("play-on-mobile");
    out = removeHelpCheckRuns(out);
    applied.push("hide-help-check-runs");
  }
  if (SETUP_ASSET_RE.test(fileName) && hasRelativeSetupLink(out)) {
    out = fixSetupLinks(out);
    applied.push("setup-links");
  }
  if (GAME_ASSET_RE.test(fileName)) {
    out = addMobileNav(out);
    applied.push("mobile-nav");
  }
  return { source: out, applied };
}

/**
 * Required patch names that have not been applied yet, in plan order.
 * @param {Iterable<string>|Set<string>} applied
 * @returns {string[]}
 */
export function missingGamePatches(applied) {
  const have = applied instanceof Set ? applied : new Set(applied ?? []);
  return REQUIRED_GAME_PATCHES.filter((name) => !have.has(name));
}

/**
 * Rewrite the copied site bundles' API base expression to use the runtime
 * config (window.__d2ApiBase; empty means same origin).
 * @param {string} fileName
 * @param {string} source
 * @returns {string}
 */
export function transformSiteAsset(fileName, source) {
  if (!SITE_API_ASSET_RE.test(fileName)) return source;
  const matches = [...source.matchAll(SITE_API_RE)];
  if (matches.length !== 1) {
    throw new Error(`transformSiteAsset: ${fileName} API anchor not found - site asset changed`);
  }
  return source.replace(SITE_API_RE, () => SITE_API_REPLACEMENT);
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
 * Rewrite the compiled stock API constant to `base`.
 * @param {string} source
 * @param {string} base
 * @returns {string}
 */
export function rewriteApiBase(source, base) {
  const target = base.replace(/\/+$/, "");
  const count = source.split(STOCK_API).length - 1;
  if (count === 0 && target !== STOCK_API) {
    throw new Error("rewriteApiBase: API constant not found - game build changed");
  }
  return source.split(STOCK_API).join(target);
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
