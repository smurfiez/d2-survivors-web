/**
 * The gate's career (HOR-2215): what it keeps on in the hero it carries from Normal to Terror, so the gate plays the
 * game as players have it and keeps pace with it. Pure (no Node), for targets.ts and the tests.
 *
 * - CAREER_SAVE: every field of the game's save (meta.ts Save) and how the career has it. The career's heroes are the
 *   save itself (driver.ts careerOn, job.ts startSaved), so whatever the save holds comes along; a field the game adds
 *   is either played by the career or said here why not. tests/careerSave.test.ts fails on a field that isn't here.
 * - CAREER_SYSTEMS: the systems a career run must have on by its end (a merc, Cain's quests, Charsi's ranks), read off
 *   its record: targets.ts career-systems, which fails the gate when no run has one.
 */
import type { RunRecord } from './summary.ts';

/** How the career has a save field: played as a run plays it, the camp's doing, a screen's own, or off and why. */
export type CareerHas = { play: string } | { camp: string } | { screen: string } | { off: string };

export const CAREER_SAVE: Record<string, CareerHas> = {
  version: { play: "the save's own" },
  gold: { play: 'banked at each run\'s end (Game.bankGold), spent in the camp' },
  ranks: { camp: "Charsi's cheapest next rank while the gold lasts (driver.ts camp, meta.ts buyRank)" },
  extraRanks: { camp: "the ranks past a ware's maximum, bought the same way" },
  imbues: { off: "the bot doesn't imbue: the Malus is kept, as her Imbue is a gamble on a base, not a power the bot weighs" },
  imbueByClass: { off: "Charsi's Imbue, as above" },
  codexDry: { play: "the Horadric Codex's bad luck (HOR-2581): each run counts one, a Codex dropped starts it over" },
  skillMods: { play: "skill modifiers (HOR-2581): she reads each Codex she finds and spends her points on the skills she holds as she drafts them, the mods ladder's best option first (driver.ts spendMods); matrix.ts --mod-points N tops them up to N from the start" },
  bestTimes: { play: 'each run sets its own' },
  unlocked: { play: "Baal's death opens the next difficulty (win.ts), which the waypoint then starts" },
  stashTabs: { off: 'the bot wears what it finds and leaves the rest (driver.ts wearBest): nothing is stashed' },
  uniques: { off: "the stash's Uniques tab (HOR-846) is a collection: nothing is stashed, so nothing is kept there either" },
  inventoryByClass: { play: "what she carries: the quest items she keeps, Cain's rewards and Akara's rings" },
  equippedByClass: { play: 'what she wears (--equip)' },
  charmsByClass: { play: 'her Charms window (HOR-1367), filled with the charms she finds (driver.ts wearBest, gear.ts bestCharms)' },
  stockByClass: { off: "Charsi's gear for sale: the bot buys ranks, not her gear" },
  gambleByClass: { off: "Charsi's gamble, as her stock" },
  akaraByClass: { off: "Akara's caster weapons for sale (HOR-3298): the bot buys Charsi's ranks, not gear" },
  beltBought: { off: "Akara's potions for the next run's belt (HOR-3298): the bot buys Charsi's ranks alone, and drinks only what it finds" },
  baalSlain: { play: "Baal's deaths" },
  continuedBest: { off: "the career goes on by the waypoint's kept hero, not CONTINUE TO NIGHTMARE" },
  sold: { off: "the bot drops what it doesn't wear: it sells nothing" },
  cursor: { screen: 'the character screen\'s hand' },
  heroes: { play: "the class's one hero (HOR-2240): her bank each Baal keeps, whom the waypoint's Nightmare, Hell and Terror starts are, and her run under way" },
  retired: { off: "Akara's restart and swap: the bot carries one hero" },
  oneHeroNote: { screen: 'a note' },
  gearRested: { off: 'the gear skills a player rested on the skill strip (HOR-4539): the bot rests none' },
  weaponSets: { off: "weapon swap's set put away (HOR-5670): the bot wears one set and never swaps" },
  gearSets: { off: "the stash's gear sets (HOR-8608): the bot carries one hero and wears what it finds, so it saves none" },
  underway: { play: 'the run under way' },
  inventoryHinted: { screen: 'a hint' },
  waypointFound: { screen: 'a hint' },
  wandererNamed: { screen: 'a hint' },
  // HOR-8111: Tools of the Trade opens at Terror 100, past what a career plays.
  crafts: { off: 'Tools of the Trade opens at Terror 100, past the career' },
  betaNoted: { screen: 'a note' },
  keptNoted: { screen: 'a notice' },
  freshStartOffered: { screen: 'an offer on the main menu' },
  terror: { play: "Hell's Baal opens the tiers; the push climbs them by NEXT TIER" },
  siege: { off: "The Siege's records (HOR-8155): the career climbs the tiers; a Siege is measured on its own, by ?siege" },
  resets: { off: "Akara's reset of a kept hero: the bot keeps its build" },
  paidResets: { off: "Akara's paid re-drafts, as her resets" },
  buildKept: { off: "the build kept from before Akara's reset, for her restore (HOR-7957): the bot never resets, so none is kept" },
  mercs: { camp: 'hired, resurrected (driver.ts camp: MERC_ROTATION\'s type for the class and run, the Rogue till his opens)' },
  hireOpen: { play: 'the acts reached open the hire list' },
  cain: { camp: "earned in play (her runs count: harnessHand.ts counts), each reward taken from Cain and used in the camp" },
  searchAsked: { play: "the Search for Cain as she plays it: Akara's word in the camp" },
  redraftsRepaired: { play: "the save's own" },
  redraftEvolutionsRepaired: { play: "the save's own" },
  lootFilter: { off: "the LOOT FILTER, off by default as a player's is: the bot wears the best it walks over (matrix.ts --autosell measures its SELL rules on)" },
  leaderboard: { off: "the leaderboard's identity (HOR-2716): a harness's runs are never sent (a browser under automation, leaderboard.ts)" },
  climbs: { off: "the climb records (HOR-3060, climb.ts): a harness's clears go on none, and its runs are never sent" },
  chase: { off: "the chase ledger's entries (HOR-6135, chase.ts): a harness's runs are never sent, so it makes none" },
  chaseSpent: { off: 'the chase items the save spent (HOR-6641, chase.ts): the career opens no uber, so it spends none' },
  clones: { off: 'the Diablo Clones a Stone of Jordan called (HOR-406, clone.ts): the career sells none, so none comes' },
  sojSold: { off: 'the Stones of Jordan sold with Terror open (HOR-406): the career sells none' },
  sojLedger: { off: "its Stones of Jordan on the chase ledger (HOR-406): a harness's runs are never sent" },
  pandemonium: { play: "the keys the Countess, the Summoner and Nihlathak drop in a tier (HOR-6157): walked onto as gold, as a player's" },
  pandemoniumDone: { play: "the Pandemonium levels whose uber has fallen this cycle (HOR-6176, HOR-8936): won as a player's run is" },
  essences: { play: "the essences' count (HOR-8315): walked onto as gold, as a player's, and spent at the Forge and in Tools of the Trade" },
  born: { off: 'when the save was made (HOR-3060): read only by the leaderboard service\'s item checks' },
  fromOnline: { off: "COPY TO OFFLINE's mark on a save copied from an online account (HOR-8632): the career plays offline from its own save" },
  wavesRestart: { off: "the Terror waves' restart's mark (HOR-3097): set once as a save from before them loads, or as the tiers open" },
  tierBoxes: { off: "the tier boxes' mark (HOR-8337): set once as a save from before them loads, or as a save is made" },
  mode: { off: "Hardcore's save (HOR-3532): the harness plays Softcore's, and Hardcore is the same game on a save of its own" },
  fallen: { off: "Hardcore's dead (HOR-3537, fallen.ts): only a Hardcore save holds them, and the harness plays Softcore's" },
  gen: { off: "Hardcore's generation (HOR-3539, graves.ts): only a Hardcore save counts its writes, and the harness plays Softcore's" },
  lives: { off: "Hardcore's life records (HOR-3540, hcLife.ts): only a Hardcore save holds them, and the harness plays Softcore's" },
  lifeOut: { off: "Hardcore's deaths waiting for the leaderboard (HOR-3540, hcLife.ts): only a Hardcore save holds them, and the harness plays Softcore's" },
  lifeCalls: { off: "Hardcore's check-ins, acts and check-outs waiting for the leaderboard (HOR-4673, hcLife.ts): only a Hardcore save holds them, and the harness plays Softcore's" },
  light: { play: "the Shattered Light's shards (HOR-3194): taken where the bot happens to walk over one; its wings are a cosmetic that moves no number" },
  christmas: { off: "the Stolen Presents (HOR-9088): Krampus comes only in a Christmas run, and the harness's day is none (tools/harness/seed.ts), so the career has none" },
  christmasGift: { off: "the tree's present a day (HOR-9090): given only during the event and by a click on the camp's tree, which the bot never makes; a present is a drop's worth" },
  thiefDry: { play: "each run's roll for the treasure thief (Game.rollThief, HOR-2552); the bot kites on past him unless it chases (driver.ts chaseThief)" },
};

/** A system a career must have on by its end, read off its record (record.career). */
export interface CareerSystem {
  id: string;
  what: string;
  on: (r: Pick<RunRecord, 'career'>) => boolean;
}

export const CAREER_SYSTEMS: CareerSystem[] = [
  { id: 'merc', what: 'a mercenary hired', on: (r) => !!r.career?.camps.some((c) => c.hired) },
  { id: 'Cain', what: "Cain's quests earned (Akara's ring, or a reward of Cain's)", on: (r) => !!r.career?.camps.some((c) => c.rings > 0 || c.rewards > 0) },
  { id: 'ranks', what: "Charsi's ranks bought", on: (r) => !!r.career?.camps.some((c) => c.bought && Object.keys(c.bought).length > 0) },
];

/** The fields of the save's interface in meta.ts's source (`export interface Save { ... }`), in order. */
export function saveFields(metaSource: string): string[] {
  const body = /export interface Save \{([\s\S]*?)\n\}/.exec(metaSource)?.[1] ?? '';
  return [...body.matchAll(/^ {2}([a-zA-Z]+)\??:/gm)].map((m) => m[1]);
}
