// The release's modes gate (HOR-8981, tools/replay/modesGate.ts; docs/release.md rule 2): one run of each mode online,
// loot on, against a server held for its update, in place of the owner's hand-played runs. On 30 Nov one server line held
// REPLAY TERROR N runs to the Pit's no-loot bounds while the apps dropped loot all run (HOR-8852), and every replay was
// refused at its first batch for seven hours while every per-step check passed. The gate must catch that: here its
// judgement of each run, and end to end against the Worker in Node (tools/replay/check.ts --only modesgate), passing on
// the right server and FAILING Replay Terror on 30 Nov's (localServer.ts --fault replay-pit).
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { promisify } from 'node:util';
import { describe, expect, it } from 'vitest';
import { judge, lootRule, modeAccount, MODES, type Seen } from '../tools/replay/modesGate.ts';

const run = promisify(execFile);
const extracted = ['public/d2/monster-catalog.json', 'public/d2/timings.json', 'public/d2/scenery.json'].every((file) => existsSync(file));

/** A run that ended as the game ended it, its loot credited and kept, nothing replayed. */
const seen = (o: Partial<Seen> & { reason?: string; gains?: { items: number; gold: number }; truth?: string | null; jobs?: unknown[] } = {}): Seen => ({
  run: 'r1',
  ended: { reason: o.reason ?? 'quit', ranked: false },
  died: false,
  proof: { reason: o.reason ?? 'quit', gains: o.gains ?? { items: 4, gold: 310 }, truth: o.truth ?? null, jobs: o.jobs ?? [], ...o.proof },
  kept: { items: 4, gold: 310 },
  ...o,
});

describe("the modes gate's judgement of a run (modesGate.ts judge)", () => {
  it("FAILS 30 Nov's refusal: a Replay Terror run the server ended at its first batch for loot before the boss", () => {
    const refused = judge('replay', 'all-run', seen({ ended: { reason: 'refused', ranked: false }, proof: { reason: 'refused', why: "3 items found before the tier's boss fell", gains: { items: 0, gold: 0 } } }));
    expect(refused.ok).toBe(false);
    expect(refused.again).toBeUndefined();
    expect(refused.line).toMatch(/`refused` by the server: 3 items found before the tier's boss fell/);
  });

  it('FAILS every end the server makes itself: speed, silence, reload, gap', () => {
    for (const reason of ['speed', 'silence', 'reload', 'gap']) expect(judge('terror', 'all-run', seen({ reason })).ok).toBe(false);
  });

  it('FAILS a run with no loot where its mode drops it all run, and loot credited that her save never kept', () => {
    const none = judge('siege', 'all-run', seen({ gains: { items: 0, gold: 0 }, kept: { items: 0, gold: 0 } }));
    expect(none.ok).toBe(false);
    expect(none.line).toMatch(/no loot credited where The Siege drops it all run/);
    const lost = judge('terror', 'all-run', seen({ kept: { items: 0, gold: 0 } }));
    expect(lost.ok).toBe(false);
    expect(lost.line).toMatch(/her save kept none/);
  });

  it('passes a run ended by SAVE AND EXIT or a win, its loot credited and kept, proven or with no replay asked', () => {
    expect(judge('terror', 'all-run', seen())).toMatchObject({ ok: true, line: expect.stringMatching(/4 items and 310 gold credited, 4 items and 310 gold kept in her save; kept \(no replay asked for it\)/) });
    expect(judge('hardcore', 'all-run', seen({ reason: 'won', truth: 'proven', jobs: [{ state: 'done' }] }))).toMatchObject({ ok: true, line: expect.stringMatching(/proven by its replay/) });
  });

  it('FAILS a run refused by its replay or whose replay erred, and one still being checked once the wait is over', () => {
    expect(judge('siege', 'all-run', seen({ truth: 'refused', jobs: [{ state: 'done', verdict: { judged: { kind: 'refused', why: 'parted at tick 9' } } }] })).line).toMatch(/refused by its replay: parted at tick 9/);
    expect(judge('siege', 'all-run', seen({ jobs: [{ state: 'error', verdict: { error: 'no build' } }] })).ok).toBe(false);
    expect(judge('siege', 'all-run', seen({ truth: 'checking', jobs: [{ state: 'queued' }] }), true).ok).toBe(false);
    expect(judge('siege', 'all-run', seen({ truth: 'checking', jobs: [{ state: 'queued' }] }), false).ok).toBe(true);
  });

  it("plays a death again rather than judging it, and FAILS a locked Hardcore hero", () => {
    expect(judge('craft', 'craft', seen({ reason: 'death' }))).toMatchObject({ ok: false, again: true });
    expect(judge('hardcore', 'all-run', seen({ ended: { reason: 'quit', ranked: false, locked: true } })).ok).toBe(false);
  });

  it('asks Tools of the Trade to reach The Smith, keep what it credited, and keep his item where it was won', () => {
    const come = 'wave 1, 1 picks, The Smith come';
    expect(judge('craft', 'craft', seen({ note: 'wave 1, 0 picks', gains: { items: 0, gold: 0 } })).line).toMatch(/before The Smith came/);
    expect(judge('craft', 'craft', seen({ note: come, gains: { items: 2, gold: 900 }, kept: { items: 0, gold: 0 } })).line).toMatch(/credited loot .* but her save kept none/);
    expect(judge('craft', 'craft', seen({ note: come, gains: { items: 5, gold: 1701 }, kept: { items: 0, gold: 1701 } })).ok).toBe(true);
    expect(judge('craft', 'craft', seen({ note: come, gains: { items: 0, gold: 0 }, kept: { items: 0, gold: 0 } })).ok).toBe(true);
    expect(judge('craft', 'craft', seen({ note: 'wave 1, 1 picks, won', reason: 'won', gains: { items: 1, gold: 0 }, kept: { items: 0, gold: 0 } })).line).toMatch(/no item made as The Smith fell/);
    expect(judge('craft', 'craft', seen({ note: 'wave 1, 1 picks, won', reason: 'won', gains: { items: 1, gold: 0 }, kept: { items: 2, gold: 0 } })).ok).toBe(true);
  });

  it("a Pit tier owes nothing before its boss: only its acceptance is judged", () => {
    expect(judge('replay', 'boss', seen({ gains: { items: 0, gold: 0 }, kept: { items: 0, gold: 0 } })).ok).toBe(true);
  });
});

describe("each mode's loot rule, from the release's own Pit switch (pit.ts PIT)", () => {
  it('drops all run with the switch off, a Pit tier with it on; The Siege all run and Tools of the Trade its own either way', () => {
    expect(MODES.map((m) => lootRule(m, false))).toEqual(['all-run', 'all-run', 'all-run', 'craft', 'all-run']);
    expect(MODES.map((m) => lootRule(m, true))).toEqual(['boss', 'boss', 'all-run', 'craft', 'boss']);
  });

  it("plays each mode on its own load-test account, past the update clear's", () => {
    expect(MODES.map((m) => modeAccount(m).address)).toEqual(['smoke+load999981@d2survivors.example', 'smoke+load999982@d2survivors.example', 'smoke+load999983@d2survivors.example', 'smoke+load999984@d2survivors.example', 'smoke+load999985@d2survivors.example']);
  });
});

/** check.ts with `more`, its output whether it passed or not. */
async function check(more: string[]): Promise<string> {
  try {
    const { stdout } = await run(process.execPath, ['tools/replay/check.ts', '--seconds', '45', '--only', 'modesgate', ...more], { encoding: 'utf8', timeout: 400_000, maxBuffer: 64 << 20 });
    return stdout;
  } catch (e) {
    const failed = e as { stdout?: string; stderr?: string };
    return `${failed.stdout ?? ''}\n${failed.stderr ?? ''}`;
  }
}

describe.skipIf(!extracted)('the modes gate end to end, against the Worker in Node (check.ts --only modesgate)', { concurrent: true }, () => {
  it('passes one run of each mode on the right server, each accepted and its loot kept', async () => {
    const out = await check([]);
    expect(out).toMatch(/^ok {3}the modes gate passes: one run of each mode \(terror, replay, siege, craft, hardcore\)/m);
    expect(out).toMatch(/^MODES GATE \{"ok":true,/m);
  }, 450_000);

  it("FAILS Replay Terror on 30 Nov's server (REPLAY TERROR held to the Pit's no-loot bounds), and passes Terror beside it", async () => {
    const out = await check(['--server-fault', 'replay-pit', '--modesgate-modes', 'terror,replay']);
    expect(out).toMatch(/^ok {3}the modes gate FAILS Replay Terror against 30 Nov's server .*`refused` by the server: \d+ (items|gold|Burning Essence)/m);
    expect(out).toMatch(/^ok {3}and passes every other mode on it/m);
    expect(out).toMatch(/^MODES GATE \{"ok":false,/m);
  }, 450_000);
});
