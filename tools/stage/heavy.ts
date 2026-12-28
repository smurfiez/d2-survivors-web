/**
 * The stage's heavy player (HOR-7871, deploy/stage.md): synthetic players shaped like a player's 13 Nov history, on the new
 * commit's server and the box that update leaves, their replays on the stand-in simulation (run.ts standInBuild) so a
 * replay takes a fixed minute of the stage's clock and the box's own program decides the rest.
 *
 * - **A chain with dead gaps** (HOR-7858): two runs on a build whose replays err, then six placing runs; a moderator
 *   settles the first place past the gaps (`--past-refused`). Every place must be proven.
 * - **A bulk re-check beside fresh clears** (HOR-7856): a heavy account's hundreds of runs across five builds, four of
 *   them dead, every replay erred; the cause fixed, a moderator's replay-again asks them all again, and at once five
 *   other players each end a placing run. Each fresh clear is proven within the alert's 30 minutes of its end.
 * - **Nothing left checking**: two hours on (the hourly sweep), no place "being checked" 30 minutes past its end with
 *   nothing holding it, and the server's own alert (opsCheck.ts measure) finds none.
 * - **The background** (HOR-7845): on staging's own sample rules a player's runs wait unproven for the background's
 *   spare-room proving; the box the update leaves proves every one within two hours, none waiting an hour.
 */
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { encodeBundle } from '../replay/format.ts';
import { backgroundWaiting, placesChecking, runsOf } from './inspect.ts';
import { Box, putObject, putTables, Server, standInBuild, standInPack, writeJson } from './run.ts';
import type { Check, Context } from './scenario.ts';
import { Synthetic, SYNTHETIC_DATA, type Ended } from './synthetic.ts';

/** The alert's threshold (alerts.ts `checking-hours` 0.5): a place checking past this is a player waiting. */
export const CHECKING_MOST_MS = 30 * 60_000;
/** A replay on the stand-in: real ms, and the stage's clock moved this much a real 100 ms, so it's a minute of stage time. */
const REPLAY_REAL_MS = 400;
/** What deploy's `maintenance.ts verify` calls a parked background replay (online/maintenance.ts PARKED_MINUTES), said. */
const PARKED_MINUTES = 15;
/**
 * The background's longest wait the stage lets pass: 13 Nov's box parked it three hours and proved none, while the box
 * that takes it proves every run, a job now and then waiting near 20 minutes for its turn (the stage, 13 Nov).
 */
const PARKED_MOST_MINUTES = 60;
const STEP_MS = 15_000;

const BUILDS = ['b1b1b1b1b', 'b2b2b2b2b', 'b3b3b3b3b', 'b4b4b4b4b', 'b5b5b5b5b'];
const DEAD = 'deadbeef0';

export async function heavy(ctx: Context): Promise<Check[]> {
  const checks: Check[] = [];
  const say = (ok: boolean, what: string, detail: string) => checks.push({ ok, what, detail });
  const state = join(ctx.work, 'heavy');
  const planFile = join(ctx.work, 'heavy-plan.json');
  const plan = { delayMs: REPLAY_REAL_MS, deadCommits: [DEAD, ...BUILDS.slice(0, 4)] };
  writeJson(planFile, plan);
  putTables(state, ctx.serverD2);
  putObject(state, 'TABLES', `sim/${SYNTHETIC_DATA}.pack.gz`, encodeBundle(standInPack(SYNTHETIC_DATA)));
  putObject(state, 'RUNS', 'builds/dev.sim.gz', encodeBundle(standInBuild()));
  // Staging's box: four replays at once, four waiting (deploy/d2s-replay.service).
  const box = await Box.start(ctx.box, join(ctx.work, 'heavy-box'), { workers: 4, queue: 4, log: join(ctx.work, 'heavy-box.log'), env: { D2S_STAGE_PLAN: planFile } });
  const server = await Server.start(ctx.to, state, box.url, { sample: 'all', log: join(ctx.work, 'heavy-server.log') });
  try {
    const pump = async (test: () => Promise<boolean>, mostStageMs: number) => {
      const until = (await server.clock()) + mostStageMs;
      for (;;) {
        if (await test()) return true;
        const now = await server.advance(STEP_MS);
        if (now >= until) return test();
        await sleep(100);
      }
    };
    const idle = async () => {
      const q = (await server.local('GET', 'state')).queue as { waiting: number; busy: number };
      return q.waiting === 0 && q.busy === 0;
    };
    const player = async (n: number, tag: string) => new Synthetic(server.base, server.smokeKey, n, tag, await server.clock()).signIn();
    const play = async (p: Synthetic, mode: 'softcore' | 'hardcore', commit: string) => {
      p.now = Math.max(p.now, await server.clock());
      return p.run(mode, { commit });
    };

    // ——— A chain with dead gaps (HOR-7858) ———
    const g = await player(1, 'Gap');
    const gaps = [await play(g, 'hardcore', DEAD), await play(g, 'hardcore', DEAD)];
    const places: Ended[] = [];
    for (let i = 0; i < 6; i++) places.push(await play(g, 'hardcore', BUILDS[4]));
    await pump(idle, 6 * 3600_000);
    const truth = async (p: Synthetic, mode: string, run: string) => (await p.proof(mode, run)).truth as string | null;
    const before = await Promise.all(places.map((r) => truth(g, 'hardcore', r.run)));
    const gapTruth = await Promise.all(gaps.map((r) => truth(g, 'hardcore', r.run)));
    const settled = await server.admin('POST', '/run/settle', { run: places[0].run, account: g.id, mode: 'hardcore', pastChain: true });
    await pump(async () => (await idle()) && (await Promise.all(places.map((r) => truth(g, 'hardcore', r.run)))).every((t) => t === 'proven'), 3600_000);
    const after = await Promise.all(places.map((r) => truth(g, 'hardcore', r.run)));
    say(
      after.every((t) => t === 'proven'),
      'a chain with dead gaps settles: a moderator settles the first place past them, and every place after is proven (HOR-7858)',
      `gaps ${gapTruth.join(', ')}; places before the settle: ${before.join(', ')}; settle answered ${settled.status}${settled.status !== 200 ? ` ${JSON.stringify(settled.body).slice(0, 160)}` : ''}; after: ${after.join(', ')}`,
    );

    // ——— A bulk re-check beside fresh clears (HOR-7856) ———
    const h = await player(2, 'Heavy');
    const runs = ctx.heavyRuns;
    for (let i = 0; i < runs; i++) await play(h, 'softcore', BUILDS[i % BUILDS.length]);
    await pump(idle, 48 * 3600_000);
    const erred = Number(((await server.admin('GET', `/flagged`)).body.accounts as { id: string; errors?: number }[] | undefined)?.find((a) => a.id === h.id)?.errors ?? 0);
    // The cause fixed (the builds kept), then the moderator's replay-again, and five players' placing runs at once.
    writeJson(planFile, { ...plan, deadCommits: [DEAD] });
    const again = await server.admin('POST', '/replay-again', { account: h.id });
    const asked = Number(again.body.jobs?.softcore ?? 0) + Number(again.body.jobs?.hardcore ?? 0);
    const fresh: { p: Synthetic; run: string; end: number; proven: number | null }[] = [];
    for (let i = 0; i < 5; i++) {
      const p = await player(10 + i, 'Fresh');
      const ended = await play(p, 'hardcore', BUILDS[4]);
      fresh.push({ p, run: ended.run, end: ended.at, proven: null });
    }
    await pump(async () => {
      const now = await server.clock();
      for (const f of fresh) if (f.proven === null && (await truth(f.p, 'hardcore', f.run)) === 'proven') f.proven = now;
      return fresh.every((f) => f.proven !== null);
    }, 8 * 3600_000);
    const waits = fresh.map((f) => (f.proven === null ? null : f.proven - f.end));
    const worst = Math.max(...waits.map((w) => w ?? Infinity));
    say(
      worst <= CHECKING_MOST_MS,
      `five fresh clears beside a bulk replay-again of ${asked} jobs are each proven within the alert's 30 minutes (HOR-7856)`,
      `${ctx.smoke ? '(a smoke: too few runs to starve a clear even on old code) ' : ''}${runs} runs across ${BUILDS.length} builds, ${erred || 'their'} errored replays asked again; each clear waited ${waits.map((w) => (w === null ? 'never proven' : `${Math.round(w / 60_000)} min`)).join(', ')} (a replay a minute, ${(await server.local('GET', 'state')).queue.consumers} consumers, box 4+4)`,
    );

    // ——— Nothing left checking ———
    await pump(idle, 12 * 3600_000);
    await server.advance(2 * 3600_000);
    await pump(idle, 3600_000);
    const now = await server.clock();
    const { stuck, held } = placesChecking(state, now, CHECKING_MOST_MS);
    const alert = await server.admin('GET', '/alerts');
    const checking = ((alert.body.now ?? []) as { name?: string; firing?: boolean; line?: string }[]).filter((f) => f.name === 'checking' && f.firing);
    say(
      stuck.length === 0 && checking.length === 0,
      'two hours on, no place stays "being checked" past 30 minutes, and the server\'s own alert finds none',
      `${stuck.length || checking.length ? `${stuck.length} place(s) stuck: ${stuck.slice(0, 4).join('; ')}${checking.length ? `; the alert: ${checking.map((c) => c.line).join(' ')}` : ''}` : 'none stuck'}${held.length ? `; ${held.length} held for a moderator by design (its own replay's error, or an unproven run before it)` : ''}`,
    );
  } finally {
    await server.stop();
  }

  // ——— The background on the box the update leaves (HOR-7845) ———
  // Staging's own sample rules (a new account's runs are rarely replayed), so a player's runs wait unproven for the
  // background's spare-room proving (HOR-7772), one at a time; the box that takes it or parks it is the update's.
  const bgState = join(ctx.work, 'heavy-bg');
  putTables(bgState, ctx.serverD2);
  putObject(bgState, 'TABLES', `sim/${SYNTHETIC_DATA}.pack.gz`, encodeBundle(standInPack(SYNTHETIC_DATA)));
  putObject(bgState, 'RUNS', 'builds/dev.sim.gz', encodeBundle(standInBuild()));
  // The box idle first: the jobs it took from the main part still playing would leave the background no spare room.
  for (let i = 0; i < 120; i++) {
    const h = await box.health();
    if (!h.running && !h.waiting) break;
    await sleep(500);
  }
  const bg = await Server.start(ctx.to, bgState, box.url, { log: join(ctx.work, 'heavy-bg-server.log') });
  const BACKGROUND_RUNS = ctx.smoke ? 8 : 20;
  try {
    const p = await new Synthetic(bg.base, bg.smokeKey, 3, 'Heavy', await bg.clock()).signIn();
    for (let i = 0; i < BACKGROUND_RUNS; i++) {
      p.now = Math.max(p.now, await bg.clock());
      await p.run('softcore', { commit: BUILDS[4] });
    }
    const most = { count: 0, oldestMinutes: 0 };
    const until = (await bg.clock()) + 2 * 3600_000;
    while ((await bg.clock()) < until) {
      const waiting = backgroundWaiting(bgState, await bg.clock());
      if ((waiting.oldestMinutes ?? 0) > most.oldestMinutes) Object.assign(most, { count: waiting.count, oldestMinutes: waiting.oldestMinutes ?? 0 });
      await bg.advance(STEP_MS);
      await sleep(100);
    }
    const proven = runsOf(bgState).filter((r) => r.account === p.id && r.proof === 'proven').length;
    say(
      proven === BACKGROUND_RUNS && most.oldestMinutes < PARKED_MOST_MINUTES,
      `the box the update leaves proves the background: every unproven run within two hours, none waiting an hour (HOR-7845)`,
      `${proven} of ${BACKGROUND_RUNS} unproven runs proven in two hours; ${most.oldestMinutes ? `the longest wait ${most.oldestMinutes} min (${most.count} waiting then${most.oldestMinutes >= PARKED_MINUTES ? `; maintenance.ts verify calls ${PARKED_MINUTES} parked` : ''})` : 'none waited'}`,
    );
  } finally {
    await bg.stop();
    await box.stop();
  }
  return checks;
}
