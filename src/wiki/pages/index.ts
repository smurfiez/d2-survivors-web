// Every written wiki page (HOR-3880), in the front page's order within each group. A new page is a file in pages/
// exporting a WrittenPage, and its line here. skills.ts and terror.ts are the Skills and Terror pages' rules, drawn
// by render.ts beside their generated parts.
import { page as aRun } from './aRun.ts';
import { page as attributes } from './attributes.ts';
import { page as camp } from './camp.ts';
import { page as damage } from './damage.ts';
import { page as difficulties } from './difficulties.ts';
import { page as forge } from './forge.ts';
import { page as gettingStarted } from './gettingStarted.ts';
import { page as glossary } from './glossary.ts';
import { page as hardcore } from './hardcore.ts';
import { page as items } from './items.ts';
import { page as leaderboardRules } from './leaderboardRules.ts';
import { page as mercenaries } from './mercenaries.ts';
import { page as monsters } from './monsters.ts';
import { page as numbers } from './numbers.ts';
import { page as quests } from './quests.ts';
import { page as runewords } from './runewords.ts';
import { page as saves } from './saves.ts';
import { page as siege } from './siege.ts';
import { page as skillSystems } from './skillSystems.ts';
import { page as stats } from './stats.ts';
import { page as tools } from './toolsOfTheTrade.ts';
import { page as ubers } from './ubers.ts';
import type { WrittenPage } from './types.ts';

export const WRITTEN: WrittenPage[] = [gettingStarted, aRun, saves, attributes, stats, damage, skillSystems, items, runewords, forge, camp, quests, mercenaries, monsters, difficulties, siege, ubers, tools, hardcore, leaderboardRules, numbers, glossary];
