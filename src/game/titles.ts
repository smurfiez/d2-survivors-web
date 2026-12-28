// D2's titles on character select (HOR-687): as Lord of Destruction names a character by the hardest difficulty she
// has slain Baal on, Slayer for Normal, Champion for Nightmare, Patriarch or Matriarch for Hell. A class earns its
// title here as Baal falls to it (meta.ts baalSlainOn), and keeps it: the run resets, the title stays. Hardcore's heroes
// (HOR-3538, a save with mode 'hc') take D2's Hardcore titles in their place: Destroyer, Conqueror and Guardian.
import type { ClassName } from './classes/kit.ts';
import { DIFFICULTIES, type Difficulty } from './difficulty.ts';
import { baalSlainOn, type Save } from './meta.ts';

/** The classes D2 draws as women, whose Hell title is Matriarch. */
const WOMEN: readonly ClassName[] = ['amazon', 'assassin', 'sorceress'];
/** Lord of Destruction's Hardcore titles, by difficulty: the same for men and women. */
const HARDCORE_TITLES: Record<Difficulty, string> = { normal: 'Destroyer', nightmare: 'Conqueror', hell: 'Guardian' };

/** The title for having slain Baal on each difficulty, as D2: Lord of Destruction gives it; `hardcore`, its Hardcore one. */
export const titleFor = (cls: ClassName, d: Difficulty, hardcore = false) =>
  hardcore ? HARDCORE_TITLES[d] : d === 'normal' ? 'Slayer' : d === 'nightmare' ? 'Champion' : WOMEN.includes(cls) ? 'Matriarch' : 'Patriarch';

/** `cls`'s title: its hardest Baal's, Hardcore's in a Hardcore save, or null while Baal hasn't fallen to it. */
export function heroTitle(save: Save, cls: ClassName): string | null {
  const hardest = [...DIFFICULTIES].reverse().find((d) => baalSlainOn(save, cls, d));
  return hardest ? titleFor(cls, hardest, save.mode === 'hc') : null;
}
