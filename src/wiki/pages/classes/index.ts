// Each class's written notes (HOR-3884), by class: the overview drawn at the top of its class page, and notes on its
// skills and passives drawn on their pages, for what the generated lines can't say (how a skill scales, what it does
// differently from Diablo II, its exceptions). A class's file exports a ClassNotes; its line here registers it.
// skills.ts first, as the game loads it: the class modules the notes import wait on it.
import '../../../game/skills.ts';
import type { ClassName } from '../../../game/classes/kit.ts';
import { notes as amazon } from './amazon.ts';
import { notes as assassin } from './assassin.ts';
import { notes as barbarian } from './barbarian.ts';
import { notes as druid } from './druid.ts';
import { notes as necromancer } from './necromancer.ts';
import { notes as paladin } from './paladin.ts';
import { notes as sorceress } from './sorceress.ts';
import { notes as warlock } from './warlock.ts';
import type { ClassNotes } from '../types.ts';

export const CLASS_NOTES: Partial<Record<ClassName, ClassNotes>> = {
  amazon,
  assassin,
  barbarian,
  druid,
  necromancer,
  paladin,
  sorceress,
  // D2R's (HOR-4429): drawn where the wiki is built with him (tools/wiki/load.ts).
  warlock,
};
