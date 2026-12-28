// The death screen's lines (HOR-964), in D2's restraint: under "You have died", the blow that killed her (deathCause.ts,
// HOR-963), what the death cost her (HOR-2244), then a short block of the run: where and when she fell and at what
// level, the monsters she slew and the gold she found, and the best time only when it's new. HOR-3126 (the user's of 25
// Oct, "there's a lot of info") left out the last seconds' burst under the blow, the best tier and a best time only
// close. Each says its thing once: the plain card shows the same lines (hud.ts showGameOver).
import { wholeNumber } from './numberText.ts';
import { formatTime, type GameOverView } from './hud.ts';


export interface DeathFacts {
  /** Where she fell: "Act II", or the Secret Cow Level. */
  where: string;
  /** Its difficulty as D2 names it ("Nightmare"), a tier run's "Terror tier 7" (a replay's "Terror tier 37 · replay"), or null on Normal. */
  difficulty: string | null;
  /** Her time on the difficulty, in seconds (Game.ts difficultyTime). */
  time: number;
  level: number;
  kills: number;
  /** The run's gold, banked as she fell. */
  earned: number;
  /** The best time before this run (0 for none), or null where the run sets none (a ?t= start, a tier run). */
  bestBefore: number | null;
  /** A tier run's best tier line, its score in place of a time (HOR-558). */
  tierLine?: string;
  /** What killed her, as deathLines says it. */
  cause: string[];
  /** What the death cost her (HOR-2244, deathCost), in gold under the run's lines. */
  lost?: string;
}

/**
 * What a death costs the class's hero (HOR-2240's one rule, HOR-2244), in HOR-2133's words, "Lost: ...". From Normal to
 * Hell she's back to her bank, as the last Baal she killed fell (`kept`, her level then), or to level 1 with none; in the
 * Terror tiers the tier she played (`tier`, or the one open as it began, `from`) drops back to the one open now (`open`), with D2's tenth of a level; a
 * replay of a cleared tier (HOR-1333) costs the tenth alone, the tier open staying.
 */
export function deathCost(name: string, kept: number | null, tier: { tier: number; open: number; replay?: boolean; from?: number } | null): string {
  if (tier) {
    // The tier open as the run began (`from`): an uber's run past terror.ts UBER_TIER_CAP plays below it (HOR-6485).
    const lost = tier.from ?? tier.tier;
    return tier.open < lost && !tier.replay
      ? `Lost: Terror ${lost} and 10% of a level's experience. Terror ${tier.open} is open.`
      : `Lost: 10% of a level's experience. Terror ${tier.open} stays open.`;
  }
  if (kept === null) return `Lost: this climb. Your ${name} starts again at level 1.`;
  return `Lost: what you gained since Baal last fell. Your ${name} is level ${kept} again.`;
}

export function deathScreenLines(f: DeathFacts): GameOverView['lines'] {
  const lines: GameOverView['lines'] = f.cause.slice(0, 1).map((text) => ({ text, color: 'white' }));
  if (f.lost) lines.push({ text: f.lost, color: 'gold' });
  const when = [f.where, ...(f.difficulty ? [f.difficulty] : []), formatTime(f.time), `Level ${f.level}`].join(' · ');
  lines.push({ text: when, color: 'tan', ...(lines.length && { gap: true }) });
  const slain = `${wholeNumber(f.kills)} monsters slain`;
  const gold = f.earned > 0 ? `+${wholeNumber(f.earned)} gold` : null;
  lines.push(
    gold
      ? {
          text: `${slain} · ${gold}`,
          color: 'white',
          parts: [
            { text: slain, color: 'white' },
            { text: ' · ', color: 'white' },
            { text: gold, color: 'gold' },
          ],
        }
      : { text: slain, color: 'white' },
  );
  if (!f.tierLine && f.bestBefore !== null && f.time > f.bestBefore) lines.push({ text: `New best time: ${formatTime(f.time)}`, color: 'gold' });
  return lines;
}
