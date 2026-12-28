// HOR-2581: the career's skill modifiers (tools/harness/modPlan.ts): the mods ladder's Hell rows read as the bot takes
// each skill's best option, and an option it couldn't measure left out.
import { describe, expect, test } from 'vitest';
import { hellRows, modPlanFor } from '../tools/harness/modPlan.ts';

const LADDER = `# Skill modifier ladder

## Hell

| Skill | Class | Option | Lean | Horde × | Boss × | Overall × |
| -- | -- | -- | -- | --: | --: | --: |
| Charged Bolt | sorceress | Split | horde | 1.42 | 0.79 | 1.05 |
| Frost Nova | sorceress | Deep Freeze ∅ | even | 1.00 | 1.00 | 1.00 |
| Ice Bolt | sorceress | Return ⚠ | horde | 1.86 | 0.91 | 1.30 |
| Taunt | barbarian | Rally ▷ | even | – | – | – |

## Terror 1

| Skill | Class | Option | Lean | Horde × | Boss × | Overall × |
| -- | -- | -- | -- | --: | --: | --: |
| Charged Bolt | sorceress | Split | horde | 9.00 | 9.00 | 9.00 |
`;

describe("the career's skill modifiers", () => {
  test("reads Hell's rows alone, a flag off the option's name, and nothing for one it couldn't measure", () => {
    expect(hellRows(LADDER)).toEqual([
      { skill: 'Charged Bolt', option: 'Split', overall: 1.05 },
      { skill: 'Frost Nova', option: 'Deep Freeze', overall: null },
      { skill: 'Ice Bolt', option: 'Return', overall: 1.3 },
      { skill: 'Taunt', option: 'Rally', overall: null },
    ]);
  });

  test("the ladder in the docs gives an overall for most options, by the page's names", () => {
    const plan = modPlanFor(process.cwd(), 10);
    expect(plan.points).toBe(10);
    expect(plan.overall['Hydra|Tri Hydra']).toBeGreaterThan(0);
    expect(Object.keys(plan.overall).length).toBeGreaterThan(300);
  });
});
