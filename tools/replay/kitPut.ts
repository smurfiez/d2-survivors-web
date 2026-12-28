/**
 * A build's replay kit put where the server serves it to players' apps (online/src/playerKits.ts), as bundle.ts puts a
 * build's simulation: made from that build's checkout (kit.ts makeKit; a build from before the kit with the player's
 * hooks, kitHooks.ts), packed (kitPack.ts), and put into the environment's private RUNS bucket as
 * `kits/<build>.json.gz`, then its manifest `kits/<build>.json` (its SHA-256, size and commit), last, so a manifest
 * never names a kit not yet there. Then the server is asked which kits it serves (`GET /v1/admin/kits`, read-only), and
 * the put fails unless it names this one with this SHA-256. Our code only: no Blizzard file is in a kit.
 *
 *   node tools/replay/kitPut.ts put staging|candidate|live --build <id> [--root <checkout>] [--dry-run]
 *   node tools/replay/kitPut.ts check staging|candidate|live --build <id> [--root <checkout>]
 *   node tools/replay/kitPut.ts pack <kit dir> [--out <file>]
 *
 * `--root`: the build's checkout (a release's: `git worktree add --detach <dir> build/<id>`); this one by default. Live's
 * put from a person's terminal alone, as every live step; a dry run makes the kit and says where it'd go. Under
 * tools/heavy-lock.sh (it makes a kit).
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deployEnv, SERVERS, type Target } from './bundle.ts';
import { putObject } from '../selfhost/r2Put.ts';
import { makeKit } from './kit.ts';
import { kitSha, packKit } from './kitPack.ts';
import { tempDir } from '../tempDir.ts';

const root = fileURLToPath(new URL('../..', import.meta.url));
const args = process.argv.slice(2);
const opt = (name: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : null;
};
const mb = (n: number) => `${(n / 1048576).toFixed(1)} MB`;
const isTarget = (name: string | undefined): name is Target => !!name && name in SERVERS;

/** The kit of `build` from the checkout at `base`, packed: its bytes, SHA-256 and manifest. */
async function packed(build: string, base: string) {
  const dir = tempDir('replay-kit');
  const made = await makeKit(dir, { build, root: base });
  const bytes = packKit(dir);
  const kit = JSON.parse(readFileSync(join(dir, 'kit.json'), 'utf8')) as { commit: string };
  const manifest = { build, sha256: kitSha(bytes), bytes: bytes.length, commit: kit.commit, ...(made.hooked && { hooked: true }), at: Date.now() };
  return { bytes, manifest };
}

/** Whether `target`'s server serves build `build`'s kit with SHA-256 `sha` (its admin view, read-only). */
async function served(target: Target, build: string, sha: string, env: NodeJS.ProcessEnv): Promise<boolean> {
  const key = env[`ONLINE_${target.toUpperCase()}_ADMIN_KEY`];
  if (!key) {
    console.error(`FAILED: no ONLINE_${target.toUpperCase()}_ADMIN_KEY in .env.deploy, so the server can't be asked which kits it serves.`);
    return false;
  }
  try {
    const response = await fetch(`${(env.D2S_ONLINE_BASE ?? SERVERS[target]).replace(/\/$/, '')}/v1/admin/kits`, { headers: { authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(30_000) });
    if (!response.ok) throw new Error(`it answered ${response.status}`);
    const { kits } = (await response.json()) as { kits: { build: string; sha256: string }[] };
    const kit = kits.find((k) => k.build === build);
    if (kit?.sha256 === sha) {
      console.log(`ok: ${target}'s server serves build ${build}'s kit, ${sha.slice(0, 16)}`);
      return true;
    }
    console.error(`FAILED: ${target}'s server serves ${kit ? `build ${build}'s kit as ${kit.sha256.slice(0, 16)}, not ${sha.slice(0, 16)}` : `no kit of build ${build}`} (kits: ${kits.map((k) => k.build).join(', ') || 'none'})`);
    return false;
  } catch (error) {
    console.error(`FAILED: ${target}'s server didn't say which kits it serves: ${(error as Error).message}`);
    return false;
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const what = args[0];
  const base = opt('root') ?? root;
  if (!existsSync(join(base, 'src/game/Game.ts'))) throw new Error(`--root ${base}: no checkout of the game there`);
  if (what === 'pack') {
    const dir = args[1];
    if (!dir || !existsSync(join(dir, 'kit.json'))) throw new Error('pack: <kit dir>');
    const bytes = packKit(dir);
    const out = opt('out') ?? join(dir, '..', `${JSON.parse(readFileSync(join(dir, 'kit.json'), 'utf8')).build}.json.gz`);
    writeFileSync(out, bytes);
    console.log(`${out}: ${mb(bytes.length)}, sha256 ${kitSha(bytes)}`);
  } else if (what === 'put' || what === 'check') {
    const target = args[1];
    const build = opt('build');
    if (!isTarget(target) || !build || !/^(\d{8}\.\d{1,4}|dev)$/.test(build)) throw new Error(`${what}: staging|candidate|live --build <id> [--root <checkout>]`);
    const dry = args.includes('--dry-run');
    if (what === 'put' && target === 'live' && !dry && !(process.stdin.isTTY || (process.env.D2S_OWNER_WORD ?? '').length >= 20)) throw new Error("put live: from a person's terminal only");
    const env = deployEnv();
    const { bytes, manifest } = await packed(build, base);
    if (what === 'check') process.exit((await served(target, build, manifest.sha256, env)) ? 0 : 1);
    const bucket = `d2s-online-runs-${target}`;
    if (dry) {
      console.log(`would put build ${build}'s kit (${mb(bytes.length)}, sha256 ${manifest.sha256.slice(0, 16)}${manifest.hooked ? ", the player's hooks put in" : ''}) into ${bucket}/kits/${build}.json.gz and its manifest after it (private), then check ${target}'s server serves it`);
      process.exit(0);
    }
    const dir = tempDir('replay-kit-put');
    // By wrangler into Cloudflare's R2, or through the server's own admin call where it runs on our box (r2Put.ts).
    const put = (key: string, file: string, type: string) => putObject({ target, bucket, key, file, type, env, online: join(root, 'online') });
    writeFileSync(join(dir, 'kit.json.gz'), bytes);
    writeFileSync(join(dir, 'manifest.json'), JSON.stringify(manifest));
    await put(`kits/${build}.json.gz`, join(dir, 'kit.json.gz'), 'application/gzip');
    await put(`kits/${build}.json`, join(dir, 'manifest.json'), 'application/json');
    console.log(`put build ${build}'s kit (${mb(bytes.length)}) and its manifest into ${bucket} (private)`);
    // The server reads its kits again at most every 5 minutes an isolate (playerKits.ts KITS_CACHE_MS); the admin view
    // reads them fresh.
    if (!(await served(target, build, manifest.sha256, env))) process.exit(1);
  } else {
    console.error('usage: node tools/replay/kitPut.ts put|check staging|candidate|live --build <id> [--root <checkout>] [--dry-run] | pack <kit dir> [--out file]');
    process.exit(2);
  }
}
