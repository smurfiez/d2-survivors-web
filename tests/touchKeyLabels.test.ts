// A touch screen's buttons name no keyboard keys (HOR-1082): the name alone, else with the key, as the D2 HUD's mini
// panel and panels' Close already do (d2hud.ts). SAVES' Close and Cancel, REPORT's Close and the level-up's Reroll, Skip
// and Banish named theirs.
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { keyLabel } from '../src/game/config.ts';
import ko from '../src/game/lang/ko.json';
import { Translator } from '../src/game/lang/translate.ts';

const source = (path: string) => new TextDecoder().decode(readFileSync(path));

test('the key shows only off a touch screen', () => {
  expect(keyLabel('Close', 'Esc', false)).toBe('Close (Esc)');
  expect(keyLabel('Close', 'Esc', true)).toBe('Close');
});

test('SAVES, REPORT and the level-up go by the rule', () => {
  for (const path of ['src/game/saveTransfer.ts', 'src/game/report.ts']) expect(source(path)).not.toMatch(/'(Close|Cancel) \(Esc\)'/);
  const hud = source('src/game/hud.ts');
  expect(hud).toContain('const keyless = TOUCH || isPortrait();');
  // Each with its key on Options' KEYBOARD (HOR-5672).
  expect(hud).toContain('keyLabel(label, keyOf(action)!, keyless)');
  for (const [name, action] of [['Reroll', 'reroll'], ['Skip', 'skip'], ['Banish', 'banish']]) expect(hud).toContain(`named('${name}', '${action}')`);
});

test('both forms read in Korean', () => {
  const t = new Translator([ko as Record<string, string>]);
  expect(t.translate('Cancel')).toBe('취소');
  expect(t.translate('Close')).toBe('닫기');
  expect(t.translate('Reroll · 2')).toBe('리롤 · 2');
  expect(t.translate('Reroll (R) · 2')).toBe('리롤 (R) · 2');
});
