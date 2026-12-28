// HOR-8625: two seams of Tools of the Trade's (HOR-8111) with the rest of the save. Its start plays as a tier run
// ('terror'), and startClass charged a saved tier run's end only for a waypoint start, CONTINUE onward or The Siege: a
// saved Pit tier a craft's start ended was dropped free (terror.ts settleTiers cleared it). And a Hardcore burial left
// the class's craft record, so the next hero of the class collected the buried one's crafted item.
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { buryHero, loadSave, type Save } from '../src/game/meta.ts';
import { diffSave, writeFault } from '../src/game/online/runPatch.ts';

const game = new TextDecoder().decode(readFileSync('src/game/Game.ts'));

describe("a craft's start ends a saved tier run as The Siege's does (HOR-8625)", () => {
  test('startClass charges a tier death for a craft start, mode terror with the craft set, as for The Siege', () => {
    const start = game.slice(game.indexOf('private async startClass('));
    const charge = start.slice(0, start.indexOf('tierLost(this.save, kit.id, this.startRandom())'));
    const line = charge.slice(charge.lastIndexOf('\n'));
    expect(line).toMatch(/mode === 'siege'/);
    expect(line).toMatch(/\(mode === 'terror' && this\.crafting\)/);
    // And startCraft sets the craft before it starts the class, so the charge sees it.
    const craft = game.slice(game.indexOf('private startCraft('), game.indexOf('private updateCraft('));
    expect(craft.indexOf('this.crafting = true')).toBeLessThan(craft.indexOf('this.startClass('));
  });
});

describe("a Hardcore burial takes the class's craft (HOR-8625)", () => {
  test("the hero's class's record goes, another class's stays, and the burial's batch may take it out", () => {
    const save = loadSave('sorceress') as Save;
    save.crafts = { sorceress: { seed: 7, magicFind: 100, steps: [{ kind: 'pick', card: 0 }, { kind: 'leave' }] }, barbarian: { seed: 9, magicFind: 0, steps: [] } };
    const before = structuredClone(save);
    buryHero(save, 'sorceress');
    expect(save.crafts).toEqual({ barbarian: { seed: 9, magicFind: 0, steps: [] } });
    // Online the death's batch carries the burial (hardcoreDeath.ts): its taking the craft out is a run's to write.
    expect(writeFault(before, save, diffSave(before, save, 'sorceress'), 'sorceress')).toBeNull();
    buryHero(save, 'barbarian');
    expect(save.crafts).toBeUndefined();
  });
});
