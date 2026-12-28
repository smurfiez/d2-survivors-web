// A HUD screen takes every key but the one that opened it (HOR-1399), whatever the key's timeStamp says (HOR-8385). On the death screen, Down then Enter on
// CHARSI'S WARES opened her window, and the HUD heard the same Enter next: the window's New Run started another run.
import { expect, test } from 'vitest';
import { KeyRoute } from '../src/game/keyRoute.ts';

/** A keydown, dispatched to the window's listeners in the order they were added, noted first as watchKeydowns does. */
let dispatching: object | null = null;
const press = (listeners: ((e: { code: string; repeat: boolean }) => void)[], code: string) => {
  const e = { code, repeat: false };
  dispatching = e;
  for (const listener of listeners) listener(e);
};

test("the Enter that opens Charsi's window from the death screen doesn't press her New Run", () => {
  const route = new KeyRoute(() => dispatching);
  const taken: string[] = [];
  // The front end's listener first (added before the Game's HUD), as main.ts opens it: its death menu's Enter opens her
  // window on the HUD, whose Enter starts a run.
  const deathMenu = (e: { code: string }) => {
    if (e.code !== 'Enter') return;
    route.open((key) => key.code === 'Enter' && taken.push('new run'));
  };
  press([deathMenu, (e) => route.key(e)], 'Enter');
  expect(taken).toEqual([]);
  // A press after it opened is hers.
  press([(e) => route.key(e)], 'Enter');
  expect(taken).toEqual(['new run']);
});

test('repeats and a closed screen take nothing', () => {
  const route = new KeyRoute(() => null);
  const taken: string[] = [];
  route.open((e) => taken.push(e.code));
  route.key({ code: 'KeyR', repeat: true } as KeyboardEvent);
  route.close();
  route.key({ code: 'KeyR', repeat: false } as KeyboardEvent);
  expect(taken).toEqual([]);
});

test('on a machine whose keys are stamped behind the page clock, a key pressed after a screen opens still reaches it (HOR-8385)', () => {
  // Windows stamps a key with its message clock, which can lag performance.now() by seconds: Esc on D2's menu and C on
  // the character screen did nothing, the buttons alone closed them.
  const route = new KeyRoute();
  const taken: string[] = [];
  route.open((e) => taken.push(e.code));
  route.key({ code: 'KeyC', repeat: false, timeStamp: performance.now() - 5_000 } as KeyboardEvent);
  expect(taken).toEqual(['KeyC']);
});
