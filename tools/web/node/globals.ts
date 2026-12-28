// What the extraction's modules expect of Node's globals, for its browser workers (HOR-491). Imported first by each
// worker's entry, before any tools/ module evaluates:
//   process.env  the switches the extractors read as they load (png.ts D2_COMPRESSION): fast compression, as the
//                desktop app extracts (the files never leave the player's machine), and WAV audio (a browser has no
//                AAC encoder to run; it plays WAV). No `process.versions`, so StormLib's Emscripten sees a worker.
//   Buffer       Gear's palette and colormaps as base64 (extract-gear.ts), and Tristram's map cut (extract-tristram.ts):
//                bytes from base64 or allocated, printed as base64 (WebBuffer).
const scope = globalThis as unknown as { process?: unknown; Buffer?: unknown };

scope.process ??= { env: { D2_COMPRESSION: 'fast', D2_AUDIO: 'wav' } };

/** Base64 of bytes, as Buffer.from(bytes).toString('base64') gives it. */
export function base64(bytes: Uint8Array) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

/**
 * Node's Buffer as far as the extractors use it: bytes that print as base64 or text. Gear's palette and colormaps
 * (extract-gear.ts), and since HOR-2032 Tristram's map cut (extract-tristram.ts crop), which decodes base64 and
 * allocates (HOR-2344: the website's extraction stopped on "Buffer.alloc is not a function").
 */
class Bytes extends Uint8Array {
  toString(encoding = 'utf8') {
    return encoding === 'base64' ? base64(this) : new TextDecoder().decode(this);
  }
}

export const WebBuffer = {
  from(data: ArrayLike<number> | string, encoding = 'utf8'): Bytes {
    if (typeof data !== 'string') return new Bytes(Uint8Array.from(data));
    if (encoding === 'base64') return new Bytes(Uint8Array.from(atob(data), (c) => c.charCodeAt(0)));
    return new Bytes(new TextEncoder().encode(data));
  },
  alloc(size: number): Bytes {
    return new Bytes(size);
  },
};

scope.Buffer ??= WebBuffer;
