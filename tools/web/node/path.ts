// node:path for the extraction's browser workers: POSIX paths, as the stored files are named (tools/web/node/fs.ts).
export const sep = '/';

export function normalize(path: string) {
  const absolute = path.startsWith('/');
  const parts: string[] = [];
  for (const part of path.split('/')) {
    if (!part || part === '.') continue;
    if (part === '..' && parts.length && parts.at(-1) !== '..') parts.pop();
    else if (part !== '..' || !absolute) parts.push(part);
  }
  const joined = parts.join('/');
  return absolute ? `/${joined}` : joined || '.';
}

export function join(...parts: string[]) {
  return normalize(parts.filter(Boolean).join('/'));
}

export const resolve = join;

export function dirname(path: string) {
  const cut = normalize(path).lastIndexOf('/');
  return cut < 0 ? '.' : cut === 0 ? '/' : normalize(path).slice(0, cut);
}

export function basename(path: string, ext = '') {
  const name = normalize(path).split('/').pop() ?? '';
  return ext && name.endsWith(ext) ? name.slice(0, -ext.length) : name;
}

export function extname(path: string) {
  const name = basename(path);
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(dot) : '';
}

export default { sep, normalize, join, resolve, dirname, basename, extname };
