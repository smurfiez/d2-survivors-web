/**
 * The balance harness's level-up picker (HOR-193): which card a scripted build takes, or whether it rerolls, skips or
 * banishes instead. Pure and self-contained: the harness sends `decide` into the page as source (driver.ts), so it
 * keeps everything it uses inside itself.
 *
 * A build (builds.ts) is a list of the cards it wants, most wanted first, as a D2 player's skill plan is: Blizzard's
 * Ice Blast, then Faster Cast Rate and Replenish Life that evolve it on through Glacial Spike, then its synergies. A card
 * of that list is taken over anything else, the earlier the likelier. With none on offer the picker takes what a player
 * keen on damage would (a level of a skill that deals damage, a passive that evolves a skill held, a new damage skill
 * while there are few), but never a new skill or passive that would take a slot the build keeps for its own. Such a
 * card is banished (it would keep coming), a hand with nothing worth having is rerolled while the build still waits for
 * something, and a hand of nothing but slot-takers is skipped.
 *
 * Whether a skill deals damage is the game's word, not its card's (HOR-1145): the driver reads it off the skill's own
 * damage (kit.ts SkillDef.damage) into Offer.damage. The card text it read before broke when HOR-1099/1101 reworded
 * Shout's to "less physical damage": the smart Barbarian took Shout as a damage skill. And a base that came back after
 * its evolution (HOR-1073) never evolves again, so it comes after any other card worth having (the smart pick had taken
 * them as new damage skills: 8-24 level-ups and slots of a run that never evolve).
 */

/** A build's plan: what it wants of the level-up cards. */
export interface Plan {
  /** Card keys (upgrades.ts choiceKey: 'skill:iceBlast', 'passive:fcr'), most wanted first. Empty: the smart pick. */
  prefer: string[];
  /** Attributes to put a full build's points in, most wanted first ('energy', 'vitality'...). */
  attributes: string[];
  /**
   * Spends its points and takes its attribute cards as the game's AUTO STATS would (HOR-1175, upgrades.ts
   * damageAttribute): the stat the build it holds takes its damage by, then Vitality, in place of `attributes`.
   */
  autoStats?: boolean;
  /**
   * The driver kites at range (a caster's keep, not a melee class's): a skill that only strikes what's in its reach,
   * a wereform's blows among them, never lands from there, so the smart pick
   * passes it by as a kiting player would (HOR-205: two of three smart Amazons leveled Jab and Power Strike, which
   * dealt a few percent of their damage, and stalled in Act I; smart Druids' Werewolf and Werebear dealt 2-5%).
   */
  ranged?: boolean;
  /**
   * The character level D2 opens the plan's core skill (its first card) at, when that's past the start: Whirlwind's
   * 30. A D2 player keeps his respec and points for it; here the build keeps its rerolls until then, and once it's open
   * spends them on hands without it (HOR-207: the Whirlwind build drew Whirlwind at levels 30, 35 and 45, its two
   * rerolls long spent, and it dealt 11-14% of the build's damage).
   */
  coreLevel?: number;
  /**
   * Cards a D2 player of the build puts one point in (the Lightning Sorceress's Static Field and Warmth): the plan takes
   * the first level, and a level more is worth what it is off the plan. HOR-224: when Charged Bolt wasn't on offer the
   * Lightning plan took every level of them ahead of anything else, and reached level 12 with Warmth at 5, or Static
   * Field at 3 dealing 41-60% of its Act I damage, where a D2 Lightning Sorceress has every other point in Charged Bolt.
   * One not in `prefer` gets its first point all the same, when a slot is free (the smart Sorceress's Frozen Armor).
   */
  onePoint?: string[];
  /**
   * Bases the build takes back and maxes again once they've evolved, most wanted first (HOR-4794): the boards' Paladins
   * hold Zeal at 8 beside Passion, their Druids Twister beside Tornado and Hurricane. Off the plan a base back is the
   * last card worth having (HOR-1145); these come after the plan's own skills and before its passives' levels, and the
   * plan keeps a slot for each.
   */
  again?: string[];
  /**
   * The run's first card (HOR-420): D2's first skill point, one tier-1 skill a tree (upgrades.ts firstChoices). The
   * skills a D2 player of the build puts it in, most wanted first, where the plan's core opens later (Blizzard's Ice
   * Bolt before Ice Blast at 6); a tree with two tier-1 skills offers one of them, so a plan lists both. Taken over anything else on that card; unset, the card is picked as any.
   */
  first?: string[];
}

/** One card on offer, as the level-up screen shows it (upgrades.ts ChoiceView), with what the page knows about it. */
export interface Offer {
  key: string;
  /** 'New skill 4/6', 'Level 2 to 3', 'New passive 1/6', 'Replaces Fire Bolt', '+5 points'... */
  subtitle: string;
  /** What it does, as the card says. */
  text: string;
  /** A passive that's the catalyst of the next evolution of a skill the build holds. */
  catalyst?: boolean;
  /** A respec (a late skill in place of a held one, HOR-154): the key of the skill it replaces. */
  replaces?: string;
  /** A weapon mastery for another kind of weapon than the one she holds (HOR-1102): it gives nothing as she is. */
  offWeapon?: boolean;
  /**
   * A skill that deals damage of its own: the game's skill has a damage (kit.ts SkillDef.damage, what the character
   * screen shows), as the driver reads it. Unset is none.
   */
  damage?: boolean;
}

/** Where the build stands. */
export interface Holding {
  /**
   * The keys it holds: its skills (with the base skills an evolution came from: Meteor holds 'skill:fireBolt' and
   * 'skill:fireBall'), and its passives.
   */
  held: string[];
  /**
   * The base skills its evolutions came from that a level-up can offer again as new skills (HOR-1073), and those it
   * holds again beside their evolution. The plan's key for a base is met by its evolution: the base back is a card off
   * the plan, as a D2 player who has maxed Twister for Tornado puts no more points in it.
   */
  returned?: string[];
  relearned?: string[];
  /** Its skills, and its free skill and passive slots. */
  skills: number;
  skillSlots: number;
  passiveSlots: number;
  rerolls: number;
  skips: number;
  banishes: number;
  /** The character's level (for Plan.coreLevel). */
  level?: number;
  /** For a plan with autoStats, the attributes AUTO STATS spends on now, most wanted first. */
  attributes?: string[];
}

export type Decision = { action: 'pick'; index: number } | { action: 'banish'; index: number } | { action: 'reroll' } | { action: 'skip' };

/** The level-up's decision for `plan`, offered `offers`, as the build stands (`holding`). */
export function decide(plan: Plan, offers: Offer[], holding: Holding): Decision {
  // The run's first card, before the build holds anything (HOR-420): the plan's first skill, the first of its list on
  // offer. Hell's second first pick (after a fire skill) is picked as any card is.
  if (plan.first?.length && holding.held.length === 0) {
    // Its first choice, drawing once more for it while it can: a tree's card is one of its tier-1 skills at random, and
    // the smart Amazon took Fire Arrow on half her runs where main's started with Magic Arrow (HOR-420: her Act I 176
    // kills a minute against main's 226).
    if (!offers.some((offer) => offer.key === plan.first![0]) && holding.rerolls > 0) return { action: 'reroll' };
    const index = plan.first.map((key) => offers.findIndex((offer) => offer.key === key)).find((i) => i >= 0);
    if (index !== undefined) return { action: 'pick', index };
  }
  const held = new Set(holding.held);
  const rank = (key: string) => plan.prefer.indexOf(key);
  const onePoint = new Set(plan.onePoint ?? []);
  // Slots the plan keeps for what it hasn't got yet: a new card off the plan mustn't take one of them.
  const wanted = (type: string) => plan.prefer.filter((key) => key.startsWith(`${type}:`) && !held.has(key)).length;
  const again = plan.again ?? [];
  // A base it takes back keeps a slot until it's held again beside its evolution.
  const keptSkills = wanted('skill') + again.filter((key) => !holding.relearned?.includes(key)).length;
  const keptPassives = wanted('passive');
  // A skill that deals damage, by the game's data (Offer.damage), and the two whose damage is a share of what they meet,
  // which their SkillDef leaves out (kit.ts: Static Field's share of a monster's life, Corpse Explosion's of a
  // corpse's). Not a curse, a shout or cry, Cloak of Shadows or Oak Sage: a D2 player puts a point in those and his
  // levels in what kills (HOR-264: the smart Necromancer leveled Amplify Damage, Weaken and Life Tap as damage skills,
  // 8-16 of his 60 levels and 1-2 of his 6 skill slots in curses). HOR-1145: the card text this read before took
  // Shout's "less physical damage" (HOR-1099/1101) for damage dealt.
  const shareOfLife = ['skill:staticField', 'skill:corpseExplosion'];
  const damaging = (offer: Offer) => !!offer.damage || shareOfLife.includes(offer.key);
  // A base back after its evolution (HOR-1073), new or held again: it never evolves again (kit.ts SkillDef.evolution).
  const spent = (key: string) => !!holding.returned?.includes(key) || !!holding.relearned?.includes(key);
  const outOfReach = (offer: Offer) => !!plan.ranged && /\b(in|within) reach\b|\bno spells\b/i.test(offer.text);

  /** How much the build wants a card: 50 and up for the plan's own, below 0 for one that would take a kept slot. */
  const score = (offer: Offer) => {
    let own = rank(offer.key);
    // A mastery swap (HOR-1102) comes only for the weapon in hand, at the old mastery's level: the levels count again.
    if (offer.replaces?.startsWith('passive:')) return 60;
    if (offer.replaces !== undefined) {
      // A respec gives up a held skill: worth it only for a skill the plan ranks above the one it replaces.
      const old = rank(offer.replaces);
      if (own >= 0 && (old < 0 || own < old)) return 100 - own;
      return old >= 0 ? -1 : 0.2;
    }
    const [type, id] = offer.key.split(':');
    const returned = holding.returned?.includes(offer.key);
    const fresh = returned || !held.has(offer.key);
    if (returned || holding.relearned?.includes(offer.key)) {
      if (again.includes(offer.key)) return 75 - again.indexOf(offer.key);
      own = -1;
    }
    if (!fresh && onePoint.has(offer.key)) own = -1;
    // One off the plan's list (the smart Sorceress's Frozen Armor, HOR-430): its first point as the plan's own, in a
    // free slot, as a D2 player of the class takes it when it opens.
    if (own < 0 && fresh && onePoint.has(offer.key) && (type === 'skill' ? holding.skillSlots > keptSkills : holding.passiveSlots > keptPassives)) return 50;
    // A catalyst evolves its skill from its first level: the plan's passives level after its skills and new cards, as
    // a D2 player puts his points in the skill first and one point in what it needs (HOR-193: the Blizzard plan maxed
    // Faster Cast Rate before Ice Blast opened, and crawled through Act II at level 15).
    if (own >= 0) return type === 'passive' && !fresh ? 50 + (plan.prefer.length - own) / 100 : 100 - own;
    if (type === 'skill') {
      // Out of reach: a level only when nothing else is on offer, and never a slot (banished, as a card taking a kept
      // slot is).
      if (outOfReach(offer)) return fresh ? -1 : 0.3;
      // One that deals none (a curse, a cry, a buff) comes after a passive, new or a level, and after a new damage skill
      // however many he holds: a D2 player puts a point in it and his others in what kills, his masteries and
      // synergies (HOR-264: smart Necromancers held Terror, Weaken, Iron Maiden or Dim Vision at 8, and one filled two of
      // his six slots with Dim Vision and Terror while Teeth was on offer four times).
      // A base back after its evolution comes after any other card worth having: a level of it, or it again in a slot
      // of its own, grows a skill that never evolves again, where a new base can (HOR-1145). Ahead of a potion or gold.
      if (spent(offer.key)) return fresh && holding.skillSlots <= keptSkills ? -1 : 0.15;
      if (!fresh) return damaging(offer) ? 4 : 0.9;
      if (holding.skillSlots <= keptSkills) return -1;
      if (!damaging(offer)) return 0.8;
      return holding.skills < 4 ? 2.5 : 1;
    }
    if (type === 'passive') {
      // A mastery for a weapon she doesn't hold (HOR-1102), off the plan and no catalyst: a D2 player leaves it be.
      // Under the old masteries every one counted with any weapon, and the smart Barbarian took three or four.
      if (offer.offWeapon && !offer.catalyst) return fresh ? -1 : 0.05;
      if (!fresh) return 1.2;
      if (holding.passiveSlots <= keptPassives) return -1;
      return offer.catalyst ? 3 : 1;
    }
    if (type === 'tree') return 2;
    if (type === 'attribute') {
      const i = (plan.autoStats && holding.attributes ? holding.attributes : plan.attributes).indexOf(id);
      return i >= 0 ? 1.8 - i * 0.2 : 0.5;
    }
    // A potion or gold: everything is maxed or banished.
    return 0.1;
  };

  const scores = offers.map(score);
  let best = 0;
  let worst = 0;
  scores.forEach((s, i) => {
    if (s > scores[best]) best = i;
    if (s < scores[worst]) worst = i;
  });
  // A character-level-1 card (the run's first, or Hell's second after a fire skill, HOR-420): D2's first points, taken
  // as they come, never banished or drawn again (the smart pick banished two melee cards on the Hell second).
  if (holding.level === 1) return { action: 'pick', index: best };
  // A core skill that opens late (Plan.coreLevel): its rerolls are kept for it, and spent on it once it's open.
  const core = plan.coreLevel !== undefined && plan.prefer.length > 0 && !held.has(plan.prefer[0]);
  const coreOpen = core && (holding.level ?? 0) >= plan.coreLevel! && holding.rerolls > 0;
  // A level of a passive the plan holds (50 and a little) waits while a core skill that's open isn't held yet: a D2
  // player's points go to the skill (HOR-224: with Charged Bolt not on offer the Lightning plan leveled Faster Cast Rate
  // three times at levels 3-5, its rerolls unspent).
  if (scores[best] >= 51 || (scores[best] >= 50 && !coreOpen)) return { action: 'pick', index: best };
  // A card that would take a kept slot keeps coming back: banish it for the run.
  if (holding.banishes > 0 && scores[worst] < 0) return { action: 'banish', index: worst };
  if (coreOpen) return { action: 'reroll' };
  // Nothing worth having while the build still waits for some of its own: draw again.
  const waiting = plan.prefer.some((key) => !held.has(key));
  if (!core && waiting && holding.rerolls > 0 && scores[best] < 2) return { action: 'reroll' };
  // The smart pick (no plan) draws again on a hand of skills and passives with nothing that kills in it (no level of a
  // damage skill, no new one, no catalyst), as a player keen on damage spends his rerolls (HOR-364: a Hell Paladin took
  // four Vitality and Resist hands at levels 5-8 with Blessed Hammer at 1 and three rerolls unspent, then killed nothing
  // for four minutes). Not a full build's attribute and tree hands.
  const growing = offers.every((offer) => /^(skill|passive):/.test(offer.key));
  const kills = offers.some((offer, i) => scores[i] >= 0 && (offer.catalyst || (offer.key.startsWith('skill:') && damaging(offer) && !outOfReach(offer) && !spent(offer.key))));
  if (plan.prefer.length === 0 && growing && !kills && holding.rerolls > 0) return { action: 'reroll' };
  if (scores[best] < 0 && holding.skips > 0) return { action: 'skip' };
  return { action: 'pick', index: best };
}
