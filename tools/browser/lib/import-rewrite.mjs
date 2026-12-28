// Rewrites Node builtin imports in the replay kit worker source to the
// browser shims served under /shim/node/<name>.js.
//
// Pure string transform over `from "<spec>"` / `from '<spec>'` occurrences.
// Only the shimmed names are mapped; everything else is left untouched.

export const SHIM_NAMES = new Set([
  "fs",
  "path",
  "url",
  "zlib",
  "timers",
  "os",
  "worker_threads",
  "child_process",
  "readline",
  "crypto",
  "process",
]);

const FROM_RE = /\bfrom(\s*)(["'])((?:node:)?[^"'\n]+)\2/g;

function shimSpecifier(spec) {
  const name = spec.startsWith("node:") ? spec.slice("node:".length) : spec;
  return SHIM_NAMES.has(name) ? `/shim/node/${name}.js` : null;
}

export function rewriteNodeImports(source) {
  return source.replace(FROM_RE, (match, space, quote, spec) => {
    const mapped = shimSpecifier(spec);
    return mapped === null ? match : `from${space}${quote}${mapped}${quote}`;
  });
}

export default rewriteNodeImports;
