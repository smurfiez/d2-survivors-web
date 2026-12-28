// Each Hardcore hero's life record in the save (HOR-3540, docs/design/2026-10-26-hardcore.md "3. The service: a life it
// saw", docs/design/2026-10-27-life-record.md; src/leaderboard/life.ts has the record's format). Since HOR-7493 offline
// play tells no service of it (no leaderboard), and since HOR-7529 the game holds none of the calls that did (an older
// build's are tests/oldBuild/hcLife.ts, for the old service's tests): her record is kept on the save alone.
//
//  - Her hero id is made with her, at her first run (climb.ts heroIdFor). Her record (Save.lives) follows her id: a new
//    hero's starts anew.
//  - A run's start checks in (`lifeCheckIn`): a run of hers still open on the record (a tab closed mid-run) is checked
//    out first, as an exit, then the new run's ticket goes on it. Each act's start (`lifeAct`) goes on the ticket once.
//    Its end (`lifeEnd`). A death (`lifeDied`, hardcoreDeath.ts) ends her record, and it goes with her.
//  - What an older build left waiting for the service (Save.lifeOut, Save.lifeCalls) is still read strictly into a
//    Hardcore save (`readLifeOut`, `readLifeCalls`), so a save from before reads as it was; nothing sends it.
//
// The record's functions change the save and leave the write to the caller, as climb.ts's do.
import { heroKey } from '../leaderboard/climb.ts';
import { addLifeStep, LIFE_WHYS, lifePrintsHold, newLife, readLifeShape, type Life, type LifeDeath, type LifeEnd, type LifeRecord, type LifeStep, type LifeWhy } from '../leaderboard/life.ts';
import { validateAct, validateCheckIn, validateCheckOut, validateHcDeath, type HcDeathRecord } from '../leaderboard/record.ts';
import type { ClassName } from './classes/kit.ts';
import { CLASS_TREES } from './classes/trees.ts';
import { heroIdFor } from './climb.ts';
import type { FallenHero } from './fallen.ts';
import { newPlayerId } from './leaderboardId.ts';
import type { Save } from './meta.ts';

/** A hero's life record as the save keeps it: the record, her hero id, the ticket of the run open and its acts, and why she doesn't rank. */
export type SavedLife = Life & {
  hero: string;
  /** The open run's ticket (its check-in may be trimmed already), and the acts begun on it. */
  ticket?: string;
  begun?: string[];
  /** Why she doesn't rank, for good, as the service last said. */
  why?: LifeWhy;
};

/** The deaths an older build left waiting for the service's word, at most, as it kept them. */
export const LIFE_OUT = 12;

/**
 * A check-in, an act or a check-out waiting for the service's answer (HOR-4673, Save.lifeCalls): which, the call as
 * sent, and when it was made (ms).
 */
export interface LifeCallOut {
  p: 'checkin' | 'act' | 'checkout';
  c: Record<string, unknown>;
  at: number;
}
/** The calls an older build left waiting, at most, as it kept them. */
export const CALLS_MAX = 48;
const CALL_CHECK = { checkin: validateCheckIn, act: validateAct, checkout: validateCheckOut } as const;

const CLASSES = Object.keys(CLASS_TREES) as ClassName[];
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const HERO_ID = /^[A-Za-z0-9_-]{22}$/;
const TICKET = /^[A-Za-z0-9_-]{22}$/;
const nowSeconds = (now: number) => Math.floor(now / 1000);

/** The records from a save, by class: each as this version writes it, its fingerprints holding; anything else dropped. */
export function readLives(raw: unknown): Save['lives'] {
  if (!isRecord(raw)) return undefined;
  const out: NonNullable<Save['lives']> = {};
  for (const cls of CLASSES) {
    const entry = raw[cls];
    if (!isRecord(entry) || typeof entry.hero !== 'string' || !HERO_ID.test(entry.hero)) continue;
    const life = readLifeShape(entry, ['hero', 'ticket', 'begun', 'why']);
    if (!life || !lifePrintsHold(life)) continue;
    const ticket = typeof entry.ticket === 'string' && TICKET.test(entry.ticket) ? entry.ticket : undefined;
    const begun = Array.isArray(entry.begun) ? entry.begun.filter((w): w is string => typeof w === 'string' && w.length <= 40).slice(0, 16) : undefined;
    const why = (LIFE_WHYS as readonly unknown[]).includes(entry.why) ? (entry.why as LifeWhy) : undefined;
    out[cls] = { ...life, hero: entry.hero, ...(ticket && { ticket }), ...(ticket && begun?.length && { begun }), ...(why && { why }) };
  }
  return Object.keys(out).length ? out : undefined;
}

/** The deaths waiting to be sent, from a save: each a call the service would take, the rest dropped. */
export function readLifeOut(raw: unknown): HcDeathRecord[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: HcDeathRecord[] = [];
  for (const entry of raw.slice(-LIFE_OUT)) {
    const call = validateHcDeath(entry);
    if (!('error' in call)) out.push(call);
  }
  return out.length ? out : undefined;
}

/** The calls waiting, from a save: each one the service would take, the rest dropped. */
export function readLifeCalls(raw: unknown): LifeCallOut[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: LifeCallOut[] = [];
  for (const entry of raw.slice(-CALLS_MAX)) {
    if (!isRecord(entry) || !Object.hasOwn(CALL_CHECK, entry.p as string) || !isRecord(entry.c) || typeof entry.at !== 'number' || !Number.isFinite(entry.at)) continue;
    const p = entry.p as LifeCallOut['p'];
    if (!('error' in CALL_CHECK[p](entry.c))) out.push({ p, c: entry.c, at: entry.at });
  }
  return out.length ? out : undefined;
}

/**
 * `cls`'s record as it stands for her hero now: made with her id from her first run (climb.ts heroIdFor), and anew for
 * a hero who isn't the one it was made for. The caller writes the save.
 */
export function lifeOf(save: Save, cls: ClassName, now = Date.now()): SavedLife {
  const hero = heroIdFor(save, cls, now);
  const held = save.lives?.[cls];
  if (held?.hero === hero) return held;
  const life: SavedLife = { ...newLife(heroKey(hero)), hero };
  save.lives = { ...save.lives, [cls]: life };
  return life;
}

/** Her record as a call sends it: under her key, never her id. */
export function lifeRecord(life: SavedLife): LifeRecord {
  return { k: heroKey(life.hero), base: { ...life.base }, ...(life.fold && { fold: { ...life.fold } }), steps: life.steps.map((s) => ({ ...s })) };
}

/** A run of hers checked in: the run open on her record (a tab closed mid-run) checked out first as an exit. */
export function lifeCheckIn(save: Save, cls: ClassName, now = Date.now()): { life: SavedLife; ticket: string } {
  const life = lifeOf(save, cls, now);
  if (life.ticket) lifeEnd(save, cls, 'x', now);
  const ticket = newPlayerId();
  addLifeStep(life, { k: 'i', t: ticket, a: nowSeconds(now) });
  life.ticket = ticket;
  delete life.begun;
  return { life, ticket };
}

/** An act begun on the run open (`where`: life.ts WHERE), once a ticket: its step, or null (no run open, or begun). */
export function lifeAct(save: Save, cls: ClassName, where: string, now = Date.now()): LifeStep | null {
  const life = save.lives?.[cls];
  if (!life?.ticket || life.begun?.includes(where)) return null;
  const step = addLifeStep(life, { k: 'b', w: where, a: nowSeconds(now) });
  life.begun = [...(life.begun ?? []), where];
  return step;
}

/** The run open ends: a clear, an exit or a death. False with none open (a death in the camp still goes on: `lifeDied`). */
export function lifeEnd(save: Save, cls: ClassName, end: LifeEnd, now = Date.now()): boolean {
  const life = save.lives?.[cls];
  if (!life?.ticket) return false;
  addLifeStep(life, { k: 'e', e: end, a: nowSeconds(now) });
  delete life.ticket;
  delete life.begun;
  return true;
}

/** Where she fell, as her record keeps it, from her among the fallen. */
export const fellOf = (f: FallenHero): LifeDeath => ({
  difficulty: f.difficulty,
  ...(f.tier !== undefined && { tier: f.tier }),
  act: f.act,
  ...(f.side && { side: f.side }),
  at: f.at,
  ...(f.by && { by: f.by }),
  ...(f.skill && { skill: f.skill }),
  ...(f.end && { end: f.end }),
});

/**
 * A death (hardcoreDeath.ts, before the save's write): her record ends on it, a run open or not (START OVER buries her
 * in the camp), and goes with her. Whether she had one. The caller writes the save.
 */
export function lifeDied(save: Save, fallen: FallenHero, now = Date.now()): boolean {
  const cls = fallen.cls;
  const life = save.lives?.[cls];
  if (!life || (fallen.hero && life.hero !== fallen.hero)) return false;
  addLifeStep(life, { k: 'e', e: 'd', a: nowSeconds(now) });
  const { [cls]: _, ...rest } = save.lives!;
  if (Object.keys(rest).length) save.lives = rest;
  else delete save.lives;
  return true;
}
