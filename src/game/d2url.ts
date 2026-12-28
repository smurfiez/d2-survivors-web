// Where the page loads an extracted D2 file from (public/d2, served as d2/).
//
// The website's build (vite.config.ts d2Files) hashes each folder of public/d2 and writes the hashes into index.html:
// a file's URL carries its folder's (?h=…), so a re-extraction that changes anything in a folder changes every URL in
// it, and the server lets browsers keep d2/ files under a hash for good, without asking again
// (deploy/Caddyfile.d2survivors, HOR-196). The build also lists the folders whose PNGs all have lossless WebP twins
// (tools/webp.ts), which load instead where the browser decodes WebP: the same pixels, 15-25% fewer bytes. The dev
// server and the desktop app have neither: their files load as PNGs under the bare URLs, which main.ts's fetch makes
// revalidate every time. Nor do the player's own files, extracted in the browser (ownFiles/, HOR-491).
import { ownFilesInUse } from './ownFiles/choice.ts';

interface D2Files {
  /** Each public/d2 folder's content hash by its path ('' for the top-level manifests). */
  hashes: Record<string, string>;
  /** The folders whose PNGs all have a WebP twin. */
  webp: string[];
  /** The monster looks with pages drawn as another page in other colours, in the build's recolors/<look>.json (HOR-706). */
  recolors?: string[];
}

const files: D2Files | null = (() => {
  // The player's own files (HOR-491) are the extraction as it is, PNGs under bare URLs, served by the service worker.
  if (ownFilesInUse()) return null;
  try {
    const text = document.getElementById('d2-files')?.textContent;
    return text ? (JSON.parse(text) as D2Files) : null;
  } catch {
    return null;
  }
})();
const webpFolders = new Set(files?.webp);
const recoloredLooks = new Set(files?.recolors);

/**
 * Whether monster look `look` has pages that are another page in other colours (tools/recolor.ts): the build lists
 * them, and writes each one's under recolors/. The dev server and the desktop app have none.
 */
export function recolored(look: string) {
  return recoloredLooks.has(look);
}

/**
 * Where d2/ is: at the site's root, beside the game's play/ (../d2/, HOR-730), or where the build says (VITE_D2_BASE).
 * The preview build at /next/ (deploy/deploy.sh --preview, HOR-512) asks for /d2/, which the player's own files
 * answer: no server holds a copy (docs/release.md).
 */
// import.meta.env is Vite's: the desktop extractor (desktop/build.ts) reaches this file under plain Node, which has none.
const D2_BASE: string = import.meta.env?.VITE_D2_BASE || '../d2/';
/** Whether this browser decodes lossless WebP (probeWebp). */
let webp = false;

/** Finds out whether this browser decodes lossless WebP, before the first d2Url: a 1×1 image, decoded in a few ms. */
export async function probeWebp() {
  if (!webpFolders.size) return;
  const image = new Image();
  image.src = 'data:image/webp;base64,UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA==';
  webp = await image.decode().then(
    () => image.width === 1,
    () => false,
  );
}

/**
 * The URL of `file` (a path under public/d2, as the manifests list them): under its folder's hash when the build
 * has one (a PNG as its WebP twin, when there is one this browser decodes), else bare, or with `tag` (ui.ts's cache
 * tag for images, which skip main.ts's revalidating fetch).
 */
export function d2Url(file: string, tag = '', { png = false }: { png?: boolean } = {}) {
  // A picture made on the player's machine (the Frost Grump's portrait, HOR-9101) is its own URL.
  if (file.startsWith('data:')) return file;
  const slash = file.lastIndexOf('/');
  const folder = slash < 0 ? '' : file.slice(0, slash);
  const hash = files?.hashes[folder];
  if (!hash) return `${D2_BASE}${file}${tag}`;
  // `png`: the PNG itself, for a page that decodes it in JS (ui.ts's fonts where canvas readback is tampered with).
  const name = webp && !png && webpFolders.has(folder) && file.endsWith('.png') ? `${file.slice(0, -4)}.webp` : file;
  return `${D2_BASE}${name}?h=${hash}`;
}

/** Whether a d2/ URL carries its folder's content hash, so it may come from the browser's cache without asking. */
export function hashedUrl(url: URL) {
  return url.searchParams.has('h');
}
