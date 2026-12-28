/**
 * The stage's bots (HOR-7871): online runs played headlessly by ANOTHER checkout's own game and harness bot (its
 * tools/replay/onlinePlay.ts, as check.ts plays them), against the stage's server: an old commit's page plays as an old
 * page does, its build label naming its commit, so its runs replay on its own build or don't. A child process, one per
 * page: the game's modules are that checkout's, loaded through Vite rooted there.
 *
 *   node tools/stage/bot.ts --root <checkout> --base <url> --token <bearer> --account <id> --clock <ms> --plays <json file>
 * Each play is onlinePlay.ts PlayOptions with a `name`; `hero: <class>` first puts the harness's hero who beat Hell's
 * Baal (tools/harness/heroes/<class>-terror.json) as the account's save of its mode, through the stage's /local/save.
 * Every call carries `x-d2s-now`: `--clock` and the page's virtual clock, so the server's clock follows the page's, which is
 * paced to real time while a call is in flight (realWaits.ts), as a real page's waits take real time and no more. A
 * JSON line each play ({name, run, ended, cheated, effect, ...}), then {"done": true, "clock": ms}.
 */
import { readFileSync } from 'node:fs';
import { request as httpRequest } from 'node:http';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { realWaits } from './realWaits.ts';

const args = process.argv.slice(2);
const opt = (name: string, fallback = '') => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] !== undefined ? args[i + 1] : fallback;
};
const root = resolve(opt('root'));
const base = opt('base');
const token = opt('token');
const playsFile = opt('plays');
const plays = JSON.parse(readFileSync(playsFile, 'utf8')) as ({ name: string; hero?: string; mode?: string } & Record<string, unknown>)[];
const from = (path: string) => import(pathToFileURL(join(root, path)).href);

const { loader } = await from('tools/harness/headless/boot.ts');
const { clock, pace } = (await from('tools/harness/headless/env.ts')) as { clock: () => number; pace?: (on: boolean) => void };
// The page's clock paced to real time while a call to the server is in flight (realWaits.ts, HOR-7871): unpaced, it raced
// through its frames during each wait, and the server, whose clock is the page's, saw minutes pass that a real page never
// would, more on a slower machine.
const waits = pace ? realWaits(pace) : null;
const { playOnline } = await from('tools/replay/onlinePlay.ts');
const l = await loader(root);
const account = opt('account');
let offset = Number(opt('clock', String(Date.now())));
let sent = offset;
const headers = () => {
  sent = Math.max(sent, offset + clock());
  return { 'x-d2s-now': String(sent) };
};
const say = (line: unknown) => process.stdout.write(`${JSON.stringify(line)}\n`);

/**
 * A call to the stage over node:http, as the harness's net.ts makes them: a booted page puts its own fetch (the game's
 * files) and its virtual timers in Node's place, so fetch here would ask the page, not the server.
 */
function send(method: string, url: string, headers: Record<string, string>, body?: unknown): Promise<{ status: number; body: Record<string, unknown> | null }> {
  return new Promise((done, fail) => {
    const text = body === undefined ? '' : JSON.stringify(body);
    const req = httpRequest(url, { method, headers: { ...headers, ...(body !== undefined && { 'content-type': 'application/json', 'content-length': String(Buffer.byteLength(text)) }) } }, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (c: Buffer) => chunks.push(c));
      res.on('end', () => {
        let parsed: Record<string, unknown> | null = null;
        try {
          parsed = JSON.parse(Buffer.concat(chunks).toString('utf8')) as Record<string, unknown>;
        } catch {
          parsed = null;
        }
        done({ status: res.statusCode ?? 0, body: parsed });
      });
    });
    req.on('error', fail);
    req.end(text);
  });
}

for (const play of plays) {
  const { name, hero, ...options } = play;
  // Each page an hour after the last (check.ts's way): a page's clock starts again at its boot, so the server's, which
  // only goes forward, is never ahead of a fresh page's (a run's game time against none of the server's is a speed end).
  offset = Math.max(offset, sent) + (play === plays[0] ? 0 : 3_600_000);
  if (hero) {
    const mode = String(options.mode ?? 'softcore');
    const save = JSON.parse(readFileSync(join(root, 'tools/harness/heroes', `${hero}-terror.json`), 'utf8')).checkpoint as Record<string, unknown>;
    if (mode === 'hardcore') save.mode = 'hc';
    else delete save.mode;
    // At the new page's own start, never past it: the last page's clock counted here pushed the server's ahead of the
    // fresh page's (whose clock starts again at its boot), and its run was ended for speed.
    sent = Math.max(sent, offset);
    const auth = { authorization: `Bearer ${token}`, 'x-d2s-build': 'dev', 'x-d2s-now': String(offset) };
    await send('GET', `${base}/v1/save/${mode}`, auth);
    const given = (await send('POST', `${base}/local/save`, {}, { account, mode, save })).body?.given;
    if (given !== 1) {
      say({ name, error: `the hero's save never went in (${given})` });
      continue;
    }
  }
  const server = {
    base,
    token,
    headers: () => headers(),
  };
  // A play paced throughout keeps its own pace (onlinePlay.ts `paced`).
  waits?.setPaced(options.paced === true);
  try {
    const played = await playOnline(l, server, options);
    say({ name, run: played.run, ended: played.ended ?? null, cheated: played.cheated ?? null, effect: played.effect ?? 0, played: played.played ?? null, confirmed: played.confirmed ?? null, resets: played.resets ?? [], seconds: played.seconds, label: played.label ?? null });
  } catch (error) {
    say({ name, error: (error as Error).message });
  }
}
say({ done: true, clock: sent });
process.exit(0);
