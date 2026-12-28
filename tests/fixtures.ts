// Hand-written rows in public/d2/itemstats.json's shape (tools/item-stats.ts writes the real ones from the player's
// install), a few uniques' and two sets' worth: enough to roll and word every kind of property, and turn on every kind
// of set bonus, without a Diablo II file.
import type { ItemStatData } from '../src/game/itemStats.ts';

/** D2's skills.txt Ids for the skills named below. */
export const SKILL = { magicArrow: 6, fireBolt: 36, warmth: 37, meteor: 56, might: 98 };

const desc = (priority: number, func: number, val: number, pos: string, extra: { str2?: string; group?: number; shift?: number } = {}) => ({
  priority,
  func,
  val,
  pos,
  neg: pos,
  str2: extra.str2 ?? '',
  ...(extra.group !== undefined && { group: extra.group }),
  ...(extra.shift !== undefined && { shift: extra.shift }),
});

const one = (stat: string, min: number, max = min, par?: number, func = 1) => ({ stats: [{ stat, func }], min, max, ...(par !== undefined && { par }) });

export const ITEM_STATS: ItemStatData = {
  uniques: {
    // A plain roll, and a property that does nothing here.
    Nagelring: { level: 7, props: [one('item_magicbonus', 15, 30), one('item_attackertakesdamage', 3), one('item_maxmana_percent', 25)] },
    // One roll for all four resistances, a per-level stat by par, and a fixed lightning damage range.
    'The Stone of Jordan': {
      level: 29,
      props: [
        one('item_allskills', 1),
        {
          stats: ['fireresist', 'lightresist', 'coldresist', 'poisonresist'].map((stat) => ({ stat, func: 1 })),
          min: 10,
          max: 20,
        },
        { stats: [{ stat: 'item_hp_perlevel', func: 17 }], min: 0, max: 0, par: 12 },
        {
          stats: [
            { stat: 'lightmindam', func: 15 },
            { stat: 'lightmaxdam', func: 16 },
          ],
          min: 1,
          max: 12,
        },
      ],
    },
    // A proc whose level D2 works out from the item level (uniqueitems.txt's 0), and +2 to Fire Skills.
    'The Rising Sun': {
      level: 65,
      props: [one('item_skillongethit', 2, 0, SKILL.meteor, 11), { stats: [{ stat: 'item_elemskill', func: 21, val: 1 }], min: 2, max: 2 }],
    },
    // A caster's weapon: Enhanced Damage (min and max alike), single skills, charges.
    'Bane Ash': {
      level: 5,
      props: [
        {
          stats: [
            { stat: 'item_maxdamage_percent', func: 1 },
            { stat: 'item_mindamage_percent', func: 3 },
          ],
          min: 50,
          max: 60,
        },
        one('item_singleskill', 4, 5, SKILL.fireBolt, 22),
        one('item_singleskill', 2, 2, SKILL.warmth, 22),
        one('item_charged_skill', 30, 3, SKILL.fireBolt, 19),
        one('item_fasterattackrate', 20),
      ],
    },
    // Enhanced Defense, and one of a range of skills at a set level.
    "Ormus' Robes": {
      level: 75,
      props: [one('item_armor_percent', 75, 95), one('item_singleskill', SKILL.fireBolt, SKILL.warmth, 3, 12)],
    },
  },
  // HOR-174: two sets, D2's rows. Angelic Raiment's green bonuses go by how many of it are worn (add func 2); Civerb's
  // Ward's by which of its set (add func 1), its Icon's by how many, and its Cudgel has none.
  setItems: {
    "Civerb's Ward": {
      level: 9,
      props: [one('armorclass', 15), one('toblock', 15)],
      bonus: [[one('maxmana', 21, 22)], [one('poisonresist', 25, 26)]],
      bonusBy: 'item',
      invColor: 'lyel',
      color: 'lyel',
    },
    "Civerb's Icon": { level: 9, props: [one('manarecoverybonus', 40), one('hpregen', 4)], bonus: [[one('coldresist', 25)], [one('armorclass', 25)]], bonusBy: 'count' },
    "Civerb's Cudgel": { level: 9, props: [one('tohit', 75), one('maxdamage', 17, 23)] },
    'Angelic Sickle': {
      level: 12,
      props: [one('tohit', 75), one('item_undeaddamage_percent', 250)],
      bonus: [
        [
          {
            stats: [
              { stat: 'item_maxdamage_percent', func: 1 },
              { stat: 'item_mindamage_percent', func: 3 },
            ],
            min: 75,
            max: 75,
          },
        ],
        [one('item_fasterattackrate', 30, 30, undefined, 8)],
      ],
      bonusBy: 'count',
    },
    'Angelic Mantle': {
      level: 12,
      props: [one('normal_damage_reduction', 3), one('item_armor_percent', 40, 40, undefined, 2)],
      bonus: [[one('armorclass', 150)], [one('fireresist', 50)]],
      bonusBy: 'count',
    },
    'Angelic Halo': {
      level: 12,
      props: [one('hpregen', 6), one('maxhp', 20)],
      bonus: [[one('item_tohit_perlevel', 0, 0, 24, 17)], [one('item_magicbonus', 50)]],
      bonusBy: 'count',
    },
    'Angelic Wings': {
      level: 12,
      props: [one('item_lightradius', 3), one('item_damagetomana', 20)],
      bonus: [[one('maxhp', 75)], [one('item_allskills', 1)]],
      bonusBy: 'count',
    },
  },
  sets: {
    "Civerb's Vestments": {
      partial: [[one('fireresist', 25)], [], [], []],
      full: [one('strength', 15), one('item_undeaddamage_percent', 200), one('lightresist', 25), one('item_tohit_percent', 25), one('armorclass', 50)],
    },
    'Angelic Raiment': {
      partial: [[one('dexterity', 10)], [one('maxmana', 50)], [], []],
      full: [
        { stats: ['fireresist', 'lightresist', 'coldresist', 'poisonresist'].map((stat, i) => ({ stat, func: i ? 3 : 1 })), min: 25, max: 25 },
        one('item_halffreezeduration', 1),
        one('item_magicbonus', 40),
        one('manarecoverybonus', 8),
      ],
    },
  },
  stats: {
    item_allskills: desc(158, 1, 1, 'to All Skills'),
    item_magicbonus: desc(8, 2, 1, 'Better Chance of Getting Magic Items'),
    item_attackertakesdamage: desc(13, 3, 2, 'Attacker Takes Damage of'),
    item_maxmana_percent: desc(55, 2, 2, 'Increase Maximum Mana'),
    item_hp_perlevel: desc(57, 6, 1, 'to Life', { str2: '(Based on Character Level)', shift: 3 }),
    item_armor_percent: desc(74, 4, 1, 'Enhanced Defense'),
    item_fasterattackrate: desc(145, 4, 1, 'Increased Attack Speed'),
    item_maxdamage_percent: desc(129, 4, 1, 'Enhanced Maximum Damage'),
    item_mindamage_percent: desc(130, 4, 1, 'Enhanced Minimum Damage'),
    lightmindam: desc(99, 1, 1, 'to Minimum Lightning Damage'),
    lightmaxdam: desc(98, 1, 1, 'to Maximum Lightning Damage'),
    poisonmindam: desc(92, 0, 0, ''),
    poisonmaxdam: desc(91, 0, 0, ''),
    item_skillongethit: desc(159, 15, 0, '%d%% Chance to cast level %d %s when struck'),
    item_aura: desc(159, 16, 0, 'Level %d %s Aura When Equipped'),
    item_charged_skill: desc(1, 24, 0, '(%d/%d Charges)'),
    item_singleskill: desc(81, 27, 0, ''),
    item_nonclassskill: desc(81, 28, 0, ''),
    item_addclassskills: desc(150, 13, 1, ''),
    item_addskill_tab: desc(151, 14, 0, ''),
    item_howl: desc(1, 5, 2, 'Hit Causes Monster to Flee'),
    item_replenish_durability: desc(1, 11, 0, 'Repairs %d durability in %d seconds'),
    item_freeze: desc(1, 12, 2, 'Freezes Target'),
    toblock: desc(134, 2, 1, 'Increased Chance of Blocking'),
    item_poisonlengthresist: desc(18, 19, 0, 'Poison Length Reduced by %d%%'),
    item_fractionaltargetac: desc(1, 20, 1, 'Target Defense'),
    item_damagetargetac: desc(1, 21, 1, 'Monster Defense Per Hit'),
    item_deadlystrike_perlevel: desc(84, 7, 2, 'Deadly Strike', { str2: '(Based on Character Level)', shift: 3 }),
    item_tohit_perlevel: desc(115, 6, 1, 'to Attack Rating', { str2: '(Based on Character Level)', shift: 1 }),
    item_gold_perlevel: desc(10, 8, 1, 'Extra Gold from Monsters', { str2: '(Based on Character Level)', shift: 3 }),
    item_thorns_perlevel: desc(13, 9, 2, 'Attacker Takes Damage of', { str2: '(Based on Character Level)', shift: 3 }),
    strength: desc(67, 1, 1, 'to Strength', { group: 1 }),
    dexterity: desc(65, 1, 1, 'to Dexterity', { group: 1 }),
    vitality: desc(63, 1, 1, 'to Vitality', { group: 1 }),
    energy: desc(61, 1, 1, 'to Energy', { group: 1 }),
    fireresist: desc(36, 4, 2, 'Fire Resist', { group: 2 }),
    lightresist: desc(38, 4, 2, 'Lightning Resist', { group: 2 }),
    coldresist: desc(40, 4, 2, 'Cold Resist', { group: 2 }),
    poisonresist: desc(34, 4, 2, 'Poison Resist', { group: 2 }),
    // HOR-174's sets'.
    armorclass: desc(71, 1, 1, 'Defense'),
    maxmana: desc(55, 1, 1, 'to Mana'),
    manarecoverybonus: desc(52, 2, 2, 'Regenerate Mana'),
    hpregen: desc(56, 1, 2, 'Replenish Life'),
    tohit: desc(115, 1, 1, 'to Attack Rating'),
    maxdamage: desc(126, 1, 1, 'to Maximum Damage'),
    item_undeaddamage_percent: desc(108, 4, 1, 'Damage to Undead'),
    normal_damage_reduction: desc(22, 3, 2, 'Damage Reduced by'),
    maxhp: desc(59, 1, 1, 'to Life'),
    item_lightradius: desc(6, 1, 1, 'to Light Radius'),
    item_damagetomana: desc(11, 2, 1, 'Damage Taken Goes To Mana'),
    item_tohit_percent: desc(117, 2, 1, 'Bonus to Attack Rating'),
    item_halffreezeduration: desc(19, 3, 0, 'Half Freeze Duration'),
  },
  groups: {
    1: { func: 1, val: 1, pos: 'to all Attributes', neg: 'to all Attributes', str2: '' },
    2: { func: 19, val: 0, pos: 'All Resistances +%d', neg: 'All Resistances %d', str2: '' },
  },
  skills: {
    [SKILL.magicArrow]: { name: 'Magic Arrow', skill: 'Magic Arrow', cls: 'ama', reqlevel: 1, maxlvl: 20 },
    [SKILL.fireBolt]: { name: 'Fire Bolt', skill: 'Fire Bolt', cls: 'sor', reqlevel: 1, maxlvl: 20 },
    [SKILL.warmth]: { name: 'Warmth', skill: 'Warmth', cls: 'sor', reqlevel: 1, maxlvl: 20 },
    [SKILL.meteor]: { name: 'Meteor', skill: 'Meteor', cls: 'sor', reqlevel: 24, maxlvl: 20 },
    [SKILL.might]: { name: 'Might', skill: 'Might', cls: 'pal', reqlevel: 1, maxlvl: 20 },
  },
  // charstats.txt's order: Amazon, Sorceress, Necromancer, Paladin, Barbarian, Druid, Assassin, with their BlockFactor.
  classes: (
    [
      ['ama', 25, 'Amazon', 'Bow and Crossbow', 'Passive and Magic', 'Javelin and Spear'],
      ['sor', 20, 'Sorceress', 'Fire', 'Lightning', 'Cold'],
      ['nec', 20, 'Necromancer', 'Curses', 'Poison and Bone', 'Summoning'],
      ['pal', 30, 'Paladin', 'Combat', 'Offensive Aura', 'Defensive Aura'],
      ['bar', 25, 'Barbarian', 'Combat', 'Masteries', 'Warcry'],
      ['dru', 20, 'Druid', 'Summoning', 'Shape Shifting', 'Elemental'],
      ['ass', 25, 'Assassin', 'Trap', 'Shadow Discipline', 'Martial Arts'],
    ] as [string, number, string, ...string[]][]
  ).map(([code, blockFactor, name, ...tabs]) => ({
    code,
    allSkills: `to ${name} Skill Levels`,
    tabs: tabs.map((tab) => `%+d to ${tab} Skills`) as [string, string, string],
    only: `(${name} Only)`,
    blockFactor,
  })),
  bases: {
    'Short Staff': { level: 1 },
    'Dusk Shroud': { defense: [361, 467], str: 77 },
    // armor.txt's block: a Large Shield's 12, a Targe's 10.
    'Large Shield': { defense: [12, 14], str: 34, block: 12 },
    Targe: { defense: [8, 12], str: 16, level: 3, block: 10 },
  },
  strings: {
    ItemStats1h: 'Defense:',
    ItemStats1r: 'Chance to Block: ',
    ItemStats1l: 'One-Hand Damage:',
    ItemStats1m: 'Two-Hand Damage:',
    ItemStats1e: 'Required Strength:',
    ItemStats1f: 'Required Dexterity:',
    ItemStats1p: 'Required Level:',
    ItemStast1k: 'to',
    strchrlvl: 'Level',
    strModEnhancedDamage: 'Enhanced Damage',
    strModMinDamage: '+%d Damage',
    strModMinDamageRange: 'Adds %d-%d Damage',
    strModFireDamage: '+%d Fire Damage',
    strModFireDamageRange: 'Adds %d-%d Fire Damage',
    strModColdDamage: '+%d Cold Damage',
    strModColdDamageRange: 'Adds %d-%d Cold Damage',
    strModLightningDamage: '+%d Lightning Damage',
    strModLightningDamageRange: 'Adds %d-%d Lightning Damage',
    strModMagicDamage: '+%d Magic Damage',
    strModMagicDamageRange: 'Adds %d-%d Magic Damage',
    strModPoisonDamage: '+%d Poison Damage over %d Seconds',
    strModPoisonDamageRange: 'Adds %d-%d Poison Damage over %d Seconds',
  },
};

/**
 * HOR-5878's StaffMods tables (tools/item-stats.ts staffMods, classSkills) for two classes: the Barbarian's (a Primal
 * Helm's) and the Sorceress's (a staff's and an orb's), each class's 30 skills in skills.txt's order with their required
 * levels, and the item type the Barbarian's melee and throwing skills ask. ITEM_STATS has none, as
 * an extraction older than them; WITH_STAFF_MODS is it with them.
 */
const STAFF_CLASSES: [code: string, first: number, skills: string[], levels: number[]][] = [
  [
    'bar',
    126,
    ['Bash:mele', 'Sword Mastery', 'Axe Mastery', 'Mace Mastery', 'Howl', 'Find Potion', 'Leap', 'Double Swing:mele', 'Pole Arm Mastery', 'Throwing Mastery']
      .concat(['Spear Mastery', 'Taunt', 'Shout', 'Stun:mele', 'Double Throw:thro', 'Increased Stamina', 'Find Item', 'Leap Attack:mele', 'Concentrate:mele', 'Iron Skin'])
      .concat(['Battle Cry', 'Frenzy:mele', 'Increased Speed', 'Battle Orders', 'Grim Ward', 'Whirlwind:mele', 'Berserk:mele', 'Natural Resistance', 'War Cry', 'Battle Command']),
    // Six at level 1, seven at 6, four each at 12, 18 and 24, five at 30.
    [1, 6, 12, 18, 24, 30].flatMap((level, i) => Array<number>([6, 7, 4, 4, 4, 5][i]).fill(level)),
  ],
  [
    'sor',
    36,
    ['Fire Bolt', 'Warmth', 'Charged Bolt', 'Ice Bolt', 'Frozen Armor', 'Inferno', 'Static Field', 'Telekinesis', 'Frost Nova', 'Ice Blast', 'Blaze', 'Fire Ball']
      .concat(['Nova', 'Lightning', 'Shiver Armor', 'Fire Wall', 'Enchant', 'Chain Lightning', 'Teleport', 'Glacial Spike', 'Meteor', 'Thunder Storm'])
      .concat(['Energy Shield', 'Blizzard', 'Chilling Armor', 'Fire Mastery', 'Hydra', 'Lightning Mastery', 'Frozen Orb', 'Cold Mastery']),
    [1, 6, 12, 18, 24, 30].flatMap((level) => Array<number>(5).fill(level)),
  ],
];
export const WITH_STAFF_MODS: ItemStatData = {
  ...ITEM_STATS,
  staffMods: { phlm: 'bar', staf: 'sor', orb: 'sor' },
  classSkills: Object.fromEntries(
    STAFF_CLASSES.map(([code, first, skills]) => [code, skills.map((s, i) => ({ id: first + i, ...(s.includes(':') && { itype: s.split(':')[1] }) }))]),
  ),
  skills: {
    ...ITEM_STATS.skills,
    ...Object.fromEntries(
      STAFF_CLASSES.flatMap(([cls, first, skills, levels]) =>
        skills.map((s, i) => {
          const name = s.split(':')[0];
          return [first + i, { name, skill: name, cls, reqlevel: levels[i], maxlvl: 20 }];
        }),
      ),
    ),
  },
};
