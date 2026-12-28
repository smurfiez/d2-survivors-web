// The HUD's buff row (HOR-8235; the owner, 14 Dec: "do 8235 but make sure has good ui ux"): every good effect on the
// hero that the skill strip doesn't already show, beside the debuff row's bad ones (debuffs.ts). A player asked to see
// every aura and buff on the hero, the mercenary's and a weapon swap's too.
// D2 1.14 draws no state icons, so each wears the D2 skill icon of what casts it (the debuff row's rule, HOR-1722), a
// shrine its own state overlay from D2 (the one over her head) and a potion its belt picture. Read, never made: the run
// asks every frame, and nothing here touches the sim, so online replays are untouched.
//
// What shows:
//  - every timed effect on her: a shrine's, Akara's Antidote and Thawing Potions, the warcries (her own or her gear's),
//    Holy Shield, the Sorceress's armors, Blade Shield, the Iron Wolf's Enchant, and her gear's procs and charges
//    (gearSkills.ts gearBuffs, HOR-9010);
//  - every aura on her that isn't her own learned aura: her mercenary's and his gear's while she stands in its reach, and
//    her gear's. Her own auras are on the skill strip with their levels: a Paladin's eight at once would fill the row
//    with what it already says. One stronger than her own shows, as it's the one that counts.
// Left out: stacks of a few seconds that change with each blow (Frenzy, Maul, Solar Creeper, the charge-ups), which would
// flicker, and always-on passives, which the strip shows.
//
// The order is fixed (BUFF_ORDER), so the icons don't move as they tick or are cast again: timed ones first, then the
// auras. At most BUFF_CAP show; the rest go in one "+N" icon (d2hud.ts buffs).
import { CLASS_PASSIVES } from './classes/index.ts';
import { heroWarcries } from './classes/barbarian.ts';
import { bladeShieldEnds } from './classes/assassin.ts';
import { heroAuras, holyShieldOn } from './classes/paladin.ts';
import { armorOn } from './classes/sorceress.ts';
import { gearBuffs } from './gearSkills.ts';
import { debuffSeconds } from './debuffs.ts';
import { mercEnchantEnds } from './mercs/ironWolf.ts';
import { RESIST_POTIONS, type ResistPotion } from './potionStates.ts';
import { ICONS } from './ui.ts';
import type { HoverLine } from './cardLayout.ts';
import type { PassiveDef } from './classes/kit.ts';
import type { PassiveId, World } from './types.ts';

/** What the row draws for a buff: a D2 skill's icon, a shrine's state overlay or a belt potion's picture. */
export type BuffPicture = { skill: string } | { shrine: string } | { potion: ResistPotion };

export interface BuffView {
  /** Its place in the row and its node's key: one per buff. */
  id: string;
  picture: BuffPicture;
  /** Its name, in D2's words. */
  name: string;
  /** What it is, the lines under its name: its level ("Level 12"), a mark's stats. */
  lines: string[];
  /** Whose it is, under those: "From your mercenary", "From your gear". */
  from?: string;
  /** Seconds left; unset for an aura, which holds while it's worn or in reach. */
  left?: number;
}

/** The most icons the row shows; past it, one "+N" icon holds the rest. */
export const BUFF_CAP = 8;
/** A timed buff shows its seconds under it once this few are left; above, a bar that drains. */
export const SHOW_SECONDS = 10;

export const FROM_MERCENARY = 'From your mercenary';
export const FROM_GEAR = 'From your gear';

/** A shrine's state overlay art (shrines.ts, tools/extract-scenery.ts OVERLAYS): its sheet's first frame is the icon. */
export const SHRINE_PICTURES: Readonly<Record<string, string>> = {
  armor: 'scenery/fx/shrinearmor.png',
  combat: 'scenery/fx/shrinecombat.png',
  skill: 'scenery/fx/shrineskill.png',
  experience: 'scenery/fx/shrineexperience.png',
};

/** The row's order, by a view's id's kind: anything not listed (a gear passive or mark) goes where `gear` is. */
const BUFF_ORDER = ['shrine', 'antidote', 'thawing', 'battleOrders', 'battleCommand', 'shout', 'holyShield', 'armor', 'bladeShield', 'mercEnchant', 'gear', 'aura:mercenary', 'aura:gear'] as const;

const WARCRY_NAMES = { battleOrders: 'Battle Orders', battleCommand: 'Battle Command', shout: 'Shout' } as const;
const ARMOR_NAMES = { frozenArmor: 'Frozen Armor', shiverArmor: 'Shiver Armor', chillingArmor: 'Chilling Armor' } as const;

/** A view's place in BUFF_ORDER: an aura's by whose it is ("aura:mercenary:might"). */
const rank = (id: string) => {
  const at = BUFF_ORDER.indexOf((id.startsWith('aura:') ? id.slice(0, id.lastIndexOf(':')) : id) as (typeof BUFF_ORDER)[number]);
  return at >= 0 ? at : BUFF_ORDER.indexOf('gear');
};
/** The row's order: BUFF_ORDER's, then by id, so two of a kind (two gear passives, two auras) keep their places too. */
const byPlace = (x: BuffView, y: BuffView) => rank(x.id) - rank(y.id) || (x.id < y.id ? -1 : x.id > y.id ? 1 : 0);

/**
 * The good effects on the hero now, in the row's order (BUFF_ORDER). `shrine` is the run's timed shrine (shrines.ts
 * Shrines.active), which lives on the run's scenery, not on the world.
 */
export function heroBuffs(world: World, shrine: { id: string; name: string; left: number } | null = null): BuffView[] {
  const out: BuffView[] = [];
  const t = world.time;
  if (shrine && shrine.left > 0 && Object.hasOwn(SHRINE_PICTURES, shrine.id)) out.push({ id: 'shrine', picture: { shrine: shrine.id }, name: shrine.name, lines: [], left: shrine.left });
  for (const kind of ['antidote', 'thawing'] as const) {
    const left = world.player.potionStates?.[kind] ?? 0;
    if (left > 0) out.push({ id: kind, picture: { potion: kind }, name: RESIST_POTIONS[kind].name, lines: RESIST_POTIONS[kind].lines.slice(1, 3), left });
  }
  for (const { id, until } of heroWarcries(world)) out.push({ id, picture: { skill: ICONS[id] }, name: WARCRY_NAMES[id], lines: [], left: until - t });
  const shield = holyShieldOn(world);
  if (shield) out.push({ id: 'holyShield', picture: { skill: ICONS.holyShield }, name: 'Holy Shield', lines: [`Level ${shield.level}`], ...(Number.isFinite(shield.until) && { left: shield.until - t }) });
  const armor = armorOn(world, world.player);
  if (armor) out.push({ id: 'armor', picture: { skill: ICONS[armor.kind] }, name: ARMOR_NAMES[armor.kind], lines: [], left: armor.until - t });
  const blades = bladeShieldEnds(world) - t;
  if (blades > 0) out.push({ id: 'bladeShield', picture: { skill: ICONS.bladeShield }, name: 'Blade Shield', lines: [], left: blades });
  const enchant = mercEnchantEnds(world) - t;
  if (enchant > 0) out.push({ id: 'mercEnchant', picture: { skill: 'Enchant' }, name: 'Enchant', lines: [], from: FROM_MERCENARY, left: enchant });
  for (const b of gearBuffs(world)) out.push({ id: b.id, picture: { skill: b.icon }, name: b.name, lines: b.lines, from: FROM_GEAR, left: b.left });
  const passives: Record<string, PassiveDef> = CLASS_PASSIVES;
  for (const aura of heroAuras(world)) {
    if (aura.from === 'own') continue;
    out.push({
      id: `aura:${aura.from}:${aura.id}`,
      picture: { skill: ICONS[aura.id as PassiveId] },
      name: passives[aura.id]?.name ?? aura.id,
      // An item's aura at its own D2 level, as its item box words it ("Level 12 Might Aura When Equipped"); the
      // mercenary's at this game's, as his panel gives it.
      lines: [`Level ${aura.d2 ?? aura.level}`],
      from: aura.from === 'mercenary' ? FROM_MERCENARY : FROM_GEAR,
    });
  }
  return out.length > 1 ? out.sort(byPlace) : out;
}

/** The row as drawn: the first BUFF_CAP views, or BUFF_CAP - 1 and the rest held for the "+N" icon. */
export function capBuffs(views: readonly BuffView[]): { shown: BuffView[]; more: BuffView[] } {
  if (views.length <= BUFF_CAP) return { shown: [...views], more: [] };
  return { shown: views.slice(0, BUFF_CAP - 1), more: views.slice(BUFF_CAP - 1) };
}

/**
 * A timed buff's drain bar's share, 0 to 1: its seconds left of the most it has had since it came on (`full`, which the
 * HUD keeps). Null where the seconds show instead (SHOW_SECONDS or fewer), and for an aura.
 */
export function drainShare(left: number | undefined, full: number): number | null {
  if (left === undefined || left <= SHOW_SECONDS) return null;
  return full > 0 ? Math.min(1, left / full) : 1;
}

/**
 * A buff's hover (D2Hud buffs): its name, its level or stats in blue, whose it is and its seconds left in grey. `brief`,
 * for the "+N" icon's list of several: the name and its first line only, with whose it is and the seconds, so a
 * mercenary's Might and gear's Sanctuary there still say whose they are.
 */
export function buffLines(view: BuffView, brief = false): HoverLine[] {
  return [
    { text: view.name, color: 'white' },
    ...(brief ? view.lines.slice(0, 1) : view.lines).map((text) => ({ text, color: 'blue' as const })),
    ...(view.from ? [{ text: view.from, color: 'grey' as const }] : []),
    ...(view.left !== undefined ? [{ text: `${debuffSeconds(view.left)} seconds left`, color: 'grey' as const }] : []),
  ];
}

/**
 * The "+N" icon's list, at most `rows` lines, so it never runs off the screen (the HUD gives the rows its box has room
 * for): every effect brief (buffLines), and where that's too tall each without its level or stats, keeping whose it is
 * and its seconds; where even that is too tall, the first that fit and a last line "And N more".
 */
export function moreLines(views: readonly BuffView[], rows: number): HoverLine[] {
  const full = views.flatMap((v) => buffLines(v, true));
  if (full.length <= rows) return full;
  const bare = views.map((v) => buffLines({ ...v, lines: [] }, true));
  if (bare.reduce((n, lines) => n + lines.length, 0) <= rows) return bare.flat();
  const out: HoverLine[] = [];
  let shown = 0;
  while (shown < views.length && out.length + bare[shown].length + 1 <= rows) out.push(...bare[shown++]);
  return [...out, { text: `And ${views.length - shown} more`, color: 'grey' }];
}
