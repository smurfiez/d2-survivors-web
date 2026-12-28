// The live heroes' test's saves (HOR-4942, tools/harness/live-heroes.ts): each picked live hero (LIVE_HEROES_IN, the
// tool's picks.json) put on her class's fixed Terror hero (liveHeroes.ts liveHero), her packed items and her mercenary's
// read back as the game reads a run's (leaderboardInspect.ts inspectGear: readItem(unpackItem)), with Cain's record of
// every quest's reward used (HOR-5266), into LIVE_HEROES_OUT, one save a hero and heroes.json listing them. A hero
// whose kept build the game won't read (resume.ts readKept) is left out and named. It plays only when both are set, so a
// plain `npx vitest run` passes it by.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { extracted, loadD2 } from './classArena.ts';
import { liveHero, type LiveHero } from '../tools/harness/liveHeroes.ts';
import type { CheckpointFile } from '../tools/harness/checkpoints.ts';
import { readItem, type Item } from '../src/game/items.ts';
import { itemTemperLines, temperedItem } from '../src/game/forge.ts';
import { unpackItem } from '../src/leaderboard/pack.ts';
import { readKept } from '../src/game/resume.ts';
import { xpForLevel } from '../src/game/experience.ts';
import type { ClassName } from '../src/game/classes/kit.ts';
import { POWER_UPS } from '../src/game/meta.ts';
import { QUESTS } from '../src/game/quests.ts';

const input = process.env.LIVE_HEROES_IN ?? '';
const out = process.env.LIVE_HEROES_OUT ?? '';
const HEROES = 'tools/harness/heroes';
const base = (cls: string): CheckpointFile => JSON.parse(readFileSync(join(HEROES, `${cls}-terror.json`), 'utf8'));
const read = (packed: unknown) => readItem(unpackItem(packed as never));

/**
 * HOR-6256's phase 0: LIVE_HEROES_TEMPER=N puts N tempers on each item she and her mercenary wear, each on one of its
 * lines at random (seeded by the hero and the slot), baked into its lines, so the game plays them as it plays any.
 */
const TEMPERS = Number(process.env.LIVE_HEROES_TEMPER ?? 0);
const FILL = !!process.env.LIVE_HEROES_TEMPER_FILL;
function withTempers<T extends Item | null>(item: T, id: string, slot: string): T {
  if (!item || !TEMPERS) return item;
  const lines = itemTemperLines(item);
  if (!lines.length) return item;
  // A hero's copy a tier up (live-heroes' -up<tier>) wears the same tempers.
  let seed = [...`${id.replace(/-up\d+$/, '')}:${slot}`].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619), 2166136261) >>> 0;
  const draw = () => {
    seed = (seed + 0x6d2b79f5) >>> 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  // LIVE_HEROES_TEMPER_FILL (HOR-7534): her own tempers kept, the rest drawn up to N, so a player's chosen lines stay
  // and every item ends at N alike. Without it, N drawn in place of hers.
  const t: Record<string, number> = FILL ? { ...(item.forge?.t ?? {}) } : {};
  const held = Object.values(t).reduce((a, n) => a + n, 0);
  for (let i = held; i < TEMPERS; i++) {
    const key = lines[Math.floor(draw() * lines.length)].key;
    t[key] = (t[key] ?? 0) + 1;
  }
  const { forge: _forge, ...baked } = temperedItem({ ...item, forge: { t } });
  return baked as T;
}
const TOME_MARK: Record<string, string> = { strength: 's', dexterity: 'd', vitality: 'v', energy: 'e' };

/**
 * Cain's record for `h` (HOR-5266): every quest's reward used, as cainGifts counts them (quests.ts): each Potion of
 * Life, Scroll of Resistance and the Horadric Scroll used, each Book read for the tree she picked most, each Tome for the
 * attribute she spent most single points on. The record keeps none of it, so these two picks are hers as near as it shows.
 */
function cainOf(h: LiveHero): Record<string, string> {
  const tree = h.hero.trees.indexOf(Math.max(...h.hero.trees)) + 1;
  const [attribute] = Object.entries(h.hero.points.spent).sort((a, b) => b[1] - a[1])[0] ?? ['vitality'];
  const marks: Record<string, string> = {};
  for (const q of QUESTS) {
    if (q.reward === 'potion' || q.reward === 'scroll' || q.reward === 'horadric') marks[q.id] = 'u';
    else if (q.reward === 'book') marks[q.id] = String(tree);
    else if (q.reward === 'tome') marks[q.id] = TOME_MARK[attribute] ?? 'v';
  }
  return marks;
}

test.skipIf(!input || !out || !extracted || !existsSync(input))("the live heroes' saves", { timeout: 600_000 }, () => {
  loadD2();
  mkdirSync(out, { recursive: true });
  const picks = JSON.parse(readFileSync(input, 'utf8')) as LiveHero[];
  const belt = base('paladin').checkpoint.heroes.paladin.kept.world.belt;
  const stamp = { commit: 'live', hero: '', world: '' } as never;
  const made: { id: string; cls: string; archetype: string; tier: number; band: string; kp: number; dp: number }[] = [];
  const left: { id: string; why: string }[] = [];
  for (const h of picks) {
    const gear: Record<string, unknown> = {};
    for (const g of h.hero.gear) {
      const item = withTempers(read(g.item), h.id, g.slot);
      if (item) gear[g.slot] = JSON.parse(JSON.stringify(item));
    }
    const charms = (h.hero.charms ?? []).flatMap((c) => {
      const item = read(c.item);
      return item ? [JSON.parse(JSON.stringify({ ...item, at: { x: c.at[0], y: c.at[1] } }))] : [];
    });
    const merc: Record<string, unknown> = {};
    for (const g of h.hero.merc?.gear ?? []) {
      const item = withTempers(read(g.item), h.id, `merc:${g.slot}`);
      if (item) merc[g.slot] = JSON.parse(JSON.stringify(item));
    }
    const file = liveHero(base(h.cls), h, { gear, charms, merc }, { xp: xpForLevel(h.hero.level), belt, stamp, cain: cainOf(h), mercMax: POWER_UPS.mercLife.maxRank });
    if (!readKept(file.checkpoint.heroes[h.cls].kept, h.cls as ClassName)) {
      left.push({ id: h.id, why: 'the game reads no kept hero from it' });
      continue;
    }
    writeFileSync(join(out, `${h.id}.json`), JSON.stringify(file));
    made.push({ id: h.id, cls: h.cls, archetype: h.archetype, tier: h.tier, band: h.band, kp: h.kp, dp: h.dp });
  }
  writeFileSync(join(out, 'heroes.json'), JSON.stringify({ made, left }, null, 1));
  expect(made.length).toBeGreaterThan(0);
});
