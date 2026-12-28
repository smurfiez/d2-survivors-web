// HOR-223: affixes roll only on the D2 item types their magicprefix.txt / magicsuffix.txt rows name, and every class has
// its D2 class bases at each tier.
import { describe, expect, test } from 'vitest';
import type { ClassName } from '../src/game/classes/kit.ts';
import { classOfStat, classSkillStat, treeOfStat, treeStat } from '../src/game/classes/trees.ts';
import {
  affixLevel,
  artBase,
  baseList,
  describeItem,
  isItemType,
  itemAffixes,
  rollBase,
  rollItem,
  suitsClass,
  type BaseRow,
  type Item,
  type Mod,
} from '../src/game/items.ts';
import { CHARM_BASES, FORGE_BASES, QUIVER_BASES, SOCKET_BASES } from '../tools/charm-codes.ts';
import { BASES as GEAR_CODES } from '../tools/item-codes.ts';

/** The bases the extractor draws: the gear's, the charms' (HOR-1367), the jewel's and Larzuk's Essence's (HOR-4663). */
const EXTRACTED: Record<string, string> = { ...GEAR_CODES, ...CHARM_BASES, ...SOCKET_BASES, ...FORGE_BASES, ...QUIVER_BASES };
import { affixMods } from './affixMods.ts';
import { seedRandom } from './random.ts';

const CLASSES: ClassName[] = ['amazon', 'assassin', 'barbarian', 'druid', 'necromancer', 'paladin', 'sorceress'];
// The worn gear's bases: a charm's rows (HOR-1367) are tests/charmAffixes.test.ts's, and a jewel's (HOR-4663)
// tests/jewelAffixes.test.ts's, held to the tables themselves; Larzuk's Essence rolls none.
const BASES = baseList().filter((b) => b.type !== 'charm' && b.type !== 'jewel' && b.type !== 'essence');

/** D2 rows as magicprefix.txt / magicsuffix.txt write them: "itype,itype -etype,etype", one row to a "|". */
const rows = (spec: string) =>
  spec.split('|').map((row) => {
    const [on, not = ''] = row.trim().split(/\s+-/);
    return { on: on.split(','), not: not ? not.split(',') : [] };
  });
const allows = (spec: string, itype: string) =>
  rows(spec).some((row) => row.on.some((t) => isItemType(itype, t)) && !row.not.some((t) => isItemType(itype, t)));

// The tables' rows, copied here on their own: each class's three skill tabs (magicprefix.txt skilltab), its class
// skills (ama, sor, nec...), and what automagic.txt gives a class base.
const TAB_ROWS: Record<ClassName, [string, string, string]> = {
  amazon: ['miss,glov', 'glov,amul,circ', 'spea,glov'],
  sorceress: ['staff,orb,amul,circ', 'staff,orb,amul,circ', 'staff,orb,amul,circ'],
  warlock: ['knif,grim,amul,circ', 'knif,grim,amul,circ', 'knif,grim,amul,circ'],
  necromancer: ['wand,head,amul,circ', 'wand,head,amul,knif,circ -tkni', 'wand,head,amul,circ'],
  paladin: ['scep,swor,mace,shld,ashd,amul,circ', 'scep,swor,mace,shld,ashd,amul,circ', 'shld,ashd,amul,circ'],
  barbarian: ['phlm,weap,helm -miss,rod', 'phlm,weap,amul -miss,rod', 'phlm,weap,amul -miss,rod'],
  druid: ['club,pelt,amul,circ', 'club,pelt,amul,circ', 'club,pelt,amul,circ'],
  assassin: ['h2h,amul,circ', 'h2h,amul,helm,circ', 'h2h,amul,glov,circ'],
};
const CLASS_SKILL_ROWS: Record<ClassName, string> = {
  amazon: 'amul,circ | miss,spea',
  sorceress: 'amul,circ | staf,orb',
  warlock: 'amul,circ | knif,grim',
  necromancer: 'amul,circ | wand,knif,head',
  paladin: 'amul,circ | scep,ashd | swor,mace,hamm,shld',
  barbarian: 'amul,circ | tkni,axe,spea,club,swor,hamm,mace -jave | phlm',
  druid: 'amul,circ | club,pelt',
  assassin: 'amul,circ | h2h',
};
const AUTOMAGIC_TABS: Record<string, string> = { abow: treeStat('amazon', 1), aspe: treeStat('amazon', 3), ajav: treeStat('amazon', 3) };
// The game's other affixes by stat: [D2 name, the game's range, the name's D2 rows], and a poison row's length.
const AFFIX_ROWS: Record<string, [string, number, number, string, length?: number][]> = {
  // HOR-313: magicprefix.txt group 114 (mag%): Felicitous 5-10, Fortuitous 11-15; magicsuffix.txt group 22: of Chance
  // 5-15, of Fortune 16-25, of Luck 26-35.
  magicFind: [
    ['Felicitous, Fortuitous', 5, 15, 'ring,amul,circ'],
    ['of Chance', 5, 15, 'boot,glov,ring,amul,circ'],
    ['of Fortune', 16, 25, 'boot,glov,amul,circ | ring'],
    ['of Luck', 26, 35, 'boot,amul,circ'],
  ],
  // HOR-258: magicsuffix.txt group 26 (hp), D2's eight tiers in the place of this game's six.
  life: [
    ['of the Jackal to of the Whale', 1, 100, 'tors,belt,amul,phlm,circ'],
    ['of the Jackal to of the Colosuss', 1, 60, 'shld,pelt'],
    ['of the Jackal to of the Mammoth', 1, 40, 'club,hamm,mace,ring,helm'],
  ],
  // HOR-313: magicsuffix.txt group 19 (regen), in D2's points.
  replenishLife: [
    ['of Regeneration (to level 9)', 2, 2, 'amul,circ'],
    ['of Regeneration', 3, 5, 'scep,belt,ring,amul,circ | shld,glov | tors,weap,boot -scep'],
    ['of Regrowth', 6, 10, 'scep,amul,circ | belt,ring'],
    ['of Revivification', 11, 15, 'scep,amul,circ'],
  ],
  // magicsuffix.txt group 9 (cast1, cast3).
  fcr: [
    ['of the Apprentice', 10, 10, 'rod,ring,amul,orb,circ'],
    ['of the Magus', 20, 20, 'rod,orb,circ -scep'],
  ],
  // HOR-313: magicsuffix.txt groups 1 (red-dmg), 2 (red-mag), 6 (thorns), 8 (block, block2), 25 (light with att or
  // att%), 29 (res-pois-len) and 41 (hp/lvl, mana/lvl), magicprefix.txt group 112 (light) and 115's Mnemonic.
  damageReduced: [
    ['of Health to of Life Everlasting', 1, 25, 'tors,shld,ring,amul,circ'],
    ['of Protection to of Anima', 2, 15, 'tors,shld,circ'],
  ],
  magicReduced: [
    ['of Warding to of Negation', 1, 6, 'tors,shld,ring,amul,orb,circ'],
    ['of the Sentinel to of Negation', 2, 6, 'tors,shld,circ'],
  ],
  thorns: [
    ['of Thorns, of Spikes', 1, 6, 'tors,shld,belt,circ'],
    ['of Razors, of Swords', 7, 20, 'tors,shld,circ'],
  ],
  block: [['of Blocking, of Deflecting', 10, 20, 'shld']],
  fasterBlock: [['of Blocking, of Deflecting', 15, 30, 'shld']],
  lightRadius: [
    ['Glimmering, Glowing', 1, 2, 'armo,wand,staf,ring,amul,orb'],
    ['of Light', 1, 1, 'armo,rod,ring,amul'],
    ['of Radiance', 3, 3, 'rod,miss,ring,amul,helm'],
    ['of the Sun', 5, 5, 'rod,miss,glov,ring,amul,helm'],
  ],
  attackRating: [['of the Sun', 5, 5, 'rod,miss,glov,ring,amul,helm']],
  poisonLength: [
    ['of Remedy', 25, 25, 'armo,ring,amul,circ'],
    ['of Amelioration, of Defiance', 50, 75, 'tors,shld,amul,circ'],
  ],
  lifePerLevel: [
    ['of the Kraken', 6, 6, 'tors,amul,pelt,phlm'],
    ['of the Elephant', 4, 4, 'circ,pelt'],
  ],
  // HOR-1023: D2's per-level prefixes, their mod1param (and Trump's mod2param): magicprefix.txt group 105's Gritty
  // (dmg/lvl 6), group 111's Trump (dmg/lvl 4, att/lvl 33), Hawkeye (att/lvl 12) and Visionary (att%/lvl 2), group
  // 101's Paleocene (ac/lvl 24 on body armour, 4 on the rest).
  maxDamagePerLevel: [['Gritty, Trump', 4, 6, 'weap -staf,wand,orb']],
  attackRatingPerLevel: [['Trump, Hawkeye', 12, 33, 'weap -staf,wand,orb']],
  attackRatingPercentPerLevel: [['Visionary', 2, 2, 'helm,miss']],
  defensePerLevel: [
    ['Paleocene', 24, 24, 'tors'],
    ['Paleocene', 4, 4, 'glov,boot,belt,shld'],
  ],
  manaPerLevel: [
    ['Mnemonic', 6, 6, 'helm'],
    ['of Memory', 6, 6, 'circ,amul,pelt'],
    ['of the Elephant', 2, 2, 'circ,pelt'],
  ],
  // HOR-258: magicsuffix.txt group 35 (move1-3): of Pacing, Haste, Speed, then the boots' Acceleration and Traveling.
  frw: [
    ['of Pacing, Haste, Speed', 10, 30, 'boot,circ'],
    ['of Acceleration, of Traveling', 30, 40, 'boot'],
  ],
  // HOR-258: magicprefix.txt group 101 (ac%), Sturdy 10-20 to Godly 101-200.
  enhancedDefense: [['Sturdy to Godly', 10, 200, 'armo']],
  // magicprefix.txt group 115 (mana).
  mana: [
    ["Lizard's", 1, 5, 'armo,ring,amul,rod,orb -boot,glov'],
    ["Snake's, Serpent's", 5, 20, 'shld,rod,belt,ring,amul,circ'],
    ["Serpent's", 11, 20, 'tors,boot,glov,weap,orb -rod'],
    ["Drake's to Bahamut's", 21, 120, 'rod,ring,amul,orb,circ'],
    ["Dragon's", 31, 40, 'tors,boot,glov'],
  ],
  // magicprefix.txt group 116 (res-all) on all four, and 117-120 on each element's own.
  fireResist: [...resAll(), ...resRows()],
  coldResist: [...resAll(), ...resRows()],
  lightningResist: [...resAll(), ...resRows()],
  poisonResist: [...resAll(), ...resRows()],
  // magicsuffix.txt groups 31 (str), 17 (dex) and 23 (enr).
  strength: [
    ['of Strength to of Atlus', 1, 30, 'amul,belt,club,hamm,circ'],
    ['of Strength to of the Titan', 1, 20, 'ring,scep,mace,tors'],
    ['of Strength to of the Giant', 1, 15, 'mele,glov,shld -blun'],
  ],
  dexterity: [
    ['of Dexterity to of Nirvana', 1, 30, 'amul,miss,circ'],
    ['of Dexterity to of Perfection', 1, 20, 'ring,glov'],
    ['of Dexterity to of Precision', 1, 15, 'tors,boot -glov'],
    ['of Dexterity', 1, 1, 'boot,glov'],
  ],
  energy: [
    ['of Energy to of Enlightenment', 1, 30, 'amul,orb,circ,wand,staf'],
    ['of Energy to of Wizardry', 1, 20, 'ring'],
    ['of Energy to of Sorcery', 1, 15, 'helm,scep'],
  ],
  // HOR-313: magicsuffix.txt group 21 (gold%).
  goldFind: [
    ['of Greed', 25, 40, 'ring,amul,circ'],
    ['of Wealth', 41, 80, 'boot,glov,belt,amul,circ'],
  ],
  pickup: [['of Attraction', 20, 30, 'ring,amul,circ']],
  // HOR-227's: D2's weapon affixes, their D2 ranges (mod1min-mod1max; an element's max damage mod2min-mod2max).
  // magicprefix.txt group 105 (dmg%).
  enhancedDamage: [
    ['Jagged, Deadly', 10, 30, 'weap,circ -staf,wand,orb'],
    ['Vicious to Cruel', 31, 300, 'weap -staf,wand,orb'],
    // HOR-232: magicprefix.txt group 111's mod2 (dmg%), Sharp 10-20 to Grandmaster's 151-200.
    ["Sharp to Grandmaster's", 10, 200, 'weap -staf,wand,orb'],
  ],
  // magicsuffix.txt groups 14 (dmg-max) and 15 (dmg-min).
  maxDamage: [
    ['of Craftsmanship', 1, 1, 'weap,ring,amul -wand,staf,orb'],
    ['of Quality to of Evisceration', 2, 63, 'weap -wand,staf,orb'],
    // HOR-230: of Maiming's other row; the circlets' of Craftsmanship 1-2, 2-3, 4-5, of Quality 6-7, 7-8, of Maiming
    // 9-10, 11-12.
    ['of Maiming', 3, 4, 'shld,ring,amul'],
    ['of Craftsmanship to of Maiming', 1, 12, 'circ'],
  ],
  minDamage: [
    ['of Worth to of Transcendence', 1, 20, 'weap -staf,wand,orb'],
    // HOR-230: of Worth 2-3, of Measure 4-5, of Excellence 6-9, of Performance 10-13.
    ['of Worth to of Performance', 2, 13, 'ring,amul,circ'],
  ],
  // magicsuffix.txt groups 27 (lifesteal), 28 (manasteal) and 7 (swing1-3).
  lifeLeech: [
    ['of the Leech', 4, 5, 'weap -orb'],
    ['of the Locust, of the Lamprey', 6, 9, 'mele -orb'],
    // HOR-230: of the Leech 3-4, of the Locust 5-6, of the Lamprey 7-8 on rings and circlets; of the Leech 3 on gloves;
    // of the Leech 2-3, of the Locust 4-5, of the Lamprey 6 on amulets.
    ['of the Leech to of the Lamprey', 3, 8, 'ring,circ'],
    ['of the Leech', 3, 3, 'glov'],
    ['of the Leech to of the Lamprey', 2, 6, 'amul'],
  ],
  manaLeech: [
    ['of the Bat', 4, 5, 'weap -orb'],
    ['of the Wraith, of the Vampire', 6, 9, 'mele'],
    // HOR-230: of the Bat 3-4, of the Wraith 5-6, of the Vampire 7-8 on amulets and circlets; of the Bat 3 on gloves; of
    // the Bat 2-3, of the Wraith 4-5, of the Vampire 6 on rings.
    ['of the Bat to of the Vampire', 3, 8, 'amul,circ'],
    ['of the Bat', 3, 3, 'glov'],
    ['of the Bat to of the Vampire', 2, 6, 'ring'],
  ],
  attackSpeed: [
    ['of Readiness, of Alacrity', 10, 20, 'weap -wand,orb'],
    ['of Swiftness, of Quickness', 30, 40, 'mele -wand,staf,orb'],
    // HOR-230: the gloves' of Readiness 10 and of Alacrity 20.
    ['of Readiness, of Alacrity', 10, 20, 'glov'],
  ],
  // HOR-230. magicprefix.txt group 110 (att): Bronze 10-20; Iron 21-40 to Platinum 101-120; Meteoric 121-150, Strange
  // 151-300, Weird 301-450.
  attackRatingPoints: [
    ['Bronze', 10, 20, 'weap,ring,glov,amul,circ -staf,wand,orb'],
    ['Iron to Platinum', 21, 120, 'weap,ring,circ -staf,wand,orb'],
    ['Meteoric to Weird', 121, 450, 'weap -staf,wand,orb'],
    // HOR-232: magicprefix.txt group 111's mod1 (att), Sharp 10-20 to Grandmaster's 251-300.
    ["Sharp to Grandmaster's", 10, 300, 'weap -staf,wand,orb'],
    // HOR-313: magicsuffix.txt group 25's mod2 (att): of Light 10 (to level 5) and 15, of Radiance 30.
    ['of Light', 10, 15, 'armo,rod,ring,amul'],
    ['of Radiance', 30, 30, 'rod,miss,ring,amul,helm'],
  ],
  // HOR-230. dmg-pois, mod1min (= mod1max) a frame's poison in 256ths and mod1param its length. magicprefix.txt group
  // 140: Septic 31 over 50, Envenomed 41 over 75, Corosive 205 over 100, Toxic 308 over 125, Pestilent 470 over 150.
  // magicsuffix.txt group 16: of Blight 8 over 50 (maxlevel 4), of Blight 24 over 75, of Venom 54 over 100, of
  // Pestilence 103 over 125, of Anthrax 171 over 150, and the jewellery's of Blight 171 over 75.
  poisonMinDamage: [
    ['Septic', 31, 31, 'weap,circ', 50],
    ['Envenomed', 41, 41, 'weap', 75],
    ['Corosive', 205, 205, 'weap', 100],
    ['Toxic', 308, 308, 'weap', 125],
    ['Pestilent', 470, 470, 'weap', 150],
    ['of Blight', 8, 8, 'weap -scep,staf,orb', 50],
    ['of Blight', 24, 24, 'weap,circ -rod,orb', 75],
    ['of Venom', 54, 54, 'weap,circ -rod,orb', 100],
    ['of Pestilence', 103, 103, 'weap,circ -rod,orb', 125],
    ['of Anthrax', 171, 171, 'weap -rod,orb', 150],
    ['of Blight', 171, 171, 'ring,amul', 75],
  ],
  // HOR-235: dmg-pois's poisonmaxdam (mod1max) beside it, without the length.
  poisonMaxDamage: [
    ['Septic', 31, 31, 'weap,circ'],
    ['Envenomed', 41, 41, 'weap'],
    ['Corosive', 205, 205, 'weap'],
    ['Toxic', 308, 308, 'weap'],
    ['Pestilent', 470, 470, 'weap'],
    ['of Blight', 8, 8, 'weap -scep,staf,orb'],
    ['of Blight', 24, 24, 'weap,circ -rod,orb'],
    ['of Venom', 54, 54, 'weap,circ -rod,orb'],
    ['of Pestilence', 103, 103, 'weap,circ -rod,orb'],
    ['of Anthrax', 171, 171, 'weap -rod,orb'],
    ['of Blight', 171, 171, 'ring,amul'],
  ],
  // magicprefix.txt groups 137-139 and magicsuffix.txt 10, 12 and 13: an element's min and max damage.
  // HOR-230 adds magicsuffix.txt's of Frost 1/3-6 on belts and amulets, of Flame 1/2-6 on gloves, rings and amulets,
  // and of Shock 1/11-23 on boots, rings and amulets.
  fireMinDamage: [
    ['of Flame (gloves, rings, amulets)', 1, 1, 'glov,ring,amul'],
    ['of Flame to of Burning', 1, 9, 'weap -wand,orb'],
    ['of Incineration', 10, 20, 'mele -wand,orb'],
    ['Ember', 16, 25, 'weap,circ'],
    ['Smoldering to Scorching', 26, 170, 'weap'],
  ],
  fireMaxDamage: [
    ['of Flame (gloves, rings, amulets)', 2, 6, 'glov,ring,amul'],
    ['of Flame to of Burning', 2, 20, 'weap -wand,orb'],
    ['of Incineration', 21, 75, 'mele -wand,orb'],
    ['Ember', 31, 60, 'weap,circ'],
    ['Smoldering to Scorching', 61, 240, 'weap'],
  ],
  coldMinDamage: [
    ['of Frost (belts, amulets)', 1, 1, 'belt,amul'],
    ['of Frost to of the Glacier', 1, 4, 'weap -wand,orb'],
    ['of Winter', 5, 9, 'mele -wand,orb'],
    ['Snowflake', 6, 9, 'weap,circ'],
    ['Shivering to Hibernal', 10, 45, 'weap'],
  ],
  coldMaxDamage: [
    ['of Frost (belts, amulets)', 3, 6, 'belt,amul'],
    ['of Frost to of the Glacier', 1, 15, 'weap -wand,orb'],
    ['of Winter', 16, 50, 'mele -wand,orb'],
    ['Snowflake', 19, 30, 'weap,circ'],
    ['Shivering to Hibernal', 31, 140, 'weap'],
  ],
  lightningMinDamage: [
    ['of Shock (boots, rings, amulets)', 1, 1, 'boot,ring,amul'],
    ['of Shock to of Thunder', 1, 1, 'weap -wand,orb'],
    ['of Storms', 1, 6, 'mele -wand,orb'],
    ['Static', 1, 1, 'weap,circ'],
    ['Glowing to Shocking', 1, 1, 'weap'],
  ],
  lightningMaxDamage: [
    ['of Shock (boots, rings, amulets)', 11, 23, 'boot,ring,amul'],
    ['of Shock to of Thunder', 3, 40, 'weap -wand,orb'],
    ['of Storms', 41, 120, 'mele -wand,orb'],
    ['Static', 49, 120, 'weap,circ'],
    ['Glowing to Shocking', 121, 480, 'weap'],
  ],
};

/** HOR-258's res-all rows (magicprefix.txt group 116): shields', amulets' and circlets', rings'. */
function resAll(): [string, number, number, string][] {
  return [
    ['Shimmering to Chromatic', 3, 30, 'shld | amul,circ'],
    ['Shimmering to Scintillating', 3, 15, 'ring'],
  ];
}
/** Each element's own (groups 117-120): the first levels' 5, then 5-10 to 31-40, and the weapons' rows. */
function resRows(): [string, number, number, string][] {
  return [
    ['Azure, Crimson, Tangerine, Beryl (to level 4)', 5, 5, 'armo,ring,amul,orb,circ'],
    ['Azure, Crimson, Tangerine, Beryl', 5, 10, 'armo,weap,ring,amul,orb,circ'],
    ['Lapis to Cobalt and the rest', 11, 30, 'armo,ring,amul,orb,circ | weap -orb'],
    ['Sapphire, Ruby, Amber, Emerald', 31, 40, 'rod,boot,amul,orb,circ'],
  ];
}

/** The class a mod's stat is for (a skill tab's, a class's skills'), or null. */
const classOf = (mod: Mod) => treeOfStat(mod.stat)?.cls ?? classOfStat(mod.stat);

/** Every magic and rare roll on every base for every class, at a late minute and item level so every affix can come. */
function everyRoll(per = 6) {
  const items: { item: Item; base: BaseRow; cls: ClassName }[] = [];
  let seed = 1;
  for (const base of BASES) {
    for (const cls of CLASSES) {
      for (let i = 0; i < per; i++) {
        seedRandom(seed++);
        const item = rollBase(base.name, i % 2 ? 'rare' : 'magic', 40, 85, cls);
        items.push({ item, base, cls });
      }
    }
  }
  return items;
}
const ROLLS = everyRoll();

/**
 * HOR-230's: many magic and rare rolls of the armour and jewellery its rows are for, and of a weapon and a sceptre, at
 * item levels from low to the top, one seed for the lot (consecutive seeds' first draws go together).
 */
function moreRolls(per = 150) {
  const items: { item: Item; base: BaseRow }[] = [];
  seedRandom(230);
  const jewellery = ['Ring', 'Amulet', 'Circlet', 'Coronet', 'Tiara', 'Diadem'];
  const armour = ['Leather Gloves', 'Chain Gloves', 'Sash', 'Spiderweb Sash', 'Boots', 'Battle Boots', 'Buckler', 'Kite Shield', 'Chain Mail'];
  for (const name of [...jewellery, ...armour, 'Short Sword', 'Grand Scepter', 'Short Bow']) {
    const base = BASES.find((b) => b.name === name)!;
    for (const ilvl of [10, 30, 50, 70, 90, 99]) {
      for (let i = 0; i < per; i++) items.push({ item: rollBase(name, i % 3 ? 'magic' : 'rare', 40, ilvl, CLASSES[i % 7]), base });
    }
  }
  return items;
}
const MORE_ROLLS = moreRolls();

describe("itemtypes.txt's hierarchy", () => {
  test('a type is what its Equiv columns make it, all the way up', () => {
    expect(isItemType('abow', 'bow')).toBe(true);
    expect(isItemType('abow', 'miss')).toBe(true);
    expect(isItemType('abow', 'weap')).toBe(true);
    expect(isItemType('abow', 'amaz')).toBe(true);
    expect(isItemType('ajav', 'spea')).toBe(true);
    expect(isItemType('h2h2', 'h2h')).toBe(true);
    expect(isItemType('head', 'shld')).toBe(true);
    expect(isItemType('phlm', 'helm')).toBe(true);
    expect(isItemType('circ', 'helm')).toBe(true);
    expect(isItemType('scep', 'rod')).toBe(true);
    expect(isItemType('wand', 'blun')).toBe(true);
  });

  test("and nothing it isn't: a throwing axe is no spear and no missile weapon, an axe no bow", () => {
    expect(isItemType('taxe', 'axe')).toBe(true);
    expect(isItemType('taxe', 'spea')).toBe(false);
    expect(isItemType('taxe', 'miss')).toBe(false);
    expect(isItemType('axe', 'miss')).toBe(false);
    expect(isItemType('axe', 'spea')).toBe(false);
    expect(isItemType('swor', 'rod')).toBe(false);
    expect(isItemType('orb', 'rod')).toBe(false);
    // magicprefix.txt's "staff" is no item type: nothing is one.
    expect(isItemType('staf', 'staff')).toBe(false);
  });
});

/** The item type a base's affixes go by: its own, a quiver's weapon's (HOR-715, items.ts affixType). */
const affixType = (base: BaseRow) => base.quiverOf ?? base.itype;

describe('affixes on their D2 item types', () => {
  test('every class skill mod is on a base its rows allow, and on no other class base', () => {
    let checked = 0;
    for (const { item, base, cls } of ROLLS) {
      for (const mod of item.mods) {
        const of = classOf(mod);
        if (!of) continue;
        checked++;
        const where = `${item.name} (${base.name}, ${base.itype}) for the ${cls}`;
        // Another class's base rolls only its own class's; anyone's rolls the finder's.
        expect(of, where).toBe(base.cls ?? cls);
        if (mod.auto) {
          expect(AUTOMAGIC_TABS[base.itype], where).toBe(mod.stat);
          continue;
        }
        const tree = treeOfStat(mod.stat);
        const spec = tree ? TAB_ROWS[tree.cls][tree.page - 1] : CLASS_SKILL_ROWS[of];
        expect(allows(spec, affixType(base)), `${where}: ${mod.stat}`).toBe(true);
      }
    }
    expect(checked).toBeGreaterThan(1000);
  });

  test("every other affix is on a base its name's rows allow", () => {
    for (const { item, base } of [...ROLLS, ...MORE_ROLLS]) {
      for (const mod of item.mods) {
        if (mod.implicit || mod.auto || classOf(mod)) continue;
        const candidates = (AFFIX_ROWS[mod.stat] ?? []).filter(([, min, max, , length]) => mod.value >= min && mod.value <= max && mod.length === length);
        expect(
          candidates.some(([, , , spec]) => allows(spec, affixType(base))),
          `${item.name} (${base.name}, ${base.itype}): ${mod.stat} ${mod.value}`,
        ).toBe(true);
      }
    }
  });

  test('no axe, sword, mace or caster weapon carries an Amazon skill mod, nor any of another class', () => {
    for (const { item, base } of ROLLS) {
      const classes = item.mods.flatMap((mod) => classOf(mod) ?? []);
      if (['axe', 'taxe', 'swor', 'mace', 'club', 'hamm', 'wand', 'staf', 'scep', 'orb', 'h2h', 'h2h2', 'knif', 'tkni', 'pole'].includes(base.itype)) {
        expect(classes, `${item.name} (${base.name})`).not.toContain('amazon');
      }
      // Amazon tabs only on missile weapons, spears, gloves, amulets and circlets; and her bows' and javelins' own.
      if (classes.includes('amazon')) expect(['bow', 'abow', 'xbow', 'jave', 'ajav', 'spea', 'aspe', 'glov', 'amul', 'circ']).toContain(affixType(base));
    }
  });

  test("HOR-223's finds: a Double Axe or a Throwing Axe never rolls Bow and Crossbow or Javelin and Spear Skills", () => {
    for (const name of ['Double Axe', 'Throwing Axe']) {
      for (let seed = 1; seed <= 400; seed++) {
        seedRandom(seed);
        const item = rollBase(name, 'rare', 30, 60, 'amazon');
        expect(item.mods.map((mod) => mod.stat)).not.toContain(treeStat('amazon', 1));
        expect(item.mods.map((mod) => mod.stat)).not.toContain(treeStat('amazon', 3));
        expect(item.mods.map((mod) => mod.stat)).not.toContain(classSkillStat('amazon'));
      }
    }
  });

  test('a magic or rare item names only affixes its base takes', () => {
    // An element's max damage comes with its min, res-all's four resistances and group 111's two mods together: one
    // affix each (affixMods).
    for (const { item } of ROLLS) expect(itemAffixes(item).length, item.name).toBe(affixMods(item).length);
  });
});

describe("automagic.txt's mods", () => {
  test("an Amazon bow, spear or javelin always comes with +1 to +3 to its own skill tab, white or not", () => {
    // By its affix level (HOR-1021): +2 from 40, +3 from 60, as automagic.txt's Bowyer's and Archer's levels.
    for (const base of BASES.filter((b) => b.itype in AUTOMAGIC_TABS)) {
      for (const ilvl of [10, 45, 85]) {
        const alvl = affixLevel(base, ilvl);
        seedRandom(ilvl);
        const item = rollBase(base.name, 'normal', 30, ilvl, 'paladin');
        const auto = item.mods.filter((mod) => mod.auto);
        expect(auto.map((mod) => mod.stat), base.name).toEqual([AUTOMAGIC_TABS[base.itype]]);
        expect(auto[0].value, `${base.name} at affix level ${alvl}`).toBeLessThanOrEqual(alvl >= 60 ? 3 : alvl >= 40 ? 2 : 1);
      }
    }
  });

  test('an auric shield has all resistances or Attack Rating with Enhanced Damage, an orb life or mana', () => {
    for (let seed = 1; seed <= 50; seed++) {
      seedRandom(seed);
      const shield = rollBase('Sacred Targe', 'magic', 30, 85, 'paladin').mods.filter((mod) => mod.auto).map((mod) => mod.stat);
      expect([['fireResist', 'coldResist', 'lightningResist', 'poisonResist'], ['attackRatingPoints', 'enhancedDamage']]).toContainEqual(shield);
      const orb = rollBase('Eagle Orb', 'magic', 30, 85, 'sorceress').mods.filter((mod) => mod.auto).map((mod) => mod.stat);
      // An orb's mana reads "+N to Mana" now, which does the Faster Cast Rate it did (HOR-258).
      expect([['life'], ['mana']]).toContainEqual(orb);
    }
  });

  test('an automagic tab and a prefix on the same tab read as one line, added up', () => {
    let found = false;
    for (let seed = 1; seed <= 300 && !found; seed++) {
      seedRandom(seed);
      const item = rollBase('Matriarchal Bow', 'magic', 30, 85, 'amazon');
      const tabs = item.mods.filter((mod) => mod.stat === treeStat('amazon', 1));
      if (tabs.length < 2) continue;
      found = true;
      const total = tabs.reduce((sum, mod) => sum + mod.value, 0);
      const lines = describeItem(item, 'amazon').lines.filter((line) => line.text.includes('Bow and Crossbow Skills'));
      expect(lines.map((line) => line.text)).toEqual([`+${total} to Bow and Crossbow Skills (Amazon Only)`]);
    }
    expect(found).toBe(true);
  });
});

describe('the base table', () => {
  test("each base's D2 code is the one the extractor draws its art from", () => {
    // The charms' too (HOR-1367).
    for (const base of baseList()) expect(EXTRACTED[base.name], base.name).toBe(base.code);
    expect(Object.keys(EXTRACTED).sort()).toEqual(baseList().map((b) => b.name).sort());
  });

  // weapons.txt / armor.txt NormCode, UberCode and UltraCode of each class's own item types, and circlets.
  const TIERS: Record<string, [normal: string[], exceptional: string[], elite: string[]]> = {
    abow: [['am1', 'am2'], ['am6', 'am7'], ['amb', 'amc']],
    aspe: [['am3', 'am4'], ['am8', 'am9'], ['amd', 'ame']],
    ajav: [['am5'], ['ama'], ['amf']],
    orb: [['ob1', 'ob2', 'ob3', 'ob4', 'ob5'], ['ob6', 'ob7', 'ob8', 'ob9', 'oba'], ['obb', 'obc', 'obd', 'obe', 'obf']],
    wand: [['wnd', 'ywn', 'bwn', 'gwn'], ['9wn', '9yw', '9bw', '9gw'], ['7wn', '7yw', '7bw', '7gw']],
    head: [['ne1', 'ne2', 'ne3', 'ne4', 'ne5'], ['ne6', 'ne7', 'ne8', 'ne9', 'nea'], ['neb', 'neg', 'ned', 'nee', 'nef']],
    scep: [['scp', 'gsc', 'wsp'], ['9sc', '9qs', '9ws'], ['7sc', '7qs', '7ws']],
    ashd: [['pa1', 'pa2', 'pa3', 'pa4', 'pa5'], ['pa6', 'pa7', 'pa8', 'pa9', 'paa'], ['pab', 'pac', 'pad', 'pae', 'paf']],
    phlm: [['ba1', 'ba2', 'ba3', 'ba4', 'ba5'], ['ba6', 'ba7', 'ba8', 'ba9', 'baa'], ['bab', 'bac', 'bad', 'bae', 'baf']],
    pelt: [['dr1', 'dr2', 'dr3', 'dr4', 'dr5'], ['dr6', 'dr7', 'dr8', 'dr9', 'dra'], ['drb', 'drc', 'drd', 'dre', 'drf']],
    h2h: [['ktr', 'wrb', 'axf', 'ces', 'clw', 'btl', 'skr'], ['9ar', '9wb', '9xf'], []],
    h2h2: [[], ['9cs', '9lw', '9tw', '9qr'], ['7ar', '7wb', '7xf', '7cs', '7lw', '7tw', '7qr']],
    circ: [['ci0', 'ci1'], ['ci2'], ['ci3']],
  };
  test("every class base D2 has, normal, exceptional and elite, is in, each its class's", () => {
    const codes = new Map(BASES.map((b) => [b.code, b]));
    for (const [itype, tiers] of Object.entries(TIERS)) {
      for (const code of tiers.flat()) {
        const base = codes.get(code);
        expect(base, `${itype} ${code}`).toBeDefined();
        expect(base!.itype).toBe(itype);
      }
    }
    const classOfType: Record<string, ClassName> = {
      abow: 'amazon',
      aspe: 'amazon',
      ajav: 'amazon',
      orb: 'sorceress',
      head: 'necromancer',
      ashd: 'paladin',
      phlm: 'barbarian',
      pelt: 'druid',
      h2h: 'assassin',
      h2h2: 'assassin',
    };
    for (const base of BASES) expect(base.cls, base.name).toBe(classOfType[base.itype]);
  });

  test("a class base's tier is its weapons.txt / armor.txt column's: normal, exceptional, elite", () => {
    const codes = new Map(BASES.map((b) => [b.code, b]));
    for (const tiers of Object.values(TIERS)) tiers.forEach((list, tier) => list.forEach((code) => expect(codes.get(code)!.tier, code).toBe(tier)));
  });

  // HOR-220: weapons.txt / armor.txt NormCode → UberCode, UltraCode of anyone's bases in the game.
  const ANYONES: Record<string, [exceptional: string, elite: string]> = {
    buc: ['xuc', 'uuc'], cap: ['xap', 'uap'], chn: ['xhn', 'uhn'], hlm: ['xlm', 'ulm'], kit: ['xit', 'uit'], lbl: ['zlb', 'ulc'],
    lbt: ['xlb', 'ulb'], lea: ['xea', 'uea'], lgl: ['xlg', 'ulg'], lrg: ['xrg', 'urg'], mbt: ['xmb', 'umb'], mgl: ['xmg', 'umg'],
    msk: ['xsk', 'usk'], qui: ['xui', 'uui'], skp: ['xkp', 'ukp'], sml: ['xml', 'uml'], tbl: ['ztb', 'utc'], tgl: ['xtg', 'utg'],
    vbt: ['xvb', 'uvb'], vgl: ['xvg', 'uvg'], ltp: ['xtp', 'utp'], bsh: ['xsh', 'ush'], tbt: ['xtb', 'utb'],
    '2ax': ['92a', '72a'], '2hs': ['92h', '72h'], axe: ['9ax', '7ax'], bal: ['9b8', '7b8'], bsd: ['9bs', '7bs'], bst: ['8bs', '6bs'],
    btx: ['9bt', '7bt'], cbw: ['8cb', '6cb'], clb: ['9cl', '7cl'], clm: ['9cm', '7cm'], cst: ['8cs', '6cs'], fla: ['9fl', '7fl'],
    gax: ['9ga', '7ga'], gis: ['9gs', '7gs'], gix: ['9gi', '7gi'], glv: ['9gl', '7gl'], gsd: ['9gd', '7gd'], hax: ['9ha', '7ha'],
    hbw: ['8hb', '6hb'], jav: ['9ja', '7ja'], lax: ['9la', '7la'], lbw: ['8lb', '6lb'], lsd: ['9ls', '7ls'], lst: ['8ls', '6ls'],
    lwb: ['8lw', '6lw'], mac: ['9ma', '7ma'], mst: ['9mt', '7mt'], pil: ['9pi', '7pi'], sbb: ['8s8', '6s7'], sbw: ['8sb', '6sb'],
    scm: ['9sm', '7sm'], ssd: ['9ss', '7ss'], ssp: ['9s9', '7s7'], sst: ['8ss', '6ss'], swb: ['8sw', '6sw'], tax: ['9ta', '7ta'],
    wax: ['9wa', '7wa'], whm: ['9wh', '7wh'], wsd: ['9wd', '7wd'], wst: ['8ws', '6ws'], crs: ['9cr', '7cr'],
  };
  test("HOR-220: every anyone's base in the game has its exceptional and elite tiers, of its type and kind", () => {
    const codes = new Map(BASES.map((b) => [b.code, b]));
    for (const [normal, [exceptional, elite]] of Object.entries(ANYONES)) {
      const base = codes.get(normal)!;
      expect(base, normal).toBeDefined();
      expect(base.tier, normal).toBe(0);
      for (const [code, tier] of [[exceptional, 1], [elite, 2]] as const) {
        const upper = codes.get(code)!;
        expect(upper, `${normal} → ${code}`).toBeDefined();
        expect(upper.tier, code).toBe(tier);
        expect([upper.type, upper.kind, upper.cls], code).toEqual([base.type, base.kind, base.cls]);
        expect(upper.qlvl, code).toBeGreaterThan(base.qlvl);
      }
    }
  });

  test("HOR-220's bases are drawn with the art of a base from before, of the same type and kind, until extracted", () => {
    const byName = new Map(BASES.map((b) => [b.name, b]));
    const added = BASES.filter((b) => b.art);
    expect(added.length).toBe(120);
    for (const base of added) {
      const source = byName.get(base.art!)!;
      expect(source, base.name).toBeDefined();
      expect(source.art, base.name).toBeUndefined();
      expect([source.type, source.kind], base.name).toEqual([base.type, base.kind]);
      expect(artBase(base.name)).toBe(source.name);
    }
    expect(artBase('Short Sword')).toBe('Short Sword');
  });
});

// HOR-259: weapons.txt / armor.txt NormCode → UberCode, UltraCode of the lines it added, by kind or slot.
const REFINED: Record<string, Record<string, [exceptional: string, elite: string]>> = {
  crossbow: { lxb: ['8lx', '6lx'], hxb: ['8hx', '6hx'] },
  spear: { spr: ['9sr', '7sr'], pik: ['9p9', '7p7'] },
  javelin: { tsp: ['9ts', '7ts'] },
  dagger: { dgr: ['9dg', '7dg'], bld: ['9bl', '7bl'], tkf: ['9tk', '7tk'] },
  polearm: { bar: ['9b7', '7o7'], hal: ['9h9', '7h7'] },
  body: { stu: ['xtu', 'utu'], spl: ['xpl', 'upl'], fld: ['xld', 'uld'] },
  head: { ghm: ['xhm', 'uhm'], crn: ['xrn', 'urn'] },
  shield: { tow: ['xow', 'uow'], gts: ['xts', 'uts'] },
  gloves: { hgl: ['xhg', 'uhg'] },
  belt: { vbl: ['zvb', 'uvc'], mbl: ['zmb', 'umc'], hbl: ['zhb', 'uhc'] },
  boots: { hbt: ['xhb', 'uhb'] },
};
// The normal bases it skipped as near duplicates of a line in (docs/items/2026-10-15-bases.md). HOR-866 brought each
// in with its line, for D2's uniques on them (tests/uniquesCoverage.test.ts).
const SKIPPED = ['mxb', 'rxb', 'tri', 'brn', 'spt', 'dir', 'kri', 'bkf', 'vou', 'scy', 'pax', 'wsc', 'hla', 'rng', 'scl', 'brs', 'plt', 'gth', 'ful', 'aar', 'fhl', 'bhm', 'spk'];

describe('HOR-259: the weapon kinds class skills use and the armour ladders, refined', () => {
  const codes = new Map(BASES.map((b) => [b.code, b]));
  const lineOf = (lines: Record<string, [string, string]>) => Object.entries(lines).flatMap(([normal, upper]) => [normal, ...upper]);
  const added = Object.values(REFINED).flatMap(lineOf);

  test("each line is in at its three tiers, anyone's, of its kind or slot, climbing in qlvl", () => {
    for (const [kind, lines] of Object.entries(REFINED)) {
      for (const [normal, [exceptional, elite]] of Object.entries(lines)) {
        const tiers = [normal, exceptional, elite].map((code) => codes.get(code)!);
        tiers.forEach((base, tier) => {
          expect(base, `${kind} ${normal}`).toBeDefined();
          expect(base.tier, base.name).toBe(tier);
          expect(base.cls, base.name).toBeUndefined();
          expect(base.kind ?? base.type, base.name).toBe(kind);
        });
        expect(tiers[1].qlvl).toBeGreaterThan(tiers[0].qlvl);
        expect(tiers[2].qlvl).toBeGreaterThan(tiers[1].qlvl);
      }
    }
    expect(added.length).toBe(66);
    for (const code of SKIPPED) expect(codes.has(code), code).toBe(true);
  });

  test('each is drawn with its own art, extracted under its own name', () => {
    for (const code of added) {
      const base = codes.get(code)!;
      expect(base.art, base.name).toBeUndefined();
      expect(artBase(base.name)).toBe(base.name);
      expect(EXTRACTED[base.name], base.name).toBe(code);
    }
  });

  // Which classes find each kind as their own (WIELDS): the D2 rows of their skill tabs and class skills, or a mastery.
  const WIELDERS: Record<string, ClassName[]> = {
    crossbow: ['amazon'],
    spear: ['amazon', 'barbarian'],
    javelin: ['amazon'],
    dagger: ['necromancer'],
    polearm: ['barbarian'],
  };
  test("a weapon kind suits the classes whose skills use it, and is another hero's for the rest", () => {
    for (const [kind, wielders] of Object.entries(WIELDERS)) {
      for (const code of lineOf(REFINED[kind])) {
        const base = codes.get(code)!;
        for (const cls of CLASSES) {
          const item = rollBase(base.name, 'normal', 30, 85, cls);
          expect(suitsClass(item, cls), `${base.name} for the ${cls}`).toBe(wielders.includes(cls));
        }
      }
    }
  });

  test("class skill mods roll on the new kinds as D2's rows allow", () => {
    const rolled = (name: string, cls: ClassName) => {
      const stats = new Set<string>();
      for (let seed = 1; seed <= 300; seed++) {
        seedRandom(seed);
        for (const mod of rollBase(name, 'rare', 30, 85, cls).mods) stats.add(mod.stat);
      }
      return stats;
    };
    // Javelin and Spear Skills (spea,glov) on anyone's spear; Bow and Crossbow Skills (miss,glov) on a crossbow.
    expect(rolled('War Pike', 'amazon')).toContain(treeStat('amazon', 3));
    expect(rolled('Colossus Crossbow', 'amazon')).toContain(treeStat('amazon', 1));
    expect(rolled('Colossus Crossbow', 'amazon')).not.toContain(treeStat('amazon', 3));
    // Combat Skills on any weapon but a missile one or a rod; his class skills on spears, not on polearms.
    expect(rolled('Great Poleaxe', 'barbarian')).toContain(treeStat('barbarian', 1));
    expect(rolled('Great Poleaxe', 'barbarian')).not.toContain(classSkillStat('barbarian'));
    expect(rolled('War Pike', 'barbarian')).toContain(classSkillStat('barbarian'));
    // Poison and Bone Skills and his class skills on a dagger; a throwing knife takes no Poison and Bone Skills.
    expect(rolled('Bone Knife', 'necromancer')).toContain(treeStat('necromancer', 2));
    expect(rolled('Bone Knife', 'necromancer')).toContain(classSkillStat('necromancer'));
    expect(rolled('Flying Knife', 'necromancer')).not.toContain(treeStat('necromancer', 2));
  });

  test("no step of anyone's armour ladder, normal, exceptional or elite, is more than 9 qlvl", () => {
    for (const type of ['head', 'body', 'shield', 'gloves', 'belt', 'boots']) {
      for (const tier of [0, 1, 2]) {
        const qlvls = BASES.filter((b) => b.type === type && !b.cls && b.itype !== 'circ' && b.tier === tier)
          .map((b) => b.qlvl)
          .sort((a, b) => a - b);
        for (let i = 1; i < qlvls.length; i++) expect(qlvls[i] - qlvls[i - 1], `${type} tier ${tier}: ${qlvls.join(' ')}`).toBeLessThanOrEqual(9);
      }
    }
  });
});

describe('class-aware drops (HOR-145)', () => {
  test("most of a hero's drops are its own, some another hero's for the stash", () => {
    for (const cls of CLASSES) {
      seedRandom(CLASSES.indexOf(cls) + 1);
      let suits = 0;
      const n = 3000;
      for (let i = 0; i < n; i++) if (suitsClass(rollItem(i % 31, 0, { minRarity: 'magic', cls }), cls)) suits++;
      expect(suits / n, cls).toBeGreaterThan(0.75);
      expect(suits / n, cls).toBeLessThan(0.95);
    }
  });
});
