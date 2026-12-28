// Jewels' power before their code (HOR-4663, phase 0 of docs/design/2026-10-29-sockets-and-jewels.md): each ladder
// archetype (ladder.ts) at a stage, its gear as the ladder dresses it, with a jewel kit's mods added to its worn items,
// against the same hero with none. A kit is n jewels of one roll; the game sums gear's mods across items (items.ts
// gearTotals), so where a jewel sits doesn't change what it does. The caster rows are the plan's new ones (+% to an
// element's Skill Damage, -% to its Enemy Resistance), on the archetype's first skill's element.
//
// Run it through Vitest (tests/jewelsRun.test.ts), a stage and a class a process: JEWELS_STAGES=terror4
// JEWELS_CLASS=sorceress (JEWELS_ARCHETYPE=wind, one build alone), then JEWELS_REPORT=1 for the report. It writes tools/harness/reports/jewels/<stage>-<class>.json.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import type { ClassName } from '../../src/game/classes/kit.ts';
import { SKILLS } from '../../src/game/skills.ts';
import { MAX_TREE_PICKS } from '../../src/game/upgrades.ts';
import type { EquipSlot, Item, Mod, StatId } from '../../src/game/items.ts';
import { gearOf, heroOf, historyOf, terror } from '../../tests/classArena.ts';
import { ACCESSORIES, ARCHETYPES, HORDE_COUNT, learnedAt, STAGES, type Archetype, type Stage } from './ladder.ts';

export interface Kit {
  id: string;
  /** Who it's for: a physical attacker's rows or the caster's. */
  rows: 'fighter' | 'caster';
  count: number;
  /** One jewel's mods; a caster's on its element (`elemental`). */
  mods: (element: string) => Mod[];
  /**
   * A caster jewel's +% Skill Damage, which a magic build takes as its magic mastery: the plan's new Magic Skill Damage
   * row has no gear stat yet, and a mastery adds to the hero's as gear's does (items.ts applyUniqueStats).
   */
  mastery?: number;
}

const mod = (stat: string, value: number): Mod => ({ stat: stat as StatId, value });
/** Ruby of Fervor at its best: D2's magic-only top rows, 40% Enhanced Damage and 15% Increased Attack Speed. */
const RUBY_FERVOR = () => [mod('enhancedDamage', 40), mod('attackSpeed', 15)];
/** A good rare's physical rows: Realgar (21-30% Enhanced Damage) and of Wrath (+6-9 maximum damage), at their best. */
const RARE_FIGHTER = () => [mod('enhancedDamage', 30), mod('maxDamage', 9)];
const MASTERED = ['fire', 'cold', 'lightning', 'poison'];
/** The plan's caster rows on one element: the magic-only top (10% and 8%), or the rare tier's (5% and 4%). */
const caster = (mastery: number, pierce: number) => (element: string) => (MASTERED.includes(element) ? [mod(`${element}Mastery`, mastery), mod(`${element}Pierce`, pierce)] : []);
const casterKit = (id: string, count: number, mastery: number, pierce: number): Kit => ({ id, rows: 'caster', count, mods: caster(mastery, pierce), mastery });

export const KITS: Kit[] = [
  { id: 'rare4', rows: 'fighter', count: 4, mods: RARE_FIGHTER },
  { id: 'top4', rows: 'fighter', count: 4, mods: RUBY_FERVOR },
  { id: 'top13', rows: 'fighter', count: 13, mods: RUBY_FERVOR },
  // The first draft's rows (5% and 10% Skill Damage), then the sweep the owner's "casters still need bigger buffs" asked
  // for: the magic-only top at 30%, 50% and 75% a jewel, the rare tier at 15%, and 13 at 50%.
  casterKit('casterRare4', 4, 5, 4),
  casterKit('casterTop4', 4, 10, 8),
  casterKit('casterTop13', 13, 10, 8),
  casterKit('caster15x4', 4, 15, 4),
  casterKit('caster30x4', 4, 30, 8),
  casterKit('caster50x4', 4, 50, 8),
  casterKit('caster75x4', 4, 75, 8),
  casterKit('caster50x13', 13, 50, 8),
];

/** The archetype's element: its first skill's. */
export const elementOf = (a: Archetype) => SKILLS[a.skills[0]].element as string;

/** The ladder's hero (ladder.ts heroAt), its kit's jewels' mods on its first worn item. */
function heroWith(a: Archetype, stage: Stage, kit?: Kit) {
  const points = 5 * (stage.level - 1);
  const trees = [1, 2, 3].flatMap((t) => Array.from({ length: MAX_TREE_PICKS }, () => `tree:${t}`));
  const history = [...historyOf(stage.level - 1, { [a.stat]: Math.round(points * 0.75), vitality: Math.round(points * 0.25) }), ...trees];
  const gear = gearOf({ ...ACCESSORIES[stage.tier][a.caster ? 'caster' : 'fighter'], ...a.weapons[stage.tier] });
  if (kit) {
    const holder = Object.values(gear)[0] as Item;
    const jewel = kit.mods(elementOf(a));
    for (let i = 0; i < kit.count; i++) holder.mods.push(...jewel.map((m) => ({ ...m })));
  }
  const player = heroOf(a.cls, stage.level, history, learnedAt(a, stage).passives, gear as Partial<Record<EquipSlot, Item>>);
  if (kit?.mastery && elementOf(a) === 'magic') player.mastery.magic += (kit.count * kit.mastery) / 100;
  return player;
}

export interface JewelRow {
  archetype: string;
  cls: ClassName;
  caster: boolean;
  element: string;
  stage: string;
  kit: string;
  kills: number;
  boss: number;
}

/** ladder.ts measure, with the kit's hero: the horde's kills a second and the boss's damage a second, every act's mean. */
function measure(a: Archetype, stage: Stage, kit?: Kit, seconds = 20) {
  const learned = learnedAt(a, stage);
  let kills = 0;
  let boss = 0;
  for (const act of stage.acts) {
    const r = terror(a.cls, learned, () => heroWith(a, stage, kit), { act, difficulty: stage.difficulty, life: stage.life, players: stage.players, count: HORDE_COUNT, seconds });
    kills += r.horde.kills;
    boss += r.boss;
  }
  return { kills: kills / stage.acts.length, boss: boss / stage.acts.length };
}

const OUT = 'tools/harness/reports/jewels';

/** Every archetype at `stage`, bare and in each kit of its rows (a physical attacker's or a caster's, by ladder.ts caster). */
export function playStage(stage: Stage, cls?: ClassName, id?: string, castersOnly = false) {
  const archetypes = ARCHETYPES.filter((a) => (!cls || a.cls === cls) && (!id || a.id === id) && (!castersOnly || a.caster));
  const rows: JewelRow[] = [];
  for (const a of archetypes) {
    const base = { archetype: a.id, cls: a.cls, caster: a.caster, element: elementOf(a), stage: stage.id };
    rows.push({ ...base, kit: 'none', ...measure(a, stage) });
    for (const kit of KITS.filter((k) => (k.rows === 'caster') === a.caster)) rows.push({ ...base, kit: kit.id, ...measure(a, stage, kit) });
  }
  mkdirSync(OUT, { recursive: true });
  // A class a file and a process: every build's four measures in one process ran out of a 4 GB heap, and the Druid's
  // three in one did too, so his go a build a process (`id`).
  writeFileSync(`${OUT}/${stage.id}-${cls ?? 'all'}${id ? `-${id}` : ''}.json`, JSON.stringify(rows, null, 1));
  return rows;
}

/** Each archetype's kits as multiples of its bare kills and boss damage, a stage a table; and each kit's median. */
export function report(stages = STAGES.map((s) => s.id)): string {
  const out: string[] = [];
  const median = (xs: number[]) => {
    const s = [...xs].sort((x, y) => x - y);
    return s.length % 2 ? s[s.length >> 1] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
  };
  for (const id of stages) {
    const files = readdirSync(OUT).filter((f) => f.startsWith(`${id}-`));
    if (files.length === 0) continue;
    const rows: JewelRow[] = files.flatMap((f) => JSON.parse(readFileSync(`${OUT}/${f}`, 'utf8')));
    out.push(`\n## ${id}\n`, '| Archetype | Element | Kit | Kills × | Boss × |', '|---|---|---|---|---|');
    const ratios = new Map<string, { kills: number[]; boss: number[] }>();
    for (const r of rows.filter((r) => r.kit !== 'none')) {
      const bare = rows.find((b) => b.archetype === r.archetype && b.kit === 'none')!;
      const k = r.kills / bare.kills;
      const b = r.boss / bare.boss;
      out.push(`| ${r.archetype} | ${r.element} | ${r.kit} | ${k.toFixed(2)} | ${b.toFixed(2)} |`);
      const entry = ratios.get(r.kit) ?? { kills: [], boss: [] };
      entry.kills.push(k);
      entry.boss.push(b);
      ratios.set(r.kit, entry);
    }
    out.push('', '| Kit | Median kills × | Median boss × | Range kills × |', '|---|---|---|---|');
    for (const [kit, r] of ratios) out.push(`| ${kit} | ${median(r.kills).toFixed(2)} | ${median(r.boss).toFixed(2)} | ${Math.min(...r.kills).toFixed(2)}-${Math.max(...r.kills).toFixed(2)} |`);
  }
  return out.join('\n');
}
