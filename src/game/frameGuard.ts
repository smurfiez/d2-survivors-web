// A frame's systems, each run on its own (HOR-1250). update() ran every system in one go inside the frame's one catch
// (Game.ts), so a skill that threw every frame skipped all that came after it: projectiles, pickups, the act's events
// and the draw. The field froze under a live HUD and nothing said why. Each system now fails alone, its error noted
// once until it changes or the frames pass clean, as the frame's own catch does; and once frames have gone on failing for
// a few seconds the player is told that SAVE AND EXIT keeps the run, and asked for a REPORT.
import { describe, noteError } from './diagnostics.ts';

/** Seconds of frames failing in a row before the player is told. */
export const FAILING_NOTICE_AFTER = 3;

/** What the player is told then, in the run's notices. */
export const FAILING_NOTICE = 'Something went wrong. SAVE AND EXIT keeps your run: please send a REPORT';

export class FrameGuard {
  /** The error last noted for each system, so one that repeats frame after frame is noted once. */
  private noted = new Map<string, string>();
  /** Whether anything failed this frame. */
  private failed = false;
  /** Seconds of frames failing in a row. */
  private failing = 0;
  /** Whether the player was told of this run of failing frames. */
  private told = false;
  /**
   * Hears every failure, each frame's and each system's, noted or not (HOR-8129): an online run counts them for its
   * batches, the server's view of what failed on the page alone (Game.ts sets it; run.ts noteGuardFail).
   */
  onFail: ((where: string) => void) | null = null;

  /** Runs one system of the frame: what it returns, or undefined once its error is noted. */
  run<T>(where: string, step: () => T): T | undefined {
    try {
      return step();
    } catch (error) {
      this.fail(where, error);
      return undefined;
    }
  }

  /** Notes that `where` failed this frame (the frame's own catch, for what no system's guard took). */
  fail(where: string, error: unknown) {
    const text = describe(error);
    if (this.noted.get(where) !== text) noteError(where, error);
    this.noted.set(where, text);
    this.failed = true;
    try {
      this.onFail?.(where);
    } catch {
      // Its count is a diagnosis: it never stands in the frame's way.
    }
  }

  /**
   * The frame of `seconds` is over. True once, when frames have failed for FAILING_NOTICE_AFTER seconds in a row: the
   * moment to tell the player. A clean frame starts the count over, and its errors are noted afresh.
   */
  endFrame(seconds: number): boolean {
    const failed = this.failed;
    this.failed = false;
    if (!failed) {
      this.failing = 0;
      this.told = false;
      this.noted.clear();
      return false;
    }
    this.failing += seconds;
    if (this.told || this.failing < FAILING_NOTICE_AFTER) return false;
    this.told = true;
    return true;
  }
}
