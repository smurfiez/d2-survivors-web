// The Secret Cow Level's way in (HOR-215, HOR-375, HOR-376): D2's, as far as a survivors run has it.
//
// In D2 a character who has slain Baal on a difficulty puts Wirt's Leg (left on Wirt's body in Tristram) and a Tome of
// Town Portal in the Horadric Cube and transmutes them (cubemain.txt: "1 Wirt's leg + 1 town portal book -> portal to
// cow lvl"), and a red portal to the Moo Moo Farm opens in the Rogue Encampment: an Act I thing, with the leg from Act
// I's Tristram. Here, with no town and no cube:
// - Where Griswold, Act I's Tristram, falls (Griswold below), a hero who carries no Wirt's Leg finds one, an item for her
//   inventory (items.ts wirtsLeg). It stays with her between runs, in the inventory or the stash, like any item.
// - A hero who carries the leg when he falls finds the red portal there instead: the transmute, without the cube. The
//   leg is used up (useLeg) as she walks in, not as it opens (HOR-5909): the portal closes with Act I's boss, where D2's
//   stands in town for the game, so one left unused costs nothing. Walking in takes her to the Moo Moo Farm (acts/cows.ts); its own portal brings her
//   back to Act I where she left it, and the run goes on (Game.travel, stage.ts enterFarm and leaveFarm).
// - The farm's monsters are D2's farm level on the difficulty in a run continued past Baal; in any other run (a leg
//   carried into a fresh one) they're the level of the area she left, so the farm can always be played (cows.ts
//   farmLevel).
// - The Cow King's quest rule (slaying him shuts the portal for good on that difficulty) is left out: here the skills
//   cast on their own, so a player couldn't spare him, and each portal costs a leg anyway.
//
// Past Hell the leg opens The Siege's cow portal (siege/siege.ts rollDoors). It no longer turns a Terror offer into the
// Moo Moo Farm: the farm left the Pit's offers for The Siege (HOR-8155), and only a farm offer a save still holds is
// shown and taken here.
import type { ClassName } from './classes/kit.ts';
import { lift, STASH_TABS } from './itemGrid.ts';
import { isWirtsLeg, wirtsLeg } from './items.ts';
import { stashTab, type Save } from './meta.ts';
import { layItem } from './pickups.ts';
import { plainTier } from './pit.ts';
import { finaleOf, finaleOffer, keySet, organSet, spendKeys, spendOrgans, uberLevelFor, uberOf, uberOffer } from './pandemonium.ts';
import { beginTier, farmOffer, TERROR_OFFERS, terrorOf, type TerrorOffer, type TerrorRecord } from './terror.ts';
import type { Enemy, World } from './types.ts';

/**
 * The farm's music: levels.txt Moo Moo Farm SoundEnv 34 is SoundEnviron.txt's DIABLO_LAIR, whose Song (4660,
 * sounds.txt music_diablo, act4\diablo.wav) is the Chaos Sanctuary's; its ambience comes by the area's name (areas.ts).
 */
export const COW_MUSIC = 'diablo';

/** Whether `cls` carries Wirt's Leg: it's in the hero's inventory (HOR-376), not the stash. */
export const carriesLeg = (save: Save, cls: ClassName) => !!save.inventoryByClass[cls]?.some(isWirtsLeg);

/**
 * Whether `cls` has Wirt's Leg anywhere she can reach it: carried, in her personal tab or a shared one (HOR-1271). One
 * left in the stash is still hers, so Griswold leaves no second one to pile up beside it.
 */
export const ownsLeg = (save: Save, cls: ClassName) => carriesLeg(save, cls) || STASH_TABS.some((tab) => stashTab(save, cls, tab).some(isWirtsLeg));

/**
 * What the hero finds where Griswold falls: the cow portal for a carried leg, else the leg, unless she has one: in the
 * stash, or lying on the run's `floor` (HOR-6314), where an item put down in a run falls (dropGuard.ts heldDrop). He
 * dropped a second beside it, so picking both up gave her two legs, two cow portals for one.
 *
 * Nothing in a Terror tier (HOR-8623, pit.ts plainTier, whatever the Pit's switch): a tier of Act I runs its events on its wave clock, so Griswold came,
 * and his portal took the tier into the farm, where the tier's `terror` made it the old Cow tier and the Cow King's fall
 * cleared the tier without Andariel, the leg spent. D2's leg is Tristram's in the campaign alone, so a tier drops none
 * either. The farm is The Siege's now (its red doors, HOR-8155).
 */
export function griswoldFind(save: Save, cls: ClassName, floor?: (Pick<World, 'pickups'> & Partial<Pick<World, 'terror' | 'training' | 'craft' | 'siege'>>) | null): 'portal' | 'leg' | 'nothing' {
  if (floor && plainTier(floor)) return 'nothing';
  if (carriesLeg(save, cls)) return 'portal';
  const lying = !!floor?.pickups.some((p) => !p.dead && !!p.item && isWirtsLeg(p.item));
  return lying || ownsLeg(save, cls) ? 'nothing' : 'leg';
}

/** The leg goes into the portal as she walks in (HOR-375, HOR-5909): out of `cls`'s inventory. False if the hero carries none. */
export function useLeg(save: Save, cls: ClassName): boolean {
  const bag = save.inventoryByClass[cls] ?? [];
  const leg = bag.find(isWirtsLeg);
  return !!leg && lift(bag, leg);
}

/** The row a key set's Pandemonium level is taken by (HOR-8160): past the three offers, never one of them. */
export const UBER_ROW = TERROR_OFFERS;
/** The row an organ set's Uber Tristram is taken by (HOR-8160). */
export const FINALE_ROW = TERROR_OFFERS + 1;

/** A row of the Terror offers as shown: the row takeOffer takes it by, and the offer it starts. */
export interface ShownOffer {
  row: number;
  offer: TerrorOffer;
}

/**
 * `cls`'s offers as the waypoint and the campfire's TERROR panel show them: the three offers (a Moo Moo Farm a save
 * still holds among them, farmOffer, HOR-8155), then a row for a key set's Pandemonium level (HOR-6176, UBER_ROW) and
 * one for an organ set's Uber Tristram (HOR-6185, FINALE_ROW), beside the offers, never in one's place (HOR-8160, the
 * owner's option c: a set took the first offer, Act I's most often, so a hero holding one never saw Act I). A level or
 * Uber Tristram already taken (under way, its set spent) is its own row, by the offer it plays in. As takeOffer takes
 * them.
 */
export function offersShown(save: Save, _cls: ClassName, record: TerrorRecord): ShownOffer[] {
  const farm = farmOffer(record);
  const rows = record.offers.map((offer, row): ShownOffer => ({ row, offer }));
  const acts = rows.filter(({ offer }) => !offer.uber && !offer.finale);
  const uber = uberOffer(record, save, farm);
  const finale = finaleOffer(record, save, farm, uber);
  const keys = keySet(save);
  const extra = (taken: ShownOffer | undefined, slot: number, made: (offer: TerrorOffer) => TerrorOffer, row: number): ShownOffer[] =>
    taken ? [taken] : slot >= 0 ? [{ row, offer: made(record.offers[slot]) }] : [];
  return [
    ...acts,
    ...extra(rows.find(({ offer }) => offer.uber), uber, (offer) => uberOf(offer, uberLevelFor(save, keys!)), UBER_ROW),
    ...extra(rows.find(({ offer }) => offer.finale), finale, (offer) => finaleOf(offer), FINALE_ROW),
  ];
}

/**
 * Takes `cls`'s Terror row `index` (Game.startTerror; offersShown's rows): the record notes the offer as played
 * (terror.ts beginTier). A Moo Moo Farm a save still holds (farmOffer) is taken as any offer; Wirt's Leg turns none into
 * it and is never used up here (HOR-8155: it opens The Siege's cow portal). A key set's Pandemonium
 * level (UBER_ROW, HOR-6176) and an organ set's Uber Tristram (FINALE_ROW, HOR-6185) play in an offer's place in the
 * record (pandemonium.ts uberOffer, finaleOffer: three offers, as the build before reads them), and their set is spent
 * only as that run begins, the offer keeping its ids for the ledger. One already taken is taken again by its row or by
 * its offer's. An offer's own row is always that offer (HOR-8160). Returns the offer, or null with none there.
 */
export function takeOffer(save: Save, cls: ClassName, index: number, random?: () => number): TerrorOffer | null {
  const record = terrorOf(save, cls);
  if (!record) return null;
  const farm = farmOffer(record);
  if (index === UBER_ROW || index === FINALE_ROW) {
    const level = index === UBER_ROW;
    const taken = record.offers.findIndex((offer) => (level ? offer.uber : offer.finale));
    if (taken >= 0) return beginTier(save, cls, taken, random);
    const uber = uberOffer(record, save, farm);
    const slot = level ? uber : finaleOffer(record, save, farm, uber);
    const keys = level ? keySet(save) : null;
    const organs = level ? null : organSet(save);
    const clicked = record.offers[slot];
    if (!clicked || !(keys || organs)) return null;
    record.offers[slot] = keys ? uberOf(clicked, uberLevelFor(save, keys), keys) : finaleOf(clicked, organs!);
    actsApart(record.offers, slot, clicked.act);
    const offer = beginTier(save, cls, slot, random);
    if (keys && offer?.uber) spendKeys(save, keys, offer.uber);
    if (organs && offer?.finale) spendOrgans(save, organs);
    return offer;
  }
  if (!record.offers[index]) return null;
  return beginTier(save, cls, index, random);
}

/**
 * The row a run started on a build before HOR-8160 took by offer `offer` (its act header's `online.offer`, with no
 * `rows`): a key set's Pandemonium level (UBER_ROW) or an organ set's Uber Tristram (FINALE_ROW) where that build turned
 * the offer into one (the first offer that wasn't the farm's for the keys, the next for the organs), else the offer's
 * own. Taken on the start save, the row plays what that build played, in the same offer's place (uberOffer,
 * finaleOffer), so its replay and the server's rules (serverRules.ts uberRun) still take it as it was.
 */
export function legacyRow(save: Save, cls: ClassName, offer: number): number {
  const record = terrorOf(save, cls);
  const clicked = record?.offers[offer];
  if (!record || !clicked || offer >= TERROR_OFFERS || clicked.uber || clicked.finale) return offer;
  const offers = record.offers;
  // That build's farm: a rolled one, else the last for a hero carrying Wirt's Leg, which turned it (before HOR-8155).
  const rolled = farmOffer(record);
  const farm = rolled >= 0 ? rolled : carriesLeg(save, cls) ? offers.length - 1 : -1;
  const taken = offers.findIndex((o) => o.uber);
  const uber = taken >= 0 ? taken : keySet(save) ? offers.findIndex((o, i) => i !== farm && !o.cow) : -1;
  if (offer === uber) return UBER_ROW;
  const finale = offers.some((o) => o.finale) ? -1 : organSet(save) ? offers.findIndex((o, i) => i !== farm && i !== uber && !o.cow && !o.uber) : -1;
  return offer === finale ? FINALE_ROW : offer;
}

/**
 * A Pandemonium level or Uber Tristram taken in offer `index`'s place runs in its uber's act (pandemonium.ts uberOf,
 * finaleOf), which may be another offer's: that one takes the act `index` held (`was`), so the record's acts stay each
 * their own. A build from before the ubers (20261103.2) refuses a record whose acts repeat and drops that hero's whole
 * Terror record, so a save with a level under way, opened there after a rollback, kept it (HOR-2136's release review).
 * The farm and another uber keep theirs: their acts are their own (terror.ts readTerrorRecord).
 */
function actsApart(offers: TerrorOffer[], index: number, was: number) {
  const act = offers[index].act;
  if (act === was) return;
  offers.forEach((offer, i) => {
    if (i !== index && !offer.cow && !offer.uber && !offer.finale && offer.act === act) offers[i] = { ...offer, act: was };
  });
}

/**
 * Where Griswold falls (HOR-215, HOR-375): `found` says what the hero finds there, the cow portal (for the leg she
 * carries) or the leg itself, which drops as D2's items do (weapons.txt leg: flpleg, item_staff) for her to pick up.
 * Once an Act I.
 */
export class Griswold {
  private griswold: Enemy | null = null;
  private done = false;
  private readonly found: () => 'portal' | 'leg' | 'nothing';
  private readonly portal: (x: number, y: number) => void;

  constructor(found: () => 'portal' | 'leg' | 'nothing', portal: (x: number, y: number) => void) {
    this.found = found;
    this.portal = portal;
  }

  update(world: World) {
    if (this.done) return;
    // Griswold is the super unique the Director spawned last while he's coming (world.boss).
    if (world.boss?.kind === 'griswold' && world.boss !== this.griswold) this.griswold = world.boss;
    const g = this.griswold;
    // Slain, not backed off out of sight (that leaves him alive: no body, no leg).
    if (!g?.dead) return;
    this.griswold = null;
    if (g.life > 0) return;
    this.done = true;
    const found = this.found();
    if (found === 'portal') this.portal(g.x, g.y);
    else if (found === 'leg') layItem(world, wirtsLeg(), g.x + 18, g.y + 6);
  }
}
