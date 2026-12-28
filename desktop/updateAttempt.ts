// Whether the last update went in (HOR-1306, HOR-1305). Before the app quits into an update's installer (RESTART TO
// UPDATE, or a build waiting as the app quits) it writes down which version it went for, in desktop.json
// (updates.ts). The next launch reads it back: the app is that version or newer, and it went in; it's still older, and the
// installer gave up (an app it couldn't close, a declined administrator prompt, files it couldn't write), so the old
// build's corner line says the update didn't install and offers it again. On Windows a launch older than the version
// while that installer still runs is a player opening the old app mid-install, over files being replaced: it goes at
// once. Pure but for the tasklist call, so tests can read it.
import { execFileSync } from 'node:child_process';

/** desktop.json's updateAttempt: the update the app last quit into. */
export interface UpdateAttempt {
  /** The version it went for, as electron-updater has it (2026.1021.1). */
  version: string;
  /** The installer's file name on Windows (D2-Survivors-20261021.1-win-x64-setup.exe), to tell whether it still runs. */
  installer?: string;
  /** When, by Date.now(). */
  at: number;
}

/** desktop.json's updateFailures: how many times in a row one version didn't install (HOR-9412). */
export interface UpdateFailures {
  version: string;
  count: number;
}

/**
 * From this many failures of one version, its line offers the installer to run by hand instead of the same silent try
 * (HOR-9412): a declined administrator prompt or an antivirus that refuses the installer fails the same way each time.
 */
export const MANUAL_AFTER = 2;

/** The failures once `version` didn't install again: one more of the same version, else the first of a new one. */
export function countFailure(previous: UpdateFailures | undefined, version: string): UpdateFailures {
  return { version, count: previous?.version === version ? previous.count + 1 : 1 };
}

/** What a launch makes of the failures on record (failuresAtLaunch). */
export interface LaunchFailures {
  /** desktop.json's updateFailures from now on (undefined: cleared). */
  record: UpdateFailures | undefined;
  /** The version whose update the corner line says didn't install, or null. */
  failed: string | null;
  /** How many times in a row it didn't: from MANUAL_AFTER, its line offers the installer. */
  count: number;
}

/**
 * The failures a launch goes on with, from the record and what this launch made of the last attempt (attemptOutcome, or
 * null with none to read). Manual mode outlasts the launch that found it: its line opens the download page and never
 * quits into an installer, so the next launch has no attempt to read and the record alone says so, till the app runs
 * that version or newer (the player ran the installer by hand).
 */
export function failuresAtLaunch(previous: UpdateFailures | undefined, running: string, last: { outcome: 'installed' | 'failed'; version: string } | null): LaunchFailures {
  if (last?.outcome === 'failed') {
    const record = countFailure(previous, last.version);
    return { record, failed: last.version, count: record.count };
  }
  if (last?.outcome === 'installed' || !previous || compareVersions(running, previous.version) >= 0) return { record: undefined, failed: null, count: 0 };
  if (previous.count >= MANUAL_AFTER) return { record: previous, failed: previous.version, count: previous.count };
  // One failure, and the build tried again quietly since: its "retry" line belonged to that one launch.
  return { record: previous, failed: null, count: 0 };
}

/**
 * Where the player gets the installer by hand: live's download page, or the beta's installer itself, as the beta's
 * folder has no page (deploy/beta-app.md). Null for a beta that never heard of an installer (its looks stalled before
 * the feed answered): its folder would be a 404, so its line offers nothing.
 */
export function manualPage(feed: string, beta: boolean, file: string | null) {
  if (!beta) return feed;
  return file ? new URL(file, feed).href : null;
}

/** What the installer passes the old build it opens again when it can't install (desktop/installer.nsh). */
export const UPDATE_FAILED_ARG = '--update-failed';
/** What the installer passes the app it opens once its files are in (electron-builder's StartApp). */
export const UPDATED_ARG = '--updated';

/**
 * Whether the installer itself opened this launch, either flag: it opens the app while it's still quitting, so its own
 * launch is never one to send away. Where some file was held open and kept its old version (HOR-1306's half-updated
 * build), the app it opens with --updated is the old one; it stays, and says the update didn't install.
 */
export function openedByInstaller(argv: readonly string[]) {
  return argv.includes(UPDATE_FAILED_ARG) || argv.includes(UPDATED_ARG);
}

/** Versions as numbers part by part: 2026.1020.2 < 2026.1021.1 < 2026.1021.10. */
export function compareVersions(a: string, b: string) {
  const [x, y] = [a, b].map((v) => v.split('.').map((part) => Number.parseInt(part, 10) || 0));
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const diff = (x[i] ?? 0) - (y[i] ?? 0);
    if (diff) return Math.sign(diff);
  }
  return 0;
}

/**
 * The last update's outcome, for the version now running: `installed`, `failed`, or `installing` (its installer still
 * runs: this launch must go). A launch the installer opened (`fromInstaller`, openedByInstaller) is never sent away, as
 * the installer may not have quit yet.
 */
export function attemptOutcome(attempt: UpdateAttempt, running: string, options: { fromInstaller: boolean; installerRunning: () => boolean }) {
  if (compareVersions(running, attempt.version) >= 0) return 'installed';
  if (!options.fromInstaller && options.installerRunning()) return 'installing';
  return 'failed';
}

/** Whether tasklist's CSV lists a process of that image name ("name.exe","1234",...). */
export function tasklistHas(output: string, image: string) {
  const name = `"${image.toLowerCase()}"`;
  return output.split(/\r?\n/).some((line) => line.trim().toLowerCase().startsWith(name));
}

/** Whether the installer of that file name runs now, on Windows (anyone's: an all-users install's runs elevated). */
export function installerRunning(image: string | undefined, platform = process.platform) {
  if (platform !== 'win32' || !image || !/^[\w .()-]+\.exe$/i.test(image)) return false;
  try {
    const output = execFileSync('tasklist', ['/FI', `IMAGENAME eq ${image}`, '/FO', 'CSV', '/NH'], { encoding: 'utf8', windowsHide: true, timeout: 5000 });
    return tasklistHas(output, image);
  } catch {
    return false;
  }
}
