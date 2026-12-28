// The headless harness's keys (tools/harness/headless/env.ts) are stamped on the page's clock, as a browser's are on its
// own. The HUD takes only keys pressed after its screen opened (keyRoute.ts), by performance.now(), which in Node is the
// page's virtual clock; stamped with Node's real uptime, every key was "before" a screen opened once a page's waits had
// run its clock past that (23 Oct: careers and climbs stuck on the level-up screen under load).
import { expect, test } from 'vitest';
import { installEnv, step } from '../tools/harness/headless/env.ts';
import { KeyRoute } from '../src/game/keyRoute.ts';

test("a key pressed after a screen opens reaches it, however far the page's clock has run", async () => {
  installEnv({ root: process.cwd(), url: 'http://localhost/' });
  // The page's clock runs far past the process's real uptime, as a page pumping a wait for the harness's hand does.
  setTimeout(() => {}, 10_000_000);
  await step();
  expect(performance.now()).toBeGreaterThanOrEqual(10_000_000);
  const route = new KeyRoute();
  let got = 0;
  route.open(() => got++);
  route.key(new KeyboardEvent('keydown', { key: '1', code: 'Digit1' }));
  expect(got).toBe(1);
});
