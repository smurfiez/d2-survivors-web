// The camp's waypoint as the way into a run (HOR-1131, src/game/waypointStarts.ts): every start the campfire offers,
// each under the act it starts in, as D2's waypoint lists its waypoints.
import { describe, expect, test } from 'vitest';
import { tabOpen, waypointStarts, type WaypointInput } from '../src/game/waypointStarts.ts';

const base: WaypointInput = { name: 'Sorceress', saved: null, open: ['normal'], kept: () => null, terror: null };
const labels = (input: WaypointInput, act = 0) => waypointStarts(input).tabs[act].rows.map((r) => `${r.label}${r.open ? '' : ' (shut)'}`);

describe('the waypoint’s starts', () => {
  test('a new class: Normal under Act I, the harder difficulties shut, the other acts dark', () => {
    const view = waypointStarts(base);
    expect(labels(base)).toEqual(['Normal', 'Nightmare (shut)', 'Hell (shut)']);
    expect(view.tabs.map(tabOpen)).toEqual([true, false, false, false, false]);
    expect(view.first).toBe(0);
    expect(view.replaces).toBe(false);
    expect(view.tabs[0].rows[0].start).toEqual({ kind: 'new', difficulty: 'normal' });
  });

  test('a shut row says what opens it, as after a start over (HOR-2393), in Korean too', async () => {
    const [, nightmare, hell] = waypointStarts(base).tabs[0].rows;
    expect(nightmare.line).toEqual({ text: "Beat Normal's Baal to open", color: 'grey' });
    expect(hell.line).toEqual({ text: "Beat Nightmare's Baal to open", color: 'grey' });
    // Open, it says who starts it, as ever.
    expect(waypointStarts({ ...base, open: ['normal', 'nightmare'] }).tabs[0].rows[1].line).toEqual({ text: 'A new hero at level 1', color: 'white' });
    const ko = (await import('../src/game/lang/ko.json')).default as Record<string, string>;
    const { Translator } = await import('../src/game/lang/translate.ts');
    const korean = new Translator([ko]);
    expect(korean.translate("Beat Normal's Baal to open")).toBe('보통 난이도의 바알을 처치하면 열립니다');
    expect(korean.translate("Beat Nightmare's Baal to open")).toBe('악몽 난이도의 바알을 처치하면 열립니다');
  });

  test('Nightmare and Hell say who starts them, as the campfire’s popup does (HOR-465, HOR-532)', () => {
    const view = waypointStarts({ ...base, open: ['normal', 'nightmare', 'hell'], kept: (d) => (d === 'nightmare' ? 48 : null) });
    const [normal, nightmare, hell] = view.tabs[0].rows;
    expect(normal.line).toBeNull();
    expect(nightmare.line).toEqual({ text: 'Your level-48 Sorceress', color: 'gold' });
    expect(hell.line).toEqual({ text: 'A new hero at level 1', color: 'white' });
  });

  test('a saved run’s CONTINUE is under the act it was saved at, and the panel opens there (HOR-314)', () => {
    const input = { ...base, saved: { act: 2, difficulty: 'Nightmare', level: 31 } };
    const view = waypointStarts(input);
    expect(view.first).toBe(2);
    expect(view.replaces).toBe(true);
    expect(view.tabs[2].rows).toEqual([{ start: { kind: 'continue' }, label: 'Continue', line: { text: 'Nightmare, level 31', color: 'gold' }, hover: [], open: true }]);
    expect(view.tabs.map(tabOpen)).toEqual([true, false, true, false, false]);
  });

  test('the Terror tiers’ offers each under their act, the Moo Moo Farm under Act I (HOR-558, HOR-551)', () => {
    const terror = {
      tier: 7,
      hover: ['Terror tier 7: monster level 92'],
      offers: [
        { act: 1, cow: false, affixes: 'Extra Strong · Fire Enchanted' },
        { act: 4, cow: false, affixes: 'Cursed' },
        { act: 0, cow: true, affixes: '' },
      ],
    };
    const view = waypointStarts({ ...base, open: ['normal', 'nightmare', 'hell'], terror });
    expect(labels({ ...base, open: ['normal', 'nightmare', 'hell'], terror })).toEqual(['Normal', 'Nightmare', 'Hell', 'The Secret Cow Level']);
    expect(view.tabs[1].rows[0]).toMatchObject({ start: { kind: 'terror', offer: 0 }, label: 'Terror 7', line: { text: 'Extra Strong · Fire Enchanted', color: 'blue' } });
    expect(view.tabs[4].rows[0].start).toEqual({ kind: 'terror', offer: 1 });
    expect(view.tabs[0].rows[3]).toMatchObject({ start: { kind: 'terror', offer: 2 }, line: null, hover: ['Terror tier 7: monster level 92'] });
    expect(view.tabs.map(tabOpen)).toEqual([true, true, false, false, true]);
    // With no saved run (or back from a tier) it opens on the first act with an offer: here the farm's, Act I.
    expect(view.first).toBe(0);
    expect(waypointStarts({ ...base, terror: { ...terror, offers: terror.offers.slice(0, 2) }, focus: 'terror' }).first).toBe(1);
  });

  // HOR-6026: back in camp after Hell's Baal, the panel opened on Act I, where the tiers often have no row (the offers
  // roll 3 of the 5 acts), and a player found no Terror run at all. With no saved run, it opens on the first act with one.
  test('after Hell’s Baal, with no saved run, the panel opens on the first act with a Terror offer, its notice naming the waypoint (HOR-6026)', async () => {
    const terror = { tier: 1, hover: [], offers: [{ act: 2, cow: false, affixes: '' }, { act: 3, cow: false, affixes: '' }, { act: 4, cow: false, affixes: '' }] };
    const hell = { ...base, open: ['normal', 'nightmare', 'hell'] as const, terror };
    expect(waypointStarts(hell).first).toBe(2);
    // A saved run still opens on its own act, as ever (HOR-314).
    expect(waypointStarts({ ...hell, saved: { act: 1, difficulty: 'Hell', level: 80 } }).first).toBe(1);
    const { terrorOpenNote } = await import('../src/game/waypointStarts.ts');
    const note = terrorOpenNote('Amazon', 85);
    expect(note.text).not.toMatch(/campfire/i);
    expect(note.text).toMatch(/waypoint/);
    const ko = (await import('../src/game/lang/ko.json')).default as Record<string, string>;
    const { Translator } = await import('../src/game/lang/translate.ts');
    expect(new Translator([ko]).translate(note.text)).not.toBe(note.text);
  });
});

// HOR-2243 (HOR-2240's one rule): ending a saved run by another row asks a second click that says what it costs: a tier
// run's end is a tier death. HOR-2607: a tier run's hero is banked as it stands, as two players lost ten levels going
// back to Hell. HOR-7682 (the owner, 11 Nov): only a tier run's; a Normal to Hell run's end sends her back to her bank's
// level, as a death there does, or on a first climb, with no Baal yet to bank her at, to 1.
describe("another row's second click says what ending the saved run costs (HOR-2243, HOR-2607, HOR-7682)", () => {
  test('a tier run: counts as a death; a Normal to Hell run above her bank: back to its level; a first climb: back to 1', async () => {
    const { endsRunLine, ENDS_SAVED_RUN } = await import('../src/game/waypointPanel.ts');
    const tier = waypointStarts({ ...base, saved: { act: 1, difficulty: 'Terror 7', level: 96, tier: true } });
    expect(tier.cost).toEqual({ tier: true });
    expect(endsRunLine(tier.cost)).toBe('This counts as a death. Click again');
    const nightmare = waypointStarts({ ...base, saved: { act: 3, difficulty: 'Nightmare', level: 80, back: 66 } });
    expect(nightmare.cost).toEqual({ backTo: 66 });
    expect(nightmare.replaces).toBe(true);
    expect(endsRunLine(nightmare.cost)).toBe('Your hero goes back to level 66. Click again');
    const level = waypointStarts({ ...base, saved: { act: 2, difficulty: 'Nightmare', level: 66, back: null } });
    expect(level.cost).toBeNull();
    expect(endsRunLine(level.cost)).toBe(ENDS_SAVED_RUN);
    expect(ENDS_SAVED_RUN).toBe('This ends your saved run. Click again');
    const fresh = waypointStarts({ ...base, saved: { act: 1, difficulty: 'Normal', level: 30, back: 1 } });
    expect(endsRunLine(fresh.cost)).toBe('Your hero goes back to level 1. Click again');
    expect(waypointStarts(base).cost).toBeNull();
    // HOR-8176 (the owner's 17 Nov): a saved Uber Tristram or Pandemonium run says its organs or keys go with it.
    const uber = waypointStarts({ ...base, saved: { act: 3, difficulty: 'Terror 100', level: 99, tier: true, spent: 'organs' } });
    expect(uber.cost).toEqual({ tier: true, spent: 'organs' });
    expect(endsRunLine(uber.cost)).toBe('This ends your Uber Tristram run: its organs are lost. Click again');
    const pandemonium = waypointStarts({ ...base, saved: { act: 0, difficulty: 'Terror 60', level: 99, tier: true, spent: 'keys' } });
    expect(endsRunLine(pandemonium.cost)).toBe('This ends your Pandemonium run: its keys are lost. Click again');
  });

  test('the panel says it in red on the armed row, and Game gives it the run and where its end leaves her', async () => {
    const { readFileSync } = await import('node:fs');
    expect(readFileSync('src/game/waypointPanel.ts', 'utf8')).toContain("const line = armed ? { text: endsRunLine(view.cost), color: 'red' as const } : row.line;");
    const game = readFileSync('src/game/Game.ts', 'utf8');
    expect(game).toContain('tier: run.run.terror !== undefined, back: runEndBack(run, hero), ...savedSpent(run, record) },');
    // HOR-8176: and whether its taken offer holds organs or keys.
    expect(game).toContain("if (record.offers.some((o) => o.finale)) return { spent: 'organs' };");
    expect(game).toContain('const hero = standingBank(save, cls);');
  });

  test('in Korean', async () => {
    const { Translator } = await import('../src/game/lang/translate.ts');
    const ko = (await import('../src/game/lang/ko.json')).default as Record<string, string>;
    const korean = new Translator([ko]);
    expect(korean.translate('This counts as a death. Click again')).toBe('죽음으로 처리됩니다. 한 번 더 클릭하세요');
    expect(korean.translate('This ends your Uber Tristram run: its organs are lost. Tap again')).toBe('우버 트리스트럼 진행이 끝나고 장기를 잃습니다. 한 번 더 탭하세요');
    expect(korean.translate('Your hero goes back to level 1. Click again')).toBe('영웅이 레벨 1로 돌아갑니다. 한 번 더 클릭하세요');
    expect(korean.translate('Your hero goes back to level 1. Tap again')).toBe('영웅이 레벨 1로 돌아갑니다. 한 번 더 탭하세요');
    expect(korean.translate('This ends your saved run. Click again')).toBe('저장된 진행이 끝납니다. 한 번 더 클릭하세요');
  });
});

describe("The Siege's rows say the progress toward The Infernal Siege and whose best they show (HOR-8740)", () => {
  const rows = (siege: WaypointInput['siege']) =>
    waypointStarts({ name: 'Sorceress', saved: null, open: ['normal', 'nightmare', 'hell'], kept: () => 90, terror: null, siege }).tabs.flatMap((t) => t.rows);
  const infernal = (siege: WaypointInput['siege']) => rows(siege).find((r) => r.start.kind === 'siege' && r.start.infernal)!;

  test('closed, the Infernal row says the hero\'s best tier toward 300, and its hover what it is', () => {
    const closed = infernal({ level: 95, best: null, infernal: false, tierBest: 187 });
    expect(closed.line).toEqual({ text: 'Clear Terror 300 to open · best Terror 187', color: 'grey' });
    expect(closed.hover).toEqual(['The Siege from Terror 300, harder at every minute', 'Better items and more keys', 'Clear Terror 300 to open']);
    expect(infernal({ level: 95, best: null, infernal: false }).line?.text).toBe('Clear Terror 300 to open');
    expect(infernal({ level: 95, best: null, infernal: true, tierBest: 320 }).line?.text).toBe('Your level-95 Sorceress · Terror 300');
  });

  test("The Siege's hover names what a run holds", () => {
    const siege = rows({ level: 95, best: null, infernal: true }).find((r) => r.start.kind === 'siege' && !r.start.infernal)!;
    expect(siege.hover).toContain('Each act boss opens three ways on, and a stash chest in Softcore');
    expect(siege.hover).toContain('Kills fill a bar of boons for the run');
    // What ends a run (HOR-9026: players took the gate's fall for a bug or a server kick).
    expect(siege.hover).toContain('If monsters fill the field for a minute, the gate falls and the run ends');
  });
});
