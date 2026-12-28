import { describe, expect, test } from 'vitest';
import { nextStep, priority, progressFraction, runningCaption, type Plan, type StepState } from '../tools/schedule.ts';

// The extraction's steps as tools/extract-all.ts has them: what reads what, and which start early.
const STEPS: Plan[] = [
  { name: 'Units', weight: 1 },
  { name: 'Floor tiles', weight: 0.5 },
  { name: 'Items', weight: 0.3 },
  { name: 'Monsters', weight: 21 },
  { name: 'Missiles', weight: 10, reads: ['Monsters'], early: true },
  { name: 'Sounds and music', weight: 29, reads: ['Monsters', 'Missiles'], early: true },
  { name: 'Heroes', weight: 8 },
  { name: 'Gear', weight: 13 },
  { name: 'Interface', weight: 0.3 },
  { name: 'Scenery', weight: 8 },
  { name: 'Title and menus', weight: 7 },
];

/** Hands out steps to `lanes` free lanes, as lanes.ts does at the start. */
function firstSteps(steps: Plan[], lanes: number, finished: string[] = []) {
  const started = new Set<string>(finished);
  const picked: string[] = [];
  for (let free = lanes; free > 0; free--) {
    const step = nextStep(steps, started, new Set(finished), free);
    if (!step) break;
    started.add(step.name);
    picked.push(step.name);
  }
  return picked;
}

describe('which step runs next', () => {
  test('a step comes before what waits on it, the longest way to the end first', () => {
    expect(priority(STEPS, STEPS[3])).toBeCloseTo(21 + 10 + 29);
    expect(priority(STEPS, STEPS[4])).toBeCloseTo(10 + 29);
    expect(priority(STEPS, STEPS[7])).toBe(13);
  });

  test('four lanes start Monsters, the missiles and audio that wait on its catalog, and Gear', () => {
    expect(firstSteps(STEPS, 4)).toEqual(['Monsters', 'Missiles', 'Sounds and music', 'Gear']);
  });

  test('a step starting early waits on steps running, or leaves a lane for them', () => {
    // Monsters running and one lane free: the missiles may wait on it there; the audio, which reads the missiles too, may not.
    expect(firstSteps(STEPS, 2)).toEqual(['Monsters', 'Missiles']);
    expect(nextStep(STEPS, new Set(['Monsters', 'Missiles', 'Gear']), new Set(), 1)?.name).toBe('Sounds and music');
    // The last lane free, with what it reads not started: it's left for that.
    const steps: Plan[] = [
      { name: 'Catalog', weight: 1 },
      { name: 'Table', weight: 1, reads: ['Catalog'] },
      { name: 'Early reader', weight: 50, reads: ['Table'], early: true },
    ];
    expect(nextStep(steps, new Set(['Catalog']), new Set(), 1)).toBeUndefined();
    expect(nextStep(steps, new Set(['Catalog']), new Set(), 2)?.name).toBe('Early reader');
    expect(nextStep(steps, new Set(['Catalog']), new Set(['Catalog']), 1)?.name).toBe('Table');
  });

  test('a step that doesn’t start early waits for what it reads', () => {
    const steps: Plan[] = [
      { name: 'Catalog', weight: 1 },
      { name: 'Reader', weight: 50, reads: ['Catalog'] },
    ];
    expect(firstSteps(steps, 2)).toEqual(['Catalog']);
    expect(nextStep(steps, new Set(['Catalog']), new Set(['Catalog']), 1)?.name).toBe('Reader');
  });

  test('what a step reads outside the steps run is on disk already', () => {
    const missiles = STEPS.filter((step) => step.name === 'Missiles' || step.name === 'Gear');
    expect(firstSteps(missiles, 2)).toEqual(['Gear', 'Missiles']);
  });

  test('ties go in STEPS order; nothing left, nothing next', () => {
    const steps: Plan[] = [
      { name: 'A', weight: 1 },
      { name: 'B', weight: 1 },
    ];
    expect(firstSteps(steps, 3)).toEqual(['A', 'B']);
    expect(nextStep(steps, new Set(['A', 'B']), new Set(), 2)).toBeUndefined();
  });
});

describe('progress', () => {
  const states = (running: string[], done: string[]): StepState[] =>
    STEPS.map(({ name, weight }) => ({ name, weight, state: done.includes(name) ? 'done' : running.includes(name) ? 'running' : 'waiting' }));

  test('finished steps count whole; running ones by their clock, never past 95%', () => {
    const total = STEPS.reduce((sum, step) => sum + step.weight, 0);
    const steps = states(['Monsters', 'Gear'], ['Units']);
    expect(progressFraction(steps, (name) => (name === 'Monsters' ? 10 : 100))).toBeCloseTo((1 + 10 + 13 * 0.95) / total);
    expect(progressFraction(states([], STEPS.map((step) => step.name)), () => 0)).toBe(1);
    expect(progressFraction([], () => 0)).toBe(0);
  });

  test('the caption names what runs', () => {
    expect(runningCaption(states(['Monsters', 'Sounds and music', 'Gear'], []))).toBe('Monsters, sounds and music, gear');
    expect(runningCaption(states([], []))).toBe('');
  });
});
