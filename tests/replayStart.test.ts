// The waypoint's start a replay takes for a run's ticket (tools/replay/start.ts waypointStart, HOR-7457): a Terror tier's
// offer by the act the run's first tick played in. An online tier run logs the Act I its start lays first, with no tick,
// then goes into its offer's act; the offer was found by that first log's Act I, so every tier offered in Acts II to V
// replayed offer 0, the wrong act, and its honest run was refused at its first checkpoint.
import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { commitOf, firstHeader, INFERNAL_TIER, otherBuild, playedIn, redraftStart, waypointStart } from '../tools/replay/start.ts';
import { SIEGE_PACE } from '../src/game/siege/pace.ts';

const offers = [
  { tier: 1, act: 0, affixes: ['strong'] },
  { tier: 1, act: 1, affixes: ['fast'] },
  { tier: 1, act: 3, affixes: ['cold'] },
];
const save = { terror: { assassin: { open: 1, offers } } };
const batch = (n: number, act: number, from: number, count: number) => ({ n, act, from, count, turns: '', sum: 1 });

/** A tier run's job as the server keeps it: Act I's log with no tick, then the offer's act. */
function tierJob(act: number) {
  return {
    kind: 'terror',
    difficulty: 'hell',
    tier: 1,
    cls: 'assassin',
    acts: [
      { n: 1, header: { act: 0 } },
      { n: 2, header: { act } },
    ],
    batches: [batch(1, 1, 0, 0), batch(2, 2, 0, 75), batch(3, 2, 75, 150)],
  } as unknown as Parameters<typeof waypointStart>[0];
}

describe("a replay's start", () => {
  it("takes a Terror offer by the act the run's first tick played in, not Act I its start laid first", () => {
    expect(playedIn(tierJob(1))).toBe(1);
    expect(waypointStart(tierJob(1), save)).toEqual({ kind: 'terror', offer: 1 });
    expect(waypointStart(tierJob(3), save)).toEqual({ kind: 'terror', offer: 2 });
    expect(waypointStart(tierJob(0), save)).toEqual({ kind: 'terror', offer: 0 });
  });

  it("takes the offer the run's header names (HOR-7755): the Moo Moo Farm from Wirt's Leg, in Act I as an Act I offer is", () => {
    // Wirt's Leg turns her last offer into the farm (terror.ts farmOffer, farmOf: Act I) as the waypoint shows it; the
    // save still holds it as the offer it was, and offer 0 is in Act I too, so the act alone named the wrong one: her
    // honest farm run replayed as offer 0's Act I and was refused at its first tick.
    const job = tierJob(0);
    (job.acts[1].header as Record<string, unknown>).online = { run: 'r0000000000000000', kind: 'terror', actSeed: 1, tier: 1, offer: 2 };
    expect(waypointStart(job, save)).toEqual({ kind: 'terror', offer: 2 });
    // A log from before the header named it: by its act, as before.
    expect(waypointStart(tierJob(0), save)).toEqual({ kind: 'terror', offer: 0 });
  });

  it('keeps the other starts as their tickets say', () => {
    const job = { ...tierJob(0), kind: 'run', difficulty: 'nightmare' };
    expect(waypointStart(job, save)).toEqual({ kind: 'new', difficulty: 'nightmare' });
    expect(waypointStart({ ...job, kind: 'continue' }, save)).toEqual({ kind: 'continue' });
    expect(waypointStart({ ...job, kind: 'replay', tier: 7 }, save)).toEqual({ kind: 'replay', tier: 7 });
    // The Siege's (HOR-8155): its ticket's tier 1, The Infernal Siege's 300 (the pace's own number).
    expect(INFERNAL_TIER).toBe(SIEGE_PACE.infernalTier);
    expect(waypointStart({ ...job, kind: 'siege', tier: 1 }, save)).toEqual({ kind: 'siege', infernal: false });
    expect(waypointStart({ ...job, kind: 'siege', tier: 300 }, save)).toEqual({ kind: 'siege', infernal: true });
  });

  it('reads the last act logged where no tick was played', () => {
    expect(playedIn({ ...tierJob(1), batches: [batch(1, 1, 0, 0)] } as Parameters<typeof playedIn>[0])).toBe(1);
  });
});

describe("a replay's page", () => {
  it("is made from the first act that has a header: a CONTINUE's Act I, which its reset lays first, has none", () => {
    // An online CONTINUE logs from the act the saved run's portal takes it into, its Act I before it unlogged and unplayed.
    const job = { acts: [{ n: 1, header: null }, { n: 2, header: { act: 1, field: 'whole' } }], batches: [batch(1, 1, 0, 0), batch(2, 2, 0, 90)] } as unknown as Parameters<typeof firstHeader>[0];
    expect(firstHeader(job)).toEqual({ act: 1, field: 'whole' });
  });

  it('has none where an act that played ticks sent none', () => {
    const job = { acts: [{ n: 1, header: null }, { n: 2, header: { act: 1 } }], batches: [batch(1, 1, 0, 30), batch(2, 2, 30, 90)] } as unknown as Parameters<typeof firstHeader>[0];
    expect(firstHeader(job)).toBeNull();
  });
});

// HOR-7802: staging's replays moved to a newer simulation (HOR-7724's checksum) while players' pages still played
// 2eba1a135, and every honest Terror run of theirs replayed there parted at its first checkpoint and was refused. A run
// is judged only by its own build's simulation; from another's it's unplayable, held "being checked", never refused.
describe("a run from another build's page", () => {
  const job = (build: unknown) => ({ acts: [{ n: 1, header: { act: 0, build } }, { n: 2, header: { act: 2, build } }], batches: [batch(1, 1, 0, 0), batch(2, 2, 0, 861)] }) as unknown as Parameters<typeof otherBuild>[0];

  it('reads the commit a page build label names', () => {
    expect(commitOf('preview batch/next ·2eba1a135')).toBe('2eba1a135');
    expect(commitOf('20261112.1 ·1867e3481+')).toBe('1867e3481');
    expect(commitOf('dev')).toBeNull();
    expect(commitOf(undefined)).toBeNull();
  });

  it("is said unplayable where the run's build isn't the simulation's, and played where it is or either is unknown", () => {
    expect(otherBuild(job('preview batch/next ·2eba1a135'), '1867e3481')).toBe('the run was played on build 2eba1a135, and this replay plays 1867e3481');
    expect(otherBuild(job('preview batch/next ·2eba1a135'), '2eba1a135')).toBeNull();
    // A longer or shorter hash of the same commit is the same build.
    expect(otherBuild(job('preview batch/next ·2eba1a1'), '2eba1a135')).toBeNull();
    expect(otherBuild(job('dev'), '1867e3481')).toBeNull();
    expect(otherBuild(job('preview batch/next ·2eba1a135'), null)).toBeNull();
    // Staging's served name for its one simulation too.
    expect(otherBuild({ ...job('preview batch/next ·2eba1a135'), build: 'dev.0123456789ab' }, '1867e3481')).not.toBeNull();
  });

  it("is judged as any run on a release's simulation: there another build in its header is the page's own claim, never a way past a refusal", () => {
    expect(otherBuild({ ...job('20261112.1 ·2eba1a135'), build: '20261112.1' }, '1867e3481')).toBeNull();
  });

  it("knows its own simulation's commit: a build's simulation carries it, as a page's label names it", () => {
    // In Node of its own (bundle.ts reads the checkout as the deploy does).
    const script = "import { commitHere, makeBuild } from './tools/replay/bundle.ts'; const b = makeBuild('dev'); console.log(JSON.stringify({ stamp: JSON.parse(Buffer.from(b.files['tools/replay/sim.json'], 'base64').toString('utf8')), here: commitHere() }));";
    const { stamp, here } = JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', script], { encoding: 'utf8' }).trim().split('\n').at(-1)!);
    expect(here).toMatch(/^[0-9a-f]{7,40}$/);
    expect(stamp).toEqual({ commit: here });
  });
});

// HOR-8148: a start that still owes Akara's re-draft. Death's PLAY AGAIN starts a run with no re-draft (Game.ts
// playAgain: startRun, and a re-draft needs the camp), so its replay starts as the page did; a re-draft taken after the
// ticket is among the run's kept save actions, played as logged since HOR-9367 (tests/replayRedraft.test.ts).
// A player's run: PLAY AGAIN on Hell, 113 picks owed, sells and moves its only actions; said
// unplayable, it agreed started as the page.
describe('a start that owes a re-draft (HOR-8148)', () => {
  const key = (action: Record<string, unknown>) => ({ key: JSON.stringify(action), seed: 1, stamp: 1 });
  const playAgain = [key({ cls: 'sorceress', item: 'jfbe4udxmwk96vru', kind: 'sell' }), key({ cls: 'sorceress', from: { grid: 'inventory', x: 6, y: 1 }, item: '8tyf9zh2mwk95911', kind: 'pickUp' }), key({ cell: { x: 8, y: 1 }, cls: 'sorceress', grid: 'inventory', kind: 'putDown' })];

  it("PLAY AGAIN's new run, no re-draft among its actions: started as the page started it", () => {
    expect(redraftStart('new', playAgain)).toBe('asThePage');
    expect(redraftStart('new', [])).toBe('asThePage');
    expect(redraftStart('new', undefined)).toBe('asThePage');
  });

  it("a re-draft at the start, its steps the run's first actions, is played as logged (HOR-9367)", () => {
    const open = (onRun: boolean) => key({ bound: 'hell', cls: 'sorceress', kind: 'redraftOpen', onRun });
    // A waypoint start's opens her bank (onRun false), a CONTINUE's her saved run (onRun true).
    for (const kind of ['new', 'terror', 'replay']) expect(redraftStart(kind, [open(false), ...playAgain], 'sorceress')).toBe('asLogged');
    expect(redraftStart('continue', [open(true), ...playAgain], 'sorceress')).toBe('asLogged');
    // Taken up from a hand the server held (no redraftOpen sent), opened so.
    const pick = key({ cls: 'sorceress', index: 0, kind: 'redraftPick' });
    expect(redraftStart('new', [pick], 'sorceress', { onRun: false })).toBe('asLogged');
    expect(redraftStart('new', [pick], 'sorceress', null)).toBe('unplayable');
    // A new run's held one opened on her saved run (Akara's, mid-run) is no start's; a CONTINUE's or a Terror's start takes up any.
    expect(redraftStart('new', [pick], 'sorceress', { onRun: true })).toBe('unplayable');
    for (const kind of ['continue', 'terror']) expect(redraftStart(kind, [pick], 'sorceress', { onRun: true })).toBe('asLogged');
    // An action it can't read is taken for one.
    expect(redraftStart('new', [{ key: '{not json' }])).toBe('unplayable');
  });

  it("PLAY AGAIN's new run that re-drafts her later (Akara's, a Token's, mid-run) starts as the page did: those it presses", () => {
    // A start's open (her bank, onRun false) behind another action is never taken for PLAY AGAIN's: unplayable.
    expect(redraftStart('new', [...playAgain, key({ bound: 'hell', cls: 'sorceress', kind: 'redraftOpen', onRun: false })], 'sorceress')).toBe('unplayable');
    // After other actions, or first but opening her saved run (onRun) as Akara's and a Token's do: no start's.
    for (const steps of [[...playAgain, key({ bound: null, cls: 'sorceress', kind: 'redraftOpen', onRun: true })], [key({ bound: null, cls: 'sorceress', kind: 'redraftOpen', onRun: true }), ...playAgain]]) {
      expect(redraftStart('new', steps, 'sorceress')).toBe('asThePage');
    }
    // One whose first step isn't an open (a hand held from before) no replay can press: unplayable, as before.
    for (const kind of ['redraftPick', 'redraftReroll', 'redraftSkip', 'redraftBanish', 'redraftDone']) expect(redraftStart('new', [...playAgain, key({ cls: 'sorceress', kind })], 'sorceress')).toBe('unplayable');
  });

  it('a start PLAY AGAIN never makes (CONTINUE, a Terror offer, a tier replay) stays unplayable', () => {
    for (const kind of ['continue', 'terror', 'replay']) expect(redraftStart(kind, playAgain)).toBe('unplayable');
  });
});
