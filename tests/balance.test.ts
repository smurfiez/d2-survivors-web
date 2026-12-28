// The balance harness (HOR-193): its builds' plans name real cards, its picker takes them as a D2 player plans a build
// (and rerolls, skips and banishes sensibly), and its report sums runs and flags the classes outside the median band.
import { describe, expect, test, vi } from 'vitest';
// Every class's builds, the Warlock's too (HOR-4429): his kit loads with D2S_WARLOCK, as a D2R install's page has it.
vi.hoisted(() => void (process.env.D2S_WARLOCK = '1'));
// skills.ts first, as the game loads it: the class modules wait on it.
import { SKILLS } from '../src/game/skills.ts';
import { kitFor, type SkillId } from '../src/game/classes/index.ts';
import { SHARED_PASSIVE_IDS } from '../src/game/classes/kit.ts';
import { BUILDS } from '../tools/harness/builds.ts';
import { decide, type Holding, type Offer, type Plan } from '../tools/harness/picker.ts';
import { describeChoice, newBuild, requiredLevel, rollChoices } from '../src/game/upgrades.ts';
import { seedRandom } from './random.ts';
import { flagOutliers, groupRuns, median, renderMarkdown, summarizeActs, summarizeRun, type ProbeAct, type RunRecord } from '../tools/harness/summary.ts';

describe('builds', () => {
  test('every class has iconic builds and a smart one, each wanting cards its class can be offered', () => {
    for (const [cls, builds] of Object.entries(BUILDS)) {
      const kit = kitFor(cls)!;
      expect(kit, cls).toBeTruthy();
      expect(builds.length).toBeGreaterThanOrEqual(3);
      expect(builds.at(-1)!.id).toBe('smart');
      for (const build of builds) {
        expect(new Set(build.prefer).size, `${cls} ${build.id} repeats a card`).toBe(build.prefer.length);
        for (const key of build.prefer) {
          const [type, id] = key.split(':');
          if (type === 'skill') {
            // Evolutions are never offered: a plan reaches them through their base skill.
            expect(id in kit.skills && !SKILLS[id as SkillId].evolved, `${cls} ${build.id}: ${key}`).toBe(true);
          } else {
            expect(type).toBe('passive');
            expect(id in kit.passives || (SHARED_PASSIVE_IDS as readonly string[]).includes(id), `${cls} ${build.id}: ${key}`).toBe(true);
          }
        }
      }
    }
  });

  test("every plan's first card is one the run's first card can offer, and the picker takes it there (HOR-420)", () => {
    seedRandom(420);
    for (const [cls, builds] of Object.entries(BUILDS)) {
      const kit = kitFor(cls)!;
      for (const build of builds) {
        expect(build.first?.length, `${cls} ${build.id}`).toBeGreaterThan(0);
        for (const key of build.first!) {
          const [type, id] = key.split(':');
          expect(type).toBe('skill');
          expect(requiredLevel(newBuild(kit), id as SkillId), `${cls} ${build.id}: ${key}`).toBe(1);
        }
        // Whichever of a tree's tier-1 skills the card shows, the plan takes one of its own.
        for (let i = 0; i < 40; i++) {
          const b = newBuild(kit);
          const offers = rollChoices(b, 3, 'first').map((c) => {
            const view = describeChoice(c, b);
            return { key: view.key, subtitle: view.subtitle, text: view.text };
          });
          const state = { held: [], skills: 0, skillSlots: 6, passiveSlots: 6, rerolls: 2, skips: 2, banishes: 2, level: 1 };
          // Its first choice, or a draw again for it while it has rerolls; with none, the next of its list.
          const decision = decide(build, offers, state);
          const top = offers.some((o) => o.key === build.first![0]);
          expect(decision.action, `${cls} ${build.id}`).toBe(top ? 'pick' : 'reroll');
          const last = decide(build, offers, { ...state, rerolls: 0 });
          expect(last.action).toBe('pick');
          if (last.action === 'pick') expect(build.first, `${cls} ${build.id}`).toContain(offers[last.index].key);
        }
      }
    }
    // A level-1 card (Hell's second first pick) is taken as it comes: a melee card on a kiting plan isn't banished.
    const ranged = { prefer: [], attributes: ['dexterity'], ranged: true };
    const second = [card('skill:jab', 'New skill 2/10', 'Thrusts at monsters in reach, 9 damage'), card('passive:criticalStrike', 'New passive 1/10', 'Double damage')];
    expect(decide(ranged, second, holding({ held: ['skill:fireArrow'], level: 2 })).action).toBe('banish');
    expect(decide(ranged, second, holding({ held: ['skill:fireArrow'], level: 1 }))).toEqual({ action: 'pick', index: 1 });
    // Once the build holds a skill (Hell's second first pick), the plan's first list no longer decides.
    const meteor = BUILDS.sorceress.find((b) => b.id === 'meteor')!;
    expect(decide(meteor, [card('skill:chargedBolt'), card('skill:iceBolt')], holding())).toEqual({ action: 'pick', index: 0 });
  });

  test("a plan's core skill comes with the catalyst that evolves it", () => {
    for (const [cls, builds] of Object.entries(BUILDS)) {
      for (const build of builds.filter((b) => b.id !== 'smart')) {
        const core = build.prefer[0].split(':')[1] as SkillId;
        const catalyst = SKILLS[core].evolution?.passive;
        if (catalyst) expect(build.prefer, `${cls} ${build.id}`).toContain(`passive:${catalyst}`);
      }
    }
  });

  test("a plan takes back only its class's skills that evolve (HOR-4794)", () => {
    for (const [cls, builds] of Object.entries(BUILDS)) {
      const kit = kitFor(cls)!;
      for (const build of builds) {
        for (const key of build.again ?? []) {
          const id = key.split(':')[1];
          expect(key.startsWith('skill:') && id in kit.skills && !!SKILLS[id as SkillId].evolution, `${cls} ${build.id}: ${key}`).toBe(true);
        }
      }
    }
  });
});

const BLIZZARD: Plan = { prefer: ['skill:iceBlast', 'passive:fcr', 'passive:replenish', 'skill:frostNova'], attributes: ['energy', 'vitality'] };
const SMART: Plan = { prefer: [], attributes: ['energy'] };
/** A card as the driver hands it over: a skill's `damage` the game's own (HOR-1145), its text only what the card says. */
const card = (key: string, subtitle = 'New skill', text = 'Deals 10 damage'): Offer => ({ key, subtitle, text, ...(key.startsWith('skill:') && { damage: dealsDamage(key) }) });
const dealsDamage = (key: string) => typeof SKILLS[key.slice('skill:'.length) as SkillId]?.damage === 'function';
const holding = (o: Partial<Holding> = {}): Holding => ({ held: ['skill:fireBolt'], skills: 1, skillSlots: 5, passiveSlots: 6, rerolls: 2, skips: 2, banishes: 2, ...o });

describe('the picker', () => {
  test("takes the plan's card, the earlier in the plan the likelier", () => {
    expect(decide(BLIZZARD, [card('skill:inferno'), card('passive:replenish', 'New passive'), card('skill:iceBlast')], holding())).toEqual({ action: 'pick', index: 2 });
    expect(decide(BLIZZARD, [card('skill:frostNova'), card('passive:fcr', 'New passive')], holding())).toEqual({ action: 'pick', index: 1 });
  });

  test("levels the plan's skills before its passives, which evolve their skill from their first level", () => {
    const held = holding({ held: ['skill:fireBolt', 'skill:iceBlast', 'passive:fcr'], skills: 2, passiveSlots: 5 });
    const offers = [card('passive:fcr', 'Level 2', 'Skills recharge faster'), card('skill:iceBlast', 'Level 3'), card('skill:fireBolt', 'Level 3')];
    expect(decide(BLIZZARD, offers, held)).toEqual({ action: 'pick', index: 1 });
    // A new card of the plan comes before a level of its passive too, and the passive's level before anything else.
    expect(decide(BLIZZARD, [offers[0], card('passive:replenish', 'New passive')], held)).toEqual({ action: 'pick', index: 1 });
    expect(decide(BLIZZARD, [offers[2], offers[0]], held)).toEqual({ action: 'pick', index: 1 });
  });

  test("a base back beside its evolution (HOR-1073) is off the plan: the plan's next card first, and no levels poured into it", () => {
    // Ice Blast evolved into Glacial Spike: the plan's Ice Blast is met, and the new Ice Blast is a card like any other.
    const evolved = holding({ held: ['skill:glacialSpike', 'skill:iceBlast', 'passive:fcr'], returned: ['skill:iceBlast'], skills: 1, passiveSlots: 5 });
    expect(decide(BLIZZARD, [card('skill:iceBlast'), card('passive:replenish', 'New passive')], evolved)).toEqual({ action: 'pick', index: 1 });
    const again = holding({ held: ['skill:glacialSpike', 'skill:iceBlast', 'passive:fcr'], relearned: ['skill:iceBlast'], skills: 2, passiveSlots: 5 });
    expect(decide(BLIZZARD, [card('skill:iceBlast', 'Level 2'), card('passive:fcr', 'Level 2', 'Skills recharge faster')], again)).toEqual({ action: 'pick', index: 1 });
  });

  test('a plan takes back the bases it names (HOR-4794): after its own new cards, before its passives, with a slot kept', () => {
    const plan: Plan = { ...BLIZZARD, again: ['skill:iceBlast'] };
    const fcr = card('passive:fcr', 'Level 2', 'Skills recharge faster');
    const evolved = holding({ held: ['skill:glacialSpike', 'skill:iceBlast', 'passive:fcr'], returned: ['skill:iceBlast'], skills: 1, passiveSlots: 5 });
    expect(decide(plan, [fcr, card('skill:iceBlast')], evolved)).toEqual({ action: 'pick', index: 1 });
    expect(decide(plan, [card('skill:iceBlast'), card('passive:replenish', 'New passive')], evolved)).toEqual({ action: 'pick', index: 1 });
    // Held again, its levels come before the passive's too.
    const again = holding({ held: ['skill:glacialSpike', 'skill:iceBlast', 'passive:fcr'], relearned: ['skill:iceBlast'], skills: 2, passiveSlots: 5 });
    expect(decide(plan, [fcr, card('skill:iceBlast', 'Level 2')], again)).toEqual({ action: 'pick', index: 1 });
    // Until it's back, its slot is kept: a new skill off the plan is banished, where the plan without it takes one.
    const full = holding({ held: ['skill:glacialSpike', 'skill:iceBlast', 'skill:frostNova', 'passive:fcr', 'passive:replenish'], returned: ['skill:iceBlast'], skills: 2, skillSlots: 1, passiveSlots: 4 });
    const offers = [card('skill:inferno'), card('gold:1', 'Gold', '+50 gold')];
    expect(decide(plan, offers, full)).toEqual({ action: 'banish', index: 0 });
    expect(decide(BLIZZARD, offers, full)).toEqual({ action: 'pick', index: 0 });
  });

  test('the smart pick takes a base back after its evolution only when nothing better is on offer (HOR-1145)', () => {
    // Fire Bolt evolved into Fire Ball, which evolved into Meteor; Fire Bolt is offered again as a new skill.
    const meteor = holding({ held: ['skill:meteor', 'skill:fireBall', 'skill:fireBolt', 'passive:warmth', 'passive:enchant'], returned: ['skill:fireBolt'], skills: 1, skillSlots: 5, passiveSlots: 4, rerolls: 0 });
    const back = card('skill:fireBolt', 'New skill 2/6', SKILLS.fireBolt.describe(1));
    const iceBolt = card('skill:iceBolt', 'New skill 2/6', SKILLS.iceBolt.describe(1));
    // A fresh base that can still evolve comes first, and so does anything else worth having: a new passive, a level of
    // a skill that deals none, an attribute.
    expect(SKILLS.iceBolt.evolution).toBeTruthy();
    expect(decide(SMART, [back, iceBolt], meteor)).toEqual({ action: 'pick', index: 1 });
    expect(decide(SMART, [back, card('passive:vitality', 'New passive 3/6', '+20 maximum life')], meteor)).toEqual({ action: 'pick', index: 1 });
    expect(decide(SMART, [back, card('attribute:energy', '+5 points', '+5% spell damage')], meteor)).toEqual({ action: 'pick', index: 1 });
    // It's a fine pick when nothing better is there: ahead of a potion or gold.
    expect(decide(SMART, [card('gold:1', 'Gold', '+50 gold'), back], meteor)).toEqual({ action: 'pick', index: 1 });
    // A hand of it and a passive's level is drawn again while rerolls last: it doesn't count as something that kills.
    const level = card('passive:warmth', 'Level 2', 'Skills recharge faster');
    expect(decide(SMART, [back, level], { ...meteor, rerolls: 2 })).toEqual({ action: 'reroll' });
    // Held again beside Meteor, its levels come after a level of a skill that deals no damage.
    const again = { ...meteor, held: [...meteor.held, 'skill:frozenArmor'], returned: [], relearned: ['skill:fireBolt'], skills: 3, skillSlots: 3 };
    expect(decide(SMART, [card('skill:fireBolt', 'Level 2', back.text), card('skill:frozenArmor', 'Level 2', SKILLS.frozenArmor.describe(2))], again)).toEqual({ action: 'pick', index: 1 });
    // With no free slot for it, it's banished as any slot-taker is.
    expect(decide(SMART, [back, level], { ...meteor, skillSlots: 0, banishes: 1 })).toEqual({ action: 'banish', index: 0 });
  });

  test("a damage skill is the game's word, not its card's: Shout deals none, Static Field and Corpse Explosion do (HOR-1145)", () => {
    // HOR-1099/1101 reworded Shout's card to "less physical damage", which the card-text test took for damage dealt;
    // HOR-5089 to its Defense, which makes "blows and arrows miss".
    const shout = card('skill:shout', 'Level 2', SKILLS.shout.describe(2));
    expect(shout.text).toMatch(/miss you more/);
    expect(shout.damage).toBe(false);
    const barb = holding({ held: ['skill:doubleSwing', 'skill:shout', 'passive:ironSkin'], skills: 2, passiveSlots: 5, rerolls: 0 });
    const skin = card('passive:ironSkin', 'Level 2', 'Take 5% less damage');
    expect(decide(SMART, [shout, skin], barb)).toEqual({ action: 'pick', index: 1 });
    // New, it comes after a new passive; and a hand of it and a passive's level is drawn again (nothing in it kills).
    const fresh = holding({ held: ['skill:doubleSwing', 'passive:ironSkin'], skills: 1, passiveSlots: 5, rerolls: 0 });
    const newShout = { ...shout, subtitle: 'New skill 2/6', text: SKILLS.shout.describe(1) };
    expect(decide(SMART, [newShout, card('passive:vitality', 'New passive 2/6', '+20 maximum life')], fresh)).toEqual({ action: 'pick', index: 1 });
    expect(decide(SMART, [newShout, skin], { ...fresh, rerolls: 2 })).toEqual({ action: 'reroll' });
    // Every skill the game gives a damage of its own is a damage card; the share-of-life two are, without one.
    expect(dealsDamage('skill:fireBolt') && dealsDamage('skill:raiseSkeleton') && dealsDamage('skill:vengeance')).toBe(true);
    expect(dealsDamage('skill:staticField') || dealsDamage('skill:corpseExplosion') || dealsDamage('skill:battleCry') || dealsDamage('skill:amplifyDamage')).toBe(false);
    const sorc = holding({ held: ['skill:fireBolt', 'skill:staticField', 'passive:warmth'], skills: 2, passiveSlots: 5, rerolls: 0 });
    expect(decide(SMART, [card('passive:warmth', 'Level 2', 'Skills recharge faster'), card('skill:staticField', 'Level 2', SKILLS.staticField.describe(2))], sorc)).toEqual({ action: 'pick', index: 1 });
  });

  test('without its own cards, takes a level of a damage skill it holds', () => {
    const offers = [card('passive:telekinesis', 'New passive', 'Pick things up from farther away'), card('skill:fireBolt', 'Level 3')];
    expect(decide(SMART, offers, holding())).toEqual({ action: 'pick', index: 1 });
  });

  test('the smart pick takes a catalyst of a held skill over a plain passive', () => {
    const offers = [card('passive:vitality', 'New passive', '+20 maximum life'), { ...card('passive:warmth', 'New passive', 'Skills recharge faster'), catalyst: true }];
    expect(decide(SMART, offers, holding({ rerolls: 0 }))).toEqual({ action: 'pick', index: 1 });
  });

  test('banishes a card that would take a slot the plan keeps for its own', () => {
    // Four skills held and two free slots: both kept for Ice Blast and Frost Nova.
    const full = holding({ held: ['skill:fireBolt', 'skill:iceBolt', 'skill:blaze', 'skill:inferno'], skills: 4, skillSlots: 2 });
    const offers = [card('skill:fireBolt', 'Level 4'), card('skill:hydra'), card('skill:nova')];
    expect(decide(BLIZZARD, offers, full)).toEqual({ action: 'banish', index: 1 });
    // With no banishes left it takes the level instead.
    expect(decide(BLIZZARD, offers, { ...full, banishes: 0 })).toEqual({ action: 'pick', index: 0 });
  });

  test("rerolls a hand with nothing worth having while the build still waits for its cards, and stops when it can't", () => {
    const offers = [card('passive:telekinesis', 'New passive', 'Pick things up'), card('passive:frw', 'New passive', '+10% movement speed')];
    expect(decide(BLIZZARD, offers, holding())).toEqual({ action: 'reroll' });
    expect(decide(BLIZZARD, offers, holding({ rerolls: 0 }))).toEqual({ action: 'pick', index: 0 });
    // A build that has all it wants takes what's there.
    expect(decide(BLIZZARD, offers, holding({ held: BLIZZARD.prefer }))).toEqual({ action: 'pick', index: 0 });
  });

  test("the smart Sorceress takes Frozen Armor's first point over a level of her bolt, and no more of it (HOR-430)", () => {
    const sorceress = BUILDS.sorceress.find((b) => b.id === 'smart')!;
    const armor = card('skill:frozenArmor', 'New skill 2/6', 'Frozen Armor for 9s: melee attackers are frozen 1.4s');
    expect(decide(sorceress, [card('skill:fireBolt', 'Level 3'), armor], holding({ held: ['skill:fireBolt'] }))).toEqual({ action: 'pick', index: 1 });
    // Held, it's worth what any skill that deals no damage is; with no free slot it's a slot-taker, banished.
    expect(decide(sorceress, [card('skill:fireBolt', 'Level 3'), { ...armor, subtitle: 'Level 2' }], holding({ held: ['skill:fireBolt', 'skill:frozenArmor'] }))).toEqual({ action: 'pick', index: 0 });
    expect(decide(sorceress, [card('skill:fireBolt', 'Level 3'), armor], holding({ held: ['skill:fireBolt'], skillSlots: 0 }))).toEqual({ action: 'banish', index: 1 });
    // The plain smart pick passes it by.
    expect(decide(SMART, [card('skill:fireBolt', 'Level 3'), armor], holding({ held: ['skill:fireBolt'] }))).toEqual({ action: 'pick', index: 0 });
  });

  test('the smart pick rerolls a hand of passives with nothing that kills, while it has rerolls (HOR-364)', () => {
    const offers = [card('passive:vitality', 'Level 3', '+20 maximum life'), card('passive:resistFire', 'New passive', '+10% fire resistance')];
    expect(decide(SMART, offers, holding())).toEqual({ action: 'reroll' });
    expect(decide(SMART, offers, holding({ rerolls: 0 }))).toEqual({ action: 'pick', index: 0 });
    // A hand with a level of its damage skill is taken, and a full build's attribute hand isn't rerolled.
    expect(decide(SMART, [...offers, card('skill:fireBolt', 'Level 3')], holding())).toEqual({ action: 'pick', index: 2 });
    expect(decide(SMART, [card('attribute:energy', '+5 points'), card('attribute:strength', '+5 points')], holding())).toEqual({ action: 'pick', index: 0 });
  });

  test('rerolls, then skips, a hand of nothing but slot-takers once it has no banishes', () => {
    const full = holding({ held: ['skill:fireBolt', 'skill:iceBolt', 'skill:blaze', 'skill:inferno'], skills: 4, skillSlots: 2, banishes: 0 });
    expect(decide(BLIZZARD, [card('skill:hydra'), card('skill:nova')], full)).toEqual({ action: 'reroll' });
    expect(decide(BLIZZARD, [card('skill:hydra'), card('skill:nova')], { ...full, rerolls: 0 })).toEqual({ action: 'skip' });
    expect(decide(BLIZZARD, [card('skill:hydra'), card('skill:nova')], { ...full, skips: 0, rerolls: 0 })).toEqual({ action: 'pick', index: 0 });
  });

  test('kiting at range, the smart pick passes by skills that only strike what is in reach (HOR-205)', () => {
    const ranged: Plan = { ...SMART, ranged: true };
    const jab = card('skill:jab', 'New skill', '3 quick spear thrusts at the nearest monster in reach, 9 damage each');
    const dagger = card('skill:poisonDagger', 'New skill', 'Stab 1 monster within reach, 10 damage and 30 poison over 3s');
    const arrow = card('skill:fireArrow', 'New skill', '1 fire arrow at the nearest monsters, 22 damage');
    const life = card('passive:vitality', 'New passive', '+20 maximum life');
    const amazon = holding({ held: ['skill:magicArrow'] });
    // A melee kiter (or a plan without the flag) takes the thrust as any new damage skill.
    expect(decide(SMART, [life, jab], amazon)).toEqual({ action: 'pick', index: 1 });
    // At range it's banished for the run while banishes last, as a slot-taker is; then anything else comes first, and a
    // hand of nothing else is skipped.
    expect(decide(ranged, [life, jab], amazon)).toEqual({ action: 'banish', index: 1 });
    // Without rerolls (the smart pick rerolls a hand with nothing that kills, HOR-364).
    const spent = { ...amazon, banishes: 0, rerolls: 0 };
    expect(decide(ranged, [jab, life], spent)).toEqual({ action: 'pick', index: 1 });
    expect(decide(ranged, [jab, arrow], spent)).toEqual({ action: 'pick', index: 1 });
    expect(decide(ranged, [jab, dagger], spent)).toEqual({ action: 'skip' });
    // The Druid's wereforms fight only in reach and stop his spells.
    const wolf = card('skill:wearwolf', 'New skill', 'Werewolf for 9.0s near monsters: 30% faster, more life, claws 12 damage twice a second; no spells');
    expect(decide(ranged, [wolf, life], spent)).toEqual({ action: 'pick', index: 1 });
    // One already held gets a level only when nothing else is on offer.
    const holdsJab = holding({ held: ['skill:magicArrow', 'skill:jab'], skills: 2, banishes: 0, rerolls: 0 });
    const level = card('skill:jab', 'Level 2', jab.text);
    expect(decide(ranged, [level, life], holdsJab)).toEqual({ action: 'pick', index: 1 });
    expect(decide(ranged, [level, card('gold:1', 'Gold', '+50 gold')], holdsJab)).toEqual({ action: 'pick', index: 0 });
    // A plan's own thrust is still the plan's (the Javazon's Power Strike).
    const javazon: Plan = { prefer: ['skill:jab'], attributes: [], ranged: true };
    expect(decide(javazon, [life, jab], amazon)).toEqual({ action: 'pick', index: 1 });
  });

  test("a curse, a cry or a buff isn't a damage skill, and its levels come after a passive's (HOR-264)", () => {
    // Without rerolls: the order it takes them in (with them, a hand with nothing that kills is drawn again, HOR-364).
    const necro = holding({ held: ['skill:raiseSkeleton', 'skill:amplifyDamage', 'passive:skeletonMastery'], skills: 2, passiveSlots: 5, rerolls: 0 });
    const amp = card('skill:amplifyDamage', 'Level 2', 'Curse, 4.5s: monsters within 90 of a target take 28% more damage');
    const mastery = card('passive:skeletonMastery', 'Level 2', 'Skeletons, mages and revives get +20% life and damage');
    const skeletons = card('skill:raiseSkeleton', 'Level 2', 'Up to 3 skeletons fight beside you, 120 life, 34 damage');
    // A level of Raise Skeleton first, then the passive's, and Amplify Damage's last (it scored as Raise Skeleton's did).
    expect(decide(SMART, [amp, skeletons], necro)).toEqual({ action: 'pick', index: 1 });
    expect(decide(SMART, [amp, mastery], necro)).toEqual({ action: 'pick', index: 1 });
    expect(decide(SMART, [amp, card('gold:1', 'Gold', '+50 gold')], necro)).toEqual({ action: 'pick', index: 0 });
    // A new one isn't taken as a damage skill over a passive's level.
    const weaken = card('skill:weaken', 'New skill', 'Curse, 4s: monsters within 80 of a target deal 20% less damage');
    const tap = card('skill:lifeTap', 'New skill', 'Curse, 4s: damage you and summons deal monsters within 80 of the nearest heals you 3.0%');
    for (const curse of [weaken, tap]) expect(decide(SMART, [curse, mastery], necro)).toEqual({ action: 'pick', index: 1 });
    // A new damage skill is still taken over the passive's level.
    const teeth = card('skill:teeth', 'New skill', 'A fan of 4 teeth at the nearest monster, 14 damage each');
    expect(decide(SMART, [mastery, teeth], necro)).toEqual({ action: 'pick', index: 1 });
    // A new curse comes after a new passive, and after a new damage skill however many he holds.
    const armor = card('passive:boneArmor', 'New passive', 'Take 8% less damage');
    expect(decide(SMART, [weaken, armor], necro)).toEqual({ action: 'pick', index: 1 });
    const four = holding({ held: ['skill:raiseSkeleton', 'skill:corpseExplosion', 'skill:clayGolem', 'skill:dimVision'], skills: 4, skillSlots: 2 });
    expect(decide(SMART, [weaken, teeth], four)).toEqual({ action: 'pick', index: 1 });
    // The Barbarian's cries and the Druid's Oak Sage alike; the Werebear's blows, Static Field and Corpse Explosion deal
    // damage.
    const barb = holding({ held: ['skill:doubleSwing', 'skill:battleCry', 'skill:shout', 'passive:ironSkin'], skills: 3, passiveSlots: 5, rerolls: 0 });
    const skin = card('passive:ironSkin', 'Level 2', 'Take 5% less damage');
    for (const [key, text] of [
      ['battleCry', 'Monsters around you, bosses too, take 15% more damage for 4.0s'],
      ['shout', 'For 8s you take 15% less damage'],
    ]) {
      expect(decide(SMART, [card(`skill:${key}`, 'Level 2', text), skin], barb)).toEqual({ action: 'pick', index: 1 });
    }
    const druid = holding({ held: ['skill:firestorm', 'skill:wearbear', 'skill:oakSage', 'passive:frw'], skills: 3, passiveSlots: 5, rerolls: 0 });
    const frw = card('passive:frw', 'Level 2', '+10% movement speed');
    const bear = card('skill:wearbear', 'Level 2', 'Werebear for 40s near monsters: 25% less damage taken, +75% life, splashing blows of 64; no spells');
    expect(decide(SMART, [frw, bear], druid)).toEqual({ action: 'pick', index: 1 });
    expect(decide(SMART, [card('skill:oakSage', 'Level 2', 'The Oak Sage follows you: +45% maximum life'), frw], druid)).toEqual({ action: 'pick', index: 1 });
    const sorc = holding({ held: ['skill:fireBolt', 'skill:staticField', 'passive:warmth'], skills: 2, passiveSlots: 5, rerolls: 0 });
    const field = card('skill:staticField', 'Level 2', 'Monsters within 170 lose 17% of their life (a third of that for elites)');
    expect(decide(SMART, [card('passive:warmth', 'Level 2', 'Skills recharge faster'), field], sorc)).toEqual({ action: 'pick', index: 1 });
    const ce = card('skill:corpseExplosion', 'Level 2', 'Blow up a corpse near monsters: 12 damage plus 28% of its life, radius 64');
    expect(decide(SMART, [mastery, ce], holding({ ...necro, held: [...necro.held, 'skill:corpseExplosion'] }))).toEqual({ action: 'pick', index: 1 });
  });

  test("the Necromancer's plans put one point in Amplify Damage, as D2's curses take (HOR-264)", () => {
    for (const build of BUILDS.necromancer.filter((b) => b.prefer.includes('skill:amplifyDamage'))) {
      expect(build.onePoint, build.id).toContain('skill:amplifyDamage');
      const held = holding({ held: ['skill:raiseSkeleton', 'skill:amplifyDamage'], skills: 2, rerolls: 0 });
      const amp = card('skill:amplifyDamage', 'Level 2', 'Curse, 4.5s: monsters within 90 of a target take 28% more damage');
      const life = card('passive:vitality', 'Level 2', '+20 maximum life');
      // Its first point is the plan's; a second comes after anything else worth having.
      expect(decide(build, [life, card('skill:amplifyDamage')], holding({ held: ['skill:raiseSkeleton'], rerolls: 0 }))).toEqual({ action: 'pick', index: 1 });
      expect(decide(build, [amp, life], { ...held, held: [...held.held, 'passive:vitality'] })).toEqual({ action: 'pick', index: 1 });
    }
  });

  test("takes a respec only for a skill the plan ranks above the one it replaces", () => {
    const ww: Plan = { prefer: ['skill:whirlwind', 'skill:doubleSwing', 'skill:bash'], attributes: ['strength'] };
    const held = holding({ held: ['skill:doubleSwing', 'skill:bash', 'skill:leap'], skills: 6, skillSlots: 0 });
    const respec = (old: string): Offer => ({ ...card('skill:whirlwind', `Replaces ${old}`), replaces: `skill:${old}` });
    expect(decide(ww, [card('skill:leap', 'Level 2'), respec('bash')], held)).toEqual({ action: 'pick', index: 1 });
    // Bone Prison in place of the plan's Teeth: never.
    const bone: Plan = { prefer: ['skill:teeth'], attributes: [] };
    const offers = [{ ...card('skill:bonePrison', 'Replaces Teeth'), replaces: 'skill:teeth' }, card('skill:teeth', 'Level 5')];
    expect(decide(bone, offers, holding({ held: ['skill:teeth'], banishes: 0 }))).toEqual({ action: 'pick', index: 1 });
  });

  test("keeps its rerolls for a core skill that opens late, and spends them on it once it's open (HOR-207)", () => {
    const ww: Plan = { prefer: ['skill:whirlwind', 'skill:doubleSwing', 'skill:bash'], attributes: ['strength'], coreLevel: 30 };
    const offers = [card('passive:telekinesis', 'New passive', 'Pick things up'), card('passive:frw', 'New passive', '+10% movement speed')];
    const barb = (level: number, o: Partial<Holding> = {}) => holding({ held: ['skill:doubleSwing', 'skill:bash'], skills: 2, level, ...o });
    // Before level 30 a hand of nothing is taken, not rerolled: the rerolls wait for Whirlwind.
    expect(decide(ww, offers, barb(12))).toEqual({ action: 'pick', index: 0 });
    // From 30, a hand without it is rerolled while rerolls last, even one with a level of a skill it holds.
    expect(decide(ww, offers, barb(30))).toEqual({ action: 'reroll' });
    expect(decide(ww, [card('skill:leap', 'Level 3')], barb(31))).toEqual({ action: 'reroll' });
    expect(decide(ww, offers, barb(31, { rerolls: 0 }))).toEqual({ action: 'pick', index: 0 });
    // Its own cards are still taken, Whirlwind first.
    expect(decide(ww, [card('skill:doubleSwing', 'Level 4'), card('skill:whirlwind')], barb(30))).toEqual({ action: 'pick', index: 1 });
    expect(decide(ww, [card('skill:doubleSwing', 'Level 4'), card('passive:frw', 'New passive')], barb(30))).toEqual({ action: 'pick', index: 0 });
    // Once it holds Whirlwind, the usual rules.
    const holds = barb(32, { held: ['skill:whirlwind', 'skill:doubleSwing', 'skill:bash'], skills: 3 });
    expect(decide(ww, [card('skill:leap', 'Level 3')], holds)).toEqual({ action: 'pick', index: 0 });
  });

  test('the Whirlwind build waits for Whirlwind at D2 level 30, and the Hammerdin passes melee skills by (HOR-207)', () => {
    const whirlwind = BUILDS.barbarian.find((b) => b.id === 'whirlwind')!;
    expect(whirlwind.prefer[0]).toBe('skill:whirlwind');
    expect(whirlwind.coreLevel).toBe(30);
    // The Blizzard plan levels Ice Blast's prerequisite, Ice Bolt, ahead of its passives, and waits for Ice Blast at 6.
    const blizzard = BUILDS.sorceress.find((b) => b.id === 'blizzard')!;
    expect(blizzard.prefer.slice(0, 2)).toEqual(['skill:iceBlast', 'skill:iceBolt']);
    expect(blizzard.coreLevel).toBe(6);
    const sorc = holding({ held: ['skill:fireBolt'], level: 3 });
    const offers = [card('passive:fcr', 'New passive', 'Skills recharge faster'), card('skill:iceBolt')];
    expect(decide(blizzard, offers, sorc)).toEqual({ action: 'pick', index: 1 });
    const hammerdin = BUILDS.paladin.find((b) => b.id === 'hammerdin')!;
    expect(hammerdin.caster).toBe(true);
    expect(hammerdin.melee).toBeFalsy();
    // As matrix.ts and kite.ts hand it over: its picks pass Sacrifice by, as a ranged plan's do.
    const plan: Plan = { ...hammerdin, ranged: true };
    const sacrifice = card('skill:sacrifice', 'New skill', SKILLS.sacrifice.describe(1));
    const life = card('passive:vitality', 'New passive', '+20 maximum life');
    expect(decide(plan, [life, sacrifice], holding({ held: ['skill:blessedHammer'] }))).toEqual({ action: 'banish', index: 1 });
    expect(decide({ ...plan, ranged: false }, [life, sacrifice], holding({ held: ['skill:blessedHammer'] }))).toEqual({ action: 'pick', index: 1 });
  });

  test('the Lightning plan puts one point in Static Field and Warmth, the rest in Charged Bolt (HOR-224)', () => {
    const lightning = BUILDS.sorceress.find((b) => b.id === 'lightning')!;
    expect(lightning.prefer[0]).toBe('skill:chargedBolt');
    expect(lightning.coreLevel).toBe(1);
    expect(lightning.onePoint).toEqual(['skill:staticField', 'passive:warmth']);
    const plan: Plan = { ...lightning, ranged: true };
    const warmth = card('passive:warmth', 'New passive', 'Skills recharge faster');
    const staticField = card('skill:staticField', 'New skill', 'Monsters within 160 lose 15% of their life');
    const fireBolt = card('skill:fireBolt', 'Level 2', '1 bolt at the nearest monsters, 25 damage');
    const sorc = (held: string[], o: Partial<Holding> = {}) => holding({ held: ['skill:fireBolt', ...held], skills: 1 + held.filter((k) => k.startsWith('skill:')).length, level: 5, ...o });
    // Their first level is the plan's, Charged Bolt first of all.
    expect(decide(plan, [fireBolt, warmth], sorc([]))).toEqual({ action: 'pick', index: 1 });
    expect(decide(plan, [warmth, card('skill:chargedBolt')], sorc([]))).toEqual({ action: 'pick', index: 1 });
    // A level more is worth what it is off the plan: no more than a level of Fire Bolt.
    const more = { ...warmth, subtitle: 'Level 2' };
    expect(decide(plan, [more, fireBolt], sorc(['skill:chargedBolt', 'passive:warmth']))).toEqual({ action: 'pick', index: 1 });
    // Without Charged Bolt yet, a hand of nothing of the plan is rerolled for it.
    const statics = { ...staticField, subtitle: 'Level 2' };
    expect(decide(plan, [more, statics], sorc(['passive:warmth', 'skill:staticField']))).toEqual({ action: 'reroll' });
    expect(decide(plan, [more, statics], sorc(['passive:warmth', 'skill:staticField'], { rerolls: 0 }))).toEqual({ action: 'pick', index: 1 });
    // Nor does a level of a passive it holds while Charged Bolt isn't held: its rerolls go to Charged Bolt first.
    const fcr = card('passive:fcr', 'Level 2', 'Skills recharge faster');
    expect(decide(plan, [fcr, fireBolt], sorc(['passive:fcr']))).toEqual({ action: 'reroll' });
    expect(decide(plan, [fcr, fireBolt], sorc(['passive:fcr'], { rerolls: 0 }))).toEqual({ action: 'pick', index: 0 });
    expect(decide(plan, [fcr, fireBolt], sorc(['passive:fcr', 'skill:chargedBolt']))).toEqual({ action: 'pick', index: 0 });
    // Other plans level their own cards as before.
    expect(decide(BLIZZARD, [card('passive:fcr', 'Level 2'), fireBolt], holding({ held: ['skill:fireBolt', 'passive:fcr'] }))).toEqual({ action: 'pick', index: 0 });
  });

  test("a full build puts its points where its plan says", () => {
    const offers = [card('attribute:strength', '+5 points', '+5% physical damage'), card('attribute:energy', '+5 points', '+5% spell damage')];
    expect(decide(BLIZZARD, offers, holding({ held: BLIZZARD.prefer }))).toEqual({ action: 'pick', index: 1 });
  });
});

/** A probe act: `minutes` long, `kills` in it, `lives` of a 100-life hero lost, its boss killed after `boss` seconds. */
function act(n: number, o: { minutes?: number; kills?: number; lives?: number; boss?: number | null; dealt?: Record<string, number> } = {}): ProbeAct {
  const { minutes = 6, kills = 600, lives = 1, boss = 60, dealt = { fireBolt: 1000 } } = o;
  const start = (n - 1) * 400;
  return {
    act: n,
    start,
    end: start + minutes * 60,
    levelIn: n * 10,
    levelOut: n * 10 + 8,
    killsIn: 0,
    killsOut: kills,
    dealt: Object.fromEntries(Object.entries(dealt).map(([k, v]) => [k, { damage: v, kills: v / 10 }])),
    taken: { Fallen: { damage: lives * 60, hits: 10 }, 'spike2 (missile)': { damage: lives * 40, hits: 4 } },
    damageTaken: lives * 100,
    maxLifeSum: 100 * minutes * 60,
    seconds: minutes * 60,
    deaths: 0,
    boss: boss === null ? null : { name: 'Andariel', at: start + 300, killed: start + 300 + boss },
  };
}

function run(cls: string, o: { build?: string; kills?: number; acts?: ProbeAct[]; reason?: string; error?: string | null; killer?: string } = {}): RunRecord {
  const acts = o.acts ?? [act(1), act(2)];
  const time = acts.at(-1)!.end;
  const kills = o.kills ?? acts.reduce((n, a) => n + a.killsOut - a.killsIn, 0);
  return {
    id: `${cls}-${o.build ?? 'smart'}`,
    cls,
    build: o.build ?? 'smart',
    mode: 'kite',
    difficulty: 'normal',
    run: 1,
    minutes: 60,
    realSeconds: 60,
    error: o.error ?? null,
    end: { reason: o.reason ?? 'died', act: acts.at(-1)!.act, time, level: 20, kills },
    probe: { acts, deaths: [{ t: time, act: acts.at(-1)!.act, level: 20, killer: o.killer ?? 'Fallen' }], levels: [] },
  };
}

describe('the report', () => {
  test('a run in numbers: kills a minute, lives lost a minute and boss seconds per act, its sources', () => {
    const s = summarizeRun(run('sorceress', { acts: [act(1, { minutes: 5, kills: 500, lives: 2, boss: 45 }), act(2, { boss: null, dealt: { fireBolt: 300, hydra: 100 } })] }));
    expect(s.acts[0]).toMatchObject({ act: 1, minutes: 5, killsPerMinute: 100, livesPerMinute: 0.4, bossSeconds: 45 });
    expect(s.acts[1].bossSeconds).toBeNull();
    expect(s.cleared).toBe(1);
    expect(s.dealt.fireBolt.damage).toBe(1300);
    expect(s.taken.Fallen).toBe(180);
    expect(s.killers).toEqual({ Fallen: 1 });
  });

  test('runs of a build together: medians, the top sources with their shares, killers counted', () => {
    const groups = groupRuns([run('sorceress', { killer: 'Andariel' }), run('sorceress', { killer: 'Andariel' }), run('sorceress', { build: 'blizzard' })].map(summarizeRun));
    const smart = groups.find((g) => g.build === 'smart')!;
    expect(smart.runs).toBe(2);
    expect(smart.topDealt[0]).toMatchObject({ source: 'fireBolt', share: 1 });
    expect(smart.topTaken.map((t) => t.source)).toEqual(['Fallen', 'spike2 (missile)']);
    expect(smart.topTaken[0].share).toBeCloseTo(0.6);
    expect(smart.killers).toEqual([{ killer: 'Andariel', count: 2 }]);
    expect(smart.livesPerMinute.slice(0, 3)).toEqual([0.17, 0.17, null]);
  });

  test('flags a class outside twice or half the median kills, an errored run, and a class that never passes an act', () => {
    const runs = [
      run('amazon'),
      run('assassin'),
      run('druid'),
      run('necromancer', { acts: [act(1, { kills: 3000 }), act(2)] }),
      run('paladin', { acts: [act(1, { kills: 200 }), act(2, { kills: 100 })] }),
      run('sorceress', { acts: [act(1, { boss: null })] }),
      run('barbarian', { error: 'Error: the run never started' }),
    ].map(summarizeRun);
    const flags = flagOutliers(runs, groupRuns(runs));
    const fails = flags.filter((f) => f.level === 'fail').map((f) => `${f.cls}: ${f.text}`);
    expect(fails.some((t) => t.startsWith('necromancer:') && t.includes('kills/min'))).toBe(true);
    expect(fails.some((t) => t.startsWith('paladin:') && t.includes('kills/min'))).toBe(true);
    // Act by act it only warns: an act's rate swings run to run.
    const warns = flags.filter((f) => f.level === 'warn').map((f) => `${f.cls}: ${f.text}`);
    expect(warns.some((t) => t.startsWith('necromancer: Act 1:'))).toBe(true);
    expect(warns.some((t) => t.startsWith('paladin: Act 2:'))).toBe(true);
    expect(fails.some((t) => t.startsWith('sorceress: never passes Act 1'))).toBe(true);
    expect(fails.some((t) => t.startsWith('barbarian: run') && t.includes('errored'))).toBe(true);
    expect(fails.some((t) => t.startsWith('amazon') || t.startsWith('druid'))).toBe(false);
  });

  test("a run stopped by the time limit isn't taken for one that couldn't pass its act", () => {
    const runs = ['amazon', 'assassin', 'druid', 'sorceress'].map((cls) => run(cls)).concat(run('paladin', { acts: [act(1, { boss: null })], reason: 'time limit' }));
    expect(flagOutliers(runs.map(summarizeRun), []).filter((f) => f.text.includes('never passes'))).toEqual([]);
  });

  test('a run from a checkpoint shows the act it started at and counts only the acts it played', () => {
    // A restored run's probe has nothing before its first act; its end counts the whole run's time and kills.
    const acts = [act(4, { minutes: 5, kills: 1000, boss: 40 }), act(5, { minutes: 6, kills: 600 })];
    const r = { ...run('druid', { acts }), fromAct: 4, probe: { acts: [null, null, null, ...acts], deaths: [{ t: 2000, act: 5, level: 40, killer: 'Baal' }], levels: [] } };
    r.end = { ...r.end!, time: acts[1].end, kills: 9000 };
    const s = summarizeRun(r);
    expect(s.fromAct).toBe(4);
    expect(s.minutes).toBe(11);
    expect(s.kills).toBe(1600);
    expect(s.acts.map((a) => a.act)).toEqual([4, 5]);
    const [g] = groupRuns([s]);
    expect(g.fromAct).toBe(4);
    expect(g.killsPerAct.slice(0, 3)).toEqual([null, null, null]);
    expect(renderMarkdown({ title: 't', date: 'd', commit: 'c', command: 'x', wallMinutes: null }, [s], [g], [])).toContain('| druid | smart | 1 | Act IV |');
    // A full run's Act IV alone (report.ts --acts 4), to set beside it.
    const full = summarizeActs(run('druid', { acts: [act(1), act(2), act(3), ...acts] }), [4]);
    expect(full.acts.map((a) => a.act)).toEqual([4]);
    expect(full).toMatchObject({ fromAct: 1, minutes: 5, kills: 1000, killers: {} });
  });

  test('median', () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 2, 3])).toBe(2.5);
    expect(median([])).toBeNaN();
  });
});
