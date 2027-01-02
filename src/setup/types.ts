// What the setup screen and its bridge say to each other (through window.d2desktop).
import type { ErrorDetail } from '../../tools/read-retry.ts';
import type { StepState } from '../../tools/schedule.ts';

export type { ErrorDetail, StepState };

/**
 * Why the setup screen is up. `update`: only to show the app re-extracting the game files on its own, from the install
 * they came from: the parts an update changed, or all of them; the game starts when it's done.
 */
export type SetupReason = 'first' | 'missing' | 'outdated' | 'reextract' | 'update';

/** A folder checked for Diablo II's MPQs. */
export interface InstallCheck {
  dir: string;
  ok: boolean;
  /** What the folder holds once it's good: classic Diablo II + LoD (the 1.14 MPQs) or Diablo II: Resurrected. */
  kind?: 'classic' | 'd2r';
  /** Why it can't be used, when it can't. */
  message: string | null;
  /** What's missing that the game can do without (music, speech). */
  warning: string | null;
  /** What's in the folder, its MPQs with their sizes, for a report of a failed extraction (HOR-1569). */
  files?: string[];
}

export interface SetupState {
  reason: SetupReason;
  /** The install found on its own, or null. */
  install: InstallCheck | null;
  /**
   * Whether D2's front-end art (fonts, title, buttons) is on this machine, read from the player's install: the
   * setup screen then wears it, as the game wears its d2/.
   */
  art: boolean;
  /** Whether a working extraction is there to go back to (Re-extract from the menu). */
  canReturn: boolean;
  platform: string;
  /** The app's version, for COPY DETAILS. */
  version: string;
  /** The player's home folder, which SEND REPORT takes out of every path it sends (HOR-1569). */
  home: string;
}

/** The extraction's progress, as it happens: every step's state, each time one starts or finishes. */
export type Progress =
  | { type: 'progress'; steps: StepState[] }
  | { type: 'finalizing' }
  | { type: 'done'; seconds: number }
  | { type: 'cancelled' }
  /**
   * The extraction stopped: the error's words, and its system code (EIO, EACCES…), file (relative to the install,
   * for a read of it) and call where it had them (HOR-820), which the screen says what to do by.
   */
  | ({ type: 'error' } & ErrorDetail);

export interface DesktopApi {
  state(): Promise<SetupState>;
  /** A folder dialog; null when cancelled. */
  pickFolder(): Promise<InstallCheck | null>;
  /**
   * Extracts the front end alone from a checked install (a few seconds), for the setup screen to wear; whether its
   * art is there now. Done already, it answers at once.
   */
  prepare(dir: string): Promise<boolean>;
  extract(dir: string): Promise<void>;
  /** Stops the extraction under way; the old files, if any, stay as they were. */
  cancel(): Promise<void>;
  play(): Promise<void>;
  onProgress(listener: (progress: Progress) => void): void;
  /** SEND REPORT (HOR-1569): posts a report through the bridge, as the game's REPORT does (report.ts). */
  report(body: string): Promise<{ status: number | null; error?: string | null }>;
}
