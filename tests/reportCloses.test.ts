// REPORT closes itself once a report is sent (HOR-1287), after a beat to read its thanks. One kept for later stays up, as
// its line says when it will go; one refused or failed stays up to try again.
import { expect, test } from 'vitest';
import { closesAfter } from '../src/game/report.ts';

test('a sent report closes the form after a beat; the others leave it open', () => {
  const sent = closesAfter('sent');
  expect(sent).toBeGreaterThanOrEqual(1000);
  expect(sent).toBeLessThanOrEqual(2500);
  expect(closesAfter('queued')).toBeNull();
  expect(closesAfter('refused')).toBeNull();
  expect(closesAfter('failed')).toBeNull();
});
