// The website's new-build check (HOR-2079, src/game/frontend/webBuild.ts): which answers mean another build is live,
// where the page is at rest, and that the line never shows in a run.
import { describe, expect, it } from 'vitest';
import { updateLine } from '../src/game/frontend/updateLine.ts';
import { asksForBuild, atRest, behindBalance, FRESH_MS, isNewBuild, onNewBuild, servedBalance, servedBuild } from '../src/game/frontend/webBuild.ts';

const body = (...names: string[]) => ({ contains: (name: string) => names.includes(name) });

describe("the site's build", () => {
  it('is read from build.json, and nothing else counts', () => {
    expect(servedBuild({ build: '20261021.3 ·09c0e861' })).toBe('20261021.3 ·09c0e861');
    expect(servedBuild({ build: '' })).toBeNull();
    expect(servedBuild({ build: 3 })).toBeNull();
    expect(servedBuild(null)).toBeNull();
    expect(servedBuild('<html>')).toBeNull();
  });

  it('is new when it differs from the page’s, a rollback’s older one too', () => {
    expect(isNewBuild('20261021.2 ·09c0e861', '20261021.3 ·a6cdb2e8')).toBe(true);
    expect(isNewBuild('20261021.3 ·a6cdb2e8', '20261021.2 ·09c0e861')).toBe(true);
    expect(isNewBuild('20261021.3 ·a6cdb2e8', '20261021.3 ·a6cdb2e8')).toBe(false);
    expect(isNewBuild('20261021.3 ·a6cdb2e8', null)).toBe(false);
    expect(isNewBuild('preview feature/x ·abc1234', 'preview feature/x ·def5678')).toBe(true);
  });

  it('is never asked for by a dev build', () => {
    expect(asksForBuild('dev')).toBe(false);
    expect(asksForBuild('dev ·a6cdb2e8+')).toBe(false);
    expect(isNewBuild('dev ·a6cdb2e8', '20261021.3 ·a6cdb2e8')).toBe(false);
    expect(asksForBuild('20261021.3 ·a6cdb2e8')).toBe(true);
  });
});

describe('where a reload loses nothing', () => {
  it('is the menus, the campfire and the camp', () => {
    expect(atRest(body('frontend-open'))).toBe(true);
    expect(atRest(body('no-run'))).toBe(true);
    expect(atRest(body('in-camp'))).toBe(true);
  });

  it('is never a run, nor the pause menu over one', () => {
    expect(atRest(body())).toBe(false);
    expect(atRest(body('frontend-open', 'frontend-over-run'))).toBe(false);
  });
});

describe('a page that finds another build live', () => {
  it('reloads by itself only just opened, at rest, and once', () => {
    expect(onNewBuild({ uptime: 2000, rest: true, tried: false })).toBe('reload');
    expect(onNewBuild({ uptime: 2000, rest: true, tried: true })).toBe('offer');
    expect(onNewBuild({ uptime: 2000, rest: false, tried: false })).toBe('offer');
    expect(onNewBuild({ uptime: FRESH_MS, rest: true, tried: false })).toBe('offer');
  });

  it('on the beta (HOR-8106) reloads by itself at rest whenever a new build is out, once per build; never in a run; live only offers', () => {
    const hours = 6 * 3600_000;
    expect(onNewBuild({ uptime: hours, rest: atRest(body('in-camp')), tried: false, beta: true })).toBe('reload');
    expect(onNewBuild({ uptime: hours, rest: atRest(body('frontend-open')), tried: false, beta: true })).toBe('reload');
    // In a run, or the pause menu over one: never.
    expect(onNewBuild({ uptime: hours, rest: atRest(body()), tried: false, beta: true })).toBe('offer');
    expect(onNewBuild({ uptime: hours, rest: atRest(body('frontend-open', 'frontend-over-run')), tried: false, beta: true })).toBe('offer');
    // Once per build: reloaded for it already, the line alone.
    expect(onNewBuild({ uptime: hours, rest: true, tried: true, beta: true })).toBe('offer');
    // Live (and the candidate): only the click reloads a page past its first seconds.
    expect(onNewBuild({ uptime: hours, rest: true, tried: false })).toBe('offer');
    expect(onNewBuild({ uptime: hours, rest: true, tried: false, beta: false })).toBe('offer');
  });

  it('shows the line on the menus and in the camp, never in a run', () => {
    const status = { kind: 'reload', build: '20261021.3 ·a6cdb2e8', at: 0 } as const;
    expect(updateLine(status, false, 0)).toEqual({ text: 'A new build is ready: click to reload', color: 'gold', restart: true, alpha: 1 });
    // The camp shows the run's HUD, but is at rest.
    expect(updateLine(status, true, 0, atRest(body('in-camp')))?.restart).toBe(true);
    expect(updateLine(status, true, 0, atRest(body()))).toBeNull();
    expect(updateLine(status, true, 0)).toBeNull();
    expect(updateLine(status, true, 0, atRest(body('frontend-open', 'frontend-over-run')))).toBeNull();
  });
});

// HOR-3851: build.json names the latest balance release, and a tab on an older build says its Terror runs stop counting.
describe('a balance release', () => {
  it('build.json names it, a build id alone', () => {
    expect(servedBalance({ build: '20261027.2 ·e934673d', balance: '20261027.1' })).toBe('20261027.1');
    expect(servedBalance({ build: '20261027.2 ·e934673d' })).toBeNull();
    expect(servedBalance({ balance: 'soon' })).toBeNull();
  });

  it('a page is behind it while its build is older', () => {
    expect(behindBalance('20261026.1 ·24b2f796', '20261027.1')).toBe(true);
    expect(behindBalance('20261026.12 ·24b2f796', '20261027.1')).toBe(true);
    expect(behindBalance('20261027.1 ·8322ee5a', '20261027.1')).toBe(false);
    expect(behindBalance('20261027.2 ·e934673d', '20261027.1')).toBe(false);
    expect(behindBalance('20261027.1 ·8322ee5a', '20261027.10')).toBe(true);
    expect(behindBalance('dev ·abc', '20261027.1')).toBe(false);
    expect(behindBalance('20261026.1 ·24b2f796', null)).toBe(false);
  });

  it('the line says the Terror runs stop counting, at rest only', () => {
    const stale = { kind: 'reload', build: '20261027.2 ·e934673d', at: 0, stale: true } as const;
    expect(updateLine(stale, false, 0, true)?.text).toBe('Balance changed: click to reload, or your Terror runs stop counting');
    expect(updateLine(stale, false, 0, true, true)?.text).toBe('Balance changed: tap to reload, or your Terror runs stop counting');
    expect(updateLine(stale, true, 0, false)).toBeNull();
  });
});
