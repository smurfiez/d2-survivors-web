// A written wiki page (HOR-3880): rules in plain words, in English and Korean, whose numbers come from the game's code:
// a page imports the game's own constants and functions (or reads data.ts's WikiData) and never types a game number by
// hand. render.ts draws every page of pages/index.ts the same way. A rule's text may hold <b> for a number
// and links to other wiki pages as <a href="@wiki/skills/">, which render.ts turns into a link from the page.
import type { WikiData } from '../data.ts';
import type { Line } from '../text.ts';

/** A table in a section: its header and rows, each cell a line in both languages or a plain value (a number). */
export interface Table {
  head: Line[];
  rows: (Line | string | number)[][];
  /** Right-align the columns after the first: numbers. */
  numeric?: boolean;
}

export interface Section {
  /** Its anchor on the page. */
  id: string;
  title: Line;
  /** An introduction above the rules. */
  intro?: Line;
  rules?: Line[];
  tables?: Table[];
  /**
   * A list render.ts leaves empty under the rules and tables, which the browser fills from the game: the Items page's
   * jewel affixes, or the Tools of the Trade page's lines (HOR-8848).
   */
  list?: 'jewels' | 'craftLines';
}

/** The front page's groups, in their order. */
export type Group = 'start' | 'hero' | 'skills' | 'items' | 'world' | 'endgame' | 'reference';

export interface WrittenPage {
  /** Its path under wiki/, ending in a slash: "a-run/" is /wiki/a-run/. */
  slug: string;
  group: Group;
  title: Line;
  sub: Line;
  /** The search engines' description, in English. */
  description: string;
  /** The code these rules explain: a change to any of it since `checked` makes the page stale (tools/wiki/stale.ts). */
  covers: string[];
  /** The commit the rules were last checked against, claim by claim. */
  checked: string;
  sections(d: WikiData): Section[];
  /** A list render.ts draws after the rules, which the browser fills from the game's files: the Runewords page's. */
  list?: 'runewords';
}

/**
 * A class's written notes (HOR-3884): `overview`'s sections at the top of its class page (wiki/skills/<class>/), and
 * `notes` by skill or passive id, each drawn as "In this game" on that skill's page. Same rules as a WrittenPage's.
 */
export interface ClassNotes {
  covers: string[];
  checked: string;
  overview(d: WikiData): Section[];
  notes(d: WikiData): Record<string, Line[]>;
}
