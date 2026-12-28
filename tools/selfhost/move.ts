// Self-host spike (HOR-8536): every account object's storage from one server to another (Cloudflare to the box), by
// the admin calls of online/src/selfhostMove.ts, both servers with SELFHOST_MOVE "on" and the same Worker build. D1 is
// moved first and apart (`wrangler d1 export`, then into the box's D1), so the accounts are listed from the target.
// Spike code: never run against live without the owner's word and online shut.
//   node tools/selfhost/move.ts --from <base> --to <base> [--concurrency 16] [--limit n] [--id <account>] [--replace]
//   --replace: over objects that hold data (the rollback onto Cloudflare's frozen objects; deploy/selfhost.md)
//   keys: MOVE_FROM_ADMIN_KEY, MOVE_TO_ADMIN_KEY in the environment (never printed)
const args = process.argv.slice(2);
const option = (name: string, fallback?: string) => {
  const at = args.indexOf(`--${name}`);
  return at >= 0 ? args[at + 1] : fallback;
};
const FROM = option('from')!.replace(/\/$/, '');
const TO = option('to')!.replace(/\/$/, '');
const CONCURRENCY = Number(option('concurrency', '16'));
const LIMIT = Number(option('limit', '0'));
const fromKey = process.env.MOVE_FROM_ADMIN_KEY ?? '';
const toKey = process.env.MOVE_TO_ADMIN_KEY ?? '';
if (!FROM || !TO || !fromKey || !toKey) throw new Error('--from, --to, MOVE_FROM_ADMIN_KEY and MOVE_TO_ADMIN_KEY');

async function call(base: string, key: string, path: string, body?: unknown): Promise<{ status: number; text: string }> {
  // Cloudflare refuses bursts (HTTP/2 ENHANCE_YOUR_CALM, 429, a 5xx at the edge): each call tried again, waiting
  // longer each time (1, 2, 4... s, at most 30), up to 8 tries, so one refused request never ends the whole move.
  for (let tried = 0; ; tried++) {
    try {
      const answer = await fetch(`${base}${path}`, { method: body === undefined ? 'GET' : 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json', 'x-d2s-build': 'dev' }, body: body === undefined ? undefined : JSON.stringify(body) });
      const text = await answer.text();
      if ((answer.status === 429 || answer.status >= 502) && tried < 8) throw new Error(`status ${answer.status}`);
      return { status: answer.status, text };
    } catch (error) {
      if (tried >= 8) throw error;
      await new Promise((done) => setTimeout(done, Math.min(30_000, 1000 * 2 ** tried)));
    }
  }
}

// Every account id, from the target's D1 (moved first), 1,000 a page; or --id <account> alone (one the move missed).
const ids: string[] = [];
const one = option('id', '');
if (one) ids.push(one);
else for (let after = ''; ; ) {
  const page = await call(TO, toKey, `/v1/admin/account/export?list=1&all=1&after=${encodeURIComponent(after)}`);
  if (page.status !== 200) throw new Error(`list: ${page.status} ${page.text.slice(0, 200)}`);
  const body = JSON.parse(page.text) as { accounts: { id: string }[]; next: string | null };
  ids.push(...body.accounts.map((a) => a.id));
  if (!body.next || (LIMIT && ids.length >= LIMIT)) break;
  after = body.next;
}
if (LIMIT) ids.length = Math.min(ids.length, LIMIT);

const began = Date.now();
let objects = 0, rows = 0, bytes = 0, failed = 0, biggest = 0;
const failures: string[] = [];
const jobs = ids.flatMap((id) => (['softcore', 'hardcore'] as const).map((mode) => ({ id, mode })));
async function worker() {
  for (let job = jobs.shift(); job; job = jobs.shift()) {
    const dump = await call(FROM, fromKey, `/v1/admin/selfhost/dump?id=${job.id}&mode=${job.mode}`);
    if (dump.status !== 200) { failed++; failures.push(`${job.id}:${job.mode} dump ${dump.status} ${dump.text.slice(0, 120)}`); continue; }
    bytes += dump.text.length;
    biggest = Math.max(biggest, dump.text.length);
    const put = await call(TO, toKey, '/v1/admin/selfhost/import', { id: job.id, mode: job.mode, dump: JSON.parse(dump.text), replace: args.includes('--replace') });
    if (put.status !== 200) { failed++; failures.push(`${job.id}:${job.mode} import ${put.status} ${put.text.slice(0, 160)}`); continue; }
    objects++;
    rows += (JSON.parse(put.text) as { rows: number }).rows;
  }
}
await Promise.all(Array.from({ length: CONCURRENCY }, worker));
const seconds = (Date.now() - began) / 1000;
console.log(JSON.stringify({ accounts: ids.length, objects, rows, failed, mb: +(bytes / 1e6).toFixed(1), biggestKB: Math.round(biggest / 1e3), seconds, objectsASecond: +(objects / seconds).toFixed(1), failures: failures.slice(0, 10) }));
