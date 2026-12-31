// HOR-1897: the desktop app's extractor died in native code (exit code 3221225477, 0xC0000005, and others: five
// reports) with no JavaScript error, and the report said only the exit code. The worker now posts each file a step
// reads (lanes.ts watchReads, through the lanes and the in-order run), and the app's report on such an exit names the
// code in Windows' words, the file each running step was reading last, and the worker's last stderr lines.
//
// Those reports named the cause: a lane, or a PNG worker, ran out of memory with four lanes at once on 8 GB PCs. So
// lanes start only as many as the memory available has room for; a thread that dies anyway leaves the steps it hadn't
// finished to run in order (extract-all.ts); and a process that dies starts again once, on those steps alone.
import { describe, expect, test } from 'vitest';
import { resumedStates, resumedTimings, resumePlan } from '../tools/extract/parts.ts';
import { adviceFor, extractorStopped, failureReport } from '../src/setup/failure.ts';
import type { Archives } from '../tools/archives.ts';
import { BASE_BYTES, LANE_BYTES, laneCount, watchReads } from '../tools/lanes.ts';
import type { StepState } from '../tools/schedule.ts';

/** The advice for a failure nothing tells more of. */
const GENERIC = 'Something went wrong while copying the game files.';

describe("an extractor that dies with no error (HOR-1897)", () => {
  test('the report says the code in words, the files the steps were on and its last stderr lines', () => {
    const stop = extractorStopped({
      code: 3221225477,
      at: { Monsters: 'data\\global\\monsters\\FC\\TR\\FCTRLITNUHTH.dcc', Gear: 'data\\global\\chars\\BA\\HD\\BAHDCAPA1HTH.dcc' },
      stderr: 'missing layer x\n\n#\n# Fatal error in , line 0\n# Check failed: something.\n',
      log: 'Monsters, Gear…\n',
    });
    expect(stop.message.split('\n')).toEqual([
      'The extractor stopped (exit code 3221225477, 0xC0000005: an access violation).',
      'Reading last: Monsters: data\\global\\monsters\\FC\\TR\\FCTRLITNUHTH.dcc; Gear: data\\global\\chars\\BA\\HD\\BAHDCAPA1HTH.dcc',
    ]);
    expect(stop.stack).toBe(['stderr:', 'missing layer x', '#', '# Fatal error in , line 0', '# Check failed: something.', 'log:', 'Monsters, Gear…'].join('\n'));
    // The advice is still the generic one, whatever its lines say; the report carries all of it.
    expect(adviceFor(stop).problem).toBe(GENERIC);
    const report = failureReport(stop, { lang: 'en', steps: [{ name: 'Monsters', weight: 1, state: 'running' }] });
    expect(report.context.diagnostics).toContain('FCTRLITNUHTH.dcc');
    expect(report.context.diagnostics).toContain('# Check failed: something.');
  });

  test('a stderr line that reads like a damaged MPQ never picks the advice', () => {
    const stop = extractorStopped({ code: 0, at: {}, stderr: 'data\\a.dt1 in d2data.mpq is damaged (error 1004): left out', log: '' });
    expect(stop.message).toBe('The extractor stopped (exit code 0).');
    expect(adviceFor(stop).problem).toBe(GENERIC);
  });

  test('one that ends as it starts, with no file read and no line written, says something stopped it (HOR-5474)', () => {
    // The Korean player's D2R setup: exit code 1, no step begun, nothing on stderr or in its log, twice.
    const stop = extractorStopped({ code: 1, at: {}, stderr: '', log: '' });
    const advice = adviceFor(stop);
    expect(advice.problem).toBe('The part of D2 Survivors that copies the game files was stopped as it started.');
    expect(advice.tips.join(' ')).toMatch(/antivirus.*d2s\.smurfiez\.com/);
    const report = failureReport(stop, { lang: 'ko', steps: [] });
    expect(report.context.diagnostics).toContain('advice shown: The part of D2 Survivors that copies the game files was stopped as it started.');
    // A crash's code alone says the same; one that had begun reading, or wrote a line, keeps the generic advice.
    expect(adviceFor(extractorStopped({ code: 3221225477, at: {}, stderr: '', log: '' })).problem).toBe(advice.problem);
    expect(adviceFor(extractorStopped({ code: 1, at: { Monsters: 'data\\global\\monsters\\a.dcc' }, stderr: '', log: '' })).problem).toBe(GENERIC);
    expect(adviceFor(extractorStopped({ code: 1, at: {}, stderr: '', log: 'Monsters…\n' })).problem).toBe(GENERIC);
  });

  test('other crash codes, and a plain exit', () => {
    expect(extractorStopped({ code: 2147483651, at: {}, stderr: '', log: '' }).message).toBe('The extractor stopped (exit code 2147483651, 0x80000003: a breakpoint, a fatal error in the runtime).');
    expect(extractorStopped({ code: 4294930435, at: {}, stderr: '', log: '' }).message).toBe('The extractor stopped (exit code 4294930435, 0xFFFF7003).');
    expect(extractorStopped({ code: 1, at: {}, stderr: '', log: '' })).toEqual({ message: 'The extractor stopped (exit code 1).' });
  });

  test('a step reading its archives says each file once, in a row, and nothing between steps', () => {
    const heard: string[] = [];
    let step = '';
    const archives: Archives = { read: (path) => new Uint8Array([path.length]), has: () => true, close() {} };
    const watched = watchReads(archives, () => step, (name, file) => heard.push(`${name} ${file}`));
    watched.read('a.dcc');
    step = 'Monsters';
    expect(watched.read('a.dcc')).toEqual(new Uint8Array([5]));
    watched.read('a.dcc');
    watched.read('b.dcc');
    step = '';
    watched.read('c.dcc');
    expect(heard).toEqual(['Monsters a.dcc', 'Monsters b.dcc']);
  });
});

const GB = 1024 ** 3;

describe('lanes, by the memory there is (HOR-1897)', () => {
  test('an 8 GB PC with 2.5 GB available runs two lanes, with less in order, and a roomy one four', () => {
    expect(laneCount(14, 8, 2.5 * GB)).toBe(2);
    expect(laneCount(14, 8, 1.8 * GB)).toBeLessThan(2);
    expect(laneCount(14, 8, 8 * GB)).toBe(4);
    // Never more than half the cores, nor than the steps.
    expect(laneCount(14, 4, 8 * GB)).toBe(2);
    expect(laneCount(2, 16, 64 * GB)).toBe(2);
    expect(laneCount(14, 8, 0)).toBe(0);
  });

  test("four lanes' room is what was measured for them, with some to spare", () => {
    // A D2R extraction peaked at 2.37 GB with four lanes, 1.77 GB with two, 1.01 GB in order (Electron, 29 Oct).
    expect(BASE_BYTES + 4 * LANE_BYTES).toBeGreaterThan(2.37 * GB);
    expect(BASE_BYTES + 2 * LANE_BYTES).toBeGreaterThan(1.77 * GB);
  });
});

describe('an extractor process that dies starts again once, on what it had left (HOR-1897)', () => {
  const state = (name: string, s: StepState['state'], seconds?: number): StepState => ({ name, weight: 1, state: s, ...(seconds !== undefined && { seconds }) });
  const died = [state('Units', 'done', 2), state('Monsters', 'running'), state('Gear', 'done', 19), state('Town', 'waiting')];

  test('on the steps not finished, over what it wrote; before any or after all, on every step it was asked for', () => {
    expect(resumePlan(died)).toEqual({ mode: 'parts', names: ['Monsters', 'Town'] });
    expect(resumePlan([])).toEqual({ mode: 'all' });
    expect(resumePlan([], ['Gear'])).toEqual({ mode: 'parts', names: ['Gear'] });
    expect(resumePlan([state('Units', 'running'), state('Gear', 'waiting')])).toEqual({ mode: 'all' });
  });

  test('its progress keeps the steps finished before, and its stamp their timings', () => {
    const heard = [state('Monsters', 'done', 60), state('Town', 'running')];
    expect(resumedStates(died, heard).map((s) => `${s.name} ${s.state}`)).toEqual(['Units done', 'Monsters done', 'Gear done', 'Town running']);
    expect(resumedStates([], heard)).toEqual(heard);
    expect(resumedTimings(died, [{ name: 'Monsters', seconds: 60 }, { name: 'Town', seconds: 2, leftOut: ['x.dcc'] }])).toEqual([
      { name: 'Units', seconds: 2 },
      { name: 'Gear', seconds: 19 },
      { name: 'Monsters', seconds: 60 },
      { name: 'Town', seconds: 2, leftOut: ['x.dcc'] },
    ]);
  });
});
