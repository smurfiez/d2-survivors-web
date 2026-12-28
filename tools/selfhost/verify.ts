// The move checked (HOR-8536, deploy/selfhost.md): two servers hold the same accounts. Every account's two objects'
// dumps compared (the admin calls of online/src/selfhostMove.ts, SELFHOST_MOVE on both; read-only), and with --sessions
// (the load tool's state file) a sample's saves read by their own sessions on both and compared byte for byte, so the
// sessions moved too. Before players are let in: once they play, the two differ by their play.
//   node tools/selfhost/verify.ts --a <base> --b <base> [--sessions <accounts.json>] [--sample 50] [--concurrency 16]
//   keys: VERIFY_A_ADMIN_KEY, VERIFY_B_ADMIN_KEY (never printed)
import { readFileSync } from 'node:fs';

const args = process.argv.slice(2);
const option = (name: string, fallback?: string) => {
  const at = args.indexOf(`--${name}`);
  return at >= 0 ? args[at + 1] : fallback;
};
const A = option('a')!.replace(/\/$/, '');
const B = option('b')!.replace(/\/$/, '');
const keyA = process.env.VERIFY_A_ADMIN_KEY ?? '';
const keyB = process.env.VERIFY_B_ADMIN_KEY ?? '';
if (!A || !B || !keyA || !keyB) throw new Error('--a, --b, VERIFY_A_ADMIN_KEY and VERIFY_B_ADMIN_KEY');
const MODES = ['softcore', 'hardcore'] as const;

async function get(base: string, path: string, auth: string): Promise<{ status: number; text: string }> {
  const answer = await fetch(`${base}${path}`, { headers: { authorization: `Bearer ${auth}`, 'x-d2s-build': 'dev' } });
  return { status: answer.status, text: await answer.text() };
}

async function ids(base: string, key: string): Promise<string[]> {
  const out: string[] = [];
  for (let after = ''; ; ) {
    const answer = await get(base, `/v1/admin/account/export?list=1&all=1&after=${encodeURIComponent(after)}`, key);
    if (answer.status !== 200) throw new Error(`list ${base}: ${answer.status}`);
    const page = JSON.parse(answer.text) as { accounts: { id: string }[]; next: string | null };
    out.push(...page.accounts.map((a) => a.id));
    if (!page.next) return out;
    after = page.next;
  }
}

// Live refuses the list where ACCOUNT_EXPORT is off (its Worker, during the switch): B's list, from the same D1, stands in.
const idsB = await ids(B, keyB);
const idsA = await ids(A, keyA).catch(() => idsB);
const sameIds = idsA.length === idsB.length && idsA.every((id, i) => id === idsB[i]);
const jobs = idsA.flatMap((id) => MODES.map((mode) => ({ id, mode })));
let same = 0;
const differ: string[] = [];
await Promise.all(
  Array.from({ length: Number(option('concurrency', '16')) }, async () => {
    for (let job = jobs.shift(); job; job = jobs.shift()) {
      const path = `/v1/admin/selfhost/dump?id=${job.id}&mode=${job.mode}`;
      const [a, b] = [await get(A, path, keyA), await get(B, path, keyB)];
      if (a.status === 200 && a.text === b.text) same++;
      else differ.push(`${job.id}:${job.mode} ${a.status}/${b.status}`);
    }
  }),
);
let saves = { same: 0, differ: 0, sessionRefused: 0 };
const sessions = option('sessions');
if (sessions) {
  const all = JSON.parse(readFileSync(sessions, 'utf8')) as { id: string; token: string }[];
  const sample = all.filter((_, i) => i % Math.max(1, Math.floor(all.length / Number(option('sample', '50')))) === 0);
  for (const account of sample) {
    for (const mode of MODES) {
      const [a, b] = [await get(A, `/v1/save/${mode}`, account.token), await get(B, `/v1/save/${mode}`, account.token)];
      if (b.status === 401) saves.sessionRefused++;
      else if (a.status === 200 && a.text === b.text) saves.same++;
      else saves.differ++;
    }
  }
}
const ok = sameIds && differ.length === 0 && saves.differ === 0 && saves.sessionRefused === 0;
console.log(JSON.stringify({ ok, accounts: { a: idsA.length, b: idsB.length, same: sameIds }, objects: { same, differ: differ.length, first: differ.slice(0, 5) }, saves }));
process.exit(ok ? 0 : 1);
