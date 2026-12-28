// What the gear's "+N to <skill>" lines cast, by the class that wears them (HOR-4792, tools/balance/gear-skills.ts):
// played only when GEAR_SKILLS (the items) or GEAR_SKILLS_HEROES (the leaderboard's heroes) is set, so a plain `npx vitest
// run` passes it by.
import { readFileSync, writeFileSync } from 'node:fs';
import { test, vi } from 'vitest';
// castWorld first: it loads skills.ts as the game does, before the class modules.
import { build, castFor, castWorld, dummy, type Dummy } from './castWorld.ts';
import { extracted, loadD2, terror } from './classArena.ts';
import { newProbe } from './hordeArena.ts';
import { SKILLS } from '../src/game/skills.ts';
import { updateGearSkills } from '../src/game/gearSkills.ts';
import { activeGear, applyGear, gearTotals, readItem, type EquipSlot, type Item } from '../src/game/items.ts';
import { newPlayer } from '../src/game/player.ts';
import { replayHero } from '../src/game/resume.ts';
import { tierRun } from '../src/game/terror.ts';
import { syncPassives } from '../src/game/upgrades.ts';
import { kitFor, type PassiveId, type SkillId } from '../src/game/classes/index.ts';
import type { Learned } from '../src/game/skills.ts';
import { unpackItem, type PackedItem } from '../src/leaderboard/pack.ts';
import { ARMS, boardReport, gearSkillsReport, HORDE_SECONDS, SECONDS, TRANG_LINES, type BoardHero, type BoardRow, type GearSkillArm, type GearSkillRow } from '../tools/balance/gear-skills.ts';

const DT = 1 / 60;

function play(arm: GearSkillArm): GearSkillRow {
  const player = newPlayer(arm.cls, {} as never);
  const mods: Item['mods'] = arm.value ? [{ stat: `oskill:${arm.skill}`, value: arm.value }] : [];
  const amulet: Item = { id: 'a', base: 'Amulet', type: 'amulet', rarity: 'unique', name: 'a', level: 1, mods };
  applyGear(player, gearTotals({ amulet }), 1);
  player.allSkills += arm.allSkills;
  // A still pack in reach: five monsters that never die.
  const pack: Dummy[] = [0, 1, 2, 3, 4].map((i) => {
    const d = dummy(60 + 12 * (i % 3), -24 + 12 * i, 14);
    d.maxLife = d.life = 1e12;
    return d;
  });
  const world = castWorld(arm.cls, pack, player);
  const learned = build(arm.learned ? { [arm.skill]: arm.learned } : {});
  world.held = learned.skills.map((s) => ({ ...s, cooldown: 0 }));
  let level = 0;
  let casts = 0;
  const real = SKILLS[arm.skill].cast.bind(SKILLS[arm.skill]);
  vi.spyOn(SKILLS[arm.skill], 'cast').mockImplementation((w, l, raised, ...rest) => {
    const fired = real(w, l, raised, ...rest);
    if (fired) {
      casts++;
      level = Math.max(level, raised ?? l);
    }
    return fired;
  });
  castFor(world, learned, SECONDS, (w) => {
    pack.forEach((d, i) => Object.assign(d, { x: 60 + 12 * (i % 3), y: -24 + 12 * i }));
    updateGearSkills(w, DT);
    syncPassives(w.player, {});
  });
  vi.restoreAllMocks();
  const dealt = pack.reduce((sum, d) => sum + d.hits.reduce((a, b) => a + b, 0), 0);
  return { ...arm, level, casts, dps: dealt / SECONDS };
}

test.skipIf(!process.env.GEAR_SKILLS || !extracted)("each item's +N to another class's skill, by who wears it (HOR-4792)", { timeout: 600_000 }, () => {
  const rows = ARMS.map(play);
  const before = process.env.GEAR_SKILLS_BEFORE ? (JSON.parse(readFileSync(process.env.GEAR_SKILLS_BEFORE, 'utf8')) as GearSkillRow[]) : undefined;
  console.log(gearSkillsReport(rows, before));
  if (process.env.GEAR_SKILLS_JSON) writeFileSync(process.env.GEAR_SKILLS_JSON, JSON.stringify(rows, null, 1));
});

/** The record's hero as the game makes her (classArena.ts heroOf, her charms too), `extra` on her amulet. */
function boardPlayer(h: BoardHero, extra?: Item['mods']) {
  const { cls, hero } = h;
  const item = (packed: unknown) => readItem(unpackItem(packed as PackedItem));
  const equipped: Partial<Record<EquipSlot, Item>> = {};
  for (const g of hero.gear) {
    const it = item(g.item);
    if (it) equipped[g.slot as EquipSlot] = it;
  }
  const charms = hero.charms.map((c) => item(c.item)).filter((c): c is Item => !!c);
  if (extra) {
    const amulet = equipped.amulet ?? { id: 'x', base: 'Amulet', type: 'amulet', rarity: 'magic', name: 'Amulet', level: 1, mods: [] };
    equipped.amulet = { ...amulet, mods: [...amulet.mods, ...extra] };
  }
  const history = [
    ...Array<string>(hero.level - 1).fill('level'),
    ...Object.entries(hero.attributes).flatMap(([a, n]) => Array<string>(n).fill(`point:${a}`)),
    ...hero.trees.flatMap((n, t) => Array<string>(n).fill(`tree:${t + 1}`)),
  ];
  const player = newPlayer(cls, {} as never);
  const first = activeGear(equipped, 1, cls);
  applyGear(player, gearTotals(first), 1);
  replayHero(player, history, gearTotals(first));
  player.level = hero.level;
  applyGear(player, gearTotals(first), -1);
  applyGear(player, gearTotals(activeGear(equipped, hero.level, cls), charms), 1);
  const passives = Object.fromEntries(hero.passives.map((p) => [p.id, p.level])) as Partial<Record<PassiveId, number>>;
  syncPassives(player, passives);
  player.skillMods = Object.fromEntries(hero.skills.filter((s) => s.mod).map((s) => [s.id, s.mod!]));
  player.life = player.maxLife;
  kitFor(cls)!.setUp?.(castWorld(cls, [], player));
  return player;
}

/** Her horde damage a second at her tier, and what each source dealt a second. */
function playBoard(h: BoardHero, extra?: Item['mods']) {
  const learned: Learned = {
    skills: h.hero.skills.filter((s) => Object.hasOwn(SKILLS, s.id)).map((s) => ({ id: s.id as SkillId, level: s.level })),
    passives: Object.fromEntries(h.hero.passives.map((p) => [p.id, p.level])),
  };
  const probe = newProbe();
  // Her run's monster life: what she dealt over what she slew (a share of life, Crushing Blow's and Static Field's, is
  // as much of it as in her run).
  const life = h.pace ? h.pace.damage / Math.max(1, h.pace.kills) : 1e6;
  const r = terror(h.cls, learned, () => boardPlayer(h, extra), { act: 4, life, count: 30, seconds: HORDE_SECONDS, probe, terror: tierRun(h.tier) });
  const bySource = Object.fromEntries(Object.entries(probe.sources).map(([k, v]) => [k, v.taken / HORDE_SECONDS]));
  return { dps: r.horde.horde, bySource };
}

test.skipIf(!process.env.GEAR_SKILLS_HEROES || !extracted)("the leaderboard's level 99 heroes, with and without Trang-Oul's lines (HOR-4792)", { timeout: 3_600_000 }, () => {
  loadD2();
  const heroes = JSON.parse(readFileSync(process.env.GEAR_SKILLS_HEROES!, 'utf8')) as BoardHero[];
  const trang: Item['mods'] = TRANG_LINES.map(([id, value]) => ({ stat: `oskill:${id}`, value }));
  const count: Record<string, number> = {};
  const rows: BoardRow[] = heroes.map((h) => {
    const worn = playBoard(h);
    // One who wears the whole set already has its lines: she plays as she is.
    const wearsSet = h.hero.gear.filter((g) => String((g.item as { n?: string }).n).startsWith('Trang-Oul')).length >= 5;
    const plus = wearsSet ? worn : playBoard(h, trang);
    const main = Object.entries(worn.bySource).sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
    const trangSkills = TRANG_LINES.reduce((sum, [id]) => sum + (plus.bySource[`gear ${id}`] ?? 0), 0);
    count[h.cls] = (count[h.cls] ?? 0) + 1;
    return { hero: `${h.cls} ${count[h.cls]}${wearsSet ? ' (wears the set)' : ''}`, cls: h.cls, tier: h.tier, worn: worn.dps, trang: plus.dps, trangSkills, main };
  });
  const before = process.env.GEAR_SKILLS_BOARD_BEFORE ? (JSON.parse(readFileSync(process.env.GEAR_SKILLS_BOARD_BEFORE, 'utf8')) as BoardRow[]) : undefined;
  console.log(boardReport(rows, before));
  if (process.env.GEAR_SKILLS_BOARD_JSON) writeFileSync(process.env.GEAR_SKILLS_BOARD_JSON, JSON.stringify(rows, null, 1));
});
