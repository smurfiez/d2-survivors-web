// How a run's inputs look (HOR-7090, tier 2: the design, section 7), read off the turns its batches carried without
// decoding them whole: the ticks a player acted at, a click, a button pressed or let go, or a command (a card, a potion,
// gear). A move or a held point changing tick after tick isn't one: a stick or a held mouse button does that, nor the run's
// clock stopping (the `stop` command, HOR-7466), which `stopsIn` reads for the credit of a batch's stop time.
// The format is src/game/inputLog.ts TurnWriter's: a byte of flags a tick, its changes after it, or one byte for up to
// 128 ticks with nothing new. Kept apart from inputLog.ts, which the Worker's type-check can't reach (rules.ts says why).

const MOVE = 1;
const PRESS = 2;
const HOLD_TOGGLE = 4;
const HOLD_AT = 8;
const COMMANDS = 16;
const EXTRA = 32;
const RUN = 0x80;
const VIEW = 1;
/** What a press landed on (inputLog.ts HIT, HOR-7757): a kind, then an index for an item, a shrine or a portal. */
const HIT = 8;

/** The ticks a run of turns has an action at (the module's header), from its first tick (0). */
export function actionTicks(bytes: Uint8Array, count: number): number[] {
  const ticks: number[] = [];
  const decoder = new TextDecoder();
  let at = 0;
  let tick = 0;
  const varint = () => {
    let shift = 1;
    for (;;) {
      if (at >= bytes.length) throw new Error('the turns end early');
      const b = bytes[at++];
      if (b < 0x80) return;
      shift *= 0x80;
      if (shift > 2 ** 56) throw new Error('a varint runs on');
    }
  };
  const length = () => {
    let n = 0;
    let scale = 1;
    for (;;) {
      if (at >= bytes.length) throw new Error('the turns end early');
      const b = bytes[at++];
      n += (b & 0x7f) * scale;
      if (b < 0x80) return n;
      scale *= 0x80;
    }
  };
  while (tick < count && at < bytes.length) {
    const flags = bytes[at++];
    if (flags & RUN) {
      tick += (flags & 0x7f) + 1;
      continue;
    }
    const extra = flags & EXTRA ? bytes[at++] : 0;
    if (flags & MOVE) (varint(), varint());
    if (flags & PRESS) (varint(), varint());
    if (flags & HOLD_AT) (varint(), varint());
    if (extra & VIEW) at += 16;
    if (extra & HIT) {
      const kind = length();
      if (kind === 1 || kind === 2 || kind === 4) length();
    }
    // A turn whose commands are all the run's clock stops (HOR-7466) has no action by them: the game writes those, not
    // her hands, and a bot's made-up ones mustn't break its rhythm up.
    let acted = false;
    if (flags & COMMANDS) {
      for (let n = length(), i = 0; i < n; i++) {
        // The text's length first: `at += length()` would add it to `at` as it was before the length was read.
        const bytesLong = length();
        if (!acted && (bytesLong > STOP_LONGEST || !stopOf(decoder.decode(bytes.subarray(at, at + bytesLong))))) acted = true;
        at += bytesLong;
      }
    }
    if (flags & (PRESS | HOLD_TOGGLE) || acted) ticks.push(tick);
    tick++;
  }
  return ticks;
}

/**
 * The gaps between actions: how many a minute, their spread over their mean, the shortest. The shortest found in a
 * loop: `Math.min(...gaps)` overflowed the stack past ~120,000 actions, and two long runs' ends (161,099 and 125,920
 * clicks) failed at every call and alarm for days, never settled.
 */
export function rhythm(ticks: readonly number[], totalTicks: number): { perMinute: number; regularity: number; fastest: number } {
  const minutes = totalTicks / 30 / 60;
  if (ticks.length < 3 || minutes <= 0) return { perMinute: minutes > 0 ? ticks.length / minutes : 0, regularity: 1, fastest: 0 };
  const gaps: number[] = [];
  let fastest = Infinity;
  for (let i = 1; i < ticks.length; i++) {
    const gap = ticks[i] - ticks[i - 1];
    gaps.push(gap);
    if (gap < fastest) fastest = gap;
  }
  const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length;
  const spread = Math.sqrt(gaps.reduce((a, b) => a + (b - mean) ** 2, 0) / gaps.length);
  return { perMinute: ticks.length / minutes, regularity: mean > 0 ? spread / mean : 1, fastest };
}

/**
 * A level-up's cards closed in a run of turns: each `levelUp` pick or skip (commands.ts), which ends a hand, and The
 * Siege's boon cards' (`boons`, HOR-8155), which stand the run the same way.
 */
export function cardsClosed(bytes: Uint8Array, count: number): number {
  let n = 0;
  forEachCommand(bytes, count, (text) => {
    // Only a command naming the level-up's screen is read whole: a gear or potion command never is.
    if (!text.includes('"levelUp"') && !text.includes('"boons"')) return;
    try {
      const command = JSON.parse(text) as { screen?: unknown; call?: unknown };
      if ((command.screen === 'levelUp' || command.screen === 'boons') && (command.call === 'pick' || command.call === 'skip')) n++;
    } catch {
      // A command that doesn't read is the replay's to refuse.
    }
  });
  return n;
}

/** What stops an online run's clock (src/game/online/run.ts StopKind). */
export const STOP_KINDS = ['pause', 'load', 'pick'] as const;
export type StopKind = (typeof STOP_KINDS)[number];

/** The longest a stop command's text is: `{"game":"stop","args":["pause"]}`, and room. */
const STOP_LONGEST = 48;

/** A stop command's kind (commands.ts `stop`, HOR-7466), or null for any other command. */
export function stopOf(text: string): StopKind | null {
  // Only a command naming the stop is read whole.
  if (!text.includes('"stop"')) return null;
  try {
    const command = JSON.parse(text) as { game?: unknown; args?: unknown };
    const kind = Array.isArray(command.args) ? command.args[0] : null;
    return command.game === 'stop' && (STOP_KINDS as readonly unknown[]).includes(kind) ? (kind as StopKind) : null;
  } catch {
    return null;
  }
}

/**
 * Where a run of turns shows its clock stood (HOR-7466): the kinds of the `stop` commands in its first turn (a stretch
 * that ended as it began: one open as the batch before was taken) and in all of it. Turns that don't read show none.
 */
export function stopsIn(bytes: Uint8Array, count: number): { first: Set<StopKind>; all: Set<StopKind> } {
  const first = new Set<StopKind>();
  const all = new Set<StopKind>();
  try {
    forEachCommand(bytes, count, (text, tick) => {
      const kind = stopOf(text);
      if (!kind) return;
      all.add(kind);
      if (tick === 0) first.add(kind);
    });
  } catch {
    // Turns that don't read are the replay's to refuse: they show no stop.
  }
  return { first, all };
}

/**
 * Each command's text in a run of turns, in order, with its tick (the format as actionTicks reads it); and, before a
 * tick's commands, `steered` where its keys, stick, click or held button changed. A batch's turns start from nothing
 * held (inputLog.ts TurnWriter), so a direction held into one shows at its first tick.
 */
function forEachCommand(bytes: Uint8Array, count: number, each: (text: string, tick: number) => void, steered?: (tick: number) => void) {
  let at = 0;
  let tick = 0;
  const number = () => {
    let n = 0;
    let scale = 1;
    for (;;) {
      if (at >= bytes.length) throw new Error('the turns end early');
      const b = bytes[at++];
      n += (b & 0x7f) * scale;
      if (b < 0x80) return n;
      scale *= 0x80;
      if (scale > 2 ** 56) throw new Error('a varint runs on');
    }
  };
  const decoder = new TextDecoder();
  while (tick < count && at < bytes.length) {
    const flags = bytes[at++];
    if (flags & RUN) {
      tick += (flags & 0x7f) + 1;
      continue;
    }
    const extra = flags & EXTRA ? bytes[at++] : 0;
    if (flags & (MOVE | PRESS | HOLD_TOGGLE | HOLD_AT)) steered?.(tick);
    if (flags & MOVE) (number(), number());
    if (flags & PRESS) (number(), number());
    if (flags & HOLD_AT) (number(), number());
    if (extra & VIEW) at += 16;
    if (extra & HIT) {
      const kind = number();
      if (kind === 1 || kind === 2 || kind === 4) number();
    }
    if (flags & COMMANDS) {
      for (let n = number(), i = 0; i < n; i++) {
        const long = number();
        each(decoder.decode(bytes.subarray(at, at + long)), tick);
        at += long;
      }
    }
    tick++;
  }
}

/** A gear screen's presses made with the world running (HOR-8849, `pressesRunning`): by call, and the first's tick. */
export interface RunningPresses {
  count: number;
  calls: Record<string, number>;
  first: { tick: number; call: string };
}

/** The game's calls whose turn shows a screen held the run: its clock stood (`stop`), or a screen was opened at that tick. */
const HOLDING_CALLS = new Set(['stop', 'character', 'merc', 'interact']);

/**
 * The presses on her gear screen and her hireling's (commands.ts `gear`, `mercGear`) made with the world running
 * (HOR-8849), or null for none. A gear screen holds the run while it's open (the character screen, a smith's window:
 * Game.ts, HOR-213, online too), and the run writes a `stop` into the turn its clock goes on at, for every stretch it
 * stood, however short (run.ts `stop`): so an honest press shares its tick with a `stop`, or with the call that opened
 * the screen. One in a turn with neither was made while the world ticked, with no screen open: a script calling the
 * screen's logged wrapper (as seen live: three `equip` presses every thousand ticks, never a `character`). A way out
 * (`close`) is no press: a screen opened in the camp, unlogged, closes at the run's first tick (HOR-8710). Turns that
 * don't read show none. A note for a moderator alone (unpressed.ts): never the run's judge.
 */
export function pressesRunning(bytes: Uint8Array, count: number): RunningPresses | null {
  return gearTurns(bytes, count).running;
}

/**
 * A run of turns' gear presses both ways (HOR-8849): those made with the world running (`pressesRunning`), and how many
 * turns held a gear screen's presses (`held`: a stand of the run, or a screen opened at that tick, with a press in it),
 * which the batch's paused time is set against (unpressed.ts quickScreens). Turns that don't read show none.
 */
export function gearTurns(bytes: Uint8Array, count: number): { running: RunningPresses | null; held: number } {
  let found: RunningPresses | null = null;
  let heldTurns = 0;
  let tick = -1;
  let held = false;
  let pending: string[] = [];
  const settle = () => {
    if (!held) {
      for (const call of pending) {
        found ??= { count: 0, calls: {}, first: { tick, call } };
        found.count++;
        found.calls[call] = (found.calls[call] ?? 0) + 1;
      }
    } else if (pending.length) heldTurns++;
    pending = [];
    held = false;
  };
  try {
    forEachCommand(bytes, count, (text, at) => {
      if (at !== tick) {
        settle();
        tick = at;
      }
      // Only a command naming a gear screen or a holding call is read whole.
      const gear = text.includes('"gear"') || text.includes('"mercGear"');
      if (!gear && !(text.length <= 64 && text.includes('"game"'))) return;
      let command: { game?: unknown; screen?: unknown; call?: unknown };
      try {
        command = JSON.parse(text) as typeof command;
      } catch {
        return;
      }
      if (typeof command.game === 'string' && HOLDING_CALLS.has(command.game)) held = true;
      else if ((command.screen === 'gear' || command.screen === 'mercGear') && typeof command.call === 'string' && command.call !== 'close') pending.push(`${command.screen === 'gear' ? '' : 'merc '}${command.call.slice(0, 24)}`);
    });
    settle();
  } catch {
    // Turns that don't read are the replay's to refuse: they show none.
    return { running: null, held: 0 };
  }
  return { running: found, held: heldTurns };
}

/** What of a run of turns could have moved the hero, and the first trade window pressed in (HOR-9748). */
export interface Hands {
  /** The `walk` commands, and the first's tick. */
  walks: number;
  walkAt: number | null;
  /** The first tick with any input that can move her. */
  steeredAt: number | null;
  /** The first turn a trade window was pressed in: its tick and its presses by call. */
  window: { tick: number; calls: Record<string, number> } | null;
  /** False where the turns don't read to their end: what they hold isn't known. */
  read: boolean;
}

/** The game's calls that can take her to a smith, or open a trade window with no smith by (`afterBaal`, Charsi's wares). */
const MOVING_CALLS = new Set(['walk', 'interact', 'portal', 'afterBaal']);
/** The screens only a trade window has, by a command of whose a turn's gear presses are known for the window's. */
const TRADE_SCREENS = new Set(['town', 'sold', 'resurrect', 'gamble']);
/** The calls a window logs as it shuts, or that change nothing: no press of a player's. */
const NO_PRESS = new Set(['close', 'leave', 'release', 'cantDrop', 'inventory']);

/**
 * A run of turns' hands (HOR-9748): its `walk` commands, the first input that could move her (keys, a stick, a click, a
 * held button, the pad's interact, a walk), and the first turn a trade window (a smith's, The Siege's chest's) was
 * pressed in. The world stands while a window is open, so all its presses share one turn with its way out (`town`
 * `leave`); a turn of gear presses with no trade screen's command is her character screen's, and isn't counted.
 */
export function handsOf(bytes: Uint8Array, count: number): Hands {
  const hands: Hands = { walks: 0, walkAt: null, steeredAt: null, window: null, read: true };
  let tick = -1;
  let trade = false;
  // No prototype: a crafted call named `constructor` counts as any other.
  let calls: Record<string, number> = Object.create(null);
  const settle = () => {
    if (trade && !hands.window && Object.keys(calls).length) hands.window = { tick, calls };
    trade = false;
    calls = Object.create(null);
  };
  try {
    forEachCommand(
      bytes,
      count,
      (text, at) => {
        if (at !== tick) {
          settle();
          tick = at;
        }
        // Only a command naming one of these is read whole.
        if (!/"(?:walk|interact|portal|afterBaal|gear|mercGear|town|sold|resurrect|gamble)"/.test(text)) return;
        let command: { game?: unknown; screen?: unknown; call?: unknown } | null;
        try {
          command = JSON.parse(text) as typeof command;
        } catch {
          return;
        }
        if (typeof command?.game === 'string') {
          if (!MOVING_CALLS.has(command.game)) return;
          hands.steeredAt ??= at;
          if (command.game !== 'walk') return;
          hands.walks++;
          hands.walkAt ??= at;
        } else if (typeof command?.screen === 'string' && typeof command.call === 'string') {
          const sold = TRADE_SCREENS.has(command.screen);
          if (sold) trade = true;
          if ((!sold && command.screen !== 'gear' && command.screen !== 'mercGear') || NO_PRESS.has(command.call)) return;
          const name = `${command.screen === 'gear' ? '' : `${command.screen === 'mercGear' ? 'merc' : command.screen} `}${command.call.slice(0, 24)}`;
          calls[name] = (calls[name] ?? 0) + 1;
        }
      },
      (at) => (hands.steeredAt ??= at),
    );
    settle();
  } catch {
    hands.read = false;
  }
  return hands;
}
