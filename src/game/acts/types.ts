import type { Difficulty } from '../difficulty.ts';
import type { DropOptions } from '../items.ts';
import type { OrganCode } from '../pandemonium.ts';

/**
 * An act: its monsters by act-minute, its scripted events, and its boss. One module per act (act1.ts … act5.ts);
 * docs/reference/building-an-act.md walks through filling one in from the monster catalog.
 *
 * Monster ids are monstats.txt Ids from public/d2/monster-catalog.json (fallen1, cr_archer3, andariel). When the
 * catalog isn't extracted, bestiary.ts maps them to hand-tuned stand-ins; hand-tuned kinds (fallen, skeleton) work too.
 */
export interface ActDef extends StageDef {
  /**
   * Arrives at ACT_LENGTH; killing it opens the next act. `life` multiplies its life (none does since HOR-456: it meets
   * the hero's level instead, enemies.ts meetHerLevel; a weak build is seen through by the boss's doom, stage.ts).
   */
  boss: {
    monster: string;
    name: string;
    life?: number;
    /**
     * One of the Pandemonium Event's ubers (HOR-6176, acts/pandemonium.ts): his numbers his act's own boss's (enemies.ts
     * sizedAs) at D2's level 110 at the least, no doom, his organ his drop (combat.ts), and drawn as `standIn` by an
     * extraction without him.
     */
    uber?: { organ: OrganCode; standIn: string };
  };
}

/**
 * What the Director runs: an act, or a stage with no act boss (the Secret Cow Level, cows.ts, HOR-215, HOR-375), which
 * clears with its `ends` super unique's death or once its `length` is up, its portal leading back where it was entered.
 */
export interface StageDef {
  numeral: string;
  name: string;
  /** The act's zone, shown until its first phase names one. */
  zone: string;
  /** The monster mix, phase by phase. */
  phases: Phase[];
  /** Seconds into the act. Champion packs every 90 s are added for every act (see index.ts), more on Nightmare and Hell. */
  events: StageEvent[];
  boss?: ActDef['boss'];
  /** A stage without a boss: the seconds it lasts before it clears and its portal back opens. */
  length?: number;
}

/**
 * What a monster drops in place of its rank's usual (combat.ts): its own D2 treasure class as far as the game's drops
 * allow (the Cow King's, HOR-215). `chance` is that of an item at all, `drop` the item's roll.
 */
export interface Treasure {
  chance: number;
  drop: DropOptions;
}

export interface Phase {
  /** Act-minute this phase lasts until (exclusive; fractions are fine). The last one runs through the boss fight. */
  until: number;
  /** The D2 area it stands for, shown on the HUD. */
  zone?: string;
  /** What spawns, picked at random; an id listed twice comes twice as often, `{ id, weight }` sets it outright. */
  monsters: (string | { id: string; weight: number })[];
}

export type StageEvent =
  /** A ring closing in from every side, or a flock flying straight through. */
  | { at: number; type: 'ring' | 'swarm'; monster: string; count: number }
  /**
   * A pack of champions of the current phase's monsters (Champion, Ghostly, Fanatic, Possessed or Berserker, as in D2),
   * with its chest. The area's other champion and unique packs come with its field (stage.ts elitePack, HOR-455).
   */
  | { at: number; type: 'champion' }
  /**
   * A super unique from superuniques.txt: `id` is its catalog key (its colours, mods and minion count come from there),
   * `name` and `monster` say who it is when the catalog isn't extracted.
   */
  | {
      at: number;
      type: 'superUnique';
      id: string;
      name: string;
      monster: string;
      /** The banner it arrives under; null for none (the second and third Ancient). Unset: "<name> approaches". */
      banner?: string | null;
      /**
       * D2 places it as its plain monster, not by its superuniques.txt row (monpreset.txt names the Summoner `summoner`):
       * it has none of the row's mods nor the difficulty's random ones (HOR-2441, stage.ts superUniqueMods).
       */
      plain?: boolean;
      /** One of Baal's Throne waves: it steps out of his summoning bolts in front of you, with his laugh and his music. */
      wave?: boolean;
      /**
       * It holds its area as D2's Ancients hold the Summit (HOR-5167): until it's slain or the hero's ground is past the
       * area it came in, it never backs off and its art is what the act must have, a phone's budget or not.
       */
      holds?: boolean;
      /**
       * A Chaos Sanctuary seal boss (HOR-210): while one stands, the field is topped up only as in an act boss's lair
       * (difficulty.ts lair), as D2's seal bosses wait in seal rooms the hero has cleared on her way.
       */
      seal?: boolean;
      /**
       * Multiplies its life: Hephasto's monstats life is far above his peers', and Baal's generals are a wave to cut
       * through before him, not three times his life (a super unique's twelvefold life outgrows an act boss's on Act V).
       */
      life?: number;
      /**
       * Its own treasure class on the run's difficulty, in place of a super unique's usual drop (the Cow King's), at the
       * area's own monster level if it sets one (World.itemLevel).
       */
      treasure?: (difficulty: Difficulty, level?: number) => Treasure;
      /**
       * Its death clears the stage, as an act boss's clears an act (the Cow King's, HOR-375). It never backs off out of
       * sight, and its art is kept as an act boss's is (stage.ts staying).
       */
      ends?: boolean;
    }
  /**
   * A named boss that isn't a super unique (Blood Raven, Izual). `life` multiplies its life, for a quest boss whose
   * monstats life is an act boss's (Izual).
   */
  | { at: number; type: 'unique'; monster: string; name: string; mods?: string[]; minions?: number; life?: number };
