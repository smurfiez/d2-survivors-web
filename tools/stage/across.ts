/**
 * The stage's update played mid-run (HOR-7871, deploy/stage.md), and the bots: the old commit's server, box and pages
 * play, then the new commit takes over the same storage as a beta update does (deploy/beta.sh: online held with the
 * update's notice, the Worker swapped, the update's puts in R2, the box rebuilt where that commit's update rebuilds it,
 * online open again), while a run from an old page is still under way.
 *
 * - **Old pages' runs** (HOR-7841): a run ended before the update, its replay still queued; a Terror clear placing on its
 *   board; a run under way across the update. Each must be proven on its own build, and the clear's place published.
 * - **The new page's run** proven on the new build (HOR-7718: a box playing a stale simulation refused every one).
 * - **Bots**: the new page's honest run proven; a run cheating its damage, speed, god mode or a forged item refused by
 *   its replay; a game clock four times real time ended by the server.
 * - Two hours on, nothing "being checked" past 30 minutes.
 */
import { spawn } from 'node:child_process';
import { cpSync, createWriteStream } from 'node:fs';
import { createInterface } from 'node:readline';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { CHECKING_MOST_MS } from './heavy.ts';
import { boardRuns, openRun, placesChecking, runsOf } from './inspect.ts';
import { Box, buildBundle, bytes, Front, packBundle, pumpUntil, putObject, putTables, queueIdle, ROOT, Server, short, updateOf, writeJson } from './run.ts';
import type { Check, Context } from './scenario.ts';
import { Synthetic } from './synthetic.ts';

export interface Played {
  name: string;
  run?: string;
  ended?: { reason: string; ranked?: boolean } | null;
  cheated?: string | null;
  effect?: number;
  error?: string;
}

/** A page of `checkout` playing `plays` against `base` as the account `who` signs in: each play's line. */
export async function bot(checkout: string, base: string, who: { token: string; id: string }, clock: number, plays: Record<string, unknown>[], work: string, name: string): Promise<Played[]> {
  const file = join(work, `bot-${name}.json`);
  writeJson(file, plays);
  const child = spawn(process.execPath, [join(ROOT, 'tools/stage/bot.ts'), '--root', checkout, '--base', base, '--token', who.token, '--account', who.id, '--clock', String(clock), '--plays', file], { cwd: checkout, stdio: ['ignore', 'pipe', 'pipe'] });
  const out: Played[] = [];
  const log: string[] = [];
  child.stderr!.on('data', (d: Buffer) => log.push(d.toString()));
  const outLog = createWriteStream(join(work, `bot-${name}.log`));
  child.stderr!.pipe(outLog);
  createInterface({ input: child.stdout! }).on('line', (text) => {
    outLog.write(`${text}\n`);
    try {
      const line = JSON.parse(text) as Played & { done?: boolean };
      if (line.name) out.push(line);
    } catch {
      // The game's own noise.
    }
  });
  const code = await new Promise<number | null>((done) => child.on('exit', done));
  if (code !== 0 && !out.length) throw new Error(`the bot of ${short(checkout.split('stage-').at(-1) ?? checkout)} ended ${code}: ${log.join('').slice(-600)}`);
  return out;
}

/** What the update puts in R2 (deploy/beta.sh gate 4 at `to`): the new build as "dev", its commit's, the build before kept. */
export function updatePuts(state: string, ctx: Context, before: { checkout: string; commit: string } | null, after: { checkout: string; commit: string }, d2: string) {
  const bundleOf = (c: { checkout: string; commit: string }) => buildBundle(c.checkout, join(ctx.work, 'bundles', `${short(c.commit)}.sim.gz`));
  const what = { ...updateOf(after.checkout), ...(after.commit === ctx.toCommit && before ? ctx.puts : {}) };
  putTables(state, d2);
  const pack = packBundle(d2, join(ctx.work, 'bundles', `pack-${short(after.commit)}-${d2.replace(/[^A-Za-z0-9]/g, '').slice(-12)}.gz`));
  putObject(state, 'TABLES', `sim/${pack.data}.pack.gz`, bytes(pack.file));
  putObject(state, 'RUNS', 'builds/dev.sim.gz', bytes(bundleOf(after)));
  if (what.commitSims) putObject(state, 'RUNS', `builds/dev-${after.commit.slice(0, 7)}.sim.gz`, bytes(bundleOf(after)));
  if (before && what.keepsBefore && before.commit !== after.commit) putObject(state, 'RUNS', `builds/dev-${before.commit.slice(0, 7)}.sim.gz`, bytes(bundleOf(before)));
  return { pack: pack.data, ...what };
}

/** The run's proof as the stage reads it: its truth, and its last replay's error. */
function proofLine(state: string, run: string | undefined) {
  const r = runsOf(state).find((x) => x.id === run);
  return { truth: r?.proof ?? null, line: r ? `${r.proof ?? 'no proof'}${r.error ? ` (${r.error})` : ''} [jobs ${r.jobs.join('/') || 'none'}]` : 'no run' };
}

/** The update, as beta.sh plays it: held with its notice, the swap, open again. The new server. */
export async function update(ctx: Context, front: Front, server: Server, box: Box, state: string, boxData: string, boxPort: number, label: string, beforeSwap?: () => void): Promise<{ server: Server; box: Box; puts: ReturnType<typeof updatePuts> }> {
  const now = await server.clock();
  await server.admin('POST', '/update', { update: { at: now, back: now + 15 * 60_000 } });
  await server.admin('POST', '/shut', { shut: true });
  front.hold();
  await server.stop();
  beforeSwap?.();
  let next = box;
  if (ctx.box !== ctx.boxBefore) {
    await box.stop();
    next = await Box.start(ctx.box, boxData, { port: boxPort, workers: ctx.boxWorkers, log: join(ctx.work, `${label}-box.log`) });
  }
  const puts = updatePuts(state, ctx, { checkout: ctx.from, commit: ctx.fromCommit }, { checkout: ctx.to, commit: ctx.toCommit }, ctx.serverD2);
  const after = await Server.start(ctx.to, state, next.url, { port: server.port, hold: true, sample: 'all', log: join(ctx.work, `${label}-server-to.log`) });
  front.to(after.base);
  front.release();
  await after.admin('POST', '/update', { update: null });
  await after.admin('POST', '/shut', { shut: false });
  return { server: after, box: next, puts };
}

export async function across(ctx: Context): Promise<Check[]> {
  const checks: Check[] = [];
  const say = (ok: boolean, what: string, detail: string) => checks.push({ ok, what, detail });
  const state = join(ctx.work, 'across');
  const boxData = join(ctx.work, 'across-box');
  // The beta as it stands before: the old commit's puts, its box, its server (its replays held, so some are played after
  // the update, as a queue's are), behind the address pages call.
  updatePuts(state, ctx, null, { checkout: ctx.from, commit: ctx.fromCommit }, ctx.serverD2);
  let box = await Box.start(ctx.boxBefore, boxData, { workers: ctx.boxWorkers, log: join(ctx.work, 'across-box.log') });
  const boxPort = box.started.port;
  let server = await Server.start(ctx.from, state, box.url, { hold: true, sample: 'all', log: join(ctx.work, 'across-server-from.log') });
  const front = await new Front().listen();
  front.to(server.base);
  try {
    const player = await new Synthetic(front.url, server.smokeKey, 1, 'Bot', await server.clock()).signIn();
    // Old pages: a run ended before the update, a Terror clear, both left for their replays.
    const before = await bot(ctx.from, front.url, player, (await server.clock()) + 60_000, [
      { name: 'ended', seconds: ctx.seconds },
      { name: 'clear', hero: 'sorceress', cls: 'sorceress', start: { kind: 'terror', offer: 0 }, seconds: 900 },
    ], ctx.work, 'old');
    // A tier the bot lost is no clear to judge: the next offer, from the hero put again, three at most (updateClear.ts's tries).
    for (let offer = 1; offer < (ctx.smoke ? 1 : 3) && before.find((p) => p.name === 'clear')?.ended?.reason !== 'won'; offer++) {
      const [again] = await bot(ctx.from, front.url, player, (await server.clock()) + 60_000, [{ name: 'clear', hero: 'sorceress', cls: 'sorceress', start: { kind: 'terror', offer }, seconds: 900 }], ctx.work, `old-clear-${offer}`);
      const at = before.findIndex((p) => p.name === 'clear');
      if (again && at >= 0) before.splice(at, 1, again);
      else if (again) before.push(again);
    }
    // A run under way across the update: its page plays on through it, in real time as a player's does (a headless page
    // runs far faster, and the swap's seconds were minutes of silence to it).
    const under = bot(ctx.from, front.url, player, (await server.clock()) + 60_000, [{ name: 'under', seconds: ctx.seconds * 1.5, paced: true, runClock: 'wall' }], ctx.work, 'under');
    let begun = false;
    for (let i = 0; i < 600 && !begun; i++) {
      begun = (openRun(state, player.id, 'softcore')?.batches ?? 0) >= 1;
      if (!begun) await sleep(500);
    }
    const swapped = await update(ctx, front, server, box, state, boxData, boxPort, 'across');
    server = swapped.server;
    box = swapped.box;
    const [mid] = await under;
    // The new page.
    const after = await bot(ctx.to, front.url, player, (await server.clock()) + 60_000, [{ name: 'new', seconds: ctx.seconds }], ctx.work, 'new');
    await server.local('POST', 'deliver');
    await pumpUntil(server, () => queueIdle(server), { stepMs: 10_000, realMs: 1000, mostStageMs: 4 * 3600_000 });
    const ended = before.find((p) => p.name === 'ended');
    const clear = before.find((p) => p.name === 'clear');
    const fresh = after.find((p) => p.name === 'new');
    const old = [ended, mid].map((p) => ({ p, ...proofLine(state, p?.run) }));
    say(old.every((o) => o.truth === 'proven'), `old pages' runs are proven on their own build after the update (HOR-7841)`, old.map((o) => `${o.p?.name ?? '?'} ${o.p?.run ?? o.p?.error ?? 'no run'}: ${o.line}`).join('; '));
    const clearProof = proofLine(state, clear?.run);
    const row = boardRuns(state).find((b) => b.id === clear?.run);
    const cleared = clear?.ended?.reason === 'won';
    say(
      cleared && clearProof.truth === 'proven' && row?.proof === 'proven',
      "an old page's Terror clear is proven and its place publishes itself",
      cleared ? `${clear!.run}: ${clearProof.line}; its board row ${row ? row.proof : 'missing'}` : `no clear to judge: ${clear?.ended?.reason ?? clear?.error ?? 'not ended'} (the bot lost the tier)`,
    );
    const freshProof = proofLine(state, fresh?.run);
    say(freshProof.truth === 'proven', 'the new page\'s run is proven on the new build (HOR-7718)', `${fresh?.run ?? fresh?.error ?? 'no run'}: ${freshProof.line}`);

    // ——— Bots: honest proven, every cheat refused ———
    const all = [
      { name: 'damage', tamper: 'damage', cls: 'barbarian', seconds: ctx.seconds * 3 },
      { name: 'speed', tamper: 'speed', seconds: ctx.seconds },
      { name: 'god', tamper: 'god', cls: 'paladin', equip: false, afk: true, seconds: ctx.seconds * 4, cheatFrom: (ctx.seconds * 2) / 3, cheatFor: ctx.seconds },
      { name: 'forge', tamper: 'forge', seconds: ctx.seconds },
      // Two minutes at least (check.ts's): the clock four times as fast passes the server's slack with room to spare.
      { name: 'clock', tamper: 'clock', seconds: Math.max(ctx.seconds * 2, 120) },
    ];
    // The smoke: the two short cheats and the clock's; the long ones (damage, god mode) on the test runner.
    const cheats = await bot(ctx.to, front.url, player, (await server.clock()) + 60_000, ctx.smoke ? all.filter((c) => ['speed', 'forge', 'clock'].includes(c.name)) : all, ctx.work, 'cheats');
    await pumpUntil(server, () => queueIdle(server), { stepMs: 10_000, realMs: 1000, mostStageMs: 4 * 3600_000 });
    const refused = cheats.filter((c) => c.name !== 'clock').map((c) => ({ c, ...proofLine(state, c.run) }));
    say(
      refused.every((r) => r.truth === 'refused' && !!r.c.cheated),
      `every cheating run (${refused.map((r) => r.c.name).join(', ')}) is refused by its replay`,
      refused.map((r) => `${r.c.name}: ${r.c.cheated ? r.line : `the cheat never took (${r.c.error ?? 'no effect'})`}`).join('; '),
    );
    const clockRun = cheats.find((c) => c.name === 'clock');
    say(clockRun?.ended?.reason === 'speed', "a game clock at four times real time is ended by the server's clock check", `${clockRun?.ended?.reason ?? clockRun?.error ?? 'not ended'}`);

    // ——— Nothing left checking ———
    await server.advance(2 * 3600_000);
    await pumpUntil(server, () => queueIdle(server), { stepMs: 10_000, realMs: 1000, mostStageMs: 3600_000 });
    const { stuck, held } = placesChecking(state, await server.clock(), CHECKING_MOST_MS);
    say(stuck.length === 0, 'two hours after the update, no place stays "being checked" past 30 minutes with nothing holding it', `${stuck.length ? stuck.slice(0, 4).join('; ') : 'none'}${held.length ? `; held: ${held.slice(0, 3).join('; ')}` : ''} (the update applied ${server.applied.length ? server.applied.join(', ') : 'no new migration'})`);
  } finally {
    front.close();
    await server.stop();
    await box.stop();
    // Its accounts as they stand at the end, proven runs, refused cheats and a clear on its board: the history scenario's
    // own testers where it has none pulled.
    cpSync(state, join(ctx.work, 'history-source'), { recursive: true });
  }
  return checks;
}
