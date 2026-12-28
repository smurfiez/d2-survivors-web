// What a player does in a tick, as the simulation reads it (HOR-1656, the co-op design's §2.2): never the keys, the
// pointer or the pad themselves. The player's own machine turns them into an intent through its own camera, so a click
// means one world point on every machine of a party whatever its screen; solo goes through the same queue. What else a
// player does in a run (a card, a potion, gear) is a command (commands.ts), logged in the turn it comes before (HOR-7086).

export interface Point {
  x: number;
  y: number;
}

/** One hero's intent for one tick. */
export interface Intent {
  /** The keys', the stick's or the pad's direction (a pad's tilt keeps its magnitude); 0, 0 for none. */
  move: Point;
  /** A click or a tap this tick, at this world point: it walks her there, or to what lies there. */
  press?: Point;
  /** The button held down, the cursor at this world point: she keeps walking to it. */
  hold?: Point;
  /**
   * The press came from a touch screen (config.ts TOUCH), whose finger finds gear and portals within a wider reach
   * (pickups.ts floorItemAt): the machine's own, carried in the turn so a replay on any machine finds the same (HOR-7086).
   */
  touch?: true;
  /** SHOW ITEMS held (smith.ts lootingHeld): walking up to the smith then calls on her only when she's clicked (HOR-489). */
  loot?: true;
  /**
   * The run's view from this tick on (HOR-1650, World.view), half-sizes in world units: only on the tick this machine's
   * screen changed (a phone turned, a window resized), so a replay of the turns lays the same field round the same view.
   */
  view?: { halfW: number; halfH: number };
  /**
   * What the press landed on (HOR-7757), as this machine hit-tested it (Game.ts pressHit): gear or a chest on the floor
   * (`item`, its index in World.pickups), an unused shrine (`shrine`, its index in the shrines laid), Cain's gibbet, a red
   * portal (`portal`, its index in Game.redPortals), or nothing. A press is hit-tested against what's drawn (gear's name,
   * laid out in the page's fonts; a shrine's or a portal's art), which a replay's page lays out otherwise: carried in the
   * turn, the replay goes where the player's press went. Unset in a log from before it, the replay hit-tests as before.
   */
  hit?: PressHit;
}

/** What a press landed on (Intent.hit). */
export type PressHit = { none: true } | { item: number } | { shrine: number } | { gibbet: true } | { portal: number };

/**
 * A tick's intents, by hero slot (heroSlot.ts): slot 0 is this machine's player's hero, and solo's turn holds hers
 * alone. Co-op's party (coop/next) would fill one a hero; nothing here reads past slot 0.
 */
export type Turn = readonly Intent[];

/** The slot of this machine's player's hero in a turn: solo's only one. */
export const OWN_SLOT = 0;

/** An intent of standing still. */
export const STILL: Intent = Object.freeze({ move: Object.freeze({ x: 0, y: 0 }) });

/** A screen point through a camera: the layer's position on the screen and its scale. */
export const worldPoint = (x: number, y: number, camera: { x: number; y: number }, scale: number): Point => ({ x: (x - camera.x) / scale, y: (y - camera.y) / scale });
