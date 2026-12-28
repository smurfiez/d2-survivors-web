// The wiki's data (HOR-3881): what the game's own code says, read as the game reads it, for the pages render.ts writes.
// Nothing here is typed by hand: every skill's line is its describe(level), every Terror number its function's. It
// runs in Node, through Vite's module loader (tools/wiki/extract.ts, tests/wiki.test.ts), and needs no game files:
// the pictures come from the site's hosted d2/ in the browser (wiki.ts).
// skills.ts first, as the game loads it: the class modules wait on it.
import { SKILLS, synergiesOf } from '../game/skills.ts';
import { baseSkills, classPassives, kitFor, ROSTER, type Kit, type PassiveId, type SkillId } from '../game/classes/index.ts';
import { SHARED_PASSIVE_IDS, type ClassName } from '../game/classes/kit.ts';
import { REQ_LEVELS } from '../game/classes/reqLevels.ts';
import { CLASS_TREES } from '../game/classes/trees.ts';
import { MAX_PASSIVES, MAX_SKILLS, SLOTS_PER_DIFFICULTY } from '../game/config.ts';
import { playersDamage, playersExperience, playersLife, tierPlayersTop } from '../game/difficulty.ts';
import koTable from '../game/lang/ko.json';
import { Translator } from '../game/lang/translate.ts';
import { levelRatio } from '../game/monlvl.ts';
import { SKILL_MODS } from '../game/skillMods.ts';
import { MAX_MOD_POINTS } from '../game/skillModSave.ts';
import { TERROR_FROM, TERROR_OFFERS, TIER_DEATH_XP, tierBossLevel, tierItemLevel, tierLevel } from '../game/terror.ts';
import { AFFIXES, affixCount, HORDE_FROM, LESS_HEALING, MORE_PACKS, PAY_PAST_RAMP, PAY_PER_TIER, RAMP_TIER } from '../game/terrorAffixes.ts';
import { DEEP_FROM, FASTEST_WAVES, FIELD_FULL_TIER, FIELD_GROWS, FIELD_MOST, FIELD_PACE_FROM, FIELD_PACE_TOP, RANK_WEIGHT, tierMonsters, WAVE_LEFT, WAVE_MOST, WAVE_NEXT, WAVE_SECONDS, WAVES, waveField } from '../game/terrorWaves.ts';
import { TIME_WARNING } from '../game/tierClock.ts';
import { ICONS } from '../game/ui.ts';
import { FAST_CLEARS, TIER_TIME_LIMIT } from '../leaderboard/rules.ts';
import { newBuild, PASSIVES, passiveTree, requiredLevel, synergyLines } from '../game/upgrades.ts';

/** A line in both languages: the Korean as the game shows it (ko.json), null where it has none (the page shows the English). */
export interface Both {
  en: string;
  ko: string | null;
}

export interface SkillLevel {
  level: number;
  text: Both;
  /** Seconds between casts at this level, before Faster Cast Rate; null for none. */
  recharge: number | null;
}

export interface ModOption {
  id: string;
  name: Both;
  describe: Both;
}

export interface WikiSkill {
  id: string;
  /** Its page's name in the URL. */
  slug: string;
  name: Both;
  /** D2's skill icon's name (ui.ts ICONS), as ui.json's skillIcons has it. */
  icon: string;
  tree: number;
  element: string;
  /** The required level the game uses (upgrades.ts requiredLevel) and D2's (reqLevels.ts). */
  req: number;
  reqD2: number | null;
  maxLevel: number;
  /** An evolution: reached through a chest, never offered on a level-up. */
  evolved: boolean;
  offeredOnLevelUp: boolean;
  /** What it evolves into, with which passive, from which character level at the soonest, and whether it keeps the base. */
  evolution: { into: string; passive: string; opensAt: number; keeps: boolean } | null;
  evolvesFrom: string[];
  /** Its synergies as the skill tree's hover words them (upgrades.ts synergyLines). */
  synergies: Both[];
  synergyFrom: string[];
  levels: SkillLevel[];
  caveat: Both | null;
  mods: ModOption[];
}

export interface WikiPassive {
  id: string;
  slug: string;
  name: Both;
  icon: string;
  shared: boolean;
  /** The class's D2 tree it's on (upgrades.ts passiveTree): gear's +skills reach it. Null for the shared ones. */
  tree: number | null;
  req: number;
  maxLevel: number;
  describe: Both;
  levels: { level: number; text: Both }[];
  /** The evolutions it's the catalyst of. */
  catalyses: { from: string; into: string }[];
  mods: ModOption[];
}

export interface WikiClass {
  id: ClassName;
  name: Both;
  blurb: Both;
  trees: Both[];
  skills: WikiSkill[];
  passives: WikiPassive[];
}

export interface TierRow {
  tier: number;
  monsterLevel: number;
  bossLevel: number;
  /** D2's /players the tier plays at. */
  players: number;
  monsters: number;
  /** A monster's life, damage and experience against the same monster at tier 1, before affixes. */
  life: number;
  damage: number;
  xp: number;
  affixes: number;
  itemLevel: number;
  /** What the tier pays, in percent (terrorAffixes.ts tierPay, HOR-5245). */
  magicFind: number;
  gold: number;
  items: number;
}

export interface TierPay {
  perTier: { magicFind: number; gold: number; experience: number; items: number };
  rampTier: number;
  pastRamp: { magicFind: number; gold: number };
}

/** Tier `tier`'s pay from `pay`, in percent (terrorAffixes.ts tierPay): the wiki's pages and its dial say it so. */
export function payAt(pay: TierPay, tier: number) {
  const ramped = (kind: 'magicFind' | 'gold') => pay.perTier[kind] * Math.min(tier, pay.rampTier) + pay.pastRamp[kind] * Math.max(0, tier - pay.rampTier);
  return { magicFind: ramped('magicFind'), gold: ramped('gold'), experience: pay.perTier.experience * tier, items: pay.perTier.items * tier };
}

export interface WikiTerror {
  rows: TierRow[];
  waves: { count: number; field: number[]; grows: { from: number; top: number; most: number; tierFrom: number; fullAt: number; cap: number }; next: number; left: number; most: number; seconds: number; fastest: number; weights: { champion: number; unique: number } };
  limit: number;
  warning: number;
  fastClears: { under: number; jump: number }[];
  firstTier: { monsterLevel: number; offers: number };
  deathXp: number;
  affixes: { id: string; name: Both; from: number }[];
  /** What a tier pays by its number, in percent a tier (terrorAffixes.ts tierPay, HOR-5245). */
  tierPay: TierPay;
  hordeFrom: number;
  morePacks: number;
  lessHealing: number;
  /** The first tier whose drops roll at item level 99. */
  itemLevel99: number;
}

export interface WikiData {
  rules: { skills: number; passives: number; morePerDifficulty: number; modPoints: number };
  classes: WikiClass[];
  shared: WikiPassive[];
  terror: WikiTerror;
}

const translator = new Translator([koTable as Record<string, string>]);
const HANGUL = /[가-힣]/;
/** `en` and its Korean as the game shows it (translate.ts). */
export function both(en: string): Both {
  const shown = translator.translate(en);
  return { en, ko: HANGUL.test(shown) ? shown : null };
}

/** A name as a URL's: "Fire Ball" → fire-ball. */
export const slugOf = (name: string) =>
  name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

/** The classes in the order of the game's class select (classes/index.ts ROSTER). */
const ORDER = ROSTER.map((r) => r.id as ClassName);

const modsOf = (id: string): ModOption[] => (SKILL_MODS[id] ?? []).map((o) => ({ id: o.id, name: both(o.name), describe: both(o.describe) }));

function passiveOf(cls: ClassName, kit: Kit, id: PassiveId, skillIds: SkillId[]): WikiPassive {
  const def = PASSIVES[id];
  const shared = (SHARED_PASSIVE_IDS as readonly string[]).includes(id);
  return {
    id,
    slug: slugOf(def.name),
    name: both(def.name),
    // Three shared passives have no D2 icon (ui.ts ICONS is ''): their name's initial stands in.
    icon: ICONS[id] || def.name,
    shared,
    tree: shared ? null : passiveTree(cls, id),
    req: requiredLevel(newBuild(kit), id),
    maxLevel: def.maxLevel,
    describe: both(def.describe),
    levels: Array.from({ length: def.maxLevel }, (_, i) => ({ level: i + 1, text: both(def.at?.(i + 1) ?? def.describe) })),
    catalyses: skillIds.filter((s) => SKILLS[s].evolution?.passive === id).map((s) => ({ from: s as string, into: SKILLS[s].evolution!.into as string })),
    mods: modsOf(id),
  };
}

function classOf(cls: ClassName): WikiClass {
  const kit = kitFor(cls) as Kit;
  const build = newBuild(kit);
  const req = (id: string) => requiredLevel(build, id as SkillId);
  const skillIds = Object.keys(kit.skills) as SkillId[];
  const bases = new Set(baseSkills(kit));
  const entry = ROSTER.find((r) => r.id === cls)!;
  const skills = skillIds.map((id): WikiSkill => {
    const def = SKILLS[id];
    const evo = def.evolution;
    return {
      id,
      slug: slugOf(def.name),
      name: both(def.name),
      icon: ICONS[id],
      tree: def.tree,
      element: def.element,
      req: req(id),
      reqD2: REQ_LEVELS[id] ?? null,
      maxLevel: def.maxLevel,
      evolved: !!def.evolved,
      offeredOnLevelUp: bases.has(id),
      evolution: evo ? { into: evo.into as string, passive: evo.passive as string, opensAt: Math.max(req(evo.into), req(evo.passive)), keeps: !!evo.keeps } : null,
      evolvesFrom: skillIds.filter((other) => SKILLS[other].evolution?.into === id),
      synergies: synergyLines(id).map((w) => both(w[0])),
      synergyFrom: synergiesOf(id).map((s) => s.from as string),
      levels: Array.from({ length: def.maxLevel }, (_, i) => {
        const recharge = def.cooldown(i + 1);
        return { level: i + 1, text: both(def.describe(i + 1)), recharge: Number.isFinite(recharge) && recharge > 0 ? recharge : null };
      }),
      caveat: def.caveat ? both(def.caveat) : null,
      mods: modsOf(id),
    };
  });
  return {
    id: cls,
    name: both(entry.name),
    blurb: both(entry.blurb),
    trees: CLASS_TREES[cls].trees.map((t) => both(t.name)),
    skills,
    passives: classPassives(kit).map((id) => passiveOf(cls, kit, id as PassiveId, skillIds)),
  };
}

/** The tiers the Terror page lists: every one to 100, then a few past it for the dial's far end. */
export const TERROR_TIERS = [...Array.from({ length: 100 }, (_, i) => i + 1), 150, 200, 300, 500, 1000];

function terror(): WikiTerror {
  const one = tierLevel(1);
  const at = (stat: 'hp' | 'damage' | 'xp', tier: number) => levelRatio('hell', stat, one, tierLevel(tier));
  const top1 = tierPlayersTop(1);
  const pay: TierPay = { perTier: { ...PAY_PER_TIER }, rampTier: RAMP_TIER, pastRamp: { ...PAY_PAST_RAMP } };
  const rows = TERROR_TIERS.map((tier): TierRow => {
    const players = tierPlayersTop(tier);
    return {
      tier,
      monsterLevel: tierLevel(tier),
      bossLevel: tierBossLevel(tier),
      players,
      monsters: tierMonsters(tier),
      life: (at('hp', tier) * playersLife(players)) / playersLife(top1),
      damage: (at('damage', tier) * playersDamage('hell', players)) / playersDamage('hell', top1),
      xp: (at('xp', tier) * playersExperience(players)) / playersExperience(top1),
      affixes: affixCount(tier),
      itemLevel: tierItemLevel(tierLevel(tier)),
      ...payAt(pay, tier),
    };
  });
  const itemLevel99 = TERROR_TIERS.find((t) => tierItemLevel(tierLevel(t)) >= 99)!;
  return {
    rows,
    waves: {
      count: WAVES,
      field: Array.from({ length: WAVES }, (_, i) => waveField(i)),
      // HOR-8337: past tier `tierFrom` the field grows with the wave, `cap` times by tier `fullAt`; a fast killer's grows
      // again, from `from` kills a minute to `most` times it at `top`; both together at most `cap` times.
      grows: { from: FIELD_PACE_FROM, top: FIELD_PACE_TOP, most: FIELD_GROWS, tierFrom: DEEP_FROM, fullAt: FIELD_FULL_TIER, cap: FIELD_MOST },
      next: WAVE_NEXT,
      left: WAVE_LEFT,
      most: WAVE_MOST,
      seconds: WAVE_SECONDS - 1,
      fastest: FASTEST_WAVES,
      weights: { champion: RANK_WEIGHT.champion ?? 1, unique: RANK_WEIGHT.boss ?? 1 },
    },
    limit: TIER_TIME_LIMIT,
    warning: TIME_WARNING,
    fastClears: FAST_CLEARS.map((f) => ({ ...f })),
    firstTier: { monsterLevel: TERROR_FROM + 1, offers: TERROR_OFFERS },
    deathXp: TIER_DEATH_XP,
    affixes: AFFIXES.map((a) => ({ id: a.id, name: both(a.name), from: a.from })),
    tierPay: pay,
    hordeFrom: HORDE_FROM,
    morePacks: MORE_PACKS,
    lessHealing: LESS_HEALING,
    itemLevel99,
  };
}

/** Everything the wiki shows, read from the game's code now. */
export function wikiData(): WikiData {
  const classes = ORDER.map(classOf);
  const amazon = kitFor('amazon') as Kit;
  const shared = SHARED_PASSIVE_IDS.map((id) => passiveOf('amazon', amazon, id as PassiveId, []));
  // A shared passive is the catalyst of evolutions in several classes: every class's.
  for (const p of shared) {
    for (const c of classes) for (const s of c.skills) if (s.evolution?.passive === p.id) p.catalyses.push({ from: s.id, into: s.evolution.into });
  }
  return {
    rules: { skills: MAX_SKILLS, passives: MAX_PASSIVES, morePerDifficulty: SLOTS_PER_DIFFICULTY, modPoints: MAX_MOD_POINTS },
    classes,
    shared,
    terror: terror(),
  };
}
