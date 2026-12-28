// HOR-2716: the leaderboards page draws a run's skills on D2's three tree pages from src/landing/lbTrees.ts, a table the
// page can read without the game's kits. This holds it to the game: every class's skills and passives with their names
// and trees, and, with the extracted ui.json, each one's slot as the game's tree places it (tools/leaderboard/trees.ts).
// LB_TREES_WRITE=1 writes the table again.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, test, vi } from 'vitest';
// The Warlock's kit and icons (HOR-4429): the page's table has every class the server takes, his too.
vi.hoisted(() => void (process.env.D2S_WARLOCK = '1'));
import { layRows } from '../src/game/classes/warlockInstalled.ts';
import { kitFor } from '../src/game/classes/index.ts';
import { SHARED_PASSIVE_IDS } from '../src/game/classes/kit.ts';
import { LB_TREES } from '../src/landing/lbTrees.ts';
import { CLASSES } from '../src/leaderboard/rules.ts';
import { treesModule, treeTable } from '../tools/leaderboard/trees.ts';

const UI = fileURLToPath(new URL('../public/d2/ui.json', import.meta.url));
const WARLOCK = fileURLToPath(new URL('../public/d2/warlock.json', import.meta.url));
/** His rows of ui.json, where this extraction has him (a D2R install's Warlock part); his D2 slots are in them. */
const hisUi = (() => {
  try {
    const files = JSON.parse(readFileSync(WARLOCK, 'utf8'));
    return files?.installed === true ? files.rows.ui : null;
  } catch {
    return null;
  }
})();
const TABLE = fileURLToPath(new URL('../src/landing/lbTrees.ts', import.meta.url));

describe("the leaderboards page's skill trees", () => {
  test('every class: its own skills and passives on their trees, and its passives with the shared ones', () => {
    for (const cls of CLASSES) {
      const kit = kitFor(cls)!;
      const skills = kit.skills as Record<string, { name: string; tree: number }>;
      const passives = kit.passives as Record<string, { name: string; tree?: number }>;
      const { trees, passives: listed } = LB_TREES[cls];
      for (const e of trees) {
        const def = skills[e.id] ?? passives[e.id];
        if (e.id === 'telekinesis') continue;
        expect(def, `${cls} ${e.id}`).toBeDefined();
        expect(e.name).toBe(def.name);
        expect(e.kind).toBe(e.id in skills ? 'skill' : 'passive');
        if (def.tree) expect(e.page).toBe(def.tree);
      }
      // Every skill has its slot.
      for (const id of Object.keys(skills)) expect(trees.some((e) => e.id === id), `${cls} ${id}`).toBe(true);
      expect(listed.map((p) => p.id)).toEqual([...Object.keys(passives), ...SHARED_PASSIVE_IDS]);
      // No two on one slot.
      const at = trees.map((e) => `${e.page}:${e.row}:${e.column}`);
      expect(new Set(at).size).toBe(at.length);
      for (const e of trees) {
        expect(e.row).toBeGreaterThanOrEqual(1);
        expect(e.row).toBeLessThanOrEqual(6);
        expect(e.column).toBeGreaterThanOrEqual(1);
        expect(e.column).toBeLessThanOrEqual(3);
      }
    }
  });

  test.skipIf(!existsSync(UI) || !hisUi)("each slot is the game's, from the extracted ui.json (with his rows)", () => {
    const source = treesModule(treeTable(layRows(JSON.parse(readFileSync(UI, 'utf8')), hisUi) as Parameters<typeof treeTable>[0]));
    if (process.env.LB_TREES_WRITE === '1') writeFileSync(TABLE, source);
    expect(readFileSync(TABLE, 'utf8')).toBe(source);
  });
});
