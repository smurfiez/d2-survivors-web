/**
 * The stage's load (HOR-7871, deploy/stage.md): about a thousand ordinary players against the new commit's server, by
 * that commit's own load test (tools/online-load.ts, its LOCAL mode: real time, the stage's smoke and admin keys), each
 * signing in, knocking at the door, loading, doing the camp and playing runs. Their runs carry X-D2S-Load, so no replay.
 * Pass: no answer the server failed (a 5xx other than the door's chosen `full`, or no answer at all), no run the server
 * ended under its player, and the load test's own Mac watch never stopped it.
 */
import { spawn } from 'node:child_process';
import { createWriteStream, existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { putTables, Server } from './run.ts';
import type { Check, Context } from './scenario.ts';

/** The load test, from the new checkout, against `base`: its exit code. */
function loadTest(ctx: Context, server: Server, argv: string[], log: string): Promise<number | null> {
  const child = spawn(process.execPath, [join(ctx.to, 'tools/online-load.ts'), ...argv, '--base', server.base, '--state', join(ctx.work, 'load-accounts.json'), '--out', join(ctx.work, 'load')], {
    cwd: ctx.to,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, ONLINE_STAGING_SMOKE_KEY: server.smokeKey, ONLINE_STAGING_ADMIN_KEY: server.adminKey },
  });
  const out = createWriteStream(log, { flags: 'a' });
  child.stdout!.pipe(out);
  child.stderr!.pipe(out);
  return new Promise((done) => child.on('exit', done));
}

export async function load(ctx: Context): Promise<Check[]> {
  const state = join(ctx.work, 'load-state');
  putTables(state, ctx.serverD2);
  // No box: the load test's runs ask for no replay.
  const server = await Server.start(ctx.to, state, 'http://127.0.0.1:9', { log: join(ctx.work, 'load-server.log') });
  const log = join(ctx.work, 'load.log');
  try {
    const players = ctx.loadPlayers;
    const prepared = await loadTest(ctx, server, ['prepare', '--accounts', String(players), '--concurrency', '40'], log);
    if (prepared !== 0) return [{ ok: false, what: `${players} players sign in`, detail: `the load test's prepare ended ${prepared}: see ${log}` }];
    const stepped = await loadTest(ctx, server, ['step', '--players', String(players), '--ramp', ctx.smoke ? '20' : '60', '--hold', ctx.smoke ? '40' : '180'], log);
    const reports = existsSync(join(ctx.work, 'load')) ? readdirSync(join(ctx.work, 'load')).filter((f) => f.startsWith(`online-load-step${players}-`)).sort() : [];
    if (!reports.length) return [{ ok: false, what: `${players} players play at once`, detail: `no report (the step ended ${stepped}): see ${log}` }];
    const report = JSON.parse(readFileSync(join(ctx.work, 'load', reports.at(-1)!), 'utf8')) as {
      stopped: string | null;
      routes: Record<string, { n: number; p95: number; answers: Record<string, number> }>;
      runsEndedByServer: Record<string, number>;
      runs: number;
      batches: number;
      mac: { load1Most: number };
    };
    const failed: string[] = [];
    let calls = 0;
    for (const [route, r] of Object.entries(report.routes)) {
      calls += r.n;
      for (const [answer, n] of Object.entries(r.answers)) {
        const status = Number(answer.split(' ')[0]);
        if (status === 0 || (status >= 500 && !/full/.test(answer))) failed.push(`${route} ${answer} ×${n}`);
      }
    }
    const ended = Object.entries(report.runsEndedByServer ?? {});
    const slowest = Object.entries(report.routes).sort((a, b) => b[1].p95 - a[1].p95)[0];
    return [
      {
        ok: !report.stopped && failed.length === 0 && ended.length === 0,
        what: `${players} ordinary players at once: no call the server failed, no run it ended under its player`,
        detail: report.stopped
          ? `the load test stopped: ${report.stopped}`
          : `${calls} calls, ${report.runs} runs, ${report.batches} batches; ${failed.length ? `failed: ${failed.slice(0, 5).join(', ')}` : 'none failed'}; ${ended.length ? `runs ended by the server: ${ended.map(([k, v]) => `${k} ×${v}`).join(', ')}` : 'no run ended by the server'}; slowest p95 ${slowest ? `${slowest[0]} ${slowest[1].p95} ms` : '-'}; the Mac's load at most ${report.mac.load1Most.toFixed(1)}`,
      },
    ];
  } finally {
    await server.stop();
  }
}
