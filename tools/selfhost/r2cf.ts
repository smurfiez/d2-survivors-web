// A Cloudflare R2 bucket to a folder and back through Cloudflare's API (HOR-8536, tools/selfhost/box-rehearse.sh):
// rclone's job, where rclone and R2's S3 keys aren't at hand. The deploy token of .env.deploy (CLOUDFLARE_API_TOKEN,
// CLOUDFLARE_ACCOUNT_ID), never printed. Four at once, backing off on the API's 429s.
//   node tools/selfhost/r2cf.ts pull <bucket> <folder>     every object, its key the path
//   node tools/selfhost/r2cf.ts push <bucket> <folder>     every file, its path the key (over what's there)
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';

const [command, bucket, folder] = process.argv.slice(2);
const token = process.env.CLOUDFLARE_API_TOKEN ?? '';
const account = process.env.CLOUDFLARE_ACCOUNT_ID ?? '';
if (!['pull', 'push'].includes(command) || !bucket || !folder || !token || !account) {
  console.error('usage: node tools/selfhost/r2cf.ts pull|push <bucket> <folder> (CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID)');
  process.exit(2);
}
const base = `https://api.cloudflare.com/client/v4/accounts/${account}/r2/buckets/${bucket}/objects`;
const auth = { authorization: `Bearer ${token}` };
const path = (key: string) => key.split('/').map(encodeURIComponent).join('/');

async function keys(): Promise<string[]> {
  const out: string[] = [];
  for (let cursor = ''; ; ) {
    const answer = await fetch(`${base}?per_page=1000${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`, { headers: auth });
    const body = (await answer.json()) as { success: boolean; result: { key: string }[]; result_info?: { cursor?: string; is_truncated?: boolean }; errors?: unknown };
    if (!body.success) throw new Error(`list ${bucket}: ${JSON.stringify(body.errors)}`);
    out.push(...body.result.map((o) => o.key));
    if (!body.result_info?.is_truncated || !body.result_info.cursor) return out;
    cursor = body.result_info.cursor;
  }
}
const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : [join(dir, e.name)]));

const began = Date.now();
const work = command === 'pull' ? await keys() : files(folder).map((f) => relative(folder, f).split('\\').join('/'));
let bytes = 0;
const queue = [...work];
await Promise.all(
  Array.from({ length: 4 }, async () => {
    for (let key = queue.shift(); key; key = queue.shift()) {
      for (let tried = 0; ; tried++) {
        try {
          if (command === 'pull') {
            if (existsSync(join(folder, key))) break; // pulled by an earlier try: a rerun goes on where it stopped
            const answer = await fetch(`${base}/${path(key)}`, { headers: auth });
            if (!answer.ok) throw new Error(`get ${key}: ${answer.status}`);
            const data = Buffer.from(await answer.arrayBuffer());
            mkdirSync(dirname(join(folder, key)), { recursive: true });
            writeFileSync(join(folder, key), data);
            bytes += data.length;
          } else {
            const data = readFileSync(join(folder, key));
            const answer = await fetch(`${base}/${path(key)}`, { method: 'PUT', headers: { ...auth, 'content-type': key.endsWith('.json') ? 'application/json' : 'application/octet-stream' }, body: data });
            if (!answer.ok) throw new Error(`put ${key}: ${answer.status}`);
            bytes += data.length;
          }
          break;
        } catch (error) {
          // Cloudflare's API answers 429 past its rate: wait longer each time (2, 4, 8... s, at most 60), up to 12 tries.
          if (tried >= 12) throw error;
          await new Promise((done) => setTimeout(done, Math.min(60_000, 2000 * 2 ** tried)));
        }
      }
    }
  }),
);
console.log(JSON.stringify({ command, bucket, objects: work.length, mb: +(bytes / 1e6).toFixed(1), seconds: (Date.now() - began) / 1000 }));
