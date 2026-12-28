// The leaderboard's seed (HOR-2716, docs/design/2026-10-24-leaderboards.md#the-local-setup): example runs for the local
// setup, made from the game's own data. Each is a hero of the balance harness's career checkpoints
// (tools/harness/reports/checkpoints/<commit>/<class>-…-<difficulty>-act<N>-run<n>.json): her real build, history and
// worn gear, rebuilt as the game rebuilds a saved run (tests/classArena.ts heroOf) and read by the character screen's
// own numbers, through the game's record (src/game/leaderboard.ts makeRecord). Every class, the three difficulties,
// Terror tiers 1-50, a few flagged. Her mercenary is a career's (the harness's career saves, <class>-…-career-
// act{hell,terror}-run<n>.json beside the checkpoints: the type her class hired, his name and picks, Charsi's wares for
// him), at her level, in mercKit.ts's endgame uniques from level 70 in Hell and the tiers (the career's bot never
// dresses him), read by his panel's own numbers (mercView.ts mercRows); about one player in ten hires none.
// Hardcore's (HOR-3540, seedHardcore): a share of those heroes again as Hardcore heroes, each run checked in, its acts
// begun and its clear or death sent, onto Hardcore's own boards and ladder.
// Seed data only: its build line is `seed`, its names start "Seed", and the
// production service refused it. Its runner and the local service went with the old service (retired 19 Dec 2026);
// tests/leaderboardSeed.test.ts still makes the game's records from its heroes.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { SKILLS, type Learned } from '../../src/game/skills.ts';
import type { PassiveId, SkillId } from '../../src/game/classes/index.ts';
import type { ClassName } from '../../src/game/classes/kit.ts';
import { resistPenaltyOf } from '../../src/game/combat.ts';
import type { Difficulty } from '../../src/game/difficulty.ts';
import { heroNumbers, attributesOf } from '../../src/game/heroStats.ts';
import type { HeroView } from '../../src/game/heroView.ts';
import { useItemStats } from '../../src/game/itemStats.ts';
import { activeGear, applyGear, gearMana, gearProperties, gearTotals, levelledTotals, type EquipSlot, type Item } from '../../src/game/items.ts';
import { historyCounts, makeRecord, mercCharsi, statsFrom, type MercInput } from '../../src/game/leaderboard.ts';
import { DIFFICULTY } from '../../src/game/difficulty.ts';
import { HIRE_LEVEL, type MercType } from '../../src/game/hire.ts';
import { withOwnHirelings, type HirelingsManifest } from '../../src/game/hirelingArt.ts';
import { makeUnique } from '../../src/game/items.ts';
import { mercBlowOf, mercLife } from '../../src/game/merc.ts';
import { mercKit } from '../../src/game/mercKit.ts';
import { AURA_OFFSET } from '../../src/game/mercs/desert.ts';
import { MAX_MERC_LEVEL, mercRows } from '../../src/game/mercView.ts';
import type { World } from '../../src/game/types.ts';
import { maxMana } from '../../src/game/mana.ts';
import type { Save } from '../../src/game/meta.ts';
import { newPlayer } from '../../src/game/player.ts';
import { replayHero } from '../../src/game/resume.ts';
import { CLASS_ATTRIBUTES, syncPassives, type Build } from '../../src/game/upgrades.ts';
import type { StoredRun } from '../../src/leaderboard/api.ts';
import { recordFlags, sentFlags, unionFlags } from '../../src/leaderboard/integrity.ts';
import { HC_CALLS, HC_RECORD, validateRecord, type Board, type RunRecord } from '../../src/leaderboard/record.ts';
import { addStep, claim, heroKey, type Climb } from '../../src/leaderboard/climb.ts';
import { addLifeStep, lifeHead, newLife, type Life } from '../../src/leaderboard/life.ts';
import { legitStatPoints, MAX_MOD_POINTS, SKILL_MOD_NAMES } from '../../src/leaderboard/rules.ts';
import { publicId } from '../../server/leaderboard.ts';

export { SKILLS };

/** A checkpoint's hero, as the seed needs her. */
export interface SeedHero {
  file: string;
  cls: ClassName;
  difficulty: Difficulty;
  act: number;
  level: number;
  xp: number;
  build: Pick<Build, 'skills' | 'passives' | 'attributes' | 'trees' | 'slots' | 'history' | 'unspent'> & { level: number };
  equipped: Partial<Record<EquipSlot, Item>>;
  ranks: Save['ranks'];
}

const CHECKPOINT = /^([a-z]+)-.*-(normal|nightmare|hell)-act(\d|baal)-run\d+\.json$/;

/**
 * Charsi's attribute ranks a checkpoint from before 22 Oct kept no record of: what her attributes hold past the cards and
 * points her history spent, five a rank (the harness's careers bought them, `ranks-str10` in their names).
 */
function ranksOf(b: { attributes: Record<string, number>; history?: string[] }): Save['ranks'] {
  const ranks: Record<string, number> = {};
  for (const a of ['strength', 'dexterity', 'vitality', 'energy']) {
    const picked = (b.history ?? []).reduce((n, step) => n + (step === `attribute:${a}` ? 5 : step === `point:${a}` ? 1 : 0), 0);
    const rest = (b.attributes[a] ?? 0) - picked;
    if (rest > 0 && rest % 5 === 0) ranks[a] = rest / 5;
  }
  return ranks as Save['ranks'];
}

/** Every checkpoint under `dir` (a folder a commit), its hero read, newest commits first as the folders sort. */
export function readCheckpoints(dir: string): SeedHero[] {
  if (!existsSync(dir)) return [];
  const heroes: SeedHero[] = [];
  for (const commit of readdirSync(dir).sort()) {
    const folder = join(dir, commit);
    let files: string[];
    try {
      files = readdirSync(folder);
    } catch {
      continue;
    }
    for (const name of files.sort()) {
      const m = CHECKPOINT.exec(name);
      if (!m) continue;
      try {
        const cp = JSON.parse(readFileSync(join(folder, name), 'utf8')).checkpoint;
        // Two shapes: since 22 Oct the hero under `hero` with `equipped` and `ranks` beside; before, the saved run itself
        // with `gear` (worn and carried) and no ranks.
        const hero = cp.hero?.build ? cp.hero : cp;
        const b = hero.build;
        const equipped = (cp.hero?.build ? cp.equipped : cp.gear?.equipped) ?? {};
        if (!b || !Object.keys(equipped).length) continue;
        heroes.push({
          file: `${commit}/${name}`,
          cls: hero.cls,
          difficulty: hero.difficulty,
          act: m[3] === 'baal' ? 6 : Number(m[3]),
          level: hero.run.level,
          xp: hero.run.xp,
          build: { level: b.level, skills: b.skills, passives: b.passives, attributes: b.attributes, trees: b.trees, slots: b.slots, history: b.history, unspent: b.unspent },
          equipped,
          ranks: cp.ranks ?? ranksOf(b),
        });
      } catch {
        // A checkpoint an older harness wrote differently: left out.
      }
    }
  }
  return heroes;
}

/** A career's mercenary (Save.mercs): the type fighting for the class, his name and picks, and Charsi's wares for him. */
export interface SeedMerc {
  cls: ClassName;
  type: MercType;
  name: number;
  picks: string[];
  ranks: Save['ranks'];
  extraRanks?: Save['extraRanks'];
}

const CAREER_SAVE = /-career-act(hell|terror)-run\d+\.json$/;

/** Every career save's mercenaries under `dir`, any depth (a checkpoints folder, or the worktrees holding several). */
export function readCareerMercs(dir: string, depth = 0): SeedMerc[] {
  if (!existsSync(dir) || depth > 8) return [];
  const mercs: SeedMerc[] = [];
  let names: string[];
  try {
    names = readdirSync(dir).sort();
  } catch {
    return [];
  }
  for (const name of names) {
    if (name === 'node_modules' || name.startsWith('.git')) continue;
    const path = join(dir, name);
    if (!CAREER_SAVE.test(name)) {
      if (!name.includes('.')) mercs.push(...readCareerMercs(path, depth + 1));
      continue;
    }
    try {
      const save = JSON.parse(readFileSync(path, 'utf8')).checkpoint;
      for (const [cls, m] of Object.entries(save.mercs ?? {}) as [ClassName, { active?: MercType; hired?: Record<string, { name: number; picks: string[] }> }][]) {
        const hired = m.active && m.hired?.[m.active];
        if (hired) mercs.push({ cls, type: m.active!, name: hired.name ?? 0, picks: hired.picks ?? [], ranks: save.ranks ?? {}, extraRanks: save.extraRanks });
      }
    } catch {
      // A save an older harness wrote differently: left out.
    }
  }
  return mercs;
}

/** The career's own rotation (matrix.ts MERC_ROTATION), for a class no career save has. */
const ROTATION: [MercType, string[]][] = [
  ['rogue', ['innerSight', 'explodingArrow']],
  ['desert', ['jab', 'might']],
  ['ironWolf', ['fireBall', 'enchant']],
  ['barbarian', ['frenzy', 'battleCry']],
];

let hirelings: HirelingsManifest | null = null;
/** The Hirelings part's table (public/d2/hirelings.json: his rows, names and portraits), once. */
export function loadHirelingTable(d2: string) {
  const file = join(d2, 'hirelings.json');
  if (!hirelings && existsSync(file)) hirelings = withOwnHirelings(JSON.parse(readFileSync(file, 'utf8')) as HirelingsManifest);
  return hirelings;
}

/**
 * `merc` beside `hero` as the boss falls on `difficulty` (a tier's, `tier`): at her level, his panel's numbers as the
 * game reads them (mercView.ts mercRows, with merc.ts's pool and blow), in the endgame kit from level 70 in Hell and the
 * tiers. None below his hire level, or without the Hirelings part.
 */
export function seedMerc(hero: Pick<SeedHero, 'level'>, merc: SeedMerc, difficulty: Difficulty, tier: number | null): MercInput | null {
  const info = hirelings?.types[merc.type];
  if (!info || hero.level < HIRE_LEVEL[merc.type]) return null;
  const level = Math.min(MAX_MERC_LEVEL, hero.level);
  const dressed = level >= 70 && (tier !== null || difficulty === 'hell');
  const worn = dressed ? Object.fromEntries(Object.entries(mercKit(merc.type, merc.picks)).map(([slot, piece]) => [slot, makeUnique(piece, 99, 99)])) : {};
  const charsi = mercCharsi({ ranks: merc.ranks, extraRanks: merc.extraRanks } as Save);
  const record = { name: merc.name, picks: merc.picks, worn, wares: charsi.wares };
  const stage = { difficulty, ...(tier !== null && { terror: { tier } }) } as Pick<World, 'difficulty'>;
  const pool = mercLife(null, merc.type, level, record, stage);
  const blow = mercBlowOf(null, merc.type, level, record, stage);
  const view = mercRows(merc.type, info, record, level, DIFFICULTY[difficulty].resistPenalty, pool, merc.type === 'desert' ? AURA_OFFSET : {}, blow, charsi.wares);
  return { view, ...charsi };
}

/** The item tables the uniques' boxes read (public/d2/itemstats.json), once. */
let tables = false;
export function loadItemTables(d2: string) {
  if (tables) return;
  const file = join(d2, 'itemstats.json');
  if (existsSync(file)) useItemStats(JSON.parse(readFileSync(file, 'utf8')));
  tables = true;
}

/** The character screen's rows for a checkpoint's hero, as Game.ts heroNumbers reads them in a run on `difficulty`. */
export function heroSheet(hero: SeedHero, difficulty: Difficulty) {
  const { cls, level, build, equipped } = hero;
  const player = newPlayer(cls, {} as HeroView);
  const first = activeGear(equipped, 1, cls);
  applyGear(player, gearTotals(first), 1);
  replayHero(player, build.history ?? [], gearTotals(first));
  player.level = level;
  const now = activeGear(equipped, level, cls);
  applyGear(player, gearTotals(first), -1);
  applyGear(player, gearTotals(now), 1);
  syncPassives(player, build.passives);
  player.life = player.maxLife;
  const learned: Learned = { skills: build.skills.map((s) => ({ id: s.id as SkillId, level: s.level })), passives: build.passives as Partial<Record<PassiveId, number>> };
  const start = CLASS_ATTRIBUTES[cls];
  const totals = gearTotals(now);
  const attributes = attributesOf(start, build.attributes, levelledTotals(totals, level));
  const mana = gearMana(now, level);
  const max = maxMana(cls, level, attributes.energy, mana);
  const sheet = { attributes, start, gear: gearProperties(totals, level), gold: 0, mana: { now: max, max, fcr: mana.fcr } };
  return heroNumbers(player, learned, { ...sheet, resistPenalty: (element) => resistPenaltyOf({ difficulty }, element) }).stats;
}

/** Whether her levels' and chests' points are within D2's for her level (integrity.ts overPoints). */
function withinCap(h: SeedHero) {
  const { cards, spent } = historyCounts(h.build.history);
  const points = (h.build.unspent ?? 0) + (['strength', 'dexterity', 'vitality', 'energy'] as const).reduce((n, a) => n + 5 * cards[a] + spent[a], 0);
  return points <= legitStatPoints(h.level);
}

/** A small seeded random, so a seed comes out the same each time. */
function random(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const NAMES = ['Akara', 'Kashya', 'Charsi', 'Gheed', 'Warriv', 'Flavie', 'Natalya', 'Fara', 'Elzix', 'Drognan', 'Lysander', 'Jerhyn', 'Ormus', 'Asheara', 'Hratli', 'Alkor', 'Halbu', 'Jamella', 'Larzuk', 'Malah', 'Anya', 'Qualkehk', 'Meshif', 'Cain', 'Tyrael', 'Izual', 'Hadriel', 'Griswold', 'Wirt', 'Ogden', '아카라', '카시아', '샤르시'];

/** A seed player: her id, her name ("Seed-…", or none), the classes she plays and each one's mercenary (or none). */
interface SeedPlayer {
  id: string;
  name: string | null;
  classes: ClassName[];
  mercs?: Partial<Record<ClassName, SeedMerc | null>>;
}

/** What the seed makes: how many players, and when its runs fall (the last `days` before `now`). */
export interface SeedOptions {
  players?: number;
  days?: number;
  now?: number;
  seed?: number;
  /** The highest Terror tier with runs. */
  tiers?: number;
  /** The career saves' mercenaries (readCareerMercs); a class none has hires by the career's rotation. */
  mercs?: SeedMerc[];
}

/**
 * The modifier options a seed player has on for `hero`'s skills and passives (HOR-3048): about two in three of those
 * with options, each picked by a hash of her id and the skill's (so the seed's other picks stay as they were), the
 * first options more often than the last, at most a class's points.
 */
export function seedMods(player: Pick<SeedPlayer, 'id'>, hero: Pick<SeedHero, 'build'>): Partial<Record<string, string>> {
  const held = [...hero.build.skills.map((s) => s.id as string), ...Object.entries(hero.build.passives).flatMap(([id, level]) => ((level ?? 0) > 0 ? [id] : []))];
  const out: Partial<Record<string, string>> = {};
  for (const id of held) {
    const options = Object.keys(SKILL_MOD_NAMES[id] ?? {});
    if (!options.length || Object.keys(out).length >= MAX_MOD_POINTS) continue;
    let h = 2166136261;
    for (const c of `${player.id}/${id}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
    const roll = (h % 1000) / 1000;
    if (roll >= 2 / 3) continue;
    out[id] = options[Math.min(options.length - 1, Math.floor(Math.pow(roll * 1.5, 1.6) * options.length))];
  }
  return out;
}

/** The record for `hero` cleared on `board` in `time`, as the game makes it as the boss falls. */
export function seedRecord(hero: SeedHero, player: SeedPlayer, board: Board, time: number, endedAt: Date, runId: string, extra: Partial<RunRecord> = {}): RunRecord {
  const difficulty: Difficulty = board.kind === 'difficulty' ? board.difficulty : 'hell';
  const hired = player.mercs?.[hero.cls];
  const merc = hired ? seedMerc(hero, hired, difficulty, board.kind === 'tier' ? board.tier : null) : null;
  const { stats, numbers } = statsFrom(heroSheet(hero, difficulty));
  return {
    ...makeRecord({
      runId,
      player: player.id,
      name: player.name,
      build: 'seed · leaderboard',
      platform: 'web',
      lang: player.name && /[가-힣]/.test(player.name) ? 'ko' : 'en',
      endedAt: endedAt.toISOString(),
      board,
      time,
      continued: board.kind === 'tier' || difficulty !== 'normal',
      ...(board.kind === 'tier' && { act: 1 + (board.tier % 5), replay: false, affixes: [] }),
      cls: hero.cls,
      level: hero.level,
      xp: hero.xp,
      glow: hero.level >= 95 && board.kind === 'tier' && board.tier > 30,
      hero: hero.build,
      mods: seedMods(player, hero),
      equipped: hero.equipped,
      ranks: hero.ranks,
      tomes: { strength: 0, dexterity: 0, vitality: 0, energy: 0 },
      stats,
      numbers,
      merc,
      imported: false,
    }),
    ...extra,
  };
}

/** D2's monster mods a tier's offer rolls (terrorAffixes.ts), by name, for the seed's tiers. */
const AFFIXES = ['Extra Strong', 'Extra Fast', 'Cursed', 'Fire Enchanted', 'Cold Enchanted', 'Lightning Enchanted', 'Mana Burn', 'Spectral Hit', 'Stone Skin', 'Multiple Shots'];

/**
 * The seed's records, as the game would POST them: every class on Normal (Act V heroes), Nightmare and Hell, and Terror
 * tiers 1 to `tiers`, a few flagged.
 */
export function seedRecords(heroes: SeedHero[], options: SeedOptions = {}): RunRecord[] {
  const { players: count = 48, days = 14, now = Date.now(), seed = 2716, tiers = 50, mercs = [] } = options;
  const rand = random(seed);
  const pick = <T>(list: readonly T[]) => list[Math.floor(rand() * list.length)];
  const byKind = (cls: ClassName, test: (h: SeedHero) => boolean) => heroes.filter((h) => h.cls === cls && test(h));
  const classes = [...new Set(heroes.map((h) => h.cls))];
  const players: SeedPlayer[] = Array.from({ length: count }, (_, i) => ({
    id: `seed${String(i).padStart(4, '0')}${Math.floor(rand() * 1e12).toString(36).padStart(10, '0')}`.slice(0, 22).padEnd(22, 'x'),
    name: i % 7 === 6 ? null : `Seed-${NAMES[i % NAMES.length]}`,
    classes: [...new Set([pick(classes), ...(rand() < 0.5 ? [pick(classes)] : []), ...(rand() < 0.2 ? [pick(classes)] : [])])],
  }));
  // Each class she plays fights beside a career's mercenary of that class (one in ten hires none).
  for (const p of players) {
    p.mercs = {};
    for (const cls of p.classes) {
      const own = mercs.filter((m) => m.cls === cls);
      const [type, picks] = pick(ROTATION);
      p.mercs[cls] = rand() < 0.1 ? null : own.length ? pick(own) : { cls, type, name: Math.floor(rand() * 20), picks, ranks: {} as Save['ranks'] };
    }
  }
  const runs: RunRecord[] = [];
  let n = 0;
  const when = (age: number) => new Date(now - age * days * 86_400_000);
  const id = () => `seed_run_${String(n++).padStart(6, '0')}_${Math.floor(rand() * 1e9).toString(36)}`.slice(0, 32);
  for (const p of players) {
    for (const cls of p.classes) {
      // Heroes within D2's stat points (most players'); a veteran's from before the chest cap now and then.
      const veteran = rand() < 0.08;
      const fitting = (list: SeedHero[]) => {
        const within = list.filter((h) => withinCap(h));
        return veteran ? list.filter((h) => !withinCap(h)).concat(within) : within.length ? within : list;
      };
      const normal = fitting(byKind(cls, (h) => h.difficulty === 'normal' && h.act === 5));
      const hell = byKind(cls, (h) => h.difficulty === 'hell');
      const late = fitting(hell.filter((h) => h.act >= 5));
      const early = fitting(hell.filter((h) => h.act <= 2));
      const age = rand();
      if (normal.length) runs.push(seedRecord(pick(normal), p, { kind: 'difficulty', difficulty: 'normal' }, 1800 + 30 + rand() * 900, when(age + 0.05), id()));
      if (early.length && rand() < 0.8) runs.push(seedRecord(pick(early), p, { kind: 'difficulty', difficulty: 'nightmare' }, 1800 + 60 + rand() * 1100, when(age + 0.03), id()));
      if (late.length && rand() < 0.75) {
        const hero = pick(late);
        runs.push(seedRecord(hero, p, { kind: 'difficulty', difficulty: 'hell' }, 1800 + 120 + rand() * 1500, when(age + 0.02), id()));
        // Her climb: tiers 1 to a reach of her own, a clear each, slower as they rise; now and then a replay.
        const reach = Math.max(1, Math.min(tiers, Math.round(tiers * Math.pow(rand(), 0.7))));
        for (let tier = 1; tier <= reach; tier += tier < 10 ? 1 : 1 + Math.floor(rand() * 3)) {
          const time = 360 + 12 + tier * (2 + rand() * 4) + rand() * 60;
          const affixes = [...AFFIXES].sort(() => rand() - 0.5).slice(0, Math.min(5, 1 + Math.floor(tier / 3)));
          runs.push(seedRecord(hero, p, { kind: 'tier', tier }, time, when(Math.max(0, age - (tier / reach) * age)), id(), { affixes, replay: rand() < 0.08 }));
        }
      }
    }
  }
  // A few flagged, as real ones would be: heroes from before the chest cap (points past D2's), an altered Strength, a
  // Normal faster than the bosses come.
  const flaggable = runs.filter((r) => r.board.kind === 'tier' && r.hero.level > 60 && r.flags.length === 0);
  for (let i = 0; i < Math.min(2, flaggable.length); i++) {
    const r = flaggable[Math.floor(rand() * flaggable.length)];
    r.hero.points.cards.vitality += 40;
    r.hero.attributes.vitality += 200;
  }
  const altered = runs.find((r) => r.board.kind === 'difficulty' && r.board.difficulty === 'hell');
  if (altered) altered.hero.attributes.strength += 150;
  const fast = runs.find((r) => r.board.kind === 'difficulty' && r.board.difficulty === 'normal');
  if (fast) fast.time = 1712.4;
  // A mercenary past her level, as an altered save's would be.
  const lifted = runs.find((r) => r.merc && r.board.kind === 'tier' && r.hero.level < 90 && r.flags.length === 0);
  if (lifted?.merc) lifted.merc.level = lifted.hero.level + 6;
  return runs;
}

/** The records stored as the service stores them: validated, their flags joined, the player as her public id. */
export async function storedRuns(records: RunRecord[]): Promise<StoredRun[]> {
  const stored: StoredRun[] = [];
  for (const record of records) {
    const valid = validateRecord(JSON.parse(JSON.stringify(record)));
    if ('error' in valid) throw new Error(`seed: a record the service would refuse (${valid.error})`);
    const flags = unionFlags(sentFlags(valid), recordFlags(valid));
    stored.push({ ...valid, flags, player: await publicId(valid.player), receivedAt: valid.endedAt });
  }
  return stored;
}

/** One of Hardcore's calls the seed makes (HOR-3540), in order: its path under /api/leaderboard and its body. */
export interface SeedCall {
  path: '/hc/checkin' | '/hc/act' | '/hc/runs' | '/hc/deaths';
  body: unknown;
}

/**
 * Hardcore's seed (HOR-3540): a share of the players' heroes again as Hardcore heroes, each of her clears a run the
 * game would make of it (src/game/hcLife.ts): checked in, its acts begun, its clear sent as a version 7 record with her
 * life record and her climb, her record trimmed as the service confirms. About one in four falls in her last run, so the
 * ladder has its dead. Played through the service's own handler (or posted), in order.
 */
export function seedHardcore(records: RunRecord[], options: { share?: number; seed?: number } = {}): SeedCall[] {
  const { share = 0.35, seed = 3540 } = options;
  const rand = random(seed);
  const id22 = () => Array.from({ length: 22 }, () => 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-'[Math.floor(rand() * 64)]).join('');
  const heroes = new Map<string, RunRecord[]>();
  for (const r of records) if (!r.flags.length) heroes.set(`${r.player}/${r.hero.class}`, [...(heroes.get(`${r.player}/${r.hero.class}`) ?? []), r]);
  const calls: SeedCall[] = [];
  for (const runs of heroes.values()) {
    if (rand() >= share) continue;
    const hero = id22();
    const key = heroKey(hero);
    let life: Life = newLife(key);
    const climb: Climb = { hero, base: claim(hero, 0, 0), steps: [] };
    let clock = 0;
    const dies = rand() < 0.25;
    const ordered = [...runs].sort((a, b) => Date.parse(a.endedAt) - Date.parse(b.endedAt));
    for (const [i, r] of ordered.entries()) {
      const end = Math.floor(Date.parse(r.endedAt) / 1000);
      const start = end - Math.ceil(r.time);
      const ticket = id22();
      const common = { v: HC_CALLS, player: r.player, name: r.name, build: r.build, class: r.hero.class, level: r.hero.level, xp: r.hero.xp };
      // The service confirms each call's record: the game trims it, so the next starts there.
      const sent = () => {
        const record = { k: key, ...structuredClone(life) };
        life = { base: lifeHead(life), steps: [] };
        return record;
      };
      addLifeStep(life, { k: 'i', t: ticket, a: start });
      calls.push({ path: '/hc/checkin', body: { ...common, ticket, life: sent() } });
      const acts = r.board.kind === 'tier' ? [r.act === 'cows' ? 'cows' : String(r.act ?? 1)] : ['1', '2', '3', '4', '5'];
      for (const [n, act] of acts.entries()) {
        const where = `hc-${r.board.kind === 'tier' ? `tier-${r.board.tier}` : r.board.difficulty}:${act}`;
        const step = addLifeStep(life, { k: 'b', w: where, a: start + Math.floor((n * r.time) / acts.length) });
        calls.push({ path: '/hc/act', body: { v: HC_CALLS, key, ticket, where, h: step.h } });
      }
      if (dies && i === ordered.length - 1) {
        addLifeStep(life, { k: 'e', e: 'd', a: end });
        const fell = { difficulty: r.board.kind === 'tier' ? 'hell' : r.board.difficulty, ...(r.board.kind === 'tier' && { tier: r.board.tier }), act: r.board.kind === 'tier' ? 1 : 1 + Math.floor(rand() * 5), at: end, by: pick(rand, ['Venom Lord', 'Oblivion Knight', 'Gloam', 'Doom Knight', 'Baal']) };
        calls.push({ path: '/hc/deaths', body: { ...common, life: sent(), fell } });
        break;
      }
      addLifeStep(life, { k: 'e', e: 'c', a: end });
      if (r.board.kind === 'tier') {
        clock += Math.ceil(r.time);
        addStep(climb, { t: r.board.tier, c: clock, s: Math.floor(r.time), a: end });
      }
      const { climb: _, ...rest } = r;
      calls.push({ path: '/hc/runs', body: { ...rest, v: HC_RECORD, mode: 'hc', runId: id22(), life: sent(), ...(climb.steps.length && { climb: { ...structuredClone(climb), top: clock, deep: Math.max(0, ...climb.steps.map((s) => s.t)) } }) } });
    }
  }
  return calls;
}

const pick = <T>(rand: () => number, list: readonly T[]) => list[Math.floor(rand() * list.length)];
