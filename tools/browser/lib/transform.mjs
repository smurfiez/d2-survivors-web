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
  "keep-online-open",
  "hide-online-closing-notice",
  "passkey-sign-in",
  "electrobun-sign-in",
]);

const SCREENS_ASSET_RE = /^screens-[A-Za-z0-9_-]+\.js$/;
const GAME_ASSET_RE = /^Game-[A-Za-z0-9_-]+\.js$/;
const SAVE_TRANSFER_ASSET_RE = /^saveTransfer-[A-Za-z0-9_-]+\.js$/;
const SETUP_ASSET_RE = /^(?:screens|Game|game|plain|report)-[A-Za-z0-9_-]+\.js$/;

// The copied official home and leaderboard pages pick the stock API origin
// from the hostname; the built site instead takes window.__d2ApiBase (set by
// the runtime config tag, empty for same origin).
const SITE_API_ASSET_RE = /^(?:home|leaderboard)-[A-Za-z0-9_-]+\.js$/;
const SITE_API_RE =
  /globalThis\.location\?\.hostname==="d2survivors\.lol"\?"https:\/\/api\.d2survivors\.lol\/v1\/lb":`\$\{globalThis\.location\?\.origin\?\?""\}\/v1\/lb`/g;
const SITE_API_REPLACEMENT = '`${globalThis.__d2ApiBase || (globalThis.location?.origin ?? "")}/v1/lb`';

export const REDDIT_URL = "https://www.reddit.com/r/diablo2survivors/";
const KOFI_URL = "https://ko-fi.com/framara";
const KOFI_MARK_RE = /<a class="site-mark-btn site-kofi" href="https:\/\/ko-fi\.com\/framara"[^>]*>[\s\S]*?<\/a>/g;
const KOFI_FOOT_RE = /<a href="https:\/\/ko-fi\.com\/framara" rel="noopener">Ko-fi<\/a>/g;
const KOFI_SYMBOL_RE = /<symbol id="i-kofi" viewBox="0 0 24 24">[\s\S]*?<\/symbol>/g;
const REDDIT_SYMBOL =
  '<symbol id="i-reddit" viewBox="0 0 24 24"><path d="M12 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0zm5.01 4.744c.688 0 1.25.561 1.25 1.249a1.25 1.25 0 0 1-2.498.056l-2.597-.547-.8 3.747c1.824.07 3.48.632 4.674 1.488.308-.309.73-.491 1.207-.491.968 0 1.754.786 1.754 1.754 0 .716-.435 1.333-1.01 1.614a3.111 3.111 0 0 1 .042.52c0 2.694-3.13 4.87-7.004 4.87-3.874 0-7.004-2.176-7.004-4.87 0-.183.015-.366.043-.534A1.748 1.748 0 0 1 4.028 12c0-.968.786-1.754 1.754-1.754.463 0 .898.196 1.207.49 1.207-.883 2.878-1.43 4.744-1.487l.885-4.182a.342.342 0 0 1 .14-.197.35.35 0 0 1 .238-.042l2.906.617a1.214 1.214 0 0 1 1.108-.701zM9.25 12C8.561 12 8 12.562 8 13.25c0 .687.561 1.248 1.25 1.248.687 0 1.248-.561 1.248-1.249 0-.688-.561-1.249-1.249-1.249zm5.5 0c-.687 0-1.248.561-1.248 1.25 0 .687.561 1.248 1.249 1.248.688 0 1.249-.561 1.249-1.249 0-.687-.562-1.249-1.25-1.249zm-5.466 3.99a.327.327 0 0 0-.231.094.33.33 0 0 0 0 .463c.842.842 2.484.913 2.961.913.477 0 2.105-.056 2.961-.913a.361.361 0 0 0 .029-.463.33.33 0 0 0-.464 0c-.547.533-1.684.73-2.512.73-.828 0-1.979-.196-2.512-.73a.326.326 0 0 0-.232-.095z"/></symbol>';
const REDDIT_BUTTON =
  `<a class="site-mark-btn site-reddit" href="${REDDIT_URL}" rel="noopener" title="Reddit" aria-label="Reddit" data-t-label="navReddit">` +
  '<svg class="site-icon" aria-hidden="true"><use href="#i-reddit" /></svg><span data-t="navReddit">Reddit</span></a>';
const WIKI_KOFI_PROMPT_SELECTOR = "var str5 = `a.site-play, a.cta-play`;";
const WIKI_PROMPT_DISABLED_SELECTOR = "var str5 = `[data-d2s-no-kofi]`;";

// 20261224.1 split the main menu into PLAY ONLINE, PLAY OFFLINE (now `PLAY`
// when online is unavailable) and an order-sensitive list (offline first once
// the stock server's sunset date passes). Match all three lines so the fork
// keeps its PLAY ON MOBILE entry in every branch.
const PLAY_MENU_SOURCE =
  "([ \\t]*)let\\s+([A-Za-z_$][\\w$]*)\\s*=\\s*([A-Za-z_$][\\w$]*)\\(`PLAY ONLINE`,\\s*([A-Za-z_$][\\w$]*)\\.playOnline\\s*\\?\\?\\s*\\4\\.online\\);\\n" +
  "\\1let\\s+([A-Za-z_$][\\w$]*)\\s*=\\s*\\3\\(([A-Za-z_$][\\w$]*)\\.online\\s*\\?\\s*`PLAY OFFLINE`\\s*:\\s*`PLAY`,\\s*\\4\\.offline\\);\\n" +
  "\\1let\\s+([A-Za-z_$][\\w$]*)\\s*=\\s*\\6\\.online\\s*\\?\\s*([A-Za-z_$][\\w$]*)\\(\\)\\s*\\?\\s*\\[\\s*\\5\\s*,\\s*\\2\\s*\\]\\s*:\\s*\\[\\s*\\2\\s*,\\s*\\5\\s*\\]\\s*:\\s*\\[\\s*\\5\\s*\\]\\s*;";

const HELP_CHECK_RUNS_SOURCE =
  "\\.\\.\\.\\([A-Za-z_$][\\w$]*\\.replays\\s*\\?\\s*\\[\\s*\\{\\s*" +
  "label:\\s*`HELP CHECK RUNS`\\s*,\\s*toggle:\\s*`replays`\\s*,\\s*hint:\\s*[A-Za-z_$][\\w$]*\\s*" +
  "\\}\\s*\\]\\s*:\\s*\\[\\s*\\]\\s*\\),\\s*";

const HELP_CHECK_RUNS_LABEL_SOURCE =
  "[A-Za-z_$][\\w$]*\\.toggle\\s*===\\s*`replays`\\s*\\?\\s*" +
  "`HELP CHECK RUNS: \\$\\{[^{}]*?(?:`[^`]*`[^{}]*?)*\\}`\\s*:\\s*";

const SETUP_URL_SOURCE = "new URL\\(`(setup\\.html[\\s\\S]*?)`, document\\.baseURI\\)";

// The stock client force-retires its online service on fixed dates (Dec 30
// notice, Jan 1 offline-first menu / replay checks off, Feb 1 copy window shut).
// The fork's private server stays open, so neutralize the four date gates while
// keeping the date constants in place.
const ONLINE_SCHEDULE_SOURCE =
  "var\\s+([A-Za-z_$][\\w$]*)\\s*=\\s*(Date\\.UTC\\([^)]*\\));\\n" +
  "var\\s+([A-Za-z_$][\\w$]*)\\s*=\\s*(Date\\.UTC\\([^)]*\\));\\n" +
  "var\\s+([A-Za-z_$][\\w$]*)\\s*=\\s*(Date\\.UTC\\([^)]*\\));\\n" +
  "var\\s+([A-Za-z_$][\\w$]*)\\s*=\\s*\\(([A-Za-z_$][\\w$]*)\\s*=\\s*Date\\.now\\(\\)\\)\\s*=>\\s*\\8\\s*>=\\s*\\1;\\n" +
  "var\\s+([A-Za-z_$][\\w$]*)\\s*=\\s*\\(([A-Za-z_$][\\w$]*)\\s*=\\s*Date\\.now\\(\\)\\)\\s*=>\\s*\\10\\s*>=\\s*\\3;\\n" +
  "var\\s+([A-Za-z_$][\\w$]*)\\s*=\\s*\\(([A-Za-z_$][\\w$]*)\\s*=\\s*Date\\.now\\(\\)\\)\\s*=>\\s*\\12\\s*>=\\s*\\5;\\n" +
  "var\\s+([A-Za-z_$][\\w$]*)\\s*=\\s*\\(([A-Za-z_$][\\w$]*)\\s*=\\s*Date\\.now\\(\\)\\)\\s*=>\\s*!\\11\\(\\14\\)\\s*\\|\\|\\s*!!\\s*([A-Za-z_$][\\w$]*)\\(`softcore`\\)\\s*\\|\\|\\s*!!\\s*\\15\\(`hardcore`\\);";

// The stock Account screen warns that online play closes on December 31.
// The fork's online play does not close, so drop that row.
const ONLINE_CLOSING_NOTICE_SOURCE =
  "let\\s+([A-Za-z_$][\\w$]*)\\s*=\\s*\\(\\)\\s*=>\\s*([A-Za-z_$][\\w$]*)\\.live\\s*\\|\\|\\s*([A-Za-z_$][\\w$]*)\\(\\)\\s*\\?\\s*\\[\\]\\s*:\\s*\\[\\s*\\{\\s*" +
  "text:\\s*([A-Za-z_$][\\w$]*)\\.soon,\\s*color:\\s*`gold`,\\s*gap:\\s*10\\s*\\},\\s*\\{\\s*" +
  "text:\\s*\\4\\.how,\\s*color:\\s*`grey`,\\s*gap:\\s*4\\s*\\}\\s*\\];";

// The stock sign-in screen only offers Google and Discord. Add a passkey
// button that goes through the same signInWith provider path and teach the
// provider-label map about it.
const PROVIDER_LABELS_SOURCE =
  "var\\s+([A-Za-z_$][\\w$]*)\\s*=\\s*\\{\\n" +
  "  google:\\s*`Google`,\\n" +
  "  discord:\\s*`Discord`\\n" +
  "\\};";

const PASSKEY_SIGN_IN_BUTTON_SOURCE =
  "([A-Za-z_$][\\w$]*)\\(`SIGN IN WITH DISCORD`,\\s*\\(\\)\\s*=>\\s*void\\s+([A-Za-z_$][\\w$]*)\\(`discord`\\)\\),\\s*" +
  "\\1\\(`BACK`,\\s*([A-Za-z_$][\\w$]*)\\)";

// Electrobun CEF has no platform authenticator/passkey UI, so its preload
// exposes __d2sElectrobunSignIn/__d2sElectrobunSignInCancel (system browser +
// loopback). Route the game's browser sign-in URL helper through that bridge
// when present and expose cancelSignIn so the waiting screen can be cancelled.
const SIGN_IN_URL_SOURCE =
  "return `\\$\\{([A-Za-z_$][\\w$]*)}/auth/\\$\\{([A-Za-z_$][\\w$]*)}/start\\?\\$\\{new URLSearchParams\\(\\{\\n" +
  "    to: `\\$\\{([A-Za-z_$][\\w$]*)\\.origin}\\$\\{([A-Za-z_$][\\w$]*)\\.pathname}`,\\n" +
  "    app: ([A-Za-z_$][\\w$]*)\\n" +
  '  \\}\\)}`;';

const BROWSER_SIGN_IN_CANCEL_SOURCE =
  "\\n([ \\t]*)signInWith: async ([A-Za-z_$][\\w$]*) => \\{\\n" +
  "\\1  let ([A-Za-z_$][\\w$]*) = await fn944\\(";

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
  return replaceExactlyOne(source, PLAY_MENU_SOURCE, "", "addPlayOnMobileButton", (match, indent, online, factory, nav, offline, ctx, list, sunset) => {
    const mobile = `${factory}(\`PLAY ON MOBILE\`, ${nav}.mobile)`;
    return (
      `${indent}let ${online} = ${factory}(\`PLAY ONLINE\`, ${nav}.playOnline ?? ${nav}.online);\n` +
      `${indent}let ${offline} = ${factory}(${ctx}.online ? \`PLAY OFFLINE\` : \`PLAY\`, ${nav}.offline);\n` +
      `${indent}let ${list} = ${ctx}.online ? ${sunset}() ? [${offline}, ${online}, ${mobile}] : [${online}, ${offline}, ${mobile}] : [${offline}, ${mobile}];`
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
 * Neutralize the stock client's fixed online shutdown dates so the fork's
 * private server, menu order and replay checking stay open indefinitely.
 * @param {string} source
 * @returns {string}
 */
export function keepOnlineOpen(source) {
  return replaceExactlyOne(source, ONLINE_SCHEDULE_SOURCE, "", "keepOnlineOpen", (match, c1, e1, c2, e2, c3, e3, f1, _p1, f2, _p2, f3, _p3, f4) => (
    `var ${c1} = ${e1};\n` +
    `var ${c2} = ${e2};\n` +
    `var ${c3} = ${e3};\n` +
    `var ${f1} = () => false;\n` +
    `var ${f2} = () => false;\n` +
    `var ${f3} = () => false;\n` +
    `var ${f4} = () => true;`
  ));
}

/**
 * Remove the stock "Online play closes on December 31" notice row from Account.
 * @param {string} source
 * @returns {string}
 */
export function removeOnlineClosingNotice(source) {
  return replaceExactlyOne(source, ONLINE_CLOSING_NOTICE_SOURCE, "", "removeOnlineClosingNotice", (match, fn) => `let ${fn} = () => [];`);
}

/**
 * Add the SIGN IN WITH PASSKEY option to the sign-in screen and its provider
 * label to the shared label map.
 * @param {string} source
 * @returns {string}
 */
export function addPasskeySignIn(source) {
  let out = replaceExactlyOne(source, PROVIDER_LABELS_SOURCE, "", "addPasskeySignIn", (match, name) => (
    `var ${name} = {\n` +
    "  google: `Google`,\n" +
    "  discord: `Discord`,\n" +
    "  passkey: `Passkey`\n" +
    "};"
  ));
  out = replaceExactlyOne(out, PASSKEY_SIGN_IN_BUTTON_SOURCE, "", "addPasskeySignIn", (match, factory, signIn, back) => (
    `${factory}(\`SIGN IN WITH DISCORD\`, () => void ${signIn}(\`discord\`)), ` +
    `${factory}(\`SIGN IN WITH PASSKEY\`, () => void ${signIn}(\`passkey\`)), ` +
    `${factory}(\`BACK\`, ${back})`
  ));
  return out;
}

/**
 * Route the browser sign-in step through Electrobun's system-browser bridge
 * when its preload exposes it, and add cancelSignIn for the waiting screen.
 * @param {string} source
 * @returns {string}
 */
export function addElectrobunSignIn(source) {
  let out = replaceExactlyOne(source, SIGN_IN_URL_SOURCE, "", "addElectrobunSignIn", (match, base, provider, originVar, pathVar, appVar) => {
    if (originVar !== pathVar) {
      throw new Error("addElectrobunSignIn: location anchor changed - game build changed");
    }
    return [
      "if (typeof globalThis.__d2sElectrobunSignIn === \"function\") {",
      `    let nativeResult = await globalThis.__d2sElectrobunSignIn({ base: ${base}, provider: ${provider}, challenge: ${appVar} });`,
      "    let nativeCode = nativeResult && typeof nativeResult.code === \"string\" ? nativeResult.code : \"\";",
      "    let nativeError = nativeResult && typeof nativeResult.error === \"string\" ? nativeResult.error : \"failed\";",
      '    return `' + "${" + originVar + '.origin}${' + pathVar + '.pathname}?d2s_signin=1#` + (nativeCode ? `d2s-signin=${encodeURIComponent(nativeCode)}` : `d2s-signin-error=${encodeURIComponent(nativeError)}`);',
      "  }",
      `  ${match}`,
    ].join("\n");
  });
  out = replaceExactlyOne(out, BROWSER_SIGN_IN_CANCEL_SOURCE, "", "addElectrobunSignIn", (match, indent, signIn, urlVar) => (
    `\n${indent}...(typeof globalThis.__d2sElectrobunSignInCancel === "function" ? { cancelSignIn: () => void globalThis.__d2sElectrobunSignInCancel() } : {}),` +
    `\n${indent}signInWith: async ${signIn} => {\n${indent}  let ${urlVar} = await fn944(`
  ));
  return out;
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
    out = removeOnlineClosingNotice(out);
    applied.push("hide-online-closing-notice");
    out = addMobileNav(out);
    applied.push("mobile-nav");
    out = addPasskeySignIn(out);
    applied.push("passkey-sign-in");
    out = addElectrobunSignIn(out);
    applied.push("electrobun-sign-in");
  }
  if (SAVE_TRANSFER_ASSET_RE.test(fileName)) {
    out = keepOnlineOpen(out);
    applied.push("keep-online-open");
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
 * Replace the game wiki shell's Ko-fi support button, footer link and icon
 * with Reddit equivalents. Pages without Ko-fi are returned unchanged.
 * @param {string} html
 * @returns {string}
 */
export function replaceKofiLinks(html) {
  let out = String(html);
  if (!/ko-fi\.com|i-kofi/i.test(out)) return out;
  out = out
    .replace(KOFI_SYMBOL_RE, () => REDDIT_SYMBOL)
    .replace(KOFI_MARK_RE, () => REDDIT_BUTTON)
    .replace(KOFI_FOOT_RE, () => `<a href="${REDDIT_URL}" rel="noopener">Reddit</a>`);
  if (/ko-fi\.com/i.test(out)) {
    throw new Error("replaceKofiLinks: unrecognized Ko-fi link in HTML - site shell changed");
  }
  return out;
}

/**
 * Rewrite Ko-fi URLs left in copied game assets, and stop the wiki bundle's
 * weekly Ko-fi prompt from firing on Play links.
 * @param {string} fileName
 * @param {string} source
 * @returns {string}
 */
export function replaceKofiAssetLinks(fileName, source) {
  let out = String(source);
  if (!out.includes(KOFI_URL)) return out;
  out = out.split(KOFI_URL).join(REDDIT_URL);
  if (fileName.startsWith("wiki-") && out.includes(WIKI_KOFI_PROMPT_SELECTOR)) {
    out = out.split(WIKI_KOFI_PROMPT_SELECTOR).join(WIKI_PROMPT_DISABLED_SELECTOR);
  }
  return out;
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
