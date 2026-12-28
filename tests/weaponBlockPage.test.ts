// HOR-6793: the Assassin's Weapon Block turns a monster's hit aside with any weapon or none (assassin.ts, HOR-3920),
// but the character screen's Defense page showed only the shield's Chance to Block, so with claws and no shield the
// passive read as doing nothing. The page lists its chance, capped as the roll caps it.
import { describe, expect, test } from 'vitest';
import { heroNumbers } from '../src/game/heroStats.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { newPlayer } from '../src/game/player.ts';
import type { PageLine, StatPage } from '../src/game/statPages.ts';
import { CLASS_ATTRIBUTES, PASSIVES } from '../src/game/upgrades.ts';

const defense = (level: number, setup: (p: ReturnType<typeof newPlayer>) => void = () => {}) => {
  const p = newPlayer('assassin', {} as HeroView);
  if (level > 0) PASSIVES.weaponBlock.apply(p, level, 0);
  setup(p);
  const start = CLASS_ATTRIBUTES.assassin;
  const pages: StatPage[] = heroNumbers(p, { skills: [], passives: {} }, { attributes: start, start, gear: [], gold: 0 }).pages!;
  return pages.find((page) => page.title === 'Defense')!.lines.filter((l): l is Extract<PageLine, { label: string }> => 'label' in l);
};
const value = (lines: ReturnType<typeof defense>, label: string) => lines.find((l) => l.label === label)?.value;

describe("the Defense page shows Weapon Block's chance (HOR-6793)", () => {
  test('Weapon Block 5 with no shield: its chance on the page, and no shield block', () => {
    const lines = defense(5);
    // The passive's own card says its chance at level 5, as the roll uses it (under the 65% cap).
    const card = /\+(\d+)%/.exec(PASSIVES.weaponBlock.at!(5))![1];
    expect(value(lines, 'Weapon Block')).toBe(`${card}%`);
    expect(value(lines, 'Chance to Block')).toBeUndefined();
  });

  test('without the passive there is no Weapon Block line', () => {
    expect(value(defense(0), 'Weapon Block')).toBeUndefined();
  });

  test("past the roll's 65% cap the page shows 65%", () => {
    expect(value(defense(5, (p) => (p.weaponBlock = 0.9)), 'Weapon Block')).toBe('65%');
  });
});
