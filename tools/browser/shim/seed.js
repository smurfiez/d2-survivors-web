// Dev-only OPFS seed: import a zip of a d2/ data directory into OPFS.
// Writes every entry under d2/, then the manifest marker LAST.
import { readZip } from "../lib/zip.mjs";
import { writeManifest, writeOpfsFile } from "./opfs.js";

function normalizeEntryName(name) {
  let clean = String(name).replace(/\\/g, "/").replace(/^\.\//, "").replace(/^\/+/, "");
  if (!clean || clean.endsWith("/")) return null; // directory entries
  if (clean.startsWith("d2/")) clean = clean.slice(3);
  if (!clean || clean.includes("\0")) throw new Error(`seed: invalid entry name: ${name}`);
  const parts = clean.split("/");
  if (parts.some((p) => p === "" || p === "." || p === "..")) {
    throw new Error(`seed: path traversal rejected: ${name}`);
  }
  return clean;
}

/**
 * Write zip bytes into OPFS as d2/<entry>, then write the dev manifest marker.
 * @returns {Promise<number>} number of files written
 */
export async function seedZip(bytes, root) {
  const entries = await readZip(bytes);
  let written = 0;
  for (const entry of entries) {
    const rel = normalizeEntryName(entry.name);
    if (!rel) continue;
    await writeOpfsFile(root, `d2/${rel}`, entry.data);
    written++;
  }
  await writeManifest(root, { build: "dev", manifestHash: "seed", at: Date.now() });
  return written;
}

async function seedFile(file, root, onStatus) {
  let written = 0;
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    written = await seedZip(bytes, root);
    onStatus(`Seeded ${written} files into OPFS (manifest: seed).`);
  } catch (err) {
    onStatus(`Seed failed: ${err?.message ?? err}`);
  }
  return written;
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
