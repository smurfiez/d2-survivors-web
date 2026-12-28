// A Hardcore death (HOR-3537, docs/design/2026-10-26-hardcore.md "A death"): the first time her life reaches 0 she's
// dead for good, with all she wore and carried, and it's written before anything shows (Game.ts dieForGood, before the
// death's sound, animation or screen), in this order:
//
//   1. her grave, outside the save: deathSeams.grave, graves.ts layGrave (HOR-3539), into every store beside the save;
//   2. the save: her fields gone (meta.ts buryHero), her life laid in Save.fallen (fallen.ts), written urgently, so the
//      desktop app flushes it to disk at once (writeSave's urgent);
//   3. her death to the service (HOR-3540, hcLife.ts): her life record ends on it and moves into the death's call, kept
//      in the save (Save.lifeOut) before the write, and sent after it at once with fetch's keepalive, till confirmed.
//
// A closed tab, a crash or Alt+F4 during the animation keeps nothing of her. A seam that throws is noted and the death
// goes on, so a grave that can't be laid never keeps her alive, and a service that can't be told never unwrites her.
//
// What isn't a death stays as it is: a Terror tier's time limit ends the run alive (endsForGood), and SAVE AND EXIT or a
// closed tab is D2's chickening, the act started over by CONTINUE. Hardcore's START OVER buries every living hero the
// same way first (buryAll), so it's never a way out.
import { DIFFICULTIES, type Difficulty } from './difficulty.ts';
import type { ClassName } from './classes/kit.ts';
import { attempt } from './diagnostics.ts';
import { layGrave } from './graves.ts';
import { addFallen, MAX_TIME, MAX_XP, packGear, type FallenHero } from './fallen.ts';
import { MAX_LEVEL } from './config.ts';
import type { EquipSlot, Item } from './items.ts';
import { lifeDied } from './hcLife.ts';
import { buryHero, campSelf, livingHeroes, writeSave, type Save } from './meta.ts';
import { bestTier } from './terror.ts';
import { heroIdFor } from './climb.ts';

/** The death's seams (HOR-3539's grave, HOR-3540's life record and service), each given the fallen hero and her save. */
export interface DeathSeams {
  /** Before the save is written: her grave outside it, so a crash between the two still kills her (HOR-3539). */
  grave(fallen: FallenHero, save: Save): void;
  /** Before the save is written: her life record ends on her death, its call kept in the save to send (HOR-3540). */
  life(fallen: FallenHero, save: Save): void;
  /** After the save is written: nothing since HOR-7493 (offline has no leaderboard; her death went to its service). */
  service(fallen: FallenHero, save: Save): void;
}

/** The seams: her grave (graves.ts, HOR-3539), her life record and the service (hcLife.ts, HOR-3540). Tests set them to see the order. */
export const deathSeams: DeathSeams = {
  grave: (fallen) => layGrave(fallen),
  // Her record ends on her death; no call is kept to send (HOR-7493: offline has no leaderboard).
  life: (fallen, save) => void lifeDied(save, fallen),
  service: () => {},
};

/**
 * Whether the run's end is a Hardcore death, for good: a death in a Hardcore save, not a Terror tier's time limit
 * (which ends the run alive, costing the tier open as a Softcore tier death does) and not a ?terror= test run (which
 * changes nothing of the save). Softcore's every death is as it was.
 */
export function endsForGood(save: Pick<Save, 'mode'>, end: { timeUp: boolean; test: boolean }): boolean {
  return save.mode === 'hc' && !end.timeUp && !end.test;
}

/** What a run knows of her as she falls (Game.ts dieForGood). */
export interface DeathFacts {
  cls: ClassName;
  level: number;
  xp: number;
  difficulty: Difficulty;
  tier: number | null;
  /** 0-based, as the world keeps it. */
  act: number;
  side: 'cows' | 'tristram' | null;
  /** The run's time on her difficulty, in seconds. */
  time: number;
  /** The killing blow's monster and skill (deathCause.ts), or none. */
  by: { who: string | null; what: string | null } | null;
  worn: Partial<Record<EquipSlot, Item>>;
  /** When, in ms since 1970. */
  now: number;
}

/**
 * Her record in Save.fallen from what the run knows (DeathFacts), and her permanent hero id and best tier from `save`,
 * before she's buried. Each number held within what readFallen reads, so a record never fails its strict read and drops
 * her from the fallen.
 *
 * Her id is made now where she has none (climb.ts heroIdFor, HOR-9049): online nothing made it before, as the page's
 * save is the server's as it is (no loadSave's syncClimbs), its writes skip writeSave's heroIds and the life check-in
 * is offline's, so a hero made online who never cleared or lost a Terror tier fell with no grave. A record of another
 * hero of her class (one who fell before her) isn't hers: syncClimb gives her one of her own.
 */
export function fallenOf(save: Save, f: DeathFacts): FallenHero {
  const gear = packGear(f.worn);
  const hero = save.mode === 'hc' ? heroIdFor(save, f.cls, f.now) : save.climbs?.[f.cls]?.hero;
  const best = bestOf(save, f.cls);
  return {
    cls: f.cls,
    level: Math.min(MAX_LEVEL, Math.max(1, Math.floor(f.level))),
    xp: Math.min(MAX_XP, Math.max(0, Math.floor(f.xp))),
    difficulty: f.difficulty,
    ...(f.tier !== null && { tier: f.tier }),
    ...(best && { best }),
    act: Math.min(5, Math.max(1, f.act + 1)),
    ...(f.side && { side: f.side }),
    at: Math.floor(f.now / 1000),
    time: Math.min(MAX_TIME, Math.max(0, Math.floor(f.time))),
    ...(f.by?.who && { by: f.by.who.slice(0, 64) }),
    ...(f.by?.what && { skill: f.by.what.slice(0, 64) }),
    ...(hero && { hero }),
    ...(gear && { gear }),
  };
}

/** `cls`'s best Terror tier cleared (terror.ts bestTier), as FallenHero.best holds it: none for 0. */
function bestOf(save: Save, cls: ClassName): number | undefined {
  const best = Math.min(9999, Math.floor(bestTier(save, cls)));
  return best >= 1 ? best : undefined;
}

/**
 * The death written, in its order: the grave (HOR-3539's seam), the save with her buried and laid in Save.fallen,
 * urgently, then the service (HOR-3540's seam). Whether the save was written.
 */
export function hardcoreDeath(save: Save, fallen: FallenHero): boolean {
  attempt('hardcore: the grave', () => deathSeams.grave(fallen, save));
  attempt('hardcore: the life record', () => deathSeams.life(fallen, save));
  buryHero(save, fallen.cls);
  save.fallen = addFallen(save.fallen, fallen);
  const written = writeSave(save, true);
  attempt('hardcore: the service', () => deathSeams.service(fallen, save));
  return written;
}

/**
 * Hardcore's START OVER (meta.ts startOver): every living hero buried first, each as a death is written
 * (hardcoreDeath), as she stands in the camp, `end` 'startOver'. Her record's place is her saved run's, else her bank's.
 * The save's dead, hers among them, for the new save. Softcore's buries nobody.
 */
export function buryAll(save: Save, now = Date.now()): FallenHero[] {
  if (save.mode !== 'hc') return [];
  for (const cls of livingHeroes(save)) {
    const self = campSelf(save, cls) ?? save.heroes?.[cls]?.run ?? save.heroes?.[cls]?.kept;
    if (!self) continue;
    const tier = self.run.terror ?? null;
    const fallen = fallenOf(save, {
      cls,
      level: self.run.level,
      xp: self.run.xp,
      difficulty: DIFFICULTIES.includes(self.difficulty) ? self.difficulty : 'normal',
      tier,
      act: self.act - 1,
      side: null,
      time: 0,
      by: null,
      worn: save.equippedByClass[cls] ?? {},
      now,
    });
    hardcoreDeath(save, { ...fallen, end: 'startOver' });
  }
  return save.fallen ?? [];
}

/** D2's own line for a Hardcore death (its string tables' Harddeathmessage), in place of what a Softcore death costs. */
export const HARDCORE_DEATH_LINE = 'Your deeds of valor will be remembered';
