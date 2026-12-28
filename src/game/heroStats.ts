// The character screen's numbers (HOR-222): D2's stats with what each does in this game on hover, what each skill the
// hero holds deals (skillDamage.ts), and the same for the hero with an item swapped in, to preview a change of gear.
import { fitNumber, wholeNumber } from './numberText.ts';
import { castRateCap, castRateCeiling, castShare, fcrAtCap, fcrAtCeiling, fcrSpeed, SOFT_CAP } from './fcr.ts';
import { kitFor, type PassiveId } from './classes/index.ts';
import { keepOffHeroState, putKeysInOrder } from './offHero.ts';
import type { SkillDef } from './classes/kit.ts';
import { CLASS_TREES, SKILL_PAGES, type SkillPage } from './classes/trees.ts';
import { applyGear, heldBonus, type StatTotals } from './items.ts';
import { energyDamageOf } from './config.ts';
import { wearGearAuras } from './gearSkills.ts';
import { keepLent, lifePerVitality, lifeText, liveRegen } from './life.ts';
import { BASE_SPEED } from './player.ts';
import { heroResistance, MAX_ABSORB, physicalTaken, reducedCap, reducedTotal, resistCap, resistTotal } from './combat.ts';
import { TERROR_CAPS } from './terrorCaps.ts';
import { TIER_LIFE_FROM } from '../leaderboard/rules.ts';
import { DEFENSE_ROLLS, heroDefense } from './defense.ts';
import { buildDamage, rateText, totalDamage, type ShownDamage } from './skillDamage.ts';
import type { Learned } from './skills.ts';
import { statPages, type StatPage } from './statPages.ts';
import { strikeStats } from './strikes.ts';
import type { Element, Player } from './types.ts';
import { ATTRIBUTES, CRIT_NOTE, NECRO_ENERGY_NOTE, PASSIVES, passiveTree, syncPassives, type Attribute } from './upgrades.ts';
import { d2Recipe, weaponDamageRange } from './weaponRecipe.ts';

/** One stat on the character screen. `tree` marks the +skills of one of the class's skill trees. */
export interface StatView {
  label: string;
  value: string;
  tree?: SkillPage;
  /** What it does here, for its hover: D2's stats mean other things in this game. */
  hint?: string[];
  /** The number behind `value`, higher being better, for a preview's up and down. */
  num?: number;
  /** `value` short, where it's long, for an item box's line on what wearing the item would change. */
  brief?: string;
  /** Shown in red, as D2's screen shows a resistance below zero (HOR-1026). */
  low?: boolean;
}

/** Everything the screen shows that gear changes. */
export interface HeroNumbers {
  stats: StatView[];
  skills: ShownDamage[];
  /** The character screen's extra pages (statPages.ts, HOR-5891); unset where it has none (a gear preview's). */
  pages?: StatPage[];
}

/** What wearing an item would make of the hero's numbers, or why it can't be worn. */
export type GearPreview = { numbers: HeroNumbers } | { refused: string };

const pct = (n: number) => `${Math.round(n * 100)}%`;
const signed = (n: number) => `${n >= 0 ? '+' : ''}${pct(n)}`;

/** What the screen counts besides the hero's own stats. */
export interface HeroSheet {
  /** Strength, Dexterity, Vitality and Energy as D2 counts them: the class's, the run's points and gear's. */
  attributes: Record<Attribute, number>;
  /** The class's own, which do nothing past what every hero of the class has. */
  start: Record<Attribute, number>;
  /** Gear's D2 weapon properties added up, as D2 words them (items.ts gearProperties, HOR-227). */
  gear: { label: string; value: string }[];
  gold: number;
  /**
   * What lowers each resistance (combat.ts resistPenaltyOf: the difficulty's ResistPenalty, a Conviction she stands in),
   * which the resistances show after, as D2's screen shows them.
   */
  resistPenalty?: (element: Element) => number;
  /** D2's mana, now and at most (mana.ts), and the Faster Cast Rate gear's mana makes here, for its box (HOR-1026). */
  mana?: { now: number; max: number; fcr: number };
  /** A Terror tier run: Terror's caps and Vitality (terrorCaps.ts, HOR-5902), which the rows then show. */
  terror?: boolean;
}

/**
 * What each of gear's D2 weapon properties does here (HOR-227's tuning, items.ts gearTotals and strikes.ts): they
 * reach the skills through Attack Damage, Faster Cast Rate and the strike stats, so the skills' numbers below count them.
 */
const GEAR_HINTS: Record<string, string[]> = {
  'Enhanced Damage': ['Adds 0.4% Attack Damage a percent'],
  'Minimum Damage': ['Added to every weapon blow: its share of the average goes to Attack Damage'],
  'Maximum Damage': ['Added to every weapon blow: its share of the average goes to Attack Damage'],
  'Attack Rating': ['Every blow lands here: Attack Rating is critical strike chance instead', CRIT_NOTE],
  'Enhanced Defense': DEFENSE_ROLLS ? ["Raises each armour's own Defense"] : ["Raises each armour's own Damage Reduction: counted in Damage Reduced"],
  Mana: ['Speeds up casting: a quarter of a percent Faster Cast Rate a point'],
  'Fire Damage': ['Added to every weapon blow: its average goes to Attack Damage'],
  'Cold Damage': ['Added to every weapon blow: its average goes to Attack Damage'],
  'Lightning Damage': ['Added to every weapon blow: its average goes to Attack Damage'],
  'Poison Damage': ['Poisons the monster a weapon blow hits for its length: a stronger poison replaces it, a second never adds'],
  'Life Stolen Per Hit': ["Physical hits heal you by a share of their damage, less from monsters D2 drains less"],
  'Mana Stolen Per Hit': ['Speeds up casting: Faster Cast Rate, as what fighting pours in'],
  // Past TIER_LIFE_FROM a tier's own life over D2's tables divides it too (strikes.ts crushPlayers, enemies.ts lifeScale,
  // HOR-8337); the line said a flat quarter, and players read the shrinking share as broken (HOR-9162).
  'Crushing Blow': [
    "Chance a physical hit takes a quarter of the monster's life, an eighth of a boss's; half that for missiles",
    `Less past Terror tier ${TIER_LIFE_FROM}, the deeper the less: the life a tier adds its monsters shrinks the share`,
  ],
  'Deadly Strike': ['Chance of a critical strike: double physical damage', CRIT_NOTE],
  'Open Wounds': ['Chance a physical hit makes the monster bleed for 8 seconds'],
};

/**
 * The damage properties' hints for a hero whose weapon skills strike with D2's recipe (weaponRecipe.ts d2Recipe,
 * HOR-6337): there they do what D2's do, which GEAR_HINTS' Attack Damage words had players read as worthless (HOR-8649).
 */
const RECIPE_HINTS: Record<string, string[]> = {
  'Enhanced Damage': ["On your weapon, its jewels' too: raises the weapon's own damage, as in D2", 'On other gear: adds to the percentage Strength and your +% Damage add to'],
  'Minimum Damage': ["Added to your weapon's least damage after its Enhanced Damage, as in D2"],
  'Maximum Damage': ["Added to your weapon's most damage after its Enhanced Damage, as in D2"],
  'Fire Damage': ["Added to every weapon skill's hit as fire"],
  'Cold Damage': ["Added to every weapon skill's hit as cold"],
  'Lightning Damage': ["Added to every weapon skill's hit as lightning"],
};

/** What gear's property `label` does for `p` (GEAR_HINTS, or RECIPE_HINTS under D2's recipe). */
const gearHint = (p: Player, label: string) => (d2Recipe(p) ? (RECIPE_HINTS[label] ?? GEAR_HINTS[label]) : GEAR_HINTS[label]);

/**
 * The character screen's Weapon Damage (HOR-8649), for a hero whose weapon skills strike with D2's recipe: each hand's
 * damage in D2's points, as D2's screen shows it (weaponRecipe.ts weaponDamageRange). The Attack Damage row showed a
 * number those skills no longer strike with, so an ethereal Fury that hits half again as hard read +124% to +133%.
 */
function weaponDamageRow(p: Player): StatView {
  const { right, left } = weaponDamageRange(p);
  const range = ([min, max]: [number, number]) => `${min}-${max}`;
  return {
    label: 'Weapon Damage',
    value: left ? `${range(right)} / ${range(left)}` : range(right),
    num: (right[0] + right[1]) / 2,
    hint: [
      "Your weapon's damage as Diablo II's screen shows it, in its points",
      'Its base (half again if ethereal) with its own Enhanced Damage, then +Minimum and +Maximum Damage',
      "Times Strength's and Dexterity's bonus, the masteries, your +% Damage and Enhanced Damage from other gear",
      "Weapon skills hit with it and their own +% damage: each skill's hit is on Damage",
      ...(left ? ['Right hand / left hand: each weapon strikes with its own damage'] : []),
    ],
  };
}

/** The Attack Damage row's hover: what it raises (combat.ts attackPower), which under D2's recipe is no longer the blow. */
function attackDamageHint(p: Player): string[] {
  if (!d2Recipe(p)) return ["More damage from weapon skills (arrows, javelins, blows, throws): the weapon's damage and gear's +% Attack Damage"];
  return [
    "Raises the fire, cold, lightning and magic that auras, Enchant and Fire Claws add to weapon skills, not your gear's own",
    ...(p.cls === 'assassin' ? ["And the skills that take a share of your weapon without striking with it: blades, shadows and traps"] : []),
    "Your weapon skills' physical damage goes by Weapon Damage",
  ];
}

/**
 * Where gear's mana goes (HOR-3210): skills fire on cooldowns with no mana pool, so its mana stats are Faster Cast Rate
 * (itemStats.ts MANA_CAST_RATE). Damage Taken Goes To Mana by D2's name: three players filed it as broken, the blue
 * globe never filling.
 */
export const MANA_SOURCES = "Gear's mana, Damage Taken Goes To Mana too, is Faster Cast Rate here: there's no mana pool to fill";

/**
 * Gear's Increased Attack Speed (HOR-3412, a player asked whether it and Faster Cast Rate stack or overlap): half of it
 * goes into her one Faster Cast Rate total, which every skill and every attack recharges by.
 */
const attackSpeedHint = (p: Player, ias: number) => [
  `Adds +${Math.round(ias / 2)}% Faster Cast Rate: half as much, in the same total`,
  // A weapon skill under D2's recipe takes it whole, at its own rate and cap (weaponRecipe.ts attackRate, HOR-9163).
  d2Recipe(p) ? 'Weapon skills take it whole, at a speed and cap of their own' : 'Skills and attacks share that one speed and one cap',
];

/**
 * The Faster Cast Rate box (HOR-3412): her total first, as gear and cards give it, then what it does; on its hover what
 * goes into it, the hastes on top, her cap, the total that reaches it and how much is past it. It showed only the
 * cooldowns' share, so a player at the cap couldn't see her Faster Cast Rate doing nothing. Since the cap went soft
 * (HOR-4166) it names both ends for a caster: where every haste starts counting at half, and her cap past it, each with
 * the total that reaches it, then how much of hers counts at half and how much does nothing. A Paladin's, a Barbarian's
 * or an Amazon's cap stayed hard (fcr.ts SOFT_CAP), so his names the cap alone, as before.
 */
function fasterCastRate(p: Player): StatView {
  const fcr = p.fcr ?? 0;
  const share = castShare(p);
  const base = 1 + (p.castBase ?? 0) / 100;
  // Every haste outside the pool but Charsi's: Warmth, Fanaticism, Burst of Speed, the Druid's sun.
  const haste = fcrSpeed(fcr) / p.castSpeed / base;
  const atCap = fcrAtCap(p);
  const atCeiling = fcrAtCeiling(p);
  const half = Math.round((1 - 100 / castRateCap(p)) * 100);
  const shortest = pct(1 - 100 / castRateCeiling(p));
  return {
    label: 'Faster Cast Rate',
    value: `+${Math.round(fcr)}% · ${pct(1 - share)} shorter cooldowns`,
    num: 1 - share,
    brief: pct(1 - share),
    hint: [
      // Meditation's goes in too, the Paladin's alone (paladin.ts meditationFcr).
      p.cls === 'paladin' ? 'From gear, half its Increased Attack Speed, its mana and the card, and Meditation' : 'From gear, half its Increased Attack Speed, its mana and the card',
      MANA_SOURCES,
      // A weapon skill under D2's recipe strikes at its own rate, through its own soft cap (weaponRecipe.ts attackRate,
      // attackShare): this total's cap isn't its, and players read "does nothing" past it as their weapon skills' (HOR-9163).
      ...(d2Recipe(p)
        ? [`Every skill but a weapon skill recharges in ${pct(share)} of its time`, "Weapon skills swing at a speed and cap of their own: gear's Increased Attack Speed counts whole there, its Faster Cast Rate not"]
        : [`Every skill and attack recharges in ${pct(share)} of its time`]),
      ...(haste > 1.005 ? [`Your skills' hastes: ×${haste.toFixed(2)} on top, under the same cap`] : []),
      ...(base > 1 ? [`Charsi's ranks: +${Math.round((base - 1) * 100)}% on top, and on the cap`] : []),
      ...(!SOFT_CAP.has(p.cls)
        ? []
        : [atCap > 0 ? `Hastes count at half past ${half}% shorter, reached at +${Math.round(atCap)}% Faster Cast Rate` : `Hastes count at half past ${half}% shorter, reached by your skills' hastes alone`]),
      // With no haste besides the pool, never: its rate nears 260, short of the 300 the cap takes (fcr.ts fcrAtCeiling).
      atCeiling === Infinity
        ? `Your cap: ${shortest} shorter, more than Faster Cast Rate reaches alone`
        : atCeiling > 0
          ? `Your cap: ${shortest} shorter, reached at +${Math.round(atCeiling)}% Faster Cast Rate`
          : `Your cap: ${shortest} shorter, reached by your skills' hastes alone`,
      ...(Math.min(fcr, atCeiling) - atCap >= 1 ? [`+${Math.round(Math.min(fcr, atCeiling) - atCap)}% of it counts at half`] : []),
      ...(fcr - atCeiling >= 1
        ? [d2Recipe(p) ? `+${Math.round(fcr - atCeiling)}% of it is past your cap: no faster for skills but weapon skills, whose own speed goes on` : `+${Math.round(fcr - atCeiling)}% of it is past your cap and does nothing now`]
        : []),
    ],
  };
}

/** The number in a property's value ("+12%", "3-7 over 2 seconds": the most), for a preview's up and down. */
const amountOf = (value: string) => Math.max(0, ...(value.match(/\d+(\.\d+)?/g)?.slice(0, 2).map(Number) ?? [0]));

// D2's character screen's four resistances (HOR-258).
const RESISTANCES: [Element, string][] = [
  ['fire', 'Fire Resistance'],
  ['cold', 'Cold Resistance'],
  ['lightning', 'Lightning Resistance'],
  ['poison', 'Poison Resistance'],
];

/** Her Absorb of `element`, as her gear words it (items.ts): its percent within D2's 40, its points at her level. */
function absorbHint(p: Player, element: Element): string[] {
  const a = p.absorb?.[element];
  if (!a) return [];
  const name = `${element[0].toUpperCase()}${element.slice(1)} Absorb`;
  const percent = Math.round(Math.min(MAX_ABSORB, a.percent));
  const points = a.flat + Math.floor((a.perLevel * p.level) / 8);
  return [...(percent > 0 ? [`${name} ${percent}%`] : []), ...(points > 0 ? [`+${points} ${name}`] : [])];
}

/** The hero's stats, each with what it does here; `skills`, what its skills deal, for the Damage box. */
export function heroStats(p: Player, { attributes, start, gear, gold, resistPenalty = () => 0, mana, terror = false }: HeroSheet, skills: ShownDamage[] = []): StatView[] {
  const perSecond = totalDamage(skills);
  const added = (a: Attribute) => attributes[a] - start[a];
  const kit = kitFor(p.cls);
  // Each of the class's trees: what every skill and passive on it gets from gear (+all and +that tree, HOR-386), and
  // what its skills get besides from an element's +skills they all share (passives have no element).
  const trees = SKILL_PAGES.map((page): StatView => {
    const onTree = kit ? (Object.values(kit.skills) as SkillDef[]).filter((def) => def.tree === page) : [];
    // Not a D2 item on the tree (the Druid's pelts), which gear's +skills don't reach (HOR-3626).
    const passives = kit ? [...Object.keys(kit.passives), 'telekinesis'].filter((id) => passiveTree(p.cls, id as PassiveId) === page && !PASSIVES[id as PassiveId].item) : [];
    const element = onTree.length ? Math.min(...onTree.map((def) => p.elementSkills[def.element])) : 0;
    const bonus = p.allSkills + p.treeSkills[page - 1];
    const name = CLASS_TREES[p.cls].trees[page - 1].name;
    const what = [onTree.length ? 'skill' : '', passives.length ? 'passive' : ''].filter(Boolean).join(' and ') || 'skill';
    return {
      label: name,
      value: element && passives.length ? `+${bonus}, skills +${bonus + element}` : `+${bonus + element}`,
      tree: page,
      num: bonus + element,
      hint: [`Levels gear adds to every ${name.replace(/ Skills$/, '')} ${what}`, `A level past a ${what.replace(' and ', ' or ')}'s maximum still adds to it, as in D2`],
    };
  });
  const attribute = (a: Attribute, does: string[]): StatView => ({
    label: a[0].toUpperCase() + a.slice(1),
    value: String(attributes[a]),
    num: attributes[a],
    hint: [`${start[a]} from the class, ${added(a)} from level-ups and gear`, ...does],
  });
  // Strength's and Dexterity's damage on a weapon blow go by the weapon held, as D2's StrBonus and DexBonus (HOR-1068).
  const held = heldBonus(p);
  const perPoint = (n: number) => String(Math.round(n * 100) / 100);
  return [
    attribute('strength', [
      'Each point past the class\'s: +1% physical damage',
      ...(held.str === 1 ? [] : [`With this weapon, +${perPoint(held.str)}% a point on its blows, as D2's weapons give`]),
    ]),
    attribute('dexterity', [
      `Each point past the class's: +0.2% critical strike chance, +${perPoint(0.6 * held.dex)}% weapon damage`,
      "Its weapon damage goes by the weapon, as D2's: all with a bow, none with an axe or a sword",
      CRIT_NOTE,
      'Blocking with a shield goes by it too',
    ]),
    attribute(
      'vitality',
      terror
        ? [`Each point past the class's: +${lifePerVitality(p.cls) * TERROR_CAPS.vitality} maximum life in Terror, +${lifePerVitality(p.cls)} elsewhere`]
        : [`Each point past the class's: +${lifePerVitality(p.cls)} maximum life`, `In Terror, twice as much`],
    ),
    attribute('energy', [`Each point past the class's is +${+(energyDamageOf(p.cls) * 100).toFixed(2)}% fire, cold, lightning, poison and magic damage`, ...(p.cls === 'necromancer' ? [NECRO_ENERGY_NOTE] : [])]),
    { label: 'Life', value: lifeText(p.life, p.maxLife), num: Math.floor(p.maxLife), hint: ['Life now, and its maximum'] },
    // D2's Mana box (HOR-1026), as the blue globe shows it: always full, what gear's mana does said in its hover.
    ...(mana
      ? [
          {
            label: 'Mana',
            value: `${fitNumber(Math.floor(mana.now), 4)} / ${fitNumber(mana.max, 4)}`,
            num: mana.max,
            hint: ['Skills never run out of mana here', 'Mana from items, leech and kills speeds up casting:', `+${Math.round(mana.fcr)}% Faster Cast Rate`],
          } as StatView,
        ]
      : []),
    // The build's damage a second, where D2's box prints real damage (HOR-906), in its whole points or "12.3k", "12.6B" where
    // the box is narrow (numberText.ts); gear's and shrines' +% Damage, which it showed before, in its hover. Each skill's hit and second
    // follow there (d2hud.ts skillLines). Its hover says what it counts (HOR-8288): each skill on one monster, as
    // skillDamage.ts reads it, with her own lowering and her hireling's auras on her (Game.ts besideMerc). What monsters
    // set in play isn't in it, and the damage meter counts it: the horde a hit reaches, their curses and auras, Static
    // Field's and Crushing Blow's share of their life; nor are items' skills (their procs).
    {
      label: 'Damage',
      value: rateText(perSecond, true),
      num: perSecond,
      hint: [
        "Every skill's damage a second, all together",
        "On one monster with no resistance of its own: your -% to Enemy Resistance and your hireling's auras count",
        "Not in it: more monsters hit at once, curses and auras on them (Battle Cry, Conviction), Static Field, Crushing Blow and items' skills",
        `Gear's +% Damage and shrines: ${signed(p.might - 1)}`,
        'On a physical hit it adds with Strength\'s and Dexterity\'s bonus',
      ],
    },
    // Under D2's recipe, the weapon's damage as D2's screen shows it (HOR-8649), in Attack Damage's box.
    ...(d2Recipe(p) ? [weaponDamageRow(p)] : []),
    // A weapon in each hand (HOR-374): both hands' Attack Damage, the right's then the left's, as D2's screen shows both
    // weapons' damage. Kept under D2's recipe for what it still raises, and for the leaderboard's check of it (legit.ts
    // attackProblem).
    {
      label: 'Attack Damage',
      value: p.offhand === undefined ? signed(p.weaponDamage - 1) : `${signed(p.weaponDamage - 1)} / ${signed(p.weaponDamage * p.offhand - 1)}`,
      num: p.weaponDamage,
      hint: [
        ...attackDamageHint(p),
        ...(p.offhand === undefined
          ? []
          : ['Right hand / left hand: each weapon strikes with its own damage', 'Two-weapon skills swing or throw with both in turn']),
        'Spells, auras and summons don\'t use it',
      ],
    },
    // Gear's D2 weapon properties, added up as D2 words them (HOR-227); its Mana in the Mana box where there is one.
    ...gear
      .filter(({ label }) => !(mana && label === 'Mana'))
      .map(({ label, value }): StatView => ({ label, value, num: amountOf(value), hint: label === 'Increased Attack Speed' ? attackSpeedHint(p, amountOf(value)) : gearHint(p, label) })),
    ...trees,
    fasterCastRate(p),
    { label: 'Faster Run/Walk', value: signed(p.speed / BASE_SPEED - 1), num: p.speed, hint: ['How much faster the hero runs'] },
    // D2's Defense, on its own box (HOR-5089): what monsters' blows and arrows roll against, as D2's (defense.ts).
    ...(DEFENSE_ROLLS
      ? [
          {
            label: 'Defense',
            value: fitNumber(heroDefense(p), 4),
            num: heroDefense(p),
            hint: [
              "Monsters' blows and arrows miss more: they hit by their Attack Rating against it, and their level against yours",
              'At least 5% of them hit, at most 95%, as in D2',
              "From armour, a quarter of Dexterity, and skills' +% Defense: Iron Skin, Shout, Defiance, Holy Shield, Werebear",
            ],
          } as StatView,
        ]
      : []),
    // D2's Damage Reduced (HOR-747): physical alone, at most 50%; what else cuts every hit (Thick Hide), apart. Energy
    // Shield takes its share from her mana instead (combat.ts, Player.absorbHit), never this.
    {
      label: 'Damage Reduced',
      value: pct(1 - physicalTaken(p, 0, terror)),
      num: 1 - physicalTaken(p, 0, terror),
      hint: [
        DEFENSE_ROLLS ? "Less damage from physical hits: gear's Damage Reduced, Charsi's ranks, Fade, Bone Armor" : "Less damage from physical hits: gear's Damage Reduced and Defense, Charsi's ranks, skills' Defense",
        terror
          ? `At most ${reducedCap(true)}% in Terror, ${reducedCap()}% elsewhere as in D2; fire, cold, lightning, magic and poison go by resistances`
          : `At most ${reducedCap()}%, as in D2, and ${reducedCap(true)}% in Terror; fire, cold, lightning, magic and poison go by resistances`,
        // What she holds past the cap, as the resistances' hover says it (HOR-9016): in the camp her 70 read 50% alone,
        // with nothing saying a Terror tier counts it up to 75%.
        ...(reducedTotal(p) > reducedCap(terror) ? [`${reducedTotal(p)}% before the cap: ${reducedTotal(p) - reducedCap(terror)}% over it`] : []),
      ],
    },
    ...(p.damageTaken < 1 ? [{ label: 'Damage Taken', value: pct(p.damageTaken), num: p.damageTaken, hint: ['Of every hit, whatever its element: the Werebear\'s Thick Hide'] }] : []),
    // As D2's screen: gear's and skills' resistances after the difficulty's penalty, within their cap, red below zero:
    // the very number combat.ts resisted() takes off a hit (HOR-1026). Its hover says too how far the sources go past
    // the cap, which D2's screen never shows, and her Absorb of the element in D2's item words (HOR-2602).
    ...RESISTANCES.map(([element, label]): StatView => {
      const penalty = resistPenalty(element);
      const value = Math.round(heroResistance(p, element, penalty, terror));
      const cap = resistCap(p, element, terror);
      const total = Math.round(resistTotal(p, element, penalty));
      return {
        label,
        value: `${value}%`,
        num: value,
        low: value < 0,
        hint: [
          `Less ${element} damage taken${penalty ? `, after this difficulty's ${penalty}` : ''}`,
          terror ? `At most ${cap}% in Terror, more with +% to Maximum Resist` : `At most ${cap}%, more with +% to Maximum Resist`,
          ...(total > cap ? [`${total}% before the cap: ${total - cap}% over it`] : []),
          ...absorbHint(p, element),
        ],
      };
    }),
    { label: 'Replenish Life', value: `${liveRegen(p).toFixed(1)} / s`, num: liveRegen(p), hint: ['Life regained every second'] },
    { label: 'Magic Find', value: `${Math.round(p.magicFind)}%`, num: p.magicFind, hint: ['Better chance that items dropped are magic, rare or unique', 'Diminishing for rares and uniques, as in D2'] },
    { label: 'Gold Find', value: signed(p.goldGain - 1), num: p.goldGain, hint: ['More gold from what monsters drop'] },
    // The gold she carries (HOR-4345): the bank, and in a run the run's gold not yet in it.
    { label: 'Gold', value: wholeNumber(gold), num: gold, hint: ['Gold banked for Charsi, and in a run the gold found so far'] },
  ];
}

/** The hero's stats and what its skills deal. */
export function heroNumbers(p: Player, learned: Learned, sheet: HeroSheet): HeroNumbers {
  const skills = buildDamage(p, learned);
  const stats = heroStats(p, sheet, skills);
  return { stats, skills, pages: statPages(p, sheet, stats, learned.skills) };
}

/**
 * `read` of the run's hero as if it wore gear totalling `to` in place of `from`: the gear's stats come off and the new
 * go on as a real swap does (items.ts applyGear), then everything is put back as it was, to the last digit, so nothing
 * the preview did stays with the hero. With the build's `passives`, those its +skills raise go up or down with it
 * (HOR-386), and come back with the old gear before the hero is put back (their classes keep some of their levels
 * off the hero, which only their own apply() undoes). Its auras are worn for the read and the old ones put back
 * (HOR-4454). The life the gear lends (its Increase Maximum Life, life.ts) is
 * kept off the hero too, and put back with it. The life she has now stays, at most the new maximum (HOR-7948).
 */
export function withGear<T>(p: Player, from: StatTotals, to: StatTotals, read: () => T, passives?: Learned['passives']): T {
  const saved = keep(p);
  const lent = keepLent(p);
  // What a class keeps of him off the hero (offHero.ts, HOR-8092): a Barbarian's Increased Stamina, which the passives'
  // sync below takes again at the preview's maximum life.
  const his = keepOffHeroState(p);
  const strikes = { ...strikeStats(p) };
  const life = p.life;
  let swapped = false;
  let unwear: (() => void) | undefined;
  try {
    applyGear(p, from, -1);
    applyGear(p, to, 1);
    swapped = true;
    // Its auras too, as the run's next frame would wear them (HOR-4454): Dream's Holy Shock on her blows.
    unwear = wearGearAuras(p);
    if (passives) syncPassives(p, passives);
    // The life she has now, at most the new maximum, as a real change of gear leaves it (Game.ts refreshGear): taking the
    // old gear off clamped it to the gear-less maximum, and the preview's Life row read her as hurt (HOR-7948).
    p.life = Math.min(life, p.maxLife);
    return read();
  } finally {
    unwear?.();
    if (passives && swapped) {
      applyGear(p, to, -1);
      applyGear(p, from, 1);
      syncPassives(p, passives);
    }
    restore(p, saved);
    lent();
    his();
    Object.assign(strikeStats(p), strikes);
  }
}

/**
 * Attributes as D2 counts them: the class's, `points` (Charsi's and the run's), gear's, and `gifts`, Lam Esen's Tomes'
 * (quests.ts cainGifts, HOR-2097). The gifts are never in the build's points (HOR-1636), so they're added here; what
 * they do is already on the hero (cainRewards.ts applyGifts), and the screen only shows the number.
 */
export function attributesOf(
  start: Record<Attribute, number>,
  points: Record<Attribute, number>,
  totals: StatTotals,
  gifts?: Record<Attribute, number>,
): Record<Attribute, number> {
  const gear = totals as unknown as Partial<Record<string, number>>;
  return Object.fromEntries(ATTRIBUTES.map((a) => [a, start[a] + points[a] + (gear[a] ?? 0) + (gifts?.[a] ?? 0)])) as Record<Attribute, number>;
}

// ——— Keeping the hero as it was ———

type Kept = Map<string, { value: unknown; copy?: unknown }>;

const isPlain = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && (Array.isArray(v) || Object.getPrototypeOf(v) === Object.prototype);

/** Each field's value, and a copy of each plain object or array (its numbers), to restore in place. */
function keep(p: Player): Kept {
  const kept: Kept = new Map();
  for (const [key, value] of Object.entries(p)) kept.set(key, isPlain(value) ? { value, copy: copyPlain(value) } : { value });
  return kept;
}

function copyPlain(v: unknown): unknown {
  if (!isPlain(v)) return v;
  if (Array.isArray(v)) return v.map(copyPlain);
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, copyPlain(x)]));
}

/** Puts every field back, the same objects holding the same numbers, and drops fields the swap added. */
function restore(p: Player, kept: Kept) {
  const hero = p as unknown as Record<string, unknown>;
  for (const key of Object.keys(hero)) if (!kept.has(key)) delete hero[key];
  for (const [key, { value, copy }] of kept) {
    if (isPlain(value)) refill(value, copy as Record<string, unknown>);
    hero[key] = value;
  }
}

/**
 * `target` back to `copy`'s contents, keeping its own nested objects, and a record's keys in their order (HOR-8481:
 * her passives' levels, which a sync walks in order, came back with Fanaticism moved after Penetrate).
 */
function refill(target: Record<string, unknown>, copy: Record<string, unknown>) {
  if (Array.isArray(target)) target.length = (copy as unknown as unknown[]).length;
  for (const key of Object.keys(target)) if (!(key in copy)) delete target[key];
  for (const [key, value] of Object.entries(copy)) {
    const now = target[key];
    if (isPlain(now) && isPlain(value) && Array.isArray(now) === Array.isArray(value)) refill(now, value);
    else target[key] = isPlain(value) ? copyPlain(value) : value;
  }
  if (!Array.isArray(target)) putKeysInOrder(target, Object.keys(copy));
}
