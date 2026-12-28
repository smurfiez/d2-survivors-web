/**
 * The known causes of refusals, each by its shape (HOR-8182): what a refused run's triage (triage.ts) found, set
 * against the shape each cause of ours leaves, so a refusal whose cause is known is labelled with its ticket and no one
 * has to trace it by hand. A shape is read from what the replay saw, never from what the player says: the reason, the
 * first batch that parted and what it carried, the replays with and without art, the page's guard failures and its
 * platform, the commands about the parting.
 *
 * Each cause's test is in tests/triage.test.ts: its shape is recognised, an honest run and a cheat's are not. Adding a
 * cause: its entry here with its ticket, the shape it leaves in words a moderator reads, and a test of both sides.
 *
 * A mode's rules have shapes too (the endgame's, HOR-8155, HOR-8179, HOR-8111): a door of The Siege the log never took,
 * a boon no hand dealt, the Pit's loot before its boss, a crafted item no craft made. Those are `rule` signatures: the
 * refusal is the rule's own word on a claim that broke it, a forged one unless a bug of ours made the page break it, so
 * their finding is `rule` (the refusal stands as the rule says), never `known`, and a cause of ours with the same shape
 * (art the simulation read, above all) outranks them at its confidence.
 *
 * Read alone: nothing here plays, judges or moderates a run. A match is a lead with a confidence, never a verdict on a
 * player (docs/runbooks/moderation.md: TO CONFIRM until the run replays with the fix).
 */
import type { Why } from './why.ts';

/** How sure a match is. `high`: the shape is the cause's alone. `medium`: the cause's, and few others'. `low`: a lead. */
export type Confidence = 'high' | 'medium' | 'low';

/**
 * The act's opening steps as the box's verdict compared them once it parted (HOR-9268, play.ts, batchCheck.ts
 * stepsApart): the first step apart and its parts, and every step compared with the parts apart there.
 */
export interface OpeningSteps {
  tick: number;
  parts: string[];
  steps: [tick: number, parts: string[]][];
}

/** One replay's outcome, as triage.ts reads a verdict. */
export interface Outcome {
  /** Where it parted (the run's tick), and its reason read (why.ts), or null: every checkpoint agreed. */
  parted: { act: number; tick: number; why: Why; steps?: OpeningSteps } | null;
  agreed: number[];
  /** The replay couldn't run (the verdict's error), and why no replay of this build can (`unplayable`). */
  error: string | null;
  unplayable: string | null;
  /** The last bosses' falls (run ticks) and the end the run's game called as the replay played it. */
  lastBosses: number[];
  end: string | null;
}

/** The batch a parting names, as the job holds it. */
export interface PartingBatch {
  n: number;
  act: number;
  /** The run's tick before its turns, and how many it carries (0: a batch the run sent standing still). */
  from: number;
  count: number;
  /** Its checksum is the one of the batch before it (the same world, sent again). */
  sameSumAsBefore: boolean;
  /** It comes after the act's last tick (an end batch: the act's last, or standing still after it). */
  atActEnd: boolean;
  /** It's in the run's last act played. */
  lastAct: boolean;
  /** Its position among its act's batches that carry a checksum (1: the first). */
  ordinal: number;
}

/** A command as triage.ts says it: `game.stop(pause)`, `gear.sell`, `shop.buy`... */
export type CommandName = string;

/** Everything a cause's shape is read from. */
export interface Evidence {
  run: string;
  cls: string;
  kind: string;
  mode: string;
  /** The build the run was played on (the job's, `20261207.1`), where known. */
  build?: string | null;
  /** The page's platform family (its act header's, platform.ts: `blink/desktop`...), or null. */
  platform: string | null;
  /** The page's guard failures (HOR-8129, the run's latest batch's): how many, and the first's system and moment. */
  guard: { count: number; first: { where: string; act: number; tick: number } | null } | null;
  /** The refusal as the box or the account object said it (the moderation log's reason), or null where none was given. */
  refusal: Why | null;
  /** This replay, played as the box plays it (the run's build, its data's sim pack). */
  replay: Outcome;
  /**
   * The same run replayed again with its art changed (`withheld`: no picture of D2's, env.ts D2S_ART_WITHHELD; `late`:
   * every file late, D2S_FILE_LATE), and the run's tick where its world first parts from the replay's, with the first
   * field to part there (trace.ts firstField) where traced in full. Absent where not played.
   */
  art?: { probe: 'withheld' | 'late'; outcome: Outcome; split: { act: number; tick: number; field: string | null } | null }[];
  /** The batch the first parting names, where it names one the job holds. */
  batch: PartingBatch | null;
  /** The commands logged in the ticks just before the parting (its batch's own, a few seconds' worth), in order. */
  commandsBefore: CommandName[];
  /** The commands after the parting act's last tick (its tail). */
  tail: CommandName[];
  /** The save actions the server applied during the run (their kinds: `buy`, `gamble`, `buyRank`...). */
  actions: string[];
  /** Whether she had a hireling fighting for her as the run started. */
  hireling: boolean;
  /**
   * The item a judged refusal names (`item X was never made as claimed`), as the run's start save held it: a stack (a
   * count), and whether the version claimed is the start's own (where the claims were given).
   */
  claimedItem?: { inStart: boolean; stack: boolean; claimedIsStart: boolean | null };
}

export interface Match {
  id: string;
  ticket: string;
  cause: string;
  confidence: Confidence;
  /** A mode's rule's shape (Signature.rule). */
  rule?: true;
  /** What in the evidence matched, in a moderator's words. */
  why: string;
}

export interface Signature {
  id: string;
  /** The ticket that fixed it (or traces it), and related ones. */
  ticket: string;
  related?: string[];
  /** The cause, as a moderator reads it. */
  cause: string;
  /** The shape it leaves, in words: what `match` reads. */
  shape: string;
  /** A mode's rule refusing a claim that broke it (above), not a cause of ours. */
  rule?: true;
  match(e: Evidence): { confidence: Confidence; why: string; ticket?: string } | null;
}

/** The reason the run was refused for: the box's or the account object's where given, else this replay's parting. */
export const reasonOf = (e: Evidence): Why | null => e.refusal ?? e.replay.parted?.why ?? null;

/**
 * Whether `build` (a release's `YYYYMMDD.N`) came before `than`: what a cause fixed in a release can only be in a build
 * from before it. A build not named so (`dev`, unknown) isn't.
 */
export function buildBefore(build: string | null | undefined, than: string): boolean {
  const read = (b: string) => /^(\d{8})\.(\d+)$/.exec(b);
  const a = build ? read(build) : null;
  const t = read(than);
  if (!a || !t) return false;
  return a[1] < t[1] || (a[1] === t[1] && Number(a[2]) < Number(t[2]));
}

const PANELS = /^(game\.(character|merc)|gear\.|mercGear\.|town\.|sold\.|resurrect\.|shop)/;
const GEAR = /^(gear|mercGear)\./;
const isPause = (c: CommandName) => /^game\.stop\(.*pause/.test(c);

/** The first parting of any art probe that split from the replay at or before the replay's (or the probe's) parting. */
function artSplit(e: Evidence) {
  // Only a refusal is explained: a run the box's replay agrees with and no one refused has nothing to explain.
  if (!e.replay.parted && !e.refusal) return null;
  for (const a of e.art ?? []) {
    if (!a.split) continue;
    const parts = [e.replay.parted, a.outcome.parted].filter((p): p is NonNullable<typeof p> => !!p);
    // A split where neither side parts is art-dependence that never reached a checkpoint (a field outside the checksum).
    if (!parts.length) continue;
    const first = parts.sort((x, y) => x.act - y.act || x.tick - y.tick)[0];
    if (a.split.act < first.act || (a.split.act === first.act && a.split.tick <= first.tick)) return { ...a, first };
  }
  return null;
}

export const SIGNATURES: readonly Signature[] = [
  {
    id: 'other-build',
    ticket: 'HOR-7802',
    cause: "the run's page played another build than the replay's simulation: no replay of this one can judge it",
    shape: "the replay's verdict is unplayable 'build'",
    match: (e) => (e.replay.unplayable === 'build' ? { confidence: 'high', why: `unplayable: ${e.replay.error ?? 'another build'}` } : null),
  },
  {
    id: 'redraft-play-again',
    ticket: 'HOR-8148',
    cause: "death's PLAY AGAIN started a run with a re-draft owed, which the replay took for one it can't play",
    shape: "unplayable 'redraft' on a new run (not CONTINUE) whose server actions hold no re-draft",
    match: (e) => {
      if (e.replay.unplayable !== 'redraft') return null;
      const drafted = e.actions.some((a) => /redraft/i.test(a));
      if (e.kind === 'run' && !drafted) return { confidence: 'high', why: 'a new run said unplayable for a re-draft, and the server applied no re-draft action: the page started her as she stood' };
      // Since HOR-9367 a logged re-draft is played: said unplayable with one, its steps couldn't make it (the verdict's error says why).
      return { confidence: 'low', why: drafted ? `unplayable for a re-draft (${e.kind}, a re-draft action applied): its logged steps didn't make it (HOR-9367)` : `unplayable for a re-draft (${e.kind}): none of its steps logged (HOR-7600)`, ticket: drafted ? 'HOR-9367' : 'HOR-7600' };
    },
  },
  {
    id: 'art-dependent',
    ticket: 'HOR-7987',
    related: ['HOR-8130', 'HOR-8157', 'HOR-7724'],
    cause: "the simulation reads the page's art (loaded or late): a page whose art differs plays another world",
    shape: 'the replay with its art changed (withheld or late) splits from the replay as the box plays it at or before the parting',
    match: (e) => {
      const s = artSplit(e);
      if (!s) return null;
      const field = s.split!.field;
      // Which of the art tickets the field names: a body's or a walk's frames are HOR-7724's (art that came late), Iron
      // Maiden's blow HOR-8130's, the rest HOR-7987's family (HOR-8157's audit lists them).
      const ticket = field && /walkFrames|lying|played/.test(field) ? 'HOR-7724' : field && /ironMaiden|reflect/i.test(field) ? 'HOR-8130' : undefined;
      const agrees = !s.outcome.parted || !e.replay.parted;
      return {
        confidence: agrees || s.split!.tick < s.first.tick ? 'high' : 'medium',
        why: `art ${s.probe}: its world parts from the box's at act ${s.split!.act} tick ${s.split!.tick}${field ? ` (${field})` : ''}, ${s.outcome.parted ? `it parts at tick ${s.outcome.parted.tick}` : 'and it agrees'} where the box's ${e.replay.parted ? `parts at tick ${e.replay.parted.tick}` : 'agrees'}`,
        ...(ticket && { ticket }),
      };
    },
  },
  {
    id: 'gone-item-press',
    ticket: 'HOR-8079',
    related: ['HOR-7913'],
    cause: 'a logged press names an item no longer there (pressed twice, or while a roll waited): the replay crashed on it',
    shape: "a command failed: Cannot read properties of null (reading 'id' or 'type'), or isQuestItem",
    match: (e) => {
      const w = reasonOf(e);
      if (!w || (w.kind !== 'command' && w.kind !== 'tail-command')) return null;
      if (!/Cannot read properties of (null|undefined) \(reading '(id|type|base)'\)|isQuestItem/.test(w.detail ?? '')) return null;
      return { confidence: e.actions.length ? 'high' : 'medium', why: `a press crashed the replay: ${w.detail}${e.actions.length ? ` (a smith's window: ${e.actions.length} actions applied)` : ''}` };
    },
  },
  {
    id: 'press-while-roll-waits',
    ticket: 'HOR-7913',
    related: ['HOR-8108'],
    cause: "a smith's press the page refused while a roll waited for its seed, which the replay did",
    shape: "a command failed: '... named no item' at a smith's window, the server's actions fewer than the presses",
    match: (e) => {
      const w = reasonOf(e);
      if (!w || (w.kind !== 'command' && w.kind !== 'tail-command') || !/named no item/.test(w.detail ?? '')) return null;
      return { confidence: e.actions.length ? 'high' : 'low', why: `a press named an item the replay never had: ${w.detail}` };
    },
  },
  {
    id: 'unlogged-trade-window',
    ticket: 'HOR-8953',
    cause: "a trade window the page alone drew (a scope left over from a window before, drawn again by a server's answer): its presses were logged on a screen the replay never had",
    shape: "a command failed: no gear (town, sold, gamble, resurrect) screen to press X on, the page's shop shown (shopShown) among the server's actions",
    match: (e) => {
      const w = reasonOf(e);
      if (!w || (w.kind !== 'command' && w.kind !== 'tail-command')) return null;
      // Fixed in 20261203.1: a later build's press on a screen it never had is another cause's (HOR-9300). And where the
      // worlds had already parted by it (the trail apart, or a checkpoint due by then unmet in some part: play.ts
      // refusalAfter), the press is downstream of that parting, whatever the build.
      if ((e.build && !buildBefore(e.build, '20261203.1')) || w.apart || w.parts.length) return null;
      const m = /^no (gear|town|sold|gamble|resurrect) screen to press (\w+) on/.exec(w.detail ?? '');
      if (!m) return null;
      // The window's own roll: the page drew Charsi's wares, which only a trade window does.
      const shown = e.actions.includes('shopShown');
      return { confidence: shown ? 'high' : 'medium', why: `${m[1]} ${m[2]} pressed on a screen the replay never had${shown ? ', the page having drawn a trade window (shopShown applied)' : ''}` };
    },
  },
  {
    id: 'gone-ware-press',
    ticket: 'HOR-8520',
    related: ['HOR-8079', 'HOR-7913'],
    cause: "a smith's tile pressed again once its ware was gone (Charsi's Imbue bought, her next base waiting for its seed): the replay crashed on it",
    shape: "a command failed: Cannot read properties of undefined (reading 'canBuy')",
    match: (e) => {
      const w = reasonOf(e);
      if (!w || (w.kind !== 'command' && w.kind !== 'tail-command')) return null;
      if (!/Cannot read properties of (null|undefined) \(reading 'canBuy'\)/.test(w.detail ?? '')) return null;
      const imbued = e.actions.includes('imbue');
      return { confidence: e.actions.length ? 'high' : 'medium', why: `a press on a ware the window no longer showed crashed the replay: ${w.detail}${imbued ? ' (an imbue applied)' : ''}` };
    },
  },
  {
    id: 'paused-press',
    ticket: 'HOR-8144',
    cause: 'a press logged while the game was paused that the page ignored (merc, swap, drink, interact): the replay acted on it',
    shape: "the run steps a tick where the replay stands in a panel, a pause logged before the press",
    match: (e) => {
      const w = reasonOf(e);
      // A level-up's cards the replay stands on are what a cheat's faster growth leaves, never a paused press's panel.
      if (!w || w.kind !== 'stands' || w.detail === 'levelUp') return null;
      const at = e.commandsBefore.findIndex(isPause);
      const pressed = at >= 0 && e.commandsBefore.slice(at + 1).some((c) => /^game\.(merc|swap|drink|interact|character)/.test(c));
      return pressed
        ? { confidence: 'high', why: `the replay stands in '${w.detail}' where the run steps on; a pause then ${e.commandsBefore.slice(at + 1).find((c) => /^game\./.test(c))} logged before it` }
        : { confidence: 'low', why: `the replay stands in '${w.detail}' where the run steps on (no pause logged before it)` };
    },
  },
  {
    id: 'after-baal-buys',
    ticket: 'HOR-7988',
    cause: "Charsi's wares bought past the last boss never reached the log: the end batch's world holds them, the replay's doesn't",
    shape: "parts at the last act's end batch, after a last boss's fall, the act's tail holding no command but stops while the server applied buys",
    match: (e) => {
      const b = e.batch;
      if (!b || !b.lastAct || !b.atActEnd || !e.replay.lastBosses.length) return null;
      const quiet = e.tail.every((c) => /^game\.stop/.test(c));
      const bought = e.actions.filter((a) => /buy/i.test(a)).length;
      if (!quiet || !bought) return null;
      return { confidence: 'high', why: `parts at batch ${b.n}, after the last boss, its tail ${e.tail.length ? e.tail.join(', ') : 'empty'} while the server applied ${bought} buys` };
    },
  },
  {
    id: 'onward-then-next',
    ticket: 'HOR-8254',
    cause: "CONTINUE TO NIGHTMARE past Baal: a batch carried the press and the swept floor, and the next act's batch after it said the floor from before the press",
    shape: "parts at a 0-tick batch at the act's end on the floor (or no part named), the act's tail holding Baal's way onward",
    match: (e) => {
      const b = e.batch;
      const w = reasonOf(e);
      // A reason that names no parts (a job without its batches' checks) is the shape's too, less surely.
      if (!b || !w || b.count !== 0 || !b.atActEnd || (w.parts.length && !w.parts.includes('floor'))) return null;
      if (!e.tail.includes('game.afterBaal')) return null;
      const parts = w.parts.length ? ` (${w.parts.join(', ')})` : '';
      return { confidence: w.parts.length === 1 ? 'high' : 'medium', why: `parts at 0-tick batch ${b.n}${parts} after Baal's way onward in the act's tail` };
    },
  },
  {
    id: 'hidden-end-commands',
    ticket: 'HOR-8096',
    cause: "gear moved after the act's last tick: a batch standing still took its world after commands it doesn't carry",
    shape: "parts at a 0-tick batch at the act's end, only the hero's and her side's parts apart, no plain number apart, gear commands in the tail",
    match: (e) => {
      const b = e.batch;
      const w = reasonOf(e);
      if (!b || !w || b.count !== 0 || !b.atActEnd) return null;
      const parts = w.parts;
      if (!parts.length || !parts.every((p) => p === 'heroes' || p === 'allies' || p === 'build')) return null;
      const plain = w.numbers.filter((n) => !n.key.includes('.'));
      const gear = e.tail.filter((c) => GEAR.test(c));
      if (!gear.length) return null;
      return { confidence: plain.length ? 'medium' : 'high', why: `parts at 0-tick batch ${b.n} (${parts.join(', ')}) after ${gear.length} gear commands past the act's last tick` };
    },
  },
  {
    id: 'act-end-race',
    ticket: 'HOR-7724',
    related: ['HOR-8133'],
    cause: "the act's end batch was set against a world the page's travel had moved on (the replay's own race, worst on a busy box)",
    shape: 'parts at a 0-tick end batch whose checksum is the full batch before it; a replay played again may agree',
    match: (e) => {
      const b = e.batch;
      if (!b || b.count !== 0 || !b.sameSumAsBefore || !b.atActEnd) return null;
      // The box refused it and this replay agreed: the race lost on the box alone (HOR-8133).
      if (e.refusal && !e.replay.parted) return { confidence: 'high', why: `the box parted at 0-tick end batch ${b.n} (the same checksum as the batch before it); played here it agrees`, ticket: 'HOR-8133' };
      return { confidence: 'medium', why: `parts at 0-tick end batch ${b.n}, whose checksum is the batch before it's: the world was read after the act moved on` };
    },
  },
  {
    id: 'barbarian-preview',
    ticket: 'HOR-8092',
    cause: "a Barbarian's item preview moved Increased Stamina's regeneration on the page alone",
    shape: "a Barbarian, the hero's and the systems' parts apart with her life, after a screen (a smith, the character screen) in the batch",
    match: (e) => {
      const w = reasonOf(e);
      if (e.cls !== 'barbarian' || !w || (w.kind !== 'checksum' && w.kind !== 'never-reached')) return null;
      if (!w.parts.includes('heroes')) return null;
      const life = w.numbers.some((n) => n.key === 'life' || n.key === 'h.life') || w.subs.some((s) => /^h\.(life|stamina)/.test(s));
      const screen = e.commandsBefore.some((c) => PANELS.test(c));
      if (!life) return null;
      return { confidence: screen && w.parts.includes('systems') ? 'high' : screen || w.parts.includes('systems') ? 'medium' : 'low', why: `a Barbarian parts on her life (${w.parts.join(', ')})${screen ? ' after a screen in the batch' : ''}` };
    },
  },
  {
    id: 'preview-passive-order',
    ticket: 'HOR-8481',
    cause: "an item's preview on the page left her passives' levels in another order, and a sync that moved two at once (a weapon swap's) added them to her mastery in another order than its replay: a floating-point bit apart",
    shape: "the hero's part apart on her mastery alone among her fields, a weapon swap in the seconds before",
    match: (e) => {
      const w = reasonOf(e);
      if (!w || (w.kind !== 'checksum' && w.kind !== 'never-reached') || !w.parts.includes('heroes')) return null;
      const hers = w.subs.filter((s) => s.startsWith('h.'));
      if (hers.length !== 1 || hers[0] !== 'h.mastery') return null;
      const swap = e.commandsBefore.includes('game.swap');
      // A lead without the swap: a level-up's +skills, a shrine or an aura coming and going moves two at once too.
      return { confidence: swap ? 'medium' : 'low', why: `her mastery alone parts (${w.parts.join(', ')})${swap ? ' after a weapon swap' : ''}` };
    },
  },
  {
    id: 'weapon-blow-notes',
    ticket: 'HOR-8116',
    cause: "the page's weapon-blow notes, kept from an earlier run or a screen's numbers, made her hireling's blows land where the replay's don't",
    shape: 'parts at one of the act\'s first batches on the monsters, with a hireling, with no art split',
    match: (e) => {
      const w = reasonOf(e);
      const b = e.batch;
      if (!w || !b || w.kind !== 'checksum' || !e.hireling || b.ordinal > 4 || !w.parts.includes('monsters')) return null;
      if (artSplit(e)) return null;
      // A lead only: a cheat's damage leaves the same shape (the monsters' life lower on the page).
      return { confidence: 'low', why: `parts at batch ${b.n}, the act's ${b.ordinal}th, on the monsters, with a hireling` };
    },
  },
  {
    id: 'stale-stack-claim',
    ticket: 'HOR-8125',
    cause: 'a stack she started with, partly used mid-run, claimed as its old copy by a batch built before the use',
    shape: 'item X was never made as claimed, every checkpoint agreeing, X a stack of her start save (the claim its start version)',
    match: (e) => {
      const w = reasonOf(e);
      const it = e.claimedItem;
      if (!w || w.kind !== 'item' || !it?.inStart || !it.stack || e.replay.parted) return null;
      return { confidence: it.claimedIsStart ? 'high' : 'medium', why: `item ${w.detail}, a stack she started with, ${it.claimedIsStart ? 'claimed as it was at the start' : 'claimed in a version the replay never held'}; every checkpoint agreed` };
    },
  },
  {
    id: 'page-guard-failure',
    ticket: 'HOR-8129',
    cause: "a system threw on the player's page alone (its guard caught it): the page's world went on without that system's step",
    shape: "the page's guard failures, the first in the parting's act at or before its tick",
    match: (e) => {
      const f = e.guard?.first;
      const p = e.replay.parted ?? (e.refusal?.act ? { act: e.refusal.act, tick: Infinity } : null);
      if (!f || !p || f.act !== p.act || f.tick > p.tick) return null;
      return { confidence: 'medium', why: `${e.guard!.count} guard failures on the page, the first in ${f.where} at act ${f.act} tick ${f.tick}, before the parting` };
    },
  },
  // ——— The endgame's rules (HOR-8155, HOR-8179, HOR-8111): their refusals' shapes, `rule` ———
  {
    id: 'siege-door-unlogged',
    ticket: 'HOR-8155',
    rule: true,
    cause: "a run of The Siege went through an act boss's portal its log never took (exitPortal, siegeDoor before HOR-8286): the replay stayed at his portals, his loot on its floor, while the page's world went on",
    shape: "a run of The Siege parts at the act's end batch whose tail holds an `exitPortal` (or `siegeDoor`) press, on the floor (and her build), the page's pickups fewer than the replay's (the boss's loot still on the replay's floor)",
    match: (e) => {
      const w = reasonOf(e);
      if (!w || (w.kind !== 'checksum' && w.kind !== 'never-reached')) return null;
      // The press ends the act: it's in the act's tail (the run's end batch at the act's end), or just before the parting.
      const pressed = (list: readonly string[]) => list.includes('game.exitPortal') || list.includes('game.siegeDoor');
      const door = pressed(e.tail) || pressed(e.commandsBefore);
      if (!door || (e.kind !== 'siege' && e.kind !== 'continue')) return null;
      const floor = w.parts.includes('floor');
      const pickups = w.numbers.find((n) => n.key === 'pickups');
      const left = !!pickups && pickups.sent < pickups.replayed;
      if (!floor && !left) return { confidence: 'low', why: `parts at batch ${w.batch ?? '?'} (${w.parts.join(', ') || 'no part said'}) after a portal of The Siege was taken` };
      return { confidence: left ? 'high' : 'medium', why: `parts at batch ${w.batch ?? '?'} on the floor${pickups ? ` (pickups ${pickups.sent} sent, ${pickups.replayed} replayed)` : ''} right after a portal of The Siege was taken: the replay never went through it` };
    },
  },
  {
    id: 'siege-boons-carried',
    ticket: 'HOR-8788',
    cause: "PLAY AGAIN on a Siege death or gate screen made the next run's hero wearing the last run's boons on the page alone (Game.ts reset read charmsFor while this.world was the dead run's); fixed in 2c1871f24",
    shape: "a run of The Siege parts at its first checked batch on the hero's boon-fed fields (skill levels, masteries, cast speed, elements, weapon damage), the page's higher",
    match: (e) => {
      const w = reasonOf(e);
      if (!w || w.kind !== 'checksum' || e.kind !== 'siege' || !w.parts.includes('heroes') || artSplit(e)) return null;
      if (e.batch?.ordinal !== 1) return null;
      const fed = (w.subs ?? []).filter((f) => /^h\.(skillLevels|mastery|castSpeed|elementOwn|weaponDamage)$/.test(f));
      if (!fed.length) return null;
      // A boon pressed in the batch is a hand the page may have edited (siege-boon-claimed's): only a lead then.
      const boons = e.commandsBefore.filter((c) => c.startsWith('boons.'));
      return boons.length
        ? { confidence: 'medium', why: `parts at the run's first check on ${fed.join(', ')}, after ${boons.join(', ')}: a boon carried from the run before, or one edited` }
        : { confidence: 'high', why: `parts at the run's first check on ${fed.join(', ')} with no boon pressed: the run before's boons worn on the page (PLAY AGAIN)` };
    },
  },
  {
    id: 'siege-boon-claimed',
    ticket: 'HOR-8155',
    rule: true,
    cause: 'a run of The Siege wore a boon no hand of its log dealt (a hand edited on the page): her blows and her life were not the replay\'s',
    shape: "a run of The Siege parts on the hero (and what her blows reach) after a boon screen's press, with no art split",
    match: (e) => {
      const w = reasonOf(e);
      if (!w || (w.kind !== 'checksum' && w.kind !== 'never-reached') || (e.kind !== 'siege' && e.kind !== 'continue')) return null;
      if (artSplit(e) || !w.parts.includes('heroes')) return null;
      // The door's shape is its own: a portal taken leaves the floor apart, not her.
      const door = [...e.tail, ...e.commandsBefore].some((c) => c === 'game.exitPortal' || c === 'game.siegeDoor');
      if (door && w.parts.includes('floor')) return null;
      const boons = e.commandsBefore.filter((c) => c.startsWith('boons.'));
      if (e.kind !== 'siege' && !boons.length) return null;
      return boons.length
        ? { confidence: 'medium', why: `parts on the hero (${w.parts.join(', ')}) after ${boons.join(', ')}: the page's boons are not the replay's` }
        : { confidence: 'low', why: `a run of The Siege parts on the hero (${w.parts.join(', ')}), no boon pressed before it` };
    },
  },
  {
    id: 'pit-loot-before-boss',
    ticket: 'HOR-8179',
    rule: true,
    cause: "the Pit's run claimed loot before its tier's boss fell: a forged drop, unless the page's Pit rule let through what the server's doesn't (pit.ts pitTier, pickups.ts against rules.ts pitLoot)",
    shape: "the account object's refusal: 'N items (gold, an essence) found before the tier's boss fell'",
    match: (e) => {
      const w = e.refusal;
      if (!w || w.kind !== 'pit-early') return null;
      return { confidence: 'high', why: `${w.numbers[0]?.sent ?? '?'} ${w.detail} claimed before the tier's boss fell` };
    },
  },
  {
    id: 'pit-past-pay',
    ticket: 'HOR-8179',
    rule: true,
    cause: "the Pit's boss paid past what his tier pays (his items, his gold): a forged claim, unless his pay and the server's bound are apart (items.ts bossPicks against pitItemsMost, runLimits.ts pitGoldMost)",
    shape: "the account object's refusal: 'N items (gold) from a tier T boss, past the M he pays'",
    match: (e) => {
      const w = e.refusal;
      if (!w || w.kind !== 'pit-past') return null;
      const n = w.numbers[0];
      return { confidence: 'high', why: `${w.detail}: ${n?.sent} claimed, ${n?.replayed} at the most` };
    },
  },
  {
    id: 'craft-forged',
    ticket: 'HOR-8111',
    rule: true,
    cause: "a crafted item that no craft made as it says: brought by a run's batch (a craft's item comes only from its claim, a save action), or its lines, name or sockets not its recipe's",
    shape: "the account object's refusal 'an item no run makes (id: crafted)', or an item outside its rolls 'not what its recipe makes'",
    match: (e) => {
      const w = e.refusal;
      if (!w) return null;
      if (w.kind === 'item-made' && /: crafted$/.test(w.detail ?? '')) return { confidence: 'high', why: `a run's batch brought a crafted item (${w.detail})` };
      if (w.kind === 'item-rolls' && /recipe|crafted/.test(w.detail ?? '')) return { confidence: 'medium', why: `a crafted item outside its recipe: ${w.detail}` };
      return null;
    },
  },
  {
    id: 'siege-record-forged',
    ticket: 'HOR-8155',
    rule: true,
    cause: "a batch wrote The Siege's record past what its run could have: a best deeper or longer than its clock, The Infernal Siege opened before 25 minutes, a record by a run of no Siege (siegeCheck.ts siegeFault)",
    shape: "the account object's refusal: 'a run can't change siege.<class>(.best | .infernal)'",
    match: (e) => {
      const w = e.refusal;
      if (!w || w.kind !== 'write' || !/^siege\./.test(w.detail ?? '')) return null;
      return { confidence: 'high', why: `a batch wrote ${w.detail} past what the run could have` };
    },
  },
  {
    id: 'siege-slow-motion',
    ticket: 'HOR-8155',
    rule: true,
    cause: 'a run of The Siege whose game clock fell behind real time past what its stops explain: slow motion, or a device too slow to keep up (runs.ts: it ends such a run, as it ends one running ahead)',
    shape: "a run of The Siege ended 'game time N s behind M s real'",
    match: (e) => {
      const w = e.refusal;
      if (!w || w.kind !== 'behind' || (e.kind !== 'siege' && e.kind !== 'continue')) return null;
      const t = w.numbers[0];
      return { confidence: 'medium', why: `game time ${t?.sent} s behind ${t?.replayed} s real in a run of The Siege` };
    },
  },
];

/** Every cause whose shape the evidence has, the surest first. */
export function matchAll(e: Evidence, signatures: readonly Signature[] = SIGNATURES): Match[] {
  const rank = { high: 0, medium: 1, low: 2 } as const;
  const out: Match[] = [];
  for (const s of signatures) {
    const m = s.match(e);
    if (m) out.push({ id: s.id, ticket: m.ticket ?? s.ticket, cause: s.cause, confidence: m.confidence, why: m.why, ...(s.rule && { rule: true as const }) });
  }
  // At one confidence, a cause of ours before a rule's shape: the rule's refusal of a claim our bug made is ours to fix.
  return out.sort((a, b) => rank[a.confidence] - rank[b.confidence] || Number(!!a.rule) - Number(!!b.rule));
}

/** Triage's word on a refusal: a known cause (its ticket and confidence), or unknown, or nothing to explain. */
export type Finding =
  | { verdict: 'known'; cause: string; id: string; ticket: string; confidence: 'high' | 'medium'; why: string; also: Match[] }
  /** A mode's rule refused a claim that broke it (Signature.rule): the refusal stands as the rule says. */
  | { verdict: 'rule'; cause: string; id: string; ticket: string; confidence: 'high' | 'medium'; why: string; also: Match[] }
  | { verdict: 'unknown'; leads: Match[]; why: string }
  | { verdict: 'proven'; why: string }
  | { verdict: 'error'; why: string };

/**
 * The verdict: the surest match at high or medium confidence, alone at its level (two causes equally sure are said as
 * unknown, with both as leads); a low one is only a lead. A rule's match is said as `rule`, a cause of ours as `known`. A replay that agreed with a run no one refused is proven;
 * one that couldn't run says so.
 */
export function findingOf(e: Evidence, matches = matchAll(e)): Finding {
  const top = matches[0];
  if (top && top.confidence !== 'low') {
    // A rule's shape never ties with a cause of ours (matchAll put ours first).
    const tied = matches.filter((m) => m.confidence === top.confidence && m.ticket !== top.ticket && (!top.rule ? !m.rule : true));
    if (!tied.length) return { verdict: top.rule ? 'rule' : 'known', cause: top.cause, id: top.id, ticket: top.ticket, confidence: top.confidence, why: top.why, also: matches.slice(1) };
    return { verdict: 'unknown', leads: matches, why: `${matches.length} causes fit equally (${[top, ...tied].map((m) => m.ticket).join(', ')})` };
  }
  if (!e.refusal && !e.replay.parted && !e.replay.error && !e.replay.unplayable) return { verdict: 'proven', why: 'the replay agreed with every batch, and no refusal was given to explain' };
  if (e.replay.error && !e.replay.unplayable && !e.refusal) return { verdict: 'error', why: `the replay couldn't run: ${e.replay.error}` };
  return { verdict: 'unknown', leads: matches, why: matches.length ? 'only leads: trace it by hand (docs/runbooks/moderation.md)' : 'no known cause has its shape: trace it by hand (docs/runbooks/moderation.md)' };
}
