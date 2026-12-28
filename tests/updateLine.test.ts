// The desktop app's update line in the corner (HOR-396, src/game/frontend/updateLine.ts): what it says for each of the
// updater's states, on the menus and in a run.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FADE_MS, UP_TO_DATE_MS, updateLine } from '../src/game/frontend/updateLine.ts';
import { forVersion } from '../tools/version.ts';

describe("the installed build's blockmap, for a differential download", () => {
  it('is named by its build number, as the packages are', () => {
    const path = '/download/D2-Survivors-20261016.20-mac-arm64.zip.blockmap';
    expect(forVersion(path, '2026.1016.20', '2026.1016.11')).toBe('/download/D2-Survivors-20261016.11-mac-arm64.zip.blockmap');
    expect(forVersion('/download/D2-Survivors-20261017.1-win-x64-setup.exe.blockmap', '2026.1017.1', '2026.1016.11')).toBe(
      '/download/D2-Survivors-20261016.11-win-x64-setup.exe.blockmap',
    );
    // A path that doesn't name the build is left to electron-updater.
    expect(forVersion('/download/other.zip.blockmap', '2026.1016.20', '2026.1016.11')).toBeNull();
  });
});

const now = 1_000_000;

describe('the update line', () => {
  it('says nothing before the first check, or after a failed one', () => {
    expect(updateLine({ kind: 'idle' }, false, now)).toBeNull();
    expect(updateLine({ kind: 'error', at: now }, false, now)).toBeNull();
  });

  it('shows the check and the download on the menus', () => {
    expect(updateLine({ kind: 'checking', at: now }, false, now)).toMatchObject({ text: 'Checking for updates...', restart: false, alpha: 1 });
    expect(updateLine({ kind: 'downloading', percent: 0, at: now }, false, now)?.text).toBe('Downloading update 0%');
    expect(updateLine({ kind: 'downloading', percent: 43, at: now }, false, now)?.text).toBe('Downloading update 43%');
    // In, and being checked and unpacked.
    expect(updateLine({ kind: 'downloading', percent: 100, at: now }, false, now)?.text).toBe('Preparing update...');
  });

  it('offers the restart once a build is in, in gold, and takes the click', () => {
    const line = updateLine({ kind: 'ready', build: '20261016.20', at: now }, false, now);
    expect(line).toEqual({ text: 'Update ready: click to restart', color: 'gold', restart: true, alpha: 1 });
  });

  it('says "Up to date" a moment, then fades it out', () => {
    const at = now;
    expect(updateLine({ kind: 'current', at }, false, at)).toMatchObject({ text: 'Up to date', alpha: 1 });
    expect(updateLine({ kind: 'current', at }, false, at + UP_TO_DATE_MS - 1)?.alpha).toBe(1);
    expect(updateLine({ kind: 'current', at }, false, at + UP_TO_DATE_MS + FADE_MS / 2)?.alpha).toBeCloseTo(0.5);
    expect(updateLine({ kind: 'current', at }, false, at + UP_TO_DATE_MS + FADE_MS)).toBeNull();
    // A page that opens long after the check says nothing.
    expect(updateLine({ kind: 'current', at }, false, at + 60_000)).toBeNull();
  });

  it('shows only the ready line in a run', () => {
    expect(updateLine({ kind: 'checking', at: now }, true, now)).toBeNull();
    expect(updateLine({ kind: 'downloading', percent: 43, at: now }, true, now)).toBeNull();
    expect(updateLine({ kind: 'current', at: now }, true, now)).toBeNull();
    expect(updateLine({ kind: 'ready', build: '20261016.20', at: now }, true, now)?.restart).toBe(true);
  });
});

it("the website's new build says tap on a touch screen (HOR-2443)", () => {
  expect(updateLine({ kind: 'reload' } as never, false, 0, true, true)?.text).toBe('A new build is ready: tap to reload');
  expect(updateLine({ kind: 'reload' } as never, false, 0, true)?.text).toBe('A new build is ready: click to reload');
});

// HOR-4054: the desktop app installs on quit and never read build.json, so one left open across a balance release sent
// Terror runs the leaderboard refused as `build`, unwarned. Its updater reads build.json too, and the waiting build's
// line says what the website's tab says (HOR-3851).
describe("the desktop app's line once a balance release replaced its build", () => {
  it('says the Terror runs stop counting, on the menus and in a run, and takes the click to restart', () => {
    for (const inRun of [false, true]) {
      const line = updateLine({ kind: 'ready', build: '20261028.1', at: now, stale: true }, inRun, now);
      expect(line).toEqual({ text: 'Balance changed: click to restart, or your Terror runs stop counting', color: 'gold', restart: true, alpha: 1 });
    }
    // An installer that gave up says so first: the retry is what puts the new build in.
    expect(updateLine({ kind: 'ready', build: '20261028.1', at: now, stale: true, retry: true }, false, now)?.text).toBe("Update didn't install: click to retry");
  });

  // Electron's main process can't run under Node: what it does is read as written.
  const updates = readFileSync('desktop/updates.ts', 'utf8');
  const check = updates.slice(updates.indexOf('function check() {'), updates.indexOf('setInterval(check, EVERY_MS);'));

  it("reads the site's build.json beside the feed, in the updater's own session, at every look, a build waiting or not", () => {
    expect(updates).toContain('const buildFile = new URL(`../${BUILD_FILE}`, url).href;');
    expect(new URL('../build.json', 'https://d2survivors.example/download/').href).toBe('https://d2survivors.example/build.json');
    expect(updates).toContain("session.fromPartition('electron-updater', { cache: false }).fetch(buildFile");
    expect(check.indexOf('void askBalance();')).toBeGreaterThan(0);
    expect(check.indexOf('void askBalance();')).toBeLessThan(check.indexOf('if (ready ||'));
  });

  it('marks the waiting build stale by the build the app runs, as it downloads and once build.json says so', () => {
    expect(updates).toContain('const stale = () => behindBalance(running, balance);');
    expect(updates).toContain("...(stale() && { stale: true }), ...(unranked() && { unranked: true }) });");
    expect(updates).toMatch(/if \(status\.kind === 'ready' && \(!!status\.stale !== stale\(\) \|\| !!status\.unranked !== unranked\(\)\)\) \{/);
    // A release Terror runs need (HOR-5971) marks it too, a balance release's line first.
    expect(updates).toContain('const unranked = () => !stale() && behindBalance(running, checks);');
  });
});
