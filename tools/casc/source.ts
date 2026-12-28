// Where the CASC reader gets its bytes (HOR-492): an install folder seen as files, each read synchronously by byte
// range. No Node import here, so a Web Worker can bundle it; tools/casc/node.ts has the fs one.
//
// In the browser the read must be synchronous inside the worker, so the extractors keep their synchronous
// `read(path)`. Two ways:
// - `blobFileSource`: the picked `File`s (an <input webkitdirectory>, or a directory handle walked once with
//   `filesFromDirectoryHandle`), read with `FileReaderSync`. Nothing is copied: only the byte ranges asked for are read.
// - `syncHandleSource`: files already in the Origin Private File System, read with `createSyncAccessHandle()`.

/** One file, read by byte range. */
export interface ByteSource {
  readonly size: number;
  /** `length` bytes at `offset`; fewer only at the end of the file. */
  read(offset: number, length: number): Uint8Array;
}

/** An install folder. Paths are relative to it, '/'-separated, matched without regard to case. */
export interface FileSource {
  open(path: string): ByteSource | null;
  /** The names of the files and folders directly in `dir` ('' for the top). */
  list(dir: string): string[];
  close(): void;
}

const norm = (path: string) => path.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '').toLowerCase();

/**
 * Adds a file to `dirs` (folder → names in it): its name in its folder, and each folder's in the one above, as a folder
 * on disk lists them (HOR-2600: the reader walks Data/config).
 */
function listed(dirs: Map<string, string[]>, path: string) {
  const parts = path.replace(/\\/g, '/').split('/').filter(Boolean);
  for (let depth = parts.length - 1; depth >= 0; depth--) {
    const dir = norm(parts.slice(0, depth).join('/'));
    let names = dirs.get(dir);
    if (!names) dirs.set(dir, (names = []));
    if (depth < parts.length - 1 && names.some((name) => name.toLowerCase() === parts[depth].toLowerCase())) return;
    names.push(parts[depth]);
  }
}

/** A Blob as the reader needs it: `File` in the browser, or a stand-in in a test. */
export interface BlobLike {
  readonly size: number;
  slice(start: number, end: number): unknown;
}
/** `FileReaderSync`'s one method that's used. */
export interface SyncBlobReader {
  readAsArrayBuffer(blob: never): ArrayBuffer;
}

/**
 * A folder of picked files, by their paths under the folder. `files` maps each path to its blob; for an
 * <input webkitdirectory> pass `pickedFiles(input.files)`. Reads with `FileReaderSync`, so only inside a worker.
 */
export function blobFileSource(files: Iterable<[string, BlobLike]>, reader?: SyncBlobReader): FileSource {
  const sync = reader ?? defaultReader();
  const byPath = new Map<string, BlobLike>();
  const dirs = new Map<string, string[]>();
  for (const [path, blob] of files) {
    const key = norm(path);
    byPath.set(key, blob);
    listed(dirs, path);
  }
  return {
    open(path) {
      const blob = byPath.get(norm(path));
      if (!blob) return null;
      return {
        size: blob.size,
        read(offset, length) {
          const endAt = Math.min(blob.size, offset + length);
          if (endAt <= offset) return new Uint8Array(0);
          return new Uint8Array(sync.readAsArrayBuffer(blob.slice(offset, endAt) as never));
        },
      };
    },
    list: (dir) => dirs.get(norm(dir)) ?? [],
    close() {},
  };
}

function defaultReader(): SyncBlobReader {
  const ctor = (globalThis as { FileReaderSync?: new () => SyncBlobReader }).FileReaderSync;
  if (!ctor) throw new Error('FileReaderSync is only in a Web Worker: read the picked files there');
  return new ctor();
}

/**
 * The picked files of an <input type="file" webkitdirectory>, keyed by their path under the picked folder. The
 * browser prefixes each `webkitRelativePath` with the folder's own name, whatever the player called it; that is cut.
 */
export function pickedFiles(files: Iterable<File>): [string, File][] {
  const out: [string, File][] = [];
  for (const file of files) {
    const rel = (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;
    const parts = rel.split('/');
    out.push([parts.length > 1 ? parts.slice(1).join('/') : rel, file]);
  }
  return out;
}

/**
 * The parts of a D2R folder the reader opens: Battle.net's `.build.info`, `Data/config` and `Data/data`, or Steam's
 * static storage, `Data/.build.config` and the `Data/NN-XXXXXXXX.data` archives (HOR-916).
 */
const WANTED = /^(\.build\.info|data(\/(config|data)(\/.*)?)?|data\/\.build\.config|data\/\d{2}-[0-9a-f]{8}\.data)$/;

/** A directory handle as `showDirectoryPicker()` gives it, reduced to what the walk uses. */
export interface DirectoryHandleLike {
  readonly kind: 'directory';
  readonly name: string;
  values(): AsyncIterable<DirectoryHandleLike | FileHandleLike>;
}
export interface FileHandleLike {
  readonly kind: 'file';
  readonly name: string;
  getFile(): Promise<File>;
}

/**
 * Walks a picked D2R folder (File System Access API) once, asynchronously, for the files the reader opens; then
 * `blobFileSource` reads them synchronously in the worker. Handles can be posted to a worker; this runs there.
 */
export async function filesFromDirectoryHandle(root: DirectoryHandleLike): Promise<[string, File][]> {
  const out: [string, File][] = [];
  const walk = async (dir: DirectoryHandleLike, prefix: string) => {
    for await (const entry of dir.values()) {
      const path = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (!WANTED.test(path.toLowerCase())) continue;
      if (entry.kind === 'directory') await walk(entry, path);
      else out.push([path, await entry.getFile()]);
    }
  };
  await walk(root, '');
  return out;
}

/** `FileSystemSyncAccessHandle`'s methods that are used (OPFS, in a worker). */
export interface SyncAccessHandleLike {
  getSize(): number;
  read(buffer: Uint8Array, options: { at: number }): number;
  close(): void;
}

/** Files copied into the Origin Private File System, opened with `createSyncAccessHandle()`, by their paths. */
export function syncHandleSource(handles: Iterable<[string, SyncAccessHandleLike]>): FileSource {
  const byPath = new Map<string, SyncAccessHandleLike>();
  const dirs = new Map<string, string[]>();
  for (const [path, handle] of handles) {
    const key = norm(path);
    byPath.set(key, handle);
    listed(dirs, path);
  }
  return {
    open(path) {
      const handle = byPath.get(norm(path));
      if (!handle) return null;
      const size = handle.getSize();
      return {
        size,
        read(offset, length) {
          const n = Math.max(0, Math.min(length, size - offset));
          const buffer = new Uint8Array(n);
          let got = 0;
          while (got < n) {
            const step = handle.read(buffer.subarray(got), { at: offset + got });
            if (step <= 0) break;
            got += step;
          }
          return got === n ? buffer : buffer.subarray(0, got);
        },
      };
    },
    list: (dir) => dirs.get(norm(dir)) ?? [],
    close() {
      for (const handle of byPath.values()) handle.close();
    },
  };
}
