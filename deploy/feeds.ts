// The desktop app's installers and update feed for a downloads-only release (deploy/downloads.sh, docs/release.md
// "Desktop-only releases"): since the 20 Nov takedown d2survivors.example serves /download/ and nothing else of the site,
// so a release is the installers alone (the Mac's two, Apple silicon's and Intel's, Windows' and Linux's). What electron-builder wrote into release/ (desktop/dist.ts) is checked
// here before anything goes up, staged under the names the server serves, and checked again as players get it.
//   node deploy/feeds.ts check <release dir> <build>          the three feeds name <build>, and every file they name is
//                                                             there with the feed's size and sha512; the upload's list
//   node deploy/feeds.ts stage <release dir> <build> <out>    those files into <out> (APFS clones where it can), the
//                                                             installers also under the website's stable names
//   node deploy/feeds.ts verify <site url> <build> <release dir>
//                                                             what players get: each feed names <build> (as the apps ask,
//                                                             and past any cache), each file it names answers with its
//                                                             size, the stable names are this build's, / answers
//   node deploy/feeds.ts live-build <site url>                the build live's Windows feed names (latest.yml)
// Exit 1 with each problem on stderr; nothing here reaches the server but verify's and live-build's GETs.
import { createHash } from 'node:crypto';
import { constants, copyFileSync, existsSync, mkdirSync, openSync, readFileSync, readSync, closeSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fromSemver, semver } from '../tools/version.ts';

/** The three feeds electron-updater reads (desktop/updates.ts), one per platform. */
export const FEEDS = ['latest-mac.yml', 'latest.yml', 'latest-linux.yml'] as const;
export type FeedName = (typeof FEEDS)[number];

/**
 * The website's download links' names (HOR-1602), which never change: each the installer its feed names that `file`
 * matches. The Mac's feed names two, Apple silicon's and an Intel Mac's (HOR-8713).
 */
export const STABLE: readonly { feed: FeedName; name: string; file: RegExp }[] = [
  { feed: 'latest-mac.yml', name: 'D2-Survivors-mac-arm64.dmg', file: /-mac-arm64\.dmg$/ },
  { feed: 'latest-mac.yml', name: 'D2-Survivors-mac-x64.dmg', file: /-mac-x64\.dmg$/ },
  { feed: 'latest.yml', name: 'D2-Survivors-Setup-win-x64.exe', file: /\.exe$/ },
  { feed: 'latest-linux.yml', name: 'D2-Survivors-linux-x64.AppImage', file: /\.AppImage$/ },
];

export interface FeedFile {
  url: string;
  size: number;
  sha512: string;
}
export interface Feed {
  version: string;
  path: string;
  files: FeedFile[];
}

const unquote = (value: string) => value.trim().replace(/^['"]|['"]$/g, '');

/** A latest*.yml as electron-builder writes it: its version, its path, and each file it lists. */
export function parseFeed(text: string): Feed {
  const feed: Feed = { version: '', path: '', files: [] };
  let file: Partial<FeedFile> | null = null;
  for (const raw of text.replace(/\r/g, '').split('\n')) {
    const top = /^(version|path):\s*(.*)$/.exec(raw);
    if (top) {
      feed[top[1] as 'version' | 'path'] = unquote(top[2]);
      continue;
    }
    const item = /^\s+-\s+(\w+):\s*(.*)$/.exec(raw);
    const field = item ?? /^\s+(\w+):\s*(.*)$/.exec(raw);
    if (!field || !/^\s/.test(raw)) continue;
    if (item) {
      file = {};
      feed.files.push(file as FeedFile);
    }
    if (!file) continue;
    const [, key, value] = field;
    if (key === 'url' || key === 'sha512') file[key] = unquote(value);
    else if (key === 'size') file.size = Number(unquote(value));
  }
  return feed;
}

/** A file's sha512, base64, as the feeds carry it. */
function sha512(path: string) {
  return Buffer.from(createHash('sha512').update(readFileSync(path)).digest('hex'), 'hex').toString('base64');
}

/** What goes into download/: the feeds, every file they name and its blockmap if there is one, and the stable names. */
export interface Upload {
  /** The name it's served under in download/. */
  name: string;
  /** The file in the release dir it is. */
  from: string;
}

/**
 * The release dir checked against `build`: each feed there, naming `build`'s version, every file it names present with
 * the size and sha512 it says, its installer named for `build`. Returns the problems, and the upload when there are none.
 */
export function checkRelease(dir: string, build: string): { problems: string[]; uploads: Upload[] } {
  const problems: string[] = [];
  const uploads: Upload[] = [];
  if (!/^\d{8}\.\d+$/.test(build)) return { problems: [`${build} isn't a build number (20261121.1)`], uploads };
  const version = semver(build);
  for (const name of FEEDS) {
    const at = join(dir, name);
    if (!existsSync(at)) {
      problems.push(`${name} is missing from ${dir}: build that platform (npm run desktop:dist, desktop:dist:win, desktop:dist:linux)`);
      continue;
    }
    const feed = parseFeed(readFileSync(at, 'utf8'));
    if (feed.version !== version) {
      problems.push(`${name} names ${feed.version || 'no version'} (build ${fromSemver(feed.version) ?? '?'}), not build ${build} (${version}): build it again from this commit`);
      continue;
    }
    const named = [...new Set([feed.path, ...feed.files.map((f) => f.url)].filter(Boolean))];
    if (!named.length) problems.push(`${name} names no file`);
    const installers = STABLE.filter((s) => s.feed === name).map((s) => ({ name: s.name, from: named.find((file) => s.file.test(file)), file: s.file }));
    for (const i of installers) if (!i.from) problems.push(`${name} names no ${i.file.source.replace(/\\|\$/g, '')} installer`);
    for (const file of named) {
      if (!file.includes(`-${build}-`)) problems.push(`${name} names ${file}, which isn't named for build ${build}`);
      const local = join(dir, file);
      if (!existsSync(local)) {
        problems.push(`${name} names ${file}, which isn't in ${dir}`);
        continue;
      }
      const listed = feed.files.find((f) => f.url === file);
      if (listed && statSync(local).size !== listed.size) problems.push(`${file} is ${statSync(local).size} bytes, ${name} says ${listed.size}: a copy cut short, or another build's`);
      else if (listed?.sha512 && sha512(local) !== listed.sha512) problems.push(`${file}'s sha512 isn't the one ${name} says: another build's file`);
      uploads.push({ name: file, from: file });
      // Its blockmap, for differential updates (HOR-396); the AppImage carries its own.
      if (existsSync(`${local}.blockmap`)) uploads.push({ name: `${file}.blockmap`, from: `${file}.blockmap` });
    }
    for (const i of installers) if (i.from && existsSync(join(dir, i.from))) uploads.push({ name: i.name, from: i.from });
    uploads.push({ name, from: name });
  }
  const seen = new Set<string>();
  return { problems, uploads: problems.length ? [] : uploads.filter((u) => !seen.has(u.name) && seen.add(u.name)) };
}

/** The uploads copied into `out` (emptied first): clones on APFS, so hundreds of MB cost nothing and take no time. */
export function stageRelease(dir: string, uploads: Upload[], out: string) {
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  for (const { name, from } of uploads) copyFileSync(join(dir, from), join(out, name), constants.COPYFILE_FICLONE);
}

/** The last `bytes` of a file, hashed: enough to tell one build's installer from another's without reading it all. */
function tailHash(path: string, bytes: number) {
  const size = statSync(path).size;
  const length = Math.min(bytes, size);
  const buffer = Buffer.alloc(length);
  const fd = openSync(path, 'r');
  try {
    readSync(fd, buffer, 0, length, size - length);
  } finally {
    closeSync(fd);
  }
  return createHash('sha256').update(buffer).digest('hex');
}

const TAIL = 1 << 20;
type Fetch = typeof fetch;

/** A file's size as the server says it, from a one-byte range (Content-Range's total), or its status when it fails. */
async function servedSize(url: string, get: Fetch): Promise<{ status: number; size: number | null }> {
  const answer = await get(url, { headers: { Range: 'bytes=0-0' }, cache: 'no-store' });
  await answer.body?.cancel();
  const total = /\/(\d+)$/.exec(answer.headers.get('content-range') ?? '')?.[1];
  const length = answer.headers.get('content-length');
  return { status: answer.status, size: total ? Number(total) : answer.status === 200 && length ? Number(length) : null };
}

/**
 * What players get from `site` once `build` is live: each feed names it, asked as the apps ask (no query: what an edge
 * would hand them) and past any cache; each file a feed names answers with the size it says; each stable name is this
 * build's installer (its size and its last MB the local file's); and / answers: 200 with the plain website up (HOR-8691,
 * deploy/site.md), 404 with it down and the downloads kept; anything else is the server failing.
 */
export async function verifySite(site: string, build: string, dir: string, fetcher: Fetch = fetch): Promise<{ problems: string[]; ok: string[] }> {
  // A server that doesn't answer is a status 599, said like any other, never a throw halfway through the checks.
  const get: Fetch = (url, init) => fetcher(url, init).catch(() => new Response(null, { status: 599 }));
  const problems: string[] = [];
  const ok: string[] = [];
  const base = site.replace(/\/$/, '');
  const version = semver(build);
  const fresh = () => `?deploy=${Math.random().toString(36).slice(2)}`;
  for (const name of FEEDS) {
    for (const query of ['', fresh()]) {
      const answer = await get(`${base}/download/${name}${query}`, { cache: 'no-store' });
      const feed = parseFeed(answer.ok ? await answer.text() : '');
      if (!answer.ok) problems.push(`/download/${name}${query ? ' (past the cache)' : ''} answers ${answer.status}`);
      else if (feed.version !== version) problems.push(`/download/${name}${query ? ' (past the cache)' : ' (as the apps ask)'} names ${feed.version}, not ${version}`);
      else if (!query) ok.push(`/download/${name} names ${version}`);
      if (query || !answer.ok || feed.version !== version) continue;
      for (const file of [...new Set([feed.path, ...feed.files.map((f) => f.url)])]) {
        const want = feed.files.find((f) => f.url === file)?.size ?? (existsSync(join(dir, file)) ? statSync(join(dir, file)).size : null);
        const served = await servedSize(`${base}/download/${encodeURIComponent(file)}${fresh()}`, get);
        if (served.status !== 206 && served.status !== 200) problems.push(`/download/${file} answers ${served.status}`);
        else if (want !== null && served.size !== want) problems.push(`/download/${file} is ${served.size ?? '?'} bytes, not ${want}`);
        else ok.push(`/download/${file} answers ${served.status}, ${served.size} bytes`);
      }
    }
  }
  const { uploads } = checkRelease(dir, build);
  for (const { name: stable } of STABLE) {
    const local = uploads.find((u) => u.name === stable);
    if (!local) {
      problems.push(`no local installer to hold /download/${stable} against (${dir})`);
      continue;
    }
    const path = join(dir, local.from);
    const url = `${base}/download/${stable}${fresh()}`;
    const served = await servedSize(url, get);
    const size = statSync(path).size;
    if (served.status !== 206 && served.status !== 200) {
      problems.push(`/download/${stable} answers ${served.status}`);
      continue;
    }
    if (served.size !== size) {
      problems.push(`/download/${stable} is ${served.size ?? '?'} bytes, not ${local.from}'s ${size}: still another build's`);
      continue;
    }
    const tail = await get(url, { headers: { Range: `bytes=-${Math.min(TAIL, size)}` }, cache: 'no-store' });
    const hash = createHash('sha256').update(Buffer.from(await tail.arrayBuffer())).digest('hex');
    if (hash !== tailHash(path, TAIL)) problems.push(`/download/${stable}'s last MB isn't ${local.from}'s: another build's`);
    else ok.push(`/download/${stable} is ${local.from}`);
  }
  const root = await get(`${base}/${fresh()}`, { cache: 'no-store' });
  await root.body?.cancel();
  if (root.status !== 200 && root.status !== 404) problems.push(`/ answers ${root.status}: neither the plain website (200) nor down (404)`);
  else ok.push(`/ answers ${root.status}${root.status === 200 ? ' (the plain website)' : ' (no website)'}`);
  return { problems, ok };
}

/** The build live's Windows feed names, or null when it can't be read. */
export async function liveBuild(site: string, get: Fetch = fetch) {
  const answer = await get(`${site.replace(/\/$/, '')}/download/latest.yml?deploy=${Date.now()}`, { cache: 'no-store' });
  return answer.ok ? fromSemver(parseFeed(await answer.text()).version) : null;
}

function fail(problems: string[]) {
  for (const problem of problems) console.error(problem);
  process.exit(1);
}

if (process.argv[1] && import.meta.filename === process.argv[1]) {
  const [command, ...args] = process.argv.slice(2);
  if (command === 'check' && args.length === 2) {
    const { problems, uploads } = checkRelease(args[0], args[1]);
    if (problems.length) fail(problems);
    for (const u of uploads) console.log(u.name === u.from ? u.name : `${u.name} (${u.from})`);
  } else if (command === 'stage' && args.length === 3) {
    const { problems, uploads } = checkRelease(args[0], args[1]);
    if (problems.length) fail(problems);
    stageRelease(args[0], uploads, args[2]);
    console.log(`Staged ${uploads.length} files for build ${args[1]} in ${args[2]}`);
  } else if (command === 'verify' && args.length === 3) {
    const { problems, ok } = await verifySite(args[0], args[1], args[2]);
    for (const line of ok) console.log(`  OK: ${line}`);
    for (const line of problems) console.error(`  WARNING: ${line}`);
    if (problems.length) process.exit(1);
  } else if (command === 'live-build' && args.length === 1) {
    console.log((await liveBuild(args[0])) ?? 'none');
  } else {
    console.error('usage: node deploy/feeds.ts check <dir> <build> | stage <dir> <build> <out> | verify <site> <build> <dir> | live-build <site>');
    process.exit(2);
  }
}
