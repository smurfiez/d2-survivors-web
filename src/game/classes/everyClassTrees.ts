// Every D2 class's three skill trees: what gear's +tree skills read and roll as, for all eight classes, the Warlock's
// whether or not this extraction has him. Plain data with no import of the game's: the website's leaderboard
// (src/site/leaderboard.ts) reads a run's trees from here, so its bundle never takes in warlockInstalled.ts and the
// hosted files' URLs (d2url.ts) with it (HOR-9496). What this game plays, the Warlock's only where he's installed, is
// trees.ts (CLASS_TREES).
// The trees are skilldesc.txt's SkillPage 1-3 (the skill tree's bottom tab is page 1), and gear's
// "+N to <tree>" is magicprefix.txt's skilltab mod: its param is the class's index here times 3, plus page - 1.
import type { ClassName } from './kit.ts';

/** A skill tree: skilldesc.txt SkillPage, 1 at the skill panel's bottom tab, 3 at its top. */
export type SkillPage = 1 | 2 | 3;

export interface SkillTree {
  /** As D2's +skills gear names it (StrSklTabItem*, without the "+%d to "). */
  name: string;
  /** magicprefix.txt's skilltab prefixes for +1, +2 and +3. */
  affixes: [string, string, string];
  /**
   * The D2 item types they roll on: the prefixes' magicprefix.txt itype1-7, then after a "-" their etype1-5 (items.ts
   * reads it). All three tiers' rows have the same types.
   */
  on: string;
}

export interface ClassTrees {
  /** skills.txt charclass: also the ui.json skill icon sheet. */
  charclass: string;
  /** "(Amazon Only)" (AmaOnly), after a tree skill mod like D2's item descriptions. */
  only: string;
  /** By SkillPage: [page 1, page 2, page 3]. */
  trees: [SkillTree, SkillTree, SkillTree];
  /**
   * magicprefix.txt's class skill prefixes, "+1 to <Class> Skill Levels" and "+2 to" (Angel's and Arch-Angel's for the
   * Sorceress), and the D2 item types their rows roll on, one row to a "|" (as SkillTree's `on`).
   */
  skills: { affixes: [string, string]; on: string };
}

const tree = (name: string, affixes: [string, string, string], on: string): SkillTree => ({ name, affixes, on });
// Every class's +1 and +2 to its skills roll on amulets and circlets, and on the rows of its own weapons and armour.
const skills = (affixes: [string, string], on: string) => ({ affixes, on: `amul,circ | ${on}` });

/** In D2's class order (the skilltab param's): Amazon, Sorceress, Necromancer, Paladin, Barbarian, Druid, Assassin. */
/**
 * Every class's trees, the Warlock's whether or not this extraction has him (HOR-4429): for what reads a run of any
 * class (the leaderboards page), never for what this game plays (CLASS_TREES).
 */
export const EVERY_CLASS_TREES: Record<ClassName, ClassTrees> = {
  warlock: {
    charclass: 'war', only: '(Warlock Only)',
    trees: [
      tree('Demon Skills', ["Fiendish", "Dreadful", "Malevolent"], 'knif,grim,amul,circ'),
      tree('Eldritch Skills', ["Sullied", "Tainted", "Forbidden"], 'knif,grim,amul,circ'),
      tree('Chaos Skills', ["Chaotic", "Erratic", "Torrid"], 'knif,grim,amul,circ'),
    ],
    skills: skills(["Devil's", "Arch-Devil's"], 'knif,grim'),
  },
  amazon: {
    charclass: 'ama',
    only: '(Amazon Only)',
    trees: [
      tree('Bow and Crossbow Skills', ["Fletcher's", "Bowyer's", "Archer's"], 'miss,glov'),
      tree('Passive and Magic Skills', ["Acrobat's", "Gymnast's", "Athlete's"], 'glov,amul,circ'),
      tree('Javelin and Spear Skills', ["Harpoonist's", "Spearmaiden's", "Lancer's"], 'spea,glov'),
    ],
    skills: skills(["Maiden's", "Valkyrie's"], 'miss,spea'),
  },
  sorceress: {
    charclass: 'sor',
    only: '(Sorceress Only)',
    trees: [
      // magicprefix.txt lists "staff", which is no item type (itemtypes.txt's is "staf"), so in D2 these never roll on
      // a staff: orbs, amulets and circlets only.
      tree('Fire Skills', ['Burning', 'Blazing', 'Volcanic'], 'staff,orb,amul,circ'),
      tree('Lightning Skills', ['Sparking', 'Charged', 'Powered'], 'staff,orb,amul,circ'),
      tree('Cold Skills', ['Chilling', 'Freezing', 'Glacial'], 'staff,orb,amul,circ'),
    ],
    skills: skills(["Angel's", "Arch-Angel's"], 'staf,orb'),
  },
  necromancer: {
    charclass: 'nec',
    only: '(Necromancer Only)',
    trees: [
      tree('Curses', ['Hexing', 'Blighting', 'Accursed'], 'wand,head,amul,circ'),
      tree('Poison and Bone Skills', ['Fungal', 'Noxious', 'Venomous'], 'wand,head,amul,knif,circ -tkni'),
      tree('Summoning Skills', ["Graverobber's", 'Vodoun', "Golemlord's"], 'wand,head,amul,circ'),
    ],
    skills: skills(["Summoner's", "Necromancer's"], 'wand,knif,head'),
  },
  paladin: {
    charclass: 'pal',
    only: '(Paladin Only)',
    trees: [
      tree('Combat Skills', ['Lion Branded', 'Hawk Branded', 'Rose Branded'], 'scep,swor,mace,shld,ashd,amul,circ'),
      tree('Offensive Auras', ["Captain's", "Commander's", "Marshal's"], 'scep,swor,mace,shld,ashd,amul,circ'),
      tree('Defensive Auras', ["Preserver's", "Warder's", "Guardian's"], 'shld,ashd,amul,circ'),
    ],
    skills: skills(["Monk's", "Priest's"], 'scep,ashd | swor,mace,hamm,shld'),
  },
  barbarian: {
    charclass: 'bar',
    only: '(Barbarian Only)',
    trees: [
      tree('Combat Skills', ["Expert's", "Veteran's", "Master's"], 'phlm,weap,helm -miss,rod'),
      tree('Masteries', ['Fanatic', 'Raging', 'Furious'], 'phlm,weap,amul -miss,rod'),
      tree('Warcries', ['Sounding', 'Resonant', 'Echoing'], 'phlm,weap,amul -miss,rod'),
    ],
    skills: skills(["Slayer's", "Berserker's"], 'tkni,axe,spea,club,swor,hamm,mace -jave | phlm'),
  },
  druid: {
    charclass: 'dru',
    only: '(Druid Only)',
    trees: [
      tree('Summoning Skills', ["Trainer's", "Caretaker's", "Keeper's"], 'club,pelt,amul,circ'),
      tree('Shape Shifting Skills', ['Spiritual', 'Feral', 'Communal'], 'club,pelt,amul,circ'),
      tree('Elemental Skills', ["Nature's", "Terra's", "Gaea's"], 'club,pelt,amul,circ'),
    ],
    skills: skills(["Shaman's", "Hierophant's"], 'club,pelt'),
  },
  assassin: {
    charclass: 'ass',
    only: '(Assassin Only)',
    trees: [
      tree('Traps', ['Entrapping', "Trickster's", 'Cunning'], 'h2h,amul,circ'),
      tree('Shadow Disciplines', ["Mentalist's", 'Psychic', 'Shadow'], 'h2h,amul,helm,circ'),
      tree('Martial Arts', ["Shogukusha's", "Sensei's", "Kenshi's"], 'h2h,amul,glov,circ'),
    ],
    skills: skills(["Magekiller's", "Witch-hunter's"], 'h2h'),
  },
};

