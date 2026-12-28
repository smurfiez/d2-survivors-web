// HOR-6485 (the owner, 4 Nov: "a player at tz25 does it at 25, a player at tz200 does it at tz100"): a Pandemonium
// level's or Uber Tristram's offer plays at the tier open, Terror 100 at the most (terror.ts UBER_TIER_CAP, runTier).
// The record keeps the offer at the open tier, so a stored save and a rollback read it as before; the run alone takes
// the cap. Its clear opens no tier, and its death costs the tier open, as any offer's does.
import { describe, expect, test } from 'vitest';
import '../src/game/skills.ts';
import type { ClassName } from '../src/game/classes/index.ts';
import { takeOffer, UBER_ROW } from '../src/game/cowLevel.ts';
import { deathCost } from '../src/game/deathScreen.ts';
import { openedLine, tierClearBanner } from '../src/game/endLines.ts';
import ko from '../src/game/lang/ko.json';
import { Translator } from '../src/game/lang/translate.ts';
import { bankHero, loadSave, type Save } from '../src/game/meta.ts';
import { pandemoniumItem, takePandemonium, UBER_COST } from '../src/game/pandemonium.ts';
import { freshTierHero, openTerror, readTerrorRecord, rollOffers, runTier, terrorOf, tierStart, UBER_TIER_CAP } from '../src/game/terror.ts';
import { waypointStarts } from '../src/game/waypointStarts.ts';
import { winAtFall } from '../src/game/win.ts';
import { seedRandom } from './random.ts';

const CLS: ClassName = 'sorceress';

/** A save with `cls`'s Terror 199 cleared and 200 open, its offers with no farm, and a key set held. */
function deepSave(open = 200): Save {
  for (let seed = 0; ; seed++) {
    seedRandom(seed);
    const save = loadSave(CLS);
    delete save.pandemonium;
    delete save.pandemoniumDone;
    bankHero(save, freshTierHero(CLS));
    openTerror(save, CLS);
    const record = terrorOf(save, CLS)!;
    Object.assign(record, { open, best: open - 1, cleared: open - 1, offers: rollOffers(open) });
    if (record.offers.some((o) => o.cow)) continue;
    for (const code of ['pk1', 'pk2', 'pk3'] as const) takePandemonium(save, pandemoniumItem(code, `${code}key0x00mhj2k0`));
    return save;
  }
}

describe('the tier an uber plays at', () => {
  test('is the offer’s, Terror 100 at the most; a plain offer’s is its own', () => {
    expect(UBER_TIER_CAP).toBe(100);
    expect(runTier({ tier: 200, uber: 'matron' })).toBe(100);
    expect(runTier({ tier: 200, finale: true })).toBe(100);
    expect(runTier({ tier: 25, uber: 'sands' })).toBe(25);
    expect(runTier({ tier: 100, finale: true })).toBe(100);
    expect(runTier({ tier: 200 })).toBe(200);
  });

  test('a key set’s offer at Terror 200 starts its run at 100, the record keeping it at 200', () => {
    const save = deepSave();
    // The set's own row beside the three offers (HOR-8160).
    const offer = takeOffer(save, CLS, UBER_ROW)!;
    expect(offer.uber).toBeDefined();
    expect(offer.tier).toBe(200);
    // A stored save reads it as before: every offer at the open tier.
    expect(readTerrorRecord(JSON.parse(JSON.stringify(terrorOf(save, CLS))), true)).not.toBeNull();
    const run = tierStart(freshTierHero(CLS), offer, 0);
    expect(run.run.terror).toBe(100);
    // A plain offer beside it, and one at Terror 25, play at their own tier.
    expect(tierStart(freshTierHero(CLS), { tier: 200, act: 0, affixes: [] }, 0).run.terror).toBe(200);
    expect(tierStart(freshTierHero(CLS), { tier: 25, act: 0, affixes: [], uber: 'matron' }, 0).run.terror).toBe(25);
  });
});

describe('its run’s end', () => {
  test('a clear at 100 opens no tier and moves no best: Terror 200 stays open', () => {
    const save = deepSave();
    takeOffer(save, CLS, UBER_ROW);
    const won = winAtFall(save, { cls: CLS, difficulty: 'hell', time: 600, continuedAt: 0, tier: 100, tierTime: 150, counts: true, snapshot: () => freshTierHero(CLS) });
    expect(won).toMatchObject({ kind: 'tier', tier: 100, open: 200, best: 199, below: true });
    expect(terrorOf(save, CLS)).toMatchObject({ open: 200, best: 199 });
    expect(terrorOf(save, CLS)!.playing).toBeUndefined();
    expect(openedLine({ tier: 100, open: 200, below: true })).toBe('Terror 200 stays open.');
    expect(tierClearBanner({ tier: 100, open: 200, below: true, time: 150 })).toBe('Cleared in 2:30 · Terror 200 stays open.');
  });

  test('a death costs the tier open, as any offer’s', () => {
    expect(deathCost('Sorceress', 95, { tier: 100, open: 199, from: 200 })).toBe("Lost: Terror 200 and 10% of a level's experience. Terror 199 is open.");
    expect(deathCost('Sorceress', 95, { tier: 7, open: 6, from: 7 })).toBe("Lost: Terror 7 and 10% of a level's experience. Terror 6 is open.");
  });

  test('its lines read in Korean', () => {
    const korean = new Translator([ko as Record<string, string>]);
    expect(korean.translate('Terror 200 stays open.')).toBe('공포 영역 200은 계속 열려 있습니다.');
  });
});

test('the waypoint names the tier it plays at, with that tier’s hover box', () => {
  const view = waypointStarts({
    name: 'Sorceress',
    saved: null,
    open: [],
    kept: () => null,
    terror: {
      tier: 200,
      hover: ['Terror tier 200: monster level 285'],
      offers: [
        { act: 0, cow: false, uber: "Matron's Den", affixes: '', tier: 100, hover: ['Terror tier 100: monster level 185'] },
        { act: 3, cow: false, affixes: '' },
        { act: 4, cow: false, affixes: '' },
      ],
    },
  });
  const row = view.tabs[0].rows.find((r) => r.start.kind === 'terror')!;
  expect(row.label).toBe("Matron's Den · Terror 100");
  expect(row.hover).toEqual(['Terror tier 100: monster level 185', UBER_COST]);
  expect(view.tabs[3].rows.find((r) => r.start.kind === 'terror')!.label).toBe('Terror 200');
});
