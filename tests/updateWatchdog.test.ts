// HOR-9412: on Windows a download could stay "downloading" for good. electron-updater's only timeout waits for a
// `socket` event Electron's `net` never emits, so a stalled transfer stayed stalled, and updates.ts skipped every look
// while it was checking or downloading. desktop/updateWatchdog.ts cancels a look that has heard nothing for STALL_MS
// (the download's CancellationToken) and looks again.
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { retryDelay, RETRY_FIRST_MS, RETRY_MAX_MS, STALL_MS, STALLS_PER_LAUNCH, UpdateWatchdog, type WatchedUpdater } from '../desktop/updateWatchdog.ts';

/** electron-updater's autoUpdater, mocked: each check resolves with a download's token, or hangs. */
function fakeUpdater(options: { hang?: boolean; late?: Promise<void> } = {}) {
  const tokens: { cancelled: boolean; cancel(): void }[] = [];
  const updater: WatchedUpdater & { checks: number } = {
    checks: 0,
    checkForUpdatesPromise: null,
    checkForUpdates() {
      updater.checks++;
      if (options.hang) {
        const pending = new Promise<never>(() => {});
        updater.checkForUpdatesPromise = pending;
        return pending;
      }
      const token = { cancelled: false, cancel: () => void (token.cancelled = true) };
      tokens.push(token);
      return (options.late ?? Promise.resolve()).then(() => ({ cancellationToken: token }));
    },
  };
  return { updater, tokens };
}

describe('the updater watchdog (HOR-9412)', () => {
  test(`a download with no progress for ${STALL_MS / 60_000} minutes is cancelled and looked for again`, async () => {
    const { updater, tokens } = fakeUpdater();
    let retries = 0;
    const dog = new UpdateWatchdog(updater, () => retries++);
    await dog.check(0);
    expect(updater.checks).toBe(1);
    // Progress keeps it alive.
    dog.heard(60_000);
    dog.tick(60_000 + STALL_MS - 1);
    expect(tokens[0].cancelled).toBe(false);
    expect(retries).toBe(0);
    // Then nothing for STALL_MS: the token is cancelled, and the caller looks again.
    expect(dog.tick(60_000 + STALL_MS)).toBe(true);
    expect(tokens[0].cancelled).toBe(true);
    expect(retries).toBe(1);
    expect(dog.busy).toBe(false);
    // The retry is a fresh check, with its own token.
    await dog.check(60_000 + STALL_MS);
    expect(updater.checks).toBe(2);
    expect(tokens[1].cancelled).toBe(false);
  });

  test('a check that hangs is dropped too, so the next look starts a new one rather than wait on it', async () => {
    const { updater } = fakeUpdater({ hang: true });
    let retries = 0;
    const dog = new UpdateWatchdog(updater, () => retries++);
    void dog.check(0);
    expect(updater.checkForUpdatesPromise).not.toBeNull();
    expect(dog.tick(STALL_MS)).toBe(true);
    expect(retries).toBe(1);
    // electron-updater hands back its cached promise while one is set: dropped, the next check is a new one.
    expect(updater.checkForUpdatesPromise).toBeNull();
  });

  test('nothing to cancel once the look is over: found nothing, downloaded, or failed', async () => {
    const { updater, tokens } = fakeUpdater();
    let retries = 0;
    const dog = new UpdateWatchdog(updater, () => retries++);
    await dog.check(0);
    dog.idle();
    expect(dog.tick(10 * STALL_MS)).toBe(false);
    expect(tokens[0].cancelled).toBe(false);
    expect(retries).toBe(0);
  });

  test("a late failure of a dropped check doesn't leave the look that replaced it unwatched", async () => {
    const { updater, tokens } = fakeUpdater();
    let retries = 0;
    const dog = new UpdateWatchdog(updater, () => retries++);
    await dog.check(0);
    // The old check's 'error', heard while the new download runs...
    dog.idle();
    // ...and the download's progress after it: watched again.
    dog.heard(1000);
    expect(dog.tick(1000 + STALL_MS)).toBe(true);
    expect(tokens[0].cancelled).toBe(true);
    expect(retries).toBe(1);
  });

  test('each stall waits longer before the next look, and a launch gives up after STALLS_PER_LAUNCH', async () => {
    // A stalled look starts the whole download again: about every 3.5 min, forever, cost the server ~100 MB each time.
    expect([1, 2, 3, 4].map(retryDelay)).toEqual([RETRY_FIRST_MS, 2 * RETRY_FIRST_MS, 4 * RETRY_FIRST_MS, 8 * RETRY_FIRST_MS]);
    expect(retryDelay(20)).toBe(RETRY_MAX_MS);
    const { updater, tokens } = fakeUpdater();
    const waits: number[] = [];
    const dog = new UpdateWatchdog(updater, (wait) => waits.push(wait));
    let now = 0;
    for (let stall = 1; stall <= STALLS_PER_LAUNCH; stall++) {
      expect(dog.mayLook(now)).toBe(true);
      await dog.check(now);
      now += STALL_MS;
      expect(dog.tick(now)).toBe(true);
      expect(tokens[stall - 1].cancelled).toBe(true);
      if (stall < STALLS_PER_LAUNCH) {
        // Not during the wait; at its end, yes.
        expect(dog.mayLook(now + retryDelay(stall) - 1)).toBe(false);
        now += retryDelay(stall);
      }
    }
    expect(waits).toEqual([1, 2, 3, 4, 5].map(retryDelay));
    expect(dog.gaveUp).toBe(true);
    // No more looks this launch, however long it stays open.
    expect(dog.mayLook(now + 24 * 60 * 60 * 1000)).toBe(false);
    expect(updater.checks).toBe(STALLS_PER_LAUNCH);
  });

  test('a dropped check that comes back late has its download cancelled: the look that replaced it has its own', async () => {
    let release = () => {};
    const late = new Promise<void>((resolve) => (release = resolve));
    const { updater, tokens } = fakeUpdater({ late });
    const dog = new UpdateWatchdog(updater, () => {});
    const first = dog.check(0);
    expect(dog.tick(STALL_MS)).toBe(true);
    const second = dog.check(STALL_MS + retryDelay(1));
    release();
    await Promise.all([first, second]);
    expect(tokens[0].cancelled).toBe(true);
    expect(tokens[1].cancelled).toBe(false);
  });

  test("electron-updater still keeps a check in checkForUpdatesPromise, which the watchdog drops", () => {
    // A private field: an electron-updater that renames it would leave a hung check cached for good.
    const source = readFileSync('node_modules/electron-updater/out/AppUpdater.js', 'utf8');
    expect(source).toContain('this.checkForUpdatesPromise = checkForUpdatesPromise;');
    expect(source).toContain('downloadPromise: this.autoDownload ? this.downloadUpdate(cancellationToken) : null,');
    // A cancelled or failed download leaves no partial file to go on from: each look downloads it all again.
    expect(source).toContain('await removeFileIfAny();');
  });

  test('updates.ts looks through the watchdog, tells it what it hears, and ticks it', () => {
    const updates = readFileSync('desktop/updates.ts', 'utf8');
    const check = updates.slice(updates.indexOf('function check() {'), updates.indexOf('setInterval(check, EVERY_MS);'));
    expect(check).toContain('void watchdog.check(Date.now());');
    expect(check).not.toContain('autoUpdater.checkForUpdates()');
    expect(updates).toContain('setInterval(() => watchdog.tick(Date.now()), WATCH_MS);');
    // A look waits out the backoff, never comes after the cap, and the cap's line offers the installer.
    expect(check).toContain('!watchdog.mayLook(Date.now())');
    expect(updates).toContain('setTimeout(check, wait);');
    expect(updates).toContain("tell({ kind: 'error', at: Date.now(), ...(manualLink() !== null && { manual: true }) });");
    for (const event of ["'checking-for-update'", "'update-available'", "'download-progress'"]) {
      const at = updates.indexOf(`autoUpdater.on(${event}`);
      expect(updates.slice(at, updates.indexOf('});', at))).toContain('watchdog.heard(');
    }
    for (const event of ["'error'", "'update-not-available'", "'update-downloaded'"]) {
      const at = updates.indexOf(`autoUpdater.on(${event}`);
      expect(updates.slice(at, updates.indexOf('});', at))).toContain('watchdog.idle()');
    }
  });
});
