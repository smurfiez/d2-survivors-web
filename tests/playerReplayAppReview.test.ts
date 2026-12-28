// HOR-8447's independent review (22 Nov): the desktop app's frame gate (desktop/replays.ts FrameGate). The spec: the
// replays pause "while the run's frames slow clearly past their own pace without it, until they recover". Marked
// `test.fails` while the branch broke it; closed since (reports of a hold for a slowdown never join the baseline).
import { describe, expect, test } from 'vitest';

type Gate = { runBegan(now: number): void; report(p95: number, replaying: boolean, now: number): void; held(now: number): boolean; base(): number | null };
const app = (await import('../desktop/replays.ts' as string)) as { FrameGate: new () => Gate; HOLD_LEAST_MS: number };

describe('the frame gate (HOR-8447 review)', () => {
  test("a hold lasts till the frames come back to the run's own pace, not till the slow frames become the baseline", () => {
    const g = new app.FrameGate();
    g.runBegan(0);
    // The run's own pace with no replay going: 16 ms.
    for (let t = 4_000; t <= 20_000; t += 4_000) g.report(16, false, t);
    expect(g.base()).toBe(16);
    // A replay going and the frames at 30 ms: held.
    g.report(30, true, 24_000);
    expect(g.held(24_000)).toBe(true);
    // Held, the frames stay at 30 ms: reports of a hold for a slowdown never join the baseline.
    for (let t = 28_000; t <= 24_000 + app.HOLD_LEAST_MS + 4_000; t += 4_000) g.report(30, false, t);
    // So the baseline stays the run's own pace, and the replays stay held till the frames come back to it.
    expect(g.base()).toBe(16);
    expect(g.held(24_000 + app.HOLD_LEAST_MS + 4_000)).toBe(true);
  });
});
