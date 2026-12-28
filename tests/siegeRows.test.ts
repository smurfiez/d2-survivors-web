// The Siege on the waypoint and in its field (HOR-8155): its two rows on Act V's tab, opened as the design has them,
// and Terror's waves without the hold.
import { describe, expect, it } from 'vitest';
import { INFERNAL_LABEL, INFERNAL_ROW_OPENS, SIEGE_LABEL, SIEGE_OPENS, waypointStarts, type WaypointInput } from '../src/game/waypointStarts.ts';
import { nextWave, startWaves, WAVE_SECONDS } from '../src/game/terrorWaves.ts';

const base: WaypointInput = { name: 'Sorceress', saved: null, open: ['normal', 'nightmare', 'hell'], kept: () => 90, terror: null };
const rows = (siege: WaypointInput['siege']) => waypointStarts({ ...base, siege }).tabs[4].rows.filter((r) => r.start.kind === 'siege');

describe("The Siege's rows", () => {
  it("are greyed before Hell's Baal, saying what opens them", () => {
    const [siege, infernal] = rows(null);
    expect([siege.label, siege.open, siege.line?.text]).toEqual([SIEGE_LABEL, false, SIEGE_OPENS]);
    expect([infernal.label, infernal.open]).toEqual([INFERNAL_LABEL, false]);
  });

  it('open The Siege with the tiers, The Infernal Siege only once 25 minutes of it have', () => {
    const [siege, infernal] = rows({ level: 90, best: null, infernal: false });
    expect(siege.open).toBe(true);
    expect(siege.start).toEqual({ kind: 'siege', infernal: false });
    expect(siege.line?.text).toBe('Your level-90 Sorceress · from Terror 1');
    expect([infernal.open, infernal.line?.text]).toEqual([false, INFERNAL_ROW_OPENS]);
    const [best, opened] = rows({ level: 90, best: 'Best: Terror 87 · 52:10', infernal: true });
    expect(best.line?.text).toBe('Best: Terror 87 · 52:10');
    expect(opened.open).toBe(true);
    expect(opened.start).toEqual({ kind: 'siege', infernal: true });
  });

  it('stand before the Training Ground, and none on a page without them', () => {
    const tab = waypointStarts({ ...base, siege: { level: 9, best: null, infernal: false }, training: null }).tabs[4].rows.map((r) => r.start.kind);
    expect(tab).toEqual(['siege', 'siege', 'training']);
    expect(rows(undefined)).toEqual([]);
  });
});

describe("The Siege's waves", () => {
  it('follow once a wave has all come in, whatever stands, where a tier holds them', () => {
    const held = startWaves(10, 0, 0);
    const free = startWaves(10, 0, 0);
    for (const w of [held, free]) w.sent = w.size;
    const crowd = held.size;
    expect(nextWave(held, crowd, 0, WAVE_SECONDS)).toBe(false);
    expect(nextWave(free, crowd, 0, WAVE_SECONDS, 0, crowd, false)).toBe(true);
    // Never before it has all come in, nor sooner than a wave takes.
    const early = startWaves(10, 0, 0);
    expect(nextWave(early, 0, 0, WAVE_SECONDS, 0, 0, false)).toBe(false);
  });
});
