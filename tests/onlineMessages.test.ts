// What online play says as a run ends or a hero waits, in a player's words (HOR-7811, after the beta of 12 Nov: "the
// whole current messaging is impossible to understand"): what happened and what to do, never which check ended a run,
// that one did, or that the server replays anything. The board's side: tests/onlineBoards.test.ts.
import { describe, expect, test } from 'vitest';
import ko from '../src/game/lang/ko.json';
import { LAY_TO_REST_OFFER, LAY_TO_REST_SOON, LOCKED, LOCKED_ELSEWHERE, lostEnded, REFUSED_OTHER, reloadEnded, SERVER_ENDED, START_REFUSED, STARTING, TAIL_ALIVE, TAIL_DIED, TRAINING_ONLINE, type Popup } from '../src/game/online/lines.ts';
import { PENDING } from '../src/game/leaderboardView.ts';

const popupText = (p: Popup) => [p.title, p.text, ...(p.lines ?? []).map((l) => l.text)];
const SAID = [
  ...[SERVER_ENDED, lostEnded(false), lostEnded(true), reloadEnded(false), reloadEnded(true), LOCKED, LOCKED_ELSEWHERE, TAIL_DIED, START_REFUSED].flatMap(popupText),
  LAY_TO_REST_OFFER.text,
  LAY_TO_REST_SOON,
  TAIL_ALIVE,
  STARTING,
  TRAINING_ONLINE,
  REFUSED_OTHER,
  PENDING,
];

describe('the online run-over and waiting messages', () => {
  test('never name a check, a replay or a refusal, nor the hero as "her"', () => {
    for (const line of SAID) expect(line, line).not.toMatch(/check|replay|refus|verif|proof|prov|\bher\b|\bshe\b/i);
  });

  test('a run the server ended says only that it stopped, that it won\'t rank, and what the hero keeps', () => {
    expect(popupText(SERVER_ENDED)).toEqual(['THE RUN ENDED', "The run stopped and won't rank.", 'Your hero keeps what it earned up to then.']);
    expect(lostEnded(false).title).toBe('CONNECTION LOST');
    expect(popupText(lostEnded(true)).at(-1)).toBe("A lost connection never kills. Your hero can play again once the run's last seconds are saved.");
  });

  test('every line reads in Korean', () => {
    const keys = new Set(Object.keys(ko));
    expect(SAID.filter((line) => !keys.has(line))).toEqual([]);
  });
});
