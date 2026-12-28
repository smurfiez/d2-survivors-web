// Where the harness's runs came from (HOR-1145, tools/harness/provenance.ts): matrix.ts keeps a run already written only
// when it was played on this source, the pacing check names the commits each arm's runs were played on and leaves out
// runs that missed their checkpoint, the baseline says how old and how far behind it is, and the paired batch gate sets
// the batch's runs against its merge base's on the same heroes.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, test } from 'vitest';
import { checkpointName, findCheckpoint, type CheckpointKey } from '../tools/harness/checkpoints.ts';
import { baselineWarnings, fromActOf, pairArm, pairedTable, provenance, provenanceWarnings, reuseOf, signTest, STALE_MERGES, type Invocation } from '../tools/harness/provenance.ts';
import type { RunRecord } from '../tools/harness/summary.ts';

const HEAD = { commit: '537db5a9', hero: 'h-now', world: 'w-now' };

function record(id: string, o: Partial<RunRecord> = {}): RunRecord {
  return { id, cls: 'sorceress', build: 'smart', mode: 'kite', difficulty: 'normal', run: 1, minutes: 150, realSeconds: 1, error: null, end: { reason: 'victory', act: 15, time: 9000, level: 80, kills: 1 }, probe: { acts: [], deaths: [], levels: [] }, ...o };
}

describe('matrix.ts keeps a run already written only when it was played on this source', () => {
  const never = () => false;
  test('a run played on this commit and source is kept', () => {
    expect(reuseOf(record('a', { source: HEAD }), HEAD, never)).toEqual({ keep: true });
  });
  test('one written before the stamp, or on other code, is played again: the 19 Oct case', () => {
    // pace-main's runs, played on 105c3f7 (18 Oct) and kept by a re-run on 537db5a9 that played none.
    expect(reuseOf(record('a'), HEAD, never)).toEqual({ keep: false, why: 'no source stamp (written before HOR-1145)' });
    expect(reuseOf(record('a', { source: { commit: '105c3f7', hero: 'h-old', world: 'w-now' } }), HEAD, () => true).keep).toBe(false);
    expect(reuseOf(record('a', { source: { commit: '105c3f7', hero: 'h-now', world: 'w-old' } }), HEAD, () => true).keep).toBe(false);
    // The same hashes on another commit: kept only when nothing that plays a run changed between them.
    const docs = record('a', { source: { ...HEAD, commit: '1387359d' } });
    expect(reuseOf(docs, HEAD, never)).toEqual({ keep: false, why: 'played on 1387359d: the code changed since' });
    expect(reuseOf(docs, HEAD, (c) => c === '1387359d')).toEqual({ keep: true, note: 'played on 1387359d, no code change since' });
  });
  test('an errored run, an unreadable one and one that had no checkpoint are played again', () => {
    expect(reuseOf(record('a', { source: HEAD, error: 'stuck' }), HEAD, never)).toEqual({ keep: false, why: 'errored' });
    expect(reuseOf(null, HEAD, never).keep).toBe(false);
    expect(reuseOf(record('a', { source: HEAD, missingCheckpoint: 5 }), HEAD, never).keep).toBe(false);
  });
});

describe("the pacing check's arms say where their runs came from", () => {
  const stamped = (commit: string) => ({ commit, hero: commit === HEAD.commit ? HEAD.hero : 'h-old', world: HEAD.world, playedAt: '2026-10-19T20:00:00.000Z' });
  test('a continued run that missed its Act V checkpoint is left out, whichever way it was marked', () => {
    const wanted = fromActOf(['--difficulties', 'normal', '--from-act', '5', '--continue', '2']);
    expect(wanted).toBe(5);
    expect(fromActOf(['--difficulties', 'normal'])).toBe(1);
    const runs = [
      record('kept', { fromAct: 5, source: stamped(HEAD.commit) }),
      // Marked by matrix.ts since HOR-1145.
      record('marked', { fromAct: 1, missingCheckpoint: 5, source: stamped(HEAD.commit), end: { reason: 'died', act: 4, time: 1500, level: 30, kills: 1 } }),
      // An older record: a full run from Act I that died in Normal, counted as a continued run that lived.
      record('old', { fromAct: 1, end: { reason: 'died', act: 3, time: 900, level: 25, kills: 1 } }),
    ];
    const p = provenance(runs, [], wanted);
    expect(p.runs.map((r) => r.id)).toEqual(['kept']);
    expect(p.missed).toBe(2);
    expect(provenanceWarnings('continued', p, HEAD, wanted)[0]).toMatch(/2 runs had no Act 5 checkpoint/);
    // A full-run arm keeps them all.
    expect(provenance(runs, [], 1).missed).toBe(0);
  });

  test('only invocations that played runs are named, and runs on other code than HEAD are warned of', () => {
    const invocations: Invocation[] = [
      { commit: '105c3f7', played: 14, finished: '2026-10-18T14:43:00.000Z' },
      // The 19 Oct re-run that played nothing.
      { commit: '537db5a9', played: 0, finished: '2026-10-19T20:00:00.000Z' },
    ];
    const runs = Array.from({ length: 14 }, (_, i) => record(`r${i}`, { fromAct: 5, source: stamped('105c3f7') }));
    const p = provenance(runs, invocations, 5);
    expect(p.playedOn).toEqual(['105c3f7']);
    expect(p.sources).toEqual([{ commit: '105c3f7', hero: 'h-old', world: HEAD.world, dirty: false, runs: 14, playedAt: '2026-10-19T20:00:00.000Z' }]);
    const warnings = provenanceWarnings('continued', p, HEAD, 5);
    expect(warnings).toEqual(['continued: 14 runs played on `105c3f7`, not on HEAD `537db5a9`: other code']);
    // A baseline's runs aren't HEAD's by design: only what's wrong within it.
    expect(provenanceWarnings("Main's continued", p, null, 5)).toEqual([]);
  });

  test("an arm whose runs mix commits, or carry no stamp, says so; one on HEAD's source says nothing", () => {
    const mixed = provenance([record('a', { source: stamped(HEAD.commit) }), record('b', { source: stamped('105c3f7') }), record('c')], [{ commit: '105c3f7' }], 1);
    expect(mixed.unstamped).toBe(1);
    const w = provenanceWarnings('fresh', mixed, HEAD, 1);
    expect(w[0]).toBe('fresh: its runs mix commits: `537db5a9` (1), `105c3f7` (1), unstamped (1)');
    expect(w.some((x) => /1 runs carry no source stamp.*names `105c3f7`/.test(x))).toBe(true);
    expect(provenanceWarnings('fresh', provenance([record('a', { source: stamped(HEAD.commit) })], [], 1), HEAD, 1)).toEqual([]);
    // The same game source on another commit (a doc-only commit since) is said, softly.
    const same = provenance([record('a', { source: { ...HEAD, commit: '1387359d' } })], [], 1);
    expect(provenanceWarnings('fresh', same, HEAD, 1)[0]).toMatch(/the same game source/);
  });
});

describe("the baseline's commit and age", () => {
  test(`warns when it isn't an ancestor of HEAD, or is ${STALE_MERGES} or more game merges behind`, () => {
    const fresh = baselineWarnings({ commit: '537db5a9', playedAt: '2026-10-19T20:00:00Z', ageHours: 3, ancestor: true, merges: 2 });
    expect(fresh.warnings).toEqual([]);
    expect(fresh.line).toBe('played on `537db5a9` (2026-10-19 20:00 UTC), 3 hours old, 2 game or harness merges behind HEAD');
    // targets.ts BASELINE on 19 Oct: 3b4b4f1, 120 game merges behind.
    const old = baselineWarnings({ commit: '3b4b4f1', playedAt: '2026-10-17T10:00:00Z', ageHours: 60, ancestor: true, merges: 120 });
    expect(old.line).toMatch(/2.5 days old, 120 game or harness merges behind HEAD/);
    expect(old.warnings[0]).toMatch(/predates 120 first-parent merges/);
    // A batch's own baseline, its merge base with main (the paired gate's step 3), is behind it by design.
    const gate = baselineWarnings({ commit: '537db5a9', playedAt: '2026-10-20T09:00:00Z', ageHours: 2, ancestor: true, merges: 40, mergeBase: true });
    expect(gate.warnings).toEqual([]);
    expect(gate.line).toMatch(/`537db5a9` \(the merge base with main\)/);
    expect(baselineWarnings({ commit: 'abc1234', playedAt: null, ageHours: null, ancestor: false, merges: null }).warnings[0]).toMatch(/isn't an ancestor of HEAD/);
    expect(baselineWarnings({ commit: null, playedAt: null, ageHours: null, ancestor: null, merges: null }).warnings[0]).toMatch(/can't be told/);
  });
});

describe('the paired batch gate', () => {
  test('the sign test', () => {
    expect(signTest(0, 0)).toBe(1);
    expect(signTest(3, 3)).toBe(1);
    expect(signTest(6, 0)).toBeCloseTo(0.03125);
    expect(signTest(1, 5)).toBeCloseTo(0.21875);
  });

  test('pairs runs by id on the same hero, and judges the difference run by run', () => {
    // Run act 6 (Nightmare's Act I) P/T read off a stand-in measure: each run's `minutes` field.
    const pt = (r: RunRecord, act: number) => (act === 6 ? r.minutes : NaN);
    const died = (r: RunRecord) => r.end?.reason === 'died';
    const restore = (run: number) => ({ file: `/x/cp/2db46b8d/sorceress-smart+equip-kite-normal-act5-run${run}.json`, commit: '2db46b8d', notes: [], diff: [], left: {} });
    const base = Array.from({ length: 8 }, (_, i) => record(`r${i}`, { minutes: 1, restore: restore(i) }));
    const batch = Array.from({ length: 8 }, (_, i) => record(`r${i}`, { minutes: 0.5, restore: restore(i), ...(i < 2 && { end: { reason: 'died', act: 7, time: 3000, level: 70, kills: 1 } }) }));
    // One more on the batch's side with no partner, and one from another hero.
    batch.push(record('lonely', { minutes: 2 }));
    base.push(record('other', { minutes: 1, restore: restore(1) }));
    batch.push(record('other', { minutes: 2, restore: restore(2) }));
    const p = pairArm('continued', base, batch, died, pt, [6, 7]);
    expect(p.pairs).toBe(8);
    expect(p.unpaired).toBe(1);
    expect(p.otherHero).toBe(1);
    expect(p.deaths).toEqual({ base: 0, batch: 2, onlyBase: 0, onlyBatch: 2, p: 0.5 });
    expect(p.acts).toEqual([{ act: 6, pairs: 8, ratio: 0.5, lower: 8, higher: 0, p: signTest(0, 8) }]);
    expect(p.all?.ratio).toBe(0.5);
    // Halved in 8 of 8 pairs: past noise.
    expect(p.moves).toBe(true);
    const md = pairedTable([p]);
    expect(md).toMatch(/\| continued \| 8 \(1 unpaired, 1 from another hero\) \| 0 → 2 \(0 \/ 2, p 0\.50\) \| ×0\.50 \(8 \/ 0, p 0\.008\) \| NM I ×0\.50 \(\*\*p 0\.008\*\*\) \| - \| \*\*MOVES\*\* \|/);
    // The same code on the same heroes: within noise.
    const same = pairArm('continued', base, base, died, pt, [6]);
    expect(same.moves).toBe(false);
  });

  test("an AFK arm's time to death, never counting as later than any", () => {
    const restore = { file: 'a/run1.json', commit: 'c', notes: [], diff: [], left: {} };
    const base = [1, 2, 3, 4, 5, 6].map((i) => record(`r${i}`, { restore }));
    const batch = [1, 2, 3, 4, 5, 6].map((i) => record(`r${i}`, { restore }));
    const t = new Map([...base.map((r, i) => [r, i < 3 ? Infinity : 200] as const), ...batch.map((r) => [r, 60] as const)]);
    const p = pairArm('afk-hell', base, batch, () => false, () => NaN, [11], (r) => t.get(r)!);
    expect(p.afk).toEqual({ pairs: 6, base: Infinity, batch: 60, sooner: 6, later: 0, p: signTest(6, 0) });
    expect(p.moves).toBe(true);
    expect(pairedTable([p])).toMatch(/\| never → 60 s \(sooner 6 \/ later 0, p 0\.031\)/);
  });
});

describe("checkpoints from one commit's folder (the paired gate's heroes)", () => {
  const dir = mkdtempSync(join(tmpdir(), 'hor1145-'));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  const key: CheckpointKey = { cls: 'sorceress', build: 'smart+equip', mode: 'kite', difficulty: 'normal', act: 5, run: 2 };
  const write = (commit: string, run: number) => {
    mkdirSync(join(dir, commit), { recursive: true });
    const file = join(dir, commit, checkpointName({ ...key, run }));
    writeFileSync(file, JSON.stringify({ meta: { ...key, run, commit, hero: 'h', world: 'w', savedAt: '', from: '' }, checkpoint: { act: 5 } }));
    return file;
  };
  test("a root that is a commit's folder pins every run to that commit's heroes", () => {
    const base = write('2db46b8d', 2);
    const newer = write('537db5a9', 2);
    // The checkpoints' root: this commit's own folder first.
    expect(findCheckpoint([dir], key, { commit: '537db5a9', hero: 'h', world: 'w' })!.file).toBe(newer);
    // Its merge base's folder alone, as the paired gate gives it.
    const pinned = findCheckpoint([join(dir, '2db46b8d')], key, { commit: '537db5a9', hero: 'h', world: 'w' })!;
    expect(pinned.file).toBe(base);
    expect(pinned.data.meta.commit).toBe('2db46b8d');
  });
});
