// A run's logs in R2 (`runs/<account>/<mode>/<run>.json` and `.tail.json`, replays.ts logKey and tailKey), gzipped as
// they're put (HOR-9552: a sample of live's compressed 2.7 times; 1.06 TB of logs on 19 Dec, nearly all of Cloudflare's
// bill). Every reader takes both: the gzipped ones by their first two bytes (1f 8b), never by their metadata alone, and
// the plain JSON every build before put, which no JSON text begins with. The key keeps its `.json`: the sweeps, the
// export and the account's delete find them by it. Only the server reads them (the replay box is handed a job's logs
// in its job, replayer.ts), so readers and writers ship together.

/** What a gzipped log is put as. */
export const GZIP_TYPE = 'application/gzip';

/** Whether `bytes` are gzip's (RFC 1952's magic, 1f 8b). */
export const isGzip = (bytes: Uint8Array) => bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b;

/** `value` as JSON, gzipped: a log as it's put. */
export async function gzipJson(value: unknown): Promise<Uint8Array> {
  const stream = new Blob([JSON.stringify(value)]).stream().pipeThrough(new CompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** A log's text, gzipped or plain. */
export async function logText(object: { arrayBuffer(): Promise<ArrayBuffer> }): Promise<string> {
  const bytes = new Uint8Array(await object.arrayBuffer());
  if (!isGzip(bytes)) return new TextDecoder().decode(bytes);
  return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
}

/** A log read as JSON, gzipped or plain. */
export async function logJson<T>(object: { arrayBuffer(): Promise<ArrayBuffer> }): Promise<T> {
  return JSON.parse(await logText(object)) as T;
}
