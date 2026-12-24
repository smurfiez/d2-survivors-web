// Replay kit pack parsing and an in-memory VFS over the unpacked kit files.
// Pack layout matches the desktop kitPack.ts (d2s-replay-kit/1):
//   gzip(JSON.stringify({ format: "d2s-replay-kit/1", build, files: { [kitRelativePath]: base64 } }))

export const KIT_FORMAT = "d2s-replay-kit/1";
const KIT_UNPACKED_MOST = 256 * 1024 * 1024;

function safeKitPath(path) {
  if (!path || path.length > 200 || path.startsWith("/") || path.includes("\\") || /^[A-Za-z]:/.test(path)) return false;
  return path.split("/").every((part) => part !== "" && part !== "." && part !== ".." && !/[\0:*?"<>|]/.test(part));
}

// --- sync gzip inflate (RFC 1951/1952), browser-safe, no dependencies ---

function buildHuffman(lengths) {
  const count = new Uint16Array(16);
  for (let i = 0; i < lengths.length; i++) count[lengths[i]]++;
  count[0] = 0;
  const offs = new Uint16Array(16);
  for (let i = 1; i < 16; i++) offs[i] = offs[i - 1] + count[i - 1];
  const symbols = new Uint16Array(lengths.length);
  for (let sym = 0; sym < lengths.length; sym++) {
    const len = lengths[sym];
    if (len) symbols[offs[len]++] = sym;
  }
  return { count, symbols };
}

const fixedLit = (() => {
  const lengths = new Uint8Array(288);
  for (let i = 0; i <= 143; i++) lengths[i] = 8;
  for (let i = 144; i <= 255; i++) lengths[i] = 9;
  for (let i = 256; i <= 279; i++) lengths[i] = 7;
  for (let i = 280; i <= 287; i++) lengths[i] = 8;
  return buildHuffman(lengths);
})();
const fixedDist = buildHuffman(new Uint8Array(32).fill(5));

const LENGTH_BASE = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
const LENGTH_EXTRA = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
const DIST_BASE = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
const DIST_EXTRA = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
const CL_ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];

function inflateGzip(data) {
  if (!(data instanceof Uint8Array)) data = new Uint8Array(data);
  if (data.length < 18 || data[0] !== 0x1f || data[1] !== 0x8b || data[2] !== 8) {
    throw new Error("not a replay kit");
  }
  const flags = data[3];
  let p = 10;
  if (flags & 4) {
    const xlen = data[p] | (data[p + 1] << 8);
    p += 2 + xlen;
  }
  if (flags & 8) {
    while (p < data.length && data[p] !== 0) p++;
    p++;
  }
  if (flags & 16) {
    while (p < data.length && data[p] !== 0) p++;
    p++;
  }
  if (flags & 2) p += 2;
  if (p > data.length) throw new Error("not a replay kit");

  let out = new Uint8Array(Math.max(1024, data.length * 4));
  let outLen = 0;
  const ensure = (extra) => {
    if (outLen + extra <= out.length) return;
    let cap = out.length;
    while (cap < outLen + extra) cap *= 2;
    if (cap > KIT_UNPACKED_MOST * 2) throw new Error("the kit unpacks past its most");
    const next = new Uint8Array(cap);
    next.set(out.subarray(0, outLen));
    out = next;
  };

  let bitBuf = 0;
  let bitCnt = 0;
  const bits = (n) => {
    if (n === 0) return 0;
    while (bitCnt < n) {
      if (p >= data.length) throw new Error("truncated gzip stream");
      bitBuf |= data[p++] << bitCnt;
      bitCnt += 8;
    }
    const v = bitBuf & ((1 << n) - 1);
    bitBuf >>>= n;
    bitCnt -= n;
    return v;
  };
  const decode = (h) => {
    let code = 0;
    let first = 0;
    let index = 0;
    for (let len = 1; len <= 15; len++) {
      code |= bits(1);
      const count = h.count[len];
      if (code - count < first) return h.symbols[index + (code - first)];
      index += count;
      first += count;
      first <<= 1;
      code <<= 1;
    }
    throw new Error("bad huffman code");
  };

  const decodeBlock = (lit, dist) => {
    for (;;) {
      const sym = decode(lit);
      if (sym < 256) {
        ensure(1);
        out[outLen++] = sym;
      } else if (sym === 256) {
        return;
      } else {
        const li = sym - 257;
        if (li >= LENGTH_BASE.length) throw new Error("bad length symbol");
        const len = LENGTH_BASE[li] + bits(LENGTH_EXTRA[li]);
        const di = decode(dist);
        if (di >= DIST_BASE.length) throw new Error("bad distance symbol");
        const distance = DIST_BASE[di] + bits(DIST_EXTRA[di]);
        if (distance > outLen) throw new Error("bad distance");
        ensure(len);
        for (let i = 0; i < len; i++) {
          out[outLen] = out[outLen - distance];
          outLen++;
        }
      }
    }
  };

  let final;
  do {
    final = bits(1);
    const type = bits(2);
    if (type === 0) {
      bitBuf = 0;
      bitCnt = 0;
      if (p + 4 > data.length) throw new Error("truncated gzip stream");
      const len = data[p] | (data[p + 1] << 8);
      const nlen = data[p + 2] | (data[p + 3] << 8);
      if ((len ^ 0xffff) !== nlen) throw new Error("bad stored block");
      p += 4;
      if (p + len > data.length) throw new Error("truncated gzip stream");
      ensure(len);
      out.set(data.subarray(p, p + len), outLen);
      outLen += len;
      p += len;
    } else if (type === 1) {
      decodeBlock(fixedLit, fixedDist);
    } else if (type === 2) {
      const hlit = bits(5) + 257;
      const hdist = bits(5) + 1;
      const hclen = bits(4) + 4;
      const clLens = new Uint8Array(19);
      for (let i = 0; i < hclen; i++) clLens[CL_ORDER[i]] = bits(3);
      const clHuff = buildHuffman(clLens);
      const lengths = new Uint8Array(hlit + hdist);
      let i = 0;
      while (i < lengths.length) {
        const sym = decode(clHuff);
        if (sym < 16) {
          lengths[i++] = sym;
        } else if (sym === 16) {
          if (i === 0) throw new Error("bad code lengths");
          const prev = lengths[i - 1];
          const rep = 3 + bits(2);
          for (let r = 0; r < rep; r++) lengths[i++] = prev;
        } else if (sym === 17) {
          const rep = 3 + bits(3);
          i += rep;
        } else if (sym === 18) {
          const rep = 11 + bits(7);
          i += rep;
        } else {
          throw new Error("bad code lengths");
        }
      }
      if (i !== lengths.length) throw new Error("bad code lengths");
      decodeBlock(buildHuffman(lengths.subarray(0, hlit)), buildHuffman(lengths.subarray(hlit)));
    } else {
      throw new Error("invalid block type");
    }
  } while (!final);

  // ISIZE check (last 4 bytes of the gzip trailer, mod 2^32).
  const t = data.length - 4;
  const isize = (data[t] | (data[t + 1] << 8) | (data[t + 2] << 16) | (data[t + 3] << 24)) >>> 0;
  if (isize !== (outLen >>> 0)) throw new Error("gzip length mismatch");

  return out.subarray(0, outLen);
}

function decodeBase64(b64) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

export function parseKitPack(bytes) {
  let kit;
  try {
    kit = JSON.parse(new TextDecoder().decode(inflateGzip(bytes)));
  } catch (err) {
    if (err && err.message === "not a replay kit") throw err;
    throw err;
  }
  if (
    !kit ||
    typeof kit !== "object" ||
    kit.format !== KIT_FORMAT ||
    typeof kit.build !== "string" ||
    !/^(\d{8}\.\d{1,4}|dev)$/.test(kit.build) ||
    !kit.files ||
    typeof kit.files !== "object"
  ) {
    throw new Error("not a replay kit");
  }
  for (const path of Object.keys(kit.files)) {
    if (!safeKitPath(path)) throw new Error(`a kit's path leaves its folder: ${JSON.stringify(path)}`);
    if (typeof kit.files[path] !== "string") throw new Error("not a replay kit");
  }
  for (const needed of ["kit.json", "modules.json.gz", "tools/replay/worker.cjs"]) {
    if (typeof kit.files[needed] !== "string") {
      throw new Error("the kit lacks its worker, its modules or its kit.json");
    }
  }
  const files = new Map();
  let total = 0;
  for (const [path, b64] of Object.entries(kit.files)) {
    const fileBytes = decodeBase64(b64);
    total += fileBytes.length;
    if (total > KIT_UNPACKED_MOST) throw new Error("the kit unpacks past its most");
    files.set(path, fileBytes);
  }
  const named = JSON.parse(new TextDecoder().decode(files.get("kit.json")));
  if (named.build !== kit.build) {
    throw new Error(`the kit says build ${kit.build}, its kit.json ${named.build}`);
  }
  return { format: kit.format, build: kit.build, files };
}

function normalizePath(path) {
  const parts = [];
  for (const part of String(path).replace(/\\/g, "/").split("/")) {
    if (part === "" || part === ".") continue;
    if (part === "..") {
      parts.pop();
    } else {
      parts.push(part);
    }
  }
  return "/" + parts.join("/");
}

function fsError(message, code) {
  const err = new Error(message);
  err.code = code;
  return err;
}

export function createVfs(files) {
  const fileMap = new Map();
  const dirMap = new Map([["/", new Set()]]);
  const addDir = (dir) => {
    if (dirMap.has(dir)) return;
    dirMap.set(dir, new Set());
    const parent = dir === "/" ? "/" : dir.slice(0, dir.lastIndexOf("/")) || "/";
    addDir(parent);
    dirMap.get(parent).add(dir.slice(dir.lastIndexOf("/") + 1));
  };
  for (const [rawPath, data] of files) {
    const path = normalizePath(rawPath);
    if (path === "/") continue;
    const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
    fileMap.set(path, bytes);
    const dir = path.slice(0, path.lastIndexOf("/")) || "/";
    addDir(dir);
    const name = path.slice(path.lastIndexOf("/") + 1);
    addDir(dir);
    dirMap.get(dir).add(name);
  }

  return {
    readFileSync(path) {
      const p = normalizePath(path);
      if (dirMap.has(p)) throw fsError(`EISDIR: illegal operation on a directory, read '${p}'`, "EISDIR");
      const data = fileMap.get(p);
      if (!data) throw fsError(`ENOENT: no such file or directory, open '${p}'`, "ENOENT");
      return data.slice();
    },
    existsSync(path) {
      const p = normalizePath(path);
      return fileMap.has(p) || dirMap.has(p);
    },
    readdirSync(path) {
      const p = normalizePath(path);
      const dir = dirMap.get(p);
      if (!dir) {
        if (fileMap.has(p)) throw fsError(`ENOTDIR: not a directory, scandir '${p}'`, "ENOTDIR");
        throw fsError(`ENOENT: no such file or directory, scandir '${p}'`, "ENOENT");
      }
      return [...dir].sort();
    },
    statSync(path) {
      const p = normalizePath(path);
      const data = fileMap.get(p);
      if (data) {
        return {
          isFile: () => true,
          isDirectory: () => false,
          isSymbolicLink: () => false,
          size: data.length,
        };
      }
      if (dirMap.has(p)) {
        return {
          isFile: () => false,
          isDirectory: () => true,
          isSymbolicLink: () => false,
          size: 0,
        };
      }
      throw fsError(`ENOENT: no such file or directory, stat '${p}'`, "ENOENT");
    },
  };
}
