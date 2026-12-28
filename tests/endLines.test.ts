// HOR-3126: the victory screens at a glance. Baal's lead with the five acts' time, then what opened, then the run. A
// tier's clear has no screen since its portals (HOR-8286): its time and what it opened (HOR-2134's tiers ahead) in one
// gold line as they open. Every line in Korean.
import { describe, expect, test } from 'vitest';
import { baalLines, fastClearRow, openedLine, tierClearBanner } from '../src/game/endLines.ts';
import zh from '../src/game/lang/zh.json';
import zhTW from '../src/game/lang/zh-TW.json';
import { tableRows } from '../src/game/frontend/damageTable.ts';
import { Translator } from '../src/game/lang/translate.ts';
import ko from '../src/game/lang/ko.json';

const korean = new Translator([ko as Record<string, string>]);

describe("a tier's clear as its portals open (HOR-8286)", () => {
  test('its time, why, then what it opened, in one line (HOR-8735: a new player could only guess why)', () => {
    expect(tierClearBanner({ tier: 7, open: 9, time: 252 })).toBe('Cleared in 4:12, under 5:00 · Terror 9 is open, 2 tiers ahead.');
    expect(tierClearBanner({ tier: 7, open: 10, time: 209.6 })).toBe('Cleared in 3:29, under 3:30 · Terror 10 is open, 3 tiers ahead.');
    expect(tierClearBanner({ tier: 7, open: 8, time: 340 })).toBe('Cleared in 5:40 · Terror 8 is open. Under 5:00 opens 2 tiers.');
    expect(openedLine({ tier: 7, open: 8 })).toBe('Terror 8 is open.');
    expect(tierClearBanner({ tier: 37, open: 50, time: 412, replay: true })).toBe('Cleared in 6:52 · A replay opens no tier. Terror 50 stays open.');
    // An uber's clear opens the next tier alone (HOR-6643): no time to beat to say.
    expect(tierClearBanner({ tier: 60, open: 61, time: 30, noJump: true })).toBe('Cleared in 0:30 · Terror 61 is open.');
  });

  test('the fast clear still in reach, under the clock as the tier plays (HOR-8735)', () => {
    expect(fastClearRow(0)).toBe('Clear by 3:30: +3 tiers');
    expect(fastClearRow(209.9)).toBe('Clear by 3:30: +3 tiers');
    expect(fastClearRow(210)).toBe('Clear by 5:00: +2 tiers');
    expect(fastClearRow(299.5)).toBe('Clear by 5:00: +2 tiers');
    expect(fastClearRow(300)).toBeNull();
  });

  test('in Korean and both Chineses', () => {
    expect(korean.translate(tierClearBanner({ tier: 7, open: 9, time: 252 }))).toBe('4:12 만에 클리어, 5:00 이내 · 공포 영역 9이 열렸습니다. 2단계 앞입니다.');
    expect(korean.translate(tierClearBanner({ tier: 7, open: 8, time: 340 }))).toBe('5:40 만에 클리어 · 공포 영역 8이 열렸습니다. 5:00 이내에 클리어하면 2단계가 열립니다.');
    expect(korean.translate(fastClearRow(10)!)).toBe('3:30까지 클리어: +3단계');
    const chinese = new Translator([zh as Record<string, string>]);
    const taiwan = new Translator([zhTW as Record<string, string>]);
    expect(chinese.translate(fastClearRow(220)!)).toBe('5:00 前通关：+2 层');
    expect(taiwan.translate(tierClearBanner({ tier: 7, open: 8, time: 340 }))).toBe('用時 5:40 通關 · 恐懼第 8 層已開啟。5:00 內通關可推進 2 層。');
  });
});

describe("Baal's screens", () => {
  test('the five acts in font30, what opened, the run; through the portal its kills and gold too', () => {
    const fall = baalLines({ time: 1720, difficulty: 'Nightmare', level: 48, opened: 'Your level-48 Sorceress can now enter Hell.', taken: null });
    expect(fall.map((l) => l.text)).toEqual(['All five acts in 28:40', 'Your level-48 Sorceress can now enter Hell.', 'Nightmare · Level 48']);
    expect(fall[0].big).toBe(true);
    const end = baalLines({ time: 1720, difficulty: 'Hell', level: 60, kills: 3100, earned: 900, opened: null, taken: null });
    expect(end.map((l) => l.text)).toEqual(['All five acts in 28:40', 'Hell · Level 60 · 3,100 monsters slain · +900 gold']);
    expect(end.map((l) => korean.translate(l.text))).toEqual(['다섯 막을 28:40 만에 클리어', '지옥 · 레벨 60 · 처치한 괴물 3,100 · +900 골드']);
  });
});

describe("the end screens' damage table (HOR-3126)", () => {
  test('its biggest sources by name, none lumped into Other', () => {
    const line = (name: string, share: number) => ({ name, color: 'white' as const, damage: share * 100, share, dps: share });
    const lines = [line('Static Field', 0.34), line('Meteor', 0.24), line('Chain Lightning', 0.15), line('Lightning', 0.08)];
    expect(tableRows(lines, 2).map((l) => l.name)).toEqual(['Static Field', 'Meteor']);
    expect(tableRows(lines, 3).map((l) => l.name)).toEqual(['Static Field', 'Meteor', 'Chain Lightning']);
    expect(tableRows(lines, 9)).toEqual(lines);
    expect(tableRows(lines, 0)).toEqual([]);
  });
});
