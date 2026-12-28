// The leaderboards page's skill trees (HOR-2716): where each class's skills and passives sit on its three D2 tree pages,
// as the game's own skill tree places them (src/game/d2hud.ts layoutTree), for a page that has neither the game's kits
// nor, when the hosted files are off, ui.json. tests/leaderboardTrees.test.ts writes src/landing/lbTrees.ts from it
// (LB_TREES_WRITE=1) and holds that file to it. It reads the game; the page reads only the table.
//
// The rules, the game's: an icon that is one of the class's own D2 skills takes that skill's slot (skilldesc.txt
// SkillPage, SkillRow, SkillColumn, as ui.json's skillIcons has them); the rest take a free slot on their own tree, off
// D2's slots first, then below the skill they evolve from, in its column where they can, never the bottom row's close
// socket. Shared passives stay off the tree unless their icon is the class's own (the Sorceress's Telekinesis).
import { kitFor, type Kit } from '../../src/game/classes/index.ts';
import { SHARED_PASSIVE_IDS } from '../../src/game/classes/kit.ts';
import { CLASS_TREES } from '../../src/game/classes/trees.ts';
import { ICONS, SHARED_ITEMS, type UiManifest } from '../../src/game/ui.ts';
import { PASSIVES } from '../../src/game/upgrades.ts';
import { CLASSES, type LbClass } from '../../src/leaderboard/rules.ts';

/** d2hud.ts TREE: six rows of three on a page. */
const ROWS = 6;
const COLUMNS = 3;
const TREE_LEFT = 13;
const TREE_STEP_X = 69;
/** d2hud.ts TREE_CLOSE_X: the x of each page's close socket, by class and page. */
const TREE_CLOSE_X: Record<LbClass, [number, number, number]> = {
  amazon: [171, 100, 15],
  sorceress: [15, 15, 171],
  necromancer: [15, 171, 15],
  paladin: [15, 100, 15],
  barbarian: [171, 15, 171],
  druid: [171, 171, 171],
  assassin: [100, 171, 15],
  // The game's tree has no close of his own: it falls back to the Sorceress's (d2hud.ts treeCloseX).
  warlock: [15, 15, 171],
};
const closeColumn = (cls: LbClass, page: number) => Math.floor((TREE_CLOSE_X[cls][page - 1] - TREE_LEFT) / TREE_STEP_X) + 1;

export interface TreeEntry {
  id: string;
  /** The game's English name for it. */
  name: string;
  kind: 'skill' | 'passive';
  page: 1 | 2 | 3;
  row: number;
  column: number;
  /** The D2 skill whose icon it wears (ui.json skillIcons.skills). */
  icon: string;
}

export interface PassiveEntry {
  id: string;
  name: string;
  /** A D2 skill's icon, or a D2 item's picture (ui.json itemIcons) for the shared ones. */
  icon: { skill: string } | { item: string };
}

export interface ClassTable {
  trees: TreeEntry[];
  /** Every passive the class can take, its own and the shared ones, in the game's order. */
  passives: PassiveEntry[];
}

/** Each class's tree slots and passives, from the game's kits and ui.json's D2 slots. */
export function treeTable(manifest: Pick<UiManifest, 'skillIcons'>): Record<LbClass, ClassTable> {
  const out = {} as Record<LbClass, ClassTable>;
  for (const cls of CLASSES) {
    const kit = kitFor(cls);
    if (!kit) throw new Error(`no kit for ${cls}`);
    out[cls] = { trees: layout(cls, kit, manifest), passives: passivesOf(cls, kit) };
  }
  return out;
}

function passivesOf(cls: LbClass, kit: Kit): PassiveEntry[] {
  const own = Object.entries(kit.passives as Record<string, { name: string }>).map(([id, def]) => ({ id, name: def.name, icon: { skill: ICONS[id as keyof typeof ICONS] } }));
  const shared = SHARED_PASSIVE_IDS.map((id) => {
    // gameIcon: a shared passive is a D2 item, but where ICONS names one of the Sorceress's own (Telekinesis).
    const icon = cls === 'sorceress' && ICONS[id] ? { skill: ICONS[id] } : { item: SHARED_ITEMS[id] };
    return { id, name: PASSIVES[id].name, icon };
  });
  return [...own, ...shared];
}

function layout(cls: LbClass, kit: Kit, manifest: Pick<UiManifest, 'skillIcons'>): TreeEntry[] {
  const icons = manifest.skillIcons.skills;
  const charclass = CLASS_TREES[cls].charclass;
  const key = (page: number, row: number, column: number) => `${page}:${row}:${column}`;
  const d2 = new Set(Object.values(icons).filter((i) => i.sheet === charclass && i.page).map((i) => key(i.page, i.row, i.column)));
  const taken = new Set<string>();
  const slots = new Map<string, { page: 1 | 2 | 3; row: number; column: number }>();
  const place = (id: string, at: { page: 1 | 2 | 3; row: number; column: number }) => {
    slots.set(id, at);
    taken.add(key(at.page, at.row, at.column));
  };
  const skills = kit.skills as Record<string, { name: string; tree: 1 | 2 | 3; evolution?: { into: string } }>;
  const passives = kit.passives as Record<string, { name: string; tree?: 1 | 2 | 3 }>;
  const own = [...Object.keys(skills), ...Object.keys(passives)];
  const treeOf = (id: string) => (id in skills ? skills[id].tree : passives[id]?.tree);
  const iconOf = (id: string) => ICONS[id as keyof typeof ICONS];
  const unplaced: string[] = [];
  for (const id of [...own, ...SHARED_PASSIVE_IDS]) {
    const info = icons[iconOf(id)];
    const tree = treeOf(id);
    const d2Slot = info && info.sheet === charclass && info.page > 0 && (!tree || tree === info.page);
    if (d2Slot && !taken.has(key(info.page, info.row, info.column))) place(id, { page: info.page as 1 | 2 | 3, row: info.row, column: info.column });
    else if (own.includes(id)) unplaced.push(id);
  }
  for (const id of unplaced) {
    const page = treeOf(id);
    if (!page) continue;
    const from = Object.keys(skills).find((base) => skills[base].evolution?.into === id);
    const base = from && slots.get(from);
    const want = base && base.page === page ? { row: base.row + 1, column: base.column } : { row: 1, column: 1 };
    let best: { page: 1 | 2 | 3; row: number; column: number } | null = null;
    let bestScore = Infinity;
    for (let row = 1; row <= ROWS; row++) {
      for (let column = 1; column <= COLUMNS; column++) {
        const k = key(page, row, column);
        if (taken.has(k) || (row === ROWS && column === closeColumn(cls, page))) continue;
        const above = base && row <= base.row ? 10 : 0;
        const score = (d2.has(k) ? 100 : 0) + above + Math.abs(row - want.row) + 2 * Math.abs(column - want.column);
        if (score < bestScore) {
          bestScore = score;
          best = { page, row, column };
        }
      }
    }
    if (best) place(id, best);
  }
  const name = (id: string) => (id in skills ? skills[id].name : (passives[id]?.name ?? PASSIVES[id as keyof typeof PASSIVES].name));
  return [...slots.entries()]
    .map(([id, at]) => ({ id, name: name(id), kind: (id in skills ? 'skill' : 'passive') as TreeEntry['kind'], ...at, icon: iconOf(id) }))
    .sort((a, b) => a.page - b.page || a.row - b.row || a.column - b.column);
}

/** src/landing/lbTrees.ts as written from the table. */
export function treesModule(table: Record<LbClass, ClassTable>): string {
  const lines = [
    '// Written by tests/leaderboardTrees.test.ts from tools/leaderboard/trees.ts (LB_TREES_WRITE=1 npx vitest run',
    "// tests/leaderboardTrees.test.ts): each class's skill tree slots as the game's tree places them, and its passives,",
    '// for the leaderboards page (HOR-2716), which has no kits. Never edit it by hand; the test holds it to the game.',
    "import type { LbClass } from '../leaderboard/rules.ts';",
    '',
    'export interface TreeEntry {',
    '  id: string;',
    '  name: string;',
    "  kind: 'skill' | 'passive';",
    '  page: 1 | 2 | 3;',
    '  row: number;',
    '  column: number;',
    '  icon: string;',
    '}',
    '',
    'export interface PassiveEntry {',
    '  id: string;',
    '  name: string;',
    '  icon: { skill: string } | { item: string };',
    '}',
    '',
    'export const LB_TREES: Record<LbClass, { trees: TreeEntry[]; passives: PassiveEntry[] }> = {',
  ];
  for (const cls of CLASSES) {
    lines.push(`  ${cls}: {`, '    trees: [');
    for (const e of table[cls].trees) lines.push(`      ${JSON.stringify(e)},`);
    lines.push('    ],', '    passives: [');
    for (const p of table[cls].passives) lines.push(`      ${JSON.stringify(p)},`);
    lines.push('    ],', '  },');
  }
  lines.push('};', '');
  return lines.join('\n');
}
