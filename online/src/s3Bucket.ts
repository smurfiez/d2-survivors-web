// The buckets over R2's S3 API (HOR-8536, deploy/selfhost.md "The buckets stay on R2"): on our own box the runs' logs
// (124 GB on 24 Nov, ~37 GB more a day) can't live on its disk, so the Worker's RUNS and TABLES stay Cloudflare's R2
// buckets, reached by R2's S3 API with a bucket-scoped key. Where R2_S3_KEY_ID is set (the box's env file alone), the env
// the Worker and its objects read has RUNS and TABLES as S3Bucket below, the same calls the code makes of an R2Bucket:
// get, head, put, delete, list. Elsewhere (Cloudflare, the tests) the env is as it was.
//
// Signed with AWS Signature V4 (region "auto", service "s3"), its payload unsigned (R2 takes UNSIGNED-PAYLOAD), so a put
// never hashes its body.

import { within } from './deadline.ts';

/** What the env carries for it: R2_S3_ACCOUNT (Cloudflare's account id), the key, and each binding's bucket. */
export interface S3Env {
  R2_S3_ACCOUNT?: string;
  R2_S3_KEY_ID?: string;
  R2_S3_SECRET?: string;
  R2_RUNS_BUCKET?: string;
  R2_TABLES_BUCKET?: string;
}

/**
 * How long one try of a call to R2 is waited on, its answer read whole (6 Dec: an account's turn waits on it, and one
 * that waited for good held the account till a restart). R2's slowest answers are a few seconds.
 */
export const S3_CALL_MS = 30_000;
/** The statuses whose answer has no body (a Response made with one throws). */
const NO_BODY = new Set([101, 204, 205, 304]);

const enc = new TextEncoder();
const hex = (bytes: ArrayBuffer) => [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');
const sha256 = async (text: string) => hex(await crypto.subtle.digest('SHA-256', enc.encode(text)));
async function hmac(key: ArrayBuffer | Uint8Array, text: string): Promise<ArrayBuffer> {
  const k = await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return crypto.subtle.sign('HMAC', k, enc.encode(text));
}
/** S3's URI encoding: every byte but the unreserved ones, a path's slashes kept where `path`. */
export function uriEncode(text: string, path = false): string {
  return [...enc.encode(text)].map((b) => {
    const c = String.fromCharCode(b);
    if (/[A-Za-z0-9\-_.~]/.test(c) || (path && c === '/')) return c;
    return `%${b.toString(16).toUpperCase().padStart(2, '0')}`;
  }).join('');
}

/**
 * The Authorization header of an AWS SigV4 request. `headers` are the ones signed (host and x-amz-date among them,
 * lowercase names); `query` unsorted. Exported for its test against AWS's own example.
 */
export async function sigV4(o: { method: string; path: string; query: Record<string, string>; headers: Record<string, string>; payloadHash: string; keyId: string; secret: string; region: string; service: string; amzDate: string }): Promise<string> {
  const day = o.amzDate.slice(0, 8);
  const names = Object.keys(o.headers).map((h) => h.toLowerCase()).sort();
  const lower = Object.fromEntries(Object.entries(o.headers).map(([k, v]) => [k.toLowerCase(), v]));
  const canonical = [
    o.method,
    uriEncode(o.path, true),
    Object.keys(o.query).sort().map((k) => `${uriEncode(k)}=${uriEncode(o.query[k])}`).join('&'),
    names.map((h) => `${h}:${String(lower[h]).trim()}\n`).join(''),
    names.join(';'),
    o.payloadHash,
  ].join('\n');
  const scope = `${day}/${o.region}/${o.service}/aws4_request`;
  const toSign = ['AWS4-HMAC-SHA256', o.amzDate, scope, await sha256(canonical)].join('\n');
  let key = await hmac(enc.encode(`AWS4${o.secret}`), day);
  key = await hmac(key, o.region);
  key = await hmac(key, o.service);
  key = await hmac(key, 'aws4_request');
  return `AWS4-HMAC-SHA256 Credential=${o.keyId}/${scope}, SignedHeaders=${names.join(';')}, Signature=${hex(await hmac(key, toSign))}`;
}

type Body = string | ArrayBuffer | ArrayBufferView | null | undefined;
type Meta = { key: string; size: number; etag: string; httpEtag: string; uploaded: Date; httpMetadata: { contentType?: string } };

/** An R2 object as the code reads one: its metadata, and its body read whole (logs, sims and kits are MBs at most). */
function objectOf(key: string, response: Response, bytes: ArrayBuffer | null) {
  const etag = (response.headers.get('etag') ?? '').replace(/"/g, '');
  const meta: Meta = {
    key,
    size: bytes ? bytes.byteLength : Number(response.headers.get('content-length') ?? 0),
    etag,
    httpEtag: `"${etag}"`,
    uploaded: new Date(response.headers.get('last-modified') ?? Date.now()),
    httpMetadata: { contentType: response.headers.get('content-type') ?? undefined },
  };
  if (!bytes) return meta;
  return {
    ...meta,
    get body() {
      return new Response(bytes).body;
    },
    bodyUsed: false,
    arrayBuffer: async () => bytes,
    text: async () => new TextDecoder().decode(bytes),
    json: async () => JSON.parse(new TextDecoder().decode(bytes)),
    blob: async () => new Blob([bytes]),
  };
}

const xmlAll = (xml: string, tag: string) => [...xml.matchAll(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, 'g'))].map((m) => m[1]);
const xmlOne = (xml: string, tag: string) => xmlAll(xml, tag)[0];
const unxml = (text: string) => text.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

/** R2's S3 API as an R2Bucket, for the calls the online server makes. */
export class S3Bucket {
  // Plain fields, not constructor parameter properties: Node's type stripping (tools run .ts directly) refuses those.
  private readonly account: string;
  private readonly bucket: string;
  private readonly keyId: string;
  private readonly secret: string;
  private readonly send: typeof fetch;
  private readonly limitMs: number;

  constructor(account: string, bucket: string, keyId: string, secret: string, send: typeof fetch = (input, init) => fetch(input, init), limitMs = S3_CALL_MS) {
    this.account = account;
    this.bucket = bucket;
    this.keyId = keyId;
    this.secret = secret;
    this.send = send;
    this.limitMs = limitMs;
  }

  private async call(method: string, key: string, query: Record<string, string> = {}, body?: Body, contentType?: string): Promise<Response> {
    const host = `${this.account}.r2.cloudflarestorage.com`;
    const path = `/${this.bucket}${key ? `/${key}` : ''}`;
    const amzDate = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
    const signed: Record<string, string> = { host, 'x-amz-content-sha256': 'UNSIGNED-PAYLOAD', 'x-amz-date': amzDate };
    const authorization = await sigV4({ method, path, query, headers: signed, payloadHash: 'UNSIGNED-PAYLOAD', keyId: this.keyId, secret: this.secret, region: 'auto', service: 's3', amzDate });
    const qs = Object.keys(query).sort().map((k) => `${uriEncode(k)}=${uriEncode(query[k])}`).join('&');
    const headers: Record<string, string> = { 'x-amz-content-sha256': 'UNSIGNED-PAYLOAD', 'x-amz-date': amzDate, authorization, ...(contentType && { 'content-type': contentType }) };
    // Tried again on R2's own refusals (a 5xx or a 429), never on a 4xx answer that means what it says. Each try given
    // up on past `limitMs`, its answer read whole within it (deadline.ts): one that never comes back fails, and is
    // not tried again (an object's turn waits on it).
    for (let tried = 0; ; tried++) {
      const response = await within(`R2 (S3) ${method} ${key || '(list)'}`, this.limitMs, async (signal) => {
        const answer = await this.send(`https://${host}${uriEncode(path, true)}${qs ? `?${qs}` : ''}`, { method, headers, body: body as BodyInit | null | undefined, signal });
        const bytes = method === 'HEAD' || NO_BODY.has(answer.status) ? null : await answer.arrayBuffer();
        return new Response(bytes, { status: answer.status, statusText: answer.statusText, headers: answer.headers });
      });
      if ((response.status < 500 && response.status !== 429) || tried >= 3) return response;
      await new Promise((done) => setTimeout(done, 200 * 2 ** tried));
    }
  }

  private static async fail(what: string, response: Response): Promise<never> {
    throw new Error(`R2 (S3) ${what}: ${response.status} ${(await response.text()).slice(0, 200)}`);
  }

  async get(key: string) {
    const response = await this.call('GET', key);
    if (response.status === 404) return null;
    if (!response.ok) return S3Bucket.fail(`get ${key}`, response);
    return objectOf(key, response, await response.arrayBuffer());
  }

  async head(key: string) {
    const response = await this.call('HEAD', key);
    if (response.status === 404) return null;
    if (!response.ok) return S3Bucket.fail(`head ${key}`, response);
    return objectOf(key, response, null);
  }

  async put(key: string, value: Body, options: { httpMetadata?: { contentType?: string } } = {}) {
    const response = await this.call('PUT', key, {}, value ?? '', options.httpMetadata?.contentType);
    if (!response.ok) return S3Bucket.fail(`put ${key}`, response);
    const size = typeof value === 'string' ? enc.encode(value).byteLength : value ? (value as ArrayBuffer).byteLength : 0;
    const etag = (response.headers.get('etag') ?? '').replace(/"/g, '');
    return { key, size, etag, httpEtag: `"${etag}"`, uploaded: new Date(), httpMetadata: options.httpMetadata ?? {} };
  }

  async delete(keys: string | string[]) {
    for (const key of Array.isArray(keys) ? keys : [keys]) {
      const response = await this.call('DELETE', key);
      if (!response.ok && response.status !== 404) return S3Bucket.fail(`delete ${key}`, response);
    }
  }

  async list(options: { prefix?: string; cursor?: string; limit?: number } = {}) {
    const query: Record<string, string> = { 'list-type': '2', 'max-keys': String(Math.min(options.limit ?? 1000, 1000)) };
    if (options.prefix) query.prefix = options.prefix;
    if (options.cursor) query['continuation-token'] = options.cursor;
    const response = await this.call('GET', '', query);
    if (!response.ok) return S3Bucket.fail(`list ${options.prefix ?? ''}`, response);
    const xml = await response.text();
    const objects = xmlAll(xml, 'Contents').map((c) => {
      const etag = unxml(xmlOne(c, 'ETag') ?? '').replace(/"/g, '');
      return { key: unxml(xmlOne(c, 'Key') ?? ''), size: Number(xmlOne(c, 'Size') ?? 0), etag, httpEtag: `"${etag}"`, uploaded: new Date(xmlOne(c, 'LastModified') ?? 0), httpMetadata: {} };
    });
    const truncated = xmlOne(xml, 'IsTruncated') === 'true';
    const next = xmlOne(xml, 'NextContinuationToken');
    return { objects, truncated, ...(truncated && next ? { cursor: unxml(next) } : {}), delimitedPrefixes: [] as string[] };
  }
}

const wrapped = new WeakMap<object, object>();

/** `env` with RUNS and TABLES over R2's S3 API where its key is set (our box); otherwise `env` itself. */
export function withS3Buckets<E extends object>(env: E): E {
  const e = env as E & S3Env;
  if (!e.R2_S3_KEY_ID || !e.R2_S3_SECRET || !e.R2_S3_ACCOUNT) return env;
  const kept = wrapped.get(env);
  if (kept) return kept as E;
  const buckets: Record<string, S3Bucket> = {};
  if (e.R2_RUNS_BUCKET) buckets.RUNS = new S3Bucket(e.R2_S3_ACCOUNT, e.R2_RUNS_BUCKET, e.R2_S3_KEY_ID, e.R2_S3_SECRET);
  if (e.R2_TABLES_BUCKET) buckets.TABLES = new S3Bucket(e.R2_S3_ACCOUNT, e.R2_TABLES_BUCKET, e.R2_S3_KEY_ID, e.R2_S3_SECRET);
  const view = new Proxy(env, { get: (target, key) => (typeof key === 'string' && key in buckets ? buckets[key] : Reflect.get(target, key)) });
  wrapped.set(env, view);
  return view;
}
