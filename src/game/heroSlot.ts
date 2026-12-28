// One hero's state that the game kept as its own (HOR-1656, brought to main by HOR-7085): her class, her build, her
// experience and level, the hands and chests she's owed and where a click sent her. Solo has one, slot 0; co-op's party
// (on coop/next) will hold one a hero. Game reads and writes this machine's player's through accessors (kit, build,
// xp...), so solo reads and plays as before.
import type { Kit } from './classes/index.ts';
import type { Build, Fill } from './upgrades.ts';

export interface HeroSlot {
  /** The class playing; set once a class is picked. */
  kit: Kit;
  build: Build;
  xp: number;
  level: number;
  /** Level-ups owed, the hands not yet shown. */
  pendingLevelUps: number;
  /** Chests picked up and not yet opened: true for an act boss's. */
  pendingChests: boolean[];
  /** Level-ups owed to a continued run's new slots, and a fresh run's first pick. */
  slotPicks: Fill[];
  /** Where a click sent her, until reached or a key takes over. */
  walkTarget: { x: number; y: number } | null;
}

/** A hero's slot before her class is picked: her kit and build come with it (Game sets them). */
export const newHeroSlot = (): HeroSlot => ({ kit: undefined!, build: undefined!, xp: 0, level: 1, pendingLevelUps: 0, pendingChests: [], slotPicks: [], walkTarget: null });
