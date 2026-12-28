// A run's hero on the leaderboards page (HOR-2716) laid out as D2 lays out a character: her gear on the inventory's
// paper doll, her skills on the class's three skill tree pages, her numbers on the character screen's boxes. D2's
// places, as the game's own screens use them (src/game/d2hud.ts BODY_LOCS, STAT_BOXES, STAT_ROWS, TREE): the art is the
// site's hosted d2/ when it's there, and the page draws the same boxes without it. Pure: no DOM, so tests hold it.
import type { CharmRecord, GearRecord, HeroRecord, MercRecord } from '../leaderboard/record.ts';
import type { PackedItem } from '../leaderboard/pack.ts';
import { CHARM_CELLS, CHARM_HEIGHTS, MERC_LEFT_HAND, MERC_SLOTS, mercPickClass, type LbClass, type LbMercSlot, type LbSlot } from '../leaderboard/rules.ts';
import { LB_TREES, type PassiveEntry, type TreeEntry } from './lbTrees.ts';
import { modName } from './lbShape.ts';

/** A box on a D2 panel: x, y, width, height in the panel's 320-wide art. */
export type Rect = [number, number, number, number];

/** D2's panels are 320 by 432. */
export const PANEL = { width: 320, height: 432 } as const;

// ---- The paper doll ------------------------------------------------------------------------------------------------

/** The game's slots on D2's body locations (inventory.txt; d2hud.ts BODY_LOCS). */
export const BODY_LOCS: Record<LbSlot, string> = {
  weapon: 'rArm',
  shield: 'lArm',
  head: 'head',
  amulet: 'neck',
  body: 'torso',
  gloves: 'gloves',
  ring1: 'rHand',
  ring2: 'lHand',
  belt: 'belt',
  boots: 'feet',
};

/**
 * D2's paper doll boxes in the inventory panel's art (inventory.txt, as ui.json's inventory.slots has them): the weapon
 * left, the helm top centre with the amulet beside it, the armour centre, the shield right, gloves, a ring, the belt, a
 * ring and the boots along the bottom. The page uses ui.json's own when it loads.
 */
export const DOLL_SLOTS: Record<string, Rect> = {
  rArm: [20, 47, 55, 112],
  torso: [133, 77, 56, 82],
  lArm: [251, 47, 55, 112],
  head: [135, 8, 54, 51],
  neck: [209, 35, 23, 24],
  rHand: [95, 180, 23, 24],
  lHand: [209, 180, 23, 24],
  belt: [136, 179, 52, 25],
  feet: [252, 182, 54, 52],
  gloves: [21, 181, 54, 53],
};
/** The doll's part of the inventory panel: down to under the boots, above the grid. */
export const DOLL_HEIGHT = 242;

/** The slots in the doll's reading order (top to bottom, left to right), for the keyboard and a screen reader. */
export const DOLL_ORDER: LbSlot[] = ['head', 'amulet', 'weapon', 'body', 'shield', 'gloves', 'ring1', 'belt', 'ring2', 'boots'];

export interface DollSlot {
  slot: LbSlot;
  rect: Rect;
  gear: GearRecord | null;
}

/** Every slot of the doll, worn or empty, in DOLL_ORDER, on `slots`' boxes. */
export function paperDoll(gear: GearRecord[], slots: Record<string, Rect> = DOLL_SLOTS): DollSlot[] {
  return DOLL_ORDER.map((slot) => ({ slot, rect: slots[BODY_LOCS[slot]] ?? DOLL_SLOTS[BODY_LOCS[slot]], gear: gear.find((g) => g.slot === slot) ?? null }));
}

// ---- The Charms window (HOR-1367) -----------------------------------------------------------------------------------

/**
 * The Charms window's 8×4 grid as the game draws it (d2hud.ts CHARM_PIECES, CHARMS_GRID): the inventory panel's own grid
 * art, its left 8×4 cells with the frame's left and top edges, then the frame's right edge, its bottom edge and the
 * corner, each cut from the same inventory.png; the cells six and five pixels in, 29 apiece.
 */
const CHARM_CUT = 4 + CHARM_CELLS.columns * 29;
export const CHARM_FRAME = {
  width: CHARM_CUT + 5,
  height: 125,
  pieces: [
    { at: [0, 0], from: [13, 250, CHARM_CUT, 120] },
    { at: [CHARM_CUT, 0], from: [307, 250, 5, 120] },
    { at: [0, 120], from: [13, 370, CHARM_CUT, 5] },
    { at: [CHARM_CUT, 120], from: [307, 370, 5, 5] },
  ] as { at: [number, number]; from: Rect }[],
  grid: { x: 6, y: 5, cell: 29 },
} as const;

/** Each charm of her window on its cells' box in CHARM_FRAME, one cell wide and its base's cells tall; one off the grid is left off. */
export function charmCells(charms: CharmRecord[]): { charm: CharmRecord; rect: Rect }[] {
  const { x, y, cell } = CHARM_FRAME.grid;
  return charms.flatMap((charm) => {
    const [col, row] = charm.at;
    const height = CHARM_HEIGHTS[charm.item.b] ?? 1;
    if (col >= CHARM_CELLS.columns || row + height > CHARM_CELLS.rows) return [];
    return [{ charm, rect: [x + col * cell, y + row * cell, cell, height * cell] as Rect }];
  });
}

/** items.json's inventory pictures (tools/extract-items.ts): by base, and the uniques with their own. */
export interface ItemsManifest {
  bases: Record<string, { inv: { file: string; width: number; height: number }[] }>;
  uniques: Record<string, { inv: { file: string; width: number; height: number }[] }>;
  /** HOR-174's set items, in an extraction that has them. */
  sets?: Record<string, { inv: { file: string; width: number; height: number }[] }>;
}

/**
 * The inventory picture an item shows (itemArt.ts itemIcon): a unique's or set item's own, else its base's; a ring or amulet keeps
 * one of its base's looks for life, picked by its id as the game picks it. Null when the files don't have it: the page
 * writes its name instead.
 */
export function itemPicture(p: PackedItem, items: ItemsManifest | null) {
  if (!items) return null;
  if (p.r === 'u' && items.uniques[p.n]?.inv[0]) return items.uniques[p.n].inv[0];
  if (p.r === 's' && items.sets?.[p.n]?.inv[0]) return items.sets[p.n].inv[0];
  const looks = items.bases[p.b]?.inv;
  if (!looks?.length) return null;
  return looks[lookOf(p.i) % looks.length];
}

/** itemArt.ts look: the same string hash, so a ring wears the look it wears in the game. */
export function lookOf(id: string) {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h;
}

// ---- The skill trees -----------------------------------------------------------------------------------------------

/** d2hud.ts TREE: the first slot's corner on a tree page, and the steps between slots. Icons are 48 square. */
export const TREE = { left: 13, top: 22, stepX: 69, stepY: 68, icon: 48 } as const;
/** d2hud.ts TABS: each page's tab on the art's right, from the top (page 3 at the top, as D2 stacks them). */
export const TREE_TABS: Record<1 | 2 | 3, number> = { 3: 108, 2: 214, 1: 322 };

export interface TreeSlot extends TreeEntry {
  /** Her level in it, or null where she hasn't it. */
  level: number | null;
  /** The modifier option she ran with on it (HOR-3048), its English name, or null with none. */
  mod: string | null;
  x: number;
  y: number;
}

/**
 * The class's three tree pages with her levels on them: every skill and passive the game's tree shows (lbTrees.ts), hers
 * lit with their level, the rest dimmed. `extra` is what she holds that has no slot (none, unless the game adds one
 * before the table is written again).
 */
export function treePages(cls: LbClass, hero: Pick<HeroRecord, 'skills' | 'passives'>) {
  const levels = new Map<string, number>([...hero.skills, ...hero.passives].map((s) => [s.id, s.level]));
  const mods = heroMods(hero);
  const table = LB_TREES[cls]?.trees ?? [];
  const pages = ([1, 2, 3] as const).map((page) => ({
    page,
    slots: table
      .filter((e) => e.page === page)
      .map((e): TreeSlot => ({ ...e, level: levels.get(e.id) ?? null, mod: mods.get(e.id) ?? null, x: TREE.left + (e.column - 1) * TREE.stepX, y: TREE.top + (e.row - 1) * TREE.stepY })),
  }));
  const placed = new Set(table.map((e) => e.id));
  const extra = hero.skills.filter((s) => !placed.has(s.id));
  return { pages, extra };
}

export interface PassiveSlot extends PassiveEntry {
  level: number | null;
  /** The Paladin's auras' option she ran with (HOR-3048), its English name, or null. */
  mod: string | null;
}

/** The modifier option on each of her skills and passives (HOR-3048), by id, as its English name. */
export function heroMods(hero: Pick<HeroRecord, 'skills' | 'passives'>) {
  const out = new Map<string, string>();
  for (const s of [...hero.skills, ...hero.passives]) if (s.mod) out.set(s.id, modName(s.id, s.mod));
  return out;
}

/** Her passives in their own row, the game's order: each she holds with its level, and the class's others dimmed. */
export function passiveRow(cls: LbClass, hero: Pick<HeroRecord, 'passives'>): PassiveSlot[] {
  const levels = new Map(hero.passives.map((p) => [p.id, p.level]));
  const mods = heroMods({ skills: [], passives: hero.passives });
  const known = LB_TREES[cls]?.passives ?? [];
  const out: PassiveSlot[] = known.map((p) => ({ ...p, level: levels.get(p.id) ?? null, mod: mods.get(p.id) ?? null }));
  // One the table hasn't (an older or newer game's): still hers, without an icon.
  for (const p of hero.passives) if (!known.some((k) => k.id === p.id)) out.push({ id: p.id, name: p.name, icon: { skill: '' }, level: p.level, mod: mods.get(p.id) ?? null });
  return out;
}

/** A D2 skill icon's place on its sheet (ui.json skillIcons): the sheet's file and the frame's offset, dimmed or not. */
export interface SkillIcons {
  size: number;
  sheets: Record<string, { file: string; columns: number }>;
  skills: Record<string, { sheet: string; frame: number }>;
}

/** Where skill `icon`'s picture is (ui.ts skillIcon): its sheet and the background offset; `dim` is the pressed frame. */
export function iconSpot(icons: SkillIcons | null, icon: string, dim = false) {
  const info = icons?.skills[icon];
  const sheet = info && icons.sheets[info.sheet];
  if (!info || !sheet) return null;
  const frame = info.frame + (dim ? 1 : 0);
  return { file: sheet.file, x: -(frame % sheet.columns) * icons.size, y: -Math.floor(frame / sheet.columns) * icons.size };
}

// ---- The character screen ------------------------------------------------------------------------------------------

// d2hud.ts STAT_BOXES: a label box and its value boxes, down the left (the attributes) and the right.
const leftRow = (y: number) => ({ label: [10, y, 65, 19] as Rect, values: [[76, y, 39, 19] as Rect] });
const wideRow = (y: number) => ({ label: [161, y, 98, 19] as Rect, values: [[260, y, 50, 19] as Rect] });
const midRow = (y: number) => ({ label: [161, y, 109, 19] as Rect, values: [[271, y, 39, 19] as Rect] });
const pairRow = (y: number) => ({ label: [161, y, 69, 19] as Rect, values: [[231, y, 39, 19], [271, y, 39, 19]] as Rect[] });
const resistRow = (y: number) => ({ label: [174, y, 96, 19] as Rect, values: [[271, y, 39, 19] as Rect] });

/**
 * Each of the game's stats on D2's box for it (d2hud.ts STAT_ROWS, HOR-1026): Defense on its own (HOR-5089), and a
 * record from before it had one its Damage Reduced there (characterSheet); Magic Find on Stamina's.
 */
export const SHEET_ROWS: Record<string, { label: Rect; values: Rect[] }> = {
  Strength: leftRow(82),
  Dexterity: leftRow(144),
  Vitality: leftRow(230),
  Energy: leftRow(292),
  Damage: wideRow(82),
  'Attack Damage': wideRow(106),
  // A record's Weapon Damage (HOR-8649) takes Attack Damage's box, as the game's panel gives it (characterSheet).
  'Weapon Damage': wideRow(106),
  'Faster Cast Rate': midRow(144),
  'Faster Run/Walk': midRow(168),
  Defense: midRow(192),
  'Damage Reduced': midRow(192),
  'Magic Find': pairRow(230),
  Life: pairRow(254),
  Mana: pairRow(292),
  'Fire Resistance': resistRow(331),
  'Cold Resistance': resistRow(355),
  'Lightning Resistance': resistRow(379),
  'Poison Resistance': resistRow(403),
};

/** d2hud.ts HEADER: the name, the class, the level, the experience and the next level's, across the top. */
export const SHEET_HEADER: Record<'name' | 'class' | 'level' | 'experience' | 'next', Rect> = {
  name: [10, 8, 173, 19],
  class: [192, 8, 118, 19],
  level: [10, 31, 45, 37],
  experience: [63, 31, 120, 37],
  next: [192, 31, 118, 37],
};

/** The resistances in D2's own words for their boxes ("Fire Resist"), and each in its element's D2 colour. */
export const RESISTS: Record<string, { label: string; color: 'red' | 'blue' | 'yellow' | 'green' }> = {
  'Fire Resistance': { label: 'Fire Resist', color: 'red' },
  'Cold Resistance': { label: 'Cold Resist', color: 'blue' },
  'Lightning Resistance': { label: 'Lightning Resist', color: 'yellow' },
  'Poison Resistance': { label: 'Poison Resist', color: 'green' },
};

/** D2's text colours (ui.json textColors) the sheet and the boxes use. */
export const D2_COLORS = { white: '#ffffff', red: '#ff4d4d', blue: '#6969ff', yellow: '#ffff64', green: '#00ff00', gold: '#c7b377', grey: '#8a8a8a' } as const;

export interface SheetBox {
  rect: Rect;
  text: string;
  /** A label (centred, in the label font) or a value. */
  kind: 'label' | 'value';
  color: keyof typeof D2_COLORS;
  /** The row it is: its label's English (which the game's table translates) and its whole value, for its hover. */
  stat: string;
  value: string;
}

/**
 * Her stats on D2's character screen: each with a box of its own there, its label in it and its value beside
 * ("2521 / 2521" split over Life's two boxes, as D2 shows current and maximum); a resistance's label in its element's
 * colour and its value red below zero (HOR-1026); a box of one holds a value's number, the row's hover the whole of
 * it. `rest` is every other row, in the record's order, for the list under
 * the screen.
 */
export function characterSheet(stats: HeroRecord['stats']) {
  const boxes: SheetBox[] = [];
  const rest: HeroRecord['stats'] = [];
  // Defense's box holds Damage Reduced only on a record from before Defense was its own stat (HOR-5089).
  const defense = stats.some((row) => row.label === 'Defense' && row.value);
  // Attack Damage's box holds a record's Weapon Damage where it has one (HOR-8649), its Attack Damage then in the list.
  const weapon = stats.some((row) => row.label === 'Weapon Damage' && row.value);
  for (const row of stats) {
    const moved = (defense && row.label === 'Damage Reduced') || (weapon && row.label === 'Attack Damage');
    const at = moved ? undefined : SHEET_ROWS[row.label];
    if (!at || !row.value) {
      if (row.value) rest.push(row);
      continue;
    }
    const resist = RESISTS[row.label];
    const of = { stat: row.label, value: row.value };
    boxes.push({ rect: at.label, text: resist?.label ?? row.label, kind: 'label', color: resist?.color ?? 'white', ...of });
    // A box of one holds the number: "28% shorter cooldowns" shows 28%, the hover has the rest.
    const parts = at.values.length > 1 ? row.value.split(' / ') : [/^[+-]?\d/.test(row.value) ? row.value.split(' ')[0] : row.value];
    at.values.forEach((rect, i) => {
      const text = parts[i];
      if (text === undefined) return;
      boxes.push({ rect, text, kind: 'value', color: resist && /^-\d/.test(text) ? 'red' : 'white', ...of });
    });
  }
  return { boxes, rest };
}

/** A number as the character screen writes it: whole digits, no separators, as D2's. */
export const sheetNumber = (n: number) => String(Math.floor(n));

// ---- Her mercenary: D2's hireling panel (HOR-2716) -----------------------------------------------------------------

/**
 * D2's hireling panel, NpcInv (320 by 432), as the game's own lays it out (d2hud.ts NPC_*, mercGear.ts HIRELING_SLOT):
 * his four slots at inventory.txt's Hireling2 rectangles (hirelings.json's `slots` when it loads) and his amulet's and
 * rings' at the game's (HOR-8679), his name and type,
 * the hero's experience and level (his are hers), four rows a side, his two picks and his life in the band at the foot,
 * and his type's portrait over his weapon's slot, as the game's run view draws it.
 */
export const NPC = {
  // The amulet and rings (HOR-8679) at the game's own boxes for them (mercGear.ts JEWEL_SLOTS), which hirelings.json lacks.
  slots: { weapon: [20, 47, 55, 112], head: [135, 8, 54, 51], body: [133, 77, 56, 82], shield: [251, 47, 55, 112], amulet: [209, 35, 23, 24], ring1: [95, 135, 23, 24], ring2: [209, 135, 23, 24] } as Record<LbMercSlot, Rect>,
  /** hirelings.json's names for the slots: D2's four alone. */
  slotKeys: { weapon: 'rightArm', head: 'head', body: 'torso', shield: 'leftArm', amulet: 'neck', ring1: 'rHand', ring2: 'lHand' } as Record<LbMercSlot, string>,
  header: { name: [6, 199, 151, 18], type: [162, 199, 152, 18], experience: [7, 222, 121, 29], level: [137, 222, 48, 29], next: [193, 222, 120, 29] } as Record<'name' | 'type' | 'experience' | 'level' | 'next', Rect>,
  rows: [265, 289, 313, 337],
  rowHeight: 19,
  left: { label: [7, 98], value: [107, 50] },
  right: { label: [164, 98], value: [264, 50] },
  picks: [
    [10, 377, 48, 48],
    [86, 377, 48, 48],
  ] as Rect[],
  pickLevel: { dx: 50, dy: 14, width: 24, height: 20 },
  life: [164, 384, 104, 34] as Rect,
  face: [24, 4, 46, 41] as Rect,
} as const;

/**
 * His slots on the panel: the four, or three for a type with no left hand (the Desert Mercenary's spear; the Rogue's
 * holds her quiver, HOR-9426), then the amulet and two rings (HOR-8679).
 */
export function mercDoll(merc: Pick<MercRecord, 'type' | 'gear'>, slots?: Record<string, { x: number; y: number; width: number; height: number }>) {
  return MERC_SLOTS.filter((slot) => slot !== 'shield' || MERC_LEFT_HAND.includes(merc.type)).map((slot) => {
    const r = slots?.[NPC.slotKeys[slot]];
    return { slot, rect: (r ? [r.x, r.y, r.width, r.height] : NPC.slots[slot]) as Rect, gear: merc.gear.find((g) => g.slot === slot) ?? null };
  });
}

/** His panel's eight rows, as the game's: Strength, Dexterity, Damage and Defense down the left, his resistances the right. */
export function mercRows(merc: Pick<MercRecord, 'stats'>) {
  const s = merc.stats;
  const left = (i: number, label: string, value: string) => ({ label, value, color: 'white' as const, labelColor: 'white' as const, labelRect: [NPC.left.label[0], NPC.rows[i], NPC.left.label[1], NPC.rowHeight] as Rect, valueRect: [NPC.left.value[0], NPC.rows[i], NPC.left.value[1], NPC.rowHeight] as Rect });
  const right = (i: number, label: string, value: number, labelColor: keyof typeof D2_COLORS) => ({ label, value: `${value}%`, color: value < 0 ? ('red' as const) : ('white' as const), labelColor, labelRect: [NPC.right.label[0], NPC.rows[i], NPC.right.label[1], NPC.rowHeight] as Rect, valueRect: [NPC.right.value[0], NPC.rows[i], NPC.right.value[1], NPC.rowHeight] as Rect });
  const thousands = (n: number) => (s.damage[1] >= 10_000 ? `${Math.round(n / 1000)}k` : String(n));
  return [
    left(0, 'Strength', String(s.strength)),
    left(1, 'Dexterity', String(s.dexterity)),
    { ...left(2, 'Damage', `${thousands(s.damage[0])}-${thousands(s.damage[1])}`), whole: `${s.damage[0]}-${s.damage[1]}` },
    left(3, 'Defense', String(s.defense)),
    right(0, 'Fire Resist', s.resist.fire, 'red'),
    right(1, 'Cold Resist', s.resist.cold, 'blue'),
    right(2, 'Lightning Resist', s.resist.lightning, 'yellow'),
    right(3, 'Poison Resist', s.resist.poison, 'green'),
  ];
}

/** A pick's icon: the skill tree's for the class whose skill it is (the Rogue's are the Amazon's, Jab too). */
export function mercPickIcon(merc: Pick<MercRecord, 'type'>, id: string): string | null {
  const table = LB_TREES[mercPickClass(merc.type, id)];
  const entry = table?.trees.find((e) => e.id === id);
  if (entry) return entry.icon;
  const passive = table?.passives.find((p) => p.id === id);
  return passive && 'skill' in passive.icon ? passive.icon.skill : null;
}
