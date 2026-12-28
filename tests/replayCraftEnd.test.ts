// An honest Tools of the Trade win refused by its replay (HOR-8850): on builds before the fix the page sent the run's
// end checksum one or two catch-up ticks past The Smith's fall, where its log ends, and the replay parted at the very end
// by the clock alone ("time ... (by -0.0333)"). Three such runs of 20261130.1 and .2 agreed once those empty ticks were
// added after their last turn. The replay service (tools/replay/service.ts, format.ts craftEndBehind) plays such a run
// once more with them, whatever the run's own build, and takes it only where it then agrees. Nothing else is relaxed:
// a craft run parting anywhere else, by any other clock, ending otherwise, or any other kind of run is refused as before.
// The service is played against a stand-in build whose replay agrees only where the job's end stands where the page's did.
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readTurns, TurnWriter } from '../src/game/inputLog.ts';
import type { Intent } from '../src/game/intent.ts';
import { agreedThrough, craftEndBehind, withEndTicks } from '../tools/replay/format.ts';

const PACK = 'abc123';
const b64 = (bytes: Uint8Array) => Buffer.from(bytes).toString('base64');

/** A batch's turns: a walk, a press with what it hit and the screen's view, then the button held and walked on. */
function walkTurns() {
  const w = new TurnWriter();
  const turns: Intent[] = [
    { move: { x: 1, y: 0 } },
    { move: { x: 1, y: 0 } },
    { move: { x: 0.5, y: -0.5 }, press: { x: 120, y: -40 }, hold: { x: 120, y: -40 }, hit: { none: true }, view: { halfW: 640, halfH: 360 } },
    { move: { x: 0.5, y: -0.5 }, hold: { x: 120, y: -40 }, loot: true },
  ];
  for (const t of turns) w.write(t);
  return { turns: b64(w.bytes()), count: turns.length };
}

/** `n` turns standing still. */
function idle(n: number) {
  const w = new TurnWriter();
  for (let i = 0; i < n; i++) w.write({ move: { x: 0, y: 0 } });
  return b64(w.bytes());
}

/**
 * A craft run's job, its log ending at tick `logEnd` (the fall's turn the last), in two acts: act 1's batch, then act 2's
 * batches with turns and the end's own of 0 ticks after them.
 */
function craftJob(logEnd = 1617, over: Record<string, unknown> = {}) {
  const walk = walkTurns();
  const first = logEnd - walk.count;
  return {
    v: 1 as const,
    id: `acct:softcore:rCRAFT${logEnd}:2`,
    account: 'acct',
    mode: 'softcore' as const,
    run: `rCRAFT${logEnd}`,
    cls: 'amazon',
    kind: 'craft',
    difficulty: 'hell',
    tier: 100,
    build: 'stub',
    data: PACK,
    seed: 1,
    started: 0,
    start: '{}',
    acts: [{ n: 1, seed: 1, header: null, tail: [] }, { n: 2, seed: 2, header: null, tail: [] }],
    batches: [
      { n: 1, act: 1, from: 0, count: walk.count, turns: walk.turns, sum: 11 },
      { n: 2, act: 2, from: 0, count: first, turns: idle(first), sum: 22 },
      { n: 3, act: 2, from: first, count: walk.count, turns: walk.turns, sum: 33 },
      { n: 4, act: 2, from: logEnd, count: 0, turns: '', sum: 33 },
    ],
    upTo: 2,
    ...over,
  };
}

/** Its replay's verdict as a build before HOR-8850 gave it: parted at the end checksum, the clock `by` seconds behind. */
function partedAtEnd(logEnd = 1617, by = '-0.0333', over: Record<string, unknown> = {}) {
  return {
    parted: {
      act: 2,
      tick: logEnd,
      why: `the world's checksum differs from batch 3's (clock, heroes, monsters; fields h.stillFor, b.skills, time 63582.3 sent, 63582.3 replayed (by ${by}), rng 4105334595 sent, 2401651176 replayed, kills 2162 sent, 2161 replayed, m.modeTime 1.2975 sent, 1.61167 replayed)`,
    },
    agreed: [1],
    end: 'won',
    endTick: logEnd - 1,
    lastBosses: [logEnd - 1],
    ...over,
  };
}

describe('a craft win whose end its build sent past its log (format.ts craftEndBehind)', () => {
  it('is that many ticks behind: one, or two', () => {
    expect(craftEndBehind(craftJob(), partedAtEnd())).toBe(1);
    expect(craftEndBehind(craftJob(), partedAtEnd(1617, '-0.0667'))).toBe(2);
    // Its fall read at the tick after its turn (a build that says so) is the same fall.
    expect(craftEndBehind(craftJob(), partedAtEnd(1617, '-0.0333', { endTick: 1617, lastBosses: [1617] }))).toBe(1);
  });

  it('and nothing else is: another kind of run, a parting elsewhere, another clock, another end', () => {
    const refused: [string, Parameters<typeof craftEndBehind>[0], Parameters<typeof craftEndBehind>[1]][] = [
      ['a Terror run', craftJob(1617, { kind: 'terror' }), partedAtEnd()],
      ['a Hardcore tail', craftJob(1617, { id: 'acct:hardcore:rC:2:tail' }), partedAtEnd()],
      ["a player's job, checksums held back", craftJob(1617, { sumsAt: [900] }), partedAtEnd()],
      ['three ticks behind', craftJob(), partedAtEnd(1617, '-0.1')],
      ['the replay ahead of the page', craftJob(), partedAtEnd(1617, '0.0333')],
      ['half a tick', craftJob(), partedAtEnd(1617, '-0.0167')],
      ['the clock the same', craftJob(), { ...partedAtEnd(), parted: { act: 2, tick: 1617, why: "the world's checksum differs from batch 3's (monsters; kills 2162 sent, 2161 replayed)" } }],
      ['a parting before the end', craftJob(), { ...partedAtEnd(), parted: { ...partedAtEnd().parted, tick: 1613 } }],
      ['a parting in an earlier act', craftJob(), { ...partedAtEnd(), parted: { ...partedAtEnd().parted, act: 1 }, agreed: [] }],
      ['an earlier act never agreed', craftJob(), partedAtEnd(1617, '-0.0333', { agreed: [] })],
      ['a death', craftJob(), partedAtEnd(1617, '-0.0333', { end: 'death' })],
      ['no end called', craftJob(), partedAtEnd(1617, '-0.0333', { end: undefined, endTick: undefined })],
      ['no boss fell there', craftJob(), partedAtEnd(1617, '-0.0333', { lastBosses: [1200] })],
      ['an end long before the log', craftJob(), partedAtEnd(1617, '-0.0333', { endTick: 1500, lastBosses: [1500] })],
      ['an error', craftJob(), partedAtEnd(1617, '-0.0333', { error: 'the replay took too long' })],
      ['no parting', craftJob(), { ...partedAtEnd(), parted: null, agreed: [1, 2] }],
    ];
    for (const [what, job, verdict] of refused) expect(craftEndBehind(job, verdict), what).toBeNull();
  });

  it("gets its empty ticks after the last act's last turn: the last move and hold, no press, no view; the end's batch after them", () => {
    const job = craftJob();
    const more = withEndTicks(job, 2);
    const [b1, b2, b3, b4] = more.batches;
    expect([b1, b2]).toEqual(job.batches.slice(0, 2));
    expect(b3.count).toBe(job.batches[2].count + 2);
    expect(b4).toEqual({ ...job.batches[3], from: 1619 });
    const before = readTurns(Buffer.from(job.batches[2].turns, 'base64'), job.batches[2].count);
    const after = readTurns(Buffer.from(b3.turns, 'base64'), b3.count);
    expect(after.slice(0, before.length)).toEqual(before);
    const last = before.at(-1)!.intent;
    expect(last).toMatchObject({ loot: true, hold: { x: 120, y: -40 } });
    expect(after.slice(before.length)).toEqual([{ intent: last }, { intent: last }]);
    // The job itself is left as it was.
    expect(job.batches[2].count).toBe(4);
  });

  it('is taken only where every act then agrees', () => {
    const job = craftJob();
    expect(agreedThrough(job, { parted: null, agreed: [1, 2] })).toBe(true);
    expect(agreedThrough(job, { parted: null, agreed: [1] })).toBe(false);
    expect(agreedThrough(job, partedAtEnd())).toBe(false);
    expect(agreedThrough(job, { parted: null, agreed: [1, 2], error: 'the replay took too long' })).toBe(false);
  });
});

// ——— Against the service itself ———

const KEY = 'craft-end-key-for-the-test';
const dir = mkdtempSync(join(tmpdir(), 'd2s-replay-craft-end-'));
const log = join(dir, 'played.log');
const build = join(dir, 'stub');
mkdirSync(join(build, 'tools/replay'), { recursive: true });
// A replay that agrees where the job's end stands where the page's did (`tier`: the page's end tick, `started`: its log's
// end), else parts there as a build before HOR-8850 did; `difficulty` 'forged' parts wherever the end stands.
writeFileSync(
  join(build, 'tools/replay/worker.ts'),
  `import { appendFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
process.stdout.write(JSON.stringify({ ready: true, build: 'stub' }) + '\\n');
for await (const line of createInterface({ input: process.stdin })) {
  if (!line.trim()) continue;
  const { job } = JSON.parse(line);
  const last = job.batches.filter((b) => b.act === job.upTo && b.count > 0).at(-1);
  const end = last.from + last.count;
  appendFileSync(process.env.STUB_LOG, job.run + ' ' + end + '\\n');
  const fell = job.started - 1;
  const base = { v: 1, id: job.id, died: null, items: {}, gold: 0, xp: 0, ticks: end, seconds: 1, bootSeconds: 0, maxRssMB: 1, end: 'won', endTick: fell, lastBosses: [fell] };
  const by = Number(((end - job.tier) / 30).toPrecision(3));
  const parted = { act: job.upTo, tick: end, why: "the world's checksum differs from batch 3's (clock, monsters; time 9 sent, 9 replayed (by " + by + "), kills 2 sent, 1 replayed)" };
  const agrees = end === job.tier && job.difficulty !== 'forged';
  process.stdout.write(JSON.stringify({ verdict: agrees ? { ...base, parted: null, agreed: [1, 2] } : { ...base, parted, agreed: [1] } }) + '\\n');
}
`,
);
mkdirSync(join(dir, 'data/packs', PACK, 'd2'), { recursive: true });
writeFileSync(log, '');

let child: ChildProcess;
let base = '';
beforeAll(async () => {
  child = spawn(process.execPath, ['tools/replay/service.ts', '--port', '0', '--data', join(dir, 'data'), '--workers', '1', '--build-root', `stub=${build}`], {
    stdio: ['ignore', 'pipe', 'ignore'],
    env: { ...process.env, REPLAY_KEY: KEY, STUB_LOG: log },
  });
  base = await new Promise<string>((done) => {
    child.stdout!.on('data', (text: Buffer) => {
      const port = /"listening":(\d+)/.exec(text.toString())?.[1];
      if (port) done(`http://127.0.0.1:${port}`);
    });
  });
}, 30_000);
afterAll(() => {
  child?.kill();
  rmSync(dir, { recursive: true, force: true });
});

/** A job the page ended `ahead` ticks past its log at 1617, replayed by the service: its verdict, and the ends it played. */
async function replayed(ahead: number, over: Record<string, unknown> = {}) {
  const job = craftJob(1617, { run: `r${ahead}${JSON.stringify(over).replace(/\W/g, '')}`, started: 1617, tier: 1617 + ahead, ...over });
  const answer = await fetch(`${base}/replay`, { method: 'POST', headers: { authorization: `Bearer ${KEY}`, 'content-type': 'application/json' }, body: JSON.stringify(job) });
  const verdict = JSON.parse((await answer.text()).trim()) as { parted: unknown; agreed: number[]; endTicks?: number };
  const ends = readFileSync(log, 'utf8').split('\n').filter((l) => l.startsWith(`${job.run} `)).map((l) => Number(l.split(' ')[1]));
  return { verdict, ends };
}

describe('the replay service on such a win (HOR-8850)', () => {
  it('proves one whose end the page sent one tick or two past its log, played again with them', async () => {
    for (const ahead of [1, 2]) {
      const { verdict, ends } = await replayed(ahead);
      expect(verdict).toMatchObject({ parted: null, agreed: [1, 2], endTicks: ahead });
      expect(ends).toEqual([1617, 1617 + ahead]);
    }
  }, 30_000);

  it('refuses one three ticks past, another kind of run, and one that parts again, as their first replay said', async () => {
    const three = await replayed(3);
    expect(three.verdict).toMatchObject({ parted: { act: 2, tick: 1617 } });
    expect(three.ends).toEqual([1617]);
    const terror = await replayed(1, { kind: 'terror' });
    expect(terror.verdict).toMatchObject({ parted: { act: 2, tick: 1617 } });
    expect(terror.ends).toEqual([1617]);
    const forged = await replayed(1, { difficulty: 'forged' });
    expect(forged.verdict).toMatchObject({ parted: { act: 2, tick: 1617 }, agreed: [1] });
    expect(forged.verdict.endTicks).toBeUndefined();
    expect(forged.ends).toEqual([1617, 1618]);
  }, 30_000);

  it('and an honest one that agrees at once is played once', async () => {
    const { verdict, ends } = await replayed(0);
    expect(verdict).toMatchObject({ parted: null, agreed: [1, 2] });
    expect(verdict.endTicks).toBeUndefined();
    expect(ends).toEqual([1617]);
  }, 30_000);
});
