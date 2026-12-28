// Randomness that only changes what is heard or seen (a sound's variant and pitch, a light's flicker, an animation's
// phase, a missile's art), or that nothing in play reads (an item's save id): the browser's own generator. Everything
// that plays draws from the world's (simRandom.ts, HOR-1647), so drawing more or fewer of these, as art loads or frames
// are drawn, never moves the run's numbers, in a browser, in Node or on another player's machine.
const native = Math.random;

export function cosmeticRandom() {
  return native();
}
