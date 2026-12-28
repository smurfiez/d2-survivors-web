// Main-process side of the folder-picker bridge in preload.js.
//
// Electrobun's macOS CEF build has no CefDialogHandler, so Chromium's own
// showDirectoryPicker() never resolves. This bridge opens Electrobun's native
// folder dialog and lets the page read only inside the folder the user picked:
// directory listing, file size, and bounded read-at-offset chunks.
import * as fs from "node:fs/promises";
import path from "node:path";
import { Utils } from "electrobun/main";

const MAX_READ_BYTES = 4 * 1024 * 1024;
const MAX_ENTRIES = 10_000;
const MAX_PATH_PARTS = 64;
const MAX_ROOTS = 16;

class PickerError extends Error {
  kind: "AbortError" | "NotFoundError" | "NotAllowedError" | "Error";

  constructor(kind: PickerError["kind"], message: string) {
    super(message);
    this.kind = kind;
  }
}

type PickedRoot = { realPath: string; label: string };

function mapError(error: unknown): PickerError {
  if (error instanceof PickerError) return error;
  const code = (error as NodeJS.ErrnoException | undefined)?.code;
  const message = error instanceof Error ? error.message : String(error);
  if (code === "ENOENT" || code === "ENOTDIR") return new PickerError("NotFoundError", message);
  if (code === "EACCES" || code === "EPERM") return new PickerError("NotAllowedError", message);
  return new PickerError("Error", message);
}

function parseRelativeParts(raw: unknown): string[] {
  if (typeof raw !== "string") throw new PickerError("Error", "path must be a string");
  if (raw.length > 4096) throw new PickerError("NotAllowedError", "path is too long");
  if (raw === "") return [];
  const parts = raw.split("/");
  if (parts.length > MAX_PATH_PARTS) throw new PickerError("NotAllowedError", "path is too deep");
  for (const part of parts) {
    if (
      part === "" ||
      part === "." ||
      part === ".." ||
      part.includes("\\") ||
      part.includes("\0")
    ) {
      throw new PickerError("NotAllowedError", "path escapes the selected folder");
    }
  }
  return parts;
}

export function createPickerBridge(reply: (script: string) => void) {
  const roots = new Map<number, PickedRoot>();
  let nextHandleId = 1;

  const respond = (id: number, payload: unknown) => {
    reply(
      `window.__d2sPickerResolve && window.__d2sPickerResolve(${JSON.stringify(id)}, ${JSON.stringify(payload)});`,
    );
  };

  const insideRoot = (root: PickedRoot, candidate: string) =>
    candidate === root.realPath || candidate.startsWith(root.realPath + path.sep);

  const resolveInside = async (handleId: unknown, rawPath: unknown): Promise<string> => {
    if (typeof handleId !== "number" || !Number.isInteger(handleId)) {
      throw new PickerError("NotFoundError", "unknown folder handle");
    }
    const root = roots.get(handleId);
    if (!root) throw new PickerError("NotFoundError", "unknown folder handle");
    const candidate = path.resolve(root.realPath, ...parseRelativeParts(rawPath));
    if (!insideRoot(root, candidate)) {
      throw new PickerError("NotAllowedError", "path escapes the selected folder");
    }
    const real = await fs.realpath(candidate);
    if (!insideRoot(root, real)) {
      throw new PickerError("NotAllowedError", "path escapes the selected folder");
    }
    return real;
  };

  const registerRoot = (realPath: string, label: string) => {
    const handleId = nextHandleId++;
    if (roots.size >= MAX_ROOTS) {
      const oldest = roots.keys().next().value;
      if (oldest !== undefined) roots.delete(oldest);
    }
    roots.set(handleId, { realPath, label });
    return { handleId, name: label };
  };

  const pickFolder = async () => {
    const selected = await Utils.openFileDialog({
      startingFolder: "~/",
      allowedFileTypes: "*",
      canChooseFiles: false,
      canChooseDirectory: true,
      allowsMultipleSelection: false,
    });
    const chosen = selected.find((entry) => typeof entry === "string" && entry.length > 0);
    if (!chosen) throw new PickerError("AbortError", "Folder selection was cancelled.");
    const info = await fs.stat(chosen);
    if (!info.isDirectory()) {
      throw new PickerError("NotFoundError", "The selected item is not a folder.");
    }
    const realPath = await fs.realpath(chosen);
    return registerRoot(realPath, path.basename(chosen) || chosen);
  };

  // File roots are single files: resolving the empty relative path reads the
  // file itself, which is what the page's lazy file wrapper asks for.
  const pickFiles = async (multiple: unknown) => {
    const selected = await Utils.openFileDialog({
      startingFolder: "~/",
      allowedFileTypes: "*",
      canChooseFiles: true,
      canChooseDirectory: false,
      allowsMultipleSelection: multiple === true,
    });
    const chosen = selected.filter((entry) => typeof entry === "string" && entry.length > 0);
    if (chosen.length === 0) throw new PickerError("AbortError", "File selection was cancelled.");
    if (chosen.length > MAX_ROOTS) {
      throw new PickerError("Error", "too many files selected");
    }
    const picked: Array<{ handleId: number; name: string; size: number }> = [];
    for (const entry of chosen) {
      const info = await fs.stat(entry);
      if (!info.isFile()) continue;
      const realPath = await fs.realpath(entry);
      const root = registerRoot(realPath, path.basename(entry) || entry);
      picked.push({ handleId: root.handleId, name: root.name, size: info.size });
    }
    if (picked.length === 0) throw new PickerError("NotFoundError", "The selected item is not a file.");
    return picked;
  };

  const listDirectory = async (handleId: unknown, rawPath: unknown) => {
    const dir = await resolveInside(handleId, rawPath);
    const entries = await fs.readdir(dir, { withFileTypes: true });
    if (entries.length > MAX_ENTRIES) {
      throw new PickerError("Error", "folder has too many entries");
    }
    const result: Array<{ name: string; kind: "directory" | "file" }> = [];
    for (const entry of entries) {
      let isDirectory = entry.isDirectory();
      if (entry.isSymbolicLink()) {
        try {
          isDirectory = (await fs.stat(path.join(dir, entry.name))).isDirectory();
        } catch {
          // Broken link: expose it as an unreadable file entry.
        }
      }
      result.push({ name: entry.name, kind: isDirectory ? "directory" : "file" });
    }
    result.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    return result;
  };

  const statFile = async (handleId: unknown, rawPath: unknown) => {
    const real = await resolveInside(handleId, rawPath);
    const info = await fs.stat(real);
    if (!info.isFile()) throw new PickerError("Error", "path is not a file");
    return info.size;
  };

  const readChunk = async (
    handleId: unknown,
    rawPath: unknown,
    rawOffset: unknown,
    rawLength: unknown,
  ) => {
    const offset = Number(rawOffset);
    const length = Number(rawLength);
    if (!Number.isInteger(offset) || offset < 0) {
      throw new PickerError("Error", "invalid read offset");
    }
    if (!Number.isInteger(length) || length < 0 || length > MAX_READ_BYTES) {
      throw new PickerError("Error", "invalid read length");
    }
    const real = await resolveInside(handleId, rawPath);
    if (length === 0) return "";
    const handle = await fs.open(real, "r");
    try {
      const buffer = Buffer.allocUnsafe(length);
      const { bytesRead } = await handle.read(buffer, 0, length, offset);
      return buffer.subarray(0, bytesRead).toString("base64");
    } finally {
      await handle.close();
    }
  };

  const execute = async (request: Record<string, unknown>): Promise<unknown> => {
    switch (request["op"]) {
      case "pickFolder":
        return pickFolder();
      case "pickFiles":
        return pickFiles(request["multiple"]);
      case "list":
        return listDirectory(request["handleId"], request["path"]);
      case "stat":
        return statFile(request["handleId"], request["path"]);
      case "read":
        return readChunk(
          request["handleId"],
          request["path"],
          request["offset"],
          request["length"],
        );
      default:
        throw new PickerError("Error", "unknown picker operation");
    }
  };

  const handleMessage = (detail: unknown) => {
    if (!detail || typeof detail !== "object") return;
    const request = detail as Record<string, unknown>;
    if (request["d2sPicker"] !== 1) return;
    const id = request["id"];
    if (typeof id !== "number" || !Number.isInteger(id)) return;
    void execute(request).then(
      (value) => respond(id, { ok: true, value }),
      (error) => {
        const mapped = mapError(error);
        if (mapped.kind === "Error") console.warn("[picker]", mapped.message);
        respond(id, { ok: false, name: mapped.kind, message: mapped.message });
      },
    );
  };

  return { handleMessage };
}
