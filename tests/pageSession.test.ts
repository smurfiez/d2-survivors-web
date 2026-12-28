// The page's session on each online act's header (HOR-8849, src/game/online/pageSession.ts): seconds since the page
// loaded, the runs begun on it, the saves sync loaded again and the times it hid. On 1 Dec deep Terror players had whole
// sessions refused, each after a freshly loaded page, and no log said what the page went through before its run.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OnlineRun } from '../src/game/online/run.ts';
import { OnlineSync } from '../src/game/online/sync.ts';
import { actDiag, noteActBegan, noteActTick, noteRunBegan, noteSaveReloaded, pageSession, resetPageSession } from '../src/game/online/pageSession.ts';

describe("the page's session (HOR-8849)", () => {
  beforeEach(() => resetPageSession());
  afterEach(() => vi.restoreAllMocks());

  it('counts the runs begun and the saves reloaded, and says how long the page has been open; a read changes nothing', () => {
    vi.spyOn(performance, 'now').mockReturnValue(125_400);
    expect(pageSession()).toEqual({ up: 125, runs: 0, reloads: 0, hidden: 0 });
    noteRunBegan();
    noteRunBegan();
    noteSaveReloaded();
    expect(pageSession()).toEqual({ up: 125, runs: 2, reloads: 1, hidden: 0 });
    expect(pageSession()).toEqual(pageSession());
  });

  it("counts a run as OnlineRun.begin starts its batches, once, and a save as sync's reload loads it again", async () => {
    vi.useFakeTimers();
    try {
      const run = { timer: null, over: false, second() {}, mode: 'softcore', ticket: { run: 'r1' } };
      OnlineRun.prototype.begin.call(run as unknown as OnlineRun);
      // Begun already: not again.
      OnlineRun.prototype.begin.call(run as unknown as OnlineRun);
      expect(pageSession().runs).toBe(1);
      clearInterval(run.timer as unknown as number);
    } finally {
      vi.useRealTimers();
    }
    const replaced = vi.fn();
    const sync = { mode: 'softcore', redrafts: {}, queue: [], waiting: null, sending: null, loading: null, hooks: { trouble: vi.fn() }, replace: replaced, client: { load: async () => ({ status: 200, body: { save: {}, version: 7 } }) } };
    await OnlineSync.prototype.reload.call(sync as unknown as OnlineSync, 'differs');
    expect(replaced).toHaveBeenCalledOnce();
    expect(pageSession().reloads).toBe(1);
    // A load that failed loaded nothing again.
    const down = { ...sync, client: { load: async () => ({ status: 503, body: { error: 'down' } }) } };
    await OnlineSync.prototype.reload.call(down as unknown as OnlineSync, 'differs');
    expect(pageSession().reloads).toBe(1);
  });

  it('counts each time the page hides, as the browser says it', async () => {
    // A page of its own: the module listens as it loads, on the document it finds.
    vi.resetModules();
    const doc = Object.assign(new EventTarget(), { hidden: false });
    vi.stubGlobal('document', doc);
    try {
      const fresh = await import('../src/game/online/pageSession.ts');
      doc.hidden = true;
      doc.dispatchEvent(new Event('visibilitychange'));
      doc.hidden = false;
      doc.dispatchEvent(new Event('visibilitychange'));
      doc.hidden = true;
      doc.dispatchEvent(new Event('visibilitychange'));
      expect(fresh.pageSession().hidden).toBe(2);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

// HOR-8849's second look (2 Dec): refusals came in streaks a page's session long, and the lead suspect is her gear's
// timings, null on the page till gear.json and her class's manifest are in (gear.ts playTimings) where the replay has
// them from tick 0. Each batch's log carries the act as the page plays it (`diag`): read alone, it changes nothing.
const NONE = [0, 0, 0] as [number, number, number];

describe("the act as the page plays it, on each batch's log (HOR-8849)", () => {
  beforeEach(() => resetPageSession());
  afterEach(() => vi.restoreAllMocks());

  it("says her timings at the act's first tick, the tick they changed at, the catch-up ticks and the page's loads", () => {
    vi.spyOn(performance, 'now').mockReturnValue(734_600);
    noteRunBegan();
    // Before the act's first tick: nothing known of it.
    expect(actDiag({ gear: NONE, cls: NONE })).toEqual({ ticks: 0, timed: null, flip: null, catchUp: 0, gear: NONE, cls: NONE, up: 735, runs: 1 });
    noteActBegan();
    // Ticks 0-2 on null timings (a frame of three: two catch-up), then real from tick 3 on, and once changed, kept.
    noteActTick(0, false, false);
    noteActTick(1, false, true);
    noteActTick(2, false, true);
    noteActTick(3, true, false);
    noteActTick(4, false, false);
    noteActTick(5, true, false);
    const loads = { gear: [2, 1, 0] as [number, number, number], cls: [1, 0, 1] as [number, number, number] };
    const diag = actDiag(loads);
    expect(diag).toEqual({ ticks: 6, timed: false, flip: 3, catchUp: 2, gear: [2, 1, 0], cls: [1, 0, 1], up: 735, runs: 1 });
    // Well formed for the server's log: plain JSON, short, read alone.
    expect(JSON.parse(JSON.stringify(diag))).toEqual(diag);
    expect(JSON.stringify(diag).length).toBeLessThan(160);
    expect(actDiag(loads)).toEqual(diag);
    // The next act starts afresh; the page's own counts carry on.
    noteActBegan();
    noteActTick(0, true, false);
    expect(actDiag(loads)).toMatchObject({ ticks: 1, timed: true, flip: null, catchUp: 0, runs: 1 });
  });

  it("fits beside the header and the LOOT FILTER's decisions in a batch's log (run.ts withKept)", async () => {
    const { withKept } = await import('../src/game/online/run.ts');
    const header = { act: 1, start: { kind: 'run' } };
    const diag = actDiag({ gear: [1, 0, 0], cls: [1, 0, 0] });
    const { log } = withKept({ header, diag }, [[10, 'id', 'Beast', null, 'pick']]);
    expect(log).toEqual({ header, diag, kept: [[10, 'id', 'Beast', null, 'pick']] });
  });
});

describe("gear.ts counts this page's loads of the manifests, and says when her timings are in (HOR-8849)", () => {
  afterEach(() => vi.unstubAllGlobals());
  const GEAR = { classes: ['sorceress'], palette: Buffer.alloc(768).toString('base64'), colors: [], colorMaps: {}, items: {}, uniques: {}, affixes: {} };
  const CLASS_GEAR = { token: 'SO', loadouts: [], anims: {}, sheets: {} };
  const flush = () => new Promise((done) => setTimeout(done, 0));
  async function freshGear(answer: (url: string) => Promise<Response>) {
    vi.resetModules();
    vi.stubGlobal('fetch', (url: unknown) => answer(String(url)));
    return import('../src/game/classes/gear.ts');
  }

  it('in: one ask each, and her timings real once both came', async () => {
    const gear = await freshGear(async (url) => new Response(JSON.stringify(url.includes('gear/sorceress') ? CLASS_GEAR : GEAR)));
    expect(gear.timingsIn('sorceress')).toBe(false);
    expect(gear.gearLoadsOf('sorceress')).toEqual({ gear: NONE, cls: NONE });
    gear.holdsPlay(true, 'sorceress');
    for (let i = 0; i < 10 && !gear.timingsIn('sorceress'); i++) await flush();
    expect(gear.timingsIn('sorceress')).toBe(true);
    expect(gear.gearLoadsOf('sorceress')).toEqual({ gear: [1, 0, 0], cls: [1, 0, 0] });
  });

  it("a 404 is a null kept for the page: settled, her timings null, never asked again", async () => {
    const gear = await freshGear(async (url) => (url.includes('gear/sorceress') ? new Response('', { status: 404 }) : new Response(JSON.stringify(GEAR))));
    gear.holdsPlay(true, 'sorceress');
    for (let i = 0; i < 10 && gear.holdsPlay(true, 'sorceress'); i++) await flush();
    expect(gear.holdsPlay(true, 'sorceress')).toBe(false);
    expect(gear.timingsIn('sorceress')).toBe(false);
    expect(await gear.hasGear('sorceress')).toBe(false);
    expect(gear.gearLoadsOf('sorceress')).toEqual({ gear: [1, 0, 0], cls: [1, 0, 1] });
  });

  it('a load that failed is counted, settles the run, and the next ask is a retry that can bring her timings in mid-run', async () => {
    let down = true;
    const gear = await freshGear(async (url) => {
      if (down && url.includes('gear/sorceress')) return new Response('', { status: 503 });
      return new Response(JSON.stringify(url.includes('gear/sorceress') ? CLASS_GEAR : GEAR));
    });
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    try {
      gear.holdsPlay(true, 'sorceress');
      await vi.advanceTimersByTimeAsync(120_000);
    } finally {
      vi.useRealTimers();
    }
    expect(gear.holdsPlay(true, 'sorceress')).toBe(false);
    expect(gear.timingsIn('sorceress')).toBe(false);
    expect(gear.gearLoadsOf('sorceress')).toEqual({ gear: [1, 0, 0], cls: [1, 1, 0] });
    // A new look asks again: the retry comes in, and her timings with it.
    down = false;
    expect(await gear.hasGear('sorceress')).toBe(true);
    expect(gear.timingsIn('sorceress')).toBe(true);
    expect(gear.gearLoadsOf('sorceress')).toEqual({ gear: [1, 0, 0], cls: [2, 1, 0] });
  });
});
