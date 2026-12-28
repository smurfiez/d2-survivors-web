// HOR-350: what a player can send about their frames (COPY DIAGNOSTICS' frames and render-scale lines), and the HUD's
// live readouts redrawn at most ten times a second.
import { describe, expect, it } from 'vitest';
import { formatFrames, formatScale, formatStalls, FRAMES_KEPT, FrameStats, PAUSE_MS, STALL_MS, STALL_PAUSE_MS, StallLog } from '../src/game/frameStats.ts';
import { LIVE_TEXT_MS, LiveText } from '../src/game/liveText.ts';

describe('FrameStats', () => {
  it('has nothing to say before a frame in play', () => {
    expect(new FrameStats().summary()).toBeNull();
    expect(formatFrames(null)).toBe('none in play yet');
  });

  it('gives the median and the slowest 5% of frames as frame rates, and the 95th percentile of the frame and the work', () => {
    const stats = new FrameStats();
    // 90 frames at 60 fps, 10 at 20 fps.
    for (let i = 0; i < 90; i++) stats.add(1000 / 60, 4);
    for (let i = 0; i < 10; i++) stats.add(50, 12);
    const s = stats.summary()!;
    expect(s.frames).toBe(100);
    expect(s.fpsP50).toBeCloseTo(60, 5);
    expect(s.fpsP5).toBeCloseTo(20, 5);
    expect(s.frameP95).toBe(50);
    expect(s.workP95).toBe(12);
    expect(formatFrames(s)).toBe('60 fps (median), 20 fps (slowest 5%), frame p95 50 ms, CPU p95 12 ms, last 100 frames in play');
  });

  it('leaves out pauses and keeps only the last FRAMES_KEPT frames', () => {
    const stats = new FrameStats();
    stats.add(PAUSE_MS, 1);
    stats.add(0, 1);
    expect(stats.summary()).toBeNull();
    for (let i = 0; i < FRAMES_KEPT; i++) stats.add(40, 30);
    for (let i = 0; i < FRAMES_KEPT; i++) stats.add(1000 / 60, 3);
    const s = stats.summary()!;
    expect(s.frames).toBe(FRAMES_KEPT);
    expect(s.fpsP5).toBeCloseTo(60, 5);
    // The last few: the overlay's.
    stats.add(100, 50);
    expect(stats.summary(2)!.frameP95).toBe(100);
    expect(stats.summary(2)!.frames).toBe(2);
  });

  it('says the resolution, the backbuffer and its last steps', () => {
    expect(formatScale(1.4697, 2822, 1587, [], false)).toBe('1.47 (2822x1587, 4.5 MP)');
    expect(formatScale(0.85, 1632, 918, [{ resolution: 1 }, { resolution: 0.85 }], false)).toBe('0.85 (1632x918, 1.5 MP, last steps 1 > 0.85)');
    expect(formatScale(2, 2560, 1600, [], true)).toBe('2 (2560x1600, 4.1 MP, held by ?res)');
  });
});

describe('StallLog', () => {
  const frames = (log: StallLog, n: number, ms: number, where = 'Act I 1:00') => {
    for (let i = 0; i < n; i++) log.add(ms, () => where);
  };

  it('has nothing to say without a stall', () => {
    const log = new StallLog();
    frames(log, 600, 1000 / 60);
    // Slow frames that don't add up to a stall, and one slow frame alone.
    frames(log, 2, 60);
    frames(log, 10, 1000 / 60);
    log.add(STALL_MS - 1, () => 'x');
    log.end();
    expect(log.count).toBe(0);
    expect(formatStalls(log)).toBe('none in play');
  });

  it('counts frames over 50 ms in a row as one stall, where it began, and keeps the longest', () => {
    const log = new StallLog(2);
    // 3 s at 5 fps as the boss comes, a frame on time, half a second at 10 fps, then a short one.
    frames(log, 15, 200, 'Act II 5:40, act boss up, art loading');
    frames(log, 1, 1000 / 60);
    frames(log, 5, 100, 'Act II 0:10');
    frames(log, 1, 1000 / 60);
    frames(log, 3, 90, 'Act III 2:00');
    log.end();
    expect(log.count).toBe(3);
    expect(log.totalMs).toBe(3000 + 500 + 270);
    expect(log.longest.map((s) => s.ms)).toEqual([3000, 500]);
    expect(log.longest[0]).toMatchObject({ frames: 15, worstMs: 200 });
    expect(formatStalls(log)).toBe('3 in play, 3.8 s in all; longest 3 s at 5 fps (Act II 5:40, act boss up, art loading), 0.5 s at 10 fps (Act II 0:10)');
  });

  it('takes a long gap for a pause, not a stall', () => {
    const log = new StallLog();
    log.add(STALL_PAUSE_MS, () => 'hidden');
    log.end();
    expect(log.count).toBe(0);
  });
});

describe('LiveText', () => {
  it('lets a readout changing every frame redraw at most every LIVE_TEXT_MS, and the latest value within it', () => {
    const live = new LiveText();
    const node = {};
    let shown = -1;
    let redraws = 0;
    // A kill every frame at 60 fps for 2 s, then none.
    for (let frame = 0; frame < 180; frame++) {
      const now = frame * (1000 / 60);
      const kills = Math.min(frame, 120);
      if (kills !== shown && live.due(node, now)) {
        shown = kills;
        redraws++;
        live.drew(node, now);
      }
    }
    expect(redraws).toBeLessThanOrEqual(Math.ceil(2000 / LIVE_TEXT_MS) + 1);
    expect(shown).toBe(120);
    // Each readout keeps its own time.
    expect(live.due({}, 0)).toBe(true);
  });
});
