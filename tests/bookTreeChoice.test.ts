// A Book of Skill that "doesn't work" (HOR-2878, HOR-2731, after HOR-2578): the skill window opened on the tree last
// looked at, often one another Book has, whose tab's clicks are refused, and a click on a skill, which D2's Book is
// spent on, did nothing. It opens on a tree it can take, and a skill takes its tree as its tab does (d2hud.ts
// renderTree, browser-checked: the DOM isn't here).
import { expect, test } from 'vitest';
import { bookTreePage } from '../src/game/d2hud.ts';

test('the Book opens on the tree last looked at while it can take it', () => {
  expect(bookTreePage([], 3)).toBe(3);
  expect(bookTreePage([1], 2)).toBe(2);
});

test("on a tree another Book has, it opens on the first it can take", () => {
  expect(bookTreePage([1], 1)).toBe(2);
  expect(bookTreePage([1, 2], 2)).toBe(3);
  expect(bookTreePage([2, 3], 3)).toBe(1);
});

test('every line the choice shows reads in Korean', async () => {
  const ko = (await import('../src/game/lang/ko.json')).default as Record<string, string>;
  for (const line of [
    'To take a tree, click one of its skills or its tab twice',
    'To take a tree, tap one of its skills or its tab twice',
    'Click to take this tree',
    'Tap again to take this tree',
  ])
    expect(ko[line]).toBeTruthy();
});
