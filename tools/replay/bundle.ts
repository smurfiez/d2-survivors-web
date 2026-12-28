/**
 * What the replay service needs beside its image (HOR-7090; the design, section 6), made here and put into staging's
 * private R2 buckets (and live's, HOR-7540), never the repo and never a public bucket (deploy/online.md, "Replays"):
 *
 * - **The sim pack** (TABLES `sim/<data hash>.pack.gz`): what the headless game reads of D2's extraction, without any
 *   of its art: every JSON table and manifest under public/d2 (monsters, missiles, items, itemstats, classes,
 *   timings, scenery...), and each picture's size (its PNG header's width and height, never a pixel), since a frame's
 *   size moves what plays. About 20 MB, 3 MB gzipped. Named by the game data's hash (src/game/dataHash.ts) the run
 *   ticket and every log carry, so a run replays on the tables it was played on. The owner's decision 1 (7 Nov).
 * - **A build's simulation** (RUNS `builds/<build>.sim.gz`): the game's code at that build (src/, the harness and
 *   tools/replay/, public/'s own small files), which the service plays a run of that build on. Our code, no Blizzard
 *   file: a run replays on its own build, whatever the image or the live build is now. A release's is put once under
 *   its id and kept. Staging's runs all call as "dev", so its put goes under `dev` (the latest) AND under its commit,
 *   `builds/dev-<its first 7 hex>.sim.gz` (HOR-7841), which nothing replaces or deletes (about 5.5 MB each; a thousand beta
 *   updates stay inside R2's free 10 GB): a run is replayed on its act header's commit's, so a run played before a
 *   beta update still proves after it (online/src/replayer.ts servedBuild).
 *
 * Both are one gzipped JSON of files (path to base64, format.ts), unpacked by the service (service.ts) as it's handed one.
 *
 *   node tools/replay/bundle.ts pack [--out file]        the sim pack of the main checkout's extraction
 *   node tools/replay/bundle.ts build [--out file]       this checkout's simulation, as its build id
 *   node tools/replay/bundle.ts put staging              both into staging's buckets (wrangler, .env.deploy's token),
 *                                                        the simulation as `dev` and as `dev-<commit>`
 *   ... put staging --root <checkout> --latest           the ROLLBACK (HOR-7873): another
 *                                                        checkout's simulation put back as the latest `dev` too, and
 *                                                        the sim pack; checked served as both (check --root --latest)
 *   ... put staging --root <checkout> --commit-only      another checkout's simulation (an earlier commit's, its
 *                                                        `git worktree`) under its commit alone, never `dev`: a build
 *                                                        before HOR-7841 kept them, so its waiting runs replay on it
 *   node tools/replay/bundle.ts put live [--id <build>]  both into live's, from a person's terminal (deploy/deploy.sh
 *                                                        puts each release's there before the site goes live, HOR-7540)
 *   ... put <env> --dry-run                              made and said where they'd go; nothing put
 *   node tools/replay/bundle.ts check staging|live [--id <build>] [--root <checkout>]
 *                                                        the server serves this checkout's simulation (as put does),
 *                                                        staging's under its commit too
 *   node tools/replay/bundle.ts page-data <kept build> [--site <url>] [--live-d2]
 *                                                        the game data a kept /next/ build's pages play on is the
 *                                                        sim pack this checkout puts (HOR-7863): built without its
 *                                                        own d2/ they load the site's, as the page asks for it; fails
 *                                                        where that hashes otherwise, unless --live-d2 and staging's
 *                                                        server holds that data's pack (deploy/beta.sh gate 1d)
 *   node tools/replay/bundle.ts page-served <url> [--ask staging|live]
 *                                                        what <url>/ (/next/) serves now, as a fresh player loads it,
 *                                                        and the server's word a run on its game data would start, as
 *                                                        runStart asks (admin simulation?data=; beta.sh gate 6)
 *   node tools/replay/bundle.ts box staging|live [--id <build>]
 *                                                        the replay box TAKES it (HOR-7810): handed this checkout's
 *                                                        simulation and sim pack under the names the server serves, as
 *                                                        the Worker hands them (online/src/replayer.ts supply), with
 *                                                        .env.deploy's ONLINE_<ENV>_REPLAY_KEY; fails unless it took
 *                                                        both and its /health lists them
 *                                                        It first proves the box runs THIS commit's replay service
 *                                                        (HOR-7845): its /health `source` against this checkout's
 *                                                        tools/replay (format.ts serviceSource); where they differ it
 *                                                        rebuilds the box's image over ssh (.env.deploy's
 *                                                        D2_REPLAY_HOST, D2_DEPLOY_KEY), restarts the service and
 *                                                        waits for /health to say this commit's, or fails
 *   ... box <env> --look                                 it answers, and takes the key; nothing handed over. Says
 *                                                        whether its service is this commit's, and where not, that
 *                                                        ssh reaches the box to rebuild it (read-only), or fails
 *
 * **Every put of a build is checked** (HOR-7718): the server is asked how it replays that build now (its admin call
 * `GET /v1/admin/simulation`, read-only, with .env.deploy's admin key), and the put fails, non-zero with a line saying
 * why, unless R2 holds exactly what was put and the server hands the replay box exactly that (staging's `dev` as
 * `dev.<its etag>`, replayer.ts servedBuild). On 11 Nov the box played 10 Nov's `dev` through every beta update after
 * it, and refused every honest Terror run of the night: a put no check read.
 */
import { putObject } from '../selfhost/r2Put.ts';
import { execFile, execFileSync, spawn } from 'node:child_process';
import { closeSync, existsSync, openSync, readdirSync, readFileSync, readSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { createHash } from 'node:crypto';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { HASHED_FILES, hashTexts } from '../../src/game/dataHash.ts';
import { packHasWarlock, withoutWarlock } from '../../src/game/simPack.ts';
import { encodeBundle, FORMAT, SERVICE_FILES, serviceSource, type Bundle } from './format.ts';
import { judgeServed, type Served } from './putCheck.ts';

export { decodeBundle, encodeBundle, unpack, type Bundle } from './format.ts';

const root = fileURLToPath(new URL('../..', import.meta.url));

/** Every file under `dir`, relative to it, by `keep`. */
function walk(dir: string, keep: (path: string) => boolean, base = dir): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) return walk(full, keep, base);
    const path = relative(base, full).split('\\').join('/');
    return entry.isFile() && keep(path) ? [path] : [];
  });
}

/**
 * The main checkout's extraction (a worktree's public/d2 is a link to it, or absent); D2S_SERVER_D2 names another, as
 * a test does.
 */
export function extraction(): string {
  if (process.env.D2S_SERVER_D2) {
    if (!existsSync(join(process.env.D2S_SERVER_D2, 'itemstats.json'))) throw new Error(`D2S_SERVER_D2 ${process.env.D2S_SERVER_D2} holds no extraction`);
    return process.env.D2S_SERVER_D2;
  }
  const common = execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { cwd: root, encoding: 'utf8' }).trim();
  const found = [join(root, 'public/d2'), join(common, '../public/d2')].find((dir) => existsSync(join(dir, 'itemstats.json')));
  if (!found) throw new Error("No extraction's public/d2 here or in the main checkout: extract D2 first (README).");
  return found;
}

/** The game data's hash of an extraction, as the game works it out (dataHash.ts). */
export function dataHashOf(d2: string): string {
  return hashTexts(HASHED_FILES.map((file) => [file, existsSync(join(d2, file)) ? readFileSync(join(d2, file), 'utf8') : null] as const));
}

/** A file's text, or null where the site doesn't serve it: a page hashes such a file as missing (dataHash.ts). */
async function fetchText(url: string): Promise<string | null> {
  const response = await fetch(url, { signal: AbortSignal.timeout(60_000) });
  return response.ok ? response.text() : null;
}

/** A page's answer from the server for a game data hash (admin `simulation?data=`, HOR-7863), or null where it can't say. */
export type DataAnswer = { pack?: boolean; playable?: boolean } | null;

/** The game data hash a game page plays on: each DATA_FILE from `d2Base`, as its page asks for it (d2url.ts). */
async function pageHash(html: string, where: string, d2Base: string, get: (url: string) => Promise<string | null>): Promise<string> {
  const json = /<script[^>]*id="d2-files"[^>]*>([^<]*)<\/script>/.exec(html)?.[1];
  if (!json) throw new Error(`${where} names no d2/ files (its d2-files script): built without public/d2?`);
  const hash = (JSON.parse(json) as { hashes: Record<string, string> }).hashes[''];
  return hashTexts(await Promise.all(HASHED_FILES.map(async (file) => [file, await get(`${d2Base}${file}${hash ? `?h=${hash}` : ''}`)] as const)));
}

/**
 * The game data a kept /next/ build's pages play on (HOR-7863), against the sim pack the beta update puts, `d2`'s
 * (this checkout's extraction): `problem` says why they differ, or null. A build made with its own d2/ (until 26 Dec 2026)
 * plays on this checkout's, at /next/d2/. One without loads the site's d2/, as its page
 * asks for each file (d2url.ts: the folder's hash its page names), which can be older: on 13 Nov live's had no D2R
 * runewords and no timings.json, its hash no sim pack's, so every Terror start was refused "a new build is out" and
 * Reload brought the same page back. `held` (beta.sh --live-d2): the server asked whether it holds that data's pack,
 * which then passes, as runStart would start a run on it.
 */
export async function pageData(kept: string, site: string, d2: string, get = fetchText, held?: (data: string) => Promise<DataAnswer>): Promise<{ page: string; pack: string; problem: string | null }> {
  const pack = dataHashOf(d2);
  const preview = join(kept, 'preview.json');
  if (!existsSync(preview)) throw new Error(`No kept build's preview.json in ${kept}`);
  if (/"d2": *"next"/.test(readFileSync(preview, 'utf8'))) return { page: pack, pack, problem: null };
  const html = join(kept, 'play/index.html');
  const base = `${site.replace(/\/+$/, '')}/d2/`;
  const page = await pageHash(existsSync(html) ? readFileSync(html, 'utf8') : '', html, base, get);
  if (page === pack) return { page, pack, problem: null };
  const loads = `its pages would load ${base} (game data ${page}), not this checkout's public/d2 (${pack}), whose sim pack this update puts`;
  if (!held) return { page, pack, problem: `${loads}: every online run on them would be refused as an old build, and its item checks would read older tables. Leave out --live-d2: the beta carries its own d2/.` };
  const answer = await held(page);
  if (answer?.pack === undefined) return { page, pack, problem: `${loads}, and the server can't say whether it holds that data's sim pack (an older server, or unreachable): leave out --live-d2.` };
  return { page, pack, problem: answer.pack ? null : `${loads}, and the server has no sim pack of it: every online run on them would be refused as an old build. Leave out --live-d2.` };
}

/**
 * What /next/ serves now plays online (HOR-7863, beta.sh gate 6): its game page's data hash, from its own d2/ or the
 * site's as its preview.json says, and the server's word that a run on it would start (runStart's hasSimulation).
 */
export async function servedPage(next: string, get = fetchText, ask: (data: string) => Promise<DataAnswer>): Promise<{ page: string; d2: string; problem: string | null }> {
  const base = next.replace(/\/+$/, '');
  const fresh = () => `?beta=${Date.now()}`;
  const preview = await get(`${base}/preview.json${fresh()}`);
  const d2 = /"d2": *"(\w+)"/.exec(preview ?? '')?.[1];
  if (!d2) throw new Error(`${base}/preview.json says no d2 (live or next)`);
  const html = await get(`${base}/play/${fresh()}`);
  const page = await pageHash(html ?? '', `${base}/play/`, d2 === 'next' ? `${base}/d2/` : `${new URL(base).origin}/d2/`, get);
  const answer = await ask(page);
  if (answer?.playable === undefined) return { page, d2, problem: `the server can't say whether a run on ${base}/'s game data (${page}) would start (an older server, or unreachable)` };
  return { page, d2, problem: answer.playable ? null : `every online run on ${base}/'s game data (${page}, its ${d2 === 'next' ? 'own' : "site's"} d2/) would be refused as an old build: the server has no simulation or sim pack for it` };
}

/** The server's word on a game data hash (admin `simulation?build=&data=`, HOR-7863): null where it can't say. */
async function askData(target: Target, data: string): Promise<DataAnswer> {
  const env = deployEnv();
  const key = env[`ONLINE_${target.toUpperCase()}_ADMIN_KEY`];
  if (!key) return null;
  try {
    const response = await fetch(`${SERVERS[target]}/v1/admin/simulation?build=${encodeURIComponent(defaultId(target))}&data=${data}`, { headers: { authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(30_000) });
    if (!response.ok) return null;
    const answer = (await response.json()) as { data?: string; pack?: boolean; playable?: boolean };
    return answer.data === data ? { pack: answer.pack, playable: answer.playable } : null;
  } catch {
    return null;
  }
}

/** The sim pack of `d2` (the module's header). */
export function makePack(d2 = extraction()): Bundle {
  const files: Record<string, string> = {};
  for (const path of walk(d2, (p) => p.endsWith('.json'))) files[`d2/${path}`] = readFileSync(join(d2, path)).toString('base64');
  const sizes: Record<string, [number, number]> = {};
  for (const path of walk(d2, (p) => p.endsWith('.png'))) {
    const head = Buffer.alloc(24);
    const fd = openSync(join(d2, path), 'r');
    try {
      readSync(fd, head, 0, 24, 0);
    } finally {
      closeSync(fd);
    }
    sizes[`d2/${path}`] = [head.readUInt32BE(16), head.readUInt32BE(20)];
  }
  return { format: FORMAT, kind: 'pack', id: dataHashOf(d2), files, sizes };
}

/** This checkout's build id, as its game's BUILD_ID says it (vite.config.ts buildLabel: the build tag, else "dev"). */
export function buildIdHere(): string {
  try {
    return execFileSync('git', ['tag', '--points-at', 'HEAD', '--list', 'build/*'], { cwd: root, encoding: 'utf8' }).split('\n').filter(Boolean).sort().at(-1)?.slice('build/'.length) || 'dev';
  } catch {
    return 'dev';
  }
}

/** A checkout's commit, as a page's build label names it (vite.config.ts buildLabel: `git rev-parse --short HEAD`). */
export function commitHere(base = root): string {
  return execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: base, encoding: 'utf8' }).trim();
}

/** Where staging keeps one commit's simulation (HOR-7841; online/src/replayer.ts commitKey, the same key: its first 7 hex). */
export const commitKey = (commit: string) => `builds/dev-${commit.slice(0, 7)}.sim.gz`;

/**
 * Where a build's simulation starts from: the whole game (src/, whose modules load each other by built-up names too),
 * the harness's headless game and the modules its boot loads by name, and the replay's own code. Everything they import
 * goes with them (`closure`).
 */
const BUILD_ENTRIES = ['src', 'tools/harness/headless', 'tools/harness/seed.ts', 'tools/harness/driver.ts', 'tools/harness/picker.ts', 'tools/harness/gear.ts', 'tools/harness/job.ts', 'tools/replay/worker.ts', 'tools/replay/play.ts', 'package.json'];

/** Never in a build's simulation: pictures, sounds, the harness's reports, D2's own files. */
const NOT_CODE = /\.(png|webp|m4a|mp3|wav|ogg|jpg|gif|mpq)$/i;

/** Every file `entries` reach through their relative imports, static or dynamic, with the entries themselves. */
export function closure(entries: string[], base = root): string[] {
  const found = new Set<string>();
  const queue: string[] = [];
  const add = (path: string) => {
    if (found.has(path) || NOT_CODE.test(path) || path.startsWith('public/d2/') || !existsSync(join(base, path))) return;
    found.add(path);
    if (/\.(ts|js|mjs)$/.test(path)) queue.push(path);
  };
  for (const entry of entries) {
    const full = join(base, entry);
    if (!existsSync(full)) continue;
    if (statSync(full).isDirectory()) for (const path of walk(full, (p) => !/(^|\/)(reports|node_modules|dist)\//.test(p))) add(`${entry}/${path}`);
    else add(entry);
  }
  while (queue.length) {
    const file = queue.pop()!;
    const text = readFileSync(join(base, file), 'utf8');
    for (const m of text.matchAll(/(?:from|import\(|import)\s*['"](\.\.?\/[^'"?]+)(?:\?[^'"]*)?['"]/g)) {
      const target = join(file, '..', m[1]).split('\\').join('/');
      add(target);
    }
  }
  return [...found].sort();
}

/**
 * This checkout's simulation (the module's header), or `base`'s, another checkout's (`--root`: an earlier commit's,
 * HOR-7841). Never anything under public/d2.
 */
export function makeBuild(id = buildIdHere(), base = root): Bundle {
  const files: Record<string, string> = {};
  for (const path of closure(BUILD_ENTRIES, base)) files[path] = readFileSync(join(base, path)).toString('base64');
  for (const path of walk(join(base, 'public'), (p) => !p.startsWith('d2/') && !p.startsWith('download/') && /\.(json|txt|xml)$/.test(p))) files[`public/${path}`] = readFileSync(join(base, 'public', path)).toString('base64');
  // The commit it is (HOR-7802, play.ts simulationCommit): a run whose page played another build is said unplayable, not
  // judged by this simulation.
  files['tools/replay/sim.json'] = Buffer.from(`${JSON.stringify({ commit: commitHere(base) })}\n`).toString('base64');
  return { format: FORMAT, kind: 'build', id, files };
}

// ——— The check after a put (HOR-7718) ———

/** Each environment's server (tools/online-mod.ts's). */
export const SERVERS = { staging: 'https://api-staging.d2survivors.example', live: 'https://api.d2survivors.example' } as const;
export type Target = keyof typeof SERVERS;
const isTarget = (name: string | undefined): name is Target => !!name && name in SERVERS;
/** Staging's way of naming builds (`dev`, and each commit's kept). */
const devLike = (target: string) => target === 'staging';

/**
 * The server asked how it replays build `id` (read-only), and the answer judged against `md5`; with `commit`, how it
 * replays a run its header names that commit of (HOR-7841: staging's simulation kept under it).
 */
async function checkServed(target: Target, id: string, md5: string, env: NodeJS.ProcessEnv, commit: string | null = null): Promise<boolean> {
  const key = env[`ONLINE_${target.toUpperCase()}_ADMIN_KEY`];
  let answer: Served | null = null;
  if (!key) {
    console.error(`FAILED: no ONLINE_${target.toUpperCase()}_ADMIN_KEY in .env.deploy, so the server can't be asked how it replays ${id}.`);
    return false;
  }
  try {
    const response = await fetch(`${SERVERS[target]}/v1/admin/simulation?build=${encodeURIComponent(id)}${commit ? `&commit=${commit}` : ''}`, { headers: { authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(30_000) });
    if (response.ok) answer = (await response.json()) as Served;
    else if (response.status !== 404) throw new Error(`it answered ${response.status}`);
  } catch (error) {
    console.error(`FAILED: ${target}'s server didn't say how it replays ${id}: ${(error as Error).message}`);
    return false;
  }
  const { ok, lines } = judgeServed(target, id, md5, answer, commit);
  for (const line of lines) (ok ? console.log : console.error)(line);
  return ok;
}

/** .env.deploy's values (this checkout's, or the main one's), under what the environment already says. */
export function deployEnv(): NodeJS.ProcessEnv {
  const env = { ...process.env };
  const common = execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { cwd: root, encoding: 'utf8' }).trim();
  const file = [join(root, '.env.deploy'), join(common, '../.env.deploy')].find(existsSync);
  if (file) for (const line of readFileSync(file, 'utf8').split('\n')) {
    const m = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
    if (m && !env[m[1]]) env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
  return env;
}

const md5Of = (bytes: Uint8Array) => createHash('md5').update(bytes).digest('hex');

// ——— The replay box takes it (HOR-7810) ———

/**
 * The replay box each environment's REPLAY_URL names: staging's and live's the AX42's replay service. D2S_REPLAY_URL
 * stands in for it in a test.
 */
const REPLAY_BOXES: Record<Target, string> = { staging: 'https://replay.d2survivors.example', live: 'https://replay.d2survivors.example' };

/**
 * The service on the box a target's replays go to (deploy/online.md, "Replays on their own box"): its systemd unit, its
 * image's name and the folder its files are built from: one for every target since the candidate's went (HOR-9552).
 */
export function boxService(_target: Target): { unit: string; image: string; dir: string } {
  return { unit: 'd2s-replay', image: 'd2s-replay', dir: '/root/d2s-replay' };
}

/** A box's health as the Worker reads it (replayer.ts health): only the service's own answer counts. */
async function boxHealth(url: string): Promise<{ packs: string[]; builds: string[]; source?: string; spareJobs?: boolean; asyncJobs?: boolean } | null> {
  try {
    const answer = await fetch(`${url}/health`, { signal: AbortSignal.timeout(15_000) });
    if (!answer.ok) return null;
    const body = (await answer.json()) as { packs?: unknown; builds?: unknown } | null;
    return body && Array.isArray(body.packs) && Array.isArray(body.builds) ? (body as { packs: string[]; builds: string[]; source?: string; spareJobs?: boolean; asyncJobs?: boolean }) : null;
  } catch {
    return null;
  }
}

/** This checkout's replay service, as /health's `source` says a running one's (HOR-7845). */
export const sourceHere = (base = root) => serviceSource(join(base, 'tools/replay'));

/** What the box's service is rebuilt with (HOR-7845): ssh to it by default, stood in for by a test. */
export interface BoxOps {
  /** Null where the box can be rebuilt (ssh reaches it, its service is installed), else why not. Changes nothing. */
  reach(): Promise<string | null>;
  /** The image built on the box from this checkout's files, tagged this commit and current, the service restarted. */
  rebuild(): Promise<string | null>;
}

/**
 * The box over ssh, as deploy/online.md's "Replays on their own box" installs it: D2_REPLAY_HOST and D2_DEPLOY_KEY from
 * .env.deploy, BatchMode (never a prompt: HOR-7840). The rebuild sends tools/replay's Dockerfile, service.ts and
 * format.ts, builds `d2s-replay:<commit>` and `:current`, and restarts d2s-replay; the image before keeps its commit's
 * tag, for "The replay server down"'s rollback.
 */
export function sshOps(env: NodeJS.ProcessEnv, target: Target = 'staging', base = root): BoxOps {
  const { unit, image, dir } = boxService(target);
  const host = env.D2_REPLAY_HOST;
  const key = env.D2_DEPLOY_KEY;
  const missing = !host || !key ? `no ${!host ? 'D2_REPLAY_HOST' : 'D2_DEPLOY_KEY'} in .env.deploy: the box's service can't be rebuilt from here` : null;
  const ssh = ['-i', key ?? '', '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=20', host ?? ''];
  return {
    reach: () =>
      missing
        ? Promise.resolve(missing)
        : new Promise((done) =>
            execFile('ssh', [...ssh, `systemctl is-enabled ${unit} >/dev/null && docker image inspect ${image}:current >/dev/null`], { timeout: 60_000 }, (error, _out, err) =>
              done(error ? `ssh to the replay box (${host}) can't reach its service to rebuild it: ${String(err || error.message).trim().slice(0, 200)}` : null),
            ),
          ),
    rebuild: () => {
      if (missing) return Promise.resolve(missing);
      const commit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: base, encoding: 'utf8' }).trim();
      const remote = `mkdir -p ${dir} && tar -x -C ${dir} && docker build -q -t ${image}:${commit} -t ${image}:current ${dir} && systemctl restart ${unit}`;
      return new Promise((done) => {
        const tar = spawn('tar', [...(process.platform === 'darwin' ? ['--no-mac-metadata'] : []), '-c', '-C', join(base, 'tools/replay'), ...SERVICE_FILES], { env: { ...process.env, COPYFILE_DISABLE: '1' }, stdio: ['ignore', 'pipe', 'inherit'] });
        const remoteRun = spawn('ssh', [...ssh, remote], { stdio: [tar.stdout, 'inherit', 'inherit'] });
        const timer = setTimeout(() => remoteRun.kill(), 15 * 60_000);
        remoteRun.on('close', (code) => {
          clearTimeout(timer);
          done(code === 0 ? null : `the box's image build or restart failed over ssh (exit ${code}): read the lines above`);
        });
      });
    },
  };
}

/**
 * The box's service proven this checkout's (HOR-7845), rebuilt where it isn't, unless `look` (then only said, with ssh
 * proven to reach it). True once /health says this commit's source.
 */
async function sameService(url: string, before: { source?: string }, env: NodeJS.ProcessEnv, look: boolean, ops: BoxOps, fail: (line: string) => boolean, image = 'd2s-replay', base = root): Promise<boolean> {
  const want = sourceHere(base);
  if (before.source === want) {
    console.log(`ok: the replay box runs this commit's replay service (source ${want})`);
    return true;
  }
  const was = before.source ? `service ${before.source}` : 'a service from before /health said its source (12 Nov or older)';
  if (look) {
    const why = await ops.reach();
    if (why) return fail(`the replay box runs ${was}, not this commit's (${want}), and gate 4 couldn't rebuild it: ${why}`);
    console.log(`the replay box runs ${was}, not this commit's (${want}): gate 4 rebuilds it (ssh reaches it)`);
    return true;
  }
  console.log(`the replay box runs ${was}, not this commit's (${want}): rebuilding its image and restarting it`);
  const why = await ops.rebuild();
  if (why) return fail(why);
  const wait = Number(env.D2S_BOX_WAIT_MS) || 120_000;
  let now: { source?: string } | null = null;
  for (const until = Date.now() + wait; Date.now() < until; ) {
    now = await boxHealth(url);
    if (now?.source === want) break;
    await new Promise((done) => setTimeout(done, Math.min(2_000, wait / 10)));
  }
  if (now?.source !== want) return fail(`the replay box still runs ${now?.source ? `service ${now.source}` : now ? 'an older service' : 'nothing that answers'} after the rebuild, not this commit's (${want}): see deploy/online.md, "The replay server down" (the image before: docker tag ${image}:<commit before> ${image}:current)`);
  console.log(`ok: the replay box rebuilt and restarted: it runs this commit's replay service (source ${want})`);
  return true;
}

/**
 * The replay box looked at (`look`: it answers, and the key opens it; nothing handed over), or handed this checkout's
 * simulation and sim pack where it hasn't them, under the names the server serves (staging's `dev` as `dev.<etag>`),
 * exactly as the Worker hands them (replayer.ts supply), then its /health read again: it holds both, or this fails. On
 * 12 Nov the box refused the served name (HOR-7804) and every replay of the night erred: put and check passed, and
 * only a player's run found it.
 */
export async function handBox(target: Target, id: string, env: NodeJS.ProcessEnv, look: boolean, ops?: BoxOps, base = root): Promise<boolean> {
  // `base`: another checkout's service and simulation put back on the box (`--root`, the rollback, HOR-7873).
  ops ??= sshOps(env, target, base);
  const url = (env.D2S_REPLAY_URL ?? REPLAY_BOXES[target]).replace(/\/$/, '');
  const key = env[`ONLINE_${target.toUpperCase()}_REPLAY_KEY`];
  const fail = (line: string) => (console.error(`FAILED: ${line}`), false);
  if (!key) return fail(`no ONLINE_${target.toUpperCase()}_REPLAY_KEY in .env.deploy: the box can't be handed anything`);
  let before = await boxHealth(url);
  if (!before) return fail(`the replay box (${url}) doesn't answer its /health: see deploy/online.md, "The replay server down"`);
  const auth = { authorization: `Bearer ${key}` };
  if (look) {
    // A path the service has none of: 404 past its key, 401 before it. Nothing changes on the box.
    const knock = await fetch(`${url}/key-check`, { headers: auth, signal: AbortSignal.timeout(15_000) }).catch(() => null);
    if (!knock || knock.status === 401 || knock.status === 403) return fail(`the replay box doesn't take ${target}'s replay key (${knock?.status ?? 'no answer'}): put it again (deploy/online.md, "Replays on their own box")`);
    console.log(`ok: the replay box answers (${before.builds.length} builds, ${before.packs.length} sim packs held) and takes ${target}'s replay key`);
    return sameService(url, before, env, true, ops, fail, boxService(target).image, base);
  }
  if (!(await sameService(url, before, env, false, ops, fail, boxService(target).image, base))) return false;
  // A rebuilt box keeps its volume's builds and packs: read again, as it is now.
  before = (await boxHealth(url)) ?? before;
  const build = makeBuild(id, base);
  const bytes = encodeBundle(build);
  const md5 = md5Of(bytes);
  // The name the server hands it under, as it says now (read-only): the bundle's own bytes or nothing.
  const adminKey = env[`ONLINE_${target.toUpperCase()}_ADMIN_KEY`];
  if (!adminKey) return fail(`no ONLINE_${target.toUpperCase()}_ADMIN_KEY in .env.deploy`);
  let served: Served | null = null;
  try {
    const response = await fetch(`${(env.D2S_ONLINE_BASE ?? SERVERS[target]).replace(/\/$/, '')}/v1/admin/simulation?build=${encodeURIComponent(id)}`, { headers: { authorization: `Bearer ${adminKey}` }, signal: AbortSignal.timeout(30_000) });
    if (response.ok) served = (await response.json()) as Served;
    else if (response.status !== 404) return fail(`${target}'s server didn't say how it replays ${id}: it answered ${response.status}`);
  } catch (error) {
    return fail(`${target}'s server didn't say how it replays ${id}: ${(error as Error).message}`);
  }
  const judged = judgeServed(target, id, md5, served);
  if (!judged.ok) return fail(judged.lines[0].replace(/^FAILED: /, ''));
  const name = String(served!.served);
  const pack = makePack();
  for (const [kind, held, path, body] of [
    ['sim pack', before.packs.includes(pack.id), `/packs/${pack.id}`, () => encodeBundle(pack)],
    ['simulation', before.builds.includes(name), `/builds/${name}`, () => bytes],
  ] as const) {
    if (held) {
      console.log(`the replay box holds the ${kind} already (${path.split('/')[2]})`);
      continue;
    }
    const put = await fetch(`${url}${path}`, { method: 'PUT', headers: auth, body: body(), signal: AbortSignal.timeout(120_000) }).catch((error: Error) => ({ ok: false, status: 0, text: async () => error.message }));
    if (!put.ok) return fail(`the replay box didn't take the ${kind} as ${path.split('/')[2]} (${put.status}: ${(await put.text()).slice(0, 200)}): every replay would err. Its image may be older than the server (deploy/online.md, "Replays on their own box": the docker build line, then systemctl restart d2s-replay)`);
    console.log(`the replay box took the ${kind} as ${path.split('/')[2]}`);
  }
  const after = await boxHealth(url);
  if (!after?.builds.includes(name) || !after.packs.includes(pack.id)) return fail(`the replay box's /health doesn't list ${name} and the sim pack ${pack.id} after taking them`);
  // Said last, as the box is now (HOR-7849): this commit's service, with the background's spare room the Worker counts
  // on (replayer.ts spareOnly). 13 Nov's box had neither, and parked every background job for 3 hours.
  if (after.source !== sourceHere(base)) return fail(`the replay box's /health says service ${after.source ?? '(none)'} after taking the build, not this commit's (${sourceHere(base)}): it was swapped meanwhile`);
  if (after.spareJobs !== true) return fail(`the replay box's /health has no spareJobs: its service can't take background jobs in its spare room, and the Worker parks them (deploy/online.md, "Replays on their own box")`);
  // And a long run by collect (HOR-8168): a box without it plays a long job only within what the Worker can wait on.
  if (after.asyncJobs !== true) return fail(`the replay box's /health has no asyncJobs: its service can't take a long run by collect, and every run past about 1.5 hours of play errs (deploy/online.md, "Replays on their own box")`);
  console.log(`ok: the replay box holds this simulation as "${name}" and the sim pack ${pack.id}: ${target}'s replays play on them; its service is this commit's, with its spare room and long runs by collect`);
  return true;
}

// ——— The command line ———

const args = process.argv.slice(2);
const opt = (name: string, fallback: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : fallback;
};
/**
 * The build id a target's put goes under: `--id`, else live's this checkout's build tag, staging's always "dev" (its
 * pages call as "dev" whatever tag the commit has, src/game/online/config.ts onlineBuild).
 */
const defaultId = (target: string) => opt('id', devLike(target) ? 'dev' : buildIdHere());
/** `--root <checkout>`: another checkout's simulation (HOR-7841), an absolute path; else this one. */
const checkoutArg = () => {
  const dir = opt('root', '');
  if (!dir) return root;
  if (!existsSync(join(dir, 'src/game/Game.ts'))) throw new Error(`--root ${dir}: no checkout of the game there`);
  return dir;
};
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const what = args[0];
  const mb = (n: number) => `${(n / 1048576).toFixed(1)} MB`;
  if (what === 'pack' || what === 'build') {
    const bundle = what === 'pack' ? makePack() : makeBuild(opt('id', buildIdHere()));
    const bytes = encodeBundle(bundle);
    const out = opt('out', join(tmpdir(), `${what}-${bundle.id}.gz`));
    writeFileSync(out, bytes);
    console.log(`${what} ${bundle.id}: ${Object.keys(bundle.files).length} files${bundle.sizes ? `, ${Object.keys(bundle.sizes).length} picture sizes` : ''}, ${mb(bytes.length)} -> ${out}`);
  } else if (what === 'put') {
    const target = args[1];
    if (!isTarget(target)) throw new Error('put: staging or live');
    const dry = args.includes('--dry-run');
    const base = checkoutArg();
    const commitOnly = args.includes('--commit-only');
    // The rollback (HOR-7873): another checkout's simulation as the latest too.
    const latest = args.includes('--latest');
    if ((base !== root || commitOnly || latest) && (!devLike(target) || base === root || commitOnly === latest)) throw new Error('--root <checkout> goes with put staging and one of --commit-only or --latest, and each of those with --root');
    // Live's from a person's terminal alone, as every live step (deploy/online.md); a dry run puts nothing anywhere.
    if (target === 'live' && !dry && !(process.stdin.isTTY || (process.env.D2S_OWNER_WORD ?? '').length >= 20)) throw new Error("put live: from a person's terminal only (deploy/deploy.sh does it)");
    const env = deployEnv();
    const put = async (bucket: string, key: string, bundle: Bundle) => {
      const out = join(tmpdir(), `d2s-${bundle.kind}-${bundle.id}.gz`);
      const bytes = encodeBundle(bundle);
      if (dry) return console.log(`would put ${bundle.kind} ${bundle.id} (${mb(bytes.length)}) into ${bucket}/${key} (private)${bundle.kind === 'build' ? `, then check ${target}'s server hands the replay box exactly it (bundle.ts check ${target})` : ''}`);
      writeFileSync(out, bytes);
      // By wrangler into Cloudflare's R2, or through the server's own admin call where it runs on our box (r2Put.ts).
      await putObject({ target, bucket, key, file: out, type: 'application/gzip', env, online: join(root, 'online') });
      console.log(`put ${bundle.kind} ${bundle.id} (${mb(bytes.length)}) into ${bucket} (private)`);
      return md5Of(bytes);
    };
    if (!args.includes('--build-only') && !commitOnly) {
      const pack = makePack();
      // Each pack the apps' extractions hash as (HOR-4429): this one, and the classic one where it has the Warlock (its
      // own files without his part, under the hash a classic install's game has). The Windows and Linux apps' .wav sound
      // names, and a sound mod's missing ones, hash as these (hashTexts.ts, HOR-9484). A D2R one has its mark, so a run
      // on it plays on the server's D2R rules.
      const his = packHasWarlock(pack.files);
      const packs = [pack, ...(his ? [withoutWarlock(pack)] : [])];
      for (const p of packs) {
        await put(`d2s-online-tables-${target}`, `sim/${p.id}.pack.gz`, p);
        if (!packHasWarlock(p.files)) continue;
        const mark = join(tmpdir(), `d2s-d2r-${p.id}`);
        writeFileSync(mark, '');
        if (dry) console.log(`would put the D2R mark into d2s-online-tables-${target}/sim/${p.id}.d2r`);
        else await putObject({ target, bucket: `d2s-online-tables-${target}`, key: `sim/${p.id}.d2r`, file: mark, type: 'application/octet-stream', env, online: join(root, 'online') });
      }
    }
    if (!args.includes('--pack-only')) {
      const build = makeBuild(defaultId(target), base);
      // Staging's simulation kept under its commit too (HOR-7841), first: a run of this build replays on it after every
      // later update. Only `--commit-only`'s earlier checkout stops there, leaving the latest (`dev`) as it is.
      const commit = build.id === 'dev' ? commitHere(base) : null;
      const kept = commit ? await put(`d2s-online-runs-${target}`, commitKey(commit), build) : null;
      if (kept && !(await checkServed(target, build.id, kept, env, commit))) process.exit(1);
      if (!commitOnly) {
        const md5 = await put(`d2s-online-runs-${target}`, `builds/${build.id}.sim.gz`, build);
        // The put checked (HOR-7718): the server replays this build on exactly what was put, or the put fails.
        if (md5 && !(await checkServed(target, build.id, md5, env))) process.exit(1);
      }
    }
  } else if (what === 'check') {
    const target = args[1];
    if (!isTarget(target)) throw new Error('check: staging or live');
    const base = checkoutArg();
    const build = makeBuild(defaultId(target), base);
    const md5 = md5Of(encodeBundle(build));
    const env = deployEnv();
    // Staging's kept under its commit too (HOR-7841); another checkout's (`--root`) under its commit alone, or as the
    // latest too where it was put back so (`--latest`, the rollback, HOR-7873).
    const commit = build.id === 'dev' ? commitHere(base) : null;
    if (commit && !(await checkServed(target, build.id, md5, env, commit))) process.exit(1);
    if ((base === root || args.includes('--latest')) && !(await checkServed(target, build.id, md5, env))) process.exit(1);
  } else if (what === 'page-data') {
    // HOR-7863: a kept /next/ build's pages play on the game data this update's sim pack is (deploy/beta.sh gate 1d);
    // --live-d2's, on the site's d2/, only where staging's server holds its pack.
    const kept = args[1];
    if (!kept || kept.startsWith('--')) throw new Error('page-data: <kept build dir>');
    const found = await pageData(kept, opt('site', 'https://d2survivors.example'), extraction(), fetchText, args.includes('--live-d2') ? (data) => askData('staging', data) : undefined);
    if (found.problem) {
      console.error(`FAIL: ${found.problem}`);
      process.exit(1);
    }
    console.log(`ok: its pages play on game data ${found.page}${found.page === found.pack ? ', the sim pack this update puts' : ', whose sim pack the server holds'}`);
  } else if (what === 'page-served') {
    // HOR-7863: what /next/ serves now, as a fresh player loads it, would start an online run (beta.sh gate 6).
    const next = args[1];
    const target = opt('ask', 'staging');
    if (!next || next.startsWith('--') || !isTarget(target)) throw new Error('page-served: <its URL> --ask staging|live');
    const found = await servedPage(next, fetchText, (data) => askData(target, data));
    if (found.problem) {
      console.error(`FAIL: ${found.problem}`);
      process.exit(1);
    }
    console.log(`ok: ${next}/ plays on game data ${found.page} (its ${found.d2 === 'next' ? 'own' : "site's"} d2/), and a run on it starts`);
  } else if (what === 'box') {
    const target = args[1];
    if (!isTarget(target)) throw new Error('box: staging or live');
    // `--root <checkout>`: that checkout's service and simulation put back on the box (the rollback, HOR-7873).
    if (!(await handBox(target, defaultId(target), deployEnv(), args.includes('--look'), undefined, checkoutArg()))) process.exit(1);
  } else {
    console.error('usage: node tools/replay/bundle.ts pack|build [--out file] | put staging|live [--pack-only|--build-only] [--id build] [--dry-run] | put staging --root <checkout> --commit-only|--latest | check staging|live [--id build] [--root <checkout> [--latest]] | page-data <kept build> [--site url] [--live-d2] | page-served <url> [--ask staging|live] | box staging|candidate|live [--look] [--id build] [--root <checkout>]');
    process.exit(2);
  }
}
