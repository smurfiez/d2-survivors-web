// How the service worker (sw.ts) answers for a stored file: its type, and the byte range a request asks for.

const TYPES: Record<string, string> = {
  json: 'application/json',
  png: 'image/png',
  webp: 'image/webp',
  wav: 'audio/wav',
  m4a: 'audio/mp4',
  ttf: 'font/ttf',
  otf: 'font/otf',
  txt: 'text/plain; charset=utf-8',
};

export function contentType(path: string) {
  return TYPES[path.slice(path.lastIndexOf('.') + 1).toLowerCase()] ?? 'application/octet-stream';
}

/**
 * The first range of a Range header (`bytes=0-`, `bytes=100-199`, `bytes=-500`) in a file of `size` bytes, as
 * [first, last] inclusive; null to answer with the whole file (no range, or one not in bytes), or 'unsatisfiable'.
 */
export function rangeOf(header: string, size: number): [number, number] | null | 'unsatisfiable' {
  const match = /^bytes=(\d*)-(\d*)/.exec(header.trim());
  if (!match || (!match[1] && !match[2])) return null;
  let start: number;
  let end: number;
  if (!match[1]) {
    // The last n bytes.
    const n = Number(match[2]);
    if (!n) return 'unsatisfiable';
    start = Math.max(0, size - n);
    end = size - 1;
  } else {
    start = Number(match[1]);
    end = match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
  }
  if (start >= size || end < start) return 'unsatisfiable';
  return [start, end];
}
