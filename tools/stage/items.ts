/**
 * The stage's item check (HOR-7871): every item of every save run through a checkout's own src/game/saveCheck.ts, once
 * with the item tables the new page serves (what a hosted-files player's game marks "Not legit" by: HOR-7861) and once
 * with the server's (online/tables.ts: what the save actions and the board's standing read). A child process: the
 * game's modules are that checkout's, through Vite rooted there.
 *
 *   node tools/stage/items.ts --root <checkout> --saves <json file> --tables page=<itemstats.json> --tables server=<...>
 * The saves file: [{account, mode, save}]. Prints one JSON line: {<tables name>: [{account, mode, item, why}], counted}.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createServer } from 'vite';

const args = process.argv.slice(2);
const opt = (name: string) => args[args.indexOf(`--${name}`) + 1];
const root = resolve(opt('root'));
const saves = JSON.parse(readFileSync(opt('saves'), 'utf8')) as { account: string; mode: string; save: Record<string, unknown> }[];
const tables: [string, string][] = [];
for (let i = 0; i < args.length; i++) if (args[i] === '--tables') tables.push(args[i + 1].split('=') as [string, string]);

const vite = await createServer({ root, configFile: false, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null }, optimizeDeps: { noDiscovery: true, include: [] }, define: { __BUILD__: JSON.stringify('dev') } });
// The game's modules ask for the browser's globals: the shim the Worker's own entry puts first (online/worker.ts).
await vite.ssrLoadModule('/online/src/gameShim.ts');
const stats = await vite.ssrLoadModule('/src/game/itemStats.ts');
const check = await vite.ssrLoadModule('/src/game/saveCheck.ts');
const out: Record<string, unknown> = {};
let counted = 0;
for (const [name, file] of tables) {
  stats.useItemStats(JSON.parse(readFileSync(file, 'utf8')));
  const faults: { account: string; mode: string; item: string; why: string }[] = [];
  counted = 0;
  for (const { account, mode, save } of saves) {
    for (const item of check.saveItems(save) as Record<string, unknown>[]) {
      counted++;
      const why = check.itemProblem(item) as string | null;
      if (why) faults.push({ account, mode, item: String(item.name ?? item.base ?? item.id ?? '?'), why });
    }
  }
  out[name] = faults;
}
process.stdout.write(`${JSON.stringify({ ...out, counted })}\n`);
await vite.close();
process.exit(0);
