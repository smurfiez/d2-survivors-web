// A refusal triaged with no one looking (HOR-8182, tools/replay/triage.ts): each known cause's shape recognised, and an
// honest run and a cheat's never labelled as one of ours.
//
// The evidence in tests/fixtures/triage/ is what triage.ts found on runs we made (tools/replay/check.ts, the Worker's code
// in Node and the replay service): an honest run, four cheats (damage, speed, god mode, a forged item), and each bug we
// could put back on a scratch tree and play (its fix reverted: the fixture says which). The rest are the lead's traced
// cases, as their tickets recorded them: the refusal's words and what the hand trace found beside it.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkDiffers, differsLine, type BatchCheck } from '../online/src/batchCheck.ts';
import { findingOf, matchAll, SIGNATURES, type Evidence, type Outcome } from '../tools/replay/signatures.ts';
import { readWhy } from '../tools/replay/why.ts';

type Judged = { kind: string; act?: number; why?: string };
const { judge } = (await import('../online/src/replayJob.ts' as string)) as { judge(verdict: unknown, claims: unknown): Judged };
const { actNeverBegan, refusalAfter } = (await import('../tools/replay/play.ts' as string)) as {
  actNeverBegan(n: number, at: { played: boolean; timedOut: boolean; state: string; end: string | null }): { parted?: string; error?: string };
  refusalAfter(why: string, after: { unmet?: { batch: number; tick: number; line: string } | null; apart?: [number, number] | null }): string;
};
const helpers = (await import('../tools/replay/triage.ts' as string)) as {
  partingBatch(job: unknown, n: number | null, act: number | null): Evidence['batch'];
  guardOf(raw: unknown, run: string): Evidence['guard'];
  commandName(c: unknown): string;
  actionKind(key: string): string;
  itemIn(save: unknown, id: string): Record<string, unknown> | null;
  lineOf(f: ReturnType<typeof findingOf>): string;
};

// ——— The refusal's words ———

const check = (parts: number[], seen: Record<string, number>, sub?: Record<string, number>): BatchCheck => ({ parts, seen, ...(sub && { sub }) });

describe("a refusal's reason read back (why.ts)", () => {
  it('reads a parting as play.ts and differsLine say it: the batch, the parts, the sub-fields, the numbers', () => {
    const sent = check([1, 2, 3, 4, 5, 6, 7, 8, 9], { life: 134, gold: 10 }, { 'h.life': 1, 'h.x': 5, 'b.history': 7 });
    const played = check([1, 9, 3, 4, 5, 6, 7, 8, 9], { life: 107, gold: 10 }, { 'h.life': 2, 'h.x': 5, 'b.history': 8 });
    const text = `act 2: the world's checksum differs from batch 3's ${differsLine(checkDiffers(sent, played))}`;
    const w = readWhy(text);
    expect(w).toMatchObject({ kind: 'checksum', act: 2, batch: 3, parts: ['heroes'], subs: ['h.life', 'b.history'] });
    expect(w.numbers).toEqual([{ key: 'life', sent: 134, replayed: 107 }]);
  });

  it('reads parts alone, numbers alone, and a batch never reached', () => {
    const a = check([1, 2, 3, 4, 5, 6, 7, 8, 9], { gold: 1203 });
    const b = check([1, 2, 3, 4, 5, 9, 7, 8, 1], { gold: 1180 });
    expect(readWhy(`the world's checksum differs from batch 42's ${differsLine(checkDiffers(a, b))}`)).toMatchObject({ batch: 42, parts: ['monsters', 'field'] });
    expect(readWhy(`batch 7's checksum was never reached ${differsLine(checkDiffers(a, { ...a, seen: { gold: 1 } }))}`)).toMatchObject({ kind: 'never-reached', batch: 7, parts: [], numbers: [{ key: 'gold', sent: 1203, replayed: 1 }] });
    const parts = readWhy(`the world's checksum differs from batch 2's ${differsLine(checkDiffers(a, { ...b, seen: a.seen }))}`);
    expect(parts).toMatchObject({ parts: ['monsters', 'field'], numbers: [] });
    // Where in the batch the worlds parted (HOR-8849's trail, batchCheck.ts trailWindow), said before the bracket.
    expect(readWhy(`act 2: the world's checksum differs from batch 2's, apart between ticks 3300 and 3450 ${differsLine(checkDiffers(a, b))}`)).toMatchObject({ kind: 'checksum', act: 2, batch: 2, parts: ['monsters', 'field'] });
  });

  it("reads play.ts's command, stand and turns refusals, and actNeverBegan's", () => {
    expect(readWhy("act 2: a command failed: Cannot read properties of null (reading 'id')")).toMatchObject({ kind: 'command', act: 2, detail: "Cannot read properties of null (reading 'id')" });
    expect(readWhy("a command after the act's last tick failed: no mercGear screen to press wear on")).toMatchObject({ kind: 'tail-command', detail: 'no mercGear screen to press wear on' });
    expect(readWhy("act 2: the run steps a tick where the replay stands in 'character'")).toMatchObject({ kind: 'stands', detail: 'character', apart: null });
    // The worlds already apart by then (HOR-9300, HOR-9034: play.ts names the trail's stretch after the reason).
    expect(readWhy('act 2: a command failed: no gear screen to press collectAll on, the worlds already apart between ticks 9900 and 10050')).toMatchObject({ kind: 'command', detail: 'no gear screen to press collectAll on', apart: [9900, 10050] });
    expect(readWhy("act 2: the run steps a tick where the replay stands in 'levelUp', the worlds already apart between ticks 3600 and 3750")).toMatchObject({ kind: 'stands', detail: 'levelUp', apart: [3600, 3750] });
    expect(readWhy("a command after the act's last tick failed: no town screen to press leave on, the worlds already apart between ticks 0 and 150")).toMatchObject({ kind: 'tail-command', detail: 'no town screen to press leave on', apart: [0, 150] });
    // And a checkpoint due by then its world had not yet met, its window still open (HOR-9300: a player's rAa7 pressed
    // collectAll at batch 4's own tick 10291, its trail agreeing at 10200, the replay's floor and monsters apart).
    const a = check([1, 2, 3, 4, 5, 6, 7, 8, 9], { gold: 1203 });
    const b = check([1, 2, 3, 4, 5, 6, 7, 9, 1], { gold: 1180 });
    const line = differsLine(checkDiffers(a, b));
    const unmet = { batch: 4, tick: 10291, line };
    const said = refusalAfter('a command failed: no gear screen to press collectAll on', { unmet });
    expect(said).toBe(`a command failed: no gear screen to press collectAll on, batch 4's checksum due at tick 10291 unmet by then ${line}`);
    expect(readWhy(`act 2: ${said}`)).toMatchObject({ kind: 'command', detail: 'no gear screen to press collectAll on', batch: 4, parts: ['floor', 'field'], numbers: [{ key: 'gold', sent: 1203, replayed: 1180 }], apart: null });
    const both = refusalAfter("the run steps a tick where the replay stands in 'levelUp'", { unmet: { ...unmet, line: '' }, apart: [3600, 3750] });
    expect(both).toBe("the run steps a tick where the replay stands in 'levelUp', batch 4's checksum due at tick 10291 unmet by then, the worlds already apart between ticks 3600 and 3750");
    expect(readWhy(both)).toMatchObject({ kind: 'stands', detail: 'levelUp', batch: 4, parts: [], apart: [3600, 3750] });
    expect(refusalAfter('a command failed: x', {})).toBe('a command failed: x');
    expect(readWhy("batch 4's turns hold 3 ticks, not 30")).toMatchObject({ kind: 'turns', batch: 4 });
    const never = actNeverBegan(3, { played: true, timedOut: false, state: 'camp', end: null });
    expect(readWhy(never.parted!)).toMatchObject({ kind: 'never-began', act: 3, detail: "the run's turns left her in 'camp'" });
  });

  it("reads each of the account object's judgments (replayJob.ts judge)", () => {
    const verdict = { v: 1, id: 'x', parted: null, agreed: [1], died: null, items: {}, gold: 5, xp: 10, ticks: 100, seconds: 0, bootSeconds: 0, maxRssMB: 0, reach: { open: 3 }, marks: [], lastBosses: [], codexes: [], end: 'death' };
    const claims = { upTo: 1, items: [], gold: 0, xp: 0, died: null, tail: false };
    const said = (c: object, v: object = verdict) => {
      const j = judge({ ...verdict, ...v }, { ...claims, ...c });
      return readWhy(`act ${j.act}: ${j.why}`);
    };
    expect(said({ items: [{ id: 'abc', act: 1, hash: 'h' }] })).toMatchObject({ kind: 'item', detail: 'abc' });
    expect(said({ gold: 9 })).toMatchObject({ kind: 'gold', numbers: [{ key: 'gold', sent: 9, replayed: 5 }] });
    expect(said({ xp: 11 })).toMatchObject({ kind: 'xp', numbers: [{ key: 'xp', sent: 11, replayed: 10 }] });
    expect(said({ reach: { open: 4 } })).toMatchObject({ kind: 'reach', detail: 'open' });
    expect(said({ marks: ['key:1'] })).toMatchObject({ kind: 'mark', detail: 'key:1' });
    expect(said({ died: 50 })).toMatchObject({ kind: 'death' });
    expect(said({ lastBosses: [50] })).toMatchObject({ kind: 'boss' });
    expect(said({ codexes: [50] })).toMatchObject({ kind: 'codex' });
    expect(said({ won: true })).toMatchObject({ kind: 'win', detail: 'death' });
  });
});

// ——— The evidence of runs we made ———

interface Fixture {
  name: string;
  /** How the run was made: the check case, the scratch tree's reverted fix. */
  made: string;
  /** What triage must say: a known cause's ticket, a mode's rule's (`rule:HOR-n`), or 'unknown' / 'proven'. */
  expect: string;
  evidence: Evidence;
}
const FIXTURES = join(import.meta.dirname, 'fixtures', 'triage');
const fixtures: Fixture[] = readdirSync(FIXTURES)
  .filter((f) => f.endsWith('.json'))
  .map((f) => JSON.parse(readFileSync(join(FIXTURES, f), 'utf8')) as Fixture);
const honest = fixtures.filter((f) => f.expect === 'proven' || f.expect === 'unknown');

describe('the runs we made, triaged', () => {
  it('holds an honest run and the four cheats, and the endgame\'s door the log never took and boons no hand dealt', () => {
    for (const name of ['siege-door', 'siege-boon']) expect(fixtures.find((f) => f.name === name)?.expect).toBe('rule:HOR-8155');
    expect(fixtures.find((f) => f.name === 'honest')?.expect).toBe('proven');
    for (const cheat of ['damage', 'speed', 'god', 'forge']) expect(fixtures.find((f) => f.name === cheat)?.expect).toBe('unknown');
  });

  for (const f of fixtures) {
    it(`${f.name} (${f.made}): ${f.expect}`, () => {
      const finding = findingOf(f.evidence);
      if (f.expect.startsWith('HOR-')) expect(finding).toMatchObject({ verdict: 'known', ticket: f.expect });
      else if (f.expect.startsWith('rule:')) expect(finding).toMatchObject({ verdict: 'rule', ticket: f.expect.slice(5) });
      else expect(finding.verdict).toBe(f.expect);
    });
  }

  it("labels neither the honest run nor a cheat's with any cause, however unsure", () => {
    for (const f of honest) expect(matchAll(f.evidence).filter((m) => m.confidence !== 'low'), f.name).toEqual([]);
  });
});

// ——— The lead's traced cases ———

const quiet: Outcome = { parted: null, agreed: [1, 2], error: null, unplayable: null, lastBosses: [], end: null };
const parted = (act: number, tick: number, why: string): Outcome => ({ ...quiet, agreed: [], parted: { act, tick, why: readWhy(why) } });
const base = (): Evidence => ({ run: 'r', cls: 'sorceress', kind: 'run', mode: 'softcore', platform: 'blink/desktop', guard: null, refusal: null, replay: quiet, batch: null, commandsBefore: [], tail: [], actions: [], hireling: false });
const batch = (b: Partial<NonNullable<Evidence['batch']>>): NonNullable<Evidence['batch']> => ({ n: 10, act: 2, from: 9000, count: 300, sameSumAsBefore: false, atActEnd: false, lastAct: false, ordinal: 6, ...b });

/** Each case: the ticket that fixed it, its evidence as the lead traced it, and the verdict triage must give. */
const LEADS: { id: string; ticket: string; source: string; evidence: Evidence; want: 'known' | 'lead' }[] = [
  {
    id: 'barbarian-preview',
    ticket: 'HOR-8092',
    source: 'the Barbarian refusals of 16 Nov: the batch after a smith window, heroes and systems, her life',
    want: 'known',
    evidence: { ...base(), cls: 'barbarian', replay: parted(2, 9900, "act 2: the world's checksum differs from batch 11's (heroes, systems; life 23630.6 sent, 23226.1 replayed)"), batch: batch({ n: 11 }), commandsBefore: ['game.interact', 'town.buy', 'gear.wear', 'gear.close'] },
  },
  {
    id: 'gone-item-press',
    ticket: 'HOR-8079',
    source: 'a Codex right-clicked twice while the smith\'s roll waited, then its old square pressed',
    want: 'known',
    evidence: { ...base(), replay: parted(2, 11849, "act 2: a command failed: Cannot read properties of null (reading 'id')"), actions: ['shopShown', 'gamble', 'sell'] },
  },
  {
    id: 'press-while-roll-waits',
    ticket: 'HOR-7913',
    source: 'fast gambles at Lut Gholein\'s smith: 29 presses logged, 27 actions applied',
    want: 'known',
    evidence: { ...base(), replay: parted(2, 11849, 'act 2: a command failed: gear.sell {"$r":79} named no item'), actions: ['shopShown', 'gamble', 'gamble', 'sell'] },
  },
  {
    id: 'unlogged-trade-window',
    ticket: 'HOR-8953',
    source: "a player's Terror clear: Charsi's window drawn at the exits by a server's answer, its Esc in the act's tail",
    want: 'known',
    evidence: { ...base(), cls: 'amazon', kind: 'terror', build: '20261130.1', replay: parted(2, 3678, "act 2: a command after the act's last tick failed: no gear screen to press release on"), tail: ['gear.release', 'town.leave', 'game.exitPortal', 'game.stop(pause)', 'game.stop(pause)', 'game.seed'], actions: ['shopShown'] },
  },
  {
    id: 'gone-ware-press',
    ticket: 'HOR-8520',
    source: "a player's run: Charsi's Imbue tile pressed 13 times in a tick, the server's one imbue, her next base waiting",
    want: 'known',
    evidence: { ...base(), cls: 'barbarian', replay: parted(2, 4899, "act 2: a command failed: Cannot read properties of undefined (reading 'canBuy')"), actions: ['shopShown', 'sell', 'sell', 'sell', 'sell', 'sell', 'imbue'], commandsBefore: ['town.buy', 'town.buy', 'town.buy'] },
  },
  {
    id: 'paused-press',
    ticket: 'HOR-8144',
    source: 'a hireling\'s panel pressed while paused: the log shows stop pause, then merc',
    want: 'known',
    evidence: { ...base(), replay: parted(2, 7000, "act 2: the run steps a tick where the replay stands in 'character'"), commandsBefore: ['game.stop(pause)', 'game.merc'] },
  },
  {
    id: 'redraft-play-again',
    ticket: 'HOR-8148',
    source: "death's PLAY AGAIN 11 s after a death, no re-draft action on the server",
    want: 'known',
    evidence: { ...base(), replay: { ...quiet, agreed: [], error: "the run's start re-drafts her before its first act, which no replay plays yet", unplayable: 'redraft' } },
  },
  {
    id: 'other-build',
    ticket: 'HOR-7802',
    source: 'a page on another build than the served simulation',
    want: 'known',
    evidence: { ...base(), replay: { ...quiet, agreed: [], error: 'the run was played on build x', unplayable: 'build' } },
  },
  {
    id: 'after-baal-buys',
    ticket: 'HOR-7988',
    source: "Charsi's wares bought past Baal, END THE RUN: refused at the act's last checksum, its tail only a pause",
    want: 'known',
    evidence: { ...base(), replay: { ...parted(5, 23924, "act 5: the world's checksum differs from batch 40's (heroes, build)"), lastBosses: [23700] }, batch: batch({ n: 40, act: 5, from: 23924, count: 0, atActEnd: true, lastAct: true }), tail: ['game.stop(pause)'], actions: ['buyRank', 'buyRank'] },
  },
  {
    id: 'onward-then-next',
    ticket: 'HOR-8254',
    source: "rAa8: CONTINUE TO NIGHTMARE with gear on Baal's floor, a batch in the fade; the next act's batch 421 said the floor unswept",
    want: 'known',
    evidence: { ...base(), replay: { ...parted(5, 59256, "act 5: the world's checksum differs from batch 421's (floor; pickups 30 sent, 0 replayed)"), lastBosses: [58000] }, batch: batch({ n: 421, act: 5, from: 59256, count: 0, atActEnd: true }), tail: ['game.afterBaal'] },
  },
  {
    id: 'hidden-end-commands',
    ticket: 'HOR-8096',
    source: 'a won act, the tab hidden: 0-tick batches 20 to 22, only heroes and allies apart, gear moved after the last tick',
    want: 'known',
    evidence: { ...base(), replay: parted(2, 12000, "act 2: the world's checksum differs from batch 21's (heroes, allies)"), batch: batch({ n: 21, from: 12000, count: 0, atActEnd: true }), tail: ['gear.keepHeld', 'gear.pickUp', 'gear.drop', 'game.swap', 'gear.wear'] },
  },
  {
    id: 'act-end-race',
    ticket: 'HOR-7724',
    source: "rAb1: the act's end batch, 0 ticks at the full batch's tick and checksum, set against the next act's world",
    want: 'known',
    evidence: { ...base(), replay: parted(1, 5400, "act 1: the world's checksum differs from batch 20's (clock, heroes, monsters)"), batch: batch({ n: 20, act: 1, from: 5400, count: 0, atActEnd: true, sameSumAsBefore: true }) },
  },
  {
    id: 'stale-stack-claim',
    ticket: 'HOR-8125',
    source: "Larzuk's Essence 4 to 3 mid-run, a later batch claiming the old count; every checkpoint agreed",
    want: 'known',
    evidence: { ...base(), refusal: readWhy('act 2: item 5wen32ximwjm3y25 was never made as claimed'), claimedItem: { inStart: true, stack: true, claimedIsStart: true } },
  },
  {
    id: 'page-guard-failure',
    ticket: 'HOR-8129',
    source: "a system that threw on the page alone, its guard's first failure before the parting",
    want: 'known',
    evidence: { ...base(), guard: { count: 40, first: { where: 'missiles', act: 2, tick: 8000 } }, replay: parted(2, 9900, "act 2: the world's checksum differs from batch 11's (missiles, monsters)"), batch: batch({ n: 11 }) },
  },
  {
    id: 'preview-passive-order',
    ticket: 'HOR-8481',
    source: "rAa9: an Amazon's swap to a Call to Arms and back, her physical mastery 10.809999999999999 sent, 10.810000000000002 replayed",
    want: 'known',
    evidence: { ...base(), cls: 'amazon', hireling: true, replay: parted(2, 8021, "act 2: the world's checksum differs from batch 11's (heroes, allies, systems, monsters; fields h.mastery)"), batch: batch({ n: 11, from: 7318, count: 703 }), commandsBefore: ['game.swap', 'game.swap'] },
  },
  {
    id: 'weapon-blow-notes',
    ticket: 'HOR-8116',
    source: "the page's Rogue hitting what the fresh replay's never does, batch 2 to 4: a lead alone (a cheat's damage leaves the same shape)",
    want: 'lead',
    evidence: { ...base(), cls: 'amazon', hireling: true, replay: parted(1, 1200, "act 1: the world's checksum differs from batch 3's (monsters; monsters 40 sent, 41 replayed)"), batch: batch({ n: 3, act: 1, ordinal: 3 }) },
  },
  {
    id: 'siege-boons-carried',
    ticket: 'HOR-8788',
    source: "a beta run of The Siege by PLAY AGAIN after a death: batch 2, 17 ticks of `stop load`",
    want: 'known',
    evidence: { ...base(), kind: 'siege', replay: parted(2, 17, "act 2: the world's checksum differs from batch 2's (heroes, allies; fields h.castSpeed, h.mastery, h.skillLevels, h.weaponDamage, h.fields 66342.9 sent, 66225.9 replayed, a.life 20170700 sent, 20169800 replayed)"), batch: batch({ n: 2, act: 2, from: 0, count: 17, ordinal: 1 }), commandsBefore: ['game.stop(load)'] },
  },
];

describe("the lead's traced cases", () => {
  for (const c of LEADS) {
    it(`${c.ticket} ${c.id}: ${c.want === 'known' ? 'named' : 'a lead, never a verdict'} (${c.source})`, () => {
      const m = matchAll(c.evidence);
      expect(m[0]).toMatchObject({ id: c.id, ticket: c.ticket });
      const f = findingOf(c.evidence, m);
      if (c.want === 'known') expect(f).toMatchObject({ verdict: 'known', ticket: c.ticket, id: c.id });
      else expect(f.verdict).toBe('unknown');
    });
  }

  it('the box refused at a 0-tick end batch and the replay here agrees: the race lost on the box alone (HOR-8133)', () => {
    const e: Evidence = { ...base(), refusal: readWhy("act 2: the world's checksum differs from batch 705's"), batch: batch({ n: 705, count: 0, atActEnd: true, sameSumAsBefore: true }) };
    expect(findingOf(e)).toMatchObject({ verdict: 'known', ticket: 'HOR-8133', confidence: 'high' });
  });

  it('each signature is tested, by a lead\'s case or a run we made, and names a ticket', () => {
    const tested = new Set([...LEADS.map((c) => c.id), ...ENDGAME.map((c) => c.id), ...fixtures.filter((f) => f.expect.startsWith('HOR-') || f.expect.startsWith('rule:')).map((f) => findingOf(f.evidence)).flatMap((f) => (f.verdict === 'known' || f.verdict === 'rule' ? [f.id] : []))]);
    for (const s of SIGNATURES) {
      expect(tested.has(s.id), s.id).toBe(true);
      expect(s.ticket).toMatch(/^HOR-\d+$/);
    }
    expect(new Set(SIGNATURES.map((s) => s.id)).size).toBe(SIGNATURES.length);
  });

  it("no lead's case matches on the honest run's or a cheat's evidence once its own shape is taken away", () => {
    for (const f of honest) for (const s of SIGNATURES) expect(s.match(f.evidence), `${s.id} on ${f.name}`).toBeNull();
  });

  it('two causes equally sure are said as unknown, both leads', () => {
    const e: Evidence = { ...LEADS.find((c) => c.id === 'gone-item-press')!.evidence, guard: { count: 3, first: { where: 'pickups', act: 2, tick: 100 } } };
    // gone-item (high) beats the guard's (medium): still known.
    expect(findingOf(e)).toMatchObject({ verdict: 'known', ticket: 'HOR-8079' });
    const tie = { ...LEADS.find((c) => c.id === 'page-guard-failure')!.evidence, batch: batch({ n: 20, act: 2, from: 5400, count: 0, atActEnd: true, sameSumAsBefore: true }) };
    expect(findingOf(tie)).toMatchObject({ verdict: 'unknown' });
  });

  // HOR-9300: a player's run on 20261207.1, "no gear screen to press collectAll on" at a Pit tier's
  // exits, named HOR-8953 at high though that fix was in its build: batch 4's checksum, due at the press's own tick, unmet.
  it('names HOR-8953 only on a build from before its fix, and never where the worlds were already apart', () => {
    const lead = LEADS.find((c) => c.id === 'unlogged-trade-window')!.evidence;
    const sig = SIGNATURES.find((s) => s.id === 'unlogged-trade-window')!;
    expect(sig.match({ ...lead, build: '20261130.1' })).toMatchObject({ confidence: 'high' });
    for (const build of ['20261203.1', '20261207.1', '20261210.1', '20270101.1']) expect(sig.match({ ...lead, build }), build).toBeNull();
    const apart = parted(2, 10291, 'act 2: a command failed: no gear screen to press collectAll on, the worlds already apart between ticks 9900 and 10050');
    expect(sig.match({ ...lead, build: '20261130.1', replay: apart })).toBeNull();
    const unmet = parted(2, 10291, "act 2: a command failed: no gear screen to press collectAll on, batch 4's checksum due at tick 10291 unmet by then (heroes, monsters, floor; x 154.468 sent, 0 replayed)");
    expect(sig.match({ ...lead, build: '20261130.1', replay: unmet })).toBeNull();
  });
});

// ——— The endgame's rules (HOR-8155, HOR-8179, HOR-8111) ———

/**
 * Each of the endgame's refusal shapes as its refusal reads: the replay's verdicts from tools/replay/check.ts's cheats
 * (siegedoor, siegeboon: the page's world went through a portal its log never took, wore a boon no hand dealt), and the
 * account object's own refusals in the words online/src/runs.ts writes them (online/test/pit.test.ts, siege.test.ts and
 * craft.test.ts hold those words). Each a `rule`: the refusal stands as the mode's rule says.
 */
const ENDGAME: { id: string; ticket: string; source: string; evidence: Evidence; confidence: 'high' | 'medium' }[] = [
  {
    id: 'siege-door-unlogged',
    ticket: 'HOR-8155',
    source: "check.ts --only siegedoor's first run: the page through portal 1 while its log says portal 4, the press in the act's tail (18 Nov; its second run is tests/fixtures/triage/siege-door.json)",
    confidence: 'high',
    evidence: { ...base(), kind: 'siege', replay: parted(2, 6118, "act 2: the world's checksum differs from batch 42's (build, floor; fields b.pendingChests, pickups 0 sent, 48 replayed)"), batch: batch({ n: 42, act: 2, from: 5970, count: 148, atActEnd: true }), commandsBefore: ['game.stop(pick)', 'boons.pick'], tail: ['game.siegeDoor'] },
  },
  {
    id: 'siege-boon-claimed',
    ticket: 'HOR-8155',
    source: 'check.ts --only siegeboon: damage boons no hand dealt taken on the page alone after her first pick (18 Nov; the whole run is tests/fixtures/triage/siege-boon.json)',
    confidence: 'medium',
    evidence: { ...base(), kind: 'siege', replay: parted(2, 981, "act 2: the world's checksum differs from batch 3's (clock, heroes, build, allies, systems, monsters, missiles, floor, field; fields h.blow, h.mastery, h.weaponDamage, kills 381 sent, 411 replayed, monsters 93 sent, 112 replayed)"), batch: batch({ n: 3, act: 2, from: 74, count: 907, ordinal: 2 }), commandsBefore: ['game.character', 'gear.pickUp', 'gear.close', 'boons.pick'] },
  },
  {
    id: 'pit-loot-before-boss',
    ticket: 'HOR-8179',
    source: "online/test/pit.test.ts: an item, an essence, gold before the tier's boss fell",
    confidence: 'high',
    evidence: { ...base(), kind: 'terror', refusal: readWhy("1 items found before the tier's boss fell") },
  },
  {
    id: 'pit-past-pay',
    ticket: 'HOR-8179',
    source: 'online/test/pit.test.ts: an item past his picks after his fall',
    confidence: 'high',
    evidence: { ...base(), kind: 'replay', refusal: readWhy('4 items from a tier 50 boss, past the 3 he pays') },
  },
  {
    id: 'craft-forged',
    ticket: 'HOR-8111',
    source: "online/test/craft.test.ts: a crafted item a run's batch brought",
    confidence: 'high',
    evidence: { ...base(), kind: 'craft', refusal: readWhy('an item no run makes (craftbbbbbbbbbbb: crafted)') },
  },
  {
    id: 'siege-record-forged',
    ticket: 'HOR-8155',
    source: "online/test/siege.test.ts: a best deeper than the run's clock",
    confidence: 'high',
    evidence: { ...base(), kind: 'siege', refusal: readWhy("a run can't change siege.sorceress.best") },
  },
  {
    id: 'siege-slow-motion',
    ticket: 'HOR-8155',
    source: 'online/test/siege.test.ts: a run of The Siege whose game time fell behind real time',
    confidence: 'medium',
    evidence: { ...base(), kind: 'siege', refusal: readWhy('game time 600 s behind 700 s real') },
  },
];

describe("the endgame's refusal shapes (HOR-8155, HOR-8179, HOR-8111)", () => {
  it("reads the account object's endgame refusals as runs.ts writes them", () => {
    const runs = readFileSync(join(import.meta.dirname, '..', 'online', 'src', 'runs.ts'), 'utf8');
    for (const words of ["found before the tier's boss fell", 'he pays`', "a run can't change ${wrote}", 'an item no run makes (${item.id}: ${fault})', 'an item outside its rolls: ${fault}', 'its bosses and drops give', 's behind ${Math.round(real / 1000)} s real']) expect(runs, words).toContain(words);
    expect(readWhy("1 items found before the tier's boss fell")).toMatchObject({ kind: 'pit-early', detail: 'items', numbers: [{ key: 'items', sent: 1, replayed: 0 }] });
    expect(readWhy("1 Burning Essence of Terror found before the tier's boss fell")).toMatchObject({ kind: 'pit-early', detail: 'Burning Essence of Terror' });
    expect(readWhy("120 gold found before the tier's boss fell")).toMatchObject({ kind: 'pit-early', detail: 'gold', numbers: [{ sent: 120 }] });
    expect(readWhy('4 items from a tier 50 boss, past the 3 he pays')).toMatchObject({ kind: 'pit-past', detail: 'items at tier 50', numbers: [{ key: 'items', sent: 4, replayed: 3 }] });
    expect(readWhy("a run can't change siege.sorceress.infernal")).toMatchObject({ kind: 'write', detail: 'siege.sorceress.infernal' });
    expect(readWhy('an item no run makes (craftbbbbbbbbbbb: crafted)')).toMatchObject({ kind: 'item-made', detail: 'craftbbbbbbbbbbb: crafted' });
    expect(readWhy('an item outside its rolls: not what its recipe makes')).toMatchObject({ kind: 'item-rolls', detail: 'not what its recipe makes' });
    expect(readWhy('4 Charged Essence found in 3.0 minutes, past the 1 its bosses and drops give')).toMatchObject({ kind: 'gains', detail: 'Charged Essence', numbers: [{ sent: 4, replayed: 1 }] });
    expect(readWhy("game time 600 s behind 700 s real (40 s of stops the log doesn't show)")).toMatchObject({ kind: 'behind', numbers: [{ key: 'time', sent: 600, replayed: 700 }] });
  });

  for (const c of ENDGAME) {
    it(`${c.ticket} ${c.id}: the rule's, ${c.confidence} (${c.source})`, () => {
      const m = matchAll(c.evidence);
      expect(m[0]).toMatchObject({ id: c.id, ticket: c.ticket, confidence: c.confidence, rule: true });
      expect(findingOf(c.evidence, m)).toMatchObject({ verdict: 'rule', id: c.id, ticket: c.ticket });
    });
  }

  // HOR-8788: the beta's 29 Nov refusals, each a run PLAY AGAIN started after a Siege death or its gate's fall.
  it("HOR-8788 siege-boons-carried: a Siege run apart at its first check on the boons' fields is ours, not a forged boon", () => {
    const carried: Evidence = { ...base(), kind: 'siege', replay: parted(2, 17, "act 2: the world's checksum differs from batch 2's (heroes, allies; fields h.castSpeed, h.mastery, h.skillLevels, h.weaponDamage, h.fields 66342.9 sent, 66225.9 replayed, a.life 20170700 sent, 20169800 replayed)"), batch: batch({ n: 2, act: 2, from: 0, count: 17, ordinal: 1 }), commandsBefore: ['game.stop(load)'] };
    expect(findingOf(carried)).toMatchObject({ verdict: 'known', id: 'siege-boons-carried', ticket: 'HOR-8788', confidence: 'high' });
    // A boon pressed in that batch: still ours first, at medium, over the rule's shape.
    const pressed: Evidence = { ...carried, commandsBefore: ['game.stop(load)', 'boons.pick'] };
    expect(findingOf(pressed)).toMatchObject({ verdict: 'known', id: 'siege-boons-carried', confidence: 'medium' });
    // The forged boon's own shape (siegeboon: a later batch, after a pick) stays the rule's.
    expect(matchAll(ENDGAME[1].evidence).map((m) => m.id)).not.toContain('siege-boons-carried');
    // Not a Terror tier's, nor a hero apart on fields no boon feeds.
    expect(matchAll({ ...carried, kind: 'terror' }).map((m) => m.id)).not.toContain('siege-boons-carried');
    const life: Evidence = { ...carried, replay: parted(2, 17, "act 2: the world's checksum differs from batch 2's (heroes; fields h.life, life 10 sent, 9 replayed)") };
    expect(matchAll(life).map((m) => m.id)).not.toContain('siege-boons-carried');
  });

  it("says a rule's finding as the rule's in the moderation log's line", () => {
    const f = findingOf(ENDGAME[0].evidence);
    expect(helpers.lineOf(f)).toMatch(/^triage: rule HOR-8155 siege-door-unlogged \(high\): parts at batch 42 on the floor/);
  });

  it("names a cause of ours over a rule's shape: a portal the replay missed because its simulation read art is HOR-7987's", () => {
    const door = ENDGAME[0].evidence;
    const art: Evidence = { ...door, art: [{ probe: 'withheld', outcome: parted(2, 6118, "act 2: the world's checksum differs from batch 42's (build, floor)"), split: { act: 2, tick: 5960, field: 'clearing.portalAt' } }] };
    expect(findingOf(art)).toMatchObject({ verdict: 'known', ticket: 'HOR-7987' });
  });

  it('holds each shape to its own mode and moment', () => {
    // A portal's shape with no portal taken, or in no run of The Siege: not the door's.
    expect(matchAll({ ...ENDGAME[0].evidence, tail: [] }).map((m) => m.id)).not.toContain('siege-door-unlogged');
    expect(matchAll({ ...ENDGAME[0].evidence, kind: 'terror' }).map((m) => m.id)).not.toContain('siege-door-unlogged');
    // The hero apart in a Terror tier is no boon's; nor a Siege's with the art split first.
    expect(matchAll({ ...ENDGAME[1].evidence, kind: 'terror' }).map((m) => m.id)).not.toContain('siege-boon-claimed');
    // Slow motion ends only a run of The Siege: a Terror tier's is unranked, never refused, for it.
    expect(matchAll({ ...ENDGAME[6].evidence, kind: 'terror' })).toEqual([]);
    // A forged item that isn't crafted is the item check's, not the craft's.
    expect(matchAll({ ...base(), refusal: readWhy('an item no run makes (abc: stack)') })).toEqual([]);
    // Another record a run can't change is no Siege's.
    expect(matchAll({ ...base(), refusal: readWhy("a run can't change terror.sorceress") })).toEqual([]);
  });
});

// ——— triage.ts's readings of a job ———

describe("triage.ts's readings", () => {
  const job = {
    acts: [{ n: 1 }, { n: 2 }],
    batches: [
      { n: 1, act: 1, from: 0, count: 300, sum: 1 },
      { n: 2, act: 1, from: 300, count: 200, sum: 2 },
      { n: 3, act: 1, from: 500, count: 0, sum: 2 },
      { n: 4, act: 2, from: 500, count: 300, sum: 4 },
      { n: 5, act: 2, from: 800, count: 0, sum: 5 },
    ],
  };
  it("places a parting's batch in its act: a 0-tick end batch with the full one's checksum, the last act's", () => {
    expect(helpers.partingBatch(job, 3, 1)).toMatchObject({ n: 3, count: 0, atActEnd: true, sameSumAsBefore: true, lastAct: false, ordinal: 3 });
    expect(helpers.partingBatch(job, 2, 1)).toMatchObject({ atActEnd: true, sameSumAsBefore: false });
    expect(helpers.partingBatch(job, 1, 1)).toMatchObject({ atActEnd: false, ordinal: 1 });
    expect(helpers.partingBatch(job, 5, 2)).toMatchObject({ atActEnd: true, lastAct: true, sameSumAsBefore: false });
    expect(helpers.partingBatch(job, 9, null)).toBeNull();
  });

  it("reads the guard failures from a batch's or from online-mod look's answer", () => {
    expect(helpers.guardOf({ count: 2, first: { where: 'missiles', act: 1, tick: 9 } }, 'r')).toEqual({ count: 2, first: { where: 'missiles', act: 1, tick: 9 } });
    const look = { accounts: [{ guardFails: [{ run: 'other', count: 1 }, { run: 'r', count: 5, first_where: 'pickups', first_act: 2, first_tick: 40 }] }] };
    expect(helpers.guardOf(look, 'r')).toEqual({ count: 5, first: { where: 'pickups', act: 2, tick: 40 } });
    expect(helpers.guardOf(look, 'none')).toBeNull();
  });

  it('names commands, actions and a start item as the signatures read them', () => {
    expect(helpers.commandName({ game: 'stop', args: ['pause'] })).toBe('game.stop(pause)');
    expect(helpers.commandName({ screen: 'gear', call: 'sell', args: [] })).toBe('gear.sell');
    expect(helpers.actionKind('{"cls":"amazon","kind":"buyRank"}')).toBe('buyRank');
    expect(helpers.itemIn({ a: [{ b: { id: 'x', base: 'essence', count: 3 } }] }, 'x')).toMatchObject({ count: 3 });
  });

  it("says a finding in one line the moderation log keeps (500 characters)", () => {
    const f = findingOf(LEADS[0].evidence);
    expect(helpers.lineOf(f)).toMatch(/^triage: HOR-8092 barbarian-preview \(high\): /);
    expect(helpers.lineOf({ verdict: 'unknown', leads: [], why: 'x'.repeat(900) }).length).toBe(500);
  });
});
