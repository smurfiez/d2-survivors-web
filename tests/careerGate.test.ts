// The career and the arms from its heroes (HOR-2215), which the pacing check plays by default: the career keeps the
// game's save whole and its systems on, and the old arms stay named. The release's balance check is check.ts (HOR-2673).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { CAREER_SAVE, CAREER_SYSTEMS, saveFields } from '../tools/harness/career.ts';
import type { CampVisit, RunRecord } from '../tools/harness/summary.ts';
import { ALL_ARMS, ARMS, armsNamed, CAIN_ARMS, CLASSES, evaluate, GATE_ARMS, TARGETS } from '../tools/harness/targets.ts';

const META = readFileSync(fileURLToPath(new URL('../src/game/meta.ts', import.meta.url)), 'utf8');

describe("the career has every field of the game's save", () => {
  test('each of meta.ts Save fields is played, the camp\'s, a screen\'s, or off with its reason (career.ts CAREER_SAVE)', () => {
    const fields = saveFields(META);
    expect(fields.length).toBeGreaterThan(30);
    // A field the game adds to the save fails here until the career plays it or says why not.
    expect(fields.filter((f) => !(f in CAREER_SAVE))).toEqual([]);
    // And none listed that the save no longer has.
    expect(Object.keys(CAREER_SAVE).filter((f) => !fields.includes(f))).toEqual([]);
  });

  test("the systems a player has are the camp's, on by default: ranks, the merc, Cain", () => {
    for (const field of ['ranks', 'extraRanks', 'mercs', 'cain']) expect(Object.keys(CAREER_SAVE[field])).toEqual(['camp']);
  });

  test("each system is read off a career's camps", () => {
    const camp = (c: Partial<CampVisit>): CampVisit => ({ t: 0, difficulty: 'normal', goldIn: 0, goldOut: 0, rings: 0, rewards: 0, ...c });
    const run = (camps: CampVisit[]) => ({ career: { attempts: [], camps, reached: [], saves: {} } }) as Pick<RunRecord, 'career'>;
    const on = (r: Pick<RunRecord, 'career'>) => CAREER_SYSTEMS.filter((s) => s.on(r)).map((s) => s.id);
    expect(on(run([camp({})]))).toEqual([]);
    expect(on(run([camp({ hired: 'rogue', bought: { vitality: 1 } }), camp({ rings: 1 })]))).toEqual(['merc', 'Cain', 'ranks']);
    expect(on(run([camp({ rewards: 2 })]))).toEqual(['Cain']);
  });
});

describe("the gate's arms", () => {
  test('the career first, then the arms that start as its heroes; every one of them with a merc, Cain and ranks of its own', () => {
    expect(GATE_ARMS.map((a) => a.id)).toEqual(['career', 'terror-push', 'still-hell', 'still-terror']);
    expect(GATE_ARMS[0].args).toContain('--career');
    expect(GATE_ARMS[0].runs).toBe(3);
    for (const a of GATE_ARMS.slice(1)) expect(a.args).toContain('--from-save');
    // No twin: no --cain, no --ranks, no --merc in the gate.
    for (const a of GATE_ARMS) for (const twin of ['--cain', '--ranks', '--merc']) expect(a.args).not.toContain(twin);
  });

  test('the arms before stay named, for the tickets that need them, outside the gate', () => {
    for (const id of ['fresh', 'gearless', 'replay', 'afk-1', 'afk-2', 'fresh-hell', 'continued-returning', 'terror-climb-cain']) expect(armsNamed([id]).map((a) => a.id)).toEqual([id]);
    expect(ALL_ARMS.length).toBe(GATE_ARMS.length + ARMS.length + CAIN_ARMS.length);
    for (const a of [...ARMS, ...CAIN_ARMS]) expect(GATE_ARMS).not.toContain(a);
  });

  test('the Terror rows list every class', () => {
    const run = (cls: string, tier: number) => ({ id: `${cls}-push`, cls, end: { reason: 'died', tier }, tiers: [] }) as unknown as RunRecord;
    const judged = evaluate({ 'terror-push': CLASSES.map((cls, i) => run(cls, 3 + i)) }, 19.2, TARGETS.filter((t) => t.id === 'push-classes' || t.id === 'push-tier'));
    const classes = judged.find((j) => j.target.id === 'push-classes')!;
    expect(classes.parts.map((p) => p.label)).toEqual(CLASSES.map((c) => c.slice(0, 3)));
    // The seven, and D2R's Warlock where the d2/ folder installs him (HOR-4429, builds.ts playedClasses).
    expect(CLASSES.filter((cls) => cls !== 'warlock')).toHaveLength(7);
    // The median of tiers 3 up, a class a tier: 6 of the seven, 7 (6.5 up) with him.
    expect(judged.find((j) => j.target.id === 'push-tier')!.parts[0].value).toBe(Math.round(3 + (CLASSES.length - 1) / 2));
  });
});
