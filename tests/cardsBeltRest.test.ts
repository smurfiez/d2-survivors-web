// HOR-3640: a level-up card picked with 1, and the 1 pressed twice more in a hurry, drank two potions once the cards had
// gone: the cards take the number keys only while they're up, and the belt took the rest. For half a second after the
// cards close the belt's keys drink nothing; after that the belt is instant again.
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { CARDS_BELT_REST_MS, CardsRest, KeyRoute } from '../src/game/keyRoute.ts';

test("a card's key pressed three times fast drinks nothing, and a press 0.6 s later drinks", () => {
  let clock = 0;
  const route = new KeyRoute(() => null);
  const rest = new CardsRest(() => clock);
  const drunk: number[] = [];
  let cardsUp = true;
  route.open((e) => {
    if (e.key !== '1') return;
    // The pick closes the cards and the run goes on (Game.ts pick).
    route.close();
    cardsUp = false;
    rest.closed();
    e.preventDefault();
  });
  // hud.ts hears a keydown first, then Game.ts's belt, which skips one the cards took.
  const press = (at: number, repeat = false) => {
    clock = at;
    let taken = false;
    const e = { key: '1', code: 'Digit1', repeat, timeStamp: at, preventDefault: () => (taken = true) } as unknown as KeyboardEvent;
    route.key(e);
    if (!taken && !cardsUp && !e.repeat && rest.lets()) drunk.push(at);
  };
  press(1000);
  expect(cardsUp).toBe(false);
  press(1090);
  press(1180);
  // Held through the close, it only repeats.
  press(1300, true);
  press(1700, true);
  expect(drunk).toEqual([]);
  press(1600);
  expect(drunk).toEqual([1600]);
  expect(CARDS_BELT_REST_MS).toBe(500);
});

test('the belt is instant when no cards have closed', () => {
  const rest = new CardsRest(() => 0);
  expect(rest.lets()).toBe(true);
});

test("Game's belt keys ask the rest, and the cards' pick and skip start it", () => {
  const game = readFileSync('src/game/Game.ts', 'utf8');
  expect(game).toContain("beltOf(e) >= 0 && !e.repeat && this.state === 'playing' && this.cardsRest.lets()");
  // The level-up's pick and skip, and The Siege's boon hand closed (HOR-8155, offerBoons).
  expect(game.match(/this\.state = 'playing';\n\s+this\.cardsRest\.closed\(\);/g)).toHaveLength(3);
});
