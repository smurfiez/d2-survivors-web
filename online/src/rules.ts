// The game's rules as the account object sees them (HOR-7088): the save actions offline play runs, the same code, put
// in by the Worker's entry (online/worker.ts, from src/game/online/serverRules.ts) before any call. A port with plain
// types, so the Worker's own code type-checks against Cloudflare's runtime alone (online/tsconfig.json) while the
// game's code, which reads the DOM's types, is checked by the root tsconfig.

/** A save as JSON: the game's Save (src/game/meta.ts), which the server only stores and hands to the rules. */
export type GameSave = Record<string, unknown>;

/** An action as the game names it: its kind and fields (src/game/saveActions.ts ActionBody), already read strictly. */
export type GameAction = { kind: string } & Record<string, unknown>;

/** Essences taken back off a save (HOR-8171, refusedItems.ts): a stack's id, how many, and the stack as it was. */
/**
 * Whether a run of class `cls`'s that ended at or after `since` (ms) played Tools of the Trade to The Smith's fall and its
 * replay proved it (HOR-8111): the account object's answer, from its runs (account.ts craftProven).
 */
export type CraftProven = (cls: string, since: number) => boolean;
// The same shape answers whether such a run's replay refused it, none since proven or still checked (HOR-8618's
// follow-up: account.ts craftRefused).

/** The run `endRun` ends (HOR-8624): its kind, whether it ended won with a last boss's fall, and its start (ms). */
export interface EndedRun {
  kind: string;
  won: boolean;
  started: number;
}

export interface TakenStack {
  id: string;
  count: number;
  item: Record<string, unknown>;
}

/** What Tyrael's wings and the golden glow carried over grant a mode's save (the design, section 10). */
/** A run of The Siege as the server knows it (HOR-8155, src/game/online/siegeCheck.ts SiegeTicket). */
export interface SiegeTicket {
  infernal: boolean;
  /** Seconds a CONTINUE's saved run had played before its ticket, 0 for a new one. */
  played: number;
  /** Seconds fast acts had moved its clock on before its ticket. */
  jumps: number;
  /** The run levels its boons had reached before its ticket (HOR-8622), 0 for a new one. */
  level?: number;
}

export interface Grant {
  wings: boolean;
  /** The classes whose heroes wear the glow. */
  glow: string[];
}

export interface Rules {
  /** The save version the rules write (meta.ts SAVE_VERSION). */
  readonly version: number;
  /** The classes a save may hold heroes of. */
  readonly classes: readonly string[];
  /**
   * `save` brought up to `version` by the game's own migration (HOR-7765, meta.ts upgradeSave: what offline's loadSave
   * runs on a device's save), as a new save; `save` is never changed. `asides`: the account's own asides by name (what a
   * version couldn't read and kept aside), changed in place: what this one can't read goes in, what it reads again comes
   * out. Throws where the migration fails.
   */
  upgrade(save: GameSave, asides: Map<string, string>): GameSave;
  /** A new online save, empty, born `born` (seconds); Hardcore's marked so. */
  freshSave(hardcore: boolean, born: number): GameSave;
  /** `raw` as an action the game sends, every field checked (actionCheck.ts readAction); null where it isn't one. */
  readAction(raw: unknown): GameAction | null;
  /** What an action as sent says that no build of ours makes (HOR-8389, actionCheck.ts oddValues); empty for ours. */
  oddValues(raw: unknown): string[];
  /**
   * `action` on a copy of `save`, every draw from `seed` and each new item's id from it and `stamp`
   * (saveActions.ts apply, onlineId): the new save, or why it was refused. `save` is never changed. `redrafts`: Akara's
   * re-drafts held open by the object, a hero's each (HOR-7599, redraftSteps.ts); the answer's `redrafts`, where the action
   * was a re-draft's step, all of them after it (its hero's gone once it's done). `oldBuild`: the call's build is older
   * than MIN_BUILD, an open run's own move (account.ts; saveActions.ts ActionEnv `oldBuild`, HOR-9205). `placed`: the
   * points a camp's "+" put on (HOR-9343).
   */
  apply(save: GameSave, action: GameAction, seed: number, stamp: number, redrafts?: unknown, craftProven?: CraftProven, craftRefused?: CraftProven, oldBuild?: boolean): { ok: true; save: GameSave; redrafts?: unknown; placed?: number } | { ok: false; error: string };
  /** The wings and glow written into `save`, in place. */
  grant(save: GameSave, grant: Grant): void;
  /**
   * D2's tables (tables.ts): the item tables the rules roll from (itemstats.json), and the hirelings' (hirelings.json:
   * a hireling's Strength and Dexterity for his doll, HOR-7594), each null for none: without the hirelings', a move on
   * his doll is refused, as before them.
   */
  /** `warlock` (HOR-4429): the bucket's warlock.json, whose itemstats rows D2R's rules lay over `itemStats`; the classic's ignore it. */
  useTables(itemStats: unknown | null, hirelings?: unknown | null, warlock?: unknown | null): void;
  /**
   * An online run's end (HOR-7089) on a copy of `save`: Charsi's, Gheed's and Akara's wares for `cls` rolled anew as
   * offline's end of a run rolls them (meta.ts restock), every draw from `seed` and each new item's id from it and
   * `stamp`; the run no longer under way, and a Terror tier left under way with nothing saved settled (terror.ts
   * settleTiers, HOR-7702). `save` is never changed. `run`, the run that ended: a Tools of the Trade run that ended with
   * The Smith's fall (`won`: its end `won` and a last boss's fall in it) marks the craft it opened (at `started` or after)
   * won, its item claimable once its replay proves it; one that ended otherwise leaves it lost (HOR-8624).
   */
  endRun(save: GameSave, cls: string, difficulty: string, minutes: number, seed: number, stamp: number, run?: EndedRun): GameSave;
  /**
   * Staging's smoke alone (account.ts smokeTerror): `cls`'s Terror ladder open at tier `open`, in place, as a record the
   * game's own reader keeps (HOR-7769: its offers rolled for the tier, terror.ts rollOffers; with none, the next
   * migration's read dropped the ladder and the tier was shut again).
   */
  smokeTerror(save: GameSave, cls: string, open: number): void;
  /**
   * What `save` holds, where it holds any progress (meta.ts hasProgress, saveSummary): its gold, Charsi's upgrades and
   * its items; null for an empty one. The beta's COPY MY LIVE SAVE (HOR-8709, account.ts betaCopy) replaces a beta save
   * that holds any only when asked to, after the game's warning says what it holds.
   */
  held(save: GameSave): { gold: number; upgrades: number; gear: number } | null;
  /** A Hardcore hero of `cls` buried, in place, as her death buries her (meta.ts buryHero); false where she has no record. */
  bury(save: GameSave, cls: string): boolean;
  /** `cls`'s Magic Find as her save holds it (meta.ts heroMagicFind, HOR-7925): the luck reading's divisor; 0 for no such class. */
  magicFind(save: GameSave, cls: string): number;
  /**
   * Why the hero of `cls` can't start this run on `save` (HOR-7089, the design's section 5: the account object checks
   * she can), or null: a difficulty she has open, a Terror tier no deeper than her open one or, for a tier's replay, one
   * she has cleared.
   */
  mayStart(save: GameSave, cls: string, kind: string, difficulty: string, tier: number | null): string | null;
  /**
   * Why `item` (an item as the save holds it) isn't one the game makes, or null (HOR-7090, src/game/online/itemCheck.ts
   * onlineItemFault: the game's whole item check, the leaderboard's rolls and the Forge's).
   */
  itemFault(item: unknown): string | null;
  /**
   * Why `after` isn't the save's `before` as a run leaves an item, or null (HOR-7090, itemCheck.ts itemChangeFault): a
   * run moves an item, or grows an essence's stack, and changes nothing else of it.
   */
  itemChange(before: unknown, after: unknown): string | null;
  /** Why an item a batch brought (a new id) is none a run makes: a stack the game never holds, a level no drop has (HOR-7484, itemCheck.ts addedItemFault). */
  addedItemFault(item: unknown): string | null;
  /**
   * The most essences of each kind, by base, a run can have found (HOR-8171, itemCheck.ts essencesMost): its acts' bosses
   * at Terror tier `tier` (`minutes` no longer counts), and the treasure thieves it can have caught (HOR-8313): a run of
   * The Siege's by `siegeTier`, the deepest tier its clock can have reached, one an act; a run outside Terror's (`tier`
   * null) one a difficulty. The batches hold a run's essences to it (runs.ts).
   */
  essencesMost(tier: number | null, acts: number, minutes: number, kind?: string, siegeTier?: number | null, strays?: boolean): Record<string, number>;
  /**
   * `want` essences of `base` taken back off a copy of `save` (HOR-8171, refusedItems.ts takeEssences): a refused run's
   * claimed stack `id` first, down to `made` at most, then the account's other stacks of the kind but those in `keep`. What
   * each stack gave, and how many were nowhere (`short`).
   */
  takeEssences(save: GameSave, cls: string, take: { base: string; id: string; made: number; want: number; keep?: readonly string[] }): { save: GameSave; taken: TakenStack[]; short: number };
  /** What `takeEssences` took, given back on a copy of `save` (refusedItems.ts giveEssencesBack); what found no room in `left`. */
  giveEssencesBack(save: GameSave, cls: string, taken: readonly TakenStack[]): { save: GameSave; left: TakenStack[] };
  /**
   * Crafted item `id` taken off a copy of `save` wherever it lies (HOR-8811, craftTakeBack.ts takeCraftedItem), its run
   * refused after Charsi handed it over: what was taken (null where it was nowhere: salvaged or sold), the places it was
   * found, how many of the jewels socketed in it went back to hero `cls`, and `soldBy`, the hero who sold it where it lay
   * on Charsi's Buy Back page and nowhere else (HOR-9278), else null.
   */
  takeCraftedItem(save: GameSave, cls: string, id: string): { save: GameSave; item: Record<string, unknown> | null; where: string[]; jewels: number; soldBy: string | null };
  /**
   * What `takeCraftedItem` took, given back on a copy of `save` (craftTakeBack.ts giveCraftedItemBack); `placed` false with
   * no room. `soldBy` (what the take said): back onto Charsi's Buy Back page, never into the hero's bags (HOR-9278).
   */
  giveCraftedItemBack(save: GameSave, cls: string, item: Record<string, unknown>, soldBy?: string | null): { save: GameSave; placed: boolean };
  /**
   * A Terror tier clear's record as the game sends it with its win (HOR-7091, boardRecord.ts readBoardRecord), read
   * against `save`: the record its page shows (its gear the save's, its time the run's `seconds`) and why it doesn't
   * hold, or null where it isn't a record at all.
   */
  boardRecord(save: GameSave, raw: unknown, run: { cls: string; tier: number; seconds: number }, now: number): { record: Record<string, unknown>; fault: string | null } | null;
  /**
   * Whether a Terror run of `cls` from `start` plays an Uber level or Uber Tristram (HOR-7815, the owner's 12 Nov: they
   * go on no board), as the game takes it (Game.ts startTerror, cowLevel.ts takeOffer): `take`, the offer its act's
   * header names and the ticket's run seed, which the run's replay takes too (tools/replay/start.ts offerNamed); none
   * for CONTINUE of a saved tier run, whose offer under way the start save holds. `legacy` (HOR-8160): the header names
   * the offer as a build before named it, which turned an offer into a set's uber (tools/replay/start.ts legacyOffer).
   */
  uberRun(start: GameSave, cls: string, take: { offer: number; seed: number; legacy?: boolean } | null): boolean;
  /**
   * Whether that run plays a Terror tier as the Pit (HOR-8179, pit.ts pitTier): an offer neither the Cow tier, an
   * Uber level nor Uber Tristram. False where the offer can't be told: the run keeps the bounds every run has.
   */
  pitRun(start: GameSave, cls: string, take: { offer: number; seed: number; legacy?: boolean } | null): boolean;
  /** Whether the Pit's rules hold at all (HOR-8852, pit.ts PIT): off, no tier run is the Pit, a replay's neither. */
  pitOn(): boolean;
  /** Whether an item a Pit tier's run found is loot only its boss pays (HOR-8179, itemCheck.ts pitLoot). */
  pitLoot(item: unknown): boolean;
  /** The most loot items a Pit tier's boss pays at `tier` (HOR-8179, itemCheck.ts pitItemsMost). */
  pitItemsMost(tier: number): number;
  /**
   * Where the hero of `cls` stands in `save` (HOR-7091, Hardcore's ladder): her level and experience, her run under way's
   * or else her bank's (meta.ts campSelf), a new hero's 1 and 0; null where the save holds no hero of `cls` (buried).
   */
  heroStanding(save: GameSave, cls: string): { level: number; xp: number } | null;
  /**
   * The hero of `cls`'s experience in all (HOR-7090): every level's she has passed and her experience into this one,
   * the most of her bank's and her run under way's; 0 with no hero. The cap on a run's experience counts it, so a level
   * gained counts what it cost.
   */
  heroXp(save: GameSave, cls: string): number;
  /**
   * The deepest Terror tier any of the account's heroes has cleared in this mode, retired ones too, 0 for none (climb.ts
   * deepTier, but never by Hardcore's fallen, which a batch writes): a run's gold by it where it's deeper than the ticket
   * (runLimits.ts goldTier, HOR-8931, HOR-9217, HOR-9725).
   */
  deepTier(save: GameSave): number;
  /** Why the hero of `cls`'s build is none play gives (saveCheck.ts heroProblem, her bank's or her run's), or null. */
  heroFault(save: GameSave, cls: string): string | null;
  /**
   * Why what a run's batch wrote of `cls`'s own records is none play writes there, or null (HOR-7484, serverRules.ts
   * runWriteFault): Skill Modifier points past the Codexes read, a hireling hired, renamed or changed in a run. `run`:
   * the save the run started from and the Codexes it found (its `codex` events, HOR-7684), which a Codex picked up and
   * read between two batches is counted by; and `take` (HOR-8460), its Terror offer as uberRun's, whose key or organ set
   * the batch may spend with the offer already rolled away by the tier's end in the same batch, and whose Pandemonium
   * level its uber's fall marks done (HOR-8936); `continued`, a CONTINUE of a saved tier run, whose level is the offer
   * under way in its start save.
   */
  runWriteFault(before: GameSave, after: GameSave, cls: string, run?: { start: GameSave | null; found: number; take?: { offer: number; seed: number; legacy?: boolean } | null; continued?: boolean }): string | null;
  /**
   * The run as one of The Siege's (HOR-8155, siegeCheck.ts siegeRunOf), or null: by its ticket (`siege`, The Infernal
   * Siege's at its start tier) or, for CONTINUE, by the saved run `start` holds.
   */
  siegeRun(start: GameSave | null, cls: string, kind: string, tier: number | null): SiegeTicket | null;
  /** The deepest tier a run of The Siege can stand at after `seconds` of game time with `acts` begun (siegeCheck.ts siegeMostTier). */
  siegeMostTier(run: SiegeTicket, seconds: number, acts: number): number;
  /**
   * Why a batch writes `cls`'s Siege record further than its run can have taken it, or null (siegeCheck.ts siegeFault);
   * `buried`, a Hardcore death's batch, may take it out whole (HOR-8243).
   */
  siegeFault(before: GameSave, after: GameSave, cls: string, run: SiegeTicket | null, seconds: number, acts: number, buried?: boolean): string | null;
  /**
   * Why a batch writes `cls`'s saved run's Siege (what CONTINUE starts from) further than its run can have taken it, or
   * null (HOR-8622, siegeCheck.ts savedSiegeFault): its clock, its depth and its boons.
   */
  savedSiegeFault(before: GameSave, after: GameSave, cls: string, run: SiegeTicket | null, seconds: number, acts: number): string | null;
  /** The best a batch wrote of `cls`'s Siege record, for the board (HOR-8155, siegeBoard.ts siegeBestWritten), or null. */
  siegeBest(before: GameSave, after: GameSave, cls: string): { tier: number; time: number; kills: number; infernal?: true } | null;
  /**
   * The place a Hardcore death's batch says its run of The Siege reached, its burial having taken the record out
   * (HOR-8621, siegeBoard.ts siegeDeathBest): from its `death` event, held to the run's clock, or null.
   */
  siegeDeathBest(before: GameSave, after: GameSave, events: readonly { kind: string; data?: Record<string, unknown> }[], cls: string, run: SiegeTicket, seconds: number, acts: number): { tier: number; time: number; kills: number; infernal?: true } | null;
}

let installed: Rules | null = null;
let installedD2r: Rules | null = null;

/**
 * The rules from now on: the Worker's entry and the tests put the game's in. `d2r` (HOR-4429): the same game's rules a
 * second time with D2R's Warlock installed (online/build.ts bundles it from online/d2rRules.ts), for the accounts that
 * play on a D2R extraction that has him; every other account plays on `rules`, the classic game, as before.
 */
export function useRules(rules: Rules, d2r: Rules | null = null) {
  installed = rules;
  installedD2r = d2r;
}

/** The rules put in, or an error that says the entry didn't: D2R's with the Warlock where `d2r`, else the classic game's. */
export function rules(d2r = false): Rules {
  if (d2r) {
    if (!installedD2r) throw new Error("D2R's rules aren't in: the Worker starts from online/worker.ts.");
    return installedD2r;
  }
  if (!installed) throw new Error("The game's rules aren't in: the Worker starts from online/worker.ts.");
  return installed;
}

/** Whether D2R's rules are in (the Worker's are; a test's may not be). */
export function hasD2rRules(): boolean {
  return installedD2r !== null;
}
