// Hardcore's calls on the leaderboard service (HOR-3540, docs/design/2026-10-26-hardcore.md "3. The service: a life it
// saw", docs/design/2026-10-27-life-record.md): Battle.net ranked only realm characters, whose saves it held. The
// service can't hold a Hardcore save, but it sees every run of hers begin and end, and ranks her only while it saw all of
// them (src/leaderboard/life.ts walkLife). Every call is a POST under /api/leaderboard/hc/, held to the rules every POST
// is (server/leaderboard.ts postBody), on a rate bucket of its own (HC_LIMIT), apart from the runs' 20 an hour:
//
//  - /hc/checkin: a run starts. Her life record ends on its check-in, with the run's ticket, which the service takes:
//    the run is seen. A dead hero's key gets none: 410 `dead`, with where she fell, which the game lays in its save.
//  - /hc/act: an act begins on the ticket, with its step's fingerprint (life.ts actBegun): the same act begun twice on
//    one ticket comes from a save copied back.
//  - /hc/checkout: a run ends neither cleared nor dead: SAVE AND EXIT, or a tier's time limit.
//  - /hc/deaths: any death, the moment she dies: the service holds her dead for good, and the ladder shows her in red.
//  - /hc/runs: a clear, a version 7 record (record.ts HC_RECORD) with her life record, onto Hardcore's own boards
//    (`hc-normal`... `hc-tier-N`), held to the same legit rules and climb chain as Softcore's (on `hcChains`). An unranked
//    hero's is stored unverified with why (`offline`, `restored`, `edited`, `dead`), never dropped. A tier clear is held
//    to its checkpoints as Softcore's (HOR-5971, server/leaderboardChecks.ts): too few seen join the run's `unverified`.
//  - /hc/heroes: the game asks after its living heroes by key; the dead come back with where they fell (graves home).
// Each answer that walked her record carries the place on her line it confirms (`life`), which trims the record in the
// game, and why she doesn't rank, once she doesn't. Nothing here touches a Softcore run, board or answer.
import type { DeadAnswer, HeroesResponse, LifeAnswer, PostResponse, StoredRun } from '../src/leaderboard/api.ts';
import { confirmation, confirmationOf, verdict, whyList } from '../src/leaderboard/chains.ts';
import { heroKey, type Why } from '../src/leaderboard/climb.ts';
import { recordFlags, sentFlags, unionFlags } from '../src/leaderboard/integrity.ts';
import { findPastRanks, goneForGood, refusalLine, refusals, type LegitContext, type Release } from '../src/leaderboard/legit.ts';
import { actBegun, boardRank, ladderNumbers, lifeHead, walkLife, worstWhy, type LifeBase, type LifeDeath, type LifeState, type LifeWhy } from '../src/leaderboard/life.ts';
import type { ItemTables } from '../src/leaderboard/rolls.ts';
import { HC_RECORD, publicId, validateAct, validateCheckIn, validateCheckOut, validateHcDeath, validateHeroes, validateRecord, type HcCall, type Refusal } from '../src/leaderboard/record.ts';
import { runChecks, type Checks } from './leaderboardChecks.ts';
import type { RunStore } from './leaderboardStore.ts';
import { chaseLine, judgeChase, noteChase } from './leaderboardChase.ts';
import { observeWealth } from './leaderboardWealth.ts';
import { forgeFaults, forgeKey } from './leaderboardForge.ts';

/** Hardcore's posts an address may make an hour: a 30-minute run sends seven, a tier two or three, the waypoint's asks a few. */
export const HC_LIMIT = 120;

/**
 * Until this moment (ms, the service's clock), a check-in the service never saw isn't held against her (HOR-4673): the
 * builds up to 20261029.3 sent each one once, and one lost to a dropped connection or a busy service marked her
 * `offline` for good, Send my runs on. The builds after keep each call till it's answered; this gives the older ones
 * time to update. Past it, an unseen check-in is `offline` again, as the service's own downtime aside.
 */
export const LOST_CHECKINS_UNTIL = Date.UTC(2026, 10, 12);

/** What the walk forgives as seen (walkLife's `down`): a check-in dated in the service's downtime, or any till LOST_CHECKINS_UNTIL. */
function forgiven(ctx: HcContext, now: number): ((at: number) => boolean) | undefined {
  if (now < LOST_CHECKINS_UNTIL) return () => true;
  return ctx.down;
}

/** What the Hardcore routes borrow from the service's handler. */
export interface HcContext {
  store: RunStore;
  now(): number;
  log(line: string): void;
  acceptDev: boolean;
  site?(fresh?: boolean): { releases: Release[] | null; tables: ItemTables | null };
  /** The body as JSON on Hardcore's bucket, or the answer refusing it. */
  body(): Promise<{ raw: unknown } | Answer>;
  /** The runs' own checks (server/leaderboard.ts): a player's runs a day and everyone's an hour; an answer refusing it, or null. */
  runLimits(player: string, now: number): Answer | null;
  /** The boards' caches go: a run came in. */
  stored(): void;
  /** Whether a step dated `at` (Unix seconds) was made while the service was down (HOR-3906). */
  down?(at: number): boolean;
  /** A tier run's checkpoints (HOR-5971), the service's one set for both modes. */
  checks: Checks;
}

export interface Answer {
  status: number;
  body: unknown;
  headers?: Record<string, string>;
}

const DEV_BUILD = /^(dev|seed)\b/i;
const seconds = (ms: number) => Math.floor(ms / 1000);
const refuse = (status: number, error: string, headers?: Record<string, string>): Answer => ({ status, body: { error }, ...(headers && { headers }) });

/** A dead hero's answer (410): where she fell, with the ladder's numbers, which the game lays in its save. */
const deadAnswer = (s: LifeState): Answer => ({ status: 410, body: { error: 'dead', fell: { ...s.dead!, level: s.level, xp: s.xp } } satisfies DeadAnswer });

/** Whether her line holds `head`: a call sent again (its answer lost) is confirmed as it was the first time. */
function lineHolds(s: LifeState | null, head: LifeBase) {
  if (!s) return false;
  const first = s.n - s.line.length + 1;
  return head.n >= first && head.n <= s.n && s.line[head.n - first] === head.h;
}

/**
 * What a call says of her beyond her record: her name, the ladder's numbers (never down; `exact`, a death's, as she fell),
 * marked possibly odd while past what her seen acts could give (life.ts ladderNumbers, HOR-3706), and the save's own mark.
 */
function noted(state: LifeState, call: Pick<HcCall, 'name' | 'level' | 'xp' | 'mark'>, exact = false): LifeState {
  const { odd: _odd, ...rest } = state;
  const { level, xp, odd } = ladderNumbers(state, call, exact);
  return { ...rest, name: call.name, level, xp, ...(odd && { odd: true }), why: call.mark ? worstWhy(state.why, [call.mark]) : state.why };
}

const answer = (head: LifeBase, s: LifeState): Answer => ({ status: 201, body: { ok: true, life: head, ...(s.why && { why: s.why }) } satisfies LifeAnswer });

/** The routes: a path under /hc/ and its handler, or null for one it doesn't know. */
export function hardcoreRoute(path: string, ctx: HcContext): (() => Promise<Answer>) | null {
  const routes: Record<string, () => Promise<Answer>> = {
    checkin: () => walkCall('checkin', ctx),
    checkout: () => walkCall('checkout', ctx),
    deaths: () => walkCall('death', ctx),
    act: () => act(ctx),
    runs: () => run(ctx),
    heroes: () => heroes(ctx),
  };
  return Object.hasOwn(routes, path) ? routes[path] : null;
}

/** A check-in, a check-out or a death: her record walked from what the service holds of her. */
async function walkCall(kind: 'checkin' | 'checkout' | 'death', ctx: HcContext): Promise<Answer> {
  const now = ctx.now();
  const body = await ctx.body();
  if (!('raw' in body)) return body;
  const call: HcCall & { ticket?: string; fell?: LifeDeath } | Refusal = kind === 'checkin' ? validateCheckIn(body.raw) : kind === 'checkout' ? validateCheckOut(body.raw) : validateHcDeath(body.raw);
  if ('error' in call) return refuse(400, call.error);
  if (!ctx.acceptDev && DEV_BUILD.test(call.build)) return refuse(400, 'build');
  const key = call.life.k;
  const { lives } = ctx.store.index;
  const held = lives.get(key);
  // Dead for good: no ticket, nothing walks. A death sent again (its answer lost) is confirmed as it was.
  if (held?.dead) {
    if (kind === 'death') return { status: 200, body: { ok: true, life: lifeHead(call.life), ...(held.why && { why: held.why }) } satisfies LifeAnswer };
    return deadAnswer(held);
  }
  const player = await publicId(call.player);
  const down = forgiven(ctx, now);
  const walked = walkLife(key, held, call.life, { player, cls: call.class, now: seconds(now), ...(call.ticket && { ticket: call.ticket }), ...(down && { down }) });
  let state = noted(walked.state, call, !!call.fell);
  if (call.fell) state = { ...state, dead: call.fell, open: null, why: worstWhy(state.why, ['dead']) };
  lives.set(key, state);
  ctx.store.life(key);
  ctx.stored();
  const why = [...walked.why, ...(call.mark ? [call.mark] : [])];
  ctx.log(`leaderboard: hardcore ${kind} (${call.class}, level ${call.level})${why.length ? `, ${[...new Set(why)].join('+')}` : ''}`);
  return answer(walked.head, state);
}

/** An act begun on the ticket the service took. */
async function act(ctx: HcContext): Promise<Answer> {
  const now = ctx.now();
  const body = await ctx.body();
  if (!('raw' in body)) return body;
  const call = validateAct(body.raw);
  if ('error' in call) return refuse(400, call.error);
  const { lives } = ctx.store.index;
  const held = lives.get(call.key);
  if (!held) return refuse(404, 'hero');
  if (held.dead) return deadAnswer(held);
  const begun = actBegun(held, call.ticket, call.where, call.h, seconds(now));
  // Not the run the service took (checked out, or never taken): nothing to hold it to, and nothing wrong.
  if (!begun) return refuse(409, 'ticket');
  lives.set(call.key, begun.state);
  ctx.store.life(call.key);
  // The ladder's cache goes once she's unranked by it.
  if (begun.state.why !== held.why) ctx.stored();
  if (begun.why) ctx.log(`leaderboard: hardcore act begun twice on one ticket (${held.cls}): ${begun.why}`);
  return { status: 201, body: { ok: true, ...(begun.state.why && { why: begun.state.why }) } };
}

/**
 * A clear (a version 7 record), as a Softcore run is taken (server/leaderboard.ts post): the same legit rules, flags and
 * limits, its tier on Hardcore's own chains; then her life record walked, and a hero who doesn't rank has the run kept
 * unverified with why.
 */
async function run(ctx: HcContext): Promise<Answer> {
  const now = ctx.now();
  const body = await ctx.body();
  if (!('raw' in body)) return body;
  const raw = body.raw;
  const record = validateRecord(raw);
  if ('error' in record) return refuse(400, record.error);
  if (record.v !== HC_RECORD || !record.life) return refuse(400, 'mode');
  const end = record.life.steps.at(-1);
  if (end?.k !== 'e' || end.e !== 'c') return refuse(400, 'life');
  if (!ctx.acceptDev && DEV_BUILD.test(record.build)) return refuse(400, 'build');
  const flags = unionFlags(sentFlags(record), recordFlags(record));
  const key = record.life.k;
  const climbKey = record.climb ? heroKey(record.climb.hero) : null;
  const { index } = ctx.store;
  if (index.has(record.runId)) {
    // Sent again (its answer lost): confirmed as it was, where her line still holds it.
    const head = lifeHead(record.life);
    const s = index.get(record.runId);
    const climb = confirmationOf(record, climbKey, index.hcChains);
    return { status: 200, body: { ok: true, id: record.runId, flags: index.flagsOf(record.runId), ...(climb && { climb }), ...(s?.uv && { unverified: whyList(s.uv) }), ...(lineHolds(index.lives.get(key), head) && { life: head }) } satisfies PostResponse };
  }
  const board = record.board.kind === 'tier' ? `tier ${record.board.tier}` : record.board.difficulty;
  let legit: LegitContext = { ...(ctx.site?.() ?? { releases: null, tables: null }), now, acceptDev: ctx.acceptDev, sent: record.v };
  let reasons = refusals(record, legit);
  if (reasons.includes('build') && ctx.site) reasons = refusals(record, (legit = { ...ctx.site(true), now, acceptDev: ctx.acceptDev, sent: record.v }));
  // A sheet past its own ranks and gear (HOR-4797), as Softcore's: logged, never refused.
  const past = findPastRanks(record, legit.tables);
  if (past) ctx.log(`leaderboard: find past ranks and gear (hardcore ${record.hero.class}, level ${record.hero.level}): ${past}`);
  if (reasons.length) {
    ctx.log(`leaderboard: refused a hardcore ${board} run (${record.hero.class}, level ${record.hero.level}): ${refusalLine(record, legit, reasons)}`);
    // As Softcore's (HOR-5781): an older build's Terror run no service will take, 410, dropped by the game.
    if (goneForGood(record, legit, reasons)) return { status: 410, body: { error: 'gone', reasons } };
    return { status: 422, body: { error: 'not_legit', reasons } };
  }
  const player = await publicId(record.player);
  // Its worn items' Forge states, as Softcore's (HOR-6256), on Hardcore's own save.
  const forged = forgeFaults(ctx.store.forge, forgeKey(player, true), record, ctx.checks.get(record.runId, player, now)?.seen, now, ctx.log);
  if (forged.length) {
    ctx.log(`leaderboard: refused a hardcore ${board} run (${record.hero.class}, level ${record.hero.level}): forge: ${forged.join(', ')}`);
    return { status: 422, body: { error: 'not_legit', reasons: ['forge'] } };
  }
  // Its checkpoints, as Softcore's (HOR-5971).
  const seen = runChecks(ctx.checks, record, player, legit, now);
  if ('refused' in seen) {
    ctx.log(`leaderboard: refused a hardcore ${board} run (${record.hero.class}, level ${record.hero.level}): checks`);
    return { status: 422, body: { error: 'not_legit', reasons: ['checks'] } };
  }
  // The chase ledger (HOR-6135), as Softcore's, on Hardcore's own save: `chase` beside the checkpoints' `unseen`.
  const chase = judgeChase(ctx.store.chase, player, record, 'worn' in seen ? seen.worn : []);
  if (chase.faulty) ctx.log(`leaderboard: a hardcore ${board} run's chase doesn't hold (${record.hero.class}, level ${record.hero.level}): ${chaseLine(chase.faults)}`);
  const checked: Why[] = [...('unseen' in seen && seen.unseen ? (['unseen'] as const) : []), ...(chase.faulty ? (['chase'] as const) : [])];
  const limited = ctx.runLimits(player, now);
  if (limited) return limited;
  // Her climb (HOR-3060) on Hardcore's chains: whether its tier counts, as on Softcore's.
  const band = record.board.kind === 'tier' ? index.band(record.hero.class, record.board.tier, true) : null;
  const climbed = verdict(record, climbKey, player, index.hcChains, band, now);
  // Her life: a dead hero's run walks nothing (kept apart as `dead`); any other's walks, and a hero who doesn't rank
  // has it kept apart with why.
  const held = index.lives.get(key);
  let lifeWhy: LifeWhy | null;
  let head: LifeBase | null = null;
  if (held?.dead) lifeWhy = 'dead';
  else {
    const down = forgiven(ctx, now);
    const walked = walkLife(key, held, record.life, { player, cls: record.hero.class, now: seconds(now), ...(down && { down }) });
    let state = noted(walked.state, { name: record.name, level: record.hero.level, xp: record.hero.xp });
    lifeWhy = state.why;
    const why = [...climbed.why, ...(lifeWhy ? [lifeWhy] : []), ...checked];
    if (record.board.kind === 'tier' && !why.length && !flags.length) state = { ...state, deep: Math.max(state.deep, record.board.tier) };
    // A verified clear takes the places her acts count at one further (life.ts creditActs, HOR-3706).
    if (!why.length && !flags.length) state = { ...state, reach: Math.max(state.reach, boardRank(record.board)) };
    // Her latest clear: the ladder's row opens her character screen from it (HOR-3541). A difficulty's is kept on no
    // board (HOR-5970), so it leaves her row's as it was.
    if (record.board.kind === 'tier') state = { ...state, run: record.runId };
    index.lives.set(key, state);
    ctx.store.life(key);
    head = walked.head;
  }
  const unverified = [...new Set<Why>([...climbed.why, ...(lifeWhy ? [lifeWhy] : []), ...checked])];
  // What it carried, logged before the run is stored, as Softcore's.
  noteChase(ctx.store.chase, player, record, chase, unverified, now);
  const { climb: _climb, life: _life, checks: _checks, chase: _chase, ...kept } = record;
  const stored: StoredRun = { ...kept, player, flags, receivedAt: new Date(now).toISOString(), ...(unverified.length && { unverified }) };
  if (climbed.head) {
    index.hcChains.set(climbed.head.key, player, record.hero.class, climbed.head.head, climbed.head.passed, climbed.head.seen);
    ctx.store.chain(climbed.head.key, true);
  }
  // The boards are Terror's alone (HOR-5970): a difficulty's clear walks her life and her chain, and is stored nowhere.
  if (record.board.kind === 'tier') ctx.store.add(stored);
  // Her save's wealth over time (HOR-6054): read for numbers, never judged; it can't fail the run.
  observeWealth(ctx.store.wealth, player, record, now, ctx.log);
  ctx.checks.drop(record.runId);
  if ('late' in seen && seen.late) ctx.log(`leaderboard: ${seen.late} checkpoint(s) of a hardcore ${board} run came late`);
  if ('cleared' in seen && seen.cleared) ctx.log(`leaderboard: a hardcore ${board} run's failed checkpoints pass the rules now`);
  ctx.stored();
  // A held head isn't confirmed (HOR-5485): the game keeps the clears its chain didn't count.
  const climb = climbed.head && confirmation(climbed.head.head);
  ctx.log(`leaderboard: ${record.board.kind === 'tier' ? 'stored' : 'walked'} a hardcore ${board} run (${record.hero.class}, level ${record.hero.level}${flags.length ? `, flagged ${flags.join('+')}` : ''}${unverified.length ? `, unverified ${unverified.join('+')}` : ''})`);
  return {
    status: 201,
    body: { ok: true, id: record.runId, flags, ...(climb && { climb }), ...(unverified.length && { unverified }), ...(head && { life: head }) } satisfies PostResponse,
  };
}

/** The living heroes a game asks after: those the service holds dead, with where they fell. */
async function heroes(ctx: HcContext): Promise<Answer> {
  const body = await ctx.body();
  if (!('raw' in body)) return body;
  const asked = validateHeroes(body.raw);
  if ('error' in asked) return refuse(400, asked.error);
  const dead: HeroesResponse['dead'] = {};
  for (const key of asked.keys) {
    const s = ctx.store.index.lives.get(key);
    if (s?.dead) dead[key] = { ...s.dead, level: s.level, xp: s.xp };
  }
  return { status: 200, body: { dead } satisfies HeroesResponse };
}
