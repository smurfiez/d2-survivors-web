// What the setup screen says at any moment, apart from how it looks: setup.ts builds a Page for each step of the
// way, and whichever look is up draws it. Before any of D2's art is on the machine that's the ember look
// (ember.ts, our own art); once the front end has been read from the player's install, the D2 look (d2look.ts).

/** A line of text, with what kind of line it is. */
export interface Line {
  text: string;
  /** plain: prose; dim: an aside; path: a folder; warning: something missing the game can do without; problem: an error. */
  tone?: 'plain' | 'dim' | 'path' | 'warning' | 'problem';
}

/** A button. The first of a page's actions is its main one. */
export interface Action {
  label: string;
  run: () => void;
  disabled?: boolean;
  /** Whether this action takes focus when the page opens (default true); false keeps focus safety for Cancel. */
  autoFocus?: boolean;
}

/** Whether the page's first action should take focus on render. */
export function shouldAutoFocus(actions: readonly Action[]): boolean {
  return actions.length > 0 && actions[0].autoFocus !== false;
}

export interface ExtractingView {
  caption: string;
  canCancel: boolean;
}

/** The extracting screen's progress caption and whether Cancel stays available. */
export function extractingView(
  steps: readonly { state: string }[],
  finalizing: boolean,
  runningText: string,
  emptyCaption?: string,
): ExtractingView {
  const finished = steps.filter((step) => step.state === 'done').length;
  if (finalizing || (steps.length > 0 && finished === steps.length)) {
    return { caption: 'Verifying files…', canCancel: false };
  }
  return { caption: runningText || emptyCaption || 'Opening the archives', canCancel: true };
}

export interface Page {
  heading: string;
  lines: Line[];
  /** A progress bar: how far along (0–1), or busy while that isn't known, with a caption under it. */
  progress?: { fraction: number | 'busy'; caption: string };
  actions: Action[];
  /** A quiet link under the buttons, for the details a page keeps out of its way (the website's How it works). */
  link?: Action;
  /** Drawn as a panel over the backdrop, for a page of details read and closed again. */
  panel?: boolean;
}

export interface Look {
  show(page: Page): void;
}
