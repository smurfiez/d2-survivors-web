// Shim entry: extraction gate now; the storage mirror (Task 5) and bridges
// (Tasks 6-7) are filled in here later. Importable in Node: no browser globals
// are touched at import time.
import { readActive } from "./opfs.js";

/** Gate the game until an active OPFS generation with a manifest hash exists. */
export const shouldGate = (active) => !active || !active.manifestHash;

/**
 * Initialise the shim. Returns true when an active generation is present,
 * false when the game must be redirected to /setup.html.
 * @param {{ root?: FileSystemDirectoryHandle }} [options]
 * @returns {Promise<boolean>}
 */
export async function initShim(options = {}) {
  const root = options.root ?? (await navigator.storage.getDirectory());
  const active = await readActive(root);
  // Task 5 fills the storage mirror here; Task 6/7 install the bridges.
  return !shouldGate(active);
}
