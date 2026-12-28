// When a run is saved to resume, and when its saved run goes (HOR-314). Game tells it what the run does; it keeps the
// hero's saved run (meta.ts Hero.run, resume.ts SavedRun) in step:
//
// - A new run with the hero replaces its saved run. A resumed run is the saved one, and keeps it.
// - As each act after the first begins out of the loading screen, the run is saved there, and so is a continued
//   difficulty's Act I and the run as it takes the cow portal (HOR-375), all at their act's start.
// - The saved run is the hero as the act began (HOR-2276, HOR-2240): her level and experience, build, belt, revives and
//   kills then, which CONTINUE starts over with its monsters back, as D2's respawn. What she gains in the act is at
//   stake until its end, as a death's is: Save and Exit, a closed tab or a killed one (iOS kills tabs, under memory
//   pressure or in the background, often with no pagehide) cost the act's gains and nothing more, so none of them dodges
//   a death's cost. Checkpoints (every CHECKPOINT_EVERY seconds of play, as the page is hidden or closed, and as the Esc
//   menu comes up) keep only what can't be had twice: the chests carried in that she has opened since, and the treasure
//   thief once he has come (HOR-2552: the run's roll, met). A fresh run's Act I keeps nothing: CONTINUE would be a new
//   run, with a roll of its own.
// - The chests the run carried into the act (an act boss's) are part of that act's start, so the saved run keeps those
//   still unopened; a chest the act itself gave, picked up and not yet opened, isn't kept: the act gives it again. A
//   level-up owed is kept, as the hero's level is: CONTINUE offers it. Nothing is replayed onto a saved run: it's the
//   run's state as it was, and CONTINUE puts that back.
// - An act boss's fall wins his act (HOR-1340), as D2's quest is done once: the run is saved past him, as the next act's
//   start, his chest and every other the run has with it, as his portal would carry them. CONTINUE goes on from there
//   and never brings him back, so his chest is the hero's once.
//   The Siege's act boss too (HOR-8617), saved as he falls into the act of the first of his red portals that holds no
//   treat (siege.ts continueDoor), never as his act's start: CONTINUE after SAVE AND EXIT at his portals had brought
//   him back at the same clock, his keys and drops farmed for ever at a tier that stood still.
// - A run of The Siege's clock is never the act's start's (HOR-8617): every checkpoint keeps the played time and the
//   deepest tier it stands at, counted back from the act's start (siege.ts siegeSaved), so CONTINUE starts the act over
//   at the tier it was left at, never at a frozen one: half an act can't be farmed again and again.
// - Death or Baal's death ends the run, and its saved run with it: as he falls, not as his portal is taken (HOR-965).
//
// And the run's gold (HOR-322, RunGold below): the saved run holds none, so it's banked into the save as the run ends or
// is left, and also whenever the page is hidden or closed during the run, so a closed tab keeps it as D2's disconnect
// keeps a character's gold. Game checkpoints the run before each bank, so the save never holds a chest's gold beside a
// saved run that still has that chest to open.
import type { ClassName } from './classes/kit.ts';
import { dropRun, keepRun, placePoints, savedRun, writeSave, type Save, type Whose } from './meta.ts';
import { captureRun, MAX_CHESTS, resetSnapshot, type RunHost, type SavedRun } from './resume.ts';
import { siegeSaved } from './siege/siege.ts';
import type { Kit } from './classes/index.ts';
import { ACT_ONE_NOTE, type SaveNote, unwritableNote } from './saveTrouble.ts';
import { ATTRIBUTES, type Attribute } from './upgrades.ts';

/**
 * Seconds of play between a run's checkpoints (HOR-765): how far back a killed tab resumes at most. Each one that
 * changed writes the save (tens of KB, a few hundred with a full stash: a millisecond or two on a phone), as picking up
 * an item already does.
 */
export const CHECKPOINT_EVERY = 15;

/** A JSON copy, as resume.ts captureRun copies the run's counters. */
const copied = <T>(value: T): T => JSON.parse(JSON.stringify(value));

export class RunSaver {
  /** The act the run is saved at, 1-5, or 0 while it has none (a resumed run on its way in, or the run has ended). */
  act = 0;
  /** The chests the run carried into the act and hasn't opened yet: the first ones in its queue. */
  private chests = 0;
  /** The world time the act it's saved at began. */
  private time = 0;
  /**
   * The act's boss has fallen (HOR-1340, actWon): the run is saved as the next act's start, with every chest it has, not
   * only those it carried in. Unset as the next act begins.
   */
  bossDown = false;
  /** The saved run as last kept, as JSON: a checkpoint that would keep the same is skipped. */
  private last = '';
  /** The hero as the act it's saved at began (HOR-2276): what every checkpoint keeps of her. Null before one has. */
  private start: SavedRun | null = null;
  /** Seconds of play since the last periodic checkpoint. */
  private played = 0;
  /** Whose run it is (HOR-2240): the class's hero's, or a retired copy's playing out her saved run. */
  whose: Whose = 'hero';
  private save: () => Save;
  private host: RunHost;

  /** `save` is the save as it is now (Transfer Save can replace it between runs); `host` the run (resume.ts). */
  constructor(save: () => Save, host: RunHost) {
    this.save = save;
    this.host = host;
  }

  /**
   * A run of `cls` starts: a new one replaces the hero's saved run, and is in Act I from its start (world time 0), saved
   * once its hero has a level to keep; a resumed one is the saved run, and waits for its act (actBegan). The caller
   * writes the save.
   */
  started(cls: ClassName, resumed: boolean, whose: Whose = 'hero') {
    this.whose = whose;
    if (!resumed) dropRun(this.save(), cls);
    this.act = resumed ? 0 : 1;
    this.time = this.chests = this.played = 0;
    this.bossDown = false;
    this.last = '';
    this.start = null;
  }

  /**
   * Act `act` (2-5, or 1 on a continued difficulty or as the cow portal is taken, HOR-375) has begun, the run carrying
   * `chests` unopened chests into it: it's saved, as the act began (the act's start in play), and written at once.
   */
  actBegan(act: number, chests: number) {
    // Tools of the Trade's run (HOR-8111) is never kept: left, it's lost, its craft with it.
    if (this.host.world.craft) return;
    this.act = act;
    this.time = this.host.world.actStart;
    this.chests = chests;
    this.played = 0;
    this.bossDown = false;
    this.start = captureRun(this.host, act);
    // Onto disk at once (HOR-529): CONTINUE after the app is closed starts where this says.
    if (this.checkpoint(true)) writeSave(this.save(), true);
  }

  /**
   * The act's boss has fallen (HOR-1340), Andariel, Duriel, Mephisto or Diablo: his act is won, as D2's quest is done
   * once a difficulty. The run is saved past him, as act `next` (2-5) begins now, as his portal would take it there:
   * every chest the run has comes with it, his and the floor's, opened from then on as any carried one (chestOpened),
   * and written at once. Before, the saved run stayed at his act's start, the hero as she stood, his chest's picks
   * hers: CONTINUE started his act over with him alive, his chest to take again, as often as the player liked. A save
   * from then still does, once: it says nothing of his fall. Not Baal's or a tier boss's, whose fall ends the run.
   */
  actWon(next: number) {
    this.act = next;
    this.time = this.host.world.time;
    this.bossDown = true;
    this.played = 0;
    this.start = captureRun(this.host, next);
    if (this.checkpoint(true)) writeSave(this.save(), true);
  }

  /**
   * A chest has been opened: one the run carried in (or, past an act boss, any) is no longer the saved run's to open,
   * from the next checkpoint. What it gave can't be given twice, nor lost (HOR-2276): the act's start the saved run
   * keeps is the hero as she opened it, its gift in her build.
   */
  chestOpened() {
    const carried = this.bossDown || this.chests > 0;
    if (this.chests > 0) this.chests--;
    if (carried && this.start) this.start = captureRun(this.host, this.act);
  }

  /**
   * `n` stat points put on `attribute` from the character screen's "+" (HOR-2679): those out of the points she carried
   * into the act (a re-draft's given back, a level banked before it) are a choice, not a gain, as a rested skill is.
   * The act's start keeps them placed, so CONTINUE after Save and Exit or a closed tab doesn't hand them back to place
   * again, as it did after every Akara re-draft. Points the act gave stay at stake with it.
   */
  pointsPlaced(attribute: Attribute, n: number) {
    if (this.start) this.start = placePoints(this.start, attribute, n)[0];
  }

  /**
   * Her build reset in the run (HOR-3213, a Token of Absolution): the act's start the saved run keeps is reset as
   * Akara's re-draft resets a saved run (resume.ts resetSnapshot, within `most`, meta.ts legitMost), its picks owed,
   * so Save and Exit, a closed tab or a killed one never carry her old build back over it: CONTINUE re-drafts it first
   * (Game.runRedraftDue). The points she places from here on out of those come back placed in it, as ever
   * (pointsPlaced). The caller checkpoints and writes the save.
   */
  redrafted(kit: Kit, most: (start: SavedRun) => { points: number; picks: number }) {
    if (this.start) this.start = resetSnapshot(this.start, kit, most(this.start));
  }

  /**
   * AUTO STATS has spent her banked points (upgrades.ts autoAssign), her attributes having stood at `before`: those out
   * of the points she carried into the act stay placed, as the "+"'s do (pointsPlaced, HOR-2988). A level-up's AUTO
   * STATS spent them and told the saved run nothing, so Save and Exit handed them back to place again.
   */
  autoPlaced(before: Readonly<Record<Attribute, number>>) {
    for (const attribute of ATTRIBUTES) {
      const placed = this.host.build.attributes[attribute] - before[attribute];
      if (placed > 0) this.pointsPlaced(attribute, placed);
    }
  }

  /**
   * The saved run kept, in memory: the hero as the act began (HOR-2276), with the chests she carried in and hasn't
   * opened yet. Whether it changed; the caller writes the save. Nothing before an act has begun in the run (a fresh
   * run's Act I: CONTINUE would be a new run, and the campfire would offer one for nothing). `_force` is kept for the
   * callers' sake: an act begun always has its start to keep.
   */
  checkpoint(_force = false): boolean {
    if (!this.act || !this.start || this.host.world.craft) return false;
    const save = this.save();
    const run = this.capture();
    const json = JSON.stringify(run);
    if (json === this.last && savedRun(save, run.cls, this.whose)) return false;
    this.last = json;
    keepRun(save, run, this.whose);
    return true;
  }

  /**
   * `seconds` more of the run in play: every CHECKPOINT_EVERY of them it's checkpointed and, if that changed anything,
   * written (not urgently: the desktop app takes it to disk within a few seconds). Whether it wrote.
   */
  tick(seconds: number): boolean {
    this.played += seconds;
    if (this.played < CHECKPOINT_EVERY) return false;
    this.played = 0;
    if (!this.checkpoint()) return false;
    writeSave(this.save());
    return true;
  }

  /** The run has ended (death, or Baal slain): its saved run goes. The caller writes the save. */
  ended(cls: ClassName) {
    dropRun(this.save(), cls, this.whose);
    this.act = this.chests = 0;
    this.bossDown = false;
    this.last = '';
    this.start = null;
  }

  /**
   * The run as it stands, saved at its act's start: the act it's saved at (the run may be in the Secret Cow Level by
   * now, whose clock is its own), and of its unopened chests only those it carried in. Past the act's boss (actWon),
   * the next act's start: all its chests, and those still on the floor, as his portal sweeps them up (pickups.ts
   * sweepFloor), an act boss's first. At most what a saved run reads (resume.ts MAX_CHESTS), or it wouldn't load.
   */
  private capture(): SavedRun {
    // The hero as the act began; only the chests are now's, and which of her skills she has rested (HOR-373: a choice,
    // not a gain).
    // Read off the run as it stands, as captureRun copies it (resume.ts clone): those alone, where a whole captureRun was
    // made of it for them, every tick of a replay (HOR-8382).
    const now = this.host.run();
    const rested = new Set(this.host.build.skills.filter((s) => s.rested).map((s) => s.id));
    const skills = this.start!.build.skills.map(({ rested: _, ...s }) => (rested.has(s.id) ? { ...s, rested: true } : s));
    // And the treasure thief as now (HOR-2552): once he has come, CONTINUE never brings him again. And the charges her
    // gear has spent (HOR-3570), as an opened chest: what's cast can't be had twice.
    // Past a Siege act boss none (HOR-8617): CONTINUE goes through a red portal with no thief (siege.ts continueDoor),
    // and a door that holds one sets its own (Game.siegeDoor).
    const { thief: _, charges: __, krampus: ___, siege: atStart, ...counters } = this.start!.run;
    const thief = now.thief === undefined || (this.bossDown && now.siege) ? undefined : copied(now.thief);
    // And Krampus as now (HOR-9088), as the thief: once he has come, CONTINUE never brings him again.
    const krampus = now.krampus === undefined ? undefined : copied(now.krampus);
    const charges = now.charges === undefined ? undefined : copied(now.charges);
    // A run of The Siege's clock as it stands now (HOR-8617), its played time and deepest tier counted back from the
    // act's start the saved run comes back at (siege.ts siegeSaved), so CONTINUE comes back at the tier it was left at.
    // The rest (its acts, jumps and boons) as the act began, as the hero's level is.
    const clock = now.siege ? siegeSaved(now.siege, this.time, this.host.world.time) : null;
    const siege = atStart && clock ? { ...atStart, began: clock.began, deepest: Math.max(atStart.deepest, clock.deepest) } : atStart;
    const run = { ...this.start!, run: { ...counters, ...(siege && { siege }), pendingChests: copied(now.pendingChests), ...(thief && { thief }), ...(krampus && { krampus }), ...(charges && { charges }) }, build: { ...this.start!.build, skills } };
    // Not a golden boon chest (HOR-8746, pickups.ts BOON_CHEST, value 2): its boon is the boons', saved as the act began, never an act boss's chest.
    const floor = this.bossDown ? this.host.world.pickups.filter((p) => p.kind === 'chest' && !p.dead && p.value !== 2).map((p) => p.value > 0) : [];
    const chests = this.bossDown ? [...run.run.pendingChests, ...floor].sort((a, b) => Number(b) - Number(a)) : run.run.pendingChests.slice(0, this.chests);
    return { ...run, time: this.time, run: { ...run.run, pendingChests: chests.slice(0, MAX_CHESTS) } };
  }
}

/**
 * Calls `hidden` as the page is hidden (visibilitychange to hidden, `closing` false) or goes (pagehide, true): the last
 * moments a page is sure to get (HOR-765). iOS kills a tab with no beforeunload, under memory pressure or once it's in
 * the background, and often with no pagehide either, so whatever must survive is written in `hidden`, synchronously
 * (localStorage): a closing page gives no time for anything async.
 */
export function onPageHidden(doc: Pick<Document, 'hidden' | 'addEventListener'>, win: Pick<Window, 'addEventListener'>, hidden: (closing: boolean) => void) {
  doc.addEventListener('visibilitychange', () => {
    if (doc.hidden) hidden(false);
  });
  win.addEventListener('pagehide', () => hidden(true));
}

/**
 * The level CONTINUE puts the hero back at: her saved run's, as the act began (HOR-2276), as resume.ts restoreRun sets
 * it. The one level the Esc menu's line (exitNote), the waypoint's Continue row and the campfire say of a saved run
 * (HOR-2114).
 */
export function continueLevel(run: SavedRun): number {
  return run.run.level;
}

/**
 * What SAVE AND EXIT keeps, said under the Esc menu's lines (HOR-529): the saved run (`saved`, its act's numeral and the
 * hero's level, as the menu's checkpoint left it: HOR-765), whose act CONTINUE starts over, while the gear and gold
 * found stay the hero's. With none (a fresh run's Act I at level 1), nothing is saved: the hero's next run starts there
 * anyway.
 */
export function exitNote(saved: { act: string; level: number } | null): string {
  if (!saved) return 'Act I is not saved: your next run starts anew. Your items and gold are kept.';
  return `CONTINUE starts Act ${saved.act} over from its start, at level ${saved.level}. Your items and gold are kept.`;
}

/**
 * What leaving now costs (HOR-2392): CONTINUE puts the hero back at `level`, at the start of Act `act` (its numeral) or
 * of Terror tier `tier`, and she stands at `now`.
 */
export interface LeaveCost {
  act?: string;
  tier?: number;
  level: number;
  now: number;
}

/** The popup for a hero who stands above what CONTINUE gives back (HOR-2392): what she'd lose, named. */
export function lossNote(cost: LeaveCost): SaveNote {
  if (cost.tier !== undefined) {
    return {
      title: 'Your levels in this tier are lost',
      text: `CONTINUE starts Terror tier ${cost.tier} over at level ${cost.level}; you're level ${cost.now} now. Your items and gold are kept.`,
    };
  }
  return {
    title: 'Your levels in this act are lost',
    text: `CONTINUE starts Act ${cost.act} over at level ${cost.level}; you're level ${cost.now} now. Your items and gold are kept.`,
  };
}

/**
 * SAVE AND EXIT GAME's popup when leaving costs nothing more than its line says (HOR-2313): `kept`, the Esc menu's line
 * of what it keeps (exitNote's), asked all the same, as a misclick on the menu ended runs.
 */
export const leaveNote = (kept: string): SaveNote => ({ title: 'Save and Exit Game?', text: kept });

/**
 * What SAVE AND EXIT GAME says in D2's popup before it leaves (HOR-591), or null when it has nothing to warn of (the
 * popup then asks with leaveNote, HOR-2313): the save as it stands
 * `written` or refused by the browser (refused: nothing survives the page), the act the run is saved at (0: none saved,
 * a fresh Act I at level 1, whose next run starts anew), and what leaving costs (`cost`, HOR-2392): a hero above the
 * level CONTINUE gives back is told so on every layout, as a phone held upright may have no room for exitNote's line.
 */
export function exitWarning(written: boolean, act: number, cost: LeaveCost | null = null): SaveNote | null {
  if (!written) return unwritableNote();
  if (act <= 0) return ACT_ONE_NOTE;
  return cost && cost.now > cost.level ? lossNote(cost) : null;
}

/**
 * The run's gold and the bank (HOR-322). The run's gold (World.gold) goes into the save (Save.gold, what Charsi takes)
 * as the run ends or is left: death, Baal's death and Save and Exit (Game.bankGold). A closed tab, a crash or a phone
 * killing a backgrounded page never gets there, so the gold is also banked whenever the page is hidden or closed during
 * the run (pagehide, and visibilitychange to hidden: a backgrounded tab is often killed without a pagehide). What's
 * banked is counted (`banked`), so nothing is banked twice however often the page hides and comes back; the run's gold
 * itself (World.gold) is left as it is, a number the world's checksum reads: taken off it, a page hidden mid-run parted
 * from its replay, which never hides, and an online run was refused (HOR-7457).
 *
 * Banking on a hide doesn't restock Charsi or set a best time: the run hasn't ended, and her stock is replaced after
 * each of a class's runs (meta.ts restock), not each time the page is hidden; that would be a reroll for alt-tabbing.
 * A run the page never comes back to has its restock as the game next opens (HOR-324, meta.ts restockLeft).
 */
export class RunGold {
  /** The run's gold already in the bank, banked as the page was hidden. */
  banked = 0;
  /** A run is under way that its end hasn't banked yet. */
  private live = false;

  /** A run is under way: started, and not yet ended or left. */
  get running() {
    return this.live;
  }

  /** A run starts (a resumed one too: it starts with no gold, its saved run holding none). */
  started() {
    this.banked = 0;
    this.live = true;
  }

  /** The run's whole coins not yet in the bank. */
  private unbanked(world: { gold: number }) {
    return Math.max(0, Math.floor(world.gold) - this.banked);
  }

  /**
   * The page is hidden or closing: during a run, its gold not banked yet goes into the bank now and is written
   * (synchronously: a closing page gives no time for more). Its fraction of a coin stays with the run. Returns what was
   * banked.
   */
  hidden(save: Save, world: { gold: number }): number {
    if (!this.live) return 0;
    const earned = this.unbanked(world);
    if (!(earned > 0)) return 0;
    save.gold += earned;
    this.banked += earned;
    writeSave(save, true);
    return earned;
  }

  /**
   * The run ends or is left: the gold it has left goes into the bank (the caller writes the save). Returns all the run
   * banked, what went in as the page was hidden included. Once only: a run already ended banks nothing more.
   */
  ended(save: Save, world: { gold: number }): number {
    if (!this.live) return 0;
    this.live = false;
    const earned = this.unbanked(world);
    save.gold += earned;
    return this.banked + earned;
  }

  /**
   * The run ends in a Hardcore death (HOR-3537): the gold it carried dies with her, as D2's carried gold does, and
   * nothing more goes into the bank. What went in as the page was hidden stays the bank's. Returns that.
   */
  lost(world: { gold: number }): number {
    if (!this.live) return 0;
    this.live = false;
    world.gold = 0;
    return this.banked;
  }

  /** All the gold the run has found, banked or not: what the HUD shows. */
  found(world: { gold: number }): number {
    return Math.max(this.banked, Math.floor(world.gold));
  }

  /**
   * The gold she carries, what the inventory's gold box shows: during a run the bank and the run's gold it hasn't taken
   * yet, so a pile picked up or AUTO SELL's sale moves it as D2's does (HOR-4345: only a sale from the inventory, paid
   * into the bank at once, did, and players read the rest as lost); the bank alone otherwise.
   */
  carried(save: Save, world: { gold: number } | null | undefined): number {
    return save.gold + (this.live && world ? this.unbanked(world) : 0);
  }
}
