/**
 * A beta account's save seeded from an offline import file (HOR-8709; the server's side: online/src/beta.ts seedSave,
 * `POST /v1/admin/beta-seed`). The owner has no live online save for COPY MY LIVE SAVE to copy, so his test save, an
 * offline SAVES export (`D2S1:...`), is read by the game's own import (meta.ts readSaveCode: its checks, every item a
 * clean copy) and handed to the beta server as that account's save in the mode, replacing whatever it held (an older
 * save version brought up to the beta's rules as COPY MY LIVE SAVE does). The beta server alone answers it (404 on live).
 * A dry run unless --apply: it prints what it would send (the heroes and their levels), and sends nothing.
 *
 *   node tools/beta-seed.ts <import file> --account <name or id> [--mode softcore] [--reason "..."] [--apply]
 *     [--base https://api-staging.d2survivors.example]   the beta server (a local one for a test)
 *     [--key-from ONLINE_STAGING_ADMIN_KEY]         the admin key's name: the environment's, else .env.deploy's; never
 *                                                   printed or passed on a command line
 *
 * The account must exist on the beta: the player signs in to the beta once first (the one sign-in makes it), then the
 * seed, then the player enters the beta again (its camp loads the seeded save).
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
export const BETA_SERVER = 'https://api-staging.d2survivors.example';
const CLASS_ORDER = ['amazon', 'assassin', 'barbarian', 'druid', 'necromancer', 'paladin', 'sorceress'];

type Save = Record<string, any>;
/** meta.ts readSaveCode's shape: the save, or why the code can't be used. */
type ReadCode = (code: string) => Promise<{ save: Save; newer?: string } | { error: string }>;

/** What a seed sends, said in a few lines: the save's version, gold, Uniques tab and each kept hero's level. */
export function planOf(save: Save): { version: number; gold: number; uniques: number; heroes: { cls: string; level: number | null; difficulty: string | null }[]; edited: boolean } {
  const heroes = Object.entries((save.heroes ?? {}) as Record<string, any>)
    .filter(([, hero]) => hero?.kept)
    .map(([cls, hero]) => ({ cls, level: typeof hero.kept.run?.level === 'number' ? hero.kept.run.level : null, difficulty: typeof hero.kept.difficulty === 'string' ? hero.kept.difficulty : null }))
    .sort((a, b) => CLASS_ORDER.indexOf(a.cls) - CLASS_ORDER.indexOf(b.cls));
  return { version: save.version, gold: save.gold ?? 0, uniques: Array.isArray(save.uniques) ? save.uniques.length : 0, heroes, edited: !!save.leaderboard?.edited };
}

/** An import file's save, read by the game's own import (`read`, meta.ts readSaveCode): Softcore's, as every code is. */
export async function importedSave(text: string, read: ReadCode): Promise<Save> {
  const got = await read(text);
  if ('error' in got) throw new Error(`The import file can't be used: ${got.error}`);
  return got.save;
}

/** The call's body (the server's seedSave): the account, the mode, the save and the reason. */
export function seedBody(account: string, mode: 'softcore' | 'hardcore', save: Save, reason: string): Record<string, unknown> {
  if (mode === 'hardcore' && save.mode !== 'hc') throw new Error('An import file holds a Softcore save: seed it with --mode softcore.');
  return { account, mode, save, reason };
}

/**
 * meta.ts readSaveCode, the game's own import, through Vite as the headless harness loads the game: in a process of its
 * own (as tools/smoke.ts buildSaves), since the harness's stand-in browser takes the process's timers and fetch over.
 */
export const gameImport: ReadCode = async (code) => {
  const script = `
    const { loader } = await import(${JSON.stringify(new URL('./harness/headless/boot.ts', import.meta.url).href)});
    const l = await loader(${JSON.stringify(ROOT)});
    const { readSaveCode } = await l.load('/src/game/meta.ts');
    const code = await new Promise((done) => { let text = ''; process.stdin.on('data', (d) => (text += d)).on('end', () => done(text)); });
    process.stdout.write(JSON.stringify(await readSaveCode(code)), () => process.exit(0));`;
  const out = execFileSync(process.execPath, ['--input-type=module', '-e', script], { cwd: ROOT, input: code, encoding: 'utf8', maxBuffer: 64 << 20, stdio: ['pipe', 'pipe', 'inherit'] });
  return JSON.parse(out) as Awaited<ReturnType<ReadCode>>;
};

/** A value of the environment, else of .env.deploy (this checkout's or the main one's); never printed. */
function secret(name: string): string | undefined {
  if (process.env[name]) return process.env[name];
  const common = execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { cwd: ROOT, encoding: 'utf8' }).trim();
  for (const dir of [ROOT, join(common, '..')]) {
    const file = join(dir, '.env.deploy');
    if (!existsSync(file)) continue;
    const line = readFileSync(file, 'utf8').split('\n').find((text) => text.startsWith(`${name}=`));
    if (line) return line.slice(name.length + 1).trim().replace(/^["']|["']$/g, '');
  }
  return undefined;
}

async function main(argv: string[]) {
  const opt = (name: string, fallback: string) => {
    const i = argv.indexOf(`--${name}`);
    return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : fallback;
  };
  const valued = new Set(['--account', '--mode', '--reason', '--base', '--key-from']);
  const file = argv.find((a, i) => !a.startsWith('--') && !valued.has(argv[i - 1]));
  const account = opt('account', '');
  const mode = opt('mode', 'softcore');
  if (!file || !account || (mode !== 'softcore' && mode !== 'hardcore')) {
    console.error(readFileSync(fileURLToPath(import.meta.url), 'utf8').split('*/')[0].replace(/^\/\*\*|^ \* ?/gm, ''));
    process.exit(2);
  }
  const apply = argv.includes('--apply');
  const base = opt('base', BETA_SERVER).replace(/\/$/, '');
  const reason = opt('reason', `the owner's test save seeded on the beta (HOR-8709, ${file.split('/').pop()})`);
  const save = await importedSave(readFileSync(file, 'utf8'), gameImport);
  const body = seedBody(account, mode, save, reason);
  const plan = planOf(save);
  const size = JSON.stringify(body).length;
  console.log(`${apply ? 'Seeding' : 'Would seed (a dry run: --apply sends it)'} ${account}'s ${mode} save on ${base}:`);
  console.log(`  save version ${plan.version}, ${plan.gold.toLocaleString('en')} gold, ${plan.uniques} on the Uniques tab, ${(size / 1024).toFixed(0)} KB${plan.edited ? ', marked edited' : ''}`);
  for (const hero of plan.heroes) console.log(`  ${hero.cls.padEnd(12)} level ${hero.level ?? '?'}${hero.difficulty ? ` (${hero.difficulty})` : ''}`);
  console.log(`  reason: ${reason}`);
  if (!apply) process.exit(0);
  const keyName = opt('key-from', 'ONLINE_STAGING_ADMIN_KEY');
  const key = secret(keyName);
  if (!key) {
    console.error(`No ${keyName} in the environment or .env.deploy.`);
    process.exit(2);
  }
  const response = await fetch(`${base}/v1/admin/beta-seed`, { method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json', 'x-d2s-build': 'dev' }, body: JSON.stringify(body), signal: AbortSignal.timeout(60_000) });
  const text = await response.text();
  console.log(`${response.status} ${text.slice(0, 2000)}`);
  process.exit(response.ok ? 0 : 1);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) await main(process.argv.slice(2));
