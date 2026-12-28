// The own-files import's storage (HOR-491): the extracted game files in the Origin Private File System, under d2/ as
// the website serves them, beside the stamp that says what's there (d2-stamp.json, desktop/parts.ts's Stamp). The
// import worker writes them (tools/web/import-worker.ts) and the service worker reads them (tools/web/sw.ts).
//
// Writes come from the extraction's workers far faster than any one can be awaited, and must land in the order they
// were made (a step empties its folder, then fills it): they're queued and done one after another, each file through
// a synchronous access handle where the browser has one (a worker's), else a writable stream.

/** What of FileSystemDirectoryHandle this uses. */
export interface DirectoryHandle {
  readonly kind: 'directory';
  readonly name: string;
  getDirectoryHandle(name: string, options?: { create?: boolean }): Promise<DirectoryHandle>;
  getFileHandle(name: string, options?: { create?: boolean }): Promise<FileHandle>;
  removeEntry(name: string, options?: { recursive?: boolean }): Promise<void>;
  values(): AsyncIterable<DirectoryHandle | FileHandle>;
}

/** What of FileSystemFileHandle this uses. */
export interface FileHandle {
  readonly kind: 'file';
  readonly name: string;
  getFile(): Promise<Blob>;
  createSyncAccessHandle?(): Promise<{ truncate(size: number): void; write(data: Uint8Array, options?: { at: number }): number; flush(): void; close(): void }>;
  createWritable?(): Promise<{ write(data: Uint8Array): Promise<void>; close(): Promise<void> }>;
}

/** Where the game files go, and the stamp's name, at the storage's top. */
export const FILES = 'd2';
export const STAMP = 'd2-stamp.json';
/**
 * The preview's own folder at the top of the origin's private file system (HOR-7642): the preview at /next/ shares the
 * live site's origin, so a build of it (VITE_PREVIEW) keeps its extraction and stamp in here, and the live site's
 * (`d2/`, the stamp, at the top) never sees a part the preview extracted, nor the preview one of live's.
 */
export const PREVIEW_FOLDER = 'd2s-next';

/** A preview's folder at the origin's top (`top`), made the first time. */
export function previewRoot(top: DirectoryHandle): Promise<DirectoryHandle> {
  return top.getDirectoryHandle(PREVIEW_FOLDER, { create: true });
}

/**
 * The storage's top for a build: the origin's own (`top`), or a preview's folder in it. The workers write it out as
 * `__D2_PREVIEW__ ? await previewRoot(top) : top`, so a live build's bundle drops the preview's way whole.
 */
export async function ownRoot(top: DirectoryHandle, preview: boolean): Promise<DirectoryHandle> {
  return preview ? previewRoot(top) : top;
}

const parts = (path: string) => path.split('/').filter((part) => part && part !== '.');
const notFound = (error: unknown) => error instanceof Error && (error.name === 'NotFoundError' || error.name === 'TypeError');

export class Storage {
  private root: DirectoryHandle;
  private folders = new Map<string, Promise<DirectoryHandle>>();
  private tail: Promise<void> = Promise.resolve();
  private failure: Error | null = null;
  /** Bytes handed to write() and not yet written. */
  pending = 0;
  /** Bytes written since this Storage was made. */
  written = 0;
  files = 0;

  constructor(root: DirectoryHandle) {
    this.root = root;
  }

  /** The folder at `path` (`a/b`), made if `create`; null when it isn't there. */
  async folder(path: string, create = false, again = false): Promise<DirectoryHandle | null> {
    const key = parts(path).join('/');
    if (!key) return this.root;
    let found = this.folders.get(key);
    if (!found) {
      const cut = key.lastIndexOf('/');
      found = (async () => {
        const parent = await this.folder(cut < 0 ? '' : key.slice(0, cut), create);
        if (!parent) throw Object.assign(new Error(`No folder ${key}`), { name: 'NotFoundError' });
        return parent.getDirectoryHandle(key.slice(cut + 1), { create });
      })();
      this.folders.set(key, found);
    }
    try {
      return await found;
    } catch (error) {
      if (this.folders.get(key) === found) this.folders.delete(key);
      // A lookup that didn't create it may have been under way: make it now.
      if (notFound(error) && create && !again) return this.folder(path, true, true);
      if (notFound(error)) return null;
      throw error;
    }
  }

  /** Writes `bytes` at `path` (folders made as needed), after every write and removal before it. */
  write(path: string, bytes: Uint8Array) {
    this.pending += bytes.length;
    return this.queue(async () => {
      try {
        await this.writeNow(path, bytes);
        this.written += bytes.length;
        this.files++;
      } finally {
        this.pending -= bytes.length;
      }
    });
  }

  /** Removes `path`, a file or a folder and everything in it, in turn with the writes. Nothing there is fine. */
  remove(path: string) {
    return this.queue(() => this.removeNow(path));
  }

  /** Waits for every write and removal so far; throws the first that failed. */
  async flush() {
    await this.tail;
    if (this.failure) {
      const failure = this.failure;
      this.failure = null;
      throw failure;
    }
  }

  /** The file at `path`, or null. */
  async read(path: string): Promise<Uint8Array | null> {
    const names = parts(path);
    const folder = await this.folder(names.slice(0, -1).join('/'));
    if (!folder) return null;
    try {
      const file = await folder.getFileHandle(names.at(-1)!);
      return new Uint8Array(await (await file.getFile()).arrayBuffer());
    } catch (error) {
      if (notFound(error)) return null;
      throw error;
    }
  }

  /** Every file under `path`, with its size, by its path from the storage's top. */
  async list(path: string): Promise<[string, number][]> {
    const out: [string, number][] = [];
    const folder = await this.folder(path);
    if (!folder) return out;
    const walk = async (dir: DirectoryHandle, at: string) => {
      for await (const entry of dir.values()) {
        const name = `${at}/${entry.name}`;
        if (entry.kind === 'directory') await walk(entry, name);
        else out.push([name, (await entry.getFile()).size]);
      }
    };
    await walk(folder, parts(path).join('/'));
    return out.sort((a, b) => (a[0] < b[0] ? -1 : 1));
  }

  async readJson<T>(path: string): Promise<T | null> {
    const bytes = await this.read(path);
    if (!bytes) return null;
    try {
      return JSON.parse(new TextDecoder().decode(bytes)) as T;
    } catch {
      return null;
    }
  }

  writeJson(path: string, data: unknown) {
    return this.write(path, new TextEncoder().encode(JSON.stringify(data, null, 2)));
  }

  private queue(op: () => Promise<void>) {
    const next = this.tail.then(op).catch((error: Error) => {
      this.failure ??= error;
    });
    this.tail = next;
    return next;
  }

  private async writeNow(path: string, bytes: Uint8Array) {
    const names = parts(path);
    const folder = (await this.folder(names.slice(0, -1).join('/'), true))!;
    const file = await folder.getFileHandle(names.at(-1)!, { create: true });
    if (file.createSyncAccessHandle) {
      const handle = await file.createSyncAccessHandle();
      try {
        handle.truncate(0);
        let at = 0;
        while (at < bytes.length) at += handle.write(bytes.subarray(at), { at });
        handle.flush();
      } finally {
        handle.close();
      }
      return;
    }
    const stream = await file.createWritable!();
    await stream.write(bytes);
    await stream.close();
  }

  private async removeNow(path: string) {
    const names = parts(path);
    if (!names.length) throw new Error('Not removing the whole storage');
    const key = names.join('/');
    for (const known of [...this.folders.keys()]) if (known === key || known.startsWith(`${key}/`)) this.folders.delete(known);
    const folder = await this.folder(names.slice(0, -1).join('/'));
    if (!folder) return;
    try {
      await folder.removeEntry(names.at(-1)!, { recursive: true });
    } catch (error) {
      if (!notFound(error)) throw error;
    }
  }
}
