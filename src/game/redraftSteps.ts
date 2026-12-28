// Akara's re-draft as save actions (HOR-7599, option B): online, each hand, pick, reroll, skip, banish and the last
// hand's Done is an action the account object checks against the re-draft it holds open, outside the save, and the game's
// copy applies with the same seed, so both show the same hand and write the same hero. Offline the re-draft stays
// Game.redraftKept's own loop, on the device, as it always was; these steps run its rules on the save.
//
//  - What the save holds of a re-draft (as offline writes it after each step, resume.ts redraftWritten): the drafted
//    build and the levels still owed (`run.redraft`), so each step rebuilds the build from it (meta.ts redraftTarget,
//    redraftBuild). What it doesn't (`OpenRedraft`): the hand shown, the rerolls, skips and banishes left for this
//    re-draft alone, the cards banished in it and the evolutions passed over. The server keeps that in the account
//    object's storage (online/src/account.ts), the game's copy in memory (online/sync.ts), each taking it from the
//    step's answer (`Done.redraft`: the next, or null once it's done).
//  - Every hand is drawn from its action's seed (upgrades.ts redraftChoices, through saveActions.ts's drawingFrom), so
//    the server's seed decides it, never the game's.
import type { ClassName } from './classes/kit.ts';
import { kitFor } from './classes/index.ts';
import type { Difficulty } from './difficulty.ts';
import type { HeroView } from './heroView.ts';
import { keepRedraft, keepRun, legitAgain, redraftBuild, redraftTarget, type Save } from './meta.ts';
import { newPlayer } from './player.ts';
import { redraftWritten } from './resume.ts';
import { freeUnheldMods } from './skillModSave.ts';
import type { World } from './types.ts';
import { applyRedraft, choiceKey, redraftChoices, type Build, type Choice } from './upgrades.ts';

/** A re-draft open (HOR-7599): what of it the save doesn't hold. */
export interface OpenRedraft {
  cls: ClassName;
  /** Her saved run re-drafted (Akara's, the Token's, a continue), else her bank (a waypoint start's), `bound` its start. */
  onRun: boolean;
  bound: Difficulty | null;
  /** This re-draft's Reroll, Skip and Banish left: a new run's, spent here alone. */
  rerolls: number;
  skips: number;
  banishes: number;
  /** The cards banished in it, every kind (the save keeps an evolution's alone), and the evolutions passed over. */
  banished: string[];
  passed: string[];
  /** The hand shown. */
  hand: { choice: Choice; levels: number }[];
}

/** The re-drafts open, one a hero at most (HOR-7599): each blocks its own hero's actions alone (saveActions.ts). */
export type OpenRedrafts = Partial<Record<ClassName, OpenRedraft>>;

/** `open` with `cls`'s re-draft as a step left it: the next, or gone once it's done. */
export function redraftsAfter(open: OpenRedrafts, cls: ClassName, after: OpenRedraft | null): OpenRedrafts {
  const { [cls]: _, ...rest } = open;
  return after ? { ...rest, [cls]: after } : rest;
}

/** What a step did: the re-draft open after it, or null once it's done, and the Skill Modifier points it freed. */
export type RedraftAfter = { open: OpenRedraft | null; freed: number };

/** The drafted build as the save holds it now, with this re-draft's own counts and bans: null with nothing to draft. */
function drafted(save: Save, open: Pick<OpenRedraft, 'cls' | 'onRun' | 'bound'> & Partial<OpenRedraft>) {
  const target = redraftTarget(save, open.cls, open.onRun, open.bound ?? undefined);
  const kit = kitFor(open.cls);
  if (!target || !kit) return null;
  const build = redraftBuild(save, kit, target.hero, target.playing);
  if (open.rerolls !== undefined) Object.assign(build, { rerolls: open.rerolls, skips: open.skips, banishes: open.banishes });
  if (open.banished) build.banished = new Set(open.banished);
  const owed = target.hero.run.redraft ?? 0;
  /** The build and what's owed written into the hero, as Game.redraftKept's `write`. */
  const write = (at: number) => {
    const written = redraftWritten(target.hero, build, at);
    if (target.onRun) keepRun(save, written);
    else keepRedraft(save, open.cls, written);
  };
  return { target, build, owed, write };
}

/**
 * The open re-draft's hand as the game shows it (Game.redraftOnline): the build drawn on, with its counts, and the levels
 * still owed. Null with nothing to draft.
 */
export function redraftShown(save: Save, open: OpenRedraft): { build: Build; owed: number } | null {
  const found = drafted(save, open);
  return found && { build: found.build, owed: found.owed };
}

/** A hero standing for the cards' passives and trees (applyChoice), as Game.redraftKept's own: nothing of it is kept. */
const standIn = (cls: ClassName): World => ({ player: newPlayer(cls, null as unknown as HeroView), gold: 0 }) as unknown as World;

/** The re-draft's end, as Game.redraftKept's `done`: the hero legit again, the points on skills she no longer holds freed. */
function finish(save: Save, cls: ClassName, build: Build, owed: number, write: (owed: number) => void): RedraftAfter {
  legitAgain(save);
  const freed = freeUnheldMods(save, cls, [...build.skills.map((s) => s.id), ...Object.keys(build.passives)]);
  write(owed);
  return { open: null, freed };
}

/** The next hand drawn (from the action's seed), and the re-draft open with it, or done where it's empty. */
function next(save: Save, open: OpenRedraft, build: Build, owed: number, playing: Difficulty, write: (owed: number) => void): RedraftAfter {
  const hand = redraftChoices(build, owed, playing, new Set(open.passed));
  if (hand.length === 0) return finish(save, open.cls, build, owed, write);
  return { open: { ...open, rerolls: build.rerolls, skips: build.skips, banishes: build.banishes, banished: [...build.banished], hand }, freed: 0 };
}

/** A re-draft opened for `cls` (Akara's, the Token's, a start's), its first hand drawn; null with nothing to draft. */
export function openRedraft(save: Save, cls: ClassName, onRun: boolean, bound: Difficulty | null): RedraftAfter | null {
  const found = drafted(save, { cls, onRun, bound });
  if (!found) return null;
  const { target, build, owed, write } = found;
  const open: OpenRedraft = { cls, onRun, bound, rerolls: build.rerolls, skips: build.skips, banishes: build.banishes, banished: [...build.banished], passed: [], hand: [] };
  return next(save, open, build, owed, target.playing, write);
}

/** A step of the open re-draft: what it did, or null where it's refused (not in the hand, none left, not the last hand). */
export function redraftStep(save: Save, open: OpenRedraft, step: { kind: 'pick' | 'banish'; index: number } | { kind: 'reroll' | 'skip' | 'done' }): RedraftAfter | null {
  const found = drafted(save, open);
  // Nothing left to draft under it (her bank or run gone since): it closes, nothing written, so it never holds the
  // account's actions back (`busy`).
  if (!found) return { open: null, freed: 0 };
  const { target, build, write } = found;
  let { owed } = found;
  const at = 'index' in step ? open.hand[step.index] : null;
  if ('index' in step && !at) return null;
  switch (step.kind) {
    case 'pick': {
      const passed = new Set(open.passed);
      // Passed over: an evolution beside the card she took, unless that was an evolution too.
      if (at!.choice.type !== 'evolve') for (const { choice } of open.hand) if (choice.type === 'evolve') passed.add(choiceKey(choice));
      owed -= applyRedraft(build, standIn(open.cls), at!.choice, at!.levels).placed;
      write(owed);
      return next(save, { ...open, passed: [...passed] }, build, owed, target.playing, write);
    }
    case 'reroll':
    case 'skip': {
      const left = step.kind === 'reroll' ? 'rerolls' : 'skips';
      if (build[left] <= 0) return null;
      build[left]--;
      write(owed);
      return next(save, open, build, owed, target.playing, write);
    }
    case 'banish':
      if (build.banishes <= 0) return null;
      build.banishes--;
      build.banished.add(choiceKey(at!.choice));
      write(owed);
      return next(save, open, build, owed, target.playing, write);
    case 'done':
      // Done ends a last hand of evolutions alone (Game.redraftKept's `last`): the bases stay ready for a chest.
      if (!open.hand.every(({ choice }) => choice.type === 'evolve')) return null;
      return finish(save, open.cls, build, owed, write);
  }
}
