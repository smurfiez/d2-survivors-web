// A replay job's turns read act by act (tools/replay/play.ts actsOf, HOR-7460): the game's own turns read whole, each
// batch's ticks as many as it says; turns the game never writes (bytes that don't read, a count they don't hold, a gap)
// are where the replay parts, the run's refusal, never a replay that couldn't run (an error, which judged nothing: a
// forged run made its own replay fail to escape every check).
import { describe, expect, it } from 'vitest';
import type { JobBatch, ReplayJob } from '../src/replayJob.ts';

// The game's side by a path the type-check doesn't follow (as fakes.ts puts the rules in): the Worker's types aren't the page's.
type Turn = { intent: unknown; commands?: unknown[] };
const { actsOf, actNeverBegan } = (await import('../../tools/replay/play.ts' as string)) as {
  actNeverBegan(n: number, at: { played: boolean; timedOut: boolean; state: string; end: string | null }): { parted: string } | { error: string }; actsOf(job: ReplayJob, read: (bytes: Uint8Array, count: number) => Turn[]): { acts: Map<number, { turns: Turn[]; checks: { tick: number }[] }> } | { parted: { act: number; tick: number; why: string } } };
const { readTurns, TurnWriter } = (await import('../../src/game/inputLog.ts' as string)) as { readTurns(bytes: Uint8Array, count: number): Turn[]; TurnWriter: new () => { write(intent: unknown, commands?: unknown[]): void; bytes(): Uint8Array } };

const b64 = (bytes: Uint8Array) => Buffer.from(bytes).toString('base64');

/** `count` ticks of play as the game writes them: standing, walking, a click now and then. */
function turns(count: number, from = 0) {
  const w = new TurnWriter();
  for (let t = from; t < from + count; t++) {
    const still = Math.floor(t / 200) % 2 === 0;
    w.write(still ? { move: { x: 0, y: 0 } } : { move: { x: Math.cos(t / 9), y: Math.sin(t / 9) }, ...(t % 37 === 0 && { press: { x: t % 50, y: 7 } }) });
  }
  return b64(w.bytes());
}

function job(batches: JobBatch[]): ReplayJob {
  return { acts: [{ n: 1, seed: 1, header: {}, tail: [] }], batches, upTo: 1 } as unknown as ReplayJob;
}

describe("a replay job's turns", () => {
  it("reads the game's own turns whole, every batch's ticks as many as it says, its checkpoints at its ticks", () => {
    const counts = [1, 128, 129, 300, 900, 4500];
    let from = 0;
    const batches: JobBatch[] = counts.map((count, i) => {
      const b = { n: i + 1, act: 1, from, count, turns: turns(count, from), sum: 0x1234 };
      from += count;
      return b;
    });
    const read = actsOf(job(batches), readTurns);
    expect('acts' in read).toBe(true);
    const act = 'acts' in read ? read.acts.get(1)! : null;
    expect(act!.turns.length).toBe(from);
    expect(act!.checks.map((c) => c.tick)).toEqual(counts.map((_, i) => counts.slice(0, i + 1).reduce((a, b) => a + b, 0)));
  });

  it("parts where a batch's turns don't read: the run's refusal, not an error", () => {
    const good = { n: 1, act: 1, from: 0, count: 300, turns: turns(300), sum: 1 };
    const junk = { n: 2, act: 1, from: 300, count: 300, turns: b64(new Uint8Array([0x7f, 0x22, 0x01])), sum: 1 };
    expect(actsOf(job([good, junk]), readTurns)).toEqual({ parted: { act: 1, tick: 300, why: expect.stringMatching(/^batch 2's turns don't read/) } });
  });

  it('parts where a batch says more ticks than its turns hold, or fewer', () => {
    const short = { n: 1, act: 1, from: 0, count: 300, turns: turns(200), sum: 1 };
    expect(actsOf(job([short]), readTurns)).toMatchObject({ parted: { act: 1, tick: 0, why: expect.stringMatching(/^batch 1's turns (don't read|hold \d+ ticks, not 300)/) } });
    // A run of 128 still turns read for a count of 100: more turns than the batch says.
    const w = new TurnWriter();
    for (let i = 0; i < 128; i++) w.write({ move: { x: 0, y: 0 } });
    const long = { n: 1, act: 1, from: 0, count: 100, turns: b64(w.bytes()), sum: 1 };
    expect(actsOf(job([long]), readTurns)).toMatchObject({ parted: { act: 1, tick: 0, why: expect.stringMatching(/^batch 1's turns (don't read|hold 128 ticks, not 100)/) } });
  });

  it("parts where a batch's turns don't follow the act's", () => {
    const a = { n: 1, act: 1, from: 0, count: 300, turns: turns(300), sum: 1 };
    const gap = { n: 2, act: 1, from: 330, count: 30, turns: turns(30, 330), sum: 1 };
    expect(actsOf(job([a, gap]), readTurns)).toMatchObject({ parted: { act: 1, tick: 330, why: expect.stringMatching(/^batch 2's turns don't follow/) } });
  });
});

describe('an act the replay waits for that never begins (HOR-7484)', () => {
  const at = { played: true, timedOut: false, state: 'town', end: null };
  it("is the run's refusal once an act has played and its own commands left her where no act begins", () => {
    expect(actNeverBegan(2, at)).toEqual({ parted: "act 2 never began: the run's turns left her in 'town'" });
    expect(actNeverBegan(2, { ...at, state: 'character' })).toEqual({ parted: "act 2 never began: the run's turns left her in 'character'" });
    expect(actNeverBegan(3, { ...at, end: 'death' })).toEqual({ parted: 'act 3 never began: the run ended (death)' });
  });
  it('is an error where it may be ours: the boot, the time run out, the act still loading, in play with no log, an end a page may cause', () => {
    expect(actNeverBegan(1, { ...at, played: false })).toEqual({ error: 'act 1 never began' });
    expect(actNeverBegan(2, { ...at, state: 'playing' })).toEqual({ error: 'act 2 never began' });
    expect(actNeverBegan(2, { ...at, timedOut: true })).toEqual({ error: 'act 2 never began' });
    expect(actNeverBegan(2, { ...at, state: 'loading' })).toEqual({ error: 'act 2 never began' });
    expect(actNeverBegan(2, { ...at, end: 'quit' })).toEqual({ error: 'act 2 never began: the run ended (quit)' });
    expect(actNeverBegan(1, { ...at, played: false, end: 'death' })).toEqual({ error: 'act 1 never began: the run ended (death)' });
  });
});
