// HOR-6746: AUTO SWAP presses W from the player's page (Game.ts autoSwapTurn), so each swap reaches the run's log as
// the `swap` command a hand's W does, and a replay, which never runs the check, presses them where the page did. A
// Sorceress plays Act I with AUTO SWAP on (tools/harness/headless/replay.ts --auto-swap): with Call to Arms on set II she
// swaps for its warcries, Battle Orders stays on her and Battle Cry's curse lands; with Bloodmoon there its Blood Golem,
// raised on set II, fights on while she's back on set I. A run that starts on set II where AUTO SWAP left her swaps back
// at once, one she chose herself stays (HOR-9418). Each run replays to the same checksums at every boundary.
// Booted in a process of its own from the extraction in public/d2 (skipped without one, as tests/replay.test.ts is).
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const extracted = ['public/d2/monster-catalog.json', 'public/d2/timings.json', 'public/d2/scenery.json', 'public/d2/itemstats.json'].every((file) => existsSync(file));

/** Runs one `--auto-swap` recording and its replay: what it printed, and whether it exited 0. */
function autoSwapRun(setTwo: 'arms' | 'golem', seconds: number, onTwo?: 'auto' | 'own') {
  const args = ['tools/harness/headless/replay.ts', '--auto-swap', '--set-two', setTwo, '--seconds', String(seconds), ...(onTwo ? ['--on-two', onTwo] : [])];
  try {
    return { out: execFileSync(process.execPath, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 170_000 }), code: 0 };
  } catch (e) {
    return { out: `${(e as { stdout?: string }).stdout ?? ''}\n${(e as { stderr?: string }).stderr ?? ''}`, code: 1 };
  }
}

describe.skipIf(!extracted)('a run with AUTO SWAP, replayed headlessly', () => {
  it("swaps for set II's warcries, and replays to the same checksums", () => {
    const { out, code } = autoSwapRun('arms', 60);
    expect(out).toContain("AUTO SWAP cast set II's lasting warcries and the run replayed to the same checksums");
    expect(code).toBe(0);
  }, 180_000);

  it("swaps for set II's summon, which fights on back on set I, and replays to the same checksums", () => {
    const { out, code } = autoSwapRun('golem', 45);
    expect(out).toContain("AUTO SWAP cast set II's lasting summon and the run replayed to the same checksums");
    expect(code).toBe(0);
  }, 180_000);

  // HOR-9418: a run that ended while AUTO SWAP had her on set II (death, a tier cleared, PLAY AGAIN, Save and Exit then
  // resume) left the save on set II, and the next run read it as her own choice and never swapped back.
  it('a run that starts on set II where AUTO SWAP left her swaps back at once, and replays to the same checksums', () => {
    const { out, code } = autoSwapRun('arms', 20, 'auto');
    expect(out).toContain('AUTO SWAP swapped back the set II it left her on, and the run replayed to the same checksums');
    expect(code).toBe(0);
  }, 180_000);

  it('a set II she put on herself stays, and the run replays to the same checksums', () => {
    const { out, code } = autoSwapRun('arms', 20, 'own');
    expect(out).toContain('her own set II stayed, and the run replayed to the same checksums');
    expect(code).toBe(0);
  }, 180_000);
});
