// An Emscripten file system over a FileSource (tools/casc/source.ts), so StormLib's WASM reads a classic install's
// MPQs straight from the files a browser handed over (HOR-491). It does what Emscripten's WORKERFS does for Blobs,
// which StormJS's build leaves out: a read-only folder of files whose bytes are read synchronously, by range, when
// StormLib asks for them. Nothing is copied into WASM memory but the ranges read.
//
// Written for the Emscripten StormJS 0.4 is built with (its FS API: FS.createNode, FS.ErrnoError, node_ops and
// stream_ops); Node mounts the install with NODEFS instead (mpq.ts).
import type { ByteSource, FileSource } from './casc/source.ts';

const DIR_MODE = 0o40000 | 0o777;
const FILE_MODE = 0o100000 | 0o444;
/** Emscripten's (WASI) errno codes. */
const ENOENT = 44;
const EPERM = 63;
const EIO = 29;
const EINVAL = 28;

/** The part of Emscripten's FS this uses. */
export interface EmscriptenFs {
  createNode(parent: FsNode | null, name: string, mode: number, dev: number): FsNode;
  isFile(mode: number): boolean;
  ErrnoError: new (errno: number) => Error;
}

export interface FsNode {
  id: number;
  name: string;
  mode: number;
  mount?: unknown;
  node_ops?: unknown;
  stream_ops?: unknown;
  timestamp?: number;
  size?: number;
  contents?: ByteSource | Record<string, FsNode>;
}

interface Stream {
  node: FsNode;
  position: number;
}

/**
 * The mount's options: the source, and which of its files (paths in it) to show at the mount's top, under what name.
 * A read that throws reaches StormLib as EIO, which only says it failed; `onError` hears what the source threw (its
 * code and file, HOR-820), for the caller to throw instead.
 */
export interface SourceFsOptions {
  source: FileSource;
  files: { path: string; name: string }[];
  onError?: (error: unknown) => void;
}

/** A file system type for FS.mount(type, options, mountpoint), reading from `options.source`. */
export function sourceFs(FS: EmscriptenFs) {
  const fail = (errno: number) => {
    throw new FS.ErrnoError(errno);
  };
  const createNode = (parent: FsNode | null, name: string, mode: number, contents: ByteSource | null, mount: unknown) => {
    const node = FS.createNode(parent, name, mode, 0);
    node.mode = mode;
    node.node_ops = nodeOps;
    node.stream_ops = streamOps;
    node.timestamp = Date.now();
    if (mount) node.mount = mount;
    if (contents) {
      node.size = contents.size;
      node.contents = contents;
    } else {
      node.size = 4096;
      node.contents = {};
    }
    if (parent) (parent.contents as Record<string, FsNode>)[name] = node;
    return node;
  };
  const nodeOps = {
    getattr(node: FsNode) {
      const at = new Date(node.timestamp ?? 0);
      return { dev: 1, ino: node.id, mode: node.mode, nlink: 1, uid: 0, gid: 0, rdev: 0, size: node.size, atime: at, mtime: at, ctime: at, blksize: 4096, blocks: Math.ceil((node.size ?? 0) / 4096) };
    },
    setattr(node: FsNode, attr: { mode?: number; timestamp?: number }) {
      if (attr.mode !== undefined) node.mode = attr.mode;
      if (attr.timestamp !== undefined) node.timestamp = attr.timestamp;
    },
    lookup: () => fail(ENOENT),
    mknod: () => fail(EPERM),
    rename: () => fail(EPERM),
    unlink: () => fail(EPERM),
    rmdir: () => fail(EPERM),
    readdir(node: FsNode) {
      return ['.', '..', ...Object.keys(node.contents as Record<string, FsNode>)];
    },
    symlink: () => fail(EPERM),
    readlink: () => fail(EPERM),
  };
  const streamOps = {
    read(stream: Stream, buffer: Uint8Array, offset: number, length: number, position: number) {
      const file = stream.node.contents as ByteSource;
      if (position >= file.size) return 0;
      let bytes: Uint8Array;
      try {
        bytes = file.read(position, Math.min(length, file.size - position));
      } catch (error) {
        // Anything but an ErrnoError would abort the WASM for good.
        (stream.node.mount as { opts?: SourceFsOptions } | undefined)?.opts?.onError?.(error);
        return fail(EIO);
      }
      buffer.set(bytes, offset);
      return bytes.length;
    },
    write: () => fail(EIO),
    llseek(stream: Stream, offset: number, whence: number) {
      let position = offset;
      if (whence === 1) position += stream.position;
      else if (whence === 2 && FS.isFile(stream.node.mode)) position += stream.node.size ?? 0;
      if (position < 0) fail(EINVAL);
      return position;
    },
  };
  return {
    mount(mount: { opts: SourceFsOptions }) {
      const { source, files } = mount.opts;
      const root = createNode(null, '/', DIR_MODE, null, null);
      for (const { path, name } of files) {
        const file = source.open(path);
        if (file) createNode(root, name, FILE_MODE, file, mount);
      }
      return root;
    },
  };
}
