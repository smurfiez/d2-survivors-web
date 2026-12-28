/**
 * Loads a run can start without (HOR-201): sounds nobody hears before the first monsters arrive, the shrines' effects,
 * the next act's lights. On a slow connection they shared the line with what the run's first frame and its opening
 * monsters wait for, so they wait for those instead. Each still loads in full, a moment later.
 *
 *   later(load)   runs `load` now, or once the queue is released if it's held
 *   hold()        from here on, later() queues (a new run is starting)
 *   release()     runs what's queued, in order, and lets later() run straight away again
 */
export class LoadQueue {
  private queue: (() => void)[] = [];
  private holding: boolean;

  constructor(held = false) {
    this.holding = held;
  }

  get held() {
    return this.holding;
  }

  later(load: () => void) {
    if (this.holding) this.queue.push(load);
    else load();
  }

  hold() {
    this.holding = true;
  }

  release() {
    if (!this.holding) return;
    this.holding = false;
    // A load that queues another (or holds again) is fine: what it queues runs now unless it held.
    for (const load of this.queue.splice(0)) this.later(load);
  }
}

/**
 * Held from the page's start, as a ?class= link goes straight into a run, and again as each run starts (Game.startClass);
 * released once the run's opening monsters are in (Game.update). In the menus nothing holds it once a run has begun.
 */
export const opening = new LoadQueue(true);
