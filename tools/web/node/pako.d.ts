// pako 1.x ships no types; zlib.ts uses its synchronous deflate and inflate, online/src/packed.ts its dictionaries.
declare module 'pako' {
  interface DeflateOptions {
    level?: number;
    memLevel?: number;
    strategy?: number;
    raw?: boolean;
    dictionary?: Uint8Array;
  }
  interface InflateOptions {
    raw?: boolean;
    dictionary?: Uint8Array;
  }
  const pako: {
    deflate(data: Uint8Array, options?: DeflateOptions): Uint8Array;
    inflate(data: Uint8Array, options?: InflateOptions): Uint8Array;
  };
  export default pako;
}
