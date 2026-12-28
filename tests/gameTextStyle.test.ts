// The game's own skill text reads as docs/writing.md asks (HOR-2870): one or two short plain sentences, never a chain of
// fragments, never a word the game doesn't define. Solar Creeper's options read "Each meal also bursts in fire round the
// corpse; half the haste" in 20261024.1. This holds every skill modifier option, every skill's and passive's card and
// hover line, at every level, to the patterns that made those: a colon or a semicolon joining fragments, a line past
// its length cap, and words no line defines. D2's own strings (its names, its "Receives Bonuses From") are not here: the
// lines are the project's, written in D2's words.
import { describe, expect, test } from 'vitest';
// skills.ts first, as the game loads it: the class modules wait on it.
import { SKILLS } from '../src/game/skills.ts';
import { ROSTER, kitFor } from '../src/game/classes/index.ts';
import { SKILL_MODS } from '../src/game/skillMods.ts';
import { PASSIVES } from '../src/game/upgrades.ts';
import ko from '../src/game/lang/ko.json';
import { untranslated } from '../src/game/lang/coverage.ts';
import { Translator } from '../src/game/lang/translate.ts';

/** The longest a line may be: an option's in the skill window's narrow box, a skill's or passive's on a card. */
const OPTION_CAP = 120;
const SKILL_CAP = 180;

/**
 * Words a player isn't told the meaning of: game jargon and code words. `stack` is the Solar Creeper's old "stacks"
 * (say what adds up); `meal` and `haste` its corpses and faster recharge; a `tick` is a second's share of a fire.
 */
const UNDEFINED = /\b(meals?|haste|stacks?|stacking|procs?|ticks?|dot|aoe|crits?|cd|cooldown|buff|debuff|nerf|dps)\b/i;

/** A colon or semicolon between two words: two fragments joined ("No corpses: a stack a second"). */
const JOINED = /\w\s*[:;]\s+\S/;

/** What breaks the rule in `line`, if anything. */
function problems(line: string, cap: number): string[] {
  const out: string[] = [];
  if (JOINED.test(line)) out.push('joins fragments with a colon or semicolon');
  if (line.length > cap) out.push(`${line.length} characters, over ${cap}`);
  const word = line.match(UNDEFINED);
  if (word) out.push(`"${word[0]}" is never defined`);
  return out;
}

/** Each skill's lines at every level, its caveat too; each passive's description and its line at every level. */
function skillLines(): [string, string][] {
  const lines: [string, string][] = [];
  for (const [id, def] of Object.entries(SKILLS)) {
    for (let level = 1; level <= def.maxLevel; level++) lines.push([`${id} ${level}`, def.describe(level)]);
    if (def.caveat) lines.push([`${id} caveat`, def.caveat]);
    // What it does cast from gear, at a few items' D2 levels (HOR-5261).
    for (const d2 of [1, 7, 20]) if (def.gearDescribe) lines.push([`${id} gear ${d2}`, def.gearDescribe(d2)]);
  }
  for (const [id, def] of Object.entries(PASSIVES)) {
    lines.push([id, def.describe]);
    for (let level = 1; level <= def.maxLevel; level++) {
      const at = def.at?.(level);
      if (at) lines.push([`${id} ${level}`, at]);
    }
  }
  return lines;
}

describe("the game's skill text (docs/writing.md, HOR-2870)", () => {
  test('every class has its skills and options here', () => {
    for (const { id } of ROSTER) expect(Object.keys(kitFor(id)!.skills).some((skill) => SKILL_MODS[skill]?.length)).toBe(true);
  });

  test('each skill modifier option says what it does in plain sentences', () => {
    const bad: string[] = [];
    for (const [skill, options] of Object.entries(SKILL_MODS)) {
      for (const option of options ?? []) {
        for (const problem of problems(option.describe, OPTION_CAP)) bad.push(`${skill} ${option.id}: ${problem}: ${option.describe}`);
        // A name is a name: a few words, no sentence.
        if (option.name.split(' ').length > 4 || /[.:;,]/.test(option.name)) bad.push(`${skill} ${option.id}: the name "${option.name}" reads as a sentence`);
      }
    }
    expect(bad).toEqual([]);
  });

  test("each skill's and passive's line says what it does in plain sentences, at every level", () => {
    const bad = skillLines().flatMap(([where, line]) => problems(line, SKILL_CAP).map((problem) => `${where}: ${problem}: ${line}`));
    expect(bad).toEqual([]);
  });

  // The coverage test reads each source template with its slots as 7s; a plural or a verb that agrees with its count
  // ("1 arrow ... chills", "2 arrows ... chill") reads only as drawn, so each line is read here at every level, gear's
  // levels past the maximum too.
  test('each line reads in Korean as the game draws it, at every level', () => {
    const translator = new Translator([ko as Record<string, string>]);
    const lines: [string, string][] = [...skillLines()];
    for (const [id, def] of Object.entries(SKILLS)) for (let level = def.maxLevel + 1; level <= def.maxLevel + 3; level++) lines.push([`${id} ${level}`, def.describe(level)]);
    for (const [skill, options] of Object.entries(SKILL_MODS)) for (const option of options ?? []) lines.push([`${skill} ${option.id}`, option.describe]);
    const english = lines.filter(([, line]) => untranslated(translator, line) !== null).map(([where, line]) => `${where}: ${line}`);
    expect(english, 'add these to src/game/lang/ko.json').toEqual([]);
  });

  test('the checks catch the lines that started it', () => {
    expect(problems('Each meal also bursts in fire round the corpse; half the haste', OPTION_CAP)).toEqual([
      'joins fragments with a colon or semicolon',
      '"meal" is never defined',
    ]);
    expect(problems('Its stacks last 16s, up to 3', OPTION_CAP)).toEqual(['"stacks" is never defined']);
    expect(problems('No corpses: a stack a second standing still, all lost as you move', OPTION_CAP)).toEqual([
      'joins fragments with a colon or semicolon',
      '"stack" is never defined',
    ]);
    expect(problems('Each corpse it eats also bursts in fire around it, but speeds recharge 3% instead of 6%.', OPTION_CAP)).toEqual([]);
  });
});
