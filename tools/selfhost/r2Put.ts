// A file put into an environment's bucket (HOR-8536, deploy/selfhost.md "Deploys after the switch"): by wrangler into
// Cloudflare's R2, as ever, or, where the environment's server runs on our box (D2S_R2_VIA_SERVER=1 in .env.deploy
// after the switch), through that server's admin call PUT /v1/admin/selfhost/r2, which writes its own bucket on the
// box's disk. The server is SERVERS[target], or D2S_ONLINE_BASE (an SSH tunnel to the box before the route moves).
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const SERVERS = { staging: 'https://api-staging.d2survivors.example', live: 'https://api.d2survivors.example' } as const;

/** Which binding a Cloudflare bucket name stands for on the box. */
export const bindingOf = (bucket: string) => (/-tables-/.test(bucket) ? 'TABLES' : 'RUNS');

export async function putObject(o: { target: string; bucket: string; key: string; file: string; type: string; env: NodeJS.ProcessEnv; online: string }): Promise<void> {
  if (o.env.D2S_R2_VIA_SERVER !== '1') {
    execFileSync('npx', ['wrangler', 'r2', 'object', 'put', `${o.bucket}/${o.key}`, '--file', o.file, '--content-type', o.type, '--remote'], { cwd: o.online, stdio: ['ignore', 'ignore', 'inherit'], env: o.env });
    return;
  }
  const base = (o.env.D2S_ONLINE_BASE ?? SERVERS[o.target as keyof typeof SERVERS]).replace(/\/$/, '');
  const key = o.env[`ONLINE_${o.target.toUpperCase()}_ADMIN_KEY`];
  if (!key) throw new Error(`no ONLINE_${o.target.toUpperCase()}_ADMIN_KEY for the box's put`);
  const answer = await fetch(`${base}/v1/admin/selfhost/r2?binding=${bindingOf(o.bucket)}&key=${encodeURIComponent(o.key)}`, {
    method: 'PUT',
    headers: { authorization: `Bearer ${key}`, 'content-type': o.type },
    body: readFileSync(o.file),
    signal: AbortSignal.timeout(120_000),
  });
  if (!answer.ok) throw new Error(`the box's put of ${o.key}: ${answer.status} ${(await answer.text()).slice(0, 200)}`);
}

export const onlineDir = (root: string) => join(root, 'online');
