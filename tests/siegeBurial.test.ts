// A Hardcore death takes the class's Siege record with the hero (HOR-8243; the owner, 18 Nov: "clear it"): The Infernal
// Siege's unlock and its best run go as her bank and gear do (meta.ts buryHero), another class's stay. The board's rows
// are the server's runs, not the save, and stay (online/test/runs.test.ts plays the death online).
import { describe, expect, test } from 'vitest';
import { buryHero, loadSave, type Save } from '../src/game/meta.ts';

describe("a Hardcore burial and the class's Siege record (HOR-8243)", () => {
  test("takes her class's record, The Infernal Siege's unlock and its best, and leaves another class's", () => {
    const save = loadSave('sorceress') as Save;
    save.siege = { sorceress: { infernal: true, best: { tier: 64, time: 1934.5, kills: 2210 } }, barbarian: { infernal: true } };
    buryHero(save, 'sorceress');
    expect(save.siege).toEqual({ barbarian: { infernal: true } });
    buryHero(save, 'barbarian');
    expect(save.siege).toBeUndefined();
  });
});
