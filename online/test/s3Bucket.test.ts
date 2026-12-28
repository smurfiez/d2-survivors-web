// The buckets over R2's S3 API (HOR-8536, s3Bucket.ts): the signature against AWS's own worked example, and the R2Bucket
// calls the server makes against an in-memory S3, keys with slashes and spaces, a list in pages.
import { describe, expect, it } from 'vitest';
import { S3Bucket, sigV4, withS3Buckets } from '../src/s3Bucket.ts';

describe("R2's S3 API as the server's buckets (HOR-8536)", () => {
  it("signs as AWS's example of a GET with a range says (Signature V4, single chunk)", async () => {
    const authorization = await sigV4({
      method: 'GET',
      path: '/test.txt',
      query: {},
      headers: { host: 'examplebucket.s3.amazonaws.com', range: 'bytes=0-9', 'x-amz-content-sha256': 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855', 'x-amz-date': '20130524T000000Z' },
      payloadHash: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
      keyId: 'AKIAIOSFODNN7EXAMPLE',
      secret: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
      region: 'us-east-1',
      service: 's3',
      amzDate: '20130524T000000Z',
    });
    expect(authorization).toBe('AWS4-HMAC-SHA256 Credential=AKIAIOSFODNN7EXAMPLE/20130524/us-east-1/s3/aws4_request, SignedHeaders=host;range;x-amz-content-sha256;x-amz-date, Signature=f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41');
  });

  it('gets, heads, puts, deletes and lists in pages, as an R2Bucket does', async () => {
    const store = new Map<string, { body: Uint8Array; type: string }>();
    const calls: string[] = [];
    const send = async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input));
      const method = init?.method ?? 'GET';
      calls.push(`${method} ${url.pathname}`);
      expect(String((init?.headers as Record<string, string>).authorization)).toMatch(/^AWS4-HMAC-SHA256 Credential=key\/\d{8}\/auto\/s3\/aws4_request/);
      const key = decodeURIComponent(url.pathname.replace(/^\/runs\/?/, ''));
      if (method === 'GET' && !key) {
        const prefix = url.searchParams.get('prefix') ?? '';
        const after = url.searchParams.get('continuation-token') ?? '';
        const keys = [...store.keys()].filter((k) => k.startsWith(prefix) && k > after).sort();
        const page = keys.slice(0, Number(url.searchParams.get('max-keys')));
        const more = keys.length > page.length;
        const xml = `<ListBucketResult>${page.map((k) => `<Contents><Key>${k.replace(/&/g, '&amp;')}</Key><Size>${store.get(k)!.body.length}</Size><ETag>"e-${k}"</ETag><LastModified>2026-11-24T00:00:00.000Z</LastModified></Contents>`).join('')}<IsTruncated>${more}</IsTruncated>${more ? `<NextContinuationToken>${page.at(-1)}</NextContinuationToken>` : ''}</ListBucketResult>`;
        return new Response(xml, { status: 200 });
      }
      const held = store.get(key);
      if (method === 'PUT') {
        store.set(key, { body: new Uint8Array(await new Response(init!.body as BodyInit).arrayBuffer()), type: (init!.headers as Record<string, string>)['content-type'] ?? '' });
        return new Response(null, { status: 200, headers: { etag: `"e-${key}"` } });
      }
      if (method === 'DELETE') {
        store.delete(key);
        return new Response(null, { status: 204 });
      }
      if (!held) return new Response('NoSuchKey', { status: 404 });
      const headers = { etag: `"e-${key}"`, 'content-length': String(held.body.length), 'content-type': held.type, 'last-modified': 'Mon, 24 Nov 2026 00:00:00 GMT' };
      return new Response(method === 'HEAD' ? null : held.body, { status: 200, headers });
    };
    const bucket = new S3Bucket('acct', 'runs', 'key', 'secret', send as typeof fetch);
    const key = 'runs/aAccount/softcore/r one.json';
    await bucket.put(key, JSON.stringify({ turns: 'log' }), { httpMetadata: { contentType: 'application/json' } });
    expect(calls.at(-1)).toBe('PUT /runs/runs/aAccount/softcore/r%20one.json');
    // A get answers the object with its body, as R2's does (a head's alone has none; objectOf's type says only the metadata).
    const got = (await bucket.get(key)) as unknown as R2ObjectBody | null;
    if (!got) throw new Error('the get answered nothing');
    expect(await got.json()).toEqual({ turns: 'log' });
    expect(got.etag).toBe(`e-${key}`);
    expect(got.httpMetadata?.contentType).toBe('application/json');
    expect(await new Response(got.body).text()).toBe('{"turns":"log"}');
    expect((await bucket.head(key))!.size).toBe(15);
    expect(await bucket.get('runs/none.json')).toBeNull();
    expect(await bucket.head('runs/none.json')).toBeNull();
    for (let i = 0; i < 5; i++) await bucket.put(`kits/2026112${i}.1.json`, new Uint8Array([i]));
    const first = await bucket.list({ prefix: 'kits/', limit: 3 });
    expect(first.objects.map((o) => o.key)).toEqual(['kits/20261120.1.json', 'kits/20261121.1.json', 'kits/20261122.1.json']);
    expect(first.truncated).toBe(true);
    const second = await bucket.list({ prefix: 'kits/', limit: 3, cursor: first.cursor });
    expect(second.objects.map((o) => o.key)).toEqual(['kits/20261123.1.json', 'kits/20261124.1.json']);
    expect(second.truncated).toBe(false);
    await bucket.delete(['kits/20261120.1.json', 'kits/20261121.1.json']);
    expect((await bucket.list({ prefix: 'kits/' })).objects).toHaveLength(3);
  });

  it('changes nothing without its key (Cloudflare, the tests); with it, RUNS and TABLES are the S3 buckets', () => {
    const env = { RUNS: 'r2', TABLES: 't2', DB: 'db' };
    expect(withS3Buckets(env)).toBe(env);
    const box = withS3Buckets({ ...env, R2_S3_ACCOUNT: 'a', R2_S3_KEY_ID: 'k', R2_S3_SECRET: 's', R2_RUNS_BUCKET: 'd2s-online-runs-live', R2_TABLES_BUCKET: 'd2s-online-tables-live' });
    expect(box.RUNS).toBeInstanceOf(S3Bucket);
    expect(box.TABLES).toBeInstanceOf(S3Bucket);
    expect(box.DB).toBe('db');
  });
  it('gives up on R2 that never answers (6 Dec), naming the call, and keeps a slow answer that comes in time', async () => {
    const never = (() => new Promise<Response>(() => undefined)) as typeof fetch;
    const warned: string[] = [];
    const warn = console.warn;
    console.warn = (line: string) => warned.push(String(line));
    try {
      await expect(new S3Bucket('acct', 'runs', 'key', 'secret', never, 30).get('runs/a/softcore/r.json')).rejects.toThrow('R2 (S3) GET runs/a/softcore/r.json: no answer in 0 s');
    } finally {
      console.warn = warn;
    }
    expect(warned).toEqual(['[deadline] R2 (S3) GET runs/a/softcore/r.json: no answer in 0 s']);
    const slow = (() => new Promise<Response>((done) => setTimeout(() => done(new Response('body', { status: 200, headers: { etag: '"e"' } })), 10))) as typeof fetch;
    const got = (await new S3Bucket('acct', 'runs', 'key', 'secret', slow, 1000).get('k')) as unknown as R2ObjectBody;
    expect(await got.text()).toBe('body');
  });
});
