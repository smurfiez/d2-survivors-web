// The archetype power ladder (HOR-1156, HOR-1155): each class's D2 endgame builds at five stages of a run, each with
// the stage's level, slots, attribute points and gear, cast as the game casts them in a Node arena (tests/classArena.ts:
// a horde that walks in and dies, of the stage's life and D2's resistances there, and the act boss). No bot, no noise:
// every number comes from the game's own skills, gear and monsters, and the same inputs give the same report.
//
// Run it: `npm run balance:ladder` (the archetypes), `npm run balance:ladder -- skills` (every damage skill alone) or
// `npm run balance:ladder -- mercs` (the merc column: each archetype with a Rogue Scout beside her, HOR-1680), or
// `npm run balance:ladder -- mods` (every skill modifier against its skill without one, HOR-2581).
// It writes docs/balance/ladder.md (skill-ladder.md, merc-ladder.md) and tools/harness/reports/ladder/<mode>.json. The guard (tests/ladder.test.ts) plays
// a small subset of it on every `npx vitest run`.
//
// Assumptions, each from the game:
//  - Stages: the hero's level and the monsters' life a monster are the medians of the harness's god-mode continued runs
//    and Terror runs (tools/harness/reports, perMinute's level and arrivedLife / arrived): Normal Act V level 50 and
//    2,100 life; Nightmare (all five acts) 74 and 25,000; Hell 86 and 85,000; Terror 1 90 and 80,000; Terror 4 91 and
//    85,000. Normal Act V plays Act V's roster; the others all five acts' (D2's resistances on the difficulty).
//  - Slots: Normal's 6 skills and 6 passives, 8 and 8 on Nightmare, 10 and 10 from Hell (upgrades.ts difficultySlots).
//    By Normal Act V the harness's builds hold their top evolutions (its checkpoints), so every stage holds them; a
//    build lists its skills and passives in the order it wants them, and a stage takes as many as it has slots for.
//  - Attribute points: D2's 5 a level, three to the build's stat for one to Vitality (as AUTO STATS spends them,
//    upgrades.ts autoAssign); and every tree's +3 (MAX_TREE_PICKS), which the harness's heroes all hold by Act V.
//  - Gear: the same +all skills for every class (Normal +4, Nightmare +5, Hell +7, Terror +9: Tarnhelm, Eye of Etlich,
//    the Stone of Jordan, Skin of the Vipermagi or Silks of the Victor; then Harlequin Crest, Mara's Kaleidoscope,
//    Arkaine's Valor, a second Stone, Arachnid Mesh), plus each build's D2 weapon (and shield or second weapon) among
//    the uniques that drop by then (uniqueitems.txt lvl up to 45 on Normal, 65 on Nightmare), rolled at item level 99.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { kitFor, type PassiveId, type SkillId } from '../../src/game/classes/index.ts';
import type { ClassName } from '../../src/game/classes/kit.ts';
import { SKILLS, type Learned } from '../../src/game/skills.ts';
import type { EquipSlot } from '../../src/game/items.ts';
import { MAX_TREE_PICKS } from '../../src/game/upgrades.ts';
import { BOSS_LIVES, gearOf, heroOf, historyOf, mercEndgame, terror, type Difficulty } from '../../tests/classArena.ts';
import { strikeStats } from '../../src/game/strikes.ts';
import type { HordeOptions, Probe } from '../../tests/hordeArena.ts';
import { mercSpecName, TEMPLATE, type MercSpec } from '../../src/game/hire.ts';
import { SKILL_MODS, type ModLean } from '../../src/game/skillMods.ts';
import { tierRun } from '../../src/game/terror.ts';
import { warlockInstalled } from '../../src/game/classes/warlockInstalled.ts';

export type StageId = 'normal5' | 'nightmare' | 'hell' | 'terror1' | 'terror4' | 'terror30' | 'terror60' | 'terror300' | 'terror700';

export interface Stage {
  id: StageId;
  name: string;
  difficulty: Difficulty;
  level: number;
  /** A horde monster's life. */
  life: number;
  /** The acts (0-4) whose rosters and bosses it plays, each alike. */
  acts: number[];
  slots: number;
  /** The highest uniqueitems.txt lvl among its drops. */
  uniques: number;
  /** The accessories every build wears there. */
  tier: 'normal' | 'nightmare' | 'hell' | 'terror';
  /** D2's /players in its monsters' life (difficulty.ts playersAt): a fresh Normal act's ramp to 4 halfway, else 8. */
  players: number;
  /**
   * A Terror tier's run in the arena (World.terror), so its skills' damage shares apply. Unset on the ladder's own stages; the balance check sets it (tests/checkArenaRun.test.ts, HOR-2673).
   */
  terrorTier?: number;
}

/**
 * The horde's size: about the game's field within the arena's 320 px (perMinute's enemies, ~100 in a Terror view of
 * 800×600, is ~60 within 320 px of the hero). At 30 most builds' kills were the monsters' walk in, not their damage.
 */
export const HORDE_COUNT = 60;

export const STAGES: Stage[] = [
  { id: 'normal5', name: 'Normal Act V', difficulty: 'normal', level: 50, life: 2_100, acts: [4], slots: 6, uniques: 45, tier: 'normal', players: 2.5 },
  { id: 'nightmare', name: 'Nightmare', difficulty: 'nightmare', level: 74, life: 25_000, acts: [0, 1, 2, 3, 4], slots: 8, uniques: 65, tier: 'nightmare', players: 8 },
  { id: 'hell', name: 'Hell', difficulty: 'hell', level: 86, life: 85_000, acts: [0, 1, 2, 3, 4], slots: 10, uniques: 99, tier: 'hell', players: 8 },
  { id: 'terror1', name: 'Terror 1', difficulty: 'hell', level: 90, life: 80_000, acts: [0, 1, 2, 3, 4], slots: 10, uniques: 99, tier: 'terror', players: 8 },
  { id: 'terror4', name: 'Terror 4', difficulty: 'hell', level: 91, life: 85_000, acts: [0, 1, 2, 3, 4], slots: 10, uniques: 99, tier: 'terror', players: 8 },
  // Deeper tiers as tier runs (HOR-5249), played only when named (`--stages terror30,terror60`): Terror 4's horde life
  // at the tier's monster level by monlvl.txt's Hell L-HP (terror.ts tierLevel, tierScale: 115 and 145 over 89).
  { id: 'terror30', name: 'Terror 30', difficulty: 'hell', level: 97, life: 123_000, acts: [0, 1, 2, 3, 4], slots: 10, uniques: 99, tier: 'terror', players: 8, terrorTier: 30 },
  { id: 'terror60', name: 'Terror 60', difficulty: 'hell', level: 99, life: 167_000, acts: [0, 1, 2, 3, 4], slots: 10, uniques: 99, tier: 'terror', players: 8, terrorTier: 60 },
  // Deep in Terror, where the live boards' heroes are (HOR-8680, the mercenaries' roles): the same law past monlvl.txt's
  // 99, which climbs on in a line (monlvl.ts monLvl), 521k and 1.11M a monster. The ladder's kit is far below those
  // heroes', so read what a merc adds to a build there, not the build's own pace.
  { id: 'terror300', name: 'Terror 300', difficulty: 'hell', level: 99, life: 521_000, acts: [0, 1, 2, 3, 4], slots: 10, uniques: 99, tier: 'terror', players: 8, terrorTier: 300 },
  { id: 'terror700', name: 'Terror 700', difficulty: 'hell', level: 99, life: 1_109_000, acts: [0, 1, 2, 3, 4], slots: 10, uniques: 99, tier: 'terror', players: 8, terrorTier: 700 },
];

type Gear = Partial<Record<EquipSlot, [string, string]>>;

/** The accessories every build wears at a tier, alike for every class: only +all skills differ between tiers. */
export const ACCESSORIES: Record<Stage['tier'], { caster: Gear; fighter: Gear }> = (() => {
  const normal: Gear = { head: ['Tarnhelm', 'Skull Cap'], amulet: ['The Eye of Etlich', 'Amulet'], ring1: ['The Stone of Jordan', 'Ring'] };
  const nightmare: Gear = { ...normal, ring2: ['The Stone of Jordan', 'Ring'] };
  const hell: Gear = { head: ['Harlequin Crest', 'Shako'], amulet: ["Mara's Kaleidoscope", 'Amulet'], ring1: ['The Stone of Jordan', 'Ring'], body: ["Arkaine's Valor", 'Balrog Skin'] };
  const terror: Gear = { ...hell, ring2: ['The Stone of Jordan', 'Ring'], belt: ['Arachnid Mesh', 'Spiderweb Sash'] };
  const body = (caster: boolean): Gear => ({ body: caster ? ['Skin of the Vipermagi', 'Serpentskin Armor'] : ['Silks of the Victor', 'Ancient Armor'] });
  return {
    normal: { caster: { ...normal, ...body(true) }, fighter: { ...normal, ...body(false) } },
    nightmare: { caster: { ...nightmare, ...body(true) }, fighter: { ...nightmare, ...body(false) } },
    hell: { caster: hell, fighter: hell },
    terror: { caster: terror, fighter: terror },
  };
})();

export interface Archetype {
  cls: ClassName;
  id: string;
  /** As D2 players call it. */
  name: string;
  /** Why it's one D2 players play. */
  why: string;
  /** Skills it holds, in the order it wants them: an evolution at 1, a base at 8 (one an evolution left comes back, HOR-1073). */
  skills: SkillId[];
  passives: PassiveId[];
  /** Where its points go, three for one to Vitality. */
  stat: 'strength' | 'dexterity' | 'energy';
  /** Casts its damage (no weapon): it wears the caster's accessories. */
  caster: boolean;
  /** Its weapon (and shield or second weapon) by tier, its D2 one among those that drop by then. */
  weapons: Record<Stage['tier'], Gear>;
  /**
   * The skills the skill and modifier ladders measure on this build, before the first of its class that holds one (the
   * Warlock's, HOR-4429: each tree's on its own build, so his fire isn't cast on the Demon summoner's Strength).
   */
  home?: SkillId[];
}

/** The archetype the skill and modifier ladders cast `id` on: its home, else the first of `cls` that holds it, else `first`. */
const castOn = (cls: ClassName, id: SkillId, first: Archetype) =>
  ARCHETYPES.find((x) => x.cls === cls && x.home?.includes(id)) ?? ARCHETYPES.find((x) => x.cls === cls && x.skills.includes(id)) ?? first;

const by = (normal: Gear, nightmare: Gear, hell: Gear, terror: Gear = hell) => ({ normal, nightmare, hell, terror });

export const ARCHETYPES: Archetype[] = ([
  {
    cls: 'amazon',
    id: 'javazon',
    name: 'Javazon',
    why: "Lightning Fury and Charged Strike, D2's most played Amazon",
    skills: ['lightningFury', 'lightningStrike', 'plagueJavelin', 'valkyrie', 'lightningBolt', 'chargedStrike', 'powerStrike', 'poisonJavelin', 'impale', 'jab'],
    passives: ['penetrate', 'innerSight', 'criticalStrike', 'avoid', 'dodge', 'evade', 'pierce', 'vitality', 'fcr', 'frw'],
    stat: 'dexterity',
    caster: false,
    weapons: by({ weapon: ['The Impaler', 'War Spear'] }, { weapon: ["Titan's Revenge", 'Ceremonial Javelin'] }, { weapon: ['Thunderstroke', 'Matriarchal Javelin'] }),
  },
  {
    cls: 'amazon',
    id: 'bowazon',
    name: 'Strafe Bowazon',
    why: 'Multiple Shot and Strafe with Guided Arrow, the bow Amazon',
    skills: ['strafe', 'seekerArrow', 'freezingArrow', 'multipleShot', 'guidedArrow', 'valkyrie', 'iceArrow', 'coldArrow', 'magicArrow', 'fireArrow'],
    passives: ['criticalStrike', 'pierce', 'penetrate', 'dodge', 'slowMissiles', 'avoid', 'evade', 'vitality', 'fcr', 'frw'],
    stat: 'dexterity',
    caster: false,
    weapons: by({ weapon: ['Kuko Shakaku', 'Cedar Bow'] }, { weapon: ["Lycander's Aim", 'Ceremonial Bow'] }, { weapon: ['Windforce', 'Hydra Bow'] }),
  },
  {
    cls: 'sorceress',
    id: 'blizzard',
    name: 'Blizzard',
    why: "Blizzard and Frozen Orb, D2's Hell farming Sorceress, with Meteor for what's cold immune (D2's Blizzballer)",
    skills: ['blizzard', 'frozenOrb', 'glacialSpike', 'iceBlast', 'frostNova', 'staticField', 'meteor', 'fireBall', 'fireWall', 'iceBolt'],
    passives: ['coldMastery', 'fcr', 'warmth', 'energyShield', 'replenish', 'fireMastery', 'vitality', 'enchant', 'frw', 'telekinesis'],
    stat: 'energy',
    caster: true,
    weapons: by({ weapon: ['Chromatic Ire', 'Cedar Staff'] }, { weapon: ['The Oculus', 'Swirling Crystal'], shield: ['Lidless Wall', 'Grim Shield'] }, { weapon: ["Death's Fathom", 'Dimensional Shard'], shield: ['Lidless Wall', 'Grim Shield'] }),
  },
  {
    cls: 'sorceress',
    id: 'lightning',
    name: 'Lightning',
    why: 'Chain Lightning, Lightning and Nova with Static Field, Frozen Orb for what resists lightning',
    skills: ['chainLightning', 'thunderStorm', 'lightning', 'staticField', 'chargedBolt', 'nova', 'frozenOrb', 'blizzard', 'glacialSpike', 'iceBlast'],
    passives: ['lightningMastery', 'energyShield', 'fcr', 'warmth', 'replenish', 'coldMastery', 'vitality', 'frw', 'enchant', 'telekinesis'],
    stat: 'energy',
    caster: true,
    weapons: by({ weapon: ['Chromatic Ire', 'Cedar Staff'] }, { weapon: ['The Oculus', 'Swirling Crystal'], shield: ['Lidless Wall', 'Grim Shield'] }, { weapon: ["Eschuta's Temper", 'Eldritch Orb'], shield: ['Lidless Wall', 'Grim Shield'] }),
  },
  {
    cls: 'sorceress',
    id: 'meteor',
    name: 'Meteor',
    why: 'Meteor, Fire Ball and Fire Wall, the fire Sorceress, with Chain Lightning for what is fire immune',
    skills: ['meteor', 'fireBall', 'fireWall', 'hydra', 'fireBolt', 'staticField', 'chainLightning', 'lightning', 'chargedBolt', 'inferno'],
    passives: ['fireMastery', 'warmth', 'enchant', 'fcr', 'energyShield', 'lightningMastery', 'replenish', 'vitality', 'frw', 'telekinesis'],
    stat: 'energy',
    caster: true,
    weapons: by({ weapon: ['Chromatic Ire', 'Cedar Staff'] }, { weapon: ['The Oculus', 'Swirling Crystal'], shield: ['Lidless Wall', 'Grim Shield'] }, { weapon: ["Eschuta's Temper", 'Eldritch Orb'], shield: ['Lidless Wall', 'Grim Shield'] }),
  },
  {
    cls: 'paladin',
    id: 'hammerdin',
    name: 'Hammerdin',
    why: "Blessed Hammer with Concentration, Vigor and Blessed Aim: D2's most played Paladin",
    skills: ['hammerOfZakarum', 'blessedHammer', 'exile', 'fistOfTheHeavens', 'holyBolt', 'holyCharge', 'charge', 'zeal', 'smite', 'vengeance'],
    passives: ['concentration', 'vigor', 'blessedAim', 'defiance', 'meditation', 'salvation', 'prayer', 'vitality', 'fcr', 'frw'],
    stat: 'energy',
    caster: true,
    weapons: by({ weapon: ['Rusthandle', 'Grand Scepter'], shield: ['Steelclash', 'Kite Shield'] }, { weapon: ['Hand of Blessed Light', 'Divine Scepter'], shield: ['Herald of Zakarum', 'Gilded Shield'] }, { weapon: ["Heaven's Light", 'Mighty Scepter'], shield: ['Herald of Zakarum', 'Gilded Shield'] }),
  },
  {
    cls: 'paladin',
    id: 'zealot',
    name: 'Zealot',
    why: 'Zeal with Fanaticism and Might, the melee Paladin',
    skills: ['fanaticZeal', 'zeal', 'holyCharge', 'charge', 'sacrifice', 'smite', 'exile', 'vengeance', 'blessedHammer', 'holyBolt'],
    passives: ['fanaticism', 'might', 'blessedAim', 'concentration', 'vigor', 'conviction', 'defiance', 'salvation', 'vitality', 'frw'],
    stat: 'strength',
    caster: false,
    weapons: by({ weapon: ['Coldsteel Eye', 'Cutlass'], shield: ['Steelclash', 'Kite Shield'] }, { weapon: ['The Atlantean', 'Ancient Sword'], shield: ['Herald of Zakarum', 'Gilded Shield'] }, { weapon: ['Azurewrath', 'Phase Blade'], shield: ['Herald of Zakarum', 'Gilded Shield'] }),
  },
  {
    cls: 'paladin',
    id: 'smiter',
    name: 'Smiter',
    why: 'Smite with Fanaticism, the Paladin who kills bosses: Alma Negra, its evolution (HOR-2290)',
    skills: ['almaNegra', 'smite', 'exile', 'fanaticZeal', 'zeal', 'holyCharge', 'charge', 'bloodrise', 'blessedHammer', 'vengeance'],
    passives: ['fanaticism', 'might', 'blessedAim', 'defiance', 'concentration', 'vigor', 'salvation', 'conviction', 'vitality', 'frw'],
    stat: 'strength',
    caster: false,
    weapons: by({ weapon: ['Coldsteel Eye', 'Cutlass'], shield: ['Steelclash', 'Kite Shield'] }, { weapon: ['The Atlantean', 'Ancient Sword'], shield: ['Herald of Zakarum', 'Gilded Shield'] }, { weapon: ['Azurewrath', 'Phase Blade'], shield: ['Herald of Zakarum', 'Gilded Shield'] }),
  },
  {
    cls: 'paladin',
    id: 'avenger',
    name: 'Avenger',
    why: "Vengeance under Conviction, D2's elemental melee Paladin: Rusthandle, its evolution (HOR-2288)",
    skills: ['rusthandle', 'vengeance', 'fanaticZeal', 'zeal', 'holyCharge', 'charge', 'exile', 'almaNegra', 'smite', 'bloodrise'],
    passives: ['conviction', 'salvation', 'resistFire', 'resistCold', 'resistLightning', 'might', 'vigor', 'defiance', 'vitality', 'frw'],
    stat: 'strength',
    caster: false,
    weapons: by({ weapon: ['Coldsteel Eye', 'Cutlass'], shield: ['Steelclash', 'Kite Shield'] }, { weapon: ['The Atlantean', 'Ancient Sword'], shield: ['Herald of Zakarum', 'Gilded Shield'] }, { weapon: ['Azurewrath', 'Phase Blade'], shield: ['Herald of Zakarum', 'Gilded Shield'] }),
  },
  {
    cls: 'paladin',
    id: 'auradin',
    name: 'Auradin',
    why: 'Zeal with Holy Shock, Holy Fire and Conviction: the elemental auras on his blows (HOR-1138)',
    skills: ['fanaticZeal', 'zeal', 'holyCharge', 'charge', 'sacrifice', 'smite', 'exile', 'vengeance', 'blessedHammer', 'holyBolt'],
    passives: ['holyShock', 'conviction', 'holyFire', 'resistLightning', 'salvation', 'holyFreeze', 'resistFire', 'vigor', 'vitality', 'frw'],
    stat: 'strength',
    caster: false,
    weapons: by({ weapon: ['Coldsteel Eye', 'Cutlass'], shield: ['Steelclash', 'Kite Shield'] }, { weapon: ['The Atlantean', 'Ancient Sword'], shield: ['Herald of Zakarum', 'Gilded Shield'] }, { weapon: ['Azurewrath', 'Phase Blade'], shield: ['Herald of Zakarum', 'Gilded Shield'] }),
  },
  {
    cls: 'assassin',
    id: 'trapsin',
    name: 'Trapsin',
    why: "Lightning Sentry and Death Sentry with Wake of Fire, D2's most played Assassin",
    skills: ['deathSentry', 'lightningSentry', 'infernoSentry', 'wakeOfFireSentry', 'chargedBoltSentry', 'shockField', 'fireTrauma', 'shadowMaster', 'mindBlast', 'cloakOfShadows'],
    passives: ['fcr', 'fade', 'quickness', 'vitality', 'weaponBlock', 'replenish', 'frw', 'venom', 'clawMastery', 'telekinesis'],
    stat: 'energy',
    caster: true,
    weapons: by({ weapon: ['The Jade Tan Do', 'Kris'] }, { weapon: ["Bartuc's Cut-Throat", 'Greater Talons'] }, { weapon: ["Bartuc's Cut-Throat", 'Greater Talons'] }),
  },
  {
    cls: 'assassin',
    id: 'martial',
    name: 'Martial Arts',
    why: 'Dragon Talon kicks and Tiger Strike, the claw Assassin',
    skills: ['dragonFlight', 'dragonTail', 'dragonClaw', 'royalStrike', 'bladesOfIce', 'dragonTalon', 'tigerStrike', 'clawsOfThunder', 'fistsOfFire', 'cobraStrike'],
    passives: ['clawMastery', 'venom', 'quickness', 'weaponBlock', 'frw', 'fade', 'vitality', 'replenish', 'fcr', 'telekinesis'],
    stat: 'strength',
    caster: false,
    weapons: by({ weapon: ['The Jade Tan Do', 'Kris'] }, { weapon: ["Bartuc's Cut-Throat", 'Greater Talons'] }, { weapon: ["Firelizard's Talons", 'Feral Claws'] }),
  },
  {
    cls: 'assassin',
    id: 'bladefury',
    name: 'Blade Fury',
    why: 'Blade Sentinel → Blade Fury → Blade Shield, the blade Assassin',
    skills: ['bladeShield', 'bladeFury', 'bladeSentinel', 'shadowMaster', 'deathSentry', 'lightningSentry', 'chargedBoltSentry', 'shockField', 'mindBlast', 'cloakOfShadows'],
    passives: ['quickness', 'clawMastery', 'vitality', 'fade', 'weaponBlock', 'fcr', 'replenish', 'frw', 'venom', 'telekinesis'],
    stat: 'strength',
    caster: false,
    weapons: by({ weapon: ['The Jade Tan Do', 'Kris'] }, { weapon: ["Bartuc's Cut-Throat", 'Greater Talons'] }, { weapon: ["Firelizard's Talons", 'Feral Claws'] }),
  },
  {
    cls: 'barbarian',
    id: 'whirlwind',
    name: 'Whirlwind',
    why: "Whirlwind with Sword Mastery and Battle Orders, D2's most played Barbarian",
    // Taunt, not War Cry (HOR-1191): Battle Cry's prerequisite, as D2's Whirlwind Barbarian takes it; War Cry is the
    // warcry Barbarian's, and its stun held the pack out of his reach.
    skills: ['whirlwind', 'frenzy', 'berserk', 'battleCommand', 'doubleSwing', 'concentrate', 'bash', 'battleCry', 'taunt', 'leapAttack'],
    passives: ['swordMastery', 'increasedSpeed', 'ironSkin', 'naturalResistance', 'vitality', 'increasedStamina', 'frw', 'replenish', 'telekinesis', 'fcr'],
    stat: 'strength',
    caster: false,
    // From Hell, The Grandfather (HOR-1194): D2's Whirlwind sword of the unique era, two-handed, held in one hand. It
    // was Frostwind, one-handed and alone, whose freeze held the pack in place around him.
    weapons: by({ weapon: ['The Patriarch', 'Great Sword'] }, { weapon: ['The Vile Husk', 'Tusk Sword'] }, { weapon: ['The Grandfather', 'Colossus Blade'] }),
  },
  {
    cls: 'barbarian',
    id: 'frenzy',
    name: 'Frenzy',
    why: 'Frenzy with two axes and Berserk, the dual-wielding Barbarian',
    // Taunt, not War Cry (HOR-1191): one of D2's two synergies of Frenzy (skills.txt calc1), with Double Swing.
    skills: ['frenzy', 'berserk', 'doubleSwing', 'concentrate', 'bash', 'battleCommand', 'whirlwind', 'battleCry', 'taunt', 'leapAttack'],
    passives: ['axeMastery', 'increasedSpeed', 'ironSkin', 'naturalResistance', 'vitality', 'increasedStamina', 'frw', 'replenish', 'telekinesis', 'fcr'],
    stat: 'strength',
    caster: false,
    weapons: by({ weapon: ['Rakescar', 'War Axe'], shield: ['Coldkill', 'Hatchet'] }, { weapon: ["Butcher's Pupil", 'Cleaver'], shield: ["Warlord's Trust", 'Military Axe'] }, { weapon: ['Death Cleaver', 'Berserker Axe'], shield: ['Ethereal Edge', 'Silver-edged Axe'] }),
  },
  {
    cls: 'barbarian',
    id: 'throw',
    name: 'Throw',
    // HOR-4794: the live boards' Barbarian on 30 Oct, nearly every run past tier 50; its ten skills as they hold them.
    why: 'Double Throw and Lacerator beside Frenzy, with Battle Cry, Taunt and Grim Ward: the boards\' most played Barbarian',
    skills: ['whirlingAxes', 'doubleThrow', 'frenzy', 'doubleSwing', 'berserk', 'concentrate', 'battleCommand', 'battleCry', 'taunt', 'grimWard'],
    passives: ['throwingMastery', 'increasedSpeed', 'vitality', 'ironSkin', 'naturalResistance', 'increasedStamina', 'findItem', 'axeMastery', 'fcr', 'swordMastery'],
    stat: 'strength',
    caster: false,
    // An axe in each hand to throw, the Frenzy build's.
    weapons: by({ weapon: ['Rakescar', 'War Axe'], shield: ['Coldkill', 'Hatchet'] }, { weapon: ["Butcher's Pupil", 'Cleaver'], shield: ["Warlord's Trust", 'Military Axe'] }, { weapon: ['Death Cleaver', 'Berserker Axe'], shield: ['Ethereal Edge', 'Silver-edged Axe'] }),
  },
  {
    cls: 'druid',
    id: 'wind',
    name: 'Wind',
    why: "Tornado and Hurricane, D2's elemental Druid",
    skills: ['hurricane', 'tornado', 'twister', 'arcticBlast', 'armageddon', 'volcano', 'moltenBoulder', 'firestorm', 'eruption', 'heartOfWolverine'],
    passives: ['cycloneArmor', 'frw', 'spiritKeeper', 'fcr', 'vitality', 'replenish', 'fireClaws', 'telekinesis', 'ravenlore', 'hunger'],
    stat: 'energy',
    caster: true,
    weapons: by({ weapon: ['Dark Clan Crusher', 'Cudgel'] }, { weapon: ['Islestrike', 'Twin Axe'] }, { weapon: ['Earth Shifter', 'Thunder Maul'] }),
  },
  {
    cls: 'druid',
    id: 'fire',
    name: 'Fire Druid',
    why: 'Armageddon, Volcano and Molten Boulder, the fire Druid',
    skills: ['armageddon', 'volcano', 'moltenBoulder', 'eruption', 'firestorm', 'arcticBlast', 'hurricane', 'tornado', 'twister', 'heartOfWolverine'],
    passives: ['fireClaws', 'cycloneArmor', 'fcr', 'spiritKeeper', 'vitality', 'replenish', 'frw', 'telekinesis', 'ravenlore', 'hunger'],
    stat: 'energy',
    caster: true,
    weapons: by({ weapon: ['Dark Clan Crusher', 'Cudgel'] }, { weapon: ['Islestrike', 'Twin Axe'] }, { weapon: ['Earth Shifter', 'Thunder Maul'] }),
  },
  {
    cls: 'druid',
    id: 'fury',
    name: 'Fury Werewolf',
    why: 'Werewolf with Fury, Feral Rage and Lycanthropy, the shapeshifter',
    skills: ['fury', 'summonGrizzly', 'heartOfWolverine', 'maul', 'summonFenris', 'summonSpiritWolf', 'raven', 'plaguePoppy', 'cycleOfLife', 'vines'],
    passives: ['feralRage', 'shapeShifting', 'rabies', 'hunger', 'vitality', 'frw', 'ravenlore', 'spiritKeeper', 'replenish', 'fcr'],
    stat: 'strength',
    caster: false,
    weapons: by({ weapon: ['Dark Clan Crusher', 'Cudgel'] }, { weapon: ['Islestrike', 'Twin Axe'] }, { weapon: ["Nord's Tenderizer", 'Truncheon'] }),
  },
  {
    cls: 'druid',
    id: 'druidSummoner',
    name: 'Druid Summoner',
    why: 'Summon Grizzly, the wolves and ravens, Spirit of Barbs and the vines (HOR-2253, HOR-2273)',
    skills: ['summonGrizzly', 'spiritOfBarbs', 'summonFenris', 'summonSpiritWolf', 'raven', 'vines', 'cycleOfLife', 'plaguePoppy', 'firestorm', 'arcticBlast'],
    passives: ['ravenlore', 'spiritKeeper', 'vitality', 'frw', 'fcr', 'replenish', 'cycloneArmor', 'hunger', 'telekinesis', 'fireClaws'],
    // His beasts take the hero's physical pool (combat.ts power), and a D2 summon Druid puts his points in Strength.
    stat: 'strength',
    caster: true,
    weapons: by({ weapon: ['Dark Clan Crusher', 'Cudgel'] }, { weapon: ['Islestrike', 'Twin Axe'] }, { weapon: ['Earth Shifter', 'Thunder Maul'] }),
  },
  {
    cls: 'necromancer',
    id: 'bone',
    name: 'Bone',
    why: 'Bone Spear and Bone Spirit with Bone Prison and Corpse Explosion',
    skills: ['boneSpirit', 'boneSpear', 'teeth', 'corpseExplosion', 'bonePrison', 'decrepify', 'raiseSkeletalMage', 'ironMaiden', 'weaken', 'terror'],
    passives: ['boneWall', 'boneArmor', 'fcr', 'lowerResist', 'vitality', 'frw', 'replenish', 'telekinesis', 'skeletonMastery', 'golemMastery'],
    stat: 'energy',
    caster: true,
    // Hell's and Terror's: the live bone heroes' resistances (HOR-4942). With the shared Arkaine's Valor and two Stones
    // of Jordan the kit took 1.78 times the raw damage reaching it at Terror 100 (252 deaths over 4 seeds, nearly all
    // to Lightning Enchanted bolts and uniques' holy auras), where the deepest live ones took 0.15 times: they wear
    // resistances (Chains of Honor or Trang-Oul's, Mara's, charms) and Wisp Projector. Skin of the Vipermagi's all
    // resistances and Wisp Projector's lightning absorb stand in, as uniques the kit can wear.
    weapons: by(
      { weapon: ["Ume's Lament", 'Grim Wand'] },
      { weapon: ['Blackhand Key', 'Grave Wand'], shield: ['Homunculus', 'Hierophant Trophy'] },
      { weapon: ['Boneshade', 'Lich Wand'], shield: ['Boneflame', 'Succubus Skull'], body: ['Skin of the Vipermagi', 'Serpentskin Armor'], ring2: ['Wisp Projector', 'Ring'] },
    ),
  },
  {
    cls: 'necromancer',
    id: 'summon',
    name: 'Summoner',
    why: "Skeletons, Skeletal Mages, a golem and Corpse Explosion, D2's first Necromancer",
    skills: ['revive', 'raiseSkeletalMage', 'fireGolem', 'corpseExplosion', 'decrepify', 'bonePrison', 'teeth', 'boneSpear', 'ironMaiden', 'weaken'],
    passives: ['skeletonMastery', 'golemMastery', 'summonResist', 'boneArmor', 'vitality', 'frw', 'fcr', 'replenish', 'telekinesis', 'boneWall'],
    stat: 'energy',
    caster: true,
    weapons: by({ weapon: ['Arm of King Leoric', 'Tomb Wand'] }, { weapon: ['Blackhand Key', 'Grave Wand'], shield: ['Homunculus', 'Hierophant Trophy'] }, { weapon: ['Boneshade', 'Lich Wand'], shield: ['Darkforce Spawn', 'Bloodlord Skull'] }),
  },
  {
    cls: 'necromancer',
    id: 'poison',
    name: 'Poison Nova',
    why: 'Poison Nova with Lower Resist and Corpse Explosion',
    skills: ['poisonNova', 'poisonExplosion', 'poisonDagger', 'corpseExplosion', 'decrepify', 'bonePrison', 'teeth', 'boneSpear', 'ironMaiden', 'weaken'],
    passives: ['lowerResist', 'fcr', 'boneArmor', 'boneWall', 'vitality', 'frw', 'replenish', 'telekinesis', 'skeletonMastery', 'golemMastery'],
    stat: 'energy',
    caster: true,
    weapons: by({ weapon: ["Ume's Lament", 'Grim Wand'] }, { weapon: ['Blackhand Key', 'Grave Wand'], shield: ['Homunculus', 'Hierophant Trophy'] }, { weapon: ["Death's Web", 'Unearthed Wand'], shield: ['Boneflame', 'Succubus Skull'] }),
  },
  // D2R's Warlock (HOR-4429), where the process has him (D2S_WARLOCK=1): kitFor('warlock') is null otherwise, so these
  // play only with him installed (the filter below). His grimoire in the shield's hand, each tree's from Nightmare: Measured
  // Wrath (lvl 52: +1 Warlock skills, Tainted, Ring of Fire, Flame Wave), then Hell's three Ars (lvl 73-80): Tor'Baalos the
  // Demon tree's, Dul'Mephistos the blades' (+2 skills, damage, magic pierce), Al'Diabolos the Chaos tree's fire. Normal's
  // drops (lvl 45 at most) have none but Horazon's Secrets (set, lvl 40: +2 Eldritch). His runewords: Ritual (Amn Shael
  // Ohm, a dagger's +200-270% damage) for the blades at Terror, Void (Thul Zod Ist: +2 skills, 40% cast rate, magic
  // mastery) for the casters at Terror, where the Zod drops (TERROR_RUNE_LEVEL).
  {
    cls: 'warlock',
    id: 'demon',
    name: 'Demon Summoner',
    why: 'Summon Goatman → Tainted → Defiler, Death Mark → Blood Boil → Engorge → Bind Demon and Consume, with Demonic Mastery and Blood Oath: the pet Warlock',
    // The Demon tree's three lines first (Bind Demon carries Engorge, Blood Boil and Death Mark; the Defiler its Tainted and
    // Goatman), then the Chaos tree's sigil and spells, as a summoner fills his other slots.
    skills: ['summonDefiler', 'bindDemon', 'consume', 'sigilDeath', 'miasmaChains', 'ringOfFire', 'abyss', 'flameWave', 'miasmaBolt', 'echoingStrike'],
    passives: ['demonicMastery', 'bloodOath', 'replenish', 'vitality', 'fcr', 'telekinesis', 'enhancedEntropy', 'frw', 'psychicWard', 'levitate'],
    // His demons take a summoner's spell power (spellPower: Energy's share too, as the Necromancer's), his spells Energy's.
    stat: 'energy',
    caster: true,
    home: ['summonGoatman', 'summonTainted', 'summonDefiler', 'bindDemon', 'bloodBoil', 'engorge', 'consume', 'deathMark'],
    weapons: by(
      { weapon: ['Spectral Shard', 'Blade'] },
      { weapon: ['Wizardspike', 'Bone Knife'], shield: ['Measured Wrath', 'Burnt Text'] },
      { weapon: ['Wizardspike', 'Bone Knife'], shield: ["Ars Tor'Baalos", 'Blasphemous Compendium'] },
    ),
  },
  {
    cls: 'warlock',
    id: 'eldritch',
    name: 'Echoing Strike',
    why: "Echoing Strike → Blade Warp → Mirrored Blades and Cleave → Eldritch Blast, with Levitation Mastery, Psychic Ward and the hexes: D2R's most played Warlock",
    skills: ['echoingStrike', 'mirroredBlades', 'eldritchBlast', 'bladeWarp', 'cleave', 'sigilDeath', 'summonDefiler', 'bindDemon', 'miasmaChains', 'ringOfFire'],
    passives: ['levitate', 'psychicWard', 'hexBane', 'hexPurge', 'frw', 'vitality', 'hexSiphon', 'telekinesis', 'replenish', 'fcr'],
    stat: 'strength',
    caster: false,
    home: ['cleave', 'eldritchBlast', 'echoingStrike', 'bladeWarp', 'mirroredBlades'],
    weapons: by(
      { weapon: ['Coldsteel Eye', 'Cutlass'], shield: ["Set:Horazon's Secrets", 'Occult Codex'] },
      { weapon: ['The Atlantean', 'Ancient Sword'], shield: ['Measured Wrath', 'Burnt Text'] },
      // Terror keeps Hell's gear, as every class's build does (HOR-4429): Ritual's Legend Spike struck a third less, and his
      // casters' Void gave them +4 skills at Terror alone.
      { weapon: ['Azurewrath', 'Phase Blade'], shield: ["Ars Dul'Mephistos", 'Occult Tome'] },
    ),
  },
  {
    cls: 'warlock',
    id: 'chaos',
    name: 'Chaos',
    why: 'Miasma Bolt → Miasma Chain → Abyss and Ring of Fire → Flame Wave → Apocalypse with the sigils and Enhanced Entropy: the Abyss caster',
    skills: ['abyss', 'miasmaChains', 'apocalypse', 'sigilDeath', 'flameWave', 'miasmaBolt', 'ringOfFire', 'summonDefiler', 'bindDemon', 'echoingStrike'],
    passives: ['enhancedEntropy', 'fcr', 'replenish', 'vitality', 'telekinesis', 'frw', 'demonicMastery', 'bloodOath', 'psychicWard', 'levitate'],
    stat: 'energy',
    caster: true,
    home: ['miasmaBolt', 'miasmaChains', 'abyss', 'sigilLethargy', 'sigilRancor', 'sigilDeath'],
    weapons: by(
      { weapon: ['Spectral Shard', 'Blade'] },
      { weapon: ['Wizardspike', 'Bone Knife'], shield: ['Measured Wrath', 'Burnt Text'] },
      { weapon: ['Wizardspike', 'Bone Knife'], shield: ["Ars Dul'Mephistos", 'Occult Tome'] },
    ),
  },
  {
    cls: 'warlock',
    id: 'fireWarlock',
    name: 'Fire Warlock',
    why: "Ring of Fire → Flame Wave → Apocalypse with Sigil: Death's fire, no miasma: D2R's other endgame Warlock",
    skills: ['apocalypse', 'flameWave', 'ringOfFire', 'sigilDeath', 'summonDefiler', 'bindDemon', 'consume', 'miasmaChains', 'abyss', 'echoingStrike'],
    passives: ['replenish', 'frw', 'vitality', 'telekinesis', 'fcr', 'enhancedEntropy', 'demonicMastery', 'bloodOath', 'psychicWard', 'levitate'],
    stat: 'energy',
    caster: true,
    home: ['ringOfFire', 'flameWave', 'apocalypse'],
    weapons: by(
      { weapon: ['Spectral Shard', 'Blade'] },
      { weapon: ['Wizardspike', 'Bone Knife'], shield: ['Measured Wrath', 'Burnt Text'] },
      { weapon: ['Wizardspike', 'Bone Knife'], shield: ["Ars Al'Diabolos", 'Blasphemous Grimoire'] },
    ),
  },
] satisfies Archetype[] as Archetype[]).filter((a) => a.cls !== 'warlock' || warlockInstalled);

/** What the build holds at `stage`: its first skills and passives, as many as the stage has slots for. */
export function learnedAt(a: Archetype, stage: Stage): Learned {
  const kit = kitFor(a.cls)!;
  const held = a.skills.filter((id) => Object.hasOwn(kit.skills, id)).slice(0, stage.slots);
  // A base whose evolution `keeps` what it does never comes back beside it (HOR-1073).
  const skills = held
    .filter((id) => {
      const into = SKILLS[id].evolution;
      return !(into?.keeps && held.includes(into.into as SkillId));
    })
    .map((id) => ({ id, level: SKILLS[id].evolved ? 1 : SKILLS[id].maxLevel }));
  const passives: Learned['passives'] = {};
  // A kit passive to its top: 5 for every classic one, 10 for the Warlock's Demonic Mastery (its third demon, HOR-4429).
  const top = (id: PassiveId) => Math.max(5, (kit.passives as Record<string, { maxLevel?: number } | undefined>)[id]?.maxLevel ?? 5);
  for (const id of a.passives.slice(0, stage.slots)) passives[id] = id === 'telekinesis' ? 3 : top(id);
  return { skills, passives };
}

/** The build's hero at `stage`: its level, D2's 5 points a level by its split, and its gear there. */
export function heroAt(a: Archetype, stage: Stage, learned: Learned = learnedAt(a, stage)) {
  const points = 5 * (stage.level - 1);
  // Every tree's +3 (upgrades.ts MAX_TREE_PICKS), as the harness's heroes all take them by Normal's Act V.
  const trees = [1, 2, 3].flatMap((t) => Array.from({ length: MAX_TREE_PICKS }, () => `tree:${t}`));
  const history = [...historyOf(stage.level - 1, { [a.stat]: Math.round(points * 0.75), vitality: Math.round(points * 0.25) }), ...trees];
  const gear = gearOf({ ...ACCESSORIES[stage.tier][a.caster ? 'caster' : 'fighter'], ...a.weapons[stage.tier] });
  return heroOf(a.cls, stage.level, history, learned.passives, gear);
}

export interface Measure {
  /** Monsters of the horde slain a second. */
  kills: number;
  /** The horde's life lost a second. */
  horde: number;
  /** What the act boss took a second. */
  boss: number;
}

/**
 * `learned` of `a` at `stage`, every act of it alike: its horde clear and boss damage (`probe`: what its blows did, every
 * act's summed; `merc`: with that hireling beside the hero, the merc column's, HOR-1680).
 */
export function measure(a: Archetype, stage: Stage, learned: Learned = learnedAt(a, stage), seconds = 20, probe?: Probe, merc?: HordeOptions['merc'], skillMods?: Record<string, string>, bossLife?: number): Measure {
  const sum = { kills: 0, horde: 0, boss: 0 };
  const hero = () => {
    const player = Object.assign(heroAt(a, stage, learned), skillMods && { skillMods });
    // The modifier ladder (bossLife set) measures a skill's own damage: gear's Crushing Blow, a share of the boss's
    // life a proc, came to most of a physical skill's on him, and no option of a skill moves it.
    if (bossLife) strikeStats(player).crushingBlow = 0;
    return player;
  };
  for (const act of stage.acts) {
    const r = terror(a.cls, learned, hero, { act, difficulty: stage.difficulty, life: stage.life, players: stage.players, count: HORDE_COUNT, seconds, probe, merc, ...(bossLife && { bossLife }), ...(stage.terrorTier && { terror: tierRun(stage.terrorTier) }) });
    sum.kills += r.horde.kills;
    sum.horde += r.horde.horde;
    sum.boss += r.boss;
  }
  const n = stage.acts.length;
  return { kills: sum.kills / n, horde: sum.horde / n, boss: sum.boss / n };
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** The band (HOR-1156): within 0.5-2× the stage's median. */
export const BAND = [0.5, 2] as const;

/**
 * The strong end a stage is measured against too (the user, 19 Oct: parity comes from raising the weak, never cutting
 * the strong): the median of its TOP best, so one outlier doesn't set it alone.
 */
export const TOP = 3;
const topOf = (xs: number[]) => median([...xs].sort((a, b) => b - a).slice(0, TOP));

export interface Row extends Measure {
  archetype: string;
  cls: ClassName;
  stage: StageId;
  /** Kills and boss damage as multiples of the stage's medians. */
  killsX: number;
  bossX: number;
  /** And of its top archetypes' (TOP). */
  killsTop: number;
  bossTop: number;
}

/**
 * The ladder: every archetype at every stage, each as a multiple of its stage's median and top. Those come from the seven
 * classes' builds alone (HOR-4429): the Warlock's, played with D2S_WARLOCK, are measured against them and move no one
 * else's multiples.
 */
export function ladder(archetypes = ARCHETYPES, stages = STAGES, seconds = 20): Row[] {
  const rows: Row[] = [];
  for (const stage of stages) {
    const at = archetypes.map((a) => ({ a, m: measure(a, stage, undefined, seconds) }));
    const base = at.filter((r) => r.a.cls !== 'warlock');
    const kills = median(base.map((r) => r.m.kills));
    const boss = median(base.map((r) => r.m.boss));
    const [killsTop, bossTop] = [topOf(base.map((r) => r.m.kills)), topOf(base.map((r) => r.m.boss))];
    for (const { a, m } of at) rows.push({ archetype: a.id, cls: a.cls, stage: stage.id, ...m, killsX: m.kills / kills, bossX: m.boss / boss, killsTop: m.kills / killsTop, bossTop: m.boss / bossTop });
  }
  return rows;
}

export interface SkillRow extends Measure {
  cls: ClassName;
  skill: SkillId;
  stage: StageId;
  /** Its horde damage and boss damage as multiples of the stage's median skill's: one skill alone kills little. */
  hordeX: number;
  bossX: number;
}

/**
 * Every damage skill of every class alone at `stages`, on a hero of its class's first archetype that casts it (its
 * stat, gear and passives), at its max level: a skill no build would keep stands out at the bottom.
 */
export function skillLadder(stages = STAGES, seconds = 12): SkillRow[] {
  const rows: SkillRow[] = [];
  for (const stage of stages) {
    const at: { cls: ClassName; skill: SkillId; m: Measure }[] = [];
    for (const a0 of ARCHETYPES.filter((a, i, all) => all.findIndex((b) => b.cls === a.cls) === i)) {
      const kit = kitFor(a0.cls)!;
      for (const [id, def] of Object.entries(kit.skills) as [SkillId, (typeof SKILLS)[SkillId]][]) {
        if (!def.damage) continue;
        // The archetype of its class that holds it, else the class's first: its stat and gear.
        const a = castOn(a0.cls, id, a0);
        const passives = learnedAt(a, stage).passives;
        const learned: Learned = { skills: [{ id, level: def.evolved ? 1 : def.maxLevel }], passives };
        at.push({ cls: a.cls, skill: id, m: measure(a, { ...stage, acts: [stage.acts[2 % stage.acts.length]] }, learned, seconds) });
      }
    }
    const horde = median(at.map((r) => r.m.horde));
    const boss = median(at.map((r) => r.m.boss));
    for (const r of at) rows.push({ cls: r.cls, skill: r.skill, stage: stage.id, ...r.m, hordeX: r.m.horde / horde, bossX: r.m.boss / boss });
  }
  return rows;
}

export interface ModRow {
  cls: ClassName;
  skill: SkillId;
  /** The option's id, and its name and lean (skillMods.ts). */
  option: string;
  name: string;
  lean: ModLean;
  stage: StageId;
  /** Its horde and boss damage a second, and each as a multiple of the skill's without a modifier (NaN where that's 0). */
  horde: number;
  boss: number;
  hordeX: number;
  bossX: number;
  /** The two multiples' geometric mean: the option's whole worth, a mixed fight's. */
  mean: number;
  verdict: 'ok' | 'off' | 'unreached' | 'none' | 'play';
}

/**
 * Whether an option keeps to its lean (docs/design/2026-10-23-skill-modifiers.md, "How it's measured"): an even one
 * within 0.9-1.1× overall and neither side under 0.75×; one that leans wins its side by 1.1× at least, keeps the other
 * above 0.6× and stays within 0.85-1.15× overall. Exactly the skill's own numbers on both sides means its hook was
 * never reached. A side the skill deals nothing on (NaN) isn't judged: with neither, there's nothing to measure.
 */
export function modVerdict(lean: ModLean, hordeX: number, bossX: number, converts = false): ModRow['verdict'] {
  if (Number.isNaN(hordeX) && Number.isNaN(bossX)) return 'none';
  // Half the damage as another element answers immunities: the horde gains where its immunes stand, as it's meant to;
  // the boss, immune to neither, says whether it costs or pays anything else.
  if (converts && !Number.isNaN(bossX)) return bossX >= 0.9 && bossX <= 1.1 && (Number.isNaN(hordeX) || hordeX >= 0.75) ? 'ok' : 'off';
  if (Number.isNaN(hordeX) || Number.isNaN(bossX)) {
    const x = Number.isNaN(hordeX) ? bossX : hordeX;
    if (Math.abs(x - 1) < 1e-6) return 'unreached';
    return x >= 0.85 && x <= 1.15 ? 'ok' : 'off';
  }
  if (Math.abs(hordeX - 1) < 1e-6 && Math.abs(bossX - 1) < 1e-6) return 'unreached';
  const mean = Math.sqrt(hordeX * bossX);
  if (lean === 'even') return mean >= 0.9 && mean <= 1.1 && hordeX >= 0.75 && bossX >= 0.75 ? 'ok' : 'off';
  const [own, other] = lean === 'horde' ? [hordeX, bossX] : [bossX, hordeX];
  return own >= 1.1 && other >= 0.6 && mean >= 0.85 && mean <= 1.15 ? 'ok' : 'off';
}

/** The modifier ladder's boss stands this many times the arena's boss's life, so no skill fells him in its time. */
const MOD_BOSS_LIVES = 20;

/**
 * Every skill modifier at `stages` (HOR-2581): each skill that has options, alone as the skill ladder plays it (its
 * class's archetype that holds it, at its max level, in Act III), once without one and once with each option. `classes`
 * plays only theirs.
 */
export function modLadder(stages = STAGES, seconds = 12, classes?: readonly ClassName[]): ModRow[] {
  const rows: ModRow[] = [];
  for (const stage of stages) {
    const at = { ...stage, acts: [stage.acts[2 % stage.acts.length]] };
    for (const a0 of ARCHETYPES.filter((a, i, all) => all.findIndex((b) => b.cls === a.cls) === i && (!classes || classes.includes(a.cls)))) {
      const kit = kitFor(a0.cls)!;
      for (const [id, def] of Object.entries(kit.skills) as [SkillId, (typeof SKILLS)[SkillId]][]) {
        const options = SKILL_MODS[id];
        if (!options?.length || !def.damage) continue;
        const a = castOn(a0.cls, id, a0);
        const learned: Learned = { skills: [{ id, level: def.evolved ? 1 : def.maxLevel }], passives: learnedAt(a, stage).passives };
        // A boss that can't fall in the arena's time: one that died read every gain on him as none (his life a second);
        // and no Crushing Blow (measure).
        const bossLife = stage.life * BOSS_LIVES * MOD_BOSS_LIVES;
        const plain = measure(a, at, learned, seconds, undefined, undefined, undefined, bossLife);
        for (const o of options) {
          const m = measure(a, at, learned, seconds, undefined, undefined, { [id]: o.id }, bossLife);
          // A horde it froze reads as none dealt (the arena's frozen monsters): unmeasured, as one the skill never hurts.
          const hordeX = plain.horde > 0 && m.horde > 0 ? m.horde / plain.horde : NaN;
          const bossX = plain.boss > 0 ? m.boss / plain.boss : NaN;
          const mean = Number.isNaN(hordeX) ? bossX : Number.isNaN(bossX) ? hordeX : Math.sqrt(hordeX * bossX);
          rows.push({ cls: a.cls, skill: id, option: o.id, name: o.name, lean: o.lean, stage: stage.id, horde: m.horde, boss: m.boss, hordeX, bossX, mean, verdict: o.byPlay ? 'play' : modVerdict(o.lean, hordeX, bossX, !!o.effects.convert) });
        }
      }
    }
  }
  return rows;
}

/** The modifiers' report: each stage's options, by class and skill, as multiples of their skill without one. */
export function modReport(rows: ModRow[]): string {
  const out = [
    '# Skill modifier ladder',
    '',
    "Written by `npm run balance:ladder -- mods` (tools/balance/ladder.ts modLadder): every skill modifier against its skill without one, alone, at its max level, in Act III (Normal's in Act V). The verdict is docs/design/2026-10-23-skill-modifiers.md's: ⚠ off its lean, ∅ its hook never reached, – a side the skill deals nothing on, ▷ one the arena can't measure, judged by play (the hero there never moves and nothing strikes her).",
    '',
  ];
  const mark = { ok: '', off: ' ⚠', unreached: ' ∅', none: ' –', play: ' ▷' };
  // JSON keeps NaN as null: a side the skill deals nothing on.
  const n = (x: number | null) => (x === null || Number.isNaN(x) ? '–' : x.toFixed(2));
  for (const stage of STAGES) {
    const at = rows.filter((r) => r.stage === stage.id);
    if (!at.length) continue;
    out.push(`## ${stage.name}`, '', '| Skill | Class | Option | Lean | Horde × | Boss × | Overall × |', '| -- | -- | -- | -- | --: | --: | --: |');
    for (const r of at) out.push(`| ${SKILLS[r.skill].name} | ${r.cls} | ${r.name}${mark[r.verdict]} | ${r.lean} | ${n(r.hordeX)} | ${n(r.bossX)} | ${n(r.mean)} |`);
    out.push('');
  }
  return out.join('\n');
}

export interface MercRow {
  archetype: string;
  cls: ClassName;
  stage: StageId;
  /** The hireling and his picks (hire.ts mercSpecName): "rogue", "desert:jab,might". */
  merc: string;
  /** The build alone, and with the hireling. */
  alone: Measure;
  with: Measure;
  /** What the hireling adds, as a share of the build alone's: kills a second and boss damage a second. */
  killsGain: number;
  bossGain: number;
}

/**
 * The merc column (HOR-1680, docs/design/2026-10-21-mercenaries.md §3.4): every archetype at `stages`, alone and with
 * each of `mercs` at the stage's level (his loadouts: his picks, or his 1.14 Normal template), as the gain he adds. The
 * bands stay the merc-less ladder's.
 */
export function mercLadder(mercs: MercSpec[], archetypes = ARCHETYPES, stages = STAGES, seconds = 20, gear?: MercGear): MercRow[] {
  const rows: MercRow[] = [];
  for (const stage of stages) {
    for (const a of archetypes) {
      const alone = measure(a, stage, undefined, seconds);
      for (const merc of mercs) {
        const along = measure(a, stage, undefined, seconds, undefined, gear ? { ...merc, worn: mercEndgame(merc.type, merc.picks ?? TEMPLATE[merc.type], undefined, gear) } : merc);
        const gain = (x: number, y: number) => (y > 0 ? x / y - 1 : 0);
        rows.push({ archetype: a.id, cls: a.cls, stage: stage.id, merc: `${mercSpecName(merc)}${gear ? ` (${gear})` : ''}`, alone, with: along, killsGain: gain(along.kills, alone.kills), bossGain: gain(along.boss, alone.boss) });
      }
    }
  }
  return rows;
}

/** The merc column's report: each stage's median gain, the most any build gains, and its three biggest gainers. */
export function mercReport(rows: MercRow[]): string {
  const pct = (n: number) => `${n >= 0 ? '+' : ''}${(n * 100).toFixed(0)}%`;
  const out = [
    '# Merc column',
    '',
    "Written by `npm run balance:ladder -- mercs` (tools/balance/ladder.ts mercLadder): every archetype alone and with the hireling at the stage's level, the gain he adds. The design's budget (docs/design/2026-10-21-mercenaries.md §3.4): +10% to +20% on the median build, never above +35%.",
    '',
    '| Stage | Merc | Kills/s gain (median) | Boss dmg/s gain (median) | Most, kills | Most, boss | Biggest gainers (kills) |',
    '| -- | -- | --: | --: | --: | --: | -- |',
  ];
  for (const [stage, merc] of STAGES.flatMap((s) => [...new Set(rows.map((r) => r.merc))].map((m) => [s, m] as const))) {
    const at = rows.filter((r) => r.stage === stage.id && r.merc === merc);
    if (!at.length) continue;
    const kills = at.map((r) => r.killsGain);
    const boss = at.map((r) => r.bossGain);
    const top = [...at].sort((a, b) => b.killsGain - a.killsGain).slice(0, 3);
    const name = (r: MercRow) => ARCHETYPES.find((a) => a.id === r.archetype && a.cls === r.cls)?.name ?? r.archetype;
    out.push(`| ${stage.name} | ${at[0].merc} | ${pct(median(kills))} | ${pct(median(boss))} | ${pct(Math.max(...kills))} | ${pct(Math.max(...boss))} | ${top.map((r) => `${name(r)} ${pct(r.killsGain)}`).join(', ')} |`);
  }
  return out.join('\n');
}

const fmt = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}k` : n.toFixed(n < 10 ? 2 : 0));
const x = (n: number) => `${n.toFixed(2)}×${n < BAND[0] || n > BAND[1] ? ' ⚠' : ''}`;
const t = (n: number) => `${n.toFixed(2)}×${n < BAND[0] ? ' ⚠' : ''}`;

/** The report: one table a stage, each archetype's kills a second, damage a second, boss damage a second and multiples. */
export function report(rows: Row[], title = 'Archetype power ladder'): string {
  const out = [
    `# ${title}`,
    '',
    `Written by \`npm run balance:ladder\` (tools/balance/ladder.ts). Band: ${BAND[0]}-${BAND[1]}× the stage's median, ⚠ outside it; ×top is against the median of the stage's ${TOP} best, ⚠ under ${BAND[0]}×.`,
    '',
  ];
  for (const stage of STAGES) {
    const at = rows.filter((r) => r.stage === stage.id);
    if (!at.length) continue;
    out.push(`## ${stage.name} (level ${stage.level}, ${fmt(stage.life)} life a monster, ${stage.slots} slots)`, '');
    out.push('| Build | Class | Kills/s | ×median | ×top | Horde dmg/s | Boss dmg/s | ×median | ×top |', '| -- | -- | --: | --: | --: | --: | --: | --: | --: |');
    for (const r of [...at].sort((a, b) => b.kills - a.kills)) {
      const name = ARCHETYPES.find((a) => a.id === r.archetype && a.cls === r.cls)?.name ?? r.archetype;
      out.push(`| ${name} | ${r.cls} | ${r.kills.toFixed(2)} | ${x(r.killsX)} | ${t(r.killsTop)} | ${fmt(r.horde)} | ${fmt(r.boss)} | ${x(r.bossX)} | ${t(r.bossTop)} |`);
    }
    out.push('');
  }
  return out.join('\n');
}

export function skillReport(rows: SkillRow[]): string {
  const out = [
    '# Skill ladder',
    '',
    "Every damage skill alone, at its max level, on the hero of its class's archetype that holds it (tools/balance/ladder.ts skillLadder), in Act III (Normal's in Act V), by horde damage. ⚠ outside 0.5-2× the stage's median skill. A skill that needs another to work (Poison Explosion's corpses) or deals none of its own reads 0.",
    '',
  ];
  for (const stage of STAGES) {
    const at = rows.filter((r) => r.stage === stage.id);
    if (!at.length) continue;
    out.push(`## ${stage.name}`, '', '| Skill | Class | Horde dmg/s | ×median | Kills/s | Boss dmg/s | ×median |', '| -- | -- | --: | --: | --: | --: | --: |');
    for (const r of [...at].sort((a, b) => b.horde - a.horde)) out.push(`| ${SKILLS[r.skill].name} | ${r.cls} | ${fmt(r.horde)} | ${x(r.hordeX)} | ${r.kills.toFixed(2)} | ${fmt(r.boss)} | ${x(r.bossX)} |`);
    out.push('');
  }
  return out.join('\n');
}

const OUT = 'tools/harness/reports/ladder';

/** What the ladder plays: the archetypes, every skill alone, the merc column, or every skill modifier (HOR-2581). */
export type LadderMode = 'archetypes' | 'skills' | 'mercs' | 'mods';

/**
 * The merc mode's loadouts, one type's (HOR-1683): `--merc desert:jab,might --merc desert:jab,holyFreeze`, the Rogue's
 * template without any. Its files and report are the type's: mercs-<type>, merc-ladder-<type>.md (the Rogue's
 * merc-ladder.md, as she wrote it first).
 */
export const mercLoadouts = (specs: MercSpec[]) => (specs.length ? specs : [{ type: 'rogue' as const }]);
const mercKey = (specs: MercSpec[]) => (mercLoadouts(specs)[0].type === 'rogue' ? 'mercs' : `mercs-${mercLoadouts(specs)[0].type}`);
/**
 * What the merc column dresses him in (HOR-8680, `--merc-gear endgame`): the Terror tiers' uniques (classArena.ts
 * mercEndgame, the Desert Mercenary's Infinity among them); `runeword` the Iron Wolf's Last Wish and the Rogue's Faith
 * too; `christmas` the Frost Grump in Krampus's Lash, Mask and Hide (HOR-9184, HOR-9188), the others as `endgame`;
 * `christmas-two` that with Last Wish in his left hand (HOR-9179). Unset, he fights bare,
 * as the column always has.
 */
export type MercGear = 'endgame' | 'runeword' | 'christmas' | 'christmas-two';
/** A stage's rows of one loadout: each loadout plays in a process of its own, as a stage does (memory). */
const mercFile = (key: string, stage: StageId, spec: MercSpec, gear?: MercGear) => `${OUT}/${key}-${stage}${spec.picks ? `-${spec.picks.join('-')}` : ''}${spec.jewels ? '-jewels' : ''}${gear ? `-${gear}` : ''}.json`;

/**
 * Plays `stages` of the ladder in `mode` and keeps each stage's rows (the command plays a stage a process: the arena's
 * worlds leave memory behind that a whole ladder in one process runs out of). `mercs`: the merc mode's loadouts.
 * `classes`: the mods mode plays only theirs, and keeps the other classes' rows it played before.
 */
export function playLadder(mode: LadderMode, stages = STAGES, mercs: MercSpec[] = [], classes?: readonly ClassName[], gear?: MercGear) {
  mkdirSync(OUT, { recursive: true });
  const key = mode === 'mercs' ? mercKey(mercs) : mode;
  for (const stage of stages) {
    if (mode === 'mercs') {
      for (const spec of mercLoadouts(mercs)) writeFileSync(mercFile(key, stage.id, spec, gear), JSON.stringify(mercLadder([spec], ARCHETYPES, [stage], undefined, gear), null, 1));
      continue;
    }
    const file = `${OUT}/${key}-${stage.id}.json`;
    let rows: (Row | SkillRow | ModRow)[] = mode === 'skills' ? skillLadder([stage]) : mode === 'mods' ? modLadder([stage], undefined, classes) : ladder(ARCHETYPES, [stage]);
    if (mode === 'mods' && classes && existsSync(file)) {
      const order = (cls: ClassName) => ARCHETYPES.findIndex((a) => a.cls === cls);
      const kept = (JSON.parse(readFileSync(file, 'utf8')) as ModRow[]).filter((r) => !classes.includes(r.cls));
      rows = [...kept, ...(rows as ModRow[])].sort((a, b) => order(a.cls) - order(b.cls));
    }
    writeFileSync(file, JSON.stringify(rows, null, 1));
  }
}

/** The report of every stage played (playLadder), and its JSON, written; returns the report. */
export function writeLadder(mode: LadderMode, mercs: MercSpec[] = [], gear?: MercGear) {
  const key = mode === 'mercs' ? mercKey(mercs) : mode;
  const rows = STAGES.flatMap((stage) => {
    const files = mode === 'mercs' ? mercLoadouts(mercs).map((spec) => mercFile(key, stage.id, spec, gear)) : [`${OUT}/${key}-${stage.id}.json`];
    return files.flatMap((file) => (existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as (Row | SkillRow | MercRow | ModRow)[]) : []));
  });
  const md = mode === 'skills' ? skillReport(rows as SkillRow[]) : mode === 'mercs' ? mercReport(rows as MercRow[]) : mode === 'mods' ? modReport(rows as ModRow[]) : report(rows as Row[]);
  writeFileSync(`${OUT}/${key}.json`, JSON.stringify(rows, null, 1));
  const doc = mode === 'skills' ? 'skill-ladder' : mode === 'mercs' ? key.replace('mercs', 'merc-ladder') : mode === 'mods' ? 'mod-ladder' : 'ladder';
  writeFileSync(`docs/balance/${doc}.md`, md + '\n');
  return md;
}
