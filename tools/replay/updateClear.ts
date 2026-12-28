/**
 * The beta update's honest Terror clear (HOR-7810; the owner, 12 Nov: players were used as testers): one Terror tier
 * cleared by the harness's bot through the game's own online page and run client, as a player plays it, under the beta's
 * exact build name ("preview <branch> ·<commit>", deploy.sh --preview's), then judged as any player's run is: its replay's
 * verdict proven, and the clear on its tier's public board (`GET /v1/lb/boards/tier-N`, read signed out). A row there
 * means the run's record was read against the save and kept (run_records, boardRows.ts publishRun writes no row
 * without it), it placed, it's proven and nobody's hidden it. Then the account is deleted, and its row must go with it.
 *
 * On 12 Nov every replay erred on the box (HOR-7804), no clear placed for its build name (HOR-7806), and the box had
 * played a stale simulation for days (HOR-7718): no check played a clear to the board, so players found all three.
 *
 * Its own account: `smoke+load999999@d2survivors.example`, whose code staging answers to the smoke key (the load test's
 * addresses, emailCode.ts smokeAddress; the load test counts up from 1). Never the smoke's own account, whose made-up runs
 * are refused by design and hide it from the boards. Its hero: the harness's fixed hero who beat Hell's Baal
 * (tools/harness/heroes/<class>-terror.json), put whole by the smoke key's `smoke-save` (staging alone). Its calls carry
 * the smoke key as X-D2S-Past-Shut, which the server honours only while an update holds online shut, so it plays the
 * held server before any player is let back in. The run's start carries no smoke key: it's judged as a player's.
 *
 * HOR-7849 (13 Nov's red team): every call has a timeout (net.ts CALL_MS) and the safe ones are tried again (`retried`:
 * the verdict's and the board's reads, the save put whole, the account deleted). The account is deleted on every way out
 * past its sign-in, and one found with a save already (a clear before that failed and left it) is deleted and signed
 * into again first: a run it left unproven made the next clear's place wait on its chain. Before the clear one short
 * run is played and left, so the clear's place waits on that run's proof (its chain, HOR-7772), as a player's next run
 * does; the board is waited for longer (`chainWait`) while it shows the run "being checked".
 *
 *   D2_BUILD_ID="preview <branch>" node tools/replay/updateClear.ts staging     the deployed server, the real replay box,
 *                                                                              in real time (deploy/beta.sh, gate 5)
 *   ... [--class sorceress] [--tries 3] [--verdict-wait 900]
 *   ... --deep N [--class barbarian] [--slot 1]
 *                                  a deep tier instead (HOR-8136 part 3, deploy/beta.sh gate 5c; the owner's 17 Nov): the
 *                                  hero's ladder raised to N, one replay of Terror N played however it ends, proven by
 *                                  the real box; no board. Its own account (smoke+load99999<slot>), so several play at once
 *   ... --root <checkout>          the page of another checkout (deploy/beta.sh gate 5b, HOR-7841: the build before the
 *                                  update, from its worktree, where it has no updateClear.ts of its own): its game and its
 *                                  hero, driven by this harness, the run's header naming its commit
 * Locally it's tools/replay/check.ts --only updateclear (deploy/beta.sh, gate 1): the Worker in Node and this
 * checkout's replay service, the server held for an update the same way.
 * Prints `UPDATE CLEAR {json}` and exits 0 only where every step held.
 */
import { readFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import type { Loader } from '../harness/headless/boot.ts';
import { json, retried } from './net.ts';
import { playOnline, smokeSession, type Played } from './onlinePlay.ts';

/** The honest clear's own account (the module's header). */
export const CLEAR_ADDRESS = 'smoke+load999999@d2survivors.example';
export const CLEAR_NAME = 'UpdateCheck';
/** The deep tiers' accounts (gate 5c), one a slot (1 to 4), so the four may play two at a time: each its own hero and chain. */
export const deepAccount = (slot: number) => ({ address: `smoke+load99999${slot}@d2survivors.example`, name: `UpdateDeep-${'ABCD'[slot - 1] ?? 'A'}` });
/** The beta's build name as a page shows it (vite.config.ts buildLabel with deploy.sh --preview's D2_BUILD_ID). */
export const BETA_LABEL = /^preview \S+ ·[0-9a-f]{7,40}\+?$/;

export interface ClearServer {
  base: string;
  /** Staging's smoke key (the local server's own). */
  smokeKey: string;
  /** Every call's other headers (the local server's clock). */
  headers?: () => Record<string, string>;
}

export interface ClearOptions {
  cls?: string;
  /** Offers tried (each a run of the tier, from the hero's save put again), till one is cleared. */
  tries?: number;
  /** Real time (a real server's). */
  paced?: boolean;
  /** Real seconds the replay's verdict is waited for. */
  verdictWait?: number;
  /** Real seconds the board is waited for, once proven, where the run isn't on it at all. */
  boardWait?: number;
  /** Real seconds the board is waited for where the run is "being checked" there, its chain still proving (HOR-7849). */
  chainWait?: number;
  /** One short run played and left before the clear, so the clear's place waits on its chain (HOR-7849; true). */
  lostFirst?: boolean;
  /** World seconds of that short run (20). */
  lostSeconds?: number;
  /** Lines as it goes. */
  say?: (line: string) => void;
  /**
   * A deep tier (HOR-8136 part 3): the hero's ladder raised to it (cleared and best; her open tier and its offers as they
   * are, terror.ts readTerrorRecord), one replay of it played however it ends (the bot dies or runs out there), and its
   * replay's verdict proven. No short run before it and no board: a run that doesn't place is replayed in the
   * background, or asked for as a moderator asks it (`adminKey`).
   */
  deep?: number;
  /** World seconds the deep run plays at most (300). */
  deepSeconds?: number;
  /** The admin key: a deep run no job was asked for after `askAfter` real seconds (120) is asked for (`replay-run`). */
  adminKey?: string;
  askAfter?: number;
  /** Its own account where several play at once (`deepAccount`); the honest clear's otherwise. */
  slot?: number;
}

export interface Cleared {
  ok: boolean;
  /** The step that failed, where one did. */
  failed?: 'label' | 'session' | 'hero' | 'clear' | 'verdict' | 'board' | 'cleanup' | 'network';
  /** The deep tier played (HOR-8136), where it was one. */
  deep?: number;
  label: string;
  run: string | null;
  tier: number | null;
  verdict: string | null;
  lines: string[];
}

/** The hero who beat Hell's Baal, as the harness keeps her: her save and her open tier's offers. */
export function heroSave(root: string, cls: string): Record<string, any> {
  return JSON.parse(readFileSync(`${root}/tools/harness/heroes/${cls}-terror.json`, 'utf8')).checkpoint as Record<string, any>;
}

/**
 * Her save with her ladder cleared to `tier` (HOR-8136), so a replay of it may be played: best and cleared alone, her open
 * tier and its offers as they are (terror.ts readTerrorRecord wants the offers at the open tier), as check.ts tierwin's.
 */
export function deepSave(save: Record<string, any>, cls: string, tier: number): Record<string, any> {
  const record = save.terror?.[cls];
  if (!record) throw new Error(`the ${cls}'s Terror save has no ladder`);
  return { ...save, terror: { ...save.terror, [cls]: { ...record, best: Math.max(record.best ?? 0, tier), cleared: tier } } };
}

/** The rows and those being checked of a tier's board, as anyone reads it: signed out, no build. */
export async function boardOf(server: ClearServer, tier: number): Promise<{ rows: string[]; checking: string[] }> {
  const answer = await retried(`${server.base}/v1/lb/boards/tier-${tier}`, { headers: { ...server.headers?.() } });
  const body = json(answer) as { rows?: { id: string }[]; checking?: { id: string }[] };
  return { rows: (body.rows ?? []).map((r) => r.id), checking: (body.checking ?? []).map((r) => r.id) };
}

/**
 * One honest Terror clear, proven and on its board, then its account gone (the module's header). `l` is the harness's
 * loader on this checkout (its page's build label is the run's), `root` the checkout.
 *
 * Its account goes whatever the end (HOR-7849): a run left behind unproven by a clear that failed made the next update's
 * clear wait on its chain. So an account found with a save already (a clear before that never deleted it) is deleted
 * and signed into again, fresh; and every way out past the sign-in, a call that never answered among them, deletes it.
 * Before the clear, one short run is played and left (`lostFirst`): the clear's place then waits on that run's proof,
 * its chain (HOR-7772, HOR-7841's settled chains), as a player's second run of the day does.
 */
export async function updateClear(l: Loader, root: string, server: ClearServer, options: ClearOptions = {}): Promise<Cleared> {
  const cls = options.cls ?? 'sorceress';
  const lines: string[] = [];
  const say = (line: string) => {
    lines.push(line);
    options.say?.(line);
  };
  const label: string = (await l.load('/src/game/build.ts')).BUILD_ID;
  const result = (failed: Cleared['failed'] | undefined, rest: Partial<Cleared> = {}): Cleared => ({ ok: !failed, ...(failed && { failed }), label, run: null, tier: null, verdict: null, lines, ...(options.deep && { deep: options.deep }), ...rest });
  const { address, name } = options.slot ? deepAccount(options.slot) : { address: CLEAR_ADDRESS, name: CLEAR_NAME };
  // The beta's exact build name: a run under "dev" never met HOR-7806's record check.
  if (!BETA_LABEL.test(label)) {
    say(`FAIL the page's build is "${label}", not the beta's ("preview <branch> ·<commit>"): run it with D2_BUILD_ID="preview <branch>"`);
    return result('label');
  }
  say(`the page's build: "${label}"`);
  const build: string = (await l.load('/src/game/online/config.ts')).onlineBuild();
  const past = () => ({ ...server.headers?.(), 'x-d2s-past-shut': server.smokeKey });
  const signIn = async () => {
    let last: unknown = null;
    for (let i = 0; i < 3; i++) {
      try {
        return await smokeSession(server.base, server.smokeKey, build, past(), address, name);
      } catch (error) {
        last = error;
        await sleep(Number(process.env.D2S_NET_GAP_MS ?? 2000) * (i + 1));
      }
    }
    throw last;
  };
  let token: string;
  try {
    token = await signIn();
  } catch (error) {
    say(`FAIL no session for ${address}: ${(error as Error).message}`);
    return result('session');
  }
  const auth = () => ({ 'x-d2s-build': build, authorization: `Bearer ${token}`, ...past() });
  let gone = false;
  try {
    // A clear before this one that never deleted its account left its runs: deleted, and signed into again, fresh.
    if (await used(server, auth())) {
      say(`${address} has a save already (a clear before this one left it): deleted, and signed into again`);
      if (!(await removeAccount(server, auth(), say))) return result('cleanup');
      token = await signIn();
      if (await used(server, auth())) {
        say(`FAIL ${address} still has a save after its account was deleted`);
        return result('cleanup');
      }
    }
    const cleared = options.deep ? await deepOn(l, root, server, cls, options.deep, auth, past, say, options) : await clearOn(l, root, server, cls, auth, past, say, options);
    if (!cleared.ok) return result(cleared.failed, cleared);
    // Its traces removed, as the smoke removes its own: the account deleted, its row with it.
    gone = true;
    if (!(await removeAccount(server, auth(), say))) return result('cleanup', cleared);
    // A deep run places nowhere: no row to look for.
    if (options.deep) {
      say('its account deleted');
      return result(undefined, cleared);
    }
    const after = await boardOf(server, cleared.tier!);
    if (after.rows.includes(cleared.run!) || after.checking.includes(cleared.run!)) {
      say(`FAIL run ${cleared.run} is still on tier ${cleared.tier}'s board after its account was deleted`);
      return result('cleanup', cleared);
    }
    say(`its account deleted, its row gone from the board`);
    return result(undefined, cleared);
  } catch (error) {
    // A call that never answered, past its tries: the step it stopped, said; the account goes below.
    say(`FAIL ${(error as Error).message}`);
    return result('network');
  } finally {
    if (!gone) await removeAccount(server, auth(), say).catch((error: Error) => say(`FAIL its account wasn't deleted (${error.message}): delete it by hand (the smoke address's +load999999)`));
  }
}

/** The clear itself, signed in: the short run left, the tier cleared, its verdict, its board. */
async function clearOn(l: Loader, root: string, server: ClearServer, cls: string, auth: () => Record<string, string>, past: () => Record<string, string>, say: (line: string) => void, options: ClearOptions): Promise<Partial<Cleared> & { ok: boolean }> {
  const hero = heroSave(root, cls);
  const putHero = async () => {
    const put = await retried(`${server.base}/v1/save/softcore/smoke-save`, { method: 'POST', headers: { ...auth(), 'content-type': 'application/json', 'x-d2s-smoke': server.smokeKey }, body: JSON.stringify({ save: hero }) });
    if (put.status !== 200) say(`FAIL the hero's save wasn't taken (${put.status}: ${put.text.slice(0, 200)}): the server needs HOR-7810's smoke-save`);
    return put.status === 200;
  };
  const tierOf = (offer: number) => Number(hero.terror?.[cls]?.offers?.[offer]?.tier ?? hero.terror?.[cls]?.open ?? 1);
  // One short run, left (the account's chain then holds a run before the clear, unproven till its replay comes).
  if (options.lostFirst ?? true) {
    if (!(await putHero())) return { ok: false, failed: 'hero' };
    const lost = await playOnline(l, { base: server.base, token: auth().authorization.slice(7), headers: past }, { cls, start: { kind: 'terror', offer: 0 }, seconds: options.lostSeconds ?? 20, paced: !!options.paced, ...(options.paced && { runClock: 'wall' as const }) });
    say(`a short run first, left: run ${lost.run ?? 'none'} ${lost.ended ? lost.ended.reason : 'not ended'} after ${lost.seconds.toFixed(0)} s (the clear's place waits on its proof)`);
    if (!lost.run || !lost.ended) {
      say('FAIL the short run before the clear never started or ended: nothing for the clear to wait on');
      return { ok: false, failed: 'clear' };
    }
  }
  const tries = Math.max(1, options.tries ?? 3);
  let played: Played | null = null;
  let tier: number | null = null;
  for (let i = 0; i < tries; i++) {
    // Her save put again before each try: a tier lost lowers what's open, and the next offer is the save's own.
    if (!(await putHero())) return { ok: false, failed: 'hero', tier };
    const offer = i % 3;
    tier = tierOf(offer);
    const try_ = await playOnline(l, { base: server.base, token: auth().authorization.slice(7), headers: past }, { cls, start: { kind: 'terror', offer }, seconds: 900, paced: !!options.paced, ...(options.paced && { runClock: 'wall' as const }) });
    say(`try ${i + 1}: ${cls}, Terror tier ${tier} (offer ${offer}): run ${try_.run ?? 'none'} ${try_.ended ? `${try_.ended.reason}${try_.ended.ranked ? ', ranked' : ''}` : 'not ended'} after ${try_.seconds.toFixed(0)} s${try_.played !== undefined ? ` (${(try_.played / 1800).toFixed(1)} min of play)` : ''}`);
    if (try_.run && try_.ended?.reason === 'won' && try_.ended.ranked) {
      played = try_;
      break;
    }
  }
  if (!played?.run) {
    say(`FAIL no tier cleared in ${tries} tries: no honest clear to judge`);
    return { ok: false, failed: 'clear', tier };
  }
  const run = played.run;
  // The replay's verdict, as the smoke reads it (the smoke key: the whole truth). A placing run stays "checking" till
  // its chain is proven too (HOR-7772), the short run's replay among it.
  const until = Date.now() + (options.verdictWait ?? 900) * 1000;
  let proof: Record<string, any> = {};
  for (;;) {
    proof = json(await retried(`${server.base}/v1/run/softcore/${run}`, { headers: { ...auth(), 'x-d2s-smoke': server.smokeKey } }));
    if (proof.truth === 'proven' || proof.truth === 'refused' || Date.now() > until) break;
    await sleep(3000);
  }
  const job = (proof.jobs ?? []).at(-1)?.verdict;
  const verdict = proof.truth === 'proven' ? 'proven' : `${proof.truth ?? 'no verdict'}${job?.judged?.why ? `: ${job.judged.why}` : job?.error ? `: ${job.error}` : ''}`;
  if (proof.truth !== 'proven') {
    say(`FAIL run ${run}'s replay: ${verdict} (${proof.replay ?? ''})`);
    return { ok: false, failed: 'verdict', run, tier, verdict };
  }
  say(`run ${run}: proven by its replay${job?.seconds ? ` (${Number(job.seconds).toFixed(0)} s)` : ''}`);
  // On its board for anyone, signed out: its record kept, placed, proven, shown. A row "being checked" waits on its
  // chain (an earlier run of the account's still to prove): waited for longer (chainWait) than one not there at all.
  const since = Date.now();
  let board = await boardOf(server, tier!);
  let chained = false;
  while (!board.rows.includes(run)) {
    const checking = board.checking.includes(run);
    if (checking && !chained) {
      chained = true;
      say(`run ${run}: being checked on tier ${tier}'s board, its chain still proving: waiting for it`);
    }
    if (Date.now() - since > (checking ? (options.chainWait ?? 600) : (options.boardWait ?? 60)) * 1000) break;
    await sleep(2000);
    board = await boardOf(server, tier!);
  }
  if (!board.rows.includes(run)) {
    say(`FAIL run ${run} is not on tier ${tier}'s board for anyone (${board.checking.includes(run) ? 'still being checked: its chain never proved' : 'not there'}): its record wasn't kept, or it's hidden`);
    return { ok: false, failed: 'board', run, tier, verdict };
  }
  say(`run ${run}: on tier ${tier}'s board, read signed out`);
  return { ok: true, run, tier, verdict };
}

/**
 * A deep tier (HOR-8136 part 3, the owner's 17 Nov): her ladder raised to `tier`, one replay of it played however it ends,
 * and its replay's verdict proven, on the real box (the module's header). Its tier's count of monsters and its boss's own
 * players come through the online proof before players do. It places nowhere (a death, or a run the bot left), so its
 * replay comes from the background's spare room (replays.ts background); where none was asked within `askAfter`, it's
 * asked for as a moderator asks a run (`replay-run`: the admin call, its account named). Refused or erred is a FAIL with
 * the verdict's line.
 */
async function deepOn(l: Loader, root: string, server: ClearServer, cls: string, tier: number, auth: () => Record<string, string>, past: () => Record<string, string>, say: (line: string) => void, options: ClearOptions): Promise<Partial<Cleared> & { ok: boolean }> {
  const hero = deepSave(heroSave(root, cls), cls, tier);
  const put = await retried(`${server.base}/v1/save/softcore/smoke-save`, { method: 'POST', headers: { ...auth(), 'content-type': 'application/json', 'x-d2s-smoke': server.smokeKey }, body: JSON.stringify({ save: hero }) });
  if (put.status !== 200) {
    say(`FAIL the hero's save wasn't taken (${put.status}: ${put.text.slice(0, 200)}): the server needs HOR-7810's smoke-save`);
    return { ok: false, failed: 'hero', tier };
  }
  const played = await playOnline(l, { base: server.base, token: auth().authorization.slice(7), headers: past }, { cls, start: { kind: 'replay', tier }, seconds: options.deepSeconds ?? 300, paced: !!options.paced, ...(options.paced && { runClock: 'wall' as const }) });
  say(`${cls}, a replay of Terror ${tier}: run ${played.run ?? 'none'} ${played.ended ? played.ended.reason : 'not ended'} after ${played.seconds.toFixed(0)} s${played.played !== undefined ? ` (${(played.played / 1800).toFixed(1)} min of play)` : ''}`);
  if (!played.run || !played.ended) {
    say(`FAIL the replay of Terror ${tier} never started or ended: nothing to prove`);
    return { ok: false, failed: 'clear', tier };
  }
  const run = played.run;
  const start = Date.now();
  const until = start + (options.verdictWait ?? 900) * 1000;
  let asked = false;
  let proof: Record<string, any> = {};
  for (;;) {
    proof = json(await retried(`${server.base}/v1/run/softcore/${run}`, { headers: { ...auth(), 'x-d2s-smoke': server.smokeKey } }));
    const jobs = (proof.jobs ?? []) as { state: string; verdict?: { error?: string } | null }[];
    if (proof.truth === 'proven' || proof.truth === 'refused' || jobs.some((j) => j.state === 'error') || Date.now() > until) break;
    // No job asked for it yet, past the wait: asked for as a moderator asks a run (its account named: it has no board row).
    if (!asked && !jobs.length && Date.now() - start > (options.askAfter ?? 120) * 1000) {
      asked = true;
      if (!options.adminKey) say(`run ${run}: no replay asked for it in ${options.askAfter ?? 120} s, and no admin key to ask: waiting on the background`);
      else {
        const me = json(await retried(`${server.base}/v1/me`, { headers: auth() })) as { account?: { id?: string } };
        const ask = await retried(`${server.base}/v1/admin/run/replay-again`, {
          method: 'POST',
          headers: { ...server.headers?.(), authorization: `Bearer ${options.adminKey}`, 'content-type': 'application/json' },
          body: JSON.stringify({ run, account: me.account?.id, mode: 'softcore', actor: 'beta-update', reason: `gate 5c: a replay of Terror ${tier} proven before players come back (HOR-8136)` }),
        });
        say(`run ${run}: no replay asked for it in ${options.askAfter ?? 120} s: asked as a moderator asks it (${ask.status}${ask.status === 200 ? '' : `: ${ask.text.slice(0, 200)}`})`);
      }
    }
    await sleep(3000);
  }
  const job = (proof.jobs ?? []).at(-1)?.verdict;
  const erred = (proof.jobs ?? []).find((j: { state: string }) => j.state === 'error');
  const verdict = proof.truth === 'proven' ? 'proven' : `${erred ? 'erred' : (proof.truth ?? 'no verdict')}${job?.judged?.why ? `: ${job.judged.why}` : job?.error ? `: ${job.error}` : job?.parted?.why ? `: ${job.parted.why}` : ''}`;
  if (proof.truth !== 'proven') {
    say(`FAIL run ${run}'s replay of Terror ${tier}: ${verdict}`);
    return { ok: false, failed: 'verdict', run, tier, verdict };
  }
  // Why it was replayed (a deep run is `flagged` by tier 2 as it ends, a moderator's ask `full`), and what flagged it.
  const reasons = [...new Set((proof.jobs ?? []).map((j: { reason?: string }) => j.reason ?? '?'))].join(', ');
  const flags = ((proof.stats?.flags ?? []) as unknown[]).map((f) => (typeof f === 'string' ? f : ((f as { flag?: string; name?: string }).flag ?? (f as { name?: string }).name ?? JSON.stringify(f)))).join(', ');
  say(`run ${run}: Terror ${tier} proven by its replay${job?.seconds ? ` (${Number(job.seconds).toFixed(0)} s, ${job.maxRssMB ?? '?'} MB)` : ''}, asked as ${reasons || '?'}${flags ? ` (flags: ${flags})` : ''}`);
  return { ok: true, run, tier, verdict };
}

/** Whether the signed-in account has a save in either mode already (a fresh account's are empty). */
async function used(server: ClearServer, headers: Record<string, string>): Promise<boolean> {
  const me = await retried(`${server.base}/v1/me`, { headers });
  if (me.status !== 200) throw new Error(`GET /v1/me: ${me.status} ${me.text.slice(0, 200)}`);
  const modes = (json(me).modes ?? {}) as Record<string, { save?: { empty?: boolean } }>;
  return Object.values(modes).some((m) => m.save?.empty === false);
}

async function removeAccount(server: ClearServer, headers: Record<string, string>, say: (line: string) => void): Promise<boolean> {
  const gone = await retried(`${server.base}/v1/me`, { method: 'DELETE', headers });
  if (gone.status !== 200) say(`FAIL its account wasn't deleted (${gone.status}: ${gone.text.slice(0, 200)}): delete it by hand (the smoke address's +load999999)`);
  return gone.status === 200;
}

// ——— The command line: staging ———

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const args = process.argv.slice(2);
  const opt = (name: string, fallback: string) => {
    const i = args.indexOf(`--${name}`);
    return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : fallback;
  };
  const target = args[0];
  if (target !== 'staging') {
    console.error('usage: D2_BUILD_ID="preview <branch>" node tools/replay/updateClear.ts staging [--class sorceress] [--tries 3] [--verdict-wait 900] [--root <checkout>] [--deep N [--slot 1-4] [--deep-seconds 300]]  (locally: tools/replay/check.ts --only updateclear)');
    process.exit(2);
  }
  const keyName = `ONLINE_${target.toUpperCase()}_SMOKE_KEY`;
  const smokeKey = process.env[keyName];
  if (!smokeKey) {
    console.error(`updateClear.ts: no ${keyName} in the environment (.env.deploy's)`);
    process.exit(1);
  }
  // This checkout's page, or another's (`--root`, HOR-7841: the build before the update, deploy/beta.sh gate 5b).
  const root = opt('root', fileURLToPath(new URL('../..', import.meta.url)));
  const { loader } = await import('../harness/headless/boot.ts');
  const l = await loader(root);
  const base = (process.env.D2S_ONLINE_BASE ?? `https://api-${target}.d2survivors.example`).replace(/\/$/, '');
  const deep = Number(opt('deep', '0'));
  if (opt('deep', '') && (!Number.isInteger(deep) || deep < 1)) {
    console.error('updateClear.ts: --deep takes a tier, a whole number');
    process.exit(2);
  }
  const slot = Number(opt('slot', deep ? '1' : '0'));
  if (deep && !(slot >= 1 && slot <= 4)) {
    console.error('updateClear.ts: --slot is 1 to 4 (each deep run its own account)');
    process.exit(2);
  }
  // The admin key, to ask a deep run's replay as a moderator does where the background never came (.env.deploy's).
  const adminKey = process.env[`ONLINE_${target.toUpperCase()}_ADMIN_KEY`];
  const tag = deep ? `[T${deep} ${opt('class', 'sorceress')}] ` : '';
  const cleared = await updateClear(l, root, { base, smokeKey }, {
    cls: opt('class', 'sorceress'),
    tries: Number(opt('tries', '3')),
    verdictWait: Number(opt('verdict-wait', '900')),
    paced: true,
    say: (line) => console.log(`  ${tag}${line}`),
    ...(deep && { deep, slot, adminKey, deepSeconds: Number(opt('deep-seconds', '300')) }),
  });
  console.log(`UPDATE CLEAR ${JSON.stringify({ ok: cleared.ok, failed: cleared.failed ?? null, label: cleared.label, run: cleared.run, tier: cleared.tier, verdict: cleared.verdict, ...(deep && { deep, cls: opt('class', 'sorceress') }) })}`);
  process.exit(cleared.ok ? 0 : 1);
}
