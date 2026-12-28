// HOR-7297: a Terror tier's death screen showed no run table: its fourth menu line (REPLAY TERROR) and its wrapping
// "Lost: Terror N" line left no room. The menu's lines now close up, as far as MENU_STEPS goes, until the table fits.
// Read from the source: screens.ts draws on a canvas and doesn't load outside a browser.
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';

const source = readFileSync('src/game/frontend/screens.ts', 'utf8');
const steps = (source.match(/const MENU_STEPS = \[([\d, ]+)\] as const;/)?.[1] ?? '').split(',').map(Number);

describe("the end screens' menu makes room for the run's table (HOR-7297)", () => {
  test('it starts at D2 spacing and closes up in steps, never below what the options menus use', () => {
    expect(steps[0]).toBe(52);
    for (let i = 1; i < steps.length; i++) expect(steps[i]).toBeLessThan(steps[i - 1]);
    expect(steps.at(-1)).toBeGreaterThanOrEqual(32);
  });

  test('the ending screen picks the first step that fits the table, wanting two rows at least', () => {
    // And the run's peak DPS row under the sources when there is one (HOR-9422).
    expect(source).toContain('const want = Math.max(2, Math.min(TABLE_ROWS, view.damage?.length ?? 0) + peak);');
    expect(source).toContain('MENU_STEPS.find((s) => fitAt(s * scale) >= want)');
  });
});
