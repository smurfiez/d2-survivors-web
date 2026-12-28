/**
 * A refusal's reason read back into its pieces (HOR-8182): what the box's verdict (`parted.why`, play.ts) or the account
 * object's judgment (online/src/replayJob.ts `judge`) says, as the moderation log keeps it, into the kind of refusal,
 * the batch, the checksum's parts that differ (HOR-8070), the sub-fields (HOR-8019, subCheck.ts) and the numbers.
 * The words are the ones play.ts, actsOf, actNeverBegan, `judge` and batchCheck.ts `differsLine` write: a test holds
 * each (tests/triage.test.ts), so a change to their wording that this no longer reads fails there.
 *
 * Read alone: nothing here plays or judges a run.
 */

/** What kind of refusal a reason is. */
export type WhyKind =
  /** A batch's checksum the replay's world never matched in its window: "the world's checksum differs from batch 42's". */
  | 'checksum'
  /** A batch due past the act's last tick never met: "batch 42's checksum was never reached". */
  | 'never-reached'
  /** A command the replay couldn't do: "a command failed: ...". */
  | 'command'
  /** A command after the act's last tick (its tail) the replay couldn't do. */
  | 'tail-command'
  /** The log steps a tick where the replay stands in a screen: "the run steps a tick where the replay stands in 'x'". */
  | 'stands'
  /** An act its turns never reach: "act 3 never began: ...". */
  | 'never-began'
  /** A batch's turns that aren't the game's: "batch 7's turns don't read ...". */
  | 'turns'
  /** An item a batch brought that the replay never made as claimed (judge). */
  | 'item'
  /** More gold or experience claimed than the replay gained (judge). */
  | 'gold'
  | 'xp'
  /** Something reached past the replay's (judge: "open 36 claimed, 35 replayed"). */
  | 'reach'
  /** A mark the replay's save never held (judge: "key:x claimed, never replayed"). */
  | 'mark'
  /** A death, a last boss's fall, a Codex or a win the replay never had (judge). */
  | 'death'
  | 'boss'
  | 'codex'
  | 'win'
  /**
   * The account object's own refusals of a batch (online/src/runs.ts), before any replay, the endgame's among them
   * (HOR-8155, HOR-8179, HOR-8111): the Pit's loot before its boss fell (`pit-early`: "3 items found before the tier's
   * boss fell"), past what its boss pays (`pit-past`: "9 items from a tier 50 boss, past the 4 he pays"), a write no run
   * makes ("a run can't change siege.sorceress.best": `write`, the place its detail), an item a batch brought that no
   * run makes ("an item no run makes (id: crafted)": `item-made`), one outside its rolls that unranked the run ("an item
   * outside its rolls: not what its recipe makes": `item-rolls`), a run's gains past its minutes ("4 Charged Essence found
   * in 3.0 minutes, past the 1 ...": `gains`), and a game clock behind real time ("game time 600 s behind 700 s real":
   * `behind`, which ends a run of The Siege).
   */
  | 'pit-early'
  | 'pit-past'
  | 'write'
  | 'item-made'
  | 'item-rolls'
  | 'gains'
  | 'behind'
  /** Not a refusal: the replay couldn't run (the verdict's `error`). */
  | 'error'
  | 'other';

/** A number the reason names both sides of: "gold 1203 sent, 1180 replayed". */
export interface WhyNumber {
  key: string;
  sent: number;
  replayed: number;
}

export interface Why {
  kind: WhyKind;
  /** The act the moderation log's line names first ("act 5: ..."), or null where the reason doesn't. */
  act: number | null;
  /** The batch it names, or null. */
  batch: number | null;
  /** The checksum's parts that differ (batchCheck.ts CHECK_PARTS' names), in the reason's order. */
  parts: string[];
  /** The sub-fields that differ (subCheck.ts keys: `h.life`, `b.history`, `sy.waves`...), 20 at most as said. */
  subs: string[];
  /** The numbers both sides of which it says (the plain and finer ones, batchCheck.ts saidPair). */
  numbers: WhyNumber[];
  /** A command's error message, a screen's name, an item's id: what the kind names beside itself. */
  detail: string | null;
  /**
   * A command's or a stand's refusal that came after the worlds had already parted (HOR-9300, play.ts `parts`): the
   * trail's last tick both agreed at and the first they differed at, or null.
   */
  apart: [number, number] | null;
  /** The reason as given. */
  text: string;
}

const PART_NAMES = new Set(['clock', 'heroes', 'build', 'allies', 'systems', 'monsters', 'missiles', 'floor', 'field']);

/** The bracket after a batch: "(heroes, build; fields h.x, b.y, life 10 sent, 9 replayed)", into its pieces. */
function readDiffers(inside: string): Pick<Why, 'parts' | 'subs' | 'numbers'> {
  const parts: string[] = [];
  const subs: string[] = [];
  const numbers: WhyNumber[] = [];
  const semi = inside.indexOf(';');
  // With no ';' the bracket is parts alone or numbers alone (differsLine): parts are the known names.
  let rest = inside;
  if (semi >= 0) {
    parts.push(...inside.slice(0, semi).split(',').map((s) => s.trim()).filter(Boolean));
    rest = inside.slice(semi + 1);
  } else if (inside.split(',').every((s) => PART_NAMES.has(s.trim()))) {
    return { parts: inside.split(',').map((s) => s.trim()), subs, numbers };
  }
  // "fields a, b, c and 3 more" first, then the numbers "k 1 sent, 2 replayed (by 0.1)".
  const fields = /^\s*fields ((?:[a-z]+\.[A-Za-z0-9_]+(?:, )?)+)(?: and \d+ more)?/.exec(rest);
  if (fields) {
    subs.push(...fields[1].split(',').map((s) => s.trim()).filter(Boolean));
    rest = rest.slice(fields[0].length);
  }
  for (const m of rest.matchAll(/([A-Za-z][A-Za-z0-9_.]*) (-?[0-9.e+-]+|NaN|-?Infinity) sent, (-?[0-9.e+-]+|NaN|-?Infinity) replayed/g)) {
    numbers.push({ key: m[1], sent: Number(m[2]), replayed: Number(m[3]) });
  }
  return { parts, subs, numbers };
}

/** `text` read into its pieces; `error` where it's a verdict's error (the replay couldn't run). */
export function readWhy(text: string, { error = false }: { error?: boolean } = {}): Why {
  const why: Why = { kind: error ? 'error' : 'other', act: null, batch: null, parts: [], subs: [], numbers: [], detail: null, apart: null, text };
  if (error) {
    why.detail = text;
    return why;
  }
  let rest = text.trim();
  const act = /^act (\d+): /.exec(rest);
  if (act) {
    why.act = Number(act[1]);
    rest = rest.slice(act[0].length);
  }
  const bracket = (from: string) => {
    const open = from.indexOf('(');
    const close = from.lastIndexOf(')');
    if (open >= 0 && close > open) Object.assign(why, readDiffers(from.slice(open + 1, close)));
  };
  let m: RegExpExecArray | null;
  // What had gone wrong before a command's or a stand's refusal (play.ts refusalAfter), said after it: the stretch the
  // worlds had parted in, last, and before it a checkpoint due by then its world hadn't met, with its bracket.
  if (/^(a command|the run steps a tick)/.test(rest)) {
    if ((m = /, the worlds already apart between ticks (\d+) and (\d+)$/.exec(rest))) {
      why.apart = [Number(m[1]), Number(m[2])];
      rest = rest.slice(0, m.index);
    }
    if ((m = /, batch (\d+)'s checksum due at tick \d+ unmet by then( \(.*\))?$/.exec(rest))) {
      why.batch = Number(m[1]);
      if (m[2]) Object.assign(why, readDiffers(m[2].trim().slice(1, -1)));
      rest = rest.slice(0, m.index);
    }
  }
  if ((m = /^the world's checksum differs from batch (\d+)'s/.exec(rest))) {
    why.kind = 'checksum';
    why.batch = Number(m[1]);
    bracket(rest.slice(m[0].length));
  } else if ((m = /^batch (\d+)'s checksum was never reached/.exec(rest))) {
    why.kind = 'never-reached';
    why.batch = Number(m[1]);
    bracket(rest.slice(m[0].length));
  } else if ((m = /^a command after the act's last tick failed: ([\s\S]*)$/.exec(rest))) {
    why.kind = 'tail-command';
    why.detail = m[1];
  } else if ((m = /^a command failed: ([\s\S]*)$/.exec(rest))) {
    why.kind = 'command';
    why.detail = m[1];
  } else if ((m = /^the run steps a tick where the replay stands in '([^']*)'/.exec(rest))) {
    why.kind = 'stands';
    why.detail = m[1];
  } else if ((m = /^act (\d+) never began(?:: ([\s\S]*))?$/.exec(rest))) {
    why.kind = 'never-began';
    why.act ??= Number(m[1]);
    why.detail = m[2] ?? null;
  } else if ((m = /^batch (\d+)'s turns ([\s\S]*)$/.exec(rest))) {
    why.kind = 'turns';
    why.batch = Number(m[1]);
    why.detail = m[2];
  } else if ((m = /^item (\S+) was never made as claimed/.exec(rest))) {
    why.kind = 'item';
    why.detail = m[1];
  } else if ((m = /^(-?[0-9.e+-]+) gold claimed, (-?[0-9.e+-]+) replayed/.exec(rest))) {
    why.kind = 'gold';
    why.numbers.push({ key: 'gold', sent: Number(m[1]), replayed: Number(m[2]) });
  } else if ((m = /^(-?[0-9.e+-]+) experience claimed, (-?[0-9.e+-]+) replayed/.exec(rest))) {
    why.kind = 'xp';
    why.numbers.push({ key: 'xp', sent: Number(m[1]), replayed: Number(m[2]) });
  } else if (/^a death the replay never had/.test(rest)) why.kind = 'death';
  else if (/^a last boss's fall the replay never had/.test(rest)) why.kind = 'boss';
  else if (/^a Horadric Codex the replay never dropped/.test(rest)) why.kind = 'codex';
  else if ((m = /^a win the replay ended as (\S+)/.exec(rest))) {
    why.kind = 'win';
    why.detail = m[1];
  } else if ((m = /^(\d+) (.+?) found before the tier's boss fell/.exec(rest))) {
    why.kind = 'pit-early';
    why.detail = m[2];
    why.numbers.push({ key: m[2], sent: Number(m[1]), replayed: 0 });
  } else if ((m = /^(\d+) (items|gold) from a tier (\d+) boss, past the (\d+) he pays/.exec(rest))) {
    why.kind = 'pit-past';
    why.detail = `${m[2]} at tier ${m[3]}`;
    why.numbers.push({ key: m[2], sent: Number(m[1]), replayed: Number(m[4]) });
  } else if ((m = /^a run can't (?:change|write|raise) (\S+)/.exec(rest))) {
    why.kind = 'write';
    why.detail = m[1];
  } else if ((m = /^an item no run makes \((\S+): ([\s\S]*)\)$/.exec(rest))) {
    why.kind = 'item-made';
    why.detail = `${m[1]}: ${m[2]}`;
  } else if ((m = /^an item outside its rolls: ([\s\S]*)$/.exec(rest))) {
    why.kind = 'item-rolls';
    why.detail = m[1];
  } else if ((m = /^(\d+) (.+?) found in ([0-9.]+) minutes, past the (\d+) /.exec(rest))) {
    why.kind = 'gains';
    why.detail = m[2];
    why.numbers.push({ key: m[2], sent: Number(m[1]), replayed: Number(m[4]) });
  } else if ((m = /^game time (\d+) s behind (\d+) s real/.exec(rest))) {
    why.kind = 'behind';
    why.numbers.push({ key: 'time', sent: Number(m[1]), replayed: Number(m[2]) });
  } else if ((m = /^(\S+) claimed, never replayed/.exec(rest))) {
    why.kind = 'mark';
    why.detail = m[1];
  } else if ((m = /^(\S+) (-?[0-9.e+-]+) claimed, (-?[0-9.e+-]+) replayed/.exec(rest))) {
    why.kind = 'reach';
    why.detail = m[1];
    why.numbers.push({ key: m[1], sent: Number(m[2]), replayed: Number(m[3]) });
  }
  return why;
}
