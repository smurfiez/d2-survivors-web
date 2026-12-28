// R2's S3 API as the box's server reaches it (HOR-8536, deploy/selfhost.md "The buckets stay on R2"): the key works on a
// bucket, and what each call takes, from wherever this runs (the Mac, or the box inside the image). Read-only unless
// --write (a probe key put, read and deleted 20 times: staging's buckets alone, never live's).
//   node tools/selfhost/s3check.ts <bucket> [--write] [--prefix runs/]
//   R2_S3_ACCESS_KEY_ID, R2_S3_SECRET_ACCESS_KEY, CLOUDFLARE_ACCOUNT_ID from the environment (never printed)
import { S3Bucket } from '../../online/src/s3Bucket.ts';

const args = process.argv.slice(2);
const bucket = args[0];
const write = args.includes('--write');
const prefix = args.includes('--prefix') ? args[args.indexOf('--prefix') + 1] : '';
const keyId = process.env.R2_S3_ACCESS_KEY_ID ?? '';
const secret = process.env.R2_S3_SECRET_ACCESS_KEY ?? '';
const account = process.env.CLOUDFLARE_ACCOUNT_ID ?? '';
if (!bucket || !keyId || !secret || !account) {
  console.error('usage: node tools/selfhost/s3check.ts <bucket> [--write] [--prefix p] (R2_S3_ACCESS_KEY_ID, R2_S3_SECRET_ACCESS_KEY, CLOUDFLARE_ACCOUNT_ID)');
  process.exit(2);
}
if (write && /-live$/.test(bucket)) throw new Error("--write never on live's buckets");
const b = new S3Bucket(account, bucket, keyId, secret);
const timed: Record<string, number[]> = {};
async function time<T>(op: string, work: () => Promise<T>): Promise<T> {
  const t = performance.now();
  const out = await work();
  (timed[op] ??= []).push(performance.now() - t);
  return out;
}
const listed = await time('list', () => b.list({ prefix, limit: 20 }));
for (const o of listed.objects.slice(0, 20)) {
  await time('head', () => b.head(o.key));
  if (o.size < 2_000_000) await time('get', () => b.get(o.key));
}
if (write) {
  const body = 'x'.repeat(500_000); // a run log's size (live's average, 24 Nov: 0.55 MB)
  for (let i = 0; i < 20; i++) {
    const key = `selfhost-probe/${Date.now()}-${i}.json`;
    await time('put 0.5 MB', () => b.put(key, body, { httpMetadata: { contentType: 'application/json' } }));
    const got = await time('get 0.5 MB', () => b.get(key));
    if ((await got!.text()).length !== body.length) throw new Error('the probe came back different');
    await time('delete', () => b.delete(key));
  }
}
const ms = (v: number[]) => {
  const s = [...v].sort((x, y) => x - y);
  return { n: s.length, p50: Math.round(s[Math.floor(s.length / 2)]), p95: Math.round(s[Math.min(s.length - 1, Math.floor(s.length * 0.95))]) };
};
console.log(JSON.stringify({ bucket, listed: listed.objects.length, ms: Object.fromEntries(Object.entries(timed).map(([op, v]) => [op, ms(v)])) }));
