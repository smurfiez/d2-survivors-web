import { installedClasses } from './classes/warlockInstalled.ts';
import { SimMath } from './simMath.ts';
import { wholeNumber } from './numberText.ts';
import { simRandom } from './simRandom.ts';
import { addFcr, fcrCard, fcrGain, fcrSpeed } from './fcr.ts';
import { baseSkills, classPassives, CLASS_PASSIVES, kitFor, type Kit } from './classes/index.ts';
import { SHARED_PASSIVE_IDS, type PassiveDef, type SharedPassiveId } from './classes/kit.ts';
import { ENERGY_DAMAGE, energyDamageOf, MAX_PASSIVES, MAX_SKILLS, SLOTS_PER_DIFFICULTY, TELEKINESIS_MAX } from './config.ts';
import { FIRST_CARD_EXCEPTIONS, REQ_LEVELS } from './classes/reqLevels.ts';
import { addFrw } from './frw.ts';
import { gainVitality, keepGearLife } from './life.ts';
import { heldType, isItemType } from './items.ts';
import { CLASS_TREES, type SkillPage } from './classes/trees.ts';
import type { ClassName } from './classes/kit.ts';
import type { Difficulty } from './difficulty.ts';
import { buildDamage } from './skillDamage.ts';
import { SKILLS, synergiesOf, type Learned } from './skills.ts';
import { strikeStats } from './strikes.ts';
import { runPay } from './terrorAffixes.ts';
import type { Element, PassiveId, Player, SkillId, SkillState, World } from './types.ts';
import { withWeaponTimes } from './weaponRecipe.ts';

/** The Faster Cast Rate card's percent a level, into her one total (fcr.ts, HOR-746). */
export const CARD_FCR = 10;

/**
 * The Replenish Life card's life a second a level (HOR-980). It stands in for D2's Replenish Life, an item's: a flat
 * N/256 of a point of life every frame (D2Game EVENTS_HpRegen), so D2's best affix, of Revivification's +15, is 1.5 of
 * D2's life a second and 2.9 of this game's (LIFE_SCALE). The card's five levels give 2.5, under it. At 1 a level its
 * 5 a second, with gear's, outhealed what reached a kiting hero in Nightmare's first three acts (2-5 a second: the
 * harness's continued arm, pacing.ts --heals); standing still she takes 20-60 a second there, and regen gave 1-2% of it.
 */
export const CARD_REGEN = 0.5;
/**
 * The Replenish Life card's share of her maximum life a second a level, on top of CARD_REGEN (HOR-8669, the owner, 26 Nov:
 * the skills players skip made wanted). Its flat 2.5 a second at 5 was worth something at level 5 and nothing at 99:
 * live's T100 board took it in 3% of Amazon runs, 0% of Paladin runs. At 5 it's 1% of her life a second, her own life
 * as it is, never the Terror tier's.
 */
export const CARD_REGEN_SHARE = 0.002;
/**
 * The Vitality card's Increase Maximum Life a level, beside its +20 (HOR-8669): D2's item_maxhp_percent, the stat gear's
 * and Battle Orders' are (life.ts keepGearLife), a share of her own life. Its +20 a level alone was +100 at 5 on a
 * hero of thousands: live's T100 board took it in 21% of Amazon runs, 3% of Paladin runs.
 */
export const CARD_LIFE_PERCENT = 3;

/** What `level` levels of Telekinesis multiply the pickup radius by: ×2.74 at its 5th (what 3 levels of ×1.4 gave). */
export const telekinesisReach = (level: number) => SimMath.pow(1.4, (3 / TELEKINESIS_MAX) * Math.min(Math.max(level, 0), TELEKINESIS_MAX));
/** Its reach as the card says it: "50% farther". */
const telekinesisPercent = (level: number) => Math.round((telekinesisReach(level) - 1) * 100);

/** Passives every class can take. Class-flavoured ones (the Sorceress's masteries) live in their class module. */
const SHARED_PASSIVES: Record<SharedPassiveId, PassiveDef> = {
  vitality: {
    name: 'Vitality',
    maxLevel: 5,
    describe: `+20 maximum life and +${CARD_LIFE_PERCENT}% maximum life`,
    at: (l) => `+${20 * l} maximum life and +${CARD_LIFE_PERCENT * l}% maximum life`,
    // D2's +Life on an item (maxhp), so counted with gear's (Player.gearLife, HOR-2253) and, as D2's op 11 counts an
    // item's maxhp, in the life a skill's +% maximum life takes its share of (Player.gearMaxhp, HOR-5832). Its
    // Increase Maximum Life joins gear's (Player.lifePercent), kept each frame as gear's is (life.ts keepGearLife).
    apply: (p, to, from) => {
      p.maxLife += 20 * (to - from);
      p.gearLife = (p.gearLife ?? 0) + 20 * (to - from);
      p.gearMaxhp = (p.gearMaxhp ?? 0) + 20 * (to - from);
      p.life = Math.min(p.maxLife, p.life + 20 * Math.max(0, to - from));
      // Lent where gear's is (life.ts keepGearLife: the run's frame, applyGear, keepLifeShares), once her own life is in:
      // lent here, a hero read back from her history lent it before her levels' and points' life and read a few short.
      // Taken back at once as it goes (a run reset unlearning it): with no Increase Maximum Life left, nothing would.
      p.lifePercent = (p.lifePercent ?? 0) + CARD_LIFE_PERCENT * (to - from);
      if (to < from) keepGearLife(p);
    },
  },
  fcr: {
    name: 'Faster Cast Rate',
    maxLevel: 5,
    describe: `Skills recharge ${Math.round((1 - fcrSpeed(CARD_FCR)) * 100)}% faster`,
    at: (l) => `Skills recharge ${Math.round((1 - fcrSpeed(CARD_FCR * l)) * 100)}% faster`,
    // CARD_FCR a level into her one Faster Cast Rate total (fcr.ts, HOR-746): alone, the first level is the 11% its line
    // says (the curve at 10%: 0.89, HOR-1272); on top of gear's it adds less, as D2's diminishing returns have it.
    // Its card says what it adds for her as she is (HOR-3412): nothing once her hastes reach her cap.
    card: (to, from, p) => fcrCard(`+${CARD_FCR * (to - from)}% Faster Cast Rate`, fcrGain(p, CARD_FCR * (to - from))),
    apply: (p, to, from) => addFcr(p, CARD_FCR * (to - from)),
  },
  frw: {
    name: 'Faster Run/Walk',
    maxLevel: 5,
    describe: '+10% Faster Run/Walk',
    at: (l) => `+${10 * l}% Faster Run/Walk`,
    // Onto gear's, through D2's diminishing returns (frw.ts, HOR-458): it multiplied her speed by 1.1 a rank before.
    apply: (p, to, from) => addFrw(p, 10 * (to - from)),
  },
  replenish: {
    name: 'Replenish Life',
    maxLevel: 5,
    describe: `Regenerate ${CARD_REGEN} life and ${CARD_REGEN_SHARE * 100}% of maximum life per second`,
    at: (l) => `Regenerate ${CARD_REGEN * l} life and ${+(CARD_REGEN_SHARE * 100 * l).toFixed(1)}% of maximum life per second`,
    apply: (p, to, from) => {
      p.regen += CARD_REGEN * (to - from);
      p.regenShare = (p.regenShare ?? 0) + CARD_REGEN_SHARE * (to - from);
    },
  },
  telekinesis: {
    name: 'Telekinesis',
    // D2's EType ltng: a Sorceress's +Lightning Skills reach it (passiveBonus).
    element: 'lightning',
    // 5 levels as every passive (HOR-6654): its 3 kept it out of a maxed hero's re-draft (HOR-6645). Its 5th reaches
    // what its 3rd did, each level ×1.4^0.6.
    maxLevel: TELEKINESIS_MAX,
    describe: `Pick things up from ${telekinesisPercent(1)}% farther away`,
    at: (l) => `Pick things up from ${telekinesisPercent(l)}% farther away`,
    apply: (p, to, from) => {
      // Its levels' reach at most, whatever gear's +skills give a Sorceress (HOR-745).
      p.pickupRadius *= telekinesisReach(to) / telekinesisReach(from);
    },
  },
};

/**
 * What a critical strike lands with (HOR-528), under each critical strike chance a screen shows: the hits that go through
 * strikes.ts strike() and fire(), a skill's `crits` (classes/kit.ts), on their physical part alone (strikes.ts critPart,
 * HOR-4161). That's every weapon skill and a few physical others: the Druid's Twister and Tornado, the Assassin's
 * blades, the Barbarian's War Cry and Leap; of the summons the Assassin's shadows, and the Valkyrie at the Amazon's
 * Critical Strike alone. Every spell of an element (Ice Blast, Arctic Blast, Hurricane, Mind Blast, the Sentries), the
 * Druid's fire spells, every aura and every other summon never crits. The skill's hover gives its chance (d2hud.ts
 * damageLines).
 */
export const CRIT_NOTE = "Weapon skills and a few other skills can critically strike: a skill's hover shows its chance";
/**
 * Under the Necromancer's Energy card: his summons are spells, and a physical one's blow takes his Energy as well as his
 * Strength (classes/necromancer.ts skeletonHit, HOR-2963), past what the card's elements say.
 */
export const NECRO_ENERGY_NOTE = "The Necromancer's summons strike harder too";

/** D2's four attributes: once the build is full, level-ups give their points (HOR-120). */
export type Attribute = 'strength' | 'dexterity' | 'vitality' | 'energy';
export const ATTRIBUTES: Attribute[] = ['strength', 'dexterity', 'vitality', 'energy'];
/** Points one pick gives, as D2 gives five a level. */
export const ATTRIBUTE_POINTS = 5;
const SPELL_ELEMENTS: Element[] = ['fire', 'cold', 'lightning', 'poison', 'magic'];
/**
 * What a pick of each does: small, and stacking without end. `picks` is how many at once, a share of one for Charsi's
 * ranks past her maximum (meta.ts, HOR-380).
 */
/** A share as a percentage the way a card prints it: 5, 7.5. */
const percent = (share: number) => +(share * 100).toFixed(2);
/**
 * Energy's line for a hero of `cls`, her class's rate a pick (config.ts ENERGY_DAMAGE, HOR-5407); with no class (the
 * wiki, Charsi's ranks with no hero at hand), the classes' range.
 */
export function energyText(cls?: string) {
  const rates = Object.values(ENERGY_DAMAGE).map((r) => percent(r * ATTRIBUTE_POINTS));
  const [low, high] = [Math.min(...rates), Math.max(...rates)];
  return cls || low === high
    ? `+${percent(energyDamageOf(cls ?? '') * ATTRIBUTE_POINTS)}% fire, cold, lightning, poison and magic damage, +5 to 10 mana by class`
    : `+${low} to ${high}% fire, cold, lightning, poison and magic damage by class, +5 to 10 mana by class`;
}
export const ATTRIBUTE_DEFS: Record<Attribute, { name: string; text: string; textFor?: (cls: string) => string; note?: string; apply: (p: Player, picks?: number) => void }> = {
  strength: {
    name: 'Strength',
    // A weapon blow takes it by the weapon (combat.ts physicalPool, HOR-1068): a bow none, as D2's StrBonus has it.
    text: '+5% physical damage, none with a bow',
    apply: (p, picks = 1) => {
      p.mastery.physical += 0.05 * picks;
      p.strDamage = (p.strDamage ?? 0) + 0.05 * picks;
    },
  },
  dexterity: {
    name: 'Dexterity',
    // Its damage goes by the weapon (combat.ts physicalPool, HOR-1068): all with a bow, three quarters with claws, a
    // dagger or a javelin, none with an axe, a sword or a mace, as D2's DexBonus has it.
    text: '+1% chance of a critical strike, +3% damage with a bow or claws',
    // Which hits it reaches (HOR-528): a spell build asks.
    note: CRIT_NOTE,
    apply: (p, picks = 1) => {
      strikeStats(p).crit += 0.01 * picks;
      // D2's Dexterity bonus, added to the pool, never compounding (combat.ts attackPower, HOR-748), by the weapon.
      p.dexDamage = (p.dexDamage ?? 0) + 0.03 * picks;
      // D2's points too, which a shield blocks by (combat.ts blockChance).
      p.dexterity = (p.dexterity ?? 0) + ATTRIBUTE_POINTS * picks;
    },
  },
  vitality: {
    // The class's LifePerVitality (life.ts, HOR-151): D2's 4 a point for a Sorceress or Druid, 6 for an Amazon,
    // Assassin or Paladin and 8 for a Barbarian, and the median class's 6 for the Necromancer (HOR-2963).
    name: 'Vitality',
    text: '+20 to 40 maximum life, by class',
    apply: (p, picks = 1) => gainVitality(p, ATTRIBUTE_POINTS * picks),
  },
  energy: {
    // D2's Energy is mana, which skills don't spend here: it powers the spells' elements too, and its mana is D2's
    // (mana.ts maxMana: 5 to 10 a pick by class), the Sorceress's Energy Shield's, refilled at a share of it a second.
    name: 'Energy',
    text: energyText(),
    textFor: energyText,
    apply: (p, picks = 1) => {
      const energy = energyDamageOf(p.cls) * ATTRIBUTE_POINTS * picks;
      for (const element of SPELL_ELEMENTS) p.mastery[element] += energy;
      p.energyDamage = (p.energyDamage ?? 0) + energy;
    },
  },
};
/** Each class's D2 starting attributes (charstats.txt), which the character screen counts the points on from. */
export const CLASS_ATTRIBUTES = installedClasses<Record<ClassName, Record<Attribute, number>>>({
  warlock: { strength: 15, dexterity: 20, vitality: 25, energy: 20 },
  amazon: { strength: 20, dexterity: 25, vitality: 20, energy: 15 },
  assassin: { strength: 20, dexterity: 20, vitality: 20, energy: 25 },
  barbarian: { strength: 30, dexterity: 20, vitality: 25, energy: 10 },
  druid: { strength: 15, dexterity: 20, vitality: 25, energy: 20 },
  necromancer: { strength: 15, dexterity: 25, vitality: 15, energy: 25 },
  paladin: { strength: 25, dexterity: 20, vitality: 25, energy: 15 },
  sorceress: { strength: 10, dexterity: 25, vitality: 10, energy: 35 },
});
/** How many +1 picks one skill tree takes, like a D2 skiller's +3 (gear's +skills come on top). */
export const MAX_TREE_PICKS = 3;

/** Every passive by id: the shared ones plus every class's own. */
export const PASSIVES: Record<PassiveId, PassiveDef> = { ...SHARED_PASSIVES, ...CLASS_PASSIVES };

/**
 * The D2 skill tree a passive is on for `cls`, or null where it's no D2 skill of the class's: a class's own passive's
 * `tree`, and Telekinesis for the Sorceress (her Lightning Skills). Vitality, Faster Cast Rate, Faster Run/Walk and
 * Replenish Life are D2 item stats, not skills, so no +skills reach them; nor another class's passive.
 */
export function passiveTree(cls: ClassName, id: PassiveId): SkillPage | null {
  if (id === 'telekinesis') return cls === 'sorceress' ? 2 : null;
  const kit = kitFor(cls);
  return kit && Object.hasOwn(kit.passives, id) ? ((kit.passives as Record<string, PassiveDef>)[id].tree ?? null) : null;
}

/**
 * A passive that's a D2 item on its tree (PassiveDef.item: the Druid's pelts) says so in its box (HOR-3626): no +skills
 * reach it, and a Druid with +2 to his skills read his Spirit Keeper held at 5 / 5 as a bug.
 */
export const ITEM_PASSIVE_LINE = "An item in Diablo II, not a skill: gear's +skills don't raise it";

/**
 * Levels gear and shrines add to a passive (HOR-386), as skills.ts skillLevelBonus to a skill: +all skills, its
 * element's (+Fire Skills on Fire Mastery, Warmth, Enchant or Fire Claws: D2 adds them by the skill's EType, passive or
 * not, HOR-1062), its tree's and its own ("+3 to Iron Skin"), past its maxLevel as in D2. None for one that's no D2
 * skill of the class's, nor for one that's a D2 item on its tree (PassiveDef.item: the Druid's pelts, HOR-2253).
 */
export function passiveBonus(player: Player, id: PassiveId): number {
  const tree = passiveTree(player.cls, id);
  if (!tree || PASSIVES[id].item) return 0;
  const element = PASSIVES[id].element;
  const elemental = element ? player.elementSkills[element] : 0;
  return Math.max(0, player.allSkills + elemental + player.treeSkills[tree - 1] + (player.skillLevels?.[id] ?? 0));
}

/**
 * Puts every passive the build has learned at its level now (HOR-386): learned plus passiveBonus, as D2 counts a
 * skill's level, with a point in it at least as D2's +skills need. Each passive's apply() takes it from the level it
 * was at (Player.passiveLevels) to that one, so gear coming and going, a shrine or Battle Command raise and lower it,
 * and calling this again changes nothing. A passive gear cast on her (Player.gearPassives), or an aura lifting her
 * (Player.auraLifts), holds at its level while that's higher, learned or not. The run calls it every frame and after anything that changes either side.
 *
 * Each is taken in an order the hero's history of levels never moves (HOR-8481): the build's passives as learned, then
 * gear's, then the auras lifting her, then those going. Two moved in one sync add to the same numbers (Penetrate's and
 * Fanaticism's to her mastery), and floating point's sum goes by their order. It went by her levels' keys, and a level
 * at 0 is deleted and comes back last: a preview on the page (heroStats.ts withGear) took her gear's Fanaticism off and
 * put it back after Penetrate, and the run's next swap to a Call to Arms left her mastery a bit from its replay's.
 */
export function syncPassives(player: Player, passives: Partial<Record<PassiveId, number>>) {
  const applied = (player.passiveLevels ??= {});
  const gear = player.gearPassives ?? {};
  const lifts = player.auraLifts ?? {};
  const refreshes: [PassiveId, number, number][] = [];
  for (const id of new Set([...Object.keys(passives), ...Object.keys(gear), ...Object.keys(lifts), ...Object.keys(applied)]) as Set<PassiveId>) {
    const learned = passives[id] ?? 0;
    // A passive gear's proc or charge gave her for a while (gearSkills.ts, HOR-1028), or an aura of her gear's or another
    // unit's (classes/paladin.ts AuraSource, HOR-1691), where it's above her own.
    const own = learned > 0 ? learned + passiveBonus(player, id) : 0;
    const to = Math.max(own, gear[id] ?? 0, lifts[id] ?? 0);
    const from = applied[id] ?? 0;
    if (to !== from) PASSIVES[id].apply(player, to, from);
    if (to > 0) applied[id] = to;
    else delete applied[id];
    if (to > 0) refreshes.push([id, to, own]);
  }
  // Each refresh once every apply is in (HOR-4437): Increased Stamina's share of a Vitality card learned in the same
  // call, which came only at the next one, so a hero replayed from her history had 12 life less than the live one.
  for (const [id, to, own] of refreshes) PASSIVES[id].refresh?.(player, to, own);
}

/** The run's loadout plus its level-up helpers. */
export interface Build {
  /** The class playing; level-ups, chests and evolutions draw from its kit. */
  kit: Kit;
  /** The character's level: what's open, and how high it goes (D2's required levels, HOR-119). */
  level: number;
  skills: SkillState[];
  passives: Partial<Record<PassiveId, number>>;
  banished: Set<string>;
  /** Attribute points picked this run. */
  attributes: Record<Attribute, number>;
  /** +1 picks per skill tree this run, by SkillPage - 1. */
  trees: [number, number, number];
  rerolls: number;
  skips: number;
  banishes: number;
  /**
   * Skill and passive slots past Normal's MAX_SKILLS and MAX_PASSIVES: SLOTS_PER_DIFFICULTY more at each difficulty,
   * a fresh run's from its start (difficultySlots, HOR-467) and a continued one's as it goes on (HOR-375). Unset,
   * Normal's 6 and 6 (skillSlots, passiveSlots).
   */
  slots?: number;
  /**
   * What changed the hero, in order, as `level` for a level gained and the choice's key for a passive, attribute or tree
   * pick, so a saved run (resume.ts, HOR-314) and the harness's checkpoints (checkpoint.ts) replay them as they came.
   * A level-up banked as stat points is `bank`, and each point spent `point:<attribute>` (HOR-389).
   */
  history?: string[];
  /**
   * D2's unspent stat points (HOR-389): a level-up whose cards were all attributes didn't pause the run but banked
   * ATTRIBUTE_POINTS here, for the character screen's "+" (spendPoints) or the auto-assign option (autoAssign).
   */
  unspent?: number;
}

/** How many skills and passives the build holds: Normal's 6 and 6, or more on Nightmare and Hell (HOR-375, HOR-467). */
export const skillSlots = (build: Pick<Build, 'slots'>) => build.slots ?? MAX_SKILLS;
export const passiveSlots = (build: Pick<Build, 'slots'>) => build.slots ?? MAX_PASSIVES;

const DIFFICULTY_STEP: Record<Difficulty, number> = { normal: 0, nightmare: 1, hell: 2 };

/**
 * The skill and passive slots a run holds on `difficulty`, however it got there (HOR-467): 6/6 on Normal, 8/8 on
 * Nightmare, 10/10 in Hell. A fresh run starts with them; a continued one gains them as it goes on.
 */
export const difficultySlots = (difficulty: Difficulty) => MAX_SKILLS + DIFFICULTY_STEP[difficulty] * SLOTS_PER_DIFFICULTY;

/**
 * A run continued into difficulty `next` (HOR-375): its slots (difficultySlots), SLOTS_PER_DIFFICULTY more, whether the
 * run began on Normal or fresh on Nightmare (HOR-467). A kept hero Akara re-drafted holds them already (HOR-2066).
 */
export function gainDifficultySlots(build: Build, next: Difficulty) {
  build.slots = Math.max(skillSlots(build), difficultySlots(next));
}

/**
 * A new run's build (HOR-420): no skill, as a D2 character starts a game with no skill point spent, only Attack (the
 * basic attack with her starting weapon, attack.ts), which takes no slot. Her first skill is the run's first card, at
 * once (firstChoices), so all of the slots are hers.
 */
export function newBuild(kit: Kit, difficulty: Difficulty = 'normal'): Build {
  const slots = difficultySlots(difficulty);
  return {
    kit,
    level: 1,
    skills: [],
    passives: {},
    banished: new Set(),
    attributes: { strength: 0, dexterity: 0, vitality: 0, energy: 0 },
    trees: [0, 0, 0],
    rerolls: 2,
    skips: 2,
    banishes: 2,
    ...(slots > MAX_SKILLS && { slots }),
  };
}

/** `level` is the level the skill or passive reaches if picked. */
export type Choice =
  | { type: 'skill'; id: SkillId; level: number }
  /** `evolves`: the class's base skill this passive evolves, if any. */
  | { type: 'passive'; id: PassiveId; level: number; evolves?: SkillId }
  /**
   * Once the skill slots are full, a late skill in place of a held one of its tree (HOR-154): `level` it starts at,
   * `banked` the rest of the old skill's levels, coming in as the character's level allows.
   */
  | { type: 'respec'; id: SkillId; replaces: SkillId; level: number; banked: number }
  /**
   * The weapon mastery of the weapon in hand in place of the one he holds for another kind, at its level (HOR-1102,
   * masteryChoice): D2's respec of a mastery, as his masteries count with their own kind of weapon alone.
   */
  | { type: 'mastery'; id: PassiveId; replaces: PassiveId; level: number }
  /**
   * A base skill the build holds ready to evolve (maxed, its catalyst held, the hero's level) evolved into `id`, at
   * level 1 in its slot (evolveSkill), as a chest evolves it. Only a re-draft offers it as a card (HOR-2302,
   * redraftChoices): a run's chest evolves on its own.
   */
  | { type: 'evolve'; id: SkillId; from: SkillId; level: 1 }
  /** Once the build is full: five points of a D2 attribute (`points`, the total it reaches)... */
  | { type: 'attribute'; attribute: Attribute; points: number }
  /** ...or +1 to every skill of a tree the build holds one on, past their max (`level`, the tree's picks it reaches). */
  | { type: 'tree'; tree: SkillPage; name: string; level: number; icon: SkillId | PassiveId }
  | { type: 'potion' }
  | { type: 'gold' };

/** D2 item colours: blue for skills, yellow for passives, gold for evolutions, white for consumables; green a set item's (HOR-174). */
export type Rarity = 'unique' | 'runeword' | 'set' | 'magic' | 'rare' | 'normal' | 'crafted';

export interface ChoiceView {
  /** choiceKey(): 'skill:fireBolt', 'passive:vitality', 'potion' or 'gold'. */
  key: string;
  /** The skill whose icon the card wears, when its key doesn't name one (a +1 to a tree wears one of its skills or passives). */
  icon?: SkillId | PassiveId;
  /** What a mastery swap gives up, by its key (HOR-1102): 'passive:axeMastery'. */
  replaces?: string;
  title: string;
  subtitle: string;
  /**
   * The subtitle in fewer words, for a card short of room to put on one line with its name (cardLayout.ts Compact 3):
   * "Level 4" for "Level 3 to 4", "New skill" for "New skill 4/6" (the slot rows over the cards count the slots).
   */
  brief?: string;
  text: string;
  /** What holding the skill costs (SkillDef.caveat, HOR-498), in red under its text. */
  caveat?: string;
  /** A skill's synergies, wordings from the fullest to the shortest (synergyLine); a card shows one line of them. */
  synergy?: string[];
  /** Where the evolution it leads to stands once picked (HOR-167): a skill's own, or a catalyst's. */
  evolution?: EvolutionLine;
  /**
   * A catalyst's other evolutions, of the other bases the build holds that it evolves too (HOR-1105: Weapon Block, held
   * beside Shadow Warrior and Claws of Thunder, evolves both), a line each under `evolution`.
   */
  alsoEvolves?: EvolutionLine[];
  /**
   * On a passive card, the display names of the held unevolved base skills this catalyst evolves (heldBases, HOR-167),
   * for a card badge. Strictly the held bases, never catalysed()'s unheld fallback. Undefined when none is held.
   */
  catalystForHeld?: string[];
  /** True when `evolution` or one of `alsoEvolves` is ready: the next chest evolves it (HOR-167). */
  readyToEvolve?: boolean;
  /** The skill id `evolution` leads into, when the card has one; undefined for none (wishlist matching). */
  evolutionInto?: string;
  hint: string;
  rarity: Rarity;
  /**
   * Another class's skill or passive a Siege boon lends (HOR-8824): the card's hover box (a finger's long press) says
   * what it does at `level`, the run's levels of it once picked, her +all skills `bonus` on top of a skill's, as the
   * skill strip's box says it once she holds it (d2hud.ts lentLines).
   */
  lent?: { id: SkillId | PassiveId; level: number; bonus: number };
}

export interface ChestLine {
  text: string;
  rarity: Rarity;
}

const FALLBACK_GOLD = 25;

export function choiceKey(c: Choice) {
  switch (c.type) {
    case 'skill':
    case 'passive':
      return `${c.type}:${c.id}`;
    // It offers the skill: banishing it banishes the skill, and the skill tree shows it as the skill's own card.
    case 'respec':
      return `skill:${c.id}`;
    // It offers the passive, as respec does the skill.
    case 'mastery':
      return `passive:${c.id}`;
    // It offers the evolution: the skill tree shows it on the evolution's own slot.
    case 'evolve':
      return `skill:${c.id}`;
    case 'attribute':
      return `attribute:${c.attribute}`;
    case 'tree':
      return `tree:${c.tree}`;
    default:
      return c.type;
  }
}

/**
 * Up to `count` of what can be learned or leveled; when fewer are open (the build is full, or waits on the character's
 * level), attribute points and +1 to a tree fill the offer. A potion or gold only when even those are banished.
 */
/**
 * What a level-up is owed to: a slot of that kind the run has just gained (a continued run's new difficulty, HOR-375),
 * or `first`, D2's first skill point (firstChoices, HOR-420).
 */
export type Fill = 'skill' | 'passive' | 'first';

/**
 * A level-up's cards. With `fill`, the run has just gained a slot of that kind (a continued run's new difficulty,
 * HOR-375): the cards are new skills (or new passives) as far as the pool has them, so the new slots fill at once.
 * The run's first card (`first`) is firstChoices' on the run's `difficulty`, or the plain pool's once every one of them
 * is banished. `keep` narrows what may be drawn (a re-draft's cards, redraftChoices), before the draw. With `trees`,
 * +1 to each tree the build holds something on is drawn among the rest, not only once the pool runs short (a re-draft's,
 * HOR-4437).
 */
export function rollChoices(build: Build, count = 3, fill?: Fill, difficulty: Difficulty = 'normal', held?: string, keep: (c: Choice) => boolean = () => true, trees = false, random: () => number = simRandom): Choice[] {
  if (fill === 'first') {
    const first = firstChoices(build, difficulty, random);
    if (first.length) return first;
    fill = 'skill';
  }
  const unbanned = unbanished(build);
  const open = (c: Choice) => unbanned(c) && keep(c);
  const pool = [...upgradePool(build, true, random), ...(trees ? sinkChoices(build).filter((c) => c.type === 'tree') : [])].filter(open);
  // The weapon in hand's mastery in place of another's (HOR-1102), `held` being its D2 item type (items.ts heldType).
  const swap = held === undefined ? undefined : masteryChoice(build, held);
  if (swap && open(swap)) pool.push(swap);
  const filling = fill ? pool.filter((c) => c.type === fill && c.level === 1) : [];
  const choices = shuffle(filling.length ? filling : pool, offerWeight(build), random).slice(0, count);
  const drawn = new Set(choices.map(choiceKey));
  if (choices.length < count) choices.push(...shuffle(sinkChoices(build).filter((c) => open(c) && !drawn.has(choiceKey(c))), undefined, random).slice(0, count - choices.length));
  if (choices.length === 0) return [{ type: 'potion' }, { type: 'gold' }];
  return choices;
}

/** Whether a card is still open to `build`: not banished. Level-ups and chests alike never hand out a banished one (HOR-823). */
function unbanished(build: Build) {
  return (c: Choice) => !build.banished.has(choiceKey(c));
}

// ——— D2's first skill point (HOR-420) ———

/**
 * The run's first card: D2's first skill point, which a level-1 character can only put in a skill of the first tier
 * (skills.txt reqlevel 1, reqLevels.ts). One card a tree, in the skill panel's order (its bottom tab first), for each
 * tree the build has nothing on yet: a skill of the tier that deals damage of its own, one of them at random where
 * the tree has two (the Amazon's Magic and Fire Arrow, the Assassin's Tiger Strike and Dragon Talon); else one that deals none
 * (the Necromancer's Amplify Damage, the Barbarian's Howl); else, on a tree whose first tier is all passives here,
 * one of those (the Amazon's Critical Strike or Inner Sight, the Barbarian's masteries, the Paladin's Might, Prayer
 * or Resist Fire), as D2's first point can go in them. A banished card isn't offered again, as anywhere. In Hell a
 * tree's card is one its opening isn't immune to where the tree has one (the Amazon's Magic Arrow, not her Fire Arrow:
 * HELL_OPENING_IMMUNE); a tree whose only one is of it still offers it, and a second pick follows (wantsSecondPick).
 */
export function firstChoices(build: Build, difficulty: Difficulty = 'normal', random: () => number = simRandom): Choice[] {
  const any = <T>(list: T[]) => list[Math.floor(random() * list.length)];
  const cards: Choice[] = [];
  for (const page of [1, 2, 3] as SkillPage[]) {
    const { skills, passives } = firstCandidates(build, page, difficulty);
    if (skills.length) cards.push({ type: 'skill', id: any(skills), level: 1 });
    else if (passives.length) {
      const id = any(passives);
      cards.push({ type: 'passive', id, level: 1, evolves: catalysed(build, id) });
    }
  }
  return cards;
}

/** What tree `page`'s first card can be (firstChoices): the skills it draws one of, else the passives. None for a tree held. */
function firstCandidates(build: Build, page: SkillPage, difficulty: Difficulty): { skills: SkillId[]; passives: PassiveId[] } {
  const { kit } = build;
  const open = (key: string) => !build.banished.has(key);
  const held = build.skills.some((s) => SKILLS[s.id].tree === page) || (Object.keys(build.passives) as PassiveId[]).some((id) => passiveTree(kit.id, id) === page);
  if (held) return { skills: [], passives: [] };
  const exception = FIRST_CARD_EXCEPTIONS[kit.id];
  if (exception && SKILLS[exception].tree === page && open(`skill:${exception}`)) return { skills: [exception], passives: [] };
  const skills = baseSkills(kit).filter((id) => SKILLS[id].tree === page && REQ_LEVELS[id] === 1 && open(`skill:${id}`));
  const damaging = skills.filter((id) => SKILLS[id].damage);
  const hurts = difficulty === 'hell' ? damaging.filter((id) => !HELL_OPENING_IMMUNE.includes(SKILLS[id].element)) : damaging;
  const attacking = hurts.length ? hurts : damaging;
  const passives = classPassives(kit).filter((id) => passiveTree(kit.id, id) === page && REQ_LEVELS[id] === 1 && open(`passive:${id}`));
  // A weapon's mastery for the weapon he starts with (HOR-1102): the Barbarian's Axe Mastery, his Hand Axe's.
  const starting = heldType({ cls: kit.id });
  const fits = passives.filter((id) => !PASSIVES[id].weapon || isItemType(starting, PASSIVES[id].weapon!));
  return { skills: attacking.length ? attacking : skills, passives: fits.length ? fits : passives };
}

/**
 * Every skill a new run's first card can offer on `difficulty`: its art loads with the run's opening (Game.startClass),
 * so the one picked at 0:00 casts from the first second, as a starting skill's did.
 */
export function firstCardSkills(kit: Kit, difficulty: Difficulty = 'normal'): SkillId[] {
  const build = newBuild(kit, difficulty);
  return ([1, 2, 3] as SkillPage[]).flatMap((page) => firstCandidates(build, page, difficulty).skills);
}

/**
 * What Hell's Act I opening is immune to: fire (HOR-359: Hell's Fallen and Fallen Shamans, most of the Blood Moor). A
 * Hell hero whose skills are all of it killed 4-30 monsters a minute.
 */
export const HELL_OPENING_IMMUNE: readonly Element[] = ['fire'];

/**
 * Whether a fresh Hell run's first pick leaves her nothing to kill its opening with (HOR-420, re-deciding HOR-359):
 * her one skill is of an element the opening is immune to (the Sorceress's Fire Bolt, the Assassin's Fire Blast, the
 * Druid's Firestorm, the Amazon's Fire Arrow). Then a second first pick follows, from her other trees (firstChoices),
 * as a D2 character comes into Hell with points in two elements. Her own choice either way, and only where it's needed:
 * HOR-359 gave the fire classes a second skill whatever they would have picked.
 */
export function wantsSecondPick(build: Build, difficulty: Difficulty, random: () => number = simRandom) {
  if (difficulty !== 'hell' || build.skills.length !== 1) return false;
  const { element } = SKILLS[build.skills[0].id];
  return HELL_OPENING_IMMUNE.includes(element) && firstChoices(build, difficulty, random).length > 0;
}

/**
 * The skill or passive the build holds on `page`, a skill first: what a +1 to the tree raises and its card wears. A
 * passive counts (HOR-2172): D2's +tree raises every skill of the tab, the Paladin's auras too, and here a tree's +1
 * raises its passives (passiveBonus), so a Paladin with auras alone on his Offensive or Defensive Auras is offered them.
 */
export function heldOnTree(build: Pick<Build, 'kit' | 'skills' | 'passives'>, page: SkillPage): SkillId | PassiveId | null {
  const skill = build.skills.find((s) => SKILLS[s.id].tree === page);
  if (skill) return skill.id;
  const passives = Object.keys(build.passives) as PassiveId[];
  return passives.find((id) => (build.passives[id] ?? 0) > 0 && passiveTree(build.kit.id, id) === page) ?? null;
}

/** What a full build can still take: each attribute, and +1 to each tree it holds a skill or passive on (up to MAX_TREE_PICKS). */
export function sinkChoices(build: Build): Choice[] {
  const choices: Choice[] = ATTRIBUTES.map((attribute) => ({ type: 'attribute', attribute, points: build.attributes[attribute] + ATTRIBUTE_POINTS }));
  const trees = CLASS_TREES[build.kit.id].trees;
  for (const page of [1, 2, 3] as SkillPage[]) {
    const held = heldOnTree(build, page);
    if (held && build.trees[page - 1] < MAX_TREE_PICKS) {
      choices.push({ type: 'tree', tree: page, name: trees[page - 1].name, level: build.trees[page - 1] + 1, icon: held });
    }
  }
  return choices;
}

/**
 * How much likelier than the rest the cards that lead to an evolution are (HOR-153): a passive that catalyses the next
 * evolution of a skill the build holds, and a level of a skill that evolves, the more once the build has its catalyst.
 * With 10 to 25 passives a class, a build taking whatever comes first filled its slots before its catalysts came up
 * (HOR-143: no Paladin evolved), and spread its levels too thin to max a skill.
 */
const CATALYST_WEIGHT = 4;
const EVOLVES_WEIGHT = 2;
const CATALYSED_WEIGHT = 4;

/** A choice's odds of making the cards: its skill's offerWeight (HOR-114), more for what leads to an evolution. */
function offerWeight(build: Build) {
  const pending = pendingCatalysts(build);
  return (c: Choice) => {
    if (c.type === 'passive') return c.level === 1 && pending.has(c.id) ? CATALYST_WEIGHT : 1;
    if (c.type === 'respec') return SKILLS[c.id].offerWeight ?? 1;
    if (c.type === 'mastery') return CATALYST_WEIGHT;
    if (c.type !== 'skill') return 1;
    const { evolution, offerWeight = 1 } = SKILLS[c.id];
    if (!evolution || c.level === 1 || evolutionHeld(build, c.id) || evolutionBanished(build, c.id)) return offerWeight;
    return offerWeight * ((build.passives[evolution.passive as PassiveId] ?? 0) > 0 ? CATALYSED_WEIGHT : EVOLVES_WEIGHT);
  };
}

/** The catalysts of the next evolution of each skill the build holds, that it hasn't taken (or banished) yet. */
function pendingCatalysts(build: Build) {
  const pending = new Set<PassiveId>();
  for (const s of build.skills) {
    const passive = evolutionHeld(build, s.id) || evolutionBanished(build, s.id) ? undefined : (SKILLS[s.id].evolution?.passive as PassiveId | undefined);
    if (passive && !build.passives[passive] && !build.banished.has(`passive:${passive}`) && usable(build, passive)) pending.add(passive);
  }
  return pending;
}

/**
 * Character levels a catalyst keeps the last free passive slots for itself once it's open (HOR-854). Kept, it's in
 * nearly every hand, the only new passive there. Passed over that long, the slots go back to every passive, the
 * catalyst still among them at CATALYST_WEIGHT. Before, a Sorceress who didn't want Energy Shield, Charged Bolt's
 * catalyst, saw it in every hand from 24 to 69 and never Telekinesis again.
 */
const CATALYST_KEEP_LEVELS = 3;

/**
 * The catalysts the last free passive slots are kept for (HOR-153): the pending ones not yet open, so a build doesn't
 * fill its slots before they come up, and those open for under CATALYST_KEEP_LEVELS character levels (HOR-854).
 */
function keptCatalysts(build: Build) {
  const kept = pendingCatalysts(build);
  for (const id of kept) if (requiredLevel(build, id) + CATALYST_KEEP_LEVELS <= build.level) kept.delete(id);
  return kept;
}

// ——— Unspent stat points (HOR-389) ———

/**
 * Whether a level-up's cards are nothing but attribute points, so it doesn't pause: D2 banks a level's five points for
 * the player to spend when he likes. A hand with +1 to a tree pauses as any other: that's D2's skill point, a choice
 * of where it goes, which D2 never turns into stat points (and there are at most MAX_TREE_PICKS of each).
 */
export function banksPoints(choices: Choice[]) {
  return choices.length > 0 && choices.every((c) => c.type === 'attribute');
}

/** The level-up banked as unspent points: one attribute card's worth, as D2's five a level. */
export function bankPoints(build: Build) {
  build.unspent = (build.unspent ?? 0) + ATTRIBUTE_POINTS;
  (build.history ??= []).push('bank');
}

/**
 * Spends up to `count` unspent points on `attribute`, one at a time as D2's "+" does: each a fifth of a card's pick, so
 * five points do exactly what the card's five do (ATTRIBUTE_DEFS: shares stack linearly, Dexterity's Attack Damage
 * multiplies). Returns how many it spent.
 */
export function spendPoints(build: Build, player: Player, attribute: Attribute, count = 1) {
  const n = Math.max(0, Math.min(count, build.unspent ?? 0));
  for (let i = 0; i < n; i++) {
    build.attributes[attribute] += 1;
    ATTRIBUTE_DEFS[attribute].apply(player, 1 / ATTRIBUTE_POINTS);
    (build.history ??= []).push(`point:${attribute}`);
  }
  if (n === 0) return 0;
  build.unspent = (build.unspent ?? 0) - n;
  if (build.unspent === 0) delete build.unspent;
  syncPassives(player, build.passives);
  return n;
}

/**
 * Takes off the run's hero what `build`'s picks gave her (HOR-3213, a Token of Absolution's re-draft in a run): her
 * passives at their learned levels (syncPassives, so a share of another stat, Increased Stamina's of her life, goes
 * with them, and gear's own passives stay), her +1s to a tree, and each attribute card and point her history placed,
 * as applyChoice and spendPoints put them on. What's left is the hero her levels, Charsi's ranks, Cain's gifts and gear
 * make, as replayHero makes her from a history of levels alone. The caller empties the build. Her life stays what it
 * was, within her new maximum, never below one.
 */
export function unlearnBuild(player: Player, build: Build) {
  syncPassives(player, {});
  build.trees.forEach((picks, i) => (player.treeSkills[i] -= picks));
  for (const step of build.history ?? []) {
    const [type, id] = step.split(':');
    if (!(ATTRIBUTES as string[]).includes(id)) continue;
    if (type === 'attribute') ATTRIBUTE_DEFS[id as Attribute].apply(player, -1);
    else if (type === 'point') ATTRIBUTE_DEFS[id as Attribute].apply(player, -1 / ATTRIBUTE_POINTS);
  }
  player.life = Math.max(1, Math.min(player.life, player.maxLife));
}

/**
 * Each class's usual split: three points of its first to one of its second, as the balance harness's smart builds
 * (tools/harness/builds.ts) took them from three of the four attribute cards (its first, and its second the one hand in
 * four that lacked the first). Casters' Energy powers their spells here; a melee class's Strength, the Amazon's
 * Dexterity her weapon; Vitality the rest. The auto-assign option goes by the build instead (damageAttribute), and by
 * this only while the build deals no damage.
 */
export const AUTO_SPLIT = installedClasses<Record<ClassName, [Attribute, Attribute]>>({
  warlock: ['energy', 'vitality'],
  amazon: ['dexterity', 'vitality'],
  assassin: ['energy', 'vitality'],
  barbarian: ['strength', 'vitality'],
  druid: ['energy', 'vitality'],
  necromancer: ['energy', 'vitality'],
  paladin: ['strength', 'vitality'],
  sorceress: ['energy', 'vitality'],
});

/** The stat a weapon build puts its points in (HOR-1175): the Amazon's Dexterity, every other class's Strength. */
const WEAPON_ATTRIBUTE = installedClasses<Record<ClassName, Attribute>>({
  amazon: 'dexterity',
  assassin: 'strength',
  barbarian: 'strength',
  druid: 'strength',
  warlock: 'strength',
  necromancer: 'strength',
  paladin: 'strength',
  sorceress: 'strength',
});

/**
 * The attribute the build's damage takes (HOR-1175): its weapon's stat (WEAPON_ATTRIBUTE) when most of what it deals a
 * second (the character screen's, skillDamage.ts) comes from weapon skills, those whose hits take the weapon's damage
 * (combat.ts attackPower: a swing, an arrow, a kick, a thrown blade). Else Strength or Energy, by which deals more of
 * the rest (HOR-2383): a skill is Strength's when a pick of Strength raises it more than one of Energy, as a summon's
 * blow takes the hero's physical pool (combat.ts power) and Energy powers the spells' elements; a tie (a physical
 * spell takes both) is Energy's, and weapon skills count with Strength's when the weapon's stat is Strength. Null while
 * it holds nothing that deals damage.
 * A Hammerdin's is Energy, which his hammers take, a Zealot's Strength, a Martial Arts Assassin's Strength, a trapper's
 * Strength too (her traps take her weapon and physical pool, HOR-7534), and a Necromancer Summoner's and a Druid Summoner's Energy: their summons take both (spellPower, HOR-2963,
 * HOR-5257), so a tie, and Energy raises their spells and mana beside; the class's AUTO_SPLIT put each class's on one
 * stat.
 */
export function damageAttribute(player: Player, learned: Learned): Attribute | null {
  // Without the hero's Pierce on the sheet (HOR-9416): the points play spends stay as they were.
  const dealt = () => buildDamage(player, learned, false).map((d) => d.perSecond ?? (d.min + d.max) / 2);
  const now = dealt();
  const total = now.reduce((a, b) => a + b, 0);
  if (!(total > 0)) return null;
  // A weapon skill's damage follows the weapon's: the same build with a weapon of twice the damage.
  // Under D2's recipe, the weapon's own D2 damage (weaponRecipe.ts withWeaponTimes).
  const weapon = player.weaponDamage;
  player.weaponDamage = weapon * 2;
  const doubled = withWeaponTimes(2, dealt);
  player.weaponDamage = weapon;
  const byWeapon = now.reduce((sum, d, i) => sum + (doubled[i] > d * 1.01 ? d : 0), 0);
  const weaponStat = WEAPON_ATTRIBUTE[player.cls];
  if (byWeapon >= total / 2) return weaponStat;
  // The rest, skill by skill: Strength's when a pick of it raises that skill more than one of Energy (a summon's blow).
  const withStrength = dealtWith(player, 'strength', dealt);
  const withEnergy = dealtWith(player, 'energy', dealt);
  let strength = weaponStat === 'strength' ? byWeapon : 0;
  let energy = 0;
  now.forEach((d, i) => {
    if (doubled[i] > d * 1.01) return;
    if (withStrength[i] - d > (withEnergy[i] - d) * 1.01) strength += d;
    else energy += d;
  });
  return strength > energy ? 'strength' : 'energy';
}

/** The build's damage a second, skill by skill (`dealt`), with one pick more of `attribute`; the hero left as he was. */
function dealtWith(player: Player, attribute: 'strength' | 'energy', dealt: () => number[]) {
  const { strDamage, energyDamage } = player;
  const mastery = { ...player.mastery };
  ATTRIBUTE_DEFS[attribute].apply(player);
  const more = dealt();
  Object.assign(player.mastery, mastery);
  player.strDamage = strDamage;
  player.energyDamage = energyDamage;
  if (strDamage === undefined) delete player.strDamage;
  if (energyDamage === undefined) delete player.energyDamage;
  return more;
}

/**
 * Spends every unspent point by `split`: a point on its first while that has fewer than three for each on its second,
 * as counted over the run's points, else one on the second. Returns how many. Without a split (AUTO STATS, HOR-1175)
 * the first is the stat the build's damage takes (damageAttribute; the class's AUTO_SPLIT while it deals none), the
 * second Vitality.
 */
export function autoAssign(build: Build, player: Player, split?: readonly Attribute[]) {
  const spent = (a: Attribute) => (build.history ?? []).reduce((n, step) => n + (step === `point:${a}` ? 1 : 0), 0);
  if (split) {
    const [first, second = first] = split;
    let [a, b] = [spent(first), spent(second)];
    let n = 0;
    while ((build.unspent ?? 0) > 0) {
      const onFirst = first === second || a < 3 * (b + 1);
      n += spendPoints(build, player, onFirst ? first : second);
      if (onFirst) a++;
      else b++;
    }
    return n;
  }
  const first = damageAttribute(player, { skills: build.skills, passives: build.passives }) ?? AUTO_SPLIT[build.kit.id][0];
  return autoAssign(build, player, [first, 'vitality']);
}

/** A chest's line for the stat points one of its picks banked (openChest), while they wait to be spent. */
export const CHEST_POINTS_LINE = `+${ATTRIBUTE_POINTS} stat points to spend`;

/**
 * AUTO STATS on a chest just opened (Game.openNextChest): its banked stat points spent as autoAssign spends them, and
 * its "+5 stat points to spend" lines, one a pick, made one line of where they went (HOR-1298): "+5 Vitality", or
 * "+5 stat points: Energy +4, Vitality +1", the most first. Said to spend, they had gone already, and the character
 * screen's "+" stayed grey. The lines as they were when nothing was spent.
 */
export function autoAssignChest(build: Build, player: Player, lines: ChestLine[]): ChestLine[] {
  const before = { ...build.attributes };
  if (autoAssign(build, player) === 0) return lines;
  const gain = (a: Attribute) => build.attributes[a] - before[a];
  const gains = ATTRIBUTES.filter((a) => gain(a) > 0).sort((a, b) => gain(b) - gain(a));
  const at = lines.findIndex((line) => line.text === CHEST_POINTS_LINE);
  if (at < 0 || gains.length === 0) return lines;
  const total = gains.reduce((n, a) => n + gain(a), 0);
  const where = gains.map((a) => `${ATTRIBUTE_DEFS[a].name} +${gain(a)}`).join(', ');
  const text = gains.length === 1 ? `+${total} ${ATTRIBUTE_DEFS[gains[0]].name}` : `+${total} stat points: ${where}`;
  return lines.flatMap((line, i) => (line.text !== CHEST_POINTS_LINE ? [line] : i === at ? [{ ...line, text }] : []));
}

export function applyChoice(build: Build, world: World, choice: Choice) {
  const { player } = world;
  if (choice.type === 'passive' || choice.type === 'attribute' || choice.type === 'tree') (build.history ??= []).push(choiceKey(choice));
  switch (choice.type) {
    case 'skill': {
      const owned = build.skills.find((s) => s.id === choice.id);
      if (owned) owned.level = choice.level;
      else build.skills.push({ id: choice.id, level: 1, cooldown: 0 });
      break;
    }
    case 'passive':
      build.passives[choice.id] = choice.level;
      break;
    case 'mastery': {
      // The old mastery goes and the new one comes in at its level; syncPassives takes the old one's off. The history
      // says so (HOR-1646): the old one's picks become the new one's, `choice.level` of them (the rest go, when the
      // character's level caps the new one lower), and no step is added, so each passive still has a pick per level
      // (resume.ts readBuild). One step more, as HOR-1102 wrote it, had the save refuse the run and the kept hero.
      const from = `passive:${choice.replaces}`;
      let kept = 0;
      build.history = (build.history ?? []).flatMap((step) => (step !== from ? [step] : kept++ < choice.level ? [`passive:${choice.id}`] : []));
      delete build.passives[choice.replaces];
      build.passives[choice.id] = choice.level;
      break;
    }
    case 'respec': {
      // The new skill takes the old one's slot, as an evolution does, but not its rest: it's a new pick (HOR-373).
      const slot = build.skills.find((s) => s.id === choice.replaces);
      // Its rest deleted, not set to undefined (HOR-8454): the page's save kept the key, the JSON the server keeps and its
      // replay starts from doesn't, and a run begun in the same page after a respec was refused on the build's skills.
      if (slot) {
        Object.assign(slot, { id: choice.id, level: choice.level, banked: choice.banked, cooldown: 0 });
        delete slot.rested;
      }
      break;
    }
    case 'evolve': {
      const slot = build.skills.find((s) => s.id === choice.from);
      if (slot) evolveSkill(slot, choice.id);
      break;
    }
    case 'attribute':
      build.attributes[choice.attribute] = choice.points;
      ATTRIBUTE_DEFS[choice.attribute].apply(player);
      break;
    case 'tree':
      // The same extra levels as gear's +tree skills (skillLevelBonus), past the skills' max as in D2.
      build.trees[choice.tree - 1] = choice.level;
      player.treeSkills[choice.tree - 1] += 1;
      break;
    case 'potion':
      player.life = player.maxLife;
      break;
    case 'gold':
      // A Terror tier's +25% gold an affix, as a gold pile's (pickups.ts, HOR-1018).
      world.gold += FALLBACK_GOLD * (player.goldGain + runPay(world).gold);
      break;
  }
  // A passive at its new level, a tree's passives one higher, Increased Stamina's share of new Vitality (HOR-386).
  syncPassives(player, build.passives);
}

/**
 * The chance a champion pack's or a unique's chest holds a level-up, by act (HOR-416): always in Acts I and II, one in
 * four in Act III, never in Acts IV and V. D2 gives skill points for levels and a few quests, never for a champion or a
 * unique, whose worth is what they drop. Here the field's chests gave a third of the build's levels (27 of 76 by
 * minute 19 on Normal) and filled it in Act III. The opening keeps them, so Acts I and II level as fast. Past it the
 * build's last levels come from the character's own, and a field chest without a level-up holds what a full build's
 * did: attribute points or +1 to a tree (the +skills D2's champions and uniques drop on gear); the points only up to
 * D2's for the hero's level, then +1 to a tree or an item (HOR-1352, HOR-1487). It still evolves a ready skill and
 * holds gold.
 * docs/balance/2026-10-16-build-length.md has the measures.
 */
export const FIELD_CHEST_LEVEL_UPS = [1, 1, 0.25, 0, 0];

/**
 * A chest's level-ups (openChest): an act boss's 1, 3 or 5, the bigger hauls rare (HOR-118: 1.36 on average, from 1.6),
 * in every act, as D2's act quests give their rewards; a champion's or a unique's by FIELD_CHEST_LEVEL_UPS. `act` is
 * the world's (0-4).
 */
export function chestLevelUps(act: number, actBoss: boolean, roll = simRandom()) {
  if (actBoss) return roll < 0.03 ? 5 : roll < 0.15 ? 3 : 1;
  return roll < (FIELD_CHEST_LEVEL_UPS[act] ?? 0) ? 1 : 0;
}

/** Lam Esen's Tome: D2's Act III quest gives five stat points, once on each difficulty. */
export const TOME_POINTS = 5;

/**
 * The most stat points D2 gives a character at `level` (HOR-1487): five a level past the first, and Lam Esen's Tome's
 * five for each difficulty whose Act III she has reached (`act` is the world's, 0-4; a Terror tier's hero has beaten
 * Hell, all three). 505 at level 99 in Hell. A chest's stat points stop here (statPointsRoom).
 */
export function d2StatPoints(level: number, difficulty: Difficulty, act: number, terror = false) {
  const tomes = (DIFFICULTY_STEP[difficulty] ?? 0) + (terror || act >= 2 ? 1 : 0);
  return ATTRIBUTE_POINTS * Math.max(0, level - 1) + TOME_POINTS * tomes;
}

/**
 * The most stat points a legit hero holds at `level` (HOR-2926, HOR-2988): D2's where she plays (d2StatPoints), or Lam
 * Esen's Tome for each difficulty she has reached (`reached`, meta.ts tomesReached) where that's more, so a Hell hero
 * replaying Normal keeps Hell's. Akara's re-draft gives back no more (meta.ts legitMost), and a chest's or a level-up's
 * points stop here (statPointsRoom). Never past the leaderboard's (leaderboard/rules.ts d2StatPointsAtClear: all three
 * Tomes).
 */
export function reachedStatPoints(level: number, difficulty: Difficulty, act: number, terror: boolean, reached: number) {
  return Math.max(d2StatPoints(level, difficulty, act, terror), ATTRIBUTE_POINTS * Math.max(0, level - 1) + TOME_POINTS * reached);
}

/**
 * The stat points a build holds from levels and chests, as her history has them (HOR-1648): five for each attribute
 * card (`attribute:<a>`, a folded five too: resume.ts foldHistory), one for each banked point spent (`point:<a>`), and
 * the unspent ones. Not Charsi's ranks: `attributes` starts with five a rank (meta.ts applyRunPowerUps, and a rank
 * bought mid-run, applyBoughtRank), and counting them had a hero with ten of each at the cap 200 points early, so in
 * Normal no chest paid stat points before about level 41. Nor Cain's Tome, which is outside the build (HOR-1636).
 */
export function statPoints(build: Pick<Build, 'history' | 'unspent'>) {
  let points = build.unspent ?? 0;
  for (const step of build.history ?? []) {
    if (step.startsWith('attribute:')) points += ATTRIBUTE_POINTS;
    else if (step.startsWith('point:')) points += 1;
  }
  return points;
}

/**
 * Whether a chest's pick can still be five stat points (HOR-1487): only while they keep the hero within D2's for her
 * level (d2StatPoints). D2 gives five a level and Lam Esen's Tome's five a difficulty, 505 for life, and a champion, a
 * unique or an act boss drops items, never stats. Here a chest banked five a pick with no bound, and a kept hero
 * carried them through every tier: 720 at level 91 after one continued run (D2: 465), 2,180 by Terror tier 44
 * (docs/audits/2026-10-20-chests.md, finding 2). HOR-1352 then gave a full build none at all, which left a hero whose
 * levels went on cards (HOR-1264) far under D2's (190 at level 91, 55-80 at 99), and a build not yet full unbounded.
 * A level-up's attribute cards stop here too (rollLevelUp, HOR-2972). Both at the Tomes she has reached, not only
 * the run's (reachedStatPoints, HOR-2988): a Hell-open Sorceress re-drafted at level 80 holds 405, and in Normal's
 * Act I, at Normal's 400 for level 81, her next two level-ups gave none, for good.
 */
export function statPointsRoom(build: Build, world: World) {
  return statPoints(build) + ATTRIBUTE_POINTS <= reachedStatPoints(build.level, world.difficulty, world.act, !!world.terror, world.tomesReached ?? 0);
}

/**
 * A level-up's cards (Game.offerLevelUp): rollChoices', its attribute points only within D2's for her level
 * (statPointsRoom), as a chest's (HOR-2972). A level brings its own five points of room, but the run opens a waiting
 * chest before a waiting level-up, so a chest took that room and the level-up banked five more: a level-99 hero at
 * 510, D2's 505, whose runs the leaderboard refuses. So did a pick that's no level at all (a new difficulty's slot
 * cards, a re-draft's owed picks) once it fell to attribute points. Past them, +1 to a tree, else a potion and gold.
 */
export function rollLevelUp(build: Build, world: World, fill?: Fill, held?: string, random: () => number = simRandom): Choice[] {
  const room = statPointsRoom(build, world);
  return rollChoices(build, 3, fill, world.difficulty, held, (c) => room || c.type !== 'attribute', false, random);
}

/** The toast's line for a chest whose stat points are at D2's for the hero's level (HOR-1487): why it paid something else. */
export const chestCapLine = (level: number): ChestLine => ({ text: `Stat points at the cap for level ${level}`, rarity: 'normal' });

/**
 * A chest's item roll once its pick has nothing else to be (HOR-1352): what Game lays at the hero's feet, a champion's
 * or a unique's drop at the chest's level, as D2's, and the haul's line naming it. Null when there's none to give (the
 * run's end).
 */
export type ChestRoll = (actBoss: boolean) => ChestLine | null;

/**
 * A held skill evolved into `into` (openChest, a re-draft's evolve card): the evolution takes its slot at level 1, its
 * rest and banked levels kept, as D2's quest reward comes at level 1. Its base's picks go with it (skillPicks).
 */
function evolveSkill(slot: Build['skills'][number], into: SkillId) {
  slot.id = into;
  slot.level = 1;
  slot.cooldown = 0;
}

/**
 * Evolves a ready skill if there is one, otherwise hands out its level-ups (chestLevelUps: 1, 3 or 5 from an act boss's,
 * one from a champion pack's or a unique's in Acts I-II, a quarter of the time in Act III), or, for a pick with
 * nothing to level (a field chest without a level-up, or a full build), attribute points or +1 to a tree. The points
 * only up to D2's for the hero's level (statPointsRoom, HOR-1487); past them +1 to a tree while one is open, else an
 * item (`roll`, once a chest), and the toast says why (chestCapLine). Always adds gold.
 */
export function openChest(build: Build, world: World, actBoss: boolean, roll?: ChestRoll, random: () => number = simRandom): ChestLine[] {
  const lines: ChestLine[] = [];
  const ready = build.skills.find((s) => evolutionState(build, s.id)?.ready);
  const levels = ready ? 0 : chestLevelUps(world.act, actBoss, random());

  if (ready) lines.push(evolveReady(ready));
  else {
    let rolled = false;
    let capped = false;
    for (let i = 0; i < Math.max(1, levels); i++) {
      // Weighted as level-ups are, towards what leads to an evolution (HOR-153); once nothing can level, or with no
      // level-up in it, attribute points (within D2's for her level) or +1 to a tree, else the chest's item. Never a
      // banished card (HOR-823).
      const open = unbanished(build);
      let pool = levels ? shuffle(upgradePool(build, false, random).filter(open), offerWeight(build), random) : [];
      if (pool.length === 0) {
        const sinks = sinkChoices(build).filter(open);
        const room = statPointsRoom(build, world);
        // Said where a chest's first pick past them falls (HOR-1487), once a run at each level: every chest at 99
        // said it again (a complaint on Discord, 22 Oct).
        if (!room && !capped && sinks.some((c) => c.type === 'attribute')) {
          capped = true;
          if (world.chestCapTold !== build.level) lines.push(chestCapLine(build.level));
          world.chestCapTold = build.level;
        }
        pool = shuffle(room ? sinks : sinks.filter((c) => c.type !== 'attribute'), undefined, random);
      }
      if (pool.length === 0) {
        // One item a chest, however many picks it held: a champion's or a unique's drop, as D2's.
        const line = rolled ? null : roll?.(actBoss);
        rolled = true;
        if (line) lines.push(line);
        continue;
      }
      const choice = pool[0];
      // Attribute points bank, as a level-up's do (HOR-956): the character screen's "+" spends them, or AUTO STATS by
      // the class's split, never an attribute the chest picked for her. Only within D2's for her level (HOR-1487).
      if (choice.type === 'attribute') {
        bankPoints(build);
        lines.push({ text: `+${ATTRIBUTE_POINTS} stat points to spend`, rarity: 'normal' });
        continue;
      }
      applyChoice(build, world, choice);
      const view = describeChoice(choice, build);
      // A level as the haul's short line ("Blaze level 4"), not the card's "Level 3 to 4 of 8".
      const gained = choice.type === 'skill' || choice.type === 'passive' ? `level ${choice.level}` : view.subtitle.toLowerCase();
      lines.push({ text: `${view.title} ${gained}`, rarity: view.rarity });
    }
  }

  // Gold Find and a Terror tier's +25% an affix, as a gold pile walked onto (pickups.ts, HOR-1018).
  const gold = Math.round((25 + random() * 25) * (world.player.goldGain + runPay(world).gold));
  world.gold += gold;
  lines.push({ text: `${wholeNumber(gold)} gold`, rarity: 'normal' });
  return lines;
}

/** Evolves `ready`, a held skill ready to evolve (evolutionState): the chest's line saying so. */
function evolveReady(ready: Build['skills'][number]): ChestLine {
  const from = SKILLS[ready.id];
  const into = from.evolution!.into;
  evolveSkill(ready, into);
  return { text: `${from.name} evolved into ${SKILLS[into].name}!`, rarity: 'unique' };
}

/**
 * A Pit elite's chest (HOR-8179; the owner, 18 Nov: "OK" to the lead's pick): it still evolves a skill that is ready,
 * so a build doesn't stall till the boss's chest; its line, with no gold, level-up or item (the Pit pays none of those
 * before its boss, and the server refuses them). Null with none ready: its potions are the caller's (pickups.ts
 * pitChest).
 */
export function openPitChest(build: Build): ChestLine[] | null {
  const ready = build.skills.find((s) => evolutionState(build, s.id)?.ready);
  return ready ? [evolveReady(ready)] : null;
}

/** A card for `choice`, offered to `build`: its evolution line says what the build would have once it's picked. */
export function describeChoice(choice: Choice, build: Build, player?: Player, terror = false): ChoiceView {
  const view: ChoiceView = { key: choiceKey(choice), ...describe(choice, build, player, terror) };
  if (choice.type === 'passive') {
    const held = heldBases(build, choice.id).filter((id) => !evolutionBanished(build, id));
    if (held.length) view.catalystForHeld = held.map((id) => SKILLS[id].name);
  }
  if ([view.evolution, ...(view.alsoEvolves ?? [])].some((line) => line?.ready)) view.readyToEvolve = true;
  return view;
}

/**
 * A passive card's line from its def's `card` (HOR-2105): the level the card takes it to and the one held, both at the
 * hero's level with gear's +skills, as syncPassives counts them. Undefined without either.
 */
function passiveCard(id: PassiveId, level: number, player: Player | undefined) {
  const def = PASSIVES[id];
  if (!def.card || !player) return undefined;
  const from = player.passiveLevels?.[id] ?? 0;
  return def.card(Math.max(from, level + passiveBonus(player, id)), from, player);
}

function describe(choice: Choice, build: Build, player?: Player, terror = false): Omit<ChoiceView, 'key'> {
  switch (choice.type) {
    case 'skill': {
      const def = SKILLS[choice.id];
      const state = evolutionState(build, choice.id, { level: choice.level });
      return {
        title: def.name,
        subtitle: choice.level === 1 ? newSlot('skill', build) : levelStep(choice.level, def.maxLevel),
        brief: choice.level === 1 ? 'New skill' : `Level ${choice.level}`,
        text: def.describe(choice.level),
        caveat: def.caveat,
        synergy: synergyLine(choice.id),
        evolution: state && evolutionLine(state),
        ...(state && { evolutionInto: state.into }),
        // A base back beside its evolution (HOR-1073), a new skill in a slot of its own: its card says so (HOR-2348).
        hint: choice.level === 1 ? learnedAgainLine(build, choice.id) : '',
        rarity: 'magic',
      };
    }
    case 'respec': {
      const def = SKILLS[choice.id];
      const old = SKILLS[choice.replaces].name;
      const total = choice.level + choice.banked;
      const state = evolutionState(build, choice.id, { level: choice.level });
      return {
        title: def.name,
        subtitle: `Replaces ${old}`,
        text: def.describe(choice.level),
        caveat: def.caveat,
        synergy: synergyLine(choice.id),
        evolution: state && evolutionLine(state),
        ...(state && { evolutionInto: state.into }),
        // What carries over: the old skill's levels, as few words as fit one line of a portrait phone's card (HOR-167,
        // HOR-352). The subtitle already names it. No comma: D2's font16 draws one as a full stop.
        hint: choice.banked ? `Level ${choice.level} now and ${total} at level ${REQ_LEVELS[choice.id] + total - 1}` : `Keeps level ${total}`,
        rarity: 'magic',
      };
    }
    case 'evolve': {
      const def = SKILLS[choice.id];
      // Its own next evolution, as a skill card's (Ice Arrow's into Freezing Arrow).
      const state = evolutionState(build, choice.id, { level: 1 });
      return {
        title: def.name,
        // What it does in plain words (HOR-2302): a re-draft's evolution is the player's pick, never a surprise.
        subtitle: `Evolve ${SKILLS[choice.from].name} into ${def.name}`,
        brief: 'Evolution',
        text: def.describe(1),
        caveat: def.caveat,
        synergy: synergyLine(choice.id),
        evolution: state && evolutionLine(state),
        ...(state && { evolutionInto: state.into }),
        // Its base gone for good (`keeps`, HOR-2618): said, as a base coming back is (HOR-2348).
        hint: SKILLS[choice.from].evolution?.keeps ? `${SKILLS[choice.from].name} won't come back as a new skill` : '',
        rarity: 'unique',
      };
    }
    case 'mastery': {
      const def = PASSIVES[choice.id];
      return {
        title: def.name,
        subtitle: `Replaces ${PASSIVES[choice.replaces].name}`,
        text: def.at?.(choice.level, terror) ?? def.describe,
        hint: `Keeps level ${choice.level}`,
        replaces: `passive:${choice.replaces}`,
        rarity: 'rare',
      };
    }
    case 'passive': {
      // A banished evolution's catalyst is a passive like any (HOR-4139).
      const state = choice.evolves && !evolutionBanished(build, choice.evolves) && evolutionState(build, choice.evolves, { catalyst: true });
      const others = state ? heldBases(build, choice.id).filter((id) => id !== choice.evolves && !evolutionBanished(build, id)) : [];
      return {
        title: PASSIVES[choice.id].name,
        subtitle: choice.level === 1 ? newSlot('passive', build) : levelStep(choice.level, PASSIVES[choice.id].maxLevel),
        brief: choice.level === 1 ? 'New passive' : `Level ${choice.level}`,
        // What it gives at the level the card takes it to (HOR-1100).
        text: passiveCard(choice.id, choice.level, player) ?? PASSIVES[choice.id].at?.(choice.level, terror) ?? PASSIVES[choice.id].describe,
        evolution: state ? catalystLine(state) : undefined,
        ...(state && { evolutionInto: state.into }),
        ...(others.length && { alsoEvolves: others.map((id) => catalystLine(evolutionState(build, id, { catalyst: true })!)) }),
        hint: '',
        rarity: 'rare',
      };
    }
    case 'attribute': {
      const def = ATTRIBUTE_DEFS[choice.attribute];
      const note = choice.attribute === 'energy' && player?.cls === 'necromancer' ? NECRO_ENERGY_NOTE : def.note;
      return { title: def.name, subtitle: `+${ATTRIBUTE_POINTS} points`, text: (player && def.textFor?.(player.cls)) || def.text, hint: note ?? '', rarity: 'normal' };
    }
    case 'tree':
      return {
        icon: choice.icon,
        title: `+1 to ${choice.name}`,
        subtitle: `${choice.level} of ${MAX_TREE_PICKS}`,
        text: `All your ${choice.name} go up one level, even past their maximum`,
        hint: '',
        rarity: 'magic',
      };
    case 'potion':
      return { title: 'Full Rejuvenation Potion', subtitle: 'Everything is maxed', text: 'Restores all life', hint: '', rarity: 'normal' };
    case 'gold':
      return { title: 'Gold', subtitle: 'Everything is maxed', text: `${wholeNumber(FALLBACK_GOLD)} gold`, hint: '', rarity: 'normal' };
  }
}

/**
 * A new skill's or passive's subtitle, with the slot it takes (HOR-352): "New skill 4/6", the level-up screen's slot
 * rows counting the same "3/6" over the cards. Short, so a card's name and subtitle still share a line when it's short of
 * room (cardLayout.ts Compact 3).
 */
function newSlot(kind: 'skill' | 'passive', build: Build) {
  const [held, max] = kind === 'skill' ? [build.skills.length, skillSlots(build)] : [Object.keys(build.passives).length, passiveSlots(build)];
  return `New ${kind} ${Math.min(held + 1, max)}/${max}`;
}

/** A level-up's subtitle, from the level held to the one picked (HOR-352): "Level 3 to 4", and "Level 7 to 8 (max)". */
function levelStep(level: number, maxLevel: number) {
  return `Level ${level - 1} to ${level}${level >= maxLevel ? ' (max)' : ''}`;
}

// ——— Synergies on cards and the skill tree (HOR-121) ———

/** D2's words for a skill's damage by element (string.tbl's Firedplev, Colddplev...: "Fire Damage per Level"). */
const ELEMENT_DAMAGE: Record<Element, string> = {
  physical: 'Damage',
  fire: 'Fire Damage',
  cold: 'Cold Damage',
  lightning: 'Lightning Damage',
  poison: 'Poison Damage',
  magic: 'Magic Damage',
};

/** An element's name before others' in a synergy line's list ("Fire, Cold and Lightning Damage"). */
const elementName = (element: Element) => ELEMENT_DAMAGE[element].replace(/ ?Damage$/, '') || 'Physical';

/** A synergy source's name, a skill's or a passive's. */
function sourceName(from: SkillId | PassiveId) {
  return from in SKILLS ? SKILLS[from as SkillId].name : PASSIVES[from as PassiveId].name;
}

/** "A", "A and B", "A, B and C". */
function andList(names: string[]) {
  return names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
}

/**
 * A level-up card's line on a skill's synergies, as wordings from the fullest to the shortest: "+7% damage per level of
 * Fire Bolt" down to "+8% per level of 4 skills". A card shows the first that fits on one line; the skill tree lists
 * them all (synergyLines). Empty for a skill without any.
 */
export function synergyLine(id: SkillId): string[] {
  const list = synergiesOf(id);
  if (list.length === 0) return [];
  const rate = list[0].perLevel;
  const names = list.filter((s) => s.perLevel === rate).map((s) => sourceName(s.from));
  const wordings = [
    list.map((s, i) => `+${s.perLevel}% ${i === 0 ? 'damage per level ' : ''}of ${sourceName(s.from)}`).join(', '),
    `+${rate}% damage per level of ${andList(names)}`,
    `+${rate}% per level of ${andList(names)}`,
  ];
  for (let shown = names.length - 1; shown > 0; shown--) {
    wordings.push(`+${rate}% per level of ${names.slice(0, shown).join(', ')} and ${names.length - shown} more`);
  }
  if (names.length > 1) {
    if (!list.every((s) => s.from in SKILLS)) wordings.push(`+${rate}% per level of ${names.length} skills and passives`);
    // The shortest: the passives are D2 skills too (Bone Wall, Vigor, Cyclone Armor), on the skill tree beside the rest.
    wordings.push(`+${rate}% per level of ${names.length} skills`);
  }
  // Same rate throughout: the first wording says what the second does.
  return [...new Set(names.length === list.length ? wordings.slice(1) : wordings)];
}

/**
 * The skill tree's synergy lines, one per source, each as wordings from D2's own ("Fire Bolt: +7% Fire Damage per
 * Level") to the shortest ("Fire Bolt: +7% per Level"): a hover box words them all the fullest way each fits a line.
 */
export function synergyLines(id: SkillId): string[][] {
  const list = synergiesOf(id);
  // A skill of parts (Vengeance's fire, cold and lightning): one of its synergies with none raises all of them.
  const parts = [...new Set(list.flatMap((s) => (s.part ? [s.part] : [])))];
  const all = parts.length > 1 ? `${parts.slice(0, -1).map(elementName).join(', ')} and ${ELEMENT_DAMAGE[parts.at(-1)!]}` : null;
  return list.map((s) => {
    // One that raises a part alone names that part's element, as D2's Vengeance lists Resist Cold's as cold (HOR-1041);
    // one that raises them all names them all, as Salvation's does Vengeance's (HOR-3918: it read Fire alone).
    const damage = s.part ? ELEMENT_DAMAGE[s.part] : (all ?? ELEMENT_DAMAGE[SKILLS[id].element]);
    const source = `${sourceName(s.from)}: +${s.perLevel}%`;
    return [...new Set([`${source} ${damage} per Level`, `${source} Damage per Level`, `${source} per Level`])];
  });
}

/** Every slot filled and all of it at its max: from here the build only grows through attributes and +1 to a tree. */
export function buildComplete(build: Build) {
  return (
    build.skills.length >= skillSlots(build) &&
    Object.keys(build.passives).length >= passiveSlots(build) &&
    build.skills.every((s) => s.level >= SKILLS[s.id].maxLevel) &&
    (Object.entries(build.passives) as [PassiveId, number][]).every(([id, level]) => level >= PASSIVES[id].maxLevel)
  );
}

// ——— Why a level-up offers attributes (HOR-352) ———

/**
 * What the character's level holds back soonest: a held skill's or passive's next level (D2's required levels cap it,
 * HOR-119), or a new one, `learn`, that a free slot (or a respec, once the skill slots are full) waits on. `at` is the
 * character level it comes at.
 */
export interface Waiting {
  id: SkillId | PassiveId;
  kind: 'skill' | 'passive';
  learn: boolean;
  at: number;
}

/**
 * The soonest of what waits on the character's level, or null when nothing does: everything open is maxed, or all
 * that's left was banished. A held skill's next level before a new one at the same level.
 */
export function waitingOn(build: Build): Waiting | null {
  const waits: Waiting[] = [];
  const banished = (kind: 'skill' | 'passive', id: string) => build.banished.has(`${kind}:${id}`);
  const wait = (kind: 'skill' | 'passive', id: SkillId | PassiveId, at: number, learn: boolean) => {
    if (at > build.level && !banished(kind, id)) waits.push({ id, kind, learn, at });
  };
  // A held one's next level opens at required level + its level (levelCap).
  for (const s of build.skills) if (s.level < SKILLS[s.id].maxLevel) wait('skill', s.id, requiredLevel(build, s.id) + s.level, false);
  for (const [id, level] of Object.entries(build.passives) as [PassiveId, number][]) {
    if (level < PASSIVES[id].maxLevel) wait('passive', id, requiredLevel(build, id) + level, false);
  }
  const bases = baseSkills(build.kit);
  for (const id of bases) {
    // A free slot takes any base skill the build doesn't hold; full ones a late skill in place of an early one.
    const fits = build.skills.length < skillSlots(build) ? learnable(build, id) : REQ_LEVELS[id] >= LATE_TIER && !!respecSlot(build, id);
    if (fits) wait('skill', id, requiredLevel(build, id), true);
  }
  const free = passiveSlots(build) - Object.keys(build.passives).length;
  if (free > 0) {
    // As upgradePool: the last free slots are the catalysts'.
    const pending = keptCatalysts(build);
    const kept = free <= pending.size;
    for (const id of [...SHARED_PASSIVE_IDS, ...classPassives(build.kit)]) {
      if (!build.passives[id] && (!kept || pending.has(id))) wait('passive', id, requiredLevel(build, id), true);
    }
  }
  return waits.reduce<Waiting | null>((soonest, w) => (!soonest || w.at < soonest.at || (w.at === soonest.at && soonest.learn && !w.learn) ? w : soonest), null);
}

/**
 * What the level-up screen shows over its cards (HOR-352): the slots, filled and empty, and when attribute points or
 * +1 to a tree are on offer, why: the build is complete, or what waits on the character's level. A hand of only a
 * potion and gold says its stat points are at the cap, as a chest's toast does (HOR-2988).
 */
export interface OfferStatus {
  skills: SkillId[];
  /** Each skill's catalyst, as its slot's badge shows it (HOR-354): null for one with no evolution ahead. */
  catalysts: (Catalyst | null)[];
  /** Which skills the player has rested (HOR-373), as their slots show it. */
  rested: boolean[];
  passives: PassiveId[];
  /** Every slot full and maxed (buildComplete). */
  complete: boolean;
  /** How many skill and passive slots the build has (skillSlots, passiveSlots). */
  slots: { skills: number; passives: number };
  /** Why the offer holds attributes or trees, in wordings from the fullest to the shortest; empty when it doesn't. */
  why: string[];
  /** The hand is a potion and gold because her stat points are at D2's for her level (`why` says so: chestCapLine). */
  capped?: true;
}

/**
 * The level-up screen's status for `choices`; `capped` when her stat points are at D2's for her level (statPointsRoom
 * false), so a hand of only a potion and gold says why rather than nothing (HOR-2988).
 */
export function offerStatus(build: Build, choices: Choice[], capped = false): OfferStatus {
  const complete = buildComplete(build);
  const sinks = choices.some((c) => c.type === 'attribute' || c.type === 'tree');
  const fallback = capped && choices.length > 0 && choices.every((c) => c.type === 'potion' || c.type === 'gold');
  if (fallback) return { ...offerStatus(build, choices), why: [chestCapLine(build.level).text], capped: true };
  return {
    skills: build.skills.map((s) => s.id),
    catalysts: build.skills.map((s) => catalystOf(build, s.id)),
    rested: build.skills.map((s) => !!s.rested),
    passives: Object.keys(build.passives) as PassiveId[],
    complete,
    slots: { skills: skillSlots(build), passives: passiveSlots(build) },
    why: !sinks ? [] : complete ? ['Build complete'] : waitingWordings(waitingOn(build)),
  };
}

/**
 * A Waiting as one line, from the fullest wording to the shortest, a card fitting the first that fits (as synergyLine):
 * "Fire Ball: next level at character level 18", "Teleport: learned at character level 18". No comma: D2's font16 draws
 * one as a full stop.
 */
export function waitingWordings(waiting: Waiting | null): string[] {
  if (!waiting) return [];
  const { id, kind, learn, at } = waiting;
  const name = kind === 'skill' ? SKILLS[id as SkillId].name : PASSIVES[id as PassiveId].name;
  const what = learn ? 'learned' : 'next level';
  return [`${name}: ${what} at character level ${at}`, `${name}: ${what} at level ${at}`, `Next ${kind} at character level ${at}`];
}

/**
 * D2's required character level of a skill or passive (reqLevels.ts), but for the first card's exception
 * (FIRST_CARD_EXCEPTIONS: the Paladin's Blessed Hammer, the Barbarian's Double Swing), open from level 1 as their
 * starting skills were before HOR-420.
 */
export function requiredLevel(build: Pick<Build, 'kit'>, id: SkillId | PassiveId) {
  return id === FIRST_CARD_EXCEPTIONS[build.kit.id] ? 1 : REQ_LEVELS[id];
}

// ——— Evolutions on cards, the HUD and the skill tree (HOR-167) ———

/** Where a skill stands on its next evolution: each of what a chest waits for, and whether the build has it. */
export interface EvolutionState {
  from: SkillId;
  into: SkillId;
  passive: PassiveId;
  /** The skill's level, 0 while the build doesn't hold it, against its max. */
  level: number;
  maxLevel: number;
  catalyst: boolean;
  /** Its evolution banished (HOR-4139): an evolve card's ban in Akara's re-draft, which holds for the run. */
  banished: boolean;
  /**
   * The character level it opens at: the evolution's own required level or its catalyst's, whichever is later (Chain
   * Lightning is level 18, but Energy Shield only opens at 24).
   */
  requiredLevel: number;
  leveled: boolean;
  /** All three, and not banished: the next chest evolves it (openChest), or a later one when another skill is ready first. */
  ready: boolean;
}

/**
 * The evolution `id` is on its way to, if it has one, as the build stands or as a card would leave it: `level`, the
 * skill's level once picked, and `catalyst`, its catalyst picked.
 */
export function evolutionState(build: Build, id: SkillId, picked: { level?: number; catalyst?: boolean } = {}): EvolutionState | undefined {
  const def = SKILLS[id];
  if (!def.evolution || evolutionHeld(build, id)) return undefined;
  const { into } = def.evolution;
  const passive = def.evolution.passive as PassiveId;
  const level = picked.level ?? build.skills.find((s) => s.id === id)?.level ?? 0;
  const catalyst = !!picked.catalyst || (build.passives[passive] ?? 0) > 0;
  const required = Math.max(requiredLevel(build, into), requiredLevel(build, passive));
  const leveled = build.level >= required;
  const banished = evolutionBanished(build, id);
  return { from: id, into, passive, level, maxLevel: def.maxLevel, catalyst, banished, requiredLevel: required, leveled, ready: level >= def.maxLevel && catalyst && leveled && !banished };
}

/**
 * Whether `id`'s next evolution is banished (HOR-4139): a re-draft's evolve card banished (choiceKey's `skill:` of the
 * evolution). No chest or card evolves it then, and its catalyst is a passive like any.
 */
function evolutionBanished(build: Pick<Build, 'banished'>, id: SkillId) {
  const into = SKILLS[id].evolution?.into;
  return !!into && build.banished.has(`skill:${into}`);
}

/**
 * The evolutions among `banished` (HOR-4139): an evolve card banished in a re-draft (Akara's or a Token of
 * Absolution's), kept past it on the hero until her next re-draft (HOR-4849), as its hint says, where the re-draft's
 * other bans end with it.
 */
export function evolutionBans(banished: Iterable<string>): string[] {
  const into = new Set<string>(Object.values(SKILLS).flatMap((def) => (def.evolution ? [`skill:${def.evolution.into}`] : [])));
  return [...banished].filter((key) => into.has(key));
}

/** The passive a held skill's next evolution needs, and whether the build holds it: its slot's badge (HOR-354). */
export interface Catalyst {
  id: PassiveId;
  held: boolean;
}

/** A skill's catalyst while it can still matter: none once every passive slot is taken by others. */
export function catalystOf(build: Build, id: SkillId): Catalyst | null {
  const state = evolutionState(build, id);
  if (!state || state.banished || (!state.catalyst && Object.keys(build.passives).length >= passiveSlots(build))) return null;
  return { id: state.passive, held: state.catalyst };
}

/** One of what an evolution waits for (`from level 24`, the character's), and whether the build has it. */
export interface EvolutionNeed {
  text: string;
  met: boolean;
}

/**
 * An evolution on one line, as a D2 hover box words a requirement: `head` in gold, then each of `needs`, white once met
 * and red until then (D2's unmet Required Level). A ready one says so in its head, with nothing after it.
 */
export interface EvolutionLine {
  head: string;
  needs: EvolutionNeed[];
  ready: boolean;
  /** Its evolution banished (HOR-4139): the head says so, with nothing after it. */
  banished?: boolean;
  /** The skill this line evolves into (QoL suite #9): lets a catalyst card match every held base's wishlist star. */
  into?: SkillId;
}

/** A banished evolution's line (HOR-4139), wherever it's shown. */
function banishedLine(state: Pick<EvolutionState, 'from' | 'into'>): EvolutionLine {
  return { head: `Banished: ${SKILLS[state.from].name} won't evolve into ${SKILLS[state.into].name}`, needs: [], ready: false, banished: true, into: state.into };
}

/**
 * A skill's own: "Evolves into Lightning Sentry:" max 4/8, Faster Cast Rate, from level 24; once it has all three,
 * "A chest now evolves it into Lightning Sentry".
 */
export function evolutionLine(state: EvolutionState): EvolutionLine {
  const into = SKILLS[state.into].name;
  if (state.banished) return banishedLine(state);
  if (state.ready) return { head: `A chest now evolves it into ${into}`, needs: [], ready: true, into: state.into };
  const needs: EvolutionNeed[] = [];
  // An evolution has one level, maxed as it comes (Fire Ball → Meteor): only its catalyst and level are left to wait on.
  if (state.maxLevel > 1) needs.push({ text: `max ${state.level}/${state.maxLevel}`, met: state.level >= state.maxLevel });
  needs.push({ text: PASSIVES[state.passive].name, met: state.catalyst }, { text: `from level ${state.requiredLevel}`, met: state.leveled });
  return { head: `Evolves into ${into}:`, needs, ready: false, into: state.into };
}

/**
 * A catalyst's, with only what's still missing: "Evolves Charged Bolt Sentry into Lightning Sentry, also needs:" max 3/8
 * (0/8 while the skill isn't held), from level 24; or, the last of them, "A chest now evolves Charged Bolt Sentry into
 * Lightning Sentry".
 */
export function catalystLine(state: EvolutionState): EvolutionLine {
  const [from, into] = [SKILLS[state.from].name, SKILLS[state.into].name];
  if (state.banished) return banishedLine(state);
  if (state.ready) return { head: `A chest now evolves ${from} into ${into}`, needs: [], ready: true, into: state.into };
  const needs: EvolutionNeed[] = [];
  if (state.level < state.maxLevel) needs.push({ text: `max ${state.level}/${state.maxLevel}`, met: false });
  if (!state.leveled) needs.push({ text: `from level ${state.requiredLevel}`, met: false });
  return { head: `Evolves ${from} into ${into}, also needs:`, needs, ready: false, into: state.into };
}

/**
 * An evolution's own, in the skill tree's hover while the build hasn't it (HOR-579): "Evolves from Ice Blast:" max 2/8,
 * Faster Cast Rate, from level 18, each white once the build has it, as its base's hover marks them; `base` is its base
 * skill's line (the HUD's loadout), unset while the build doesn't hold the base, which leaves it to the plain wording.
 */
export function evolvesFromLine(into: SkillId, base: EvolutionLine | undefined): EvolutionLine | null {
  const from = Object.values(SKILLS).find((skill) => skill.evolution?.into === into);
  if (!from || !base) return null;
  if (base.banished) return base;
  if (base.ready) return { head: `A chest now evolves ${from.name} into ${SKILLS[into].name}`, needs: [], ready: true, into };
  return { head: `Evolves from ${from.name}:`, needs: base.needs, ready: false, into };
}

/** The line as plain text: the head, then the needs comma-separated. */
export function evolutionText(line: EvolutionLine) {
  return [line.head, line.needs.map((need) => need.text).join(', ')].filter(Boolean).join(' ');
}

/**
 * The line in fewer words, for a level-up card short of room (HOR-188): "Into Lightning Sentry:" max 4/8, Faster Cast
 * Rate, level 24; a catalyst's "Charged Bolt Sentry into Lightning Sentry, needs:" max 3/8, level 24. A ready one stays.
 */
export function shortEvolutionLine(line: EvolutionLine): EvolutionLine {
  if (line.ready) return line;
  const head = line.head.replace(/^Evolves into /, 'Into ').replace(/^Evolves /, '').replace(/, also needs:$/, ', needs:');
  return { ...line, head, needs: line.needs.map((need) => ({ ...need, text: need.text.replace(/^from level /, 'level ') })) };
}

/** How high `id` can be leveled now: its max, held to character level - required level + 1 as in D2. */
function levelCap(build: Build, id: SkillId | PassiveId, maxLevel: number) {
  return Math.min(maxLevel, build.level - requiredLevel(build, id) + 1);
}

/**
 * Everything that can still level up; with `includeNew`, also skills and passives that would fill a free slot. Only
 * what the character's level has opened (D2's required levels), and only as high as it allows.
 */
function upgradePool(build: Build, includeNew: boolean, random: () => number = simRandom): Choice[] {
  const pool: Choice[] = [];
  const bases = baseSkills(build.kit);
  const open = (id: SkillId | PassiveId) => requiredLevel(build, id) <= build.level;
  const passive = (id: PassiveId, level: number): Choice => ({ type: 'passive', id, level, evolves: catalysed(build, id) });
  const skill = (id: SkillId, level: number): Choice => ({ type: 'skill', id, level });
  for (const s of build.skills) {
    if (s.level < levelCap(build, s.id, SKILLS[s.id].maxLevel)) pool.push(skill(s.id, s.level + 1));
  }
  for (const [id, level] of Object.entries(build.passives) as [PassiveId, number][]) {
    if (level < levelCap(build, id, PASSIVES[id].maxLevel)) pool.push(passive(id, level + 1));
  }
  if (!includeNew) return pool;

  if (build.skills.length < skillSlots(build)) {
    for (const id of bases) if (learnable(build, id) && open(id) && usable(build, id)) pool.push(skill(id, 1));
  } else {
    const respec = respecChoice(build, bases, random);
    if (respec) pool.push(respec);
  }
  const free = passiveSlots(build) - Object.keys(build.passives).length;
  if (free > 0) {
    // The last free slots are kept for the catalysts the held skills still wait on, even those not open yet (HOR-153),
    // until one has been passed over for a few levels (HOR-854).
    const pending = keptCatalysts(build);
    const kept = free <= pending.size;
    for (const id of [...SHARED_PASSIVE_IDS, ...classPassives(build.kit)]) {
      if (!build.passives[id] && open(id) && usable(build, id) && (!kept || pending.has(id))) pool.push(passive(id, 1));
    }
  }
  return pool;
}

/**
 * The base skill a passive's card says it evolves (Choice.evolves). Evolutions can evolve again (Bone Spear → Bone
 * Spirit), so it looks through every skill of the class. A passive that catalyses two (the Assassin's Claw Mastery,
 * the Necromancer's Golem Mastery) names the one the build holds, or the one a held skill evolves towards, before the
 * kit's first; none once the build holds what it evolves into, or, for a base held again beside its evolution, its next
 * step (HOR-1448). The card lists the other held ones too (heldBases).
 */
function catalysed(build: Build, passive: PassiveId): SkillId | undefined {
  const bases = (Object.keys(build.kit.skills) as SkillId[]).filter((id) => SKILLS[id].evolution?.passive === passive);
  const holds = (id: SkillId) => build.skills.some((s) => s.id === id);
  const base = bases.find((id) => holds(id) && !evolutionHeld(build, id)) ?? bases.find((id) => build.skills.some((s) => evolvesInto(s.id, id))) ?? bases[0];
  return base && (holds(base) ? evolutionHeld(build, base) : evolved(build, base)) ? undefined : base;
}

/**
 * The bases `passive` evolves that the build holds, in kit order: each one a chest evolves once it's ready (HOR-1105).
 * Of a chain (Werebear → Maul → Shock Wave) only the furthest held.
 */
function heldBases(build: Build, passive: PassiveId): SkillId[] {
  return (Object.keys(build.kit.skills) as SkillId[]).filter(
    (id) => SKILLS[id].evolution?.passive === passive && build.skills.some((s) => s.id === id) && !evolutionHeld(build, id),
  );
}

/** The first required level of D2's late skills, which open after the skill slots have filled (about level 19). */
const LATE_TIER = 18;

/**
 * D2's respec, once the skill slots are full (HOR-154): without it D2's late skills, Valkyrie, Hydra, Whirlwind, Bone
 * Prison, hardly ever got a slot (0.14 a run). One late skill the character's level has opened, offered in place of an
 * early base skill of its tree (below level 18): the lowest, and of those the least levelled, never an evolution or a
 * skill whose catalyst is held, so a late skill is never traded for another. The new skill keeps the old one's levels,
 * as many as D2's required level allows now (character level - required level + 1) and the rest banked, coming in as
 * the character levels (settleBanked), as a respecced D2 character spends his points again. At most one a level-up, so
 * the cards still mostly grow the build.
 */
function respecChoice(build: Build, bases: SkillId[], random: () => number = simRandom): Choice | undefined {
  const offers: Choice[] = [];
  for (const id of bases) {
    if (REQ_LEVELS[id] < LATE_TIER || requiredLevel(build, id) > build.level || build.banished.has(`skill:${id}`)) continue;
    const def = SKILLS[id];
    const old = respecSlot(build, id);
    if (!old) continue;
    const total = Math.min(def.maxLevel, old.level);
    const level = Math.max(1, Math.min(total, levelCap(build, id, def.maxLevel)));
    offers.push({ type: 'respec', id, replaces: old.id, level, banked: total - level });
  }
  return offers[Math.floor(random() * offers.length)];
}

/**
 * The mastery of the weapon in hand, offered in place of the highest weapon mastery he holds, at its level, when none
 * he holds is for that kind of weapon (HOR-1102). D2's masteries count with their own kind of weapon alone (skills.txt
 * passiveitype); a run finds its weapons as it goes, so a sword found after Axe Mastery's five levels needn't leave
 * them behind: this is D2's respec for it, as respecChoice is for a late skill. None without a mastery held, for a
 * kind no mastery is for (a bow, a staff), or once the one for it is banished.
 */
function masteryChoice(build: Build, held: string): Choice | undefined {
  const masteries = classPassives(build.kit).filter((id) => PASSIVES[id].weapon);
  if (masteries.some((id) => build.passives[id] && isItemType(held, PASSIVES[id].weapon!))) return undefined;
  const id = masteries.find((m) => isItemType(held, PASSIVES[m].weapon!));
  const [old] = masteries.filter((m) => build.passives[m]).sort((a, b) => build.passives[b]! - build.passives[a]!);
  if (!id || !old || requiredLevel(build, id) > build.level) return undefined;
  return { type: 'mastery', id, replaces: old, level: Math.min(build.passives[old]!, levelCap(build, id, PASSIVES[id].maxLevel)) };
}

/**
 * The held skill late skill `id` would take the place of (respecChoice): an early base skill of its tree, the lowest
 * and least levelled, never an evolution or one whose catalyst is held. A tree with no early skill of its own (the
 * Amazon's Passive and Magic: the Valkyrie and passives) trades for one of any tree, or its late skill would never come
 * (HOR-1104). None once the build holds `id` or what it evolves into.
 */
function respecSlot(build: Build, id: SkillId) {
  if (build.skills.some((s) => evolvesInto(id, s.id))) return undefined;
  const tree = SKILLS[id].tree;
  const anyTree = !baseSkills(build.kit).some((other) => SKILLS[other].tree === tree && REQ_LEVELS[other] < LATE_TIER);
  return build.skills
    .filter((s) => {
      const held = SKILLS[s.id];
      const catalysed = held.evolution && !evolutionHeld(build, s.id) && (build.passives[held.evolution.passive as PassiveId] ?? 0) > 0;
      return !held.evolved && !catalysed && (anyTree || held.tree === tree) && REQ_LEVELS[s.id] < LATE_TIER;
    })
    .sort((a, b) => REQ_LEVELS[a.id] - REQ_LEVELS[b.id] || a.level - b.level)[0];
}

/** A respecced skill's banked levels come in as far as the character's level allows: on each level gained. */
export function settleBanked(build: Build) {
  for (const s of build.skills) {
    const raise = Math.min(s.banked ?? 0, levelCap(build, s.id, SKILLS[s.id].maxLevel) - s.level);
    if (raise > 0) {
      s.level += raise;
      s.banked! -= raise;
    }
  }
}

/**
 * Whether the build holds what base skill `id` has evolved into, along its chain (Twister's Tornado or Hurricane): then
 * `id` comes back as a new skill (learnable, HOR-1073).
 */
function evolved(build: Build, id: SkillId) {
  return build.skills.some((s) => s.id !== id && evolvesInto(id, s.id));
}

/**
 * A base's card line while the build holds what it has evolved into (HOR-2348): it's learned again as a new skill beside
 * it (HOR-1073), which players took for a bug. Empty otherwise.
 */
function learnedAgainLine(build: Build, id: SkillId): string {
  const held = build.skills.find((s) => s.id !== id && evolvesInto(id, s.id));
  return held ? `Learned again, beside ${SKILLS[held.id].name}` : '';
}

/**
 * Whether the build holds `id`'s next step, what it evolves into: then `id` never evolves (HOR-1073). Twister held
 * again beside Tornado stays Twister. Beside Hurricane alone it evolves into Tornado (HOR-1448), as Fire Bolt beside
 * Meteor into Fire Ball: a D2 character holds every step of the chain at once, and the maxed base was a dead end.
 */
function evolutionHeld(build: Build, id: SkillId) {
  const into = SKILLS[id].evolution?.into;
  return !!into && build.skills.some((s) => s.id === into);
}

/**
 * Whether a free slot can take base skill `id` as a new skill: one the build doesn't hold, or, once it has evolved, a
 * new one at level 1 beside its evolution (HOR-1073), unless the evolution carries what it does (`keeps`: Raven's
 * pack, Oak Sage's boon, Frozen Armor, the curses, the wereforms).
 */
function learnable(build: Build, id: SkillId) {
  if (build.skills.some((s) => s.id === id)) return false;
  return !evolved(build, id) || !SKILLS[id].evolution?.keeps;
}

/** Whether the build holds what `id` needs to be offered new (SkillDef.needs, PassiveDef.needs, HOR-4429). */
export function usable(build: Build, id: SkillId | PassiveId) {
  const needs = (SKILLS[id as SkillId] ?? PASSIVES[id as PassiveId])?.needs;
  return !needs || needs.some((n) => build.skills.some((s) => evolvesInto(n as SkillId, s.id)));
}

/** Whether `owned` is `id` or what it evolves into, along a chain of evolutions (Teeth → Bone Spear → Bone Spirit). */
function evolvesInto(id: SkillId, owned: SkillId) {
  for (let step: SkillId | undefined = id, n = 0; step && n < 8; step = SKILLS[step].evolution?.into, n++) {
    if (step === owned) return true;
  }
  return false;
}

/**
 * Shuffles `list` so that heavier items tend to come first: each draws a key u^(1/weight) and the highest go first
 * (Efraimidis–Spirakis), so the first n are a weighted draw without replacement. All weights 1 is a plain shuffle.
 */
function shuffle<T>(list: T[], weight: (item: T) => number = () => 1, random: () => number = simRandom) {
  const keys = new Map(list.map((item) => [item, SimMath.pow(random(), 1 / weight(item))]));
  list.sort((a, b) => keys.get(b)! - keys.get(a)!);
  return list;
}

// ——— A kept hero's build re-drafted (HOR-1127) ———

/** The skill `id` evolves from, if any (Frozen Orb's Ice Bolt). */
function evolvedFrom(kit: Kit, id: SkillId): SkillId | null {
  return (Object.keys(kit.skills) as SkillId[]).find((base) => SKILLS[base].evolution?.into === id) ?? null;
}

/**
 * The picks a skill at `level` took: its levels, and for an evolution its base's max before it (the evolution came at
 * level 1 with a chest, as D2's quest rewards come, so it isn't a pick of its own).
 */
function skillPicks(kit: Kit, id: SkillId, level: number): number {
  const base = evolvedFrom(kit, id);
  return base ? level - 1 + skillPicks(kit, base, SKILLS[base].maxLevel) : level;
}

/**
 * The picks a build holds, which a reset gives back to re-draft (HOR-1127): every skill level (an evolution's base's
 * levels with it, a respec's banked ones), every passive level and every +1 to a tree. Attribute points come back as
 * unspent stat points instead, so they're no pick.
 */
export function heldPicks(kit: Kit, build: Pick<Build, 'skills' | 'passives' | 'trees'>): number {
  const skills = build.skills.reduce((n, s) => n + skillPicks(kit, s.id, s.level) + (s.banked ?? 0), 0);
  const passives = Object.values(build.passives).reduce((n: number, level) => n + (level ?? 0), 0);
  return skills + passives + build.trees.reduce((n, t) => n + t, 0);
}

/**
 * A re-draft's cards (HOR-1127): the level-up's own draw (rollChoices, shared passives and all, weighted as ever), but
 * no attribute points (they came back to spend), each card taking what it offers to its max, as far as the hero's
 * level and the `owed` picks still to place allow (cardLevels): `levels` beside each.
 * A card that would leave the build too little room for the rest isn't drawn while another can be (HOR-1335): a slot
 * filled with a skill her level caps low, or her last passive slot with a 3-level passive, left a level-90 hero's last
 * 1-9 picks with nowhere to go in about one re-draft in six. Nor one that would leave too few picks to fill her free
 * slots (fillableSlots, HOR-2302): once the picks left only just fill them, the cards are new skills and passives.
 * Each base she holds ready to evolve comes first, as a card of its own (redraftEvolutions, HOR-2302), two at most
 * beside the draw, unless `passed` over (their keys: a hand she took another card from, Game.redraftKept), which keeps
 * the draw's three cards for the rest, until the picks left only just fill her free slots (one may be its base, learned
 * again); once nothing is left to place (none owed, or no room), they're the hand alone, passed over or not, the
 * re-draft's last. Empty once there's neither: the re-draft is over (Game.redraftKept), never a
 * screen with no card (HOR-2301).
 * +1 to each tree she holds a skill or passive on is drawn as any card (rollChoices' `trees`, HOR-4437): as a level-up's
 * filler alone it never came once HOR-2302 filled her slots and evolved her bases, as the picks ran out with 15-35 levels
 * of room left, and a kept 3/3/3 Paladin came out 0/0/0, his nine tree picks on level-1 skills.
 */
export function redraftChoices(build: Build, owed: number, difficulty: Difficulty = 'normal', passed: ReadonlySet<string> = new Set()): { choice: Choice; levels: number }[] {
  const evolutions = redraftEvolutions(build).map((choice) => ({ choice, levels: 1 }));
  if (owed <= 0 || redraftRoom(build) === 0) return evolutions.slice(0, 3);
  // Passed over, back while the picks left still fill her slots: its base learned again needs one (fillableSlots).
  const last = owed <= fillableSlots(build);
  const shown = evolutions.filter(({ choice }) => last || !passed.has(choiceKey(choice))).slice(0, 2);
  const count = 3 - shown.length;
  const pick = (c: Choice) => c.type !== 'attribute' && c.type !== 'potion' && c.type !== 'gold';
  const held = heldPicks(build.kit, build);
  // A new passive is drawn whatever room it costs (HOR-6645): Telekinesis's 3 levels in a slot that holds 5 kept it out
  // of every hand of a maxed hero of any class, so a Necromancer's Dim Vision never evolved again and a Sorceress never
  // got it back for her Energy Shield. Taken, what it can't hold stays owed, as a maxed run's would.
  const roomy = (c: Choice) => {
    if (c.type === 'passive' && !build.passives[c.id]) return true;
    const after = redraftShadow(build, c, cardLevels(build, c, owed));
    const left = owed - (heldPicks(build.kit, after) - held);
    return redraftRoom(after) >= left && fillableSlots(after) <= left;
  };
  let choices = rollChoices(build, count, undefined, difficulty, undefined, (c) => pick(c) && roomy(c), true).filter(pick);
  // None leaves room enough (she banished what would have): the plain draw, and what's left stays owed. No attribute
  // points before the draw, not after it: four of them could take a hand's places and leave it empty beside a +1 to a tree.
  if (choices.length === 0) choices = rollChoices(build, count, undefined, difficulty, undefined, pick, true).filter(pick);
  return [...shown, ...choices.map((choice) => ({ choice, levels: cardLevels(build, choice, owed) }))];
}

/**
 * The evolutions a re-draft offers (HOR-2302): one card for each base the build holds that a chest would evolve
 * (evolutionState's ready, openChest's rule: maxed, its catalyst held, the hero's level), one step at a time, unless
 * banished. Taken, it evolves the base (applyChoice) and places no pick: the evolution holds its base's (skillPicks),
 * as a chest's costs no level-up. Passed over, the base stays ready, and her run's first chest evolves it, as ever.
 * HOR-2066 evolved nothing here, and respecced Terror heroes went into their runs without one evolved skill.
 */
function redraftEvolutions(build: Build): Choice[] {
  return build.skills.flatMap((s) => {
    const state = evolutionState(build, s.id);
    if (!state?.ready) return [];
    const choice: Choice = { type: 'evolve', id: state.into, from: s.id, level: 1 };
    return build.banished.has(choiceKey(choice)) ? [] : [choice];
  });
}

/** What a re-draft's build looks at: the build's slots and what fills them. */
type RedraftView = Pick<Build, 'kit' | 'level' | 'skills' | 'passives' | 'trees' | 'slots' | 'banished'>;

/** The build as it would stand with `choice` taken at `levels` levels (applyRedraft), for redraftChoices to weigh. */
function redraftShadow(build: Build, choice: Choice, levels: number): RedraftView {
  const view: RedraftView = { kit: build.kit, level: build.level, skills: build.skills.map((s) => ({ ...s })), passives: { ...build.passives }, trees: [...build.trees] as Build['trees'], slots: build.slots, banished: build.banished };
  const to = 'level' in choice ? choice.level + levels - 1 : 0;
  if (choice.type === 'skill') {
    const held = view.skills.find((s) => s.id === choice.id);
    if (held) held.level = to;
    else view.skills.push({ id: choice.id, level: to, cooldown: 0 });
  } else if (choice.type === 'respec') {
    const slot = view.skills.find((s) => s.id === choice.replaces);
    if (slot) Object.assign(slot, { id: choice.id, level: to, banked: choice.banked });
  } else if (choice.type === 'passive') view.passives[choice.id] = to;
  else if (choice.type === 'mastery') {
    delete view.passives[choice.replaces];
    view.passives[choice.id] = to;
  } else if (choice.type === 'tree') view.trees[choice.tree - 1] = to;
  return view;
}

/**
 * The most picks `build` could still take (HOR-1335): each held base skill up to its max as her level allows (an
 * evolution is at its one level, its base's picks with it), each held passive likewise, a tree's +1s while she holds a
 * skill or passive on it (heldOnTree), and her free slots each filled with the open skill or passive that holds the most, a tree she holds
 * nothing on coming with a free skill slot. An evolution never adds room: it keeps its base's 8 picks.
 */
export function redraftRoom(build: RedraftView): number {
  const cap = (id: SkillId | PassiveId, max: number) => Math.max(0, Math.min(max, build.level - requiredLevel(build, id) + 1));
  let room = 0;
  for (const s of build.skills) if (!SKILLS[s.id].evolved) room += Math.max(0, cap(s.id, SKILLS[s.id].maxLevel) - s.level);
  for (const [id, level] of Object.entries(build.passives) as [PassiveId, number][]) room += Math.max(0, cap(id, PASSIVES[id].maxLevel) - level);
  const heldTrees = new Set(([1, 2, 3] as SkillPage[]).filter((page) => heldOnTree(build, page)));
  const { freeSkills, newSkills, freePassives, newPassives } = openSlots(build);
  room += best(newSkills.map((id) => cap(id, SKILLS[id].maxLevel)), freeSkills);
  const newTrees = new Set(newSkills.map((id) => SKILLS[id].tree).filter((tree) => !heldTrees.has(tree)));
  for (const [i, picks] of build.trees.entries()) if (heldTrees.has((i + 1) as SkillPage)) room += MAX_TREE_PICKS - picks;
  room += best([...newTrees].map((tree) => MAX_TREE_PICKS - build.trees[tree - 1]), freeSkills);
  return room + best(newPassives.map((id) => cap(id, PASSIVES[id].maxLevel)), freePassives);
}

/**
 * A re-draft build's free skill and passive slots, and the skills and passives she could take into them: open at her
 * level, not banished, a skill she doesn't hold (or a base beside its evolution, unless that carries what it does).
 */
function openSlots(build: RedraftView) {
  const open = (key: string, id: SkillId | PassiveId) => !build.banished.has(key) && requiredLevel(build, id) <= build.level;
  const learns = (id: SkillId) => !build.skills.some((s) => s.id === id) && (!build.skills.some((s) => evolvesInto(id, s.id)) || !SKILLS[id].evolution?.keeps);
  return {
    freeSkills: Math.max(0, skillSlots(build) - build.skills.length),
    newSkills: baseSkills(build.kit).filter((id) => learns(id) && open(`skill:${id}`, id)),
    freePassives: Math.max(0, passiveSlots(build) - Object.keys(build.passives).length),
    newPassives: [...SHARED_PASSIVE_IDS, ...classPassives(build.kit)].filter((id) => !build.passives[id] && open(`passive:${id}`, id)),
  };
}

/**
 * The free slots a re-draft can still fill (HOR-2302): each free skill or passive slot with something open to take it.
 * A pick each, so the cards keep that many back (cardLevels): she leaves Akara with every slot full, as her kept
 * hero was, not with her picks maxed into fewer (a kept level-90 Amazon's 96 picks took 10 and 10 slots into 8 and 7).
 */
export function fillableSlots(build: RedraftView): number {
  const { freeSkills, newSkills, freePassives, newPassives } = openSlots(build);
  // A base ready to evolve, learned again once its evolution is taken (HOR-1073): the Paladin's 10 skill slots are his 9
  // bases and one of them again beside its evolution, as his kept hero's were.
  const again = build.skills.filter((s) => {
    const def = SKILLS[s.id];
    return def.evolution && !def.evolution.keeps && evolutionState(build as Build, s.id)?.ready && !build.banished.has(`skill:${s.id}`);
  }).length;
  return Math.min(freeSkills, newSkills.length + again) + Math.min(freePassives, newPassives.length);
}

/** The sum of the `n` biggest of `values`. */
function best(values: number[], n: number) {
  return values.sort((a, b) => b - a).slice(0, n).reduce((sum, v) => sum + v, 0);
}

/**
 * How many levels a re-draft card of `choice` carries (HOR-2066): to its max, as far as the hero's level allows, and no
 * more than the `owed` picks left past one for each free slot she could still fill once it's taken (fillableSlots,
 * HOR-2302). Kept heroes owe some 60-100 picks for 110-140 of room, so the draft is which skills and passives to take,
 * one a screen, not how much of each: a skill here is worth its max (an evolution waits on it), and there are no
 * 1-point prerequisites. Cards of 3 or 4 levels took 22-30 screens of the same picks again. To max with nothing kept
 * back (HOR-2066) left the slots her picks couldn't max empty: a level-90 Terror hero's 10 and 10 came back 8 and 7.
 */
function cardLevels(build: Build, choice: Choice, owed: number) {
  const spare = Math.max(1, owed - fillableSlots(redraftShadow(build, choice, 1)));
  const top = (cap: number, from: number) => Math.max(1, Math.min(spare, cap - from + 1));
  if (choice.type === 'skill') return top(levelCap(build, choice.id, SKILLS[choice.id].maxLevel), choice.level);
  if (choice.type === 'passive') return top(levelCap(build, choice.id, PASSIVES[choice.id].maxLevel), choice.level);
  if (choice.type === 'tree') return top(MAX_TREE_PICKS, choice.level);
  return 1;
}

/**
 * A re-draft card taken (HOR-1127): its first level as a level-up's pick (applyChoice), then each further one it
 * carries, and the picks it placed. Nothing evolves on its own (HOR-2066): a base it maxes with its catalyst held is
 * ready to evolve, and the next hand offers its evolution as a card of its own (redraftEvolutions, HOR-2302), one step
 * a card, which the player takes or passes over. Evolving here unasked handed players Fist of the Heavens and Fend they
 * never picked, and could take a base through two steps at once (Cold Arrow to Freezing Arrow). What it placed is what
 * the build holds more (heldPicks), not the card's levels (HOR-1335): a respec card moves a skill's levels and places
 * none (less, if the new skill's max is lower: those go back to place), and an evolve card none, so the picks held and
 * still owed always add up to what the reset gave back, never fewer and never more.
 */
export function applyRedraft(build: Build, world: World, choice: Choice, levels: number): { placed: number } {
  const before = heldPicks(build.kit, build);
  applyChoice(build, world, choice);
  for (let taken = 1; taken < levels; taken++) {
    const next = nextLevelOf(build, choice);
    if (!next) break;
    applyChoice(build, world, next);
  }
  return { placed: heldPicks(build.kit, build) - before };
}

/** The next level of what `choice` just took, if the build can take it (its max, the hero's level). */
function nextLevelOf(build: Build, choice: Choice): Choice | null {
  if (choice.type === 'skill' || choice.type === 'respec') {
    const s = build.skills.find((s) => s.id === choice.id);
    return s && s.level < levelCap(build, s.id, SKILLS[s.id].maxLevel) ? { type: 'skill', id: s.id, level: s.level + 1 } : null;
  }
  if (choice.type === 'passive') {
    const level = build.passives[choice.id] ?? 0;
    return level < levelCap(build, choice.id, PASSIVES[choice.id].maxLevel) ? { type: 'passive', id: choice.id, level: level + 1, evolves: choice.evolves } : null;
  }
  if (choice.type === 'tree') {
    const level = build.trees[choice.tree - 1];
    return level < MAX_TREE_PICKS ? { ...choice, level: level + 1 } : null;
  }
  return null;
}

/** A re-draft card's view (HOR-1127): the level-up card's, its subtitle the levels it carries ("Level 0 to 3"). */
export function describeRedraft(choice: Choice, levels: number, build: Build, player?: Player): ChoiceView {
  const view = describeChoice(choice, build, player);
  if (levels <= 1) return view;
  if (choice.type === 'skill' || choice.type === 'passive') {
    const max = choice.type === 'skill' ? SKILLS[choice.id].maxLevel : PASSIVES[choice.id].maxLevel;
    const to = choice.level + levels - 1;
    const step = `Level ${choice.level - 1} to ${to}${to >= max ? ' (max)' : ''}`;
    // What it does and its evolution line as the card leaves it, at `to` (HOR-2066): a card to Charge's max read
    // level 1's damage and "max 1/8".
    const top = describeChoice({ ...choice, level: to }, build, player);
    const next: ChoiceView = { ...view, text: top.text, evolution: top.evolution, subtitle: step, brief: `+${levels}` };
    // The evolution's badge metadata follows the card at `to`, as its evolution line does (HOR-2066).
    delete next.readyToEvolve;
    delete next.evolutionInto;
    if (top.readyToEvolve) next.readyToEvolve = true;
    if (top.evolutionInto) next.evolutionInto = top.evolutionInto;
    if (top.catalystForHeld) next.catalystForHeld = top.catalystForHeld;
    else delete next.catalystForHeld;
    return next;
  }
  if (choice.type === 'tree') return { ...view, title: `+${levels} to ${choice.name}`, subtitle: `${choice.level + levels - 1} of ${MAX_TREE_PICKS}` };
  return view;
}
