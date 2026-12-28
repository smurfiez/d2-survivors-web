// What the setup screen says when the extraction stops (HOR-820): a plain line by the system's code, the file that
// failed, the step it stopped at and what to try, never the stack, which COPY DETAILS puts on the clipboard and SEND
// REPORT sends through the game's REPORT (HOR-1569). The words are English here and Korean in ko.json, translated where
// they're drawn, as the game's are.
import { LIMITS, type ReportPayload } from '../../server/report.ts';
import { GAME_DATA } from '../../tools/game-tables.ts';
import type { ErrorDetail } from '../../tools/read-retry.ts';
import type { StepState } from '../../tools/schedule.ts';
import { fromSemver } from '../../tools/version.ts';
import type { InstallCheck } from '../api.ts';
import type { Line } from './page.ts';

/** What the screen says for a kind of failure: the problem, then what to try. */
interface Advice {
  problem: string;
  tips: string[];
}

/** A read of the game failed: the disk, a cloud folder or the game being patched. */
const UNREADABLE: Advice = {
  problem: 'Your computer couldn’t read a game file.',
  tips: [
    'On an external or network drive? Keep it connected.',
    'In OneDrive, iCloud or Dropbox? Set it to always keep on this device.',
    'Close Diablo II and let Battle.net finish updating, then try again.',
  ],
};

const DENIED: Advice = {
  problem: 'D2 Survivors wasn’t allowed to read a game file.',
  tips: ['An antivirus may be blocking it: allow D2 Survivors, or move the game to a normal folder, then try again.'],
};

const MISSING: Advice = {
  problem: 'A game file is missing.',
  tips: ['Repair the game in Battle.net (Options, then Scan and Repair), then try again.'],
};

/**
 * The disk the extraction writes to is full, or hasn't the room to start (HOR-2656, desktop/space.ts): D2 Survivors'
 * own folder, on the system's disk, wherever the game is. The line under it says how much it needs, or the ENOSPC.
 */
const FULL: Advice = {
  problem: 'The disk D2 Survivors copies the game files to is full.',
  tips: ['Free some space on it, then try again. The copy goes in D2 Survivors’ own folder, shown above, whichever disk the game is on.'],
};

/** The install's tables are missing, empty or older than 1.14's, or an MPQ won't open (HOR-845, tools/game-tables.ts). */
export const GAME_DATA_PROBLEM = 'Diablo II’s game data is missing or out of date: update or repair it, or pick a copy without mods.';
const OUTDATED: Advice = { problem: GAME_DATA_PROBLEM, tips: [] };

/**
 * D2R's storage disagrees with itself (its index points at another file's data, or a file is cut short): an update
 * that didn't finish, the game patching while it was read, or a damaged archive. A player's .6 hit it from Battle.net's
 * install (19 Oct). The game's own repair puts it right.
 */
const DAMAGED: Advice = {
  problem: 'Your Diablo II: Resurrected files don’t match each other.',
  tips: ['Close the game. In Battle.net choose Options, then Scan and Repair (in Steam: Verify integrity of game files), let any update finish, then try again.'],
};

/**
 * Part of D2R's storage isn't there yet (HOR-2247): the index names a blob whose bytes are zeros, or whose BLTE chunks
 * don't match their MD5s, the way Battle.net leaves a download or update it hasn't finished. The reader has tried every
 * location the index gives it first (tools/casc/storage.ts).
 */
const INCOMPLETE: Advice = {
  problem: 'Part of your Diablo II: Resurrected hasn’t finished downloading.',
  tips: ['Open Battle.net and let the game finish installing or updating. If it says it’s up to date, choose Options, then Scan and Repair. Then try again.'],
};
const INCOMPLETE_MESSAGE = /CASC: data of [0-9a-f]+ is incomplete/;

/**
 * An archive the index points into isn't there (HOR-2822, HOR-3280: "CASC: data.000 is missing"): Battle.net is in the
 * middle of an update, its new index written and its new archive not yet. Letting it finish puts it right.
 */
const UPDATING: Advice = {
  problem: 'Diablo II: Resurrected is still updating in Battle.net.',
  tips: ['Let Battle.net finish the update, until its button says Play, then try again. If it already says Play, choose Options, then Scan and Repair.'],
};
const UPDATING_MESSAGE = /^CASC: data\.\d+ is missing/;

/**
 * The drive the game is on won't open its files (HOR-2822, HOR-2721: EINVAL opening data.006 on a Windows drive
 * mounted on Linux). The setup checks D2R's archives open before it starts (tools/install.ts unopenedArchive) and
 * says so there (DRIVE_UNREADABLE); this is for one that fails later.
 */
const DRIVE: Advice = {
  problem: 'Your computer can’t read the drive the game is on.',
  tips: ['If it’s a Windows drive mounted on Linux, shut Windows down fully (with Fast Startup off), mount the drive again, then try again. Or copy the game to another drive.'],
};
/** The codes a drive that can't be read gives (DRIVE). */
export const DRIVE_CODES: readonly string[] = ['EINVAL', 'ENXIO'];
/** What the install check says of a folder whose archives won't open with a DRIVE_CODES code. */
export const DRIVE_UNREADABLE =
  'Your computer can’t read the drive that folder is on. If it’s a Windows drive mounted on Linux, shut Windows down fully (with Fast Startup off) and mount it again, or copy the game to another drive.';

/**
 * Another Diablo's folder (HOR-2822): Diablo III's and IV's hold CASC storage too, so the setup took them for D2R's
 * and stopped at "the build config has no vfs-root", or at monstats2.txt, with the wrong advice (twenty reports in a
 * week). Each is known by its game's exe, beside no D2R.exe, before anything is read.
 */
const OTHER_DIABLOS: { exe: RegExp; message: string }[] = [
  { exe: /^diablo iii(64)?( launcher)?\.exe$/i, message: 'This is Diablo III’s folder. Choose Diablo II: Resurrected’s or Diablo II’s (1.14).' },
  { exe: /^diablo iv( launcher)?\.exe$/i, message: 'This is Diablo IV’s folder. Choose Diablo II: Resurrected’s or Diablo II’s (1.14).' },
];

/** What the install check says of a folder holding the files `names` when it's another Diablo's; null when it isn't. */
export function otherDiablo(names: readonly string[]): string | null {
  if (names.some((name) => name.toLowerCase() === 'd2r.exe')) return null;
  return OTHER_DIABLOS.find(({ exe }) => names.some((name) => exe.test(name)))?.message ?? null;
}

/**
 * D2R's storage won't open at all (HOR-2600): no build config there has its TVFS root in the indices, by its own EKey
 * or another the encoding table gives it, after the reader has tried them all (tools/casc/storage.ts). Its message
 * ends with what the folder looks like (archives.ts d2rLayout), and the report goes on its own. The store's own check
 * is what a player can do.
 */
const UNOPENED_PROBLEM = 'D2 Survivors can’t find its way into your Diablo II: Resurrected files.';
const UNOPENED_STEAM: Advice = {
  problem: UNOPENED_PROBLEM,
  tips: ['In Steam, right-click Diablo II: Resurrected, choose Properties, Installed Files, then Verify integrity of game files. Start the game once, then try again.'],
};
const UNOPENED_BATTLE_NET: Advice = {
  problem: UNOPENED_PROBLEM,
  tips: ['Start Diablo II: Resurrected once from Battle.net and let any update finish. If this stops again, choose Options, then Scan and Repair, then try again.'],
};
/** The reader's messages for a storage it can't find its way into (tools/casc/archives.ts UNOPENED). */
const UNOPENED_MESSAGE = /^CASC: (TVFS directory [0-9a-f]+ isn't local|Data\/config\/\S+ is missing|the build config has no vfs-root|no build config|no index files|\.build\.info names no build)/;

/** The reader's messages for a storage that disagrees with itself (tools/casc/storage.ts, static.ts). */
const DAMAGED_MESSAGE = /CASC: (data header doesn't match|data file truncated|truncated Steam archive|Steam file decoded to|index damaged)|BLTE/;

/**
 * One of classic Diablo II's MPQs holds a file damaged (HOR-2702): StormLib can't decompress it (tools/archives.ts
 * DamagedFileError). The scenery leaves such a file out; any other step stops, and only a fresh copy of the MPQ cures it.
 */
const MPQ_DAMAGED: Advice = {
  problem: 'One of your Diablo II game files is damaged.',
  tips: ['Reinstall Diablo II, or copy its .mpq files again from a working install, then try again.'],
};
const MPQ_DAMAGED_MESSAGE = / in \S+\.mpq is damaged \(/i;

/**
 * Writing the app's own copy failed, in its data folder (HOR-1569): the install is fine, so this isn't a missing game
 * file to repair, which is what the code alone said and what a player's report did (repaired, and failed the same).
 * On Windows an antivirus that holds or refuses the files as they're written is the likeliest.
 */
const UNWRITABLE: Advice = {
  problem: 'D2 Survivors couldn’t save its copy of the game files.',
  tips: ['Your Diablo II is fine. An antivirus may be blocking D2 Survivors’ own folder: allow D2 Survivors, then try again.'],
};

const OTHER: Advice = {
  problem: 'Something went wrong while copying the game files.',
  tips: ['Try again. If it stops again, send a report.'],
};

/**
 * The extractor ended as it started, twice (the app starts it again once), before it read a file or wrote a line
 * (HOR-5474: a Korean player's D2R install, exit code 1, no step begun, nothing on stderr; the same build extracts
 * that kind of install on a Windows PC, with a Korean path too). Nothing of the game's stopped it: something on the
 * computer did as it started, an antivirus most often. The website needs no copy of the files.
 */
const NOT_STARTED: Advice = {
  problem: 'The part of D2 Survivors that copies the game files was stopped as it started.',
  tips: ['An antivirus may be stopping it: allow D2 Survivors in it, then try again.', 'Or play in your browser at d2survivors.example, which needs no copy of the game files.'],
};
/** extractorStopped's message alone: the code, and no file a step was reading. */
const NOT_STARTED_MESSAGE = /^The extractor stopped \(exit code [^)\n]*\)\.$/;

/** Each code's advice; any other code, or none, gets OTHER's. */
const BY_CODE: Record<string, Advice> = {
  EIO: UNREADABLE,
  EBUSY: UNREADABLE,
  EAGAIN: UNREADABLE,
  EINTR: UNREADABLE,
  ETIMEDOUT: UNREADABLE,
  EINVAL: DRIVE,
  ENXIO: DRIVE,
  EACCES: DENIED,
  EPERM: DENIED,
  ENOENT: MISSING,
  ENOSPC: FULL,
  [GAME_DATA]: OUTDATED,
};

/** The step line's label ("Stopped at: Monsters"), translated with the step's name as a label and its value are. */
export const STOPPED_AT = 'Stopped at';
/** SEND REPORT's states. */
export const REPORT_LABELS = { send: 'Send report', sending: 'Sending…', sent: 'Report sent', failed: 'Send again' } as const;

/** The line under a report the setup sent on its own (HOR-2547). */
export const SENT_ON_ITS_OWN = 'A report of this was sent to us, without your name.';

/** Every line this can show, for the test that each reads in Korean. */
export const FAILURE_TEXT = [
  ...new Set(
    [UNREADABLE, DENIED, MISSING, FULL, OUTDATED, INCOMPLETE, UPDATING, DRIVE, DAMAGED, UNOPENED_STEAM, UNOPENED_BATTLE_NET, MPQ_DAMAGED, UNWRITABLE, NOT_STARTED, OTHER].flatMap((a) => [a.problem, ...a.tips]),
  ),
  SENT_ON_ITS_OWN,
  DRIVE_UNREADABLE,
  ...OTHER_DIABLOS.map(({ message }) => message),
];

/**
 * A file named whole, from a drive or the root: one the extraction wrote, in the app's data folder. A read of the
 * install names its file relative to the install instead (ReadError, GameDataError).
 */
const WHOLE_PATH = /^(?:[A-Za-z]:[\\/]|\\\\|\/)/;

/** The advice for `detail`. */
export function adviceFor(detail: ErrorDetail): Advice {
  if (!detail.code && INCOMPLETE_MESSAGE.test(detail.message)) return INCOMPLETE;
  if (!detail.code && UPDATING_MESSAGE.test(firstLine(detail.message))) return UPDATING;
  if (!detail.code && UNOPENED_MESSAGE.test(firstLine(detail.message))) return /The folder looks like Steam's/.test(detail.message) ? UNOPENED_STEAM : UNOPENED_BATTLE_NET;
  if (!detail.code && MPQ_DAMAGED_MESSAGE.test(detail.message)) return MPQ_DAMAGED;
  if (!detail.code && DAMAGED_MESSAGE.test(detail.message)) return DAMAGED;
  // No file read and no line written (extractorStopped's stack is its stderr and log): it never got going.
  if (!detail.code && !detail.stack && NOT_STARTED_MESSAGE.test(detail.message.trim())) return NOT_STARTED;
  if (detail.code === 'ENOSPC') return FULL;
  if (detail.code && detail.code !== GAME_DATA && detail.path && WHOLE_PATH.test(detail.path)) return UNWRITABLE;
  return (detail.code && BY_CODE[detail.code]) || OTHER;
}

/**
 * The step it stopped at, in words (HOR-1569): the one that failed, else those running when it did (the extractor
 * itself stopped); empty before any step had begun.
 */
export function stoppedAt(detail: ErrorDetail, steps: readonly StepState[] = []): string[] {
  if (detail.step) return [detail.step];
  return steps.filter((step) => step.state === 'running').map((step) => step.name);
}

/**
 * The failure page's lines: the problem, the file that failed (as the install names it), the step it stopped at,
 * then what to try. A failure with no code (the extractor itself stopped) adds its first line, dim, so a report can say
 * which; so does a full disk, whose line says how much room it needs or names the ENOSPC.
 */
export function failureLines(detail: ErrorDetail, steps: readonly StepState[] = []): Line[] {
  const advice = adviceFor(detail);
  const lines: Line[] = [{ text: advice.problem, tone: 'problem' }];
  if (detail.path) lines.push({ text: detail.path, tone: 'path' });
  const at = stoppedAt(detail, steps);
  if (at.length) lines.push({ text: `${STOPPED_AT}: ${at.join(' · ')}`, tone: 'dim' });
  for (const tip of advice.tips) lines.push({ text: tip, tone: 'dim' });
  if (!detail.code || detail.code === 'ENOSPC') {
    const first = firstLine(detail.message);
    if (first) lines.push({ text: first, tone: 'dim' });
  }
  return lines;
}

/**
 * What an exit code a native crash leaves says, Windows' own name for it (an NTSTATUS): the extractor's process died
 * with no JavaScript error to send (HOR-1897).
 */
const CRASH_NAMES: Record<number, string> = {
  0xc0000005: 'an access violation',
  0x80000003: 'a breakpoint, a fatal error in the runtime',
  0xc0000409: 'a fast fail, a fatal error in the runtime',
  0xc00000fd: 'a stack overflow',
  0xc0000017: 'out of memory',
  0xe0000008: 'out of memory',
};

/**
 * The error for an extractor that ended without saying done or why (HOR-1897: five reports with an exit code and
 * nothing else). Its message: the code, as hex where it's a crash's, with Windows' name for it, and the file each step
 * running was reading last (`at`, by step, as the worker posted them). Its stack, which COPY DETAILS and SEND REPORT
 * carry and the advice never reads (a warning's words can't pick it): the last lines it wrote to stderr, then its log's.
 */
export function extractorStopped({ code, at, stderr, log }: { code: number | null; at: Readonly<Record<string, string>>; stderr: string; log: string }): {
  message: string;
  stack?: string;
} {
  const hex = code !== null && code > 0xffff ? `0x${(code >>> 0).toString(16).toUpperCase().padStart(8, '0')}` : null;
  const name = code !== null ? CRASH_NAMES[code >>> 0] : undefined;
  const said = hex ? `, ${hex}${name ? `: ${name}` : ''}` : '';
  const lines = [`The extractor stopped (exit code ${code ?? 'none'}${said}).`];
  const reading = Object.entries(at).filter(([, file]) => file);
  if (reading.length) lines.push(`Reading last: ${reading.map(([step, file]) => `${step}: ${file}`).join('; ')}`);
  const last = (text: string, count: number) => text.trim().split('\n').map((line) => line.trimEnd()).filter((line) => line.trim()).slice(-count);
  const errors = last(stderr, 12);
  const logged = last(log, 5);
  const stack = [...(errors.length ? ['stderr:', ...errors] : []), ...(logged.length ? ['log:', ...logged] : [])];
  return { message: lines.join('\n'), ...(stack.length > 0 && { stack: stack.join('\n') }) };
}

/** The message's first line, without the "Error: " the stack and Electron's invoke put before it. */
function firstLine(message: string) {
  return (message.trim().split('\n')[0] ?? '').replace(/^(Error: )?(Error invoking remote method '[^']+': )?(Error: )*/, '').trim();
}

/** What COPY DETAILS puts on the clipboard: everything a report needs, the stack included. */
export function failureDetails(detail: ErrorDetail, context: { version?: string; platform?: string; install?: string | null }): string {
  const rows = [
    `D2 Survivors ${context.version ?? ''} (${context.platform ?? '?'}): the extraction stopped`,
    detail.code ? `Code: ${detail.code}${detail.syscall ? ` (${detail.syscall})` : ''}` : null,
    detail.path ? `File: ${detail.path}` : null,
    context.install ? `Install: ${context.install}` : null,
    `Error: ${detail.message}`,
    detail.stack && detail.stack !== detail.message ? `\n${detail.stack}` : null,
  ];
  return rows.filter((row) => row !== null).join('\n');
}

// ---- SEND REPORT (HOR-1569) ----

/**
 * `text` without the player's name: the home folder's own name wherever it stands (a OneDrive folder may carry it too),
 * and any Windows or Mac user folder's (C:\Users\<name>, /Users/<name>, /home/<name>), as <user>.
 */
export function anonymous(text: string, home?: string | null): string {
  let out = text;
  const name = home?.split(/[\\/]/).filter(Boolean).pop();
  if (name && name.length >= 3) {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    out = out.replace(new RegExp(`(?<![\\p{L}\\d])${escaped}(?![\\p{L}\\d])`, 'giu'), '<user>');
  }
  return out
    .replace(/([A-Za-z]:[\\/]+(?:Users|Documents and Settings)[\\/]+)(?!<user>)[^\\/'"\n]+/gi, '$1<user>')
    .replace(/(^|[\s'"(=])(\/(?:Users|home)\/)(?!<user>)[^/'"\s]+/g, '$1$2<user>');
}

/** The install's path as a report needs it: no name in it, and what about it could trip a reader up. */
export function installShape(dir: string, home?: string | null): string {
  const notes = [`${[...dir].length} characters`];
  if (/[^\x20-\x7e]/.test(dir)) notes.push('non-ASCII characters');
  if (/onedrive|icloud|dropbox/i.test(dir)) notes.push('a cloud folder');
  if (/^\\\\/.test(dir)) notes.push('a network path');
  return `${anonymous(dir, home)} (${notes.join(', ')})`;
}

/**
 * Whether a failure sends its report on its own (HOR-2547): one in D2R's storage (tools/casc/, a `CASC:` message with
 * no system code), which trying again doesn't cure and which only players' reports have shown us. A disk's, an
 * antivirus' or the app's own folder's failure waits for SEND REPORT.
 */
export function reportsOnItsOwn(detail: ErrorDetail): boolean {
  return !detail.code && /^CASC: /.test(firstLine(detail.message));
}

/**
 * What a report sent on its own is remembered by, so a retry that stops the same way doesn't send it again: the build
 * and the error's first line, without the diagnostics in parentheses (the .idx versions move as Battle.net works).
 */
export function ownReportKey(detail: ErrorDetail, version?: string): string {
  return `${version ?? '?'} ${firstLine(detail.message).replace(/ \(.*$/, '')}`;
}

/** What the setup knows of the machine and the extraction, for the report. */
export interface FailureContext {
  version?: string;
  platform?: string;
  install?: InstallCheck | null;
  /** Every step's state as last heard before it stopped. */
  steps?: readonly StepState[];
  /** The player's home folder, taken out of every path. */
  home?: string | null;
  lang: 'en' | 'ko' | 'zh' | 'zh-TW';
  agent?: string;
  /** Sent on its own (HOR-2547), not by SEND REPORT. */
  automatic?: boolean;
}

const OS_NAMES: Record<string, string> = { win32: 'Windows', darwin: 'macOS', linux: 'Linux' };

/**
 * The report SEND REPORT posts through the game's REPORT (docs/report.md, server/report.ts): a bug, its text the step
 * and the error's first line, and in the diagnostics block everything COPY DETAILS has but the player's name: the code,
 * the file, the step and the others' states, the install's shape and the files found in it, the stack.
 */
export function failureReport(detail: ErrorDetail, context: FailureContext): ReportPayload {
  const home = context.home;
  const steps = context.steps ?? [];
  const at = stoppedAt(detail, steps);
  const first = anonymous(firstLine(detail.message), home) || 'no message';
  const text = `The desktop app's extraction stopped${at.length ? ` at ${at.join(', ')}` : ''}: ${first}`;
  const done = steps.filter((step) => step.state === 'done').map((step) => step.name);
  const install = context.install;
  const rows = [
    `D2 Survivors ${context.version ?? '?'} (${context.platform ?? '?'}): the extraction stopped`,
    context.automatic ? 'sent: on its own, when the extraction stopped' : null,
    `step: ${at.join(', ') || 'none begun'}`,
    steps.length ? `done: ${done.length} of ${steps.length}${done.length ? ` (${done.join(', ')})` : ''}` : null,
    `code: ${detail.code ?? 'none'}${detail.syscall ? ` (${detail.syscall})` : ''}`,
    detail.path ? `file: ${anonymous(detail.path, home)}` : null,
    `advice shown: ${adviceFor(detail).problem}`,
    install ? `install: ${installShape(install.dir, home)}, ${install.kind ?? 'not a known kind'}` : 'install: none',
    install?.warning ? `install warning: ${install.warning}` : null,
    install?.files?.length ? `files found: ${install.files.join(', ')}` : null,
    `error: ${anonymous(detail.message, home)}`,
    detail.stack && detail.stack !== detail.message ? `\n${anonymous(detail.stack, home)}` : null,
  ];
  const diagnostics = rows.filter((row) => row !== null).join('\n');
  const platform = [
    'app: desktop (setup)',
    `os: ${OS_NAMES[context.platform ?? ''] ?? context.platform ?? '?'}`,
    context.agent ? `browser: ${context.agent}` : null,
    `language: ${context.lang}`,
  ]
    .filter((row) => row !== null)
    .join('\n');
  return {
    v: 1,
    kind: 'bug',
    text: text.slice(0, LIMITS.text),
    build: (context.version && fromSemver(context.version)) || (context.version ?? 'unknown').slice(0, 40),
    // The report server takes English or Korean; Chinese is said in the text's language line.
    lang: context.lang === 'ko' ? 'ko' : 'en',
    platform: 'desktop',
    context: {
      platform: platform.slice(0, LIMITS.context),
      run: 'No run (the desktop setup’s extraction)',
      diagnostics: diagnostics.length <= LIMITS.diagnostics ? diagnostics : `${diagnostics.slice(0, LIMITS.diagnostics - 1)}…`,
    },
  };
}
