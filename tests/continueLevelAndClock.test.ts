// HOR-2114: one level for a saved run wherever it's named (the Esc menu's line, the waypoint's Continue row, the
// campfire), the one CONTINUE gives.
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import type { SavedRun } from '../src/game/resume.ts';
import { continueLevel, exitNote } from '../src/game/runSave.ts';
import { waypointStarts } from '../src/game/waypointStarts.ts';

const read = (path: string) => new TextDecoder().decode(readFileSync(path));

describe("a saved run's level", () => {
  test("is CONTINUE's: the saved run's, as restoreRun sets the hero's", () => {
    const resume = read('src/game/resume.ts');
    expect(resume).toContain('build.level = player.level = saved.run.level;');
    expect(continueLevel({ run: { level: 15 } } as SavedRun)).toBe(15);
  });

  test("the Esc menu's line and the waypoint's Continue row name the same level", () => {
    const run = { act: 1, difficulty: 'normal', run: { level: 15 } } as SavedRun;
    const note = exitNote({ act: 'I', level: continueLevel(run) });
    const row = waypointStarts({ name: 'Sorceress', saved: { act: run.act - 1, difficulty: 'Normal', level: continueLevel(run) }, open: ['normal'], kept: () => null, terror: null })
      .tabs[0].rows.find((r) => r.start.kind === 'continue');
    expect(note).toBe('CONTINUE starts Act I over from its start, at level 15. Your items and gold are kept.');
    expect(row?.line?.text).toBe('Normal, level 15');
  });

  test('every line of it in Game.ts reads continueLevel, none the run’s level of its own', () => {
    const game = read('src/game/Game.ts');
    expect(game).toContain('return tierExitNote(run.run.terror, continueLevel(run));');
    expect(game).toContain("return exitNote(run && { act: ACTS[run.act - 1].numeral, level: continueLevel(run) });");
    expect(game.match(/DIFFICULTY_NAMES\[run\.difficulty\], level: continueLevel\(run\)(?: \}|, tier)/g)).toHaveLength(1);
    // The waypoint's CONTINUE, whose name says a replay (HOR-1333).
    expect(game).toContain('difficulty: savedName(run), level: continueLevel(run), tier');
    expect(game).not.toMatch(/DIFFICULTY_NAMES\[run\.difficulty\], level: run\.run\.level/);
  });
});
