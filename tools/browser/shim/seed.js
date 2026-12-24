// Dev-only OPFS seed: import a zip of a d2/ data directory into a new OPFS
// generation. Writes every entry under d2/<gen>/, then activates d2/active.json
// LAST; a failed import leaves the previous generation active.
import { unzipSync } from "./vendor/fflate.js";
import { activate, genPath, newGeneration, writeOpfsFile } from "./opfs.js";

const SEED_BUILD = "dev";
const SEED_MANIFEST_HASH = "seed";

function normalizeEntryName(name) {
  let clean = String(name).replace(/\\/g, "/").replace(/^\.\//, "").replace(/^\/+/, "");
  if (!clean || clean.endsWith("/")) return null; // directory entries
  if (clean.startsWith("d2/")) clean = clean.slice(3);
  if (!clean || clean.includes("\0")) throw new Error(`seed: invalid entry name: ${name}`);
  const parts = clean.split("/");
  if (parts.some((p) => p === "" || p === "." || p === "..")) {
    throw new Error(`seed: path traversal rejected: ${name}`);
  }
  return parts.join("/");
}

/**
 * Unpack zip bytes into a new generation d2/g-<ts>/, then activate it.
 * @param {Uint8Array} bytes
 * @param {FileSystemDirectoryHandle} root
 * @returns {Promise<{ gen: string, written: number }>}
 */
export async function seedZip(bytes, root) {
  const entries = unzipSync(bytes);
  const files = [];
  for (const [name, data] of Object.entries(entries)) {
    const rel = normalizeEntryName(name);
    if (!rel) continue;
    files.push([rel, data]);
  }
  if (files.length === 0) throw new Error("seed: zip contains no files");
  const gen = await newGeneration(root, { build: SEED_BUILD, manifestHash: SEED_MANIFEST_HASH });
  const dir = genPath(gen);
  for (const [rel, data] of files) {
    await writeOpfsFile(root, `${dir}/${rel}`, data);
  }
  await activate(root, { gen, build: SEED_BUILD, manifestHash: SEED_MANIFEST_HASH });
  return { gen, written: files.length };
}

async function seedFile(file, root, onStatus) {
  try {
    onStatus(`Reading ${file.name}...`);
    const bytes = new Uint8Array(await file.arrayBuffer());
    onStatus(`Importing ${file.name}...`);
    const { gen, written } = await seedZip(bytes, root);
    onStatus(`Seeded ${written} files into generation ${gen} (active).`);
    return true;
  } catch (err) {
    onStatus(`Seed failed: ${err?.message ?? err}`);
    return false;
  }
}

if (typeof document !== "undefined") {
  const input = document.getElementById("zip");
  const status = document.getElementById("status");
  const setStatus = (text) => { if (status) status.textContent = text; };
  input.addEventListener("change", async () => {
    const file = input.files && input.files[0];
    if (!file) return;
    input.disabled = true;
    setStatus(`Reading ${file.name}...`);
    try {
      const root = await navigator.storage.getDirectory();
      await seedFile(file, root, setStatus);
    } catch (err) {
      setStatus(`Seed failed: ${err?.message ?? err}`);
    } finally {
      input.disabled = false;
    }
  });
}
