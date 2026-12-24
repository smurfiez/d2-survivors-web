// Serve-time transforms of the shipped web bundle. Nothing is edited on disk;
// each transform throws when its anchor is missing so a game update fails loudly.

const STOCK_API = "https://api.d2survivors.lol";
const GAME_SCRIPT_RE = /<script type="module" crossorigin src="(\.\.\/assets\/game-[A-Za-z0-9_-]+\.js)"><\/script>/g;
const BOOT_TAG = '<script type="module" src="/boot.js"></script>';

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
  return html.replace(GAME_SCRIPT_RE, (_, rel) => {
    const assetPath = rel.replace(/^\.\.\//, "/");
    return `<script>window.__d2GameModule = ${JSON.stringify(assetPath)};</script>\n    ${BOOT_TAG}`;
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
