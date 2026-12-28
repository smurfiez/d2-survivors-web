// Puts D2's tables the online server's save actions read (HOR-7088: itemstats.json, the extraction's item tables; HOR-7594:
// hirelings.json, a hireling's Strength and Dexterity for his doll) into an
// environment's PRIVATE R2 bucket, d2s-online-tables-<env>, or wrangler dev's local one, from the main checkout's
// public/d2 (never the repo's: there is none). Live's since the owner's decision 1 (7 Nov: D2's tables may live on our
// server), from a person's terminal alone, as part of opening day (HOR-7540, docs/release.md). deploy/online.md, "D2's
// tables".
//   node online/tables.ts staging
//   node online/tables.ts live [--dry-run]   --dry-run: says what it would put, puts nothing
//   node online/tables.ts dev        wrangler dev's local bucket
import { execFileSync } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import { join } from 'node:path';

const target = process.argv[2];
const dry = process.argv.includes('--dry-run');
const BUCKET = `d2s-online-tables-${target}`;
/** The tables the server reads, each under its own name (tables.ts in src/ reads them). */
// warlock.json (HOR-4429): the Warlock's rows, which the server's D2R rules lay over itemstats.json; from a D2R extraction
// that has him. One that hasn't writes `{ "installed": false }`, and D2R's rules read the tables as they are.
const TABLES = ['itemstats.json', 'hirelings.json', 'warlock.json'];

if (target !== 'staging' && target !== 'live' && target !== 'dev') {
  console.error('usage: node online/tables.ts staging|live|dev [--dry-run]');
  process.exit(2);
}
if (target === 'live' && !dry && !(process.stdin.isTTY || (process.env.D2S_OWNER_WORD ?? '').length >= 20)) { // or the owner's written word (D2S_OWNER_WORD, the owner 16 Dec: deploy/live-release.md)
  console.error("Live's tables are put from a person's terminal only (docs/release.md, \"Opening day\").");
  process.exit(1);
}
const here = import.meta.dirname;
const common = execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { cwd: here, encoding: 'utf8' }).trim();
// D2S_SERVER_D2: another extraction, as bundle.ts's.
const d2 = [process.env.D2S_SERVER_D2 ?? '', join(here, '../public/d2'), join(common, '../public/d2')].find((dir) => dir && existsSync(join(dir, TABLES[0])));
if (!d2) throw new Error("No extraction's public/d2 here or in the main checkout: extract D2 first (README).");
for (const table of TABLES) {
  // An extraction from before the Warlock's part has no warlock.json: nothing of his to put.
  if (table === 'warlock.json' && !existsSync(join(d2, table))) {
    console.log(`no ${table} in ${d2}: extract again for the Warlock's part (HOR-4429)`);
    continue;
  }
  if (dry) {
    console.log(`would put ${table} (${(statSync(join(d2, table)).size / 1048576).toFixed(1)} MB) into ${BUCKET} (private)`);
    continue;
  }
  execFileSync('npx', ['wrangler', 'r2', 'object', 'put', `${BUCKET}/${table}`, '--file', join(d2, table), '--content-type', 'application/json', target === 'dev' ? '--local' : '--remote'], {
    cwd: here,
    stdio: ['ignore', 'ignore', 'inherit'],
  });
  console.log(`put ${table} into ${BUCKET}${target === 'dev' ? ' (local)' : ' (private)'}`);
}
// The put stamped in D1 (HOR-8536): the server keys its cache of the tables by it (src/tables.ts TABLES_PUT_KEY), so no
// isolate reads a copy from before this put. Only wrangler dev's local D1 is stamped from here: staging's and live's D1
// on Cloudflare were deleted on 19 Dec 2026 (HOR-9552), and the box's D1 is the server's own, so there the put is read
// within TABLES_CACHE_S (10 minutes), or at once after the server's restart.
if (!dry && target === 'dev') {
  const at = Date.now();
  try {
    execFileSync('npx', ['wrangler', 'd1', 'execute', 'd2s-online-dev', '--local', '--command', `INSERT INTO settings (key, value, at) VALUES ('tables.put', ${at}, ${at}) ON CONFLICT (key) DO UPDATE SET value = excluded.value, at = excluded.at`], {
      cwd: here,
      stdio: ['ignore', 'ignore', 'inherit'],
    });
    console.log(`stamped the put in d2s-online-dev's settings (tables.put ${at})`);
  } catch {
    console.error(`The put's stamp in D1 failed: the server's cache may serve the tables before it for up to 10 minutes. Run again.`);
    process.exitCode = 1;
  }
} else if (!dry) {
  console.log(`${target}'s server reads the put within 10 minutes (its tables cache), or at once after a restart`);
}
