// The Terror tiers (HOR-531's spec, docs/design/2026-10-17-terror-tiers.md), part 1 (HOR-558): the endless endgame past
// Hell. Hell's Baal opens tier 1 for the class and banks its one hero (HOR-2240, meta.ts bankHero). The waypoint shows
// three kept offers, each an act at the tier the class has open; one taken is a tier run: that act of Hell with every
// area at monster level 85 + the tier, as D2R's Terror Zones set a zone to one level, started as the hero from her bank
// (resume.ts restoreRun) and played on a continued Hell's rules. Its boss's death clears the tier: the next opens, the
// hero is banked as she stands, and the three offers are new. Death ends the run and costs its offer (rerolled) and
// what the hero gained in it (her bank stays as it was, less D2's penalty); the best tier never falls. A tier run sets
// no best time.
//
// Save and Exit keeps a tier run as any run (resume.ts SavedRun, its counters' `terror`), and CONTINUE starts its act
// over. So does a tab closed or killed, a crash or a power cut (HOR-2242): the run was saved as its act began and
// checkpointed since, so it's kept as Save and Exit keeps it. The record notes the offer being played (`playing`) as the
// run starts; Save and Exit's note that it was left (`left`) is still written, and no longer needed. A record still
// playing as the game opens with no saved tier run (the tab died before the act came in) costs nothing: the offer stays
// (settleTiers).
//
// Each offer has its affixes (HOR-548, terrorAffixes.ts): D2's monster mods for the whole run, rolled with the offer and
// kept with it, so a tier run put back has the same, and they pay (HOR-549). /players climbs with the tier (HOR-547,
// difficulty.ts tierPlayersTop); the Cow tier is cowTier.ts's (HOR-551), which The Siege's red portals roll now, not
// the offers (HOR-8155). Not yet: the measurement (HOR-836).
//
// A replay (HOR-1333) plays a tier already cleared again, from the waypoint's one "Replay a cleared tier" row: a new
// offer at that tier, its act and affixes rolled as it starts, its monster level, drops and experience the tier's. It's
// outside the climb: its clear banks the hero and nothing else (the best tier, the tier open and its offers stay), and
// its death costs D2's 10% of a level and leaves the tier open where it is (beginReplay, replayCleared, tierLost).
// The row reaches the tiers the ladder's own hero has cleared on her climb (`cleared`, HOR-2512), never the class's
// best a restart or a swap carried over: a restarted hero climbs back from tier 1, and clearing her old best on that
// climb opens the tier past it, as any clear does.
import { SimRandom, simRandom } from './simRandom.ts';
import { ACTS } from './acts/index.ts';
import type { ClassName } from './classes/kit.ts';
import type { Save, Whose } from './meta.ts';
import { levelRatio } from './monlvl.ts';
import type { SavedRun } from './resume.ts';
import { affixCount, affixLine, affixOf, countAffixes, payLine, rollAffixes, validAffixes } from './terrorAffixes.ts';
import { xpForLevel } from './experience.ts';
import { FARM_ACT, FARM_LEVEL, FARM_NAME } from './acts/cows.ts';
import { FINALE_ACT, FINALE_NAME, isUberLevel, UBERS, type UberLevel } from './acts/pandemonium.ts';
import { lostTier } from './quests.ts';
import { clearReach } from '../leaderboard/rules.ts';

/** Every area's monster level at tier 0: Hell's Worldstone Keep and Throne of Destruction's (levels.txt MonLvl3Ex). */
export const TERROR_FROM = 85;
/** How many offers the campfire's TERROR shows, each an act. */
export const TERROR_OFFERS = 3;
/** The highest tier a save may hold: past anything a player reaches, so a hostile code can't hold a silly number. */
export const MAX_TIER = 9999;
/** D2's +3 to a unique's level (experience.ts ELITE_LEVELS.unique), here for the act bosses. Its own copy, as cows.ts keeps one. */
const UNIQUE_LEVELS = 3;
/** D2's highest item level (pickups.ts MAX_ITEM_LEVEL): a tier's drops roll at its monster level up to it. */
const MAX_ITEM_LEVEL = 99;

/** A tier run as the world holds it (World.terror): its tier, every area's monster level and its affixes (HOR-548). */
export interface TierRun {
  tier: number;
  level: number;
  affixes: string[];
  /** The Cow tier (HOR-551, cowTier.ts): the Moo Moo Farm in place of an act. */
  cow?: true;
  /** A replay of a tier cleared before (HOR-1333): outside the climb. */
  replay?: true;
  /** A Pandemonium level (HOR-6176, acts/pandemonium.ts) in place of an act. */
  uber?: UberLevel;
  /** Uber Tristram (HOR-6185, uberTristram.ts) in place of an act. */
  finale?: true;
}

/** Every area's monster level on tier `tier`: 85 + the tier, past D2's 99 from tier 15 (monlvl.ts monLvl). */
export const tierLevel = (tier: number) => TERROR_FROM + tier;

/**
 * The tier run of `tier`, as its act begins (Game.travel, or a saved one put back). Its /players top goes by its tier
 * (difficulty.ts tierPlayersTop, HOR-547).
 */
export function tierRun(tier: number, affixes: readonly string[] = [], cow = false, replay = false, uber?: UberLevel, finale = false): TierRun {
  return { tier, level: tierLevel(tier), affixes: [...affixes], ...(cow && { cow: true as const }), ...(replay && { replay: true as const }), ...(uber && { uber }), ...(finale && { finale: true as const }) };
}

/**
 * The Cow tier's farm level (acts/cows.ts FarmLevel): every area's monster level on the tier, the herd at all its life,
 * as a farm in a run continued past Baal; Normal's scale its own (unused: a tier's experience and hit go by the tier's).
 */
export const tierFarm = (run: TierRun) => ({ level: run.level, normal: FARM_LEVEL.normal, share: 1 });

/**
 * The act boss's monster level on tier `tier` (the spec's §2.1): the tier's + 3, as a unique stands 3 over its area,
 * for every act's boss alike (HOR-872: Baal at his own 99 stood ten levels over Andariel on tier 1). Uncapped: past 99
 * it climbs by monlvl's rows past it.
 */
export function tierBossLevel(tier: number) {
  return tierLevel(tier) + UNIQUE_LEVELS;
}

/**
 * A Hell monster of monstats Level(H) `own` set to monster level `level`, as D2 sets one to its area's: its life,
 * damage and experience by monlvl.txt's Hell columns there over at its own (the Cow Level's farmScale, acts/cows.ts).
 */
export function tierScale(own: number, level: number) {
  return { life: levelRatio('hell', 'hp', own, level), damage: levelRatio('hell', 'damage', own, level), xp: levelRatio('hell', 'xp', own, level) };
}

/** What a tier's drops roll at: its monster level, D2's item level, up to 99. */
export const tierItemLevel = (level: number) => Math.min(MAX_ITEM_LEVEL, level);

// ——— The ladder in the save ———

/**
 * An offer at the campfire: its tier, its act (0-4) and its affixes (HOR-548, terrorAffixes.ts: monumod.txt's mods,
 * an aura, the hero penalties), rolled with it; what they pay goes by them.
 */
export interface TerrorOffer {
  tier: number;
  act: number;
  affixes: string[];
  /**
   * The Cow tier (HOR-551): the Moo Moo Farm, its act FARM_ACT. One offer at most. No longer rolled (HOR-8155: it moved
   * to The Siege, siege/siege.ts rollDoors): one a save already holds stays until it's taken or rerolled.
   */
  cow?: true;
  /**
   * A Pandemonium level (HOR-6176, pandemonium.ts uberOffer), its act its uber's (acts/pandemonium.ts UBERS). One offer
   * at most, never the farm. The record keeps one only as it's taken, with `keys`, the ids of the set it took.
   */
  uber?: UberLevel;
  keys?: string[];
  /**
   * Uber Tristram (HOR-6185, pandemonium.ts finaleOffer), its act FINALE_ACT. One offer at most, never the farm nor a
   * level's. The record keeps it only as it's taken, with `organs`, the ids of the set it took.
   */
  finale?: true;
  organs?: string[];
}

/**
 * A class's Terror tiers (Save.terror): the tier it has open (1 once Hell's Baal falls, N + 1 once it clears N), the
 * best tier it has cleared (0 for none: its score), the highest its hero has cleared on her own climb (`cleared`, at
 * most the best: below it after Akara's restart or swap, HOR-2512), and the three offers at its open tier. While a tier run is under
 * way, `playing` is its offer's index, or `replay` the replay's own offer (HOR-1333); `left` says Save and Exit kept it.
 * `pick` is the tier the waypoint's replay row last started, where its picker opens next.
 */
export interface TerrorRecord {
  open: number;
  best: number;
  /** The highest tier the ladder's hero has cleared on her climb (HOR-2512): what the replay row reaches. */
  cleared: number;
  offers: TerrorOffer[];
  playing?: number;
  replay?: TerrorOffer;
  pick?: number;
  left?: true;
  /**
   * A ladder of the Terror waves' builds (HOR-3067), every one they make (openTerror): one without it is from before
   * them, and climbs again from tier 1 as its save or code loads (meta.ts restartTiers, HOR-3097).
   */
  waves?: true;
}

/** Whether a tier run of the record's is under way: an offer's, or a replay's (HOR-1333). */
export const underWay = (record: TerrorRecord | null | undefined) => record?.playing !== undefined || record?.replay !== undefined;

type Random = () => number;

/** A new offer of `act` at `tier`, its affixes rolled with it (terrorAffixes.ts rollAffixes). */
const newOffer = (tier: number, act: number, random: Random): TerrorOffer => ({ tier, act, affixes: rollAffixes(tier, random) });

/** `offer` turned into the Moo Moo Farm (HOR-551), its tier and affixes kept. */
export const farmOf = (offer: TerrorOffer): TerrorOffer => ({ ...offer, act: FARM_ACT, cow: true });

/**
 * Three offers at `tier`, each a different act with its own affixes: the player picks the risk (the spec's Q1). Never
 * the Moo Moo Farm (HOR-8155, docs/design/2026-11-17-pit-and-endless.md): a farm by nature, it moved from the Pit to
 * The Siege's red portals (siege/siege.ts rollDoors), where it's one in 12 and Wirt's Leg opens it.
 */
export function rollOffers(tier: number, random: Random = simRandom): TerrorOffer[] {
  const acts = ACTS.map((_, i) => i);
  for (let i = acts.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [acts[i], acts[j]] = [acts[j], acts[i]];
  }
  // In the acts' order, as the panel lists them.
  return acts
    .slice(0, TERROR_OFFERS)
    .sort((a, b) => a - b)
    .map((act) => newOffer(tier, act, random));
}

/**
 * Which offer is the Moo Moo Farm (HOR-551), or -1: one a save still holds from before the farm left the offers
 * (HOR-8155), kept until it's taken or rerolled. Wirt's Leg turns no offer into it any more: the leg opens The Siege's
 * cow portal (siege/siege.ts rollDoors).
 */
export const farmOffer = (record: TerrorRecord): number => record.offers.findIndex((o) => o.cow);

/** `cls`'s Terror tiers, or null while Hell's Baal hasn't fallen to it. */
export function terrorOf(save: Save, cls: ClassName): TerrorRecord | null {
  return save.terror?.[cls] ?? null;
}

/**
 * The best tier `cls` has cleared, its score: 0 for none. The class's record: kept by its hero through a restart while
 * the tiers are shut (HOR-2277, meta.ts Hero.best).
 */
export const bestTier = (save: Save, cls: ClassName) => terrorOf(save, cls)?.best ?? save.heroes?.[cls]?.best ?? 0;

/**
 * The tier boxes (HOR-8337, the owner's of 27 Nov: "someone that did t2000 can't start a 1"): the Terror tier curve of
 * HOR-8337 makes every tier past T266 harder, so a hero can't keep a deep tier she cleared before it. Each ladder whose
 * deepest tier cleared (`from`: its best, or its climb's cleared) reaches a box starts at the box's tier (`at`), once a
 * save ever (meta.ts boxTiers); one under T250 stays as it is. The deepest box first. The release notes and the board
 * reset's runbook (deploy/beta-update.md, 5d) cite this table.
 */
export const TIER_BOXES: readonly { from: number; at: number }[] = [
  { from: 2000, at: 800 },
  { from: 1300, at: 700 },
  { from: 800, at: 550 },
  { from: 500, at: 400 },
  { from: 250, at: 250 },
];

/** The tier a ladder whose deepest tier cleared is `deepest` starts at (TIER_BOXES), or null for one under every box. */
export const tierBox = (deepest: number): number | null => TIER_BOXES.find((box) => deepest >= box.from)?.at ?? null;

/**
 * Hell's Baal has fallen to `cls`: tier 1 opens, if it wasn't, with the best tier its hero kept through a restart
 * (HOR-2277) as its score, and nothing cleared on its climb yet (HOR-2512). Returns whether it opened now. The caller
 * writes the save.
 */
export function openTerror(save: Save, cls: ClassName, random: Random = simRandom): boolean {
  if (terrorOf(save, cls)) return false;
  const hero = save.heroes?.[cls];
  save.terror = { ...save.terror, [cls]: { open: 1, best: hero?.best ?? 0, cleared: 0, offers: rollOffers(1, random), waves: true } };
  if (hero) delete hero.best;
  return true;
}

/**
 * A tier run of `cls` begins on offer `index`: the record notes it, so the run in play is known as the game next
 * opens (settleTiers). A tier run already under way (a saved one this replaces) is lost first, a death's cost, and the
 * offer clicked is still the one played (HOR-2394), at the tier the death leaves open (keptOffer). Returns the offer.
 */
export function beginTier(save: Save, cls: ClassName, index: number, random: Random = simRandom): TerrorOffer | null {
  const record = terrorOf(save, cls);
  const offer = record?.offers[index];
  if (!record || !offer) return null;
  let playing = index;
  // A replay under way is lost first, at its own cost (tierLost): the tier open and its offers stay.
  if (record.replay) tierLost(save, cls, random);
  if (record.playing !== undefined) {
    tierLost(save, cls, random);
    const kept = keptOffer(offer, record.open, random);
    // The two beside it are the death's new roll, none of them its act, nor a second farm.
    const others = record.offers.filter((o) => o.act !== kept.act && !(o.cow && kept.cow) && !o.uber && !o.finale).slice(0, TERROR_OFFERS - 1);
    const free = ACTS.map((_, i) => i).filter((act) => act !== kept.act && !others.some((o) => o.act === act));
    while (others.length < TERROR_OFFERS - 1 && free.length) others.push(newOffer(record.open, free.splice(Math.floor(random() * free.length), 1)[0], random));
    record.offers = [kept, ...others].sort((a, b) => a.act - b.act);
    playing = record.offers.indexOf(kept);
  }
  record.playing = playing;
  delete record.left;
  return record.offers[playing];
}

/** The stream of a run's seed what an online start rolls before its world is rolled from (startRoll). */
const START_ROLL_SALT = 0x7e9a1;

/**
 * What an online start rolls before its run's world is seeded (HOR-7802): a replay's act and affixes (beginReplay), and
 * the offers a tier death rerolls as a new start ends a saved tier run (beginTier, tierLost, keptOffer), from the run's
 * seed, the server's ticket's, a stream of its own. The live game rolled them from the page's generator, which its replay
 * can't roll again: a replay played another act or other affixes and parted at its first checkpoint, and a death's new
 * offers (the Moo Moo Farm's among them) were claimed and never replayed. From the ticket's seed the live game and its
 * replay roll the same, and the player picks none of it.
 */
export function startRoll(runSeed: number): Random {
  return new SimRandom(runSeed).apart(START_ROLL_SALT);
}

/**
 * A replay of `cls`'s cleared tier `tier` begins (HOR-1333, the waypoint's replay row): a new offer at it, its act one
 * of the five and its affixes rolled as an offer's are (rollAffixes), never the farm; online from the run's seed
 * (startRoll). The record notes it as `replay`,
 * and `pick` keeps the tier for the row. A tier run under way is lost first, at its own cost. Null for a tier her climb
 * hasn't cleared (past `cleared`, HOR-2512: a restart's best isn't hers till she climbs back to it; or below 1).
 */
export function beginReplay(save: Save, cls: ClassName, tier: number, random: Random = simRandom): TerrorOffer | null {
  const record = terrorOf(save, cls);
  if (!record || !Number.isInteger(tier) || tier < 1 || tier > record.cleared) return null;
  if (underWay(record)) tierLost(save, cls, random);
  const replay: TerrorOffer = { tier, act: Math.floor(random() * ACTS.length), affixes: rollAffixes(tier, random) };
  record.replay = replay;
  record.pick = tier;
  delete record.left;
  return replay;
}

/**
 * `cls`'s replay is cleared (HOR-1333): it's no longer under way, and nothing else moves: the best tier, the tier open
 * and its three offers stay as they were. Returns the best and the tier open. The caller banks the hero and writes.
 */
export function replayCleared(save: Save, cls: ClassName) {
  const record = terrorOf(save, cls);
  if (!record) return null;
  delete record.replay;
  delete record.left;
  return { best: record.best, open: record.open };
}

/**
 * The offer clicked as a death drops the tier to `tier` (HOR-2394): its act, farm and affixes kept, at `tier`; past
 * that tier's count of affixes (terrorAffixes.ts affixCount) the last ones go, as do any not rolling there yet, and one
 * so dropped is rolled anew beside the rest.
 */
function keptOffer(offer: TerrorOffer, tier: number, random: Random): TerrorOffer {
  if (offer.tier === tier) return offer;
  const affixes: string[] = [];
  for (const id of offer.affixes) {
    const def = affixOf(id);
    if (!def || def.from > tier) continue;
    if (countAffixes([...affixes, id]) > affixCount(tier)) continue;
    affixes.push(id);
  }
  return { ...offer, tier, affixes: validAffixes(affixes, tier) ? affixes : rollAffixes(tier, random, affixes) };
}

/**
 * `cls` has cleared `tier`, its waves in `seconds` (the tier's time, as its climb step keeps it): the next tier open, or
 * two or three past it on a fast clear (HOR-2134, rules.ts tierJump: under 3:30 three, under 5:00 two), the tiers it
 * skipped counted cleared; its best and its climb's cleared (HOR-2512), if better. With no time, the next tier. The three
 * offers are new, at the tier now open. Returns the best and the tier open. The caller writes the save.
 */
export function tierCleared(save: Save, cls: ClassName, tier: number, random: Random = simRandom, seconds?: number) {
  const record = terrorOf(save, cls);
  if (!record) return null;
  // Whole seconds, floored as the cleared screen shows them (hud.ts formatTime) and the climb step keeps them.
  const reach = seconds === undefined ? tier : clearReach(tier, Math.max(0, Math.floor(seconds)));
  record.best = Math.max(record.best, reach);
  record.cleared = Math.max(record.cleared, reach);
  record.open = Math.min(MAX_TIER, Math.max(record.open, reach + 1));
  record.offers = rollOffers(record.open, random);
  delete record.playing;
  delete record.left;
  return { best: record.best, open: record.open };
}

/**
 * D2's death penalty on Hell (softcore): a death costs the share of the experience the character's level needs, never
 * a level; difficultylevels.txt's DeathExpPenalty, 10 on Hell (HOR-1008; 30 before, wrongly called D2's). A tier's
 * hero isn't sent back to level 1 (the kept one plays on), so her deaths cost this (the user, 19 Oct; HOR-949).
 */
export const TIER_DEATH_XP = 0.1;

/**
 * `cls`'s tier run is lost (a death, or ended by another start): the tier open drops back one (HOR-2240, the user's
 * rule: never below tier 1), its three offers rolled anew at it, and the hero's bank loses TIER_DEATH_XP of her level's
 * experience, down to its start at most. The best tier stays. A replay's (HOR-1333) costs the experience alone: the
 * tier open and its offers stay, and Cain's Three in a Row goes on, a replay being no part of the climb.
 * A death passes the hero as she fell (`stands`, resume.ts takeSnapshot): she is banked so first, as a clear banks her,
 * so the tenth is all she loses, as the death screen says (HOR-949; HOR-2607: what she gained in the tier was lost too,
 * her bank left at her last clear). A start that ends a saved tier run has banked her as it stands already (meta.ts
 * bankSavedRun).
 */
export function tierLost(save: Save, cls: ClassName, random: Random = simRandom, whose: Whose = 'hero', stands?: SavedRun) {
  const record = terrorOf(save, cls);
  if (!record || !underWay(record)) return;
  // The class's hero's bank (HOR-2240), or a retired copy's playing out her saved tier run.
  const holder = whose === 'hero' ? save.heroes?.[cls] : save.retired?.[cls]?.[whose];
  if (holder?.kept && stands) holder.kept = stands;
  const hero = holder?.kept;
  if (hero) hero.run.xp = Math.max(0, hero.run.xp - TIER_DEATH_XP * xpForLevel(hero.run.level));
  if (record.replay) {
    delete record.replay;
    delete record.left;
    return;
  }
  record.open = Math.max(1, record.open - 1);
  record.offers = rollOffers(record.open, random);
  delete record.playing;
  delete record.left;
  // Cain's Three in a Row starts over (HOR-1633).
  lostTier(save, cls);
}

/** SAVE AND EXIT GAME has kept `cls`'s tier run: CONTINUE may start it again. */
export function tierLeft(save: Save, cls: ClassName) {
  const record = terrorOf(save, cls);
  if (record && underWay(record)) record.left = true;
}

/** CONTINUE has started `cls`'s saved tier run again: it's under way, and leaving it unsaved is a death again. */
export function tierResumed(save: Save, cls: ClassName) {
  const record = terrorOf(save, cls);
  if (record) delete record.left;
}

/**
 * As the game opens (Game's constructor, in the tab that plays): each tier run still under way is settled. One with its
 * saved run is kept for CONTINUE, as Save and Exit keeps it, however the page went (HOR-2242: a phone's killed tab, a
 * crash, a closed app were a death, while Save and Exit at any moment was free). One with none (the page went before
 * its act came in) is no longer under way, and costs nothing: its offer stays. Returns whether anything changed; the
 * caller writes the save.
 */
export function settleTiers(save: Save): boolean {
  let changed = false;
  for (const cls of Object.keys(save.terror ?? {}) as ClassName[]) {
    const record = terrorOf(save, cls);
    if (!record || !underWay(record)) continue;
    if (save.heroes?.[cls]?.run?.run.terror !== undefined) continue;
    delete record.playing;
    delete record.replay;
    delete record.left;
    changed = true;
  }
  return changed;
}

/**
 * The deepest tier an uber is fought at (HOR-6485, the owner, 4 Nov: "a player at tz25 does it at 25, a player at tz200
 * does it at tz100"): a Pandemonium level's or Uber Tristram's offer past it plays at it.
 */
export const UBER_TIER_CAP = 100;

/**
 * The tier `offer` plays at: its own, or for an uber's (a Pandemonium level, Uber Tristram) UBER_TIER_CAP at the most.
 * The record keeps the offer at the open tier (readTerrorRecord); only its run takes this.
 */
export const runTier = (offer: Pick<TerrorOffer, 'tier' | 'uber' | 'finale'>) => (offer.uber || offer.finale ? Math.min(offer.tier, UBER_TIER_CAP) : offer.tier);

/**
 * The run a tier run starts as (restoreRun): the kept hero (`snapshot`, as Hell's Baal or her last tier fell), going
 * into the offer's act on its tier (runTier: an uber's at UBER_TIER_CAP at the most), with Charsi's `revives` as any
 * new run has. It's a continued Hell's run: its monsters take a continued run's shares of D2's jump
 * (difficulty.ts CONTINUED_TAKEN), from the moment it starts.
 */
export function tierStart(snapshot: SavedRun, offer: TerrorOffer, revives: number): SavedRun {
  const run = JSON.parse(JSON.stringify(snapshot)) as SavedRun;
  return {
    ...run,
    difficulty: 'hell',
    act: offer.act + 1,
    run: { ...run.run, continuedAt: run.time, pastBaal: run.run.pastBaal ?? 1, terror: runTier(offer) },
    hero: { revives },
  };
}

/**
 * A level-1 hero for ?terror= (config.ts) when the class has none kept: no build yet, her first card owed, as a new run
 * has it. Dev only, for the tier's look; she won't live long.
 */
export function freshTierHero(cls: ClassName): SavedRun {
  return {
    version: 1,
    cls,
    difficulty: 'hell',
    act: 5,
    time: 0,
    run: { xp: 0, level: 1, pendingLevelUps: 1, pendingChests: [], buildFullAt: null },
    build: {
      level: 1,
      skills: [],
      passives: {},
      banished: [],
      attributes: { strength: 0, dexterity: 0, vitality: 0, energy: 0 },
      trees: [0, 0, 0],
      rerolls: 0,
      skips: 0,
      banishes: 0,
      history: [],
    },
    hero: { revives: 0 },
    world: { kills: 0, belt: null },
  };
}

/**
 * Charsi's gamble level from the Terror tiers (meta.ts gambleLevel, the spec's Q3): the best cleared tier's monster
 * level, up to 99, as D2's gamble follows the character's level. 0 with none cleared.
 */
export function terrorGambleLevel(save: Save, cls: ClassName): number {
  const best = bestTier(save, cls);
  return best > 0 ? Math.min(MAX_ITEM_LEVEL, tierLevel(best)) : 0;
}

/**
 * Whether a saved run of `cls` with a tier fits the save's record: a continued Hell run, at a tier the class has open,
 * or its replay's (HOR-1333: a cleared tier, which deaths can leave past the one open).
 */
export function tierRunFits(save: Save, cls: ClassName, run: SavedRun): boolean {
  const tier = run.run.terror;
  if (tier === undefined) return true;
  const record = terrorOf(save, cls);
  return !!record && run.difficulty === 'hell' && run.run.pastBaal !== undefined && (tier <= record.open || tier === record.replay?.tier);
}

// ——— Reading it ———

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype;
}
const isInt = (value: unknown, min: number, max: number): value is number => Number.isInteger(value) && (value as number) >= min && (value as number) <= max;
const onlyKeys = (value: Record<string, unknown>, allowed: readonly string[]) => Object.keys(value).every((key) => allowed.includes(key));
const RECORD_KEYS = ['open', 'best', 'cleared', 'offers', 'playing', 'replay', 'pick', 'left', 'waves'] as const;
const REPLAY_KEYS = ['tier', 'act', 'affixes'] as const;
const OFFER_KEYS = ['tier', 'act', 'affixes', 'cow', 'uber', 'keys', 'finale', 'organs'] as const;
const KEY_ID = /^[\w-]{1,32}$/;

/**
 * One class's record from a save, or null for anything this version wouldn't have written: its open tier 1 to
 * MAX_TIER, a best 0 to MAX_TIER, `cleared` 0 to the best (a save from before HOR-2512 has none: its best, and
 * meta.ts climbedSince trims a restarted one's), three offers at the open tier, each a different act with
 * affixes the tier could have rolled (terrorAffixes.ts validAffixes), `playing` an offer's index or `replay` a replay's
 * offer at a tier cleared (HOR-1333), one at most, `left` only beside one, and `pick` a tier. An imported one (`strict`) is refused over a key it doesn't know too. A stored one whose offer's affixes
 * aren't (part 1's, which rolled none) keeps the offer, with new ones. The result is built anew from those fields alone.
 */
export function readTerrorRecord(raw: unknown, strict: boolean, random: Random = simRandom): TerrorRecord | null {
  if (!isRecord(raw) || (strict && !onlyKeys(raw, RECORD_KEYS))) return null;
  const { open, best, cleared, offers, playing, replay, pick, left, waves } = raw;
  if (waves !== undefined && waves !== true) return null;
  // The best any tier, up to the top: a death drops the open one back below it (HOR-2240, tierLost).
  if (!isInt(open, 1, MAX_TIER) || !isInt(best, 0, MAX_TIER)) return null;
  if (cleared !== undefined && !isInt(cleared, 0, best)) return null;
  if (!Array.isArray(offers) || offers.length !== TERROR_OFFERS) return null;
  const read: TerrorOffer[] = [];
  if (playing !== undefined && !isInt(playing, 0, TERROR_OFFERS - 1)) return null;
  for (const offer of offers) {
    if (!isRecord(offer) || (strict && !onlyKeys(offer, OFFER_KEYS))) return null;
    // The farm (HOR-551): `cow` true alone, its act FARM_ACT, one offer at most; the acts of the rest each their own.
    const cow = offer.cow;
    if (cow !== undefined && (cow !== true || offer.act !== FARM_ACT || read.some((o) => o.cow))) return null;
    // A Pandemonium level's (HOR-6176): a level of the three, its uber's act, one at most, never the farm, the set it
    // took three ids, all with it alone.
    const { uber, keys } = offer;
    if (uber !== undefined && (!isUberLevel(uber) || cow || offer.act !== UBERS[uber].act || read.some((o) => o.uber))) return null;
    if (keys !== undefined && (uber === undefined || !Array.isArray(keys) || keys.length !== 3 || !keys.every((id) => typeof id === 'string' && KEY_ID.test(id)))) return null;
    // Uber Tristram's (HOR-6185): `finale` true alone, its act FINALE_ACT, one at most, never the farm nor a level's,
    // the organ set it took three ids.
    const { finale, organs } = offer;
    if (finale !== undefined && (finale !== true || cow || uber !== undefined || offer.act !== FINALE_ACT || read.some((o) => o.finale))) return null;
    if (organs !== undefined && (finale === undefined || !Array.isArray(organs) || organs.length !== 3 || !organs.every((id) => typeof id === 'string' && KEY_ID.test(id)))) return null;
    const own = !cow && !uber && !finale;
    if (offer.tier !== open || !isInt(offer.act, 0, ACTS.length - 1) || (own && read.some((o) => !o.cow && !o.uber && !o.finale && o.act === offer.act))) return null;
    const affixes = validAffixes(offer.affixes, open) ? [...offer.affixes] : strict ? null : rollAffixes(open, random);
    if (!affixes) return null;
    read.push({ tier: open, act: offer.act, affixes, ...(cow && { cow }), ...(uber && { uber }), ...(keys && { keys: [...(keys as string[])] }), ...(finale && { finale }), ...(organs && { organs: [...(organs as string[])] }) });
  }
  // A replay (HOR-1333): a cleared tier's own offer, no farm, never beside an offer's run.
  let replayed: TerrorOffer | undefined;
  if (replay !== undefined) {
    if (!isRecord(replay) || (strict && !onlyKeys(replay, REPLAY_KEYS)) || playing !== undefined) return null;
    const { tier, act } = replay;
    if (!isInt(tier, 1, best) || !isInt(act, 0, ACTS.length - 1)) return null;
    const affixes = validAffixes(replay.affixes, tier) ? [...replay.affixes] : strict ? null : rollAffixes(tier, random);
    if (!affixes) return null;
    replayed = { tier, act, affixes };
  }
  if (pick !== undefined && !isInt(pick, 1, MAX_TIER)) return null;
  if (left !== undefined && (left !== true || (playing === undefined && !replayed))) return null;
  return {
    open,
    best,
    cleared: cleared ?? best,
    offers: read,
    ...(playing !== undefined && { playing }),
    ...(replayed && { replay: replayed }),
    ...(pick !== undefined && { pick }),
    ...(left && { left }),
    ...(waves && { waves }),
  };
}

/**
 * The classes' records from a save: by `classes` (the known ones) only, each readTerrorRecord's. A stored save keeps
 * the ones that make sense; an imported one (`strict`) is refused (false) over anything this version wouldn't have
 * written. Unset while empty.
 */
export function readTerror(raw: unknown, classes: readonly ClassName[], strict: boolean): { terror?: Save['terror']; ok: boolean } {
  if (raw === undefined) return { ok: true };
  if (!isRecord(raw)) return { ok: !strict };
  if (strict && !Object.keys(raw).every((key) => (classes as readonly string[]).includes(key))) return { ok: false };
  const terror: NonNullable<Save['terror']> = {};
  for (const cls of classes) {
    if (!Object.hasOwn(raw, cls)) continue;
    const record = readTerrorRecord(raw[cls], strict);
    if (record) terror[cls] = record;
    else if (strict) return { ok: false };
  }
  return Object.keys(terror).length > 0 ? { terror, ok: true } : { ok: true };
}

// ——— What the player reads ———

/** The HUD's and a saved run's name for the tier: "Terror 7". */
export const tierName = (tier: number) => `Terror ${tier}`;

/** A replay's (HOR-1333), as the HUD and a saved run name it: "Terror 37 · replay". */
export const replayName = (tier: number) => `${tierName(tier)} · replay`;

/** A tier run's name on the death screen, "Terror tier 7", and a replay's, "Terror tier 37 · replay" (HOR-1333). */
export const tierRunName = (run: Pick<TierRun, 'tier' | 'replay'>) => (run.replay ? `Terror tier ${run.tier} · replay` : `Terror tier ${run.tier}`);

/** The campfire's button for the tier open: "TERROR 7". */
export const terrorButton = (record: TerrorRecord) => `TERROR ${record.open}`;

/** An offer's button: its act, "ACT II", or the farm's, a Pandemonium level's or Uber Tristram's name. Its affixes go under it (offerAffixes). */
export const offerLabel = (offer: TerrorOffer) =>
  offer.cow ? FARM_NAME.toUpperCase() : offer.uber ? UBERS[offer.uber].name.toUpperCase() : offer.finale ? FINALE_NAME.toUpperCase() : `ACT ${ACTS[offer.act].numeral}`;

/** An offer's affixes, as the TERROR panel lists them under its button: "Extra Strong · Fire Enchanted". */
export const offerAffixes = (offer: TerrorOffer) => affixLine(offer.affixes);

/** What the offers pay, as the TERROR panel says it under the tier (HOR-550): their tier's, alike (HOR-5245). */
export const offersPay = (offers: readonly TerrorOffer[]) => payLine(offers[0]?.tier ?? 0);

/** The TERROR panel's first line, in gold: "Terror tier 7: monster level 92". */
export const tierLine = (tier: number) => `Terror tier ${tier}: monster level ${tierLevel(tier)}`;

/** The score, as the campfire and both end screens say it: "Best tier: 6", or none yet. */
export const bestTierLine = (best: number) => (best > 0 ? `Best tier: ${best}` : 'No tier cleared yet');

/** Baal's screen in Hell (HOR-558): the hero his death kept, in gold, as the harder difficulties' line (keptLine) says it. */
export const terrorKeptLine = (name: string, level: number) => `Your level-${level} ${name} can now enter the Terror tiers.`;

/** The one-time notice as Hell's Baal first opens the tiers for a class: where they start, and what one is. */
export function terrorNote(name: string, level: number) {
  return {
    title: 'The Terror tiers are open',
    text: `From the campfire, TERROR starts your level-${level} ${name} on tier 1: one act of Hell at monster level ${tierLevel(1)}. Clear it to open the next.`,
  };
}

/** What SAVE AND EXIT GAME keeps of a tier run, under the Esc menu's lines (runSave.ts exitNote's, for a tier). */
export function tierExitNote(tier: number, level: number) {
  return `CONTINUE starts Terror tier ${tier} over, at level ${level}.`;
}
