// HOR-4080 (the owner, 27 Oct): the game never calls the hero "her" or "she": a hero is any class played by anyone
// (docs/writing.md). Every string of the game's own (tests/gameText.ts) is held to it; D2's women keep theirs, and so do
// the diagnostics no player reads (english-only.json's). The changelog's pending lines too (changes/*.json, HOR-8682: one
// said "takes her class's Siege record with her").
import { expect, test } from 'vitest';
import englishOnly from '../src/game/lang/english-only.json';
import { readFragments } from '../tools/changelog.ts';
import { gameText } from './gameText.ts';

/** "She" for D2's women, not the hero: the Rogue's Inner Sight, Andariel, the Valkyrie's options. */
const WOMEN = new Set([
  'Monsters near her take *% more damage, marked over their heads',
  'Slay Andariel before she weakens.',
  'She hunts the toughest monster near you and deals 30% more damage.',
  'Half her damage is cold damage, which chills and hurts monsters immune to physical damage. She deals 45% more.',
]);

test('no line of the game calls the hero "her"', () => {
  const unread = new Set(englishOnly as string[]);
  const said = [...gameText()].filter(([english]) => /\b(she|her|hers|herself)\b/i.test(english) && !WOMEN.has(english) && !unread.has(english));
  expect(said.map(([english, at]) => `${at}  ${english}`)).toEqual([]);
});

/** The changelog's lines whose "her" is one of D2's women: Akara, the Rogue Scout. */
const WOMEN_IN_CHANGES = new Set([
  "Akara keeps your build from before her re-draft or stats reset, so you can restore it for free until your hero's next Baal or Terror tier",
  "The Rogue Scout's Inner Sight is as strong as the Amazon's at her level, up from 30%",
]);

test('no changelog line waiting for a release calls the hero "her"', () => {
  const said = readFragments().fragments.flatMap((f) => f.lines.filter((l) => /\b(she|her|hers|herself)\b/i.test(l.text) && !WOMEN_IN_CHANGES.has(l.text)).map((l) => `${f.ticket}  ${l.text}`));
  expect(said).toEqual([]);
});
