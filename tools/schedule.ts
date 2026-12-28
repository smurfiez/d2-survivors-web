// Which extraction step runs next, and how far along they all are: the pure part of running them side by side
// (lanes.ts), also used by the desktop app's setup screen for its progress bar.

/** A step as the scheduler sees it (extract-all.ts STEPS). */
export interface Plan {
  name: string;
  /** Its share of the work: seconds as measured running beside the others (an Apple Silicon Mac, fast mode). */
  weight: number;
  /** The steps whose manifests it reads, which finish before it starts. */
  reads?: string[];
  /** Whether it starts before those, doing what it can without them, and waits for them itself (Context.inputs()). */
  early?: boolean;
}

/**
 * The step a free lane takes next: of those not started whose inputs are done, the one with the longest way to the
 * end (priority()), so none is left running on its own at the end; in STEPS order on a tie. A step that starts early
 * may take this lane while it waits for its inputs, if they're running already or another lane is free for them.
 * Undefined when none can start now.
 */
export function nextStep<T extends Plan>(steps: T[], started: ReadonlySet<string>, finished: ReadonlySet<string>, freeLanes: number): T | undefined {
  let next: T | undefined;
  let best = -Infinity;
  for (const step of steps) {
    if (started.has(step.name)) continue;
    // What it reads among these steps and doesn't have yet; the rest is on disk already, or not wanted.
    const missing = (step.reads ?? []).filter((name) => !finished.has(name) && steps.some((s) => s.name === name));
    if (missing.length && !(step.early && (freeLanes > 1 || missing.every((name) => started.has(name))))) continue;
    const rank = priority(steps, step);
    if (rank > best) [next, best] = [step, rank];
  }
  return next;
}

/**
 * How long the way from the start of `step` to the end is at least: its weight, plus the longest such way among the
 * steps that read it. Monsters goes first, then the missiles and audio that wait on its catalog.
 */
export function priority(steps: Plan[], step: Plan): number {
  const readers = steps.filter((s) => s.reads?.includes(step.name));
  return step.weight + Math.max(0, ...readers.map((reader) => priority(steps, reader)));
}

/**
 * A step's progress, as the extractor reports it; once done, how long it took and what it left out (extract-all.ts
 * Timing), which the desktop app keeps should the extractor's process stop before the rest are (HOR-1897).
 */
export interface StepState {
  name: string;
  weight: number;
  state: 'waiting' | 'running' | 'done';
  seconds?: number;
  leftOut?: string[];
}

/**
 * How far along the extraction is, 0–1: the finished steps' weights, and each running one's clock against its weight,
 * never quite to its end (a slower machine waits at the edge of a step rather than running ahead). `elapsed` is how
 * long a running step has been at it, in seconds.
 */
export function progressFraction(steps: StepState[], elapsed: (name: string) => number) {
  const total = steps.reduce((sum, step) => sum + step.weight, 0);
  if (!total) return 0;
  let done = 0;
  for (const step of steps) {
    if (step.state === 'done') done += step.weight;
    else if (step.state === 'running') done += Math.min(step.weight * 0.95, Math.max(0, elapsed(step.name)));
  }
  return Math.min(1, done / total);
}

/** What's running, for a caption: "Monsters, gear, sounds and music". */
export function runningCaption(steps: StepState[]) {
  return steps
    .filter((step) => step.state === 'running')
    .map((step, i) => (i ? step.name.toLowerCase() : step.name))
    .join(', ');
}
