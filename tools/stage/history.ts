/**
 * The stage's history replay (HOR-7871, deploy/stage.md): the testers' records as staging holds them (fixtures.ts, the
 * export call), or, where none were pulled, the across scenario's own accounts as they stood at its end, put into a fresh
 * storage under the old commit's server and box, then the update played (across.ts update) and every account back.
 *
 * - Every run proven before the update is proven after it, and every Terror board row too (HOR-7718: a box on a stale
 *   simulation refused honest runs for days).
 * - No place "being checked" past 30 minutes with nothing holding it, once the queue's jobs have all been sent (the
 *   export has no queue: the sweep sends a job again 3 hours on): a place whose chain is whole settles by itself
 *   (HOR-7858), and a run left waiting on its own build proves (HOR-7841).
 * - Every item of every save passes the new build's item check, with the page's tables and with the server's (HOR-7861).
 * - Every hero starts a run on the page's own game data, with no smoke key: the server must hold its sim pack (HOR-7863).
 */
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { dataHashOf } from '../replay/bundle.ts';
import { update, updatePuts } from './across.ts';
import { accountsIn, fixtureFromState, importFixture, readFixtures, type Fixture } from './fixtures.ts';
import { CHECKING_MOST_MS } from './heavy.ts';
import { boardRuns, placesChecking, runsOf } from './inspect.ts';
import { Box, call, Front, pumpUntil, queueIdle, ROOT, Server, writeJson } from './run.ts';
import type { Check, Context } from './scenario.ts';

/** The item check in a child (items.ts): each tables' faults, and how many items it read. */
async function itemCheck(ctx: Context, saves: { account: string; mode: string; save: unknown }[]) {
  const file = join(ctx.work, 'history-saves.json');
  writeJson(file, saves);
  const child = spawn(process.execPath, [join(ROOT, 'tools/stage/items.ts'), '--root', ctx.to, '--saves', file, '--tables', `page=${join(ctx.pageD2, 'itemstats.json')}`, '--tables', `server=${join(ctx.serverD2, 'itemstats.json')}`], { cwd: ctx.to, stdio: ['ignore', 'pipe', 'pipe'] });
  let line = '';
  let err = '';
  child.stderr!.on('data', (d: Buffer) => (err += d.toString()));
  createInterface({ input: child.stdout! }).on('line', (text) => {
    if (text.startsWith('{')) line = text;
  });
  await new Promise((done) => child.on('exit', done));
  if (!line) throw new Error(`the item check said nothing: ${err.slice(-400)}`);
  return JSON.parse(line) as { page: { account: string; mode: string; item: string; why: string }[]; server: { account: string; mode: string; item: string; why: string }[]; counted: number };
}

export async function history(ctx: Context): Promise<Check[]> {
  const checks: Check[] = [];
  const say = (ok: boolean, what: string, detail: string) => checks.push({ ok, what, detail });
  const source = join(ctx.work, 'history-source');
  let fixtures: Fixture[];
  let whose: string;
  if (ctx.fixtures) {
    fixtures = readFixtures(ctx.fixtures);
    whose = `${fixtures.length} testers' records from ${ctx.fixtures}`;
  } else if (existsSync(source)) {
    fixtures = accountsIn(source).map((a) => fixtureFromState(source, a));
    whose = `the across scenario's ${fixtures.length} account(s) as they stood at its end (no testers' records given: --fixtures)`;
  } else {
    return [{ ok: false, what: 'history has records to replay', detail: 'no --fixtures, and no across scenario before it to make its own' }];
  }
  const state = join(ctx.work, 'history');
  const said = fixtures.flatMap((f) => importFixture(state, f, join(ctx.from, 'online/migrations')));
  const before = runsOf(state);
  const boardBefore = boardRuns(state);
  updatePuts(state, ctx, null, { checkout: ctx.from, commit: ctx.fromCommit }, ctx.serverD2);
  const boxData = join(ctx.work, 'history-box');
  let box = await Box.start(ctx.boxBefore, boxData, { workers: ctx.boxWorkers, log: join(ctx.work, 'history-box.log') });
  let server = await Server.start(ctx.from, state, box.url, { log: join(ctx.work, 'history-server-from.log') });
  const front = await new Front().listen();
  front.to(server.base);
  try {
    // The beta's clock where the records left off.
    const latest = Math.max(0, ...fixtures.map((f) => f.exported.at), ...before.map((r) => r.ended ?? 0));
    await server.to(latest + 60_000);
    const swapped = await update(ctx, front, server, box, state, boxData, box.started.port, 'history');
    server = swapped.server;
    box = swapped.box;
    // Every tester back: a session, each mode's save loaded (what settles an end cut short, sends a lost replay, finishes a verdict).
    const sessions = new Map<string, string>();
    const saves: { account: string; mode: string; save: Record<string, any> }[] = [];
    for (const f of fixtures) {
      const token = await server.session(f.account);
      sessions.set(f.account, token);
      for (const mode of ['softcore', 'hardcore']) {
        if (!f.objects[mode]?.tables.some((t) => t.name === 'save')) continue;
        const loaded = await call(front.url, 'GET', `/v1/save/${mode}`, { headers: { authorization: `Bearer ${token}`, 'x-d2s-now': String(await server.clock()) } });
        if (loaded.status === 200 && loaded.body.save) saves.push({ account: f.account, mode, save: loaded.body.save });
      }
    }
    // The new server starts with the queue held (across.ts update), as the update's replays wait for it to open.
    await server.local('POST', 'deliver');
    await pumpUntil(server, () => queueIdle(server), { stepMs: 10_000, realMs: 1000, mostStageMs: 4 * 3600_000 });
    // The queue isn't exported: a job queued on staging has no message here. The server's own hourly sweep sends a job
    // again once its message is 3 hours old (replayer.ts STALE_MS), as on staging after a lost one: past it, every
    // place has had its replay.
    await server.advance(3.5 * 3600_000);
    await pumpUntil(server, () => queueIdle(server), { stepMs: 10_000, realMs: 1000, mostStageMs: 3600_000 });
    const after = runsOf(state);
    const lost = before.filter((r) => r.proof === 'proven').map((r) => ({ r, now: after.find((a) => a.id === r.id) })).filter((x) => x.now?.proof !== 'proven');
    say(lost.length === 0, 'every run proven before the update is proven after it', lost.length ? lost.slice(0, 5).map((x) => `${x.r.account} ${x.r.id}: ${x.now?.proof ?? 'gone'}${x.now?.error ? ` (${x.now.error})` : ''}`).join('; ') : `${before.filter((r) => r.proof === 'proven').length} proven runs, ${whose}${said.length ? `; the import said: ${said.join('; ')}` : ''}`);
    const boardAfter = boardRuns(state);
    const gone = boardBefore.filter((b) => b.proof === 'proven').filter((b) => boardAfter.find((a) => a.id === b.id)?.proof !== 'proven');
    say(gone.length === 0, 'every proven Terror board row stays proven', gone.length ? gone.slice(0, 5).map((b) => `${b.id}: ${boardAfter.find((a) => a.id === b.id)?.proof ?? 'gone'}`).join('; ') : `${boardBefore.filter((b) => b.proof === 'proven').length} rows`);
    const { stuck, held } = placesChecking(state, await server.clock(), CHECKING_MOST_MS);
    say(stuck.length === 0, 'hours after the update, no tester\'s place stays "being checked" past 30 minutes with nothing holding it', `${stuck.length ? stuck.slice(0, 4).join('; ') : 'none'}${held.length ? `; held for a moderator: ${held.slice(0, 3).join('; ')}` : ''}`);
    const items = await itemCheck(ctx, saves);
    const page = items.page;
    const tables = items.server;
    say(page.length === 0 && tables.length === 0, "every item of every tester's save passes the new build's item check, with the page's tables and the server's", page.length || tables.length ? `page's tables: ${page.length} fail (${page.slice(0, 3).map((i) => `${i.item}: ${i.why}`).join('; ')}); server's: ${tables.length} fail (${tables.slice(0, 3).map((i) => `${i.item}: ${i.why}`).join('; ')})` : `${items.counted} items in ${saves.length} saves`);
    // Last, as it leaves runs open: a start on the page's game data, no smoke key, as a player's page sends it.
    const data = dataHashOf(ctx.pageD2);
    const refused: string[] = [];
    let started = 0;
    for (const { account, mode, save } of saves) {
      const token = sessions.get(account)!;
      const heroes = Object.keys((save.heroes ?? {}) as object);
      const cls = heroes[0] ?? 'sorceress';
      const headers = { authorization: `Bearer ${token}`, 'x-d2s-now': String(await server.clock()) };
      const loaded = await call(front.url, 'GET', `/v1/save/${mode}`, { headers });
      const ask = { cls, kind: 'run', difficulty: 'normal', tier: null, data, key: Math.random().toString(36).slice(2, 14).padEnd(8, '0'), version: loaded.body.version, hash: loaded.body.hash };
      let answer = await call(front.url, 'POST', `/v1/run/${mode}/start`, { headers, body: ask });
      // A copy behind the server's: taken, and asked again, as the page does.
      if (answer.status === 409 && answer.body.error === 'differs') answer = await call(front.url, 'POST', `/v1/run/${mode}/start`, { headers, body: { ...ask, version: answer.body.version, hash: answer.body.hash } });
      // 423: her Hardcore hero locked by the tail rule, which is no start refused for its game data.
      if (answer.status === 200 || answer.status === 423) started++;
      else refused.push(`${account} ${mode} ${cls}: ${answer.status} ${answer.body.error ?? ''}${answer.body.why ? ` (${answer.body.why})` : ''}`);
    }
    say(refused.length === 0, `every hero starts a run on the page's own game data (${data}), with no smoke key`, refused.length ? refused.slice(0, 4).join('; ') : `${started} of ${saves.length} saves`);
  } finally {
    front.close();
    await server.stop();
    await box.stop();
  }
  return checks;
}
