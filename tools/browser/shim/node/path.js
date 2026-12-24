// Minimal POSIX `path` implementation for the browser shim.

export const sep = "/";
export const delimiter = ":";

function assertPath(p) {
  if (typeof p !== "string") throw new TypeError(`path: expected string, got ${typeof p}`);
}

export function normalize(p) {
  assertPath(p);
  if (p === "") return ".";
  const absolute = p.startsWith("/");
  const parts = [];
  for (const seg of p.split("/")) {
    if (seg === "" || seg === ".") continue;
    if (seg === "..") {
      if (parts.length && parts[parts.length - 1] !== "..") parts.pop();
      else if (!absolute) parts.push("..");
    } else {
      parts.push(seg);
    }
  }
  const out = parts.join("/");
  if (!out) return absolute ? "/" : ".";
  const trailing = p.endsWith("/") && !out.endsWith("/");
  return (absolute ? "/" : "") + out + (trailing ? "/" : "");
}

export function isAbsolute(p) {
  assertPath(p);
  return p.startsWith("/");
}

export function join(...parts) {
  const filtered = parts.filter((p) => {
    assertPath(p);
    return p.length > 0;
  });
  if (!filtered.length) return ".";
  return normalize(filtered.join("/"));
}

export function resolve(...parts) {
  let resolved = "";
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i];
    assertPath(p);
    if (!p) continue;
    resolved = resolved ? `${p}/${resolved}` : p;
    if (p.startsWith("/")) break;
  }
  if (!resolved) return "/";
  return normalize(resolved.startsWith("/") ? resolved : `/${resolved}`);
}

export function dirname(p) {
  assertPath(p);
  if (p === "") return ".";
  const noTrail = p.replace(/\/+$/, "");
  if (noTrail === "") return "/";
  const idx = noTrail.lastIndexOf("/");
  if (idx === -1) return ".";
  if (idx === 0) return "/";
  return noTrail.slice(0, idx);
}

export function basename(p, ext) {
  assertPath(p);
  if (ext !== undefined) assertPath(ext);
  const noTrail = p.replace(/\/+$/, "");
  if (noTrail === "") return "";
  const base = noTrail.slice(noTrail.lastIndexOf("/") + 1);
  return ext && base.endsWith(ext) && base !== ext ? base.slice(0, -ext.length) : base;
}

export function extname(p) {
  assertPath(p);
  const base = basename(p);
  const idx = base.lastIndexOf(".");
  return idx <= 0 ? "" : base.slice(idx);
}

export function relative(from, to) {
  assertPath(from);
  assertPath(to);
  const f = resolve(from).split("/").filter(Boolean);
  const t = resolve(to).split("/").filter(Boolean);
  let i = 0;
  while (i < f.length && i < t.length && f[i] === t[i]) i++;
  return [...f.slice(i).map(() => ".."), ...t.slice(i)].join("/") || "";
}

export function parse(p) {
  assertPath(p);
  const root = isAbsolute(p) ? "/" : "";
  const base = basename(p);
  const dir = dirname(p);
  const ext = extname(p);
  return { root, dir: dir === "." && root === "" ? "" : dir, base, ext, name: base.slice(0, base.length - ext.length) };
}

export function format(obj) {
  const dir = obj.dir || obj.root || "";
  const base = obj.base || `${obj.name || ""}${obj.ext || ""}`;
  if (!dir) return base;
  return dir === obj.root ? dir + base : `${dir}/${base}`;
}

const path = {
  sep,
  delimiter,
  normalize,
  isAbsolute,
  join,
  resolve,
  dirname,
  basename,
  extname,
  relative,
  parse,
  format,
};
path.posix = path;
export default path;
