// Every skill's modifier options (HOR-2581), as docs/design/2026-10-23-skill-modifiers.md drafts them: only the ones
// built so far, each written with the shared effects of skillMods.ts. A skill's own options (a summon's count, a
// curse's contagion) come with the code in its class that does them. The balance ladder measures each
// (`npm run balance:ladder -- mods`).
import type { ModOption } from './skillMods.ts';
import type { Element } from './types.ts';

/** Half the damage as `to` (skillMods.ts convert): an answer to the skill's own element's immunes. */
const half = (to: Element) => ({ convert: { to, share: 0.5 } });

/** A radius `times` as wide, as an area multiplier. */
const radius = (times: number) => times * times;

export const MOD_TABLE: Record<string, ModOption[]> = {
  // ——— Sorceress (classes/sorceress.ts does what an option's effects can't: its `option` reads) ———
  fireBolt: [
    { id: 'split', name: 'Split', describe: 'Each bolt splits into 3 when it hits, each with 28% of its damage. It deals 30% less damage.', lean: 'horde', effects: { damage: 0.7, split: { into: 3, share: 0.28 } } },
    { id: 'frostfire', name: 'Frostfire', describe: 'Half its damage is cold damage, which chills.', lean: 'even', effects: half('cold') },
    { id: 'heavy', name: 'Heavy', describe: 'Its bolts fly as one slow bolt with all their damage and 15% more.', lean: 'boss', effects: {} },
  ],
  iceBolt: [
    { id: 'return', name: 'Return', describe: 'Each bolt flies out and back through every monster, dealing 35% of its damage with each hit.', lean: 'horde', effects: { damage: 0.35 } },
    { id: 'frostLance', name: 'Frost Lance', describe: 'Each bolt no longer pierces, but freezes what it hits for 0.6 seconds and deals 10% more damage.', lean: 'boss', effects: {} },
    { id: 'shatter', name: 'Shatter', describe: 'What each bolt hits sheds 3 ice shards, each dealing 10% of its damage. It deals 10% less damage.', lean: 'horde', effects: { damage: 0.9 } },
  ],
  chargedBolt: [
    { id: 'lance', name: 'Lance', describe: 'The sparks fly in a tight straight line and never wander. They deal 10% less damage.', lean: 'boss', effects: { damage: 0.9 } },
    { id: 'split', name: 'Split', describe: 'Each spark splits in two when it hits, each with 50% of its damage. It deals 20% less damage.', lean: 'horde', effects: { damage: 0.8, split: { into: 2, share: 0.5 } } },
    { id: 'orbit', name: 'Orbit', describe: 'The sparks circle you for 1.5 seconds, striking monsters that come near, then fly off. They deal 12% less damage.', lean: 'even', effects: { damage: 0.88 } },
  ],
  nova: [
    { id: 'echo', name: 'Echo', describe: 'A second ring follows 0.8 seconds later with 60% of the damage. It takes 60% longer to recharge.', lean: 'even', effects: { cooldown: 1.6 } },
    { id: 'coldSnap', name: 'Cold Snap', describe: 'Half its damage is cold damage, which chills.', lean: 'even', effects: half('cold') },
    { id: 'pulse', name: 'Pulse', describe: 'It casts 1.7 times as often, but each ring deals 55% of its damage.', lean: 'even', effects: { cooldown: 1 / 1.7, damage: 0.55 } },
  ],
  blaze: [
    { id: 'wider', name: 'Wider', describe: 'Its fires are 67% wider, but deal 47% less damage.', lean: 'horde', effects: { area: radius(30 / 18), damage: 0.53 } },
    { id: 'frostTrail', name: 'Frost Trail', describe: 'Half its damage is cold damage, and it chills what it burns and deals 15% more damage.', lean: 'even', effects: { ...half('cold'), damage: 1.15 } },
    { id: 'mantle', name: 'Mantle', describe: 'A ring of fire follows you for its duration, in place of the trail.', lean: 'even', effects: {}, byPlay: true },
  ],
  staticField: [
    { id: 'wider', name: 'Wider', describe: 'It reaches 60% farther, but monsters lose a third less life.', lean: 'horde', effects: {} },
    { id: 'bane', name: 'Bane', describe: 'Elites and bosses lose twice as much life, normal monsters half as much.', lean: 'boss', effects: {} },
    { id: 'staticGround', name: 'Static Ground', describe: 'The field stays on you for 3 seconds, and each monster that walks in loses life too. It takes 30% longer to recharge.', lean: 'even', effects: { cooldown: 1.3 } },
  ],
  inferno: [
    { id: 'fan', name: 'Fan', describe: 'The flames sweep an 85° cone.', lean: 'even', effects: {} },
    { id: 'napalm', name: 'Napalm', describe: 'Each flame leaves a fire that burns for 40% of its damage a second for 1.5 seconds. It deals 20% less damage.', lean: 'even', effects: { damage: 0.8 } },
    { id: 'frostBreath', name: 'Frost Breath', describe: 'Half its damage is cold damage, which chills.', lean: 'even', effects: half('cold') },
  ],
  hydra: [
    { id: 'legion', name: 'Legion', describe: 'Each cast raises 2 hydras, up to 10, at half damage. Each bolt flies on past its first hit at 25%.', lean: 'horde', effects: { split: { into: 1, share: 0.25 } } },
    { id: 'champion', name: 'Champion', describe: 'Up to 3 hydras stand at once, each spitting at the toughest monster for 70% more damage.', lean: 'boss', effects: {} },
    { id: 'triHydra', name: 'Tri Hydra', describe: 'Its three heads spit fire, cold and lightning bolts in turn. The cold and lightning bolts deal 65% more damage.', lean: 'even', effects: {} },
  ],
  lightning: [
    { id: 'fork', name: 'Fork', describe: 'Each bolt forks in two at its target, each branch dealing 45% of its damage. It deals 20% less damage.', lean: 'horde', effects: { damage: 0.8 } },
    { id: 'thunderbolt', name: 'Thunderbolt', describe: 'Its bolts strike the toughest monster in reach from the sky, not in a line, and deal 15% more damage.', lean: 'boss', effects: {} },
    { id: 'firebrand', name: 'Firebrand', describe: 'Half its damage is fire damage, which hurts monsters immune to lightning.', lean: 'even', effects: half('fire') },
  ],
  teleport: [
    { id: 'arrivalNova', name: 'Arrival Nova', describe: "A ring of lightning bursts where you land, a Nova at Teleport's level. It takes 30% longer to recharge.", lean: 'horde', effects: { cooldown: 1.3 } },
    { id: 'frostStep', name: 'Frost Step', describe: 'Monsters near the spot you leave freeze for 0.25 seconds in Hell and Terror. It takes 30% longer to recharge.', lean: 'even', effects: { cooldown: 1.3 } },
    { id: 'rideTheBolt', name: 'Ride the Bolt', describe: "Monsters along your path take Lightning's damage at Teleport's level. It takes 30% longer to recharge.", lean: 'horde', effects: { cooldown: 1.3 } },
  ],
  frozenArmor: [
    { id: 'reactive', name: 'Reactive', describe: 'A hit on you sets off a frost nova that freezes for 0.5s, at most every 3s. Half as many blows and missiles miss.', lean: 'horde', effects: {}, byPlay: true },
    { id: 'lastStand', name: 'Last Stand', describe: 'Three times as many blows and missiles miss you below 35% life, and none above it.', lean: 'even', effects: {}, byPlay: true },
    { id: 'brittle', name: 'Brittle', describe: 'Monsters it freezes take 25% more damage while frozen, but stay frozen half as long.', lean: 'boss', effects: {}, byPlay: true },
  ],
  shiverArmor: [
    { id: 'reactive', name: 'Reactive', describe: 'A hit on you sets off a frost nova of 20% of its cold, at most every 1.5s, instead of hitting back. Half as many miss.', lean: 'horde', effects: {}, byPlay: true },
    { id: 'duel', name: 'Duel', describe: 'Elites and bosses that hit you take 2.5 times its cold, other monsters half.', lean: 'boss', effects: {}, byPlay: true },
    { id: 'lastStand', name: 'Last Stand', describe: 'Three times as many blows and missiles miss you below 35% life, and none above it.', lean: 'even', effects: {}, byPlay: true },
  ],
  chillingArmor: [
    { id: 'frostBarrage', name: 'Frost Barrage', describe: 'Each ice bolt it shoots back is 3 bolts in a fan, each dealing 45% of the damage.', lean: 'horde', effects: {}, byPlay: true },
    { id: 'duel', name: 'Duel', describe: 'Elites and bosses that hit or shoot you take 2.5 times its cold, other monsters half.', lean: 'boss', effects: {}, byPlay: true },
    { id: 'lastStand', name: 'Last Stand', describe: 'Three times as many blows and missiles miss you below 35% life, and none above it.', lean: 'even', effects: {}, byPlay: true },
  ],
  frostNova: [
    { id: 'echo', name: 'Echo', describe: 'A second ring follows 0.8 seconds later with 60% of the damage, chilling again. It takes 60% longer to recharge.', lean: 'even', effects: { cooldown: 1.6 } },
    { id: 'deepFreeze', name: 'Deep Freeze', describe: 'It freezes what it reaches for as long as it would chill, but its ring is 10% smaller.', lean: 'even', effects: { area: radius(0.9) } },
    { id: 'pulse', name: 'Pulse', describe: 'It casts 1.7 times as often, but each ring deals 55% of its damage.', lean: 'even', effects: { cooldown: 1 / 1.7, damage: 0.55 } },
  ],
  iceBlast: [
    { id: 'ricochet', name: 'Ricochet', describe: 'Each bolt bounces on to 2 more monsters, each bounce at half the last. It deals 35% less damage.', lean: 'horde', effects: { damage: 0.65, ricochet: { bounces: 2, falloff: 0.5 } }, byPlay: true },
    { id: 'glacier', name: 'Glacier', describe: 'Its bolts fly as one slow bolt with all their damage and 15% more, freezing twice as long.', lean: 'boss', effects: {} },
    { id: 'hellfrost', name: 'Hellfrost', describe: 'Half its damage is fire damage.', lean: 'even', effects: half('fire') },
  ],
  fireBall: [
    { id: 'cluster', name: 'Cluster', describe: 'Each burst throws 3 bomblets at the monsters around it, each dealing 45%. The burst deals 20% less damage.', lean: 'horde', effects: {} },
    { id: 'greatBall', name: 'Great Ball', describe: 'Its 3 balls fly as one slow ball with all their damage and 15% more.', lean: 'boss', effects: {} },
    { id: 'frostfire', name: 'Frostfire', describe: 'Half its damage is cold damage, which chills and hurts monsters immune to fire.', lean: 'even', effects: half('cold') },
  ],
  meteor: [
    { id: 'shower', name: 'Shower', describe: 'Up to 12 smaller meteors fall, one on each monster, each dealing 62% of the damage.', lean: 'horde', effects: {} },
    { id: 'comet', name: 'Comet', describe: 'All 3 meteors fall on the toughest monster in reach, in a wider crash, each dealing 55%.', lean: 'boss', effects: {} },
    { id: 'coldMeteor', name: 'Cold Meteor', describe: 'Half its damage is cold damage, which chills and hurts monsters immune to fire.', lean: 'even', effects: half('cold') },
  ],
  frozenOrb: [
    { id: 'shatter', name: 'Shatter', describe: 'Each shard splits in two when it hits, each with 50% of its damage. It deals 20% less damage.', lean: 'horde', effects: { damage: 0.8, split: { into: 2, share: 0.5 } } },
    { id: 'return', name: 'Return', describe: 'Halfway, the orb turns back to you, spraying shards all the way. Its shards deal 25% less damage.', lean: 'boss', effects: { damage: 0.75 } },
    { id: 'hellfrost', name: 'Hellfrost', describe: 'Half its damage is fire damage.', lean: 'even', effects: half('fire') },
  ],
  chainLightning: [
    { id: 'stormChain', name: 'Storm Chain', describe: 'Each bolt jumps 16 times instead of 8, farther, never to the same monster twice. It deals 32% less damage.', lean: 'horde', effects: { damage: 0.68 } },
    { id: 'tether', name: 'Tether', describe: 'One bolt strikes the toughest monster 5 times, the next once it dies, each chaining to 4 more. It deals 50% less damage.', lean: 'boss', effects: { damage: 0.5 } },
    { id: 'fireArc', name: 'Fire Arc', describe: 'Half its damage is fire damage.', lean: 'even', effects: half('fire') },
  ],
  thunderStorm: [
    { id: 'wider', name: 'Wider', describe: 'Each strike bursts twice as wide, but deals 35% less damage.', lean: 'horde', effects: { area: radius(2), damage: 0.65 } },
    { id: 'wrath', name: 'Wrath', describe: 'Its first strike always hits the toughest monster in reach. Its strikes cover 61% less ground but deal 40% more damage.', lean: 'boss', effects: { damage: 1.4 } },
    { id: 'frostStorm', name: 'Frost Storm', describe: 'Half its damage is cold damage, which chills and hurts monsters immune to lightning.', lean: 'even', effects: half('cold') },
  ],
  fireWall: [
    { id: 'frostfire', name: 'Frostfire', describe: 'Half its damage is cold damage, which chills and hurts monsters immune to fire.', lean: 'even', effects: half('cold') },
    { id: 'crossfire', name: 'Crossfire', describe: 'A second wall crosses the first, and each deals 55% of the damage.', lean: 'even', effects: {} },
    { id: 'pyre', name: 'Pyre', describe: 'A short wall of 5 flames rises on the toughest monster near you, with 50% more damage.', lean: 'boss', effects: { damage: 1.5 } },
  ],
  glacialSpike: [
    { id: 'avalanche', name: 'Avalanche', describe: 'Each burst throws 8 ice shards from its edge, each dealing 60% of the damage.', lean: 'horde', effects: {} },
    { id: 'icicle', name: 'Icicle', describe: 'Its burst is 25% narrower, but deals 15% more damage.', lean: 'boss', effects: { area: radius(0.75), damage: 1.15 } },
    { id: 'hellfrost', name: 'Hellfrost', describe: 'Half its damage is fire damage, which hurts monsters immune to cold.', lean: 'even', effects: half('fire') },
  ],
  blizzard: [
    { id: 'hailstorm', name: 'Hailstorm', describe: 'The storm follows the toughest monster of the pack in a tighter circle. It deals 15% less damage.', lean: 'boss', effects: { damage: 0.85 } },
    { id: 'mantle', name: 'Mantle', describe: 'The storm falls around you as you move. It deals 7% less damage.', lean: 'even', effects: { damage: 0.93 } },
    { id: 'vortex', name: 'Vortex', describe: "The storm's middle draws in the monsters around it, from farther and longer as Blizzard rises. It deals 8% less damage.", lean: 'horde', effects: { damage: 0.92 }, byPlay: true },
  ],
  // ——— Amazon (classes/amazon.ts does what an option's effects can't: its `option` reads) ———
  magicArrow: [
    { id: 'ricochet', name: 'Ricochet', describe: 'Each arrow bounces to 2 more monsters instead of flying on, each bounce dealing 80% of the last.', lean: 'horde', effects: { ricochet: { bounces: 2, falloff: 0.8 } } },
    { id: 'volley', name: 'Volley', describe: 'It fires 2 more arrows, but each deals 73% of the damage.', lean: 'even', effects: { damage: 0.73 } },
    { id: 'lance', name: 'Lance', describe: 'Its arrows fly as one big arrow at the toughest monster in range, for 90% of their total damage.', lean: 'even', effects: {} },
  ],
  fireArrow: [
    { id: 'trail', name: 'Trail', describe: 'Each arrow leaves burning ground along its flight for 1 second. It deals 40% less damage.', lean: 'even', effects: { damage: 0.6 } },
    { id: 'frostfire', name: 'Frostfire', describe: 'Half its damage is cold damage, which chills.', lean: 'even', effects: half('cold') },
    { id: 'kindle', name: 'Kindle', describe: 'Each hit on the same monster within 2 seconds adds 10% to the next, up to 50%. It deals 20% less damage.', lean: 'boss', effects: { damage: 0.8 } },
  ],
  coldArrow: [
    { id: 'split', name: 'Split', describe: 'Each arrow splits into 3 chilling shards on hit, each for 30% of its damage. It deals 10% less damage.', lean: 'horde', effects: { damage: 0.9, split: { into: 3, share: 0.3 } } },
    { id: 'frostbite', name: 'Frostbite', describe: 'Each arrow deals 40% more damage to a chilled monster and 20% less to the rest.', lean: 'even', effects: {} },
    { id: 'rimeTrail', name: 'Rime Trail', describe: 'Each arrow leaves a trail of frost that chills monsters as long as the arrow does. It deals 5% less damage.', lean: 'even', effects: { damage: 0.95 } },
  ],
  explodingArrow: [
    { id: 'cluster', name: 'Cluster', describe: 'Each blast throws 3 bomblets that burst a moment later for 45% of its damage. The blast deals 20% less.', lean: 'even', effects: {} },
    { id: 'focused', name: 'Focused', describe: 'Its blast is 40% narrower, and it deals 35% more damage.', lean: 'boss', effects: { area: radius(0.6), damage: 1.35 } },
    { id: 'frostfire', name: 'Frostfire', describe: 'Half its damage is cold damage, which chills and hurts monsters immune to fire.', lean: 'even', effects: half('cold') },
  ],
  multipleShot: [
    { id: 'ring', name: 'Full Circle', describe: 'Its arrows fly out in a full circle around you and deal 85% more damage.', lean: 'horde', effects: { damage: 1.85 } },
    { id: 'narrow', name: 'Narrow', describe: 'Its arrows fly in a tight fan, most of them into the target. It deals 5% less damage.', lean: 'boss', effects: { damage: 0.95 } },
    { id: 'return', name: 'Return', describe: 'Each arrow flies out through every monster and back, hitting again. It deals 35% less damage.', lean: 'even', effects: { damage: 0.65 } },
  ],
  guidedArrow: [
    { id: 'flock', name: 'Flock', describe: 'It fires 3 more arrows, but each deals 55% of the damage.', lean: 'even', effects: { damage: 0.55 } },
    { id: 'bounty', name: 'Bounty', describe: 'Its arrows hunt the toughest monsters in range instead of the nearest. It deals 12% more damage.', lean: 'boss', effects: { damage: 1.12 } },
    { id: 'venom', name: 'Venom', describe: 'Half its damage is poison damage. It deals 45% more damage.', lean: 'even', effects: { ...half('poison'), damage: 1.45 } },
  ],
  jab: [
    { id: 'cleave', name: 'Cleave', describe: 'Each thrust also strikes the monsters beside its target for 20% of its damage. It deals 20% less damage.', lean: 'horde', effects: { damage: 0.8 } },
    { id: 'stormEdge', name: 'Storm Edge', describe: 'Half its damage is lightning damage.', lean: 'even', effects: half('lightning') },
    { id: 'heavy', name: 'Heavy', describe: 'It thrusts twice instead of 3 times, but each thrust deals 50% more damage.', lean: 'even', effects: { damage: 1.5 } },
  ],
  powerStrike: [
    { id: 'arc', name: 'Arc', describe: 'Its lightning also leaps to the nearest other monster for half the damage. The thrust deals 25% less damage.', lean: 'horde', effects: {} },
    { id: 'frostEdge', name: 'Frost Edge', describe: 'Half its damage is cold damage, which chills and hurts monsters immune to lightning.', lean: 'even', effects: half('cold') },
    { id: 'overcharge', name: 'Overcharge', describe: 'Each strike on the same monster within 2 seconds adds 10% to the next, up to 50%. It deals 20% less damage.', lean: 'boss', effects: { damage: 0.8 } },
  ],
  poisonJavelin: [
    { id: 'lob', name: 'Lob', describe: 'Each javelin leaves a cloud 3 times as wide where it lands, for 3 seconds, with 30% more poison. It leaves no trail.', lean: 'horde', effects: {} },
    { id: 'venomTip', name: 'Venom Tip', describe: 'Each javelin deals 40% more poison to the monster it strikes. It leaves no trail.', lean: 'even', effects: {} },
    { id: 'blight', name: 'Blight', describe: 'Its clouds burn with fire damage instead of poisoning.', lean: 'even', effects: {} },
  ],
  impale: [
    { id: 'skewer', name: 'Skewer', describe: 'The thrust also strikes the monsters just behind its target for 6% of its damage. It deals 15% less damage.', lean: 'horde', effects: { damage: 0.85 } },
    { id: 'venomTip', name: 'Venom Tip', describe: 'Half its damage is poison damage. It deals 8% more damage.', lean: 'even', effects: { ...half('poison'), damage: 1.08 } },
    { id: 'slayer', name: 'Slayer', describe: 'It deals 40% more damage to elites and bosses, and 30% less to the rest.', lean: 'boss', effects: {} },
  ],
  lightningBolt: [
    { id: 'fork', name: 'Fork', describe: 'It forks into 3 bolts at the first monster it hits, each for 25% of its damage. It deals 10% less damage.', lean: 'horde', effects: { damage: 0.9 } },
    { id: 'frostJavelin', name: 'Frost Javelin', describe: 'Half its damage is cold damage, which chills and hurts monsters immune to lightning.', lean: 'even', effects: half('cold') },
    { id: 'thunderbolt', name: 'Thunderbolt', describe: 'Its lightning strikes the toughest monsters in range from the sky and bursts around them. It deals 30% more damage.', lean: 'boss', effects: {} },
  ],
  valkyrie: [
    { id: 'shieldmaidens', name: 'Shieldmaidens', describe: '3 Valkyries fight at your side, each dealing 40% of the damage.', lean: 'horde', effects: { damage: 0.4 }, byPlay: true },
    { id: 'lure', name: 'Lure', describe: 'The monsters around each Valkyrie are drawn in to it, from farther as the skill rises, as a Grim Ward draws them.', lean: 'horde', effects: {}, byPlay: true },
    { id: 'frostMaiden', name: 'Frost Maiden', describe: 'Half her damage is cold damage, which chills and hurts monsters immune to physical damage. She deals 45% more.', lean: 'even', effects: { ...half('cold'), damage: 1.45 }, byPlay: true },
  ],
  iceArrow: [
    { id: 'shatter', name: 'Shatter', describe: 'A monster it kills or that dies frozen bursts into 4 ice shards, each for 38% of its damage. It freezes for 0.8s.', lean: 'horde', effects: {} },
    { id: 'deepFreeze', name: 'Deep Freeze', describe: 'Its arrows go for the toughest monsters first and freeze them for 2.4 seconds. It deals 15% more damage.', lean: 'boss', effects: { damage: 1.15 } },
    { id: 'frostburn', name: 'Frostburn', describe: 'Half its damage is fire damage, which hurts monsters immune to cold. Its freeze is 40% shorter.', lean: 'even', effects: half('fire') },
  ],
  strafe: [
    { id: 'hail', name: 'Hail', describe: 'It fires 18 arrows instead of 12, but each deals 75% of the damage.', lean: 'even', effects: { damage: 0.75 } },
    { id: 'bullseye', name: 'Bullseye', describe: 'When an elite or boss is in range, all 12 arrows fly at it. It deals 12% more damage.', lean: 'boss', effects: { damage: 1.12 } },
    { id: 'frostVolley', name: 'Frost Volley', describe: 'Half its damage is cold damage, which chills and hurts monsters immune to physical damage. It deals 45% more damage.', lean: 'even', effects: { ...half('cold'), damage: 1.45 } },
  ],
  fend: [
    { id: 'spearwind', name: 'Spearwind', describe: 'Each thrust deals 25% less damage, but also strikes the monsters just behind its target for 7%.', lean: 'horde', effects: {} },
    { id: 'onslaught', name: 'Onslaught', describe: 'It ends with one more thrust at the toughest monster in reach. The other thrusts deal 10% less damage.', lean: 'boss', effects: {} },
    { id: 'stormEdge', name: 'Storm Edge', describe: 'Half its damage is lightning damage.', lean: 'even', effects: half('lightning') },
  ],
  chargedStrike: [
    { id: 'arc', name: 'Arc', describe: "Its lightning also leaps to the 2 nearest other monsters for 30% of the thrust's damage.", lean: 'horde', effects: {} },
    { id: 'grounded', name: 'Grounded', describe: "The monster it strikes takes 12% of its 7 bolts' damage again 0.5 seconds later.", lean: 'boss', effects: {} },
    { id: 'frostCharge', name: 'Frost Charge', describe: 'Half its damage is cold damage, which chills and hurts monsters immune to lightning.', lean: 'even', effects: half('cold') },
  ],
  lightningStrike: [
    { id: 'branching', name: 'Branching', describe: 'Its lightning splits in two at every jump, 3 times, up to 14 monsters, but each jump deals 60% of the damage.', lean: 'horde', effects: {} },
    { id: 'grounding', name: 'Grounding', describe: 'With no monster to jump to, its lightning strikes the same one 3 times for 12% each. It deals 10% less damage.', lean: 'boss', effects: { damage: 0.9 } },
    { id: 'frostEdge', name: 'Frost Edge', describe: 'Half its damage is cold damage, which chills and hurts monsters immune to lightning.', lean: 'even', effects: half('cold') },
  ],
  plagueJavelin: [
    { id: 'lingering', name: 'Lingering', describe: 'Each burst leaves a cloud as wide as itself for 4 seconds, with 30% more poison.', lean: 'horde', effects: {} },
    { id: 'concentrated', name: 'Concentrated', describe: 'Each burst is half as wide with 80% more poison. It leaves no trail.', lean: 'boss', effects: {} },
    { id: 'pyre', name: 'Pyre', describe: 'Its trail and burst burn with fire damage instead of poisoning, which hurts monsters immune to poison.', lean: 'even', effects: {} },
  ],
  lightningFury: [
    { id: 'chain', name: 'Chain', describe: 'Its lightning chains from monster to monster instead of forking out from where the javelin strikes.', lean: 'even', effects: {} },
    { id: 'thunderstrike', name: 'Thunderstrike', describe: 'Its lightning forks to 5 monsters instead of 10, but each javelin deals 50% more damage.', lean: 'boss', effects: {} },
    { id: 'frostFury', name: 'Frost Fury', describe: 'Half its damage is cold damage, which chills and hurts monsters immune to lightning.', lean: 'even', effects: half('cold') },
  ],
  freezingArrow: [
    { id: 'frostField', name: 'Frost Field', describe: "Each burst leaves frost on the ground for 2 seconds, dealing 40% of the burst's damage a second.", lean: 'boss', effects: {} },
    { id: 'focused', name: 'Focused', describe: 'Each burst is 30% narrower and freezes monsters solid for 1 second. It deals 25% more damage.', lean: 'boss', effects: { area: 0.5, damage: 1.25 } },
    { id: 'frostfire', name: 'Frostfire', describe: 'Half its damage is fire damage, which hurts monsters immune to cold.', lean: 'even', effects: half('fire') },
  ],
  immolationArrow: [
    { id: 'firestorm', name: 'Firestorm', describe: 'It leaves burning ground twice the size for 4 seconds instead of 3. The blast deals 30% less damage.', lean: 'even', effects: {} },
    { id: 'pyre', name: 'Pyre', describe: "Fire clings to the monster it strikes for 3 seconds, burning for 25% of the ground's damage.", lean: 'boss', effects: {} },
    { id: 'frostfire', name: 'Frostfire', describe: 'Half its damage is cold damage, which chills.', lean: 'even', effects: half('cold') },
  ],
  seekerArrow: [
    { id: 'swarm', name: 'Swarm', describe: 'It fires 8 arrows instead of 4, but each deals 57% of the damage.', lean: 'even', effects: {} },
    { id: 'fixation', name: 'Fixation', describe: 'Each arrow comes back round to strike its first target once more. It deals 30% less damage.', lean: 'boss', effects: { damage: 0.7 } },
    { id: 'blackArrow', name: 'Black Arrow', describe: 'Half its damage is magic damage. It deals 15% more damage.', lean: 'even', effects: { ...half('magic'), damage: 1.15 } },
  ],
  // ——— Assassin (classes/assassin.ts does what an option's effects can't: its `option` reads) ———
  fireTrauma: [
    { id: 'cluster', name: 'Cluster', describe: 'Each bomb bursts for 70% and scatters 3 bomblets around it that burst for 45% each.', lean: 'horde', effects: {} },
    { id: 'napalm', name: 'Napalm', describe: 'Each bomb bursts for 60% and leaves the ground burning for 50% more over 2 seconds.', lean: 'even', effects: {} },
    { id: 'sticky', name: 'Sticky', describe: 'The bomb sticks to the toughest monster and bursts on it a moment later for 200%. It takes 80% longer to recharge.', lean: 'boss', effects: { cooldown: 1.8 } },
  ],
  shockField: [
    { id: 'wideNet', name: 'Wide Net', describe: 'It throws 2 more webs, spread wider, but each deals 80% of the damage.', lean: 'horde', effects: {} },
    { id: 'creeping', name: 'Creeping', describe: 'Each web crawls onto the nearest monster, stays with the pack and deals 20% more damage.', lean: 'even', effects: {} },
    { id: 'snare', name: 'Snare', describe: 'One wider web lands under the toughest monster. It deals 10% more than all the webs together and chills.', lean: 'boss', effects: {} },
  ],
  chargedBoltSentry: [
    { id: 'legion', name: 'Legion', describe: 'Each throw sets 2 sentries, but each bolt deals 80% of the damage.', lean: 'horde', effects: {} },
    { id: 'overload', name: 'Overload', describe: "When the sentry ends, it fires a ring of 16 charged bolts, each for 10% of a bolt's damage.", lean: 'even', effects: {} },
    { id: 'lance', name: 'Lance', describe: 'Each burst is one straight charged bolt with 4 times the damage.', lean: 'even', effects: {} },
  ],
  bladeSentinel: [
    { id: 'twin', name: 'Twin', describe: 'It sends out 2 blades, each dealing 95% of the damage and each counting as one of your traps.', lean: 'even', effects: {} },
    { id: 'orbit', name: 'Orbit', describe: 'The blade circles you instead of going to the pack, and deals 20% more damage.', lean: 'horde', effects: {} },
    { id: 'keenEdge', name: 'Keen Edge', describe: 'Each cut deals 20% more to elites and bosses and 40% less to other monsters.', lean: 'boss', effects: {} },
  ],
  tigerStrike: [
    { id: 'shockwave', name: 'Shockwave', describe: 'The release deals 70% to its target and 42% to the 4 nearest monsters around it.', lean: 'horde', effects: {} },
    { id: 'pounce', name: 'Pounce', describe: 'Half its damage is lightning damage, which hurts monsters immune to physical damage. It deals 22% less.', lean: 'even', effects: half('lightning') },
    { id: 'patience', name: 'Patience', describe: 'It holds up to 6 charges and releases them on the seventh blow.', lean: 'boss', effects: {} },
  ],
  cobraStrike: [
    { id: 'spit', name: 'Spit', describe: 'The drain also hits the 4 nearest monsters around its target, for 25% each.', lean: 'horde', effects: {} },
    { id: 'quickDrain', name: 'Quick Drain', describe: 'It drains every third blow instead of every fourth, each drain as hard and healing as much.', lean: 'even', effects: {} },
    { id: 'fang', name: 'Fang', describe: 'The drain deals 80% more to elites and bosses and 40% less to other monsters.', lean: 'boss', effects: {} },
  ],
  fistsOfFire: [
    { id: 'flare', name: 'Flare', describe: 'The fire burst is twice as wide, but deals 20% less damage.', lean: 'even', effects: {} },
    { id: 'embers', name: 'Embers', describe: 'Each of the first 3 blows bursts in fire for 35% of the burst. The fourth sets the ground burning without a burst.', lean: 'even', effects: {} },
    { id: 'sear', name: 'Sear', describe: 'The fourth blow sets the ground under its target burning 2.6 times as hard, instead of bursting in fire.', lean: 'boss', effects: {} },
  ],
  dragonTalon: [
    { id: 'sweep', name: 'Sweep', describe: 'Each kick also hits the 2 nearest monsters beside its target for 12%.', lean: 'horde', effects: {} },
    { id: 'emberHeel', name: 'Ember Heel', describe: 'Half its damage is fire damage, and it deals 25% less.', lean: 'even', effects: half('fire') },
    { id: 'crack', name: 'Crack', describe: 'Each kick makes its target take 8% more damage for 4 seconds, up to 40%. Kicks deal 15% less.', lean: 'boss', effects: {} },
  ],
  psychicHammer: [
    { id: 'quake', name: 'Quake', describe: 'Each blow also hits the 2 nearest monsters around its target for 15%.', lean: 'horde', effects: {} },
    { id: 'echo', name: 'Echo', describe: 'Each blow lands again a moment later for 40% of it. It deals 30% less damage.', lean: 'even', effects: {} },
    { id: 'maul', name: 'Maul', describe: 'One blow hits the toughest monster for 110% of all the blows together, without knocking it back.', lean: 'boss', effects: {} },
  ],
  cloakOfShadows: [
    { id: 'night', name: 'Night', describe: 'It reaches 60% farther, but lasts 40% less time.', lean: 'horde', effects: {}, byPlay: true },
    { id: 'shroud', name: 'Shroud', describe: 'It reaches half as far but moves with you, blinding each monster that walks in.', lean: 'even', effects: {}, byPlay: true },
    { id: 'mark', name: 'Mark', describe: 'It blinds only the toughest monster, for twice as long, and doubles the extra damage it takes.', lean: 'boss', effects: {}, byPlay: true },
  ],
  shadowWarrior: [
    { id: 'legion', name: 'Legion', describe: 'Two shadows fight beside you, each with 60% of the damage and 60% of the life.', lean: 'horde', effects: {} },
    { id: 'martyr', name: 'Martyr', describe: "Your shadow has 30% less life. When slain, it deals 4 blows' damage to all monsters around it.", lean: 'even', effects: {}, byPlay: true },
    { id: 'stalker', name: 'Stalker', describe: 'Your shadow hunts the toughest monster near you and deals 35% more damage.', lean: 'boss', effects: {} },
  ],
  wakeOfFireSentry: [
    { id: 'ring', name: 'Full Circle', describe: 'Each wave is a full circle of 14 flames, but deals 35% less damage.', lean: 'horde', effects: {} },
    { id: 'overload', name: 'Overload', describe: 'It sends out 4 waves instead of 5, then bursts in a fire nova for half a wave as it ends.', lean: 'even', effects: {} },
    { id: 'tightWave', name: 'Tight Wave', describe: 'Each wave is 3 flames in a narrow line, each burning for 45% of the damage.', lean: 'boss', effects: {} },
  ],
  infernoSentry: [
    { id: 'fan', name: 'Fan', describe: 'It breathes 3 streams of fire in a narrow fan, each dealing 37% of the damage.', lean: 'even', effects: {} },
    { id: 'brazier', name: 'Brazier', describe: 'The trap rides at your shoulder instead of standing near the pack.', lean: 'even', effects: {} },
    { id: 'blowtorch', name: 'Blowtorch', describe: "The trap lands at the toughest monster's feet, and its fire reaches half as far.", lean: 'even', effects: {} },
  ],
  lightningSentry: [
    { id: 'fork', name: 'Fork', describe: 'Each shot is 3 lines of lightning in a 40° fan, each dealing 31% of the damage.', lean: 'even', effects: {} },
    { id: 'overload', name: 'Overload', describe: 'When the sentry ends, it bursts in a lightning nova for 30% of a shot.', lean: 'even', effects: {} },
    { id: 'hunter', name: 'Hunter', describe: 'Each shot goes at the toughest monster in range, but deals 5% less damage.', lean: 'even', effects: {} },
  ],
  deathSentry: [
    { id: 'chainBlast', name: 'Chain Blast', describe: 'It blows up 2 corpses each shot, each for 60% of the damage.', lean: 'horde', effects: {}, byPlay: true },
    { id: 'pyre', name: 'Pyre', describe: 'It fires one shot fewer. As it ends, it blows up a corpse and bursts in a lightning nova for 60% of a shot.', lean: 'even', effects: {} },
    { id: 'overcharge', name: 'Overcharge', describe: 'It blows up no corpses, but each shot goes at the toughest monster in range for 15% more.', lean: 'boss', effects: {} },
  ],
  bladeFury: [
    { id: 'hail', name: 'Hail', describe: 'It throws 10 blades instead of 6, each dealing 62% of the damage.', lean: 'even', effects: {} },
    { id: 'return', name: 'Return', describe: 'The blades fly a third as far, through every monster and back, but each hit deals 42% of the damage.', lean: 'even', effects: {} },
    { id: 'bullseye', name: 'Bullseye', describe: 'All 6 blades fly at an elite or boss in range when there is one, and deal 12% more damage.', lean: 'boss', effects: {} },
  ],
  bladeShield: [
    { id: 'storm', name: 'Storm', describe: 'The spinning blades reach twice as far, but cut for 45% less damage.', lean: 'horde', effects: {} },
    { id: 'burst', name: 'Burst', describe: 'It lasts 7 seconds. As it ends or is cast again, 24 blades fly out in a ring, each for 120% of a thrown blade.', lean: 'even', effects: {} },
    { id: 'hunt', name: 'Hunt', describe: 'Its thrown blades fly at the toughest monster near you and deal 20% more damage.', lean: 'boss', effects: {} },
  ],
  royalStrike: [
    { id: 'tempest', name: 'Tempest', describe: 'Its blows let go chain lightning and chaos ice in turn, and every fourth a meteor. Each deals 15% less.', lean: 'horde', effects: {} },
    { id: 'rebirth', name: 'Rebirth', describe: "The first 3 blows let go nothing, and the fourth lets go all four blows' meteor, lightning and ice at once, at 110%.", lean: 'even', effects: {} },
    { id: 'ember', name: 'Ember', describe: 'Every blow lets go a meteor, at 40% of its damage.', lean: 'boss', effects: {} },
  ],
  clawsOfThunder: [
    { id: 'chain', name: 'Chain', describe: "The release's lightning arcs on to 6 more monsters at 90%, and its nova deals 20% less.", lean: 'even', effects: {} },
    { id: 'static', name: 'Static', describe: 'Each of the first 3 blows zaps the nearest other monster for 20% of the release.', lean: 'even', effects: {} },
    { id: 'thunderclap', name: 'Thunderclap', describe: "The release's lightning and charged bolts deal twice the damage, and its nova half.", lean: 'boss', effects: {} },
  ],
  bladesOfIce: [
    { id: 'shards', name: 'Shards', describe: 'The release also throws 8 ice shards out of its target, each dealing 70% as physical damage.', lean: 'horde', effects: {} },
    { id: 'frostfire', name: 'Frostfire', describe: 'Half its damage is fire damage, which hurts monsters immune to cold. It deals 10% less.', lean: 'even', effects: half('fire') },
    { id: 'deepCold', name: 'Deep Cold', describe: 'The release deals at least 22% more to its target and 35% less to the monsters around it. It makes no ice cubes.', lean: 'boss', effects: {} },
  ],
  dragonClaw: [
    { id: 'cleave', name: 'Cleave', describe: 'Both blows also hit the 2 nearest monsters beside its target for 1.5%.', lean: 'horde', effects: {} },
    { id: 'stormClaw', name: 'Storm Claw', describe: 'Half its damage is lightning damage, which hurts monsters immune to physical damage. It deals 25% less.', lean: 'even', effects: half('lightning') },
    { id: 'slayer', name: 'Slayer', describe: 'Its blows deal 20% more to elites and bosses and 40% less to other monsters.', lean: 'boss', effects: {} },
  ],
  dragonTail: [
    { id: 'wideTail', name: 'Wide Tail', describe: 'Its fire bursts 80% wider, but deals 5% less damage.', lean: 'horde', effects: {} },
    { id: 'searing', name: 'Searing', describe: 'Its fire also burns on its target for 2 seconds, for 25% more damage.', lean: 'even', effects: {} },
    { id: 'focusedTail', name: 'Focused Tail', describe: 'Its fire bursts half as wide, but deals 70% more damage.', lean: 'boss', effects: {} },
  ],
  dragonFlight: [
    { id: 'arrival', name: 'Arrival', describe: 'The kick deals 20% less, but also hits the 4 nearest monsters around its target for 9%.', lean: 'horde', effects: {} },
    { id: 'twinKick', name: 'Twin Kick', describe: 'It kicks twice, each kick dealing 55% of the damage.', lean: 'even', effects: {} },
    { id: 'hunter', name: 'Hunter', describe: 'It flies first to an elite or boss in a wider range, kicking for 30% more. Its other kicks deal 10% less.', lean: 'boss', effects: {} },
  ],
  mindBlast: [
    { id: 'compel', name: 'Compel', describe: 'No stun and 25% less damage, but it draws in the monsters around you, farther and longer as it rises.', lean: 'horde', effects: {}, byPlay: true },
    { id: 'echo', name: 'Echo', describe: 'It blasts twice, a second apart, for 66% then 33% of the damage. Each blast stuns for 1 second.', lean: 'even', effects: {} },
    { id: 'focus', name: 'Focus', describe: 'A tight blast on the toughest monster deals 70% more damage and stuns for 3 seconds.', lean: 'boss', effects: {} },
  ],
  shadowMaster: [
    { id: 'legion', name: 'Legion', describe: 'Two shadow masters fight beside you, each with 60% of the damage and 50% of the life.', lean: 'horde', effects: {} },
    { id: 'martyr', name: 'Martyr', describe: 'When slain, your shadow master lets go its fire, lightning and ice bursts at once.', lean: 'even', effects: {}, byPlay: true },
    { id: 'stalker', name: 'Stalker', describe: 'Your shadow master hunts the toughest monster near you and deals 35% more damage.', lean: 'boss', effects: {} },
  ],
  // ——— Druid (classes/druid.ts does what an option's effects can't: its `option` reads) ———
  firestorm: [
    { id: 'wildfire', name: 'Wildfire', describe: 'It sends 5 fire trails instead of 3 in a wider fan, each dealing 30% less damage.', lean: 'horde', effects: {} },
    { id: 'firewall', name: 'Firewall', describe: 'It sends one fire trail instead of 3, at the toughest monster, twice as wide and dealing 65% more damage.', lean: 'even', effects: {} },
    { id: 'frostfire', name: 'Frostfire', describe: 'Half its damage is cold damage, which chills.', lean: 'even', effects: half('cold') },
  ],
  arcticBlast: [
    { id: 'wideBlast', name: 'Wide Blast', describe: 'Each blast has 7 shards instead of 5, in a fan twice as wide, each dealing 20% less damage.', lean: 'horde', effects: {} },
    { id: 'iceLance', name: 'Ice Lance', describe: "Each blast is one lance that flies twice as far, deals 4.6 times a shard's damage and stuns for 0.4 seconds.", lean: 'even', effects: {} },
    { id: 'dragonBreath', name: 'Dragon Breath', describe: 'Half its damage is fire damage, which hurts monsters immune to cold. Each shard leaves a small fire where it ends.', lean: 'even', effects: half('fire') },
  ],
  eruption: [
    { id: 'wideFissure', name: 'Wide Fissure', describe: 'It erupts over twice the ground, with 75% more bursts.', lean: 'horde', effects: {} },
    { id: 'rift', name: 'Rift', describe: 'It erupts under the toughest monster, a little tighter, each burst dealing 10% more damage.', lean: 'boss', effects: {} },
    { id: 'quake', name: 'Quake', describe: 'It erupts around you as you move, for 3 seconds instead of 1.6, each burst dealing 45% less damage.', lean: 'even', effects: {} },
  ],
  twister: [
    { id: 'gale', name: 'Gale', describe: "It sends twice as many faster twisters that don't stun, each dealing 45% less damage.", lean: 'horde', effects: {} },
    { id: 'dustDevil', name: 'Dust Devil', describe: 'It sends one large twister that deals 3.7 times the damage and stuns for 1 second instead of 0.5.', lean: 'even', effects: {} },
    { id: 'vortex', name: 'Vortex', describe: 'Each twister pulls nearby monsters toward it instead of stunning, and deals 38% less damage.', lean: 'horde', effects: {} },
  ],
  raven: [
    { id: 'murder', name: 'Murder', describe: 'It keeps up to 9 ravens, each pecking for 42% less damage.', lean: 'even', effects: {} },
    { id: 'nightwing', name: 'Nightwing', describe: 'It keeps one raven with 3 times the life and 4.6 times the damage, which pecks until it dies.', lean: 'even', effects: {} },
    { id: 'blinding', name: 'Blinding', describe: 'Each peck stops the monster attacking for 2 seconds, and the ravens deal 3% less damage.', lean: 'even', effects: {} },
  ],
  plaguePoppy: [
    { id: 'thicket', name: 'Thicket', describe: 'It raises 50% more creepers, each with 30% of the poison and life.', lean: 'boss', effects: {} },
    { id: 'strangler', name: 'Strangler', describe: 'It raises one creeper with 4.5 times the poison, whose bite stuns for 1 second.', lean: 'horde', effects: {} },
    { id: 'spores', name: 'Spores', describe: 'Each bite also poisons up to 3 monsters near its target at 3% of its poison, but its own poison is 15% less.', lean: 'even', effects: {} },
  ],
  oakSage: [
    { id: 'deepRoots', name: 'Deep Roots', describe: 'Its life bonus is twice as much while you are below half life, and half as much above.', lean: 'even', effects: {}, byPlay: true },
    { id: 'sap', name: 'Sap', describe: 'It adds no maximum life, but heals you 2% of your maximum life each second.', lean: 'even', effects: {}, byPlay: true },
    { id: 'heartwood', name: 'Heartwood', describe: 'Your summons get its life bonus in full, and you get half.', lean: 'even', effects: {}, byPlay: true },
  ],
  wearwolf: [
    { id: 'rend', name: 'Rend', describe: 'The claw sweeps all around you instead of to one side, and deals 35% less damage.', lean: 'horde', effects: {} },
    { id: 'jugular', name: 'Jugular', describe: 'Each claw deals 20% more damage and its target takes twice the Rabies poison, but the sweep is halved.', lean: 'boss', effects: {} },
    { id: 'stormClaws', name: 'Storm Claws', describe: 'Half its damage is lightning damage, and it deals 5% more damage.', lean: 'even', effects: half('lightning') },
  ],
  wearbear: [
    { id: 'wideSwipe', name: 'Wide Swipe', describe: 'Each blow splashes twice as wide at 50% of its damage instead of 60%, and deals 10% less.', lean: 'horde', effects: {} },
    { id: 'crushing', name: 'Crushing', describe: "Each blow deals 20% more damage, stuns for 0.3 seconds and doubles its target's Rabies, but its splash is halved.", lean: 'boss', effects: {} },
    { id: 'thickHide', name: 'Thick Hide', describe: 'You take 40% less damage, but each swing takes 25% longer.', lean: 'even', effects: {}, byPlay: true },
  ],
  moltenBoulder: [
    { id: 'avalanche', name: 'Avalanche', describe: "It rolls 4 smaller boulders in a fan, each dealing 40% less damage, and they don't burst.", lean: 'even', effects: {} },
    { id: 'magmaCore', name: 'Magma Core', describe: 'It rolls one huge boulder at half speed that bursts twice as wide and deals 5% more damage.', lean: 'boss', effects: {} },
    { id: 'rebound', name: 'Rebound', describe: "Each boulder rolls 40% as far, then back toward you, hitting again. It deals 48% less damage and doesn't burst.", lean: 'even', effects: {} },
  ],
  volcano: [
    { id: 'lavaBombs', name: 'Lava Bombs', describe: 'Its rocks burst over nearly twice the area, each dealing 20% less damage.', lean: 'horde', effects: {} },
    { id: 'caldera', name: 'Caldera', describe: 'It rises under the toughest monster, its rocks falling close around it, each dealing 15% less damage.', lean: 'boss', effects: {} },
    { id: 'lavaFlow', name: 'Lava Flow', describe: 'Each rock leaves burning ground for 2 seconds, but deals 25% less damage.', lean: 'even', effects: {} },
  ],
  armageddon: [
    { id: 'scorchedEarth', name: 'Scorched Earth', describe: 'Its rocks fall on any monster nearby and each leaves fire, but they deal 20% less damage.', lean: 'even', effects: {} },
    { id: 'wrath', name: 'Wrath', describe: 'Every rock falls on an elite or boss when one is near, and the rocks deal 12% more damage.', lean: 'boss', effects: {} },
    { id: 'hailstorm', name: 'Hailstorm', describe: 'Half its damage is cold, which chills and hits fire immunes, and it deals 8% more damage.', lean: 'even', effects: { ...half('cold'), damage: 1.08 } },
  ],
  tornado: [
    { id: 'maelstrom', name: 'Maelstrom', describe: 'Each tornado pulls nearby monsters toward it instead of stunning, and deals 40% less damage.', lean: 'horde', effects: {} },
    { id: 'eyeOfTheStorm', name: 'Eye of the Storm', describe: 'A tornado that reaches an elite or boss stays on it, striking for 5% of its damage every 0.4 seconds.', lean: 'boss', effects: {} },
    { id: 'firenado', name: 'Firenado', describe: 'Half its damage is fire damage, and each tornado leaves flames behind it for 1 second.', lean: 'even', effects: half('fire') },
  ],
  hurricane: [
    { id: 'galeForce', name: 'Gale Force', describe: 'The storm reaches 50% farther, but deals 10% less damage.', lean: 'even', effects: {} },
    { id: 'eyeWall', name: 'Eye Wall', describe: 'The storm reaches half as far for 20% more damage, and its eye draws in the monsters around you, farther as it rises.', lean: 'horde', effects: {}, byPlay: true },
    { id: 'squall', name: 'Squall', describe: "The storm strikes every 2 seconds for 2 seconds' damage, knocking monsters back, those near its edge out of it.", lean: 'even', effects: {} },
  ],
  summonSpiritWolf: [
    { id: 'legion', name: 'Legion', describe: 'It raises up to 9 spirit wolves instead of 5, each with 38% less damage and life.', lean: 'even', effects: {} },
    { id: 'champion', name: 'Champion', describe: 'It raises 2 spirit wolves instead of 5, each with 2.5 times the damage and life.', lean: 'even', effects: {} },
    { id: 'frostWolves', name: 'Frost Wolves', describe: "Half the wolves' damage is cold damage, which chills, and they deal 35% more.", lean: 'even', effects: half('cold') },
  ],
  summonFenris: [
    { id: 'legion', name: 'Legion', describe: 'It raises up to 6 dire wolves instead of 3, each biting for half the damage.', lean: 'even', effects: {} },
    { id: 'fenris', name: 'Fenris', describe: 'It raises one dire wolf with 3.4 times the damage and life, whose bites stun for 0.3 seconds.', lean: 'even', effects: {} },
    { id: 'frenzied', name: 'Frenzied', describe: 'The dire wolves bite 30% faster, each bite dealing 25% less damage.', lean: 'even', effects: {} },
  ],
  summonGrizzly: [
    { id: 'wildPack', name: 'Wild Pack', describe: '5 more spirit wolves and 3 more dire wolves come instead of the grizzly, and the pack keeps its damage bonus.', lean: 'even', effects: {} },
    { id: 'alpha', name: 'Alpha', describe: 'Only the grizzly and ravens come, and its swipe deals 2.5 times the damage and stuns for 0.5 seconds.', lean: 'boss', effects: {} },
    { id: 'rabidPack', name: 'Rabid Pack', describe: 'Each wolf bite and grizzly swipe also poisons, spreading as Rabies does, but deals 20% less damage.', lean: 'even', effects: {} },
  ],
  cycleOfLife: [
    { id: 'corpseBloom', name: 'Corpse Bloom', describe: 'Each corpse it eats also poisons the monsters around it, but heals you half as much.', lean: 'horde', effects: {}, byPlay: true },
    { id: 'nourish', name: 'Nourish', describe: 'Each corpse it eats also heals your summons 4% of their maximum life.', lean: 'even', effects: {}, byPlay: true },
    { id: 'hoard', name: 'Hoard', describe: "Above 35% life, it saves each corpse's heal, up to 5, and gives them all at once below 35%.", lean: 'even', effects: {}, byPlay: true },
  ],
  vines: [
    { id: 'sunburst', name: 'Sunburst', describe: 'Each corpse it eats also bursts in fire around it, but speeds recharge 3% instead of 6%.', lean: 'horde', effects: {}, byPlay: true },
    { id: 'longDay', name: 'Long Day', describe: 'Each corpse it eats speeds recharge for 15 seconds instead of 5, up to 18% instead of 30%.', lean: 'boss', effects: {}, byPlay: true },
    { id: 'stillness', name: 'Stillness', describe: 'Each second you stand still speeds recharge 6%, up to 30%, until you move. The Solar Creeper eats no corpses.', lean: 'even', effects: {}, byPlay: true },
  ],
  heartOfWolverine: [
    { id: 'packHeart', name: 'Pack Heart', describe: 'Its damage bonus grows with the monsters near you, from half alone to 1.5 times at 15 or more.', lean: 'horde', effects: {}, byPlay: true },
    { id: 'huntersHeart', name: "Hunter's Heart", describe: 'Its damage bonus is 1.6 times with an elite or boss near you, and 0.6 times without.', lean: 'boss', effects: {}, byPlay: true },
    { id: 'loneWolf', name: 'Lone Wolf', describe: 'Its damage bonus is 1.8 times on your blows, and none on your summons.', lean: 'even', effects: {}, byPlay: true },
  ],
  spiritOfBarbs: [
    { id: 'thornNova', name: 'Thorn Nova', describe: 'The damage it returns is saved and let out every 2 seconds in a nova around you.', lean: 'horde', effects: {}, byPlay: true },
    { id: 'vengeance', name: 'Vengeance', describe: 'It returns 2.5 times the damage while you are below 40% life, and 20% less above.', lean: 'even', effects: {}, byPlay: true },
    { id: 'bramble', name: 'Bramble', describe: 'It returns damage to up to 6 monsters in reach instead of 3, each taking three quarters.', lean: 'even', effects: {}, byPlay: true },
  ],
  fury: [
    { id: 'rampage', name: 'Rampage', describe: 'Each kill in a flurry adds a blow, up to 3 more, and each blow deals 10% less damage.', lean: 'even', effects: {} },
    { id: 'lacerate', name: 'Lacerate', describe: 'Each blow in a row on the same monster deals 8% more, up to 40% more. All blows deal 15% less damage.', lean: 'boss', effects: {} },
    { id: 'stormFangs', name: 'Storm Fangs', describe: 'Half its damage is lightning, which physical immunes take and most monsters resist less. It deals 18% less damage.', lean: 'even', effects: half('lightning') },
  ],
  maul: [
    { id: 'quakePaw', name: 'Quake Paw', describe: 'Its splash grows with its charges, up to twice as wide, but its blows deal 15% less damage.', lean: 'horde', effects: {} },
    { id: 'grudge', name: 'Grudge', describe: 'Charges build on one monster only and reset when you switch, but each adds 60% more damage.', lean: 'boss', effects: {} },
    { id: 'retaliate', name: 'Retaliate', describe: 'Charges come from blows you take instead of blows you deal.', lean: 'even', effects: {}, byPlay: true },
  ],
  shockWave: [
    { id: 'earthquake', name: 'Earthquake', describe: 'The stomp reaches 58% farther, but deals 10% less damage.', lean: 'even', effects: {} },
    { id: 'tremor', name: 'Tremor', describe: 'The stomp reaches half as far, deals 80% more damage and stuns for 2.5 seconds instead of 1.5.', lean: 'boss', effects: {} },
    { id: 'moltenStomp', name: 'Molten Stomp', describe: 'Half its damage is fire damage, and the stomp deals 42% more and leaves a ring of burning ground.', lean: 'even', effects: half('fire') },
  ],
  // ——— Barbarian (classes/barbarian.ts does what an option's effects can't: its `option` reads) ———
  doubleSwing: [
    { id: 'earthsplit', name: 'Earthsplit', describe: 'Every third swing cracks the ground ahead, hitting 4 monsters along it for a full blow. Its blows deal 15% less.', lean: 'even', effects: {} },
    { id: 'headsman', name: 'Headsman', describe: 'It deals 35% more damage to elites and bosses, and 25% less to other monsters.', lean: 'boss', effects: {} },
    { id: 'stormEdge', name: 'Storm Edge', describe: 'Half its damage is lightning, and it deals 35% more damage.', lean: 'even', effects: half('lightning') },
  ],
  bash: [
    { id: 'hurl', name: 'Hurl', describe: 'It knocks its target 4 times as far. If it survives, up to 3 monsters it lands beside take 60% of the blow.', lean: 'even', effects: {} },
    { id: 'pin', name: 'Pin', describe: 'Its target is not knocked back and takes 20% more damage for 3 seconds. It deals 15% less damage.', lean: 'even', effects: {} },
    { id: 'chargedBlow', name: 'Charged Blow', describe: 'Half its damage is lightning, and it deals 35% more damage.', lean: 'even', effects: half('lightning') },
  ],
  stun: [
    { id: 'concussion', name: 'Concussion', describe: 'It also hits the 3 monsters nearest its target for 40% and stuns them half as long. It deals 20% less damage.', lean: 'horde', effects: {} },
    { id: 'crack', name: 'Crack', describe: 'Its target takes 12% more damage while stunned and for 2 seconds after. The stun is 40% shorter.', lean: 'boss', effects: {} },
    { id: 'aftershock', name: 'Aftershock', describe: 'When the stun ends, the 4 monsters nearest its target take 8% of the blow. The stun is 25% shorter.', lean: 'horde', effects: {} },
  ],
  leap: [
    { id: 'gather', name: 'Gather', describe: 'The landing pulls in monsters from 50% farther instead of knocking them back. It deals 5% less damage.', lean: 'even', effects: {} },
    { id: 'rumble', name: 'Rumble', describe: 'The landing strikes again 0.4 seconds later, but each landing deals half the damage.', lean: 'even', effects: {} },
    { id: 'hammerfall', name: 'Hammerfall', describe: 'The landing reaches half as far but deals 50% more damage, and stuns for 0.5 seconds instead of knocking back.', lean: 'boss', effects: {} },
  ],
  doubleThrow: [
    { id: 'return', name: 'Return', describe: 'Each axe flies out through every monster and comes back, but each hit deals 40% of the damage.', lean: 'even', effects: {} },
    { id: 'greatAxe', name: 'Great Axe', describe: 'It throws one axe instead of two, with 120% more damage. The axe passes through 2 monsters and knocks them back.', lean: 'boss', effects: {} },
    { id: 'venom', name: 'Venom', describe: 'Half its damage is poison, and it deals 40% more damage.', lean: 'even', effects: half('poison') },
  ],
  whirlwind: [
    { id: 'cyclone', name: 'Cyclone', describe: 'It hits monsters 71% farther around you, but deals 28% less damage.', lean: 'horde', effects: {} },
    { id: 'dervish', name: 'Dervish', describe: 'It whirls onto the toughest monster nearby and spins on it for 2 seconds. It deals 7% less damage.', lean: 'even', effects: {} },
    { id: 'blazingPath', name: 'Blazing Path', describe: 'Half its damage is fire, and the ground you whirl over burns for 1.5 seconds. It deals 10% more damage.', lean: 'even', effects: half('fire') },
  ],
  howl: [
    { id: 'cower', name: 'Cower', describe: 'Monsters are stunned in place instead of fleeing, for half as long.', lean: 'horde', effects: {}, byPlay: true },
    { id: 'echo', name: 'Echo', describe: 'It howls again 2 seconds later, and monsters flee as long as from the first. It takes 20% longer to recharge.', lean: 'even', effects: { cooldown: 1.2 }, byPlay: true },
    { id: 'warHowl', name: 'War Howl', describe: 'It howls whenever monsters crowd you, hurt or not, but they flee half as long.', lean: 'horde', effects: {}, byPlay: true },
  ],
  taunt: [
    { id: 'rabble', name: 'Rabble', describe: 'The 5 toughest monsters nearby charge you, each for half as long and with its blows weakened half as much.', lean: 'horde', effects: {}, byPlay: true },
    { id: 'challenge', name: 'Challenge', describe: 'It taunts only elites and bosses, which take 20% more damage while taunted. It takes 30% longer to recharge.', lean: 'boss', effects: { cooldown: 1.3 }, byPlay: true },
  ],
  shout: [
    { id: 'lastStand', name: 'Last Stand', describe: 'It raises your Defense twice as much below 40% life, and half as much above.', lean: 'even', effects: {}, byPlay: true },
    { id: 'rally', name: 'Rally', describe: 'It raises your Defense half as much alone, rising to 1.5 times with 10 monsters around you.', lean: 'horde', effects: {}, byPlay: true },
    { id: 'spikes', name: 'Spikes', describe: 'It raises your Defense half as much, but each melee blow on you strikes back for 56 damage.', lean: 'horde', effects: {}, byPlay: true },
  ],
  battleCry: [
    { id: 'mark', name: 'Mark', describe: 'Only the toughest monster around you takes more damage, but twice as much and for 50% longer.', lean: 'boss', effects: {}, byPlay: true },
    { id: 'rollingCry', name: 'Rolling Cry', describe: 'It reaches 80% farther, but the extra damage monsters take is 15% lower.', lean: 'horde', effects: {}, byPlay: true },
    { id: 'contagion', name: 'Contagion', describe: 'When a monster it affects dies, the monsters near it are affected for the time left. Its reach is 40% shorter.', lean: 'horde', effects: {}, byPlay: true },
  ],
  warCry: [
    { id: 'roar', name: 'Roar', describe: 'It rings again 0.5 seconds later. Each deals half the damage and stuns half as long.', lean: 'even', effects: {} },
    { id: 'bellow', name: 'Bellow', describe: 'It hits a cone toward the toughest monster, 60% farther, for 70% more damage and 50% longer stuns.', lean: 'boss', effects: {} },
    { id: 'thunderCry', name: 'Thunder Cry', describe: 'Half its damage is lightning, and it deals 40% more damage.', lean: 'even', effects: half('lightning') },
  ],
  grimWard: [
    { id: 'lure', name: 'Lure', describe: 'The totem draws monsters to it instead of making them flee. It stands for 30% less time.', lean: 'horde', effects: {}, byPlay: true },
    { id: 'dreadWard', name: 'Dread Ward', describe: 'Monsters near the totem take 25% more damage instead of fleeing in terror.', lean: 'even', effects: {}, byPlay: true },
    { id: 'martyrTotem', name: 'Martyr Totem', describe: 'As it falls, it bursts for 168 damage, more with Attack Damage, out to twice its reach. It stands for 40% less time.', lean: 'horde', effects: {}, byPlay: true },
  ],
  frenzy: [
    { id: 'roundSwing', name: 'Round Swing', describe: 'Each blow also hits every monster in reach around you for 25%, instead of 50% in front. Blows deal 15% less.', lean: 'horde', effects: {} },
    { id: 'fixation', name: 'Fixation', describe: 'Each swing in a row at the same monster deals 4% more to it, up to 20%. Switching monsters resets it.', lean: 'boss', effects: {} },
    { id: 'flameEdge', name: 'Flame Edge', describe: 'Half its damage is fire, and it deals 35% more damage.', lean: 'even', effects: half('fire') },
  ],
  concentrate: [
    { id: 'shatter', name: 'Shatter', describe: 'The splash deals 100 instead of 60, but the blow deals 20% less.', lean: 'horde', effects: {} },
    { id: 'crush', name: 'Crush', describe: 'Each blow makes its target take 4.5% more damage for 3 seconds, adding up to 22.5%.', lean: 'boss', effects: {} },
    { id: 'stormBlow', name: 'Storm Blow', describe: 'Half its damage is lightning, and the splash also arcs to the 3 nearest monsters. It deals 35% more damage.', lean: 'even', effects: half('lightning') },
  ],
  berserk: [
    { id: 'gore', name: 'Gore', describe: 'A killing blow bursts the body, dealing 30% of the blow to the 4 nearest monsters. It deals 15% less damage.', lean: 'horde', effects: {} },
    { id: 'overhead', name: 'Overhead', describe: 'It deals 90% more damage and stuns for 0.6 seconds. It takes 67% longer to recharge.', lean: 'boss', effects: { cooldown: 1.67 } },
    { id: 'bloodRage', name: 'Blood Rage', describe: 'It deals 50% more damage below 40% life, and 5% less above.', lean: 'even', effects: {}, byPlay: true },
  ],
  leapAttack: [
    { id: 'quake', name: 'Quake', describe: "The ground where you land cracks for 2 seconds, dealing 16% of the landing's damage a second. The strike deals 25% less.", lean: 'horde', effects: {} },
    { id: 'hammerfall', name: 'Hammerfall', describe: 'The strike deals 30% more damage and stuns for 1 second.', lean: 'boss', effects: {} },
    { id: 'stormLanding', name: 'Storm Landing', describe: 'Half its damage is lightning, and it deals 35% more damage.', lean: 'even', effects: half('lightning') },
  ],
  whirlingAxes: [
    { id: 'return', name: 'Return', describe: 'The axes fly a third as far, through every monster and back, but each hit deals 42% of the damage.', lean: 'even', effects: {} },
    { id: 'bullseye', name: 'Bullseye', describe: 'All 6 axes fly at the toughest elite or boss in range, when there is one. They deal 12% more damage.', lean: 'boss', effects: {} },
    { id: 'stormAxes', name: 'Storm Axes', describe: 'Half its damage is lightning, and it deals 35% more damage.', lean: 'even', effects: half('lightning') },
  ],
  battleOrders: [
    { id: 'warBanner', name: 'War Banner', describe: 'It works only near where you cast it, with 50% more added life. Stepping away loses that life.', lean: 'even', effects: {}, byPlay: true },
    { id: 'bloodlust', name: 'Bloodlust', describe: 'It adds no life, but your blows steal 4% of their damage as life, less on Nightmare and Hell.', lean: 'horde', effects: {}, byPlay: true },
    { id: 'secondWind', name: 'Second Wind', describe: 'Each time it renews it heals 25% of your life, but its added life is halved.', lean: 'even', effects: {}, byPlay: true },
  ],
  battleCommand: [
    { id: 'warBanner', name: 'War Banner', describe: 'It works only near where you cast it, with 50% more added life. Stepping away loses that life.', lean: 'even', effects: {}, byPlay: true },
    { id: 'bloodlust', name: 'Bloodlust', describe: 'It adds no life, but your blows steal 4% of their damage as life, less on Nightmare and Hell.', lean: 'horde', effects: {}, byPlay: true },
    { id: 'secondWind', name: 'Second Wind', describe: 'Each time it renews it heals 25% of your life, but its added life is halved.', lean: 'even', effects: {}, byPlay: true },
  ],
  // ——— Necromancer (classes/necromancer.ts does what an option's effects can't: its `option` reads) ———
  teeth: [
    { id: 'barbed', name: 'Barbed', describe: 'Each tooth pierces 2 monsters, but deals 38% less damage.', lean: 'horde', effects: { pierce: 2, damage: 0.62 } },
    { id: 'clench', name: 'Clench', describe: 'The teeth fly close together at one monster and deal 12% more damage.', lean: 'boss', effects: {} },
    { id: 'splinter', name: 'Splinter', describe: 'Each tooth splits in two on a hit, each for 40% of its damage. Teeth deal 20% less damage.', lean: 'horde', effects: { damage: 0.8, split: { into: 2, share: 0.4 } } },
  ],
  corpseExplosion: [
    { id: 'chain', name: 'Chain', describe: 'When its blast kills, the most crowded of the corpses it leaves blows up at once, for half the damage.', lean: 'horde', effects: {}, byPlay: true },
    { id: 'focused', name: 'Focused', describe: 'Its blast covers half the area and deals 60% more damage.', lean: 'boss', effects: { area: 0.5, damage: 1.6 }, byPlay: true },
    { id: 'graveChill', name: 'Grave Chill', describe: 'Its fire half is cold instead, which chills and hits fire immunes. Its physical half stays.', lean: 'even', effects: {}, byPlay: true },
  ],
  poisonDagger: [
    { id: 'venomPuff', name: 'Venom Puff', describe: 'Each stab also poisons the 3 monsters nearest its target for half, but the stabbed take 30% less poison.', lean: 'horde', effects: {} },
    { id: 'gut', name: 'Gut', describe: 'Of the monsters it stabs, the toughest takes 15% more poison and the rest 10% less.', lean: 'boss', effects: {} },
    { id: 'thrown', name: 'Thrown', describe: 'The dagger flies more than twice as far, but deals 5% less damage.', lean: 'even', effects: {} },
  ],
  bonePrison: [
    { id: 'pen', name: 'Pen', describe: 'It cages up to 8 monsters of the nearest pack, each in its own prison, for half as long.', lean: 'horde', effects: {}, byPlay: true },
    { id: 'crushing', name: 'Crushing', describe: 'As a cage crumbles, the monster still inside takes a level 1 Bone Spear hit. Cages hold 30% less time.', lean: 'boss', effects: {}, byPlay: true },
    { id: 'bulwark', name: 'Bulwark', describe: 'Bone walls ring you for 2 seconds instead once a monster comes near, and no monster can come through them.', lean: 'even', effects: {}, byPlay: true },
  ],
  amplifyDamage: [
    { id: 'contagion', name: 'Contagion', describe: 'When a cursed monster dies, its curse passes to the monsters near it. The curse lasts 40% less time.', lean: 'horde', effects: {}, byPlay: true },
    { id: 'huntersMark', name: "Hunter's Mark", describe: 'It curses only the toughest monster nearby, for 3 times as long.', lean: 'boss', effects: {}, byPlay: true },
    { id: 'cursedGround', name: 'Cursed Ground', describe: 'The curse stays on the ground for 4 seconds and curses monsters that walk in, but its radius is 40% smaller.', lean: 'even', effects: {}, byPlay: true },
  ],
  weaken: [
    { id: 'contagion', name: 'Contagion', describe: 'When a cursed monster dies, its curse passes to the monsters near it. The curse lasts 40% less time.', lean: 'horde', effects: {}, byPlay: true },
    { id: 'siphon', name: 'Siphon', describe: 'It also heals you a quarter of what it takes off their blows on you.', lean: 'even', effects: {}, byPlay: true },
    { id: 'cursedGround', name: 'Cursed Ground', describe: 'The curse stays on the ground for 4 seconds and curses monsters that walk in, but its radius is 40% smaller.', lean: 'even', effects: {}, byPlay: true },
  ],
  dimVision: [
    { id: 'contagion', name: 'Contagion', describe: 'When a cursed monster dies, its curse passes to the monsters near it. The curse lasts 40% less time.', lean: 'horde', effects: {}, byPlay: true },
    { id: 'shroud', name: 'Shroud', describe: 'The curse falls on the monsters around you instead of around a target.', lean: 'even', effects: {}, byPlay: true },
    { id: 'fog', name: 'Fog', describe: 'The curse stays on the ground for 4 seconds and curses monsters that walk in.', lean: 'even', effects: {}, byPlay: true },
  ],
  ironMaiden: [
    { id: 'spite', name: 'Spite', describe: 'Their missiles that hit you also come back on them, for 60% of what their blows send back.', lean: 'even', effects: {}, byPlay: true },
    { id: 'contagion', name: 'Contagion', describe: 'When a cursed monster dies, its curse passes to the monsters near it. The curse lasts 40% less time.', lean: 'horde', effects: {}, byPlay: true },
    { id: 'judas', name: 'Judas', describe: 'It curses only the toughest monster nearby, which takes back 2.5 times as much of its melee blows.', lean: 'boss', effects: {}, byPlay: true },
  ],
  terror: [
    { id: 'cower', name: 'Cower', describe: "Cursed monsters stand still and don't attack instead of fleeing. The curse lasts 30% less time.", lean: 'horde', effects: {}, byPlay: true },
    { id: 'contagion', name: 'Contagion', describe: 'When a cursed monster dies, its curse passes to the monsters near it. The curse lasts 40% less time.', lean: 'horde', effects: {}, byPlay: true },
    { id: 'horror', name: 'Horror', describe: 'It casts itself only when you are struck, around you and 50% wider, at most once every 4 seconds.', lean: 'even', effects: {}, byPlay: true },
  ],
  lifeTap: [
    { id: 'bloodPact', name: 'Blood Pact', describe: 'It heals your summons instead of you, twice as much, shared among them.', lean: 'even', effects: {}, byPlay: true },
    { id: 'feast', name: 'Feast', describe: 'Each cursed monster that dies heals you 6% of its life, instead of the damage dealt to it.', lean: 'horde', effects: {}, byPlay: true },
    { id: 'leech', name: 'Leech', describe: 'It curses only the toughest monster nearby, which heals you 3 times as much.', lean: 'boss', effects: {}, byPlay: true },
  ],
  raiseSkeleton: [
    { id: 'legion', name: 'Legion', describe: '50% more skeletons rise, each with 70% of the life and damage.', lean: 'even', effects: {} },
    { id: 'champion', name: 'Champion', describe: 'At most 3 skeletons rise, each with 3 times the life and damage.', lean: 'boss', effects: {} },
    { id: 'burningDead', name: 'Burning Dead', describe: "Half of each skeleton's blow is fire damage, but they deal 8% less damage.", lean: 'even', effects: {} },
  ],
  raiseSkeletalMage: [
    { id: 'legion', name: 'Legion', describe: '50% more mages rise, each with 66% of the life and damage.', lean: 'even', effects: {} },
    { id: 'champion', name: 'Champion', describe: 'At most 3 mages rise, each with 185% more life and damage.', lean: 'boss', effects: {} },
    { id: 'attuned', name: 'Attuned', describe: 'Each bolt is the fire, cold or lightning its target resists least, but deals 8% less damage.', lean: 'even', effects: {} },
  ],
  clayGolem: [
    { id: 'twins', name: 'Twins', describe: 'Two golems rise, each with 55% of the life and damage.', lean: 'even', effects: {} },
    { id: 'mire', name: 'Mire', describe: 'Its blow also slows the monsters around its target, but deals 5% less damage.', lean: 'even', effects: {} },
    { id: 'hulk', name: 'Hulk', describe: 'Its blow deals 25% more to its target and the same around it, and it has 50% more life.', lean: 'boss', effects: {} },
  ],
  boneSpear: [
    { id: 'boomerang', name: 'Boomerang', describe: 'Each spear flies back along its line and hits again, but deals half the damage.', lean: 'even', effects: { damage: 0.5 } },
    { id: 'impaler', name: 'Impaler', describe: 'It throws 1 spear instead of 3, which deals 240% more damage.', lean: 'boss', effects: {} },
    { id: 'ossuary', name: 'Ossuary', describe: "Each spear's trail stays for 1.5 seconds, dealing 16% of its damage a second. Spears deal 30% less damage.", lean: 'even', effects: { damage: 0.7 } },
  ],
  boneSpirit: [
    { id: 'restless', name: 'Restless', describe: 'A spirit whose target dies hunts the nearest monster instead, but each deals 10% less damage.', lean: 'even', effects: { damage: 0.9 } },
    { id: 'reaper', name: 'Reaper', describe: 'Each spirit deals 30% more damage to elites and bosses, and 25% less to other monsters.', lean: 'boss', effects: {} },
    { id: 'spectralFire', name: 'Spectral Fire', describe: 'Half its damage is fire instead of magic, and it deals 33% more damage.', lean: 'even', effects: { ...half('fire'), damage: 1.33 } },
  ],
  poisonExplosion: [
    { id: 'miasma', name: 'Miasma', describe: 'The cloud stays for 3 seconds and poisons monsters that walk in, but deals 40% less poison.', lean: 'horde', effects: {}, byPlay: true },
    { id: 'vileBurst', name: 'Vile Burst', describe: 'It bursts half as wide, for 60% more poison, and needs a corpse twice as close to a monster.', lean: 'boss', effects: {}, byPlay: true },
    { id: 'fester', name: 'Fester', describe: 'With no corpse to burst, it bursts from the toughest monster nearby. It deals 30% less poison.', lean: 'even', effects: {}, byPlay: true },
  ],
  poisonNova: [
    { id: 'plagueWave', name: 'Plague Wave', describe: 'The ring reaches 48% farther, but deals 5% less poison.', lean: 'even', effects: {} },
    { id: 'venomRing', name: 'Venom Ring', describe: 'The ring reaches 60% as far, for 13% more poison.', lean: 'boss', effects: {} },
    { id: 'boneNova', name: 'Bone Nova', describe: 'It deals half the poison, plus a magic damage hit worth 35% of its full poison.', lean: 'even', effects: {} },
  ],
  decrepify: [
    { id: 'contagion', name: 'Contagion', describe: 'When a cursed monster dies, its curse passes to the monsters near it. The curse lasts 40% less time.', lean: 'horde', effects: {}, byPlay: true },
    { id: 'witheringGround', name: 'Withering Ground', describe: 'The curse stays on the ground for 6 seconds and curses monsters that walk in. Its radius is 15% smaller.', lean: 'even', effects: {}, byPlay: true },
    { id: 'doom', name: 'Doom', describe: 'It curses only the toughest monster nearby, slowed by 70% and dealing 60% less damage.', lean: 'boss', effects: {}, byPlay: true },
  ],
  confuse: [
    { id: 'contagion', name: 'Contagion', describe: 'When a cursed monster dies, its curse passes to the monsters near it. The curse lasts 40% less time.', lean: 'horde', effects: {}, byPlay: true },
    { id: 'maddingGround', name: 'Madding Ground', describe: 'The curse stays on the ground for 4 seconds and curses monsters that walk in. Its radius is 40% smaller.', lean: 'even', effects: {}, byPlay: true },
    { id: 'bedlam', name: 'Bedlam', describe: 'The curse falls around you instead of around the nearest monster. Its radius is 28% smaller.', lean: 'even', effects: {}, byPlay: true },
  ],
  attract: [
    { id: 'lure', name: 'Lure', describe: 'A bone totem by a pack off you draws in the monsters near it, farther and longer as Attract rises. None turn on another.', lean: 'horde', effects: {}, byPlay: true },
    { id: 'sacrifice', name: 'Sacrifice', describe: 'When the cursed monster dies, it bursts for 25% of its life on those that turned on it, and the curse ends.', lean: 'horde', effects: {}, byPlay: true },
    { id: 'regicide', name: 'Regicide', describe: 'It can curse an act boss too, for 40% as long. Each blow on him deals at most 1% of his life.', lean: 'boss', effects: {}, byPlay: true },
  ],
  revive: [
    { id: 'legion', name: 'Legion', describe: 'Up to 30 monsters rise instead of 20, each with 70% of the life and damage.', lean: 'horde', effects: {}, byPlay: true },
    { id: 'champion', name: 'Champion', describe: 'Up to 8 monsters rise instead of 20, champions first, each with 120% more life and damage.', lean: 'boss', effects: {}, byPlay: true },
    { id: 'martyr', name: 'Martyr', describe: "Revived monsters deal 20% less damage. Each bursts as it dies, hitting the 4 nearest for 22% of its kind's life.", lean: 'horde', effects: {}, byPlay: true },
  ],
  bloodGolem: [
    { id: 'twins', name: 'Twins', describe: 'Two golems rise, each with 55% of the life and damage.', lean: 'even', effects: {} },
    { id: 'bloodbond', name: 'Bloodbond', describe: 'Half the damage you take goes to the golem instead, but its blows no longer heal you.', lean: 'even', effects: {}, byPlay: true },
    { id: 'grapple', name: 'Grapple', describe: 'Its blow deals 15% more to its target and stuns it for 1 second, at most every 2 seconds (not act bosses).', lean: 'boss', effects: {} },
  ],
  ironGolem: [
    { id: 'taunt', name: 'Taunt', describe: 'Monsters near it go for it instead of you (not act bosses), but its blow deals 5% less damage.', lean: 'even', effects: {} },
    { id: 'chargedIron', name: 'Charged Iron', describe: 'Half its blow is lightning damage, but it deals 10% less damage.', lean: 'even', effects: {} },
    { id: 'anvil', name: 'Anvil', describe: 'It strikes every 1.6 seconds, 90% harder on its target, and stuns it for 0.5 seconds (not act bosses).', lean: 'boss', effects: {} },
  ],
  fireGolem: [
    { id: 'inferno', name: 'Inferno', describe: 'Its Holy Fire deals 53% more damage, but its blow deals 45% less.', lean: 'even', effects: {} },
    { id: 'forge', name: 'Forge', describe: 'Its blow deals 50% more damage, but its Holy Fire deals half as much.', lean: 'boss', effects: {} },
    { id: 'stormGolem', name: 'Storm Golem', describe: 'Half its blow is lightning damage instead of fire.', lean: 'even', effects: {} },
  ],
  // ——— Paladin (classes/paladin.ts does what an option's effects can't: its `option` reads). His auras are passives: the
  // ladder plays them beside his skills but measures no option of theirs, so theirs are judged by play.
  blessedHammer: [
    { id: 'swarm', name: 'Swarm', describe: 'It throws 2 more hammers, but each deals 72% of the damage.', lean: 'even', effects: {} },
    { id: 'tightOrbit', name: 'Tight Orbit', describe: 'The hammers circle close around you twice as fast, hitting again each turn. They deal 65% less damage.', lean: 'even', effects: {} },
    { id: 'return', name: 'Return', describe: 'Each hammer flies back through you after its spiral, hitting again. Each pass deals 62% of the damage.', lean: 'even', effects: {} },
  ],
  holyBolt: [
    { id: 'fan', name: 'Fan', describe: 'It fires 5 bolts in a 40° fan, each dealing 67% of the damage.', lean: 'horde', effects: {} },
    { id: 'lance', name: 'Lance', describe: "It fires one slow bolt at the toughest monster with 95% of all its bolts' damage. It bursts on hit but never pierces.", lean: 'boss', effects: {} },
    { id: 'ricochet', name: 'Ricochet', describe: 'Each bolt bounces to the nearest monster each time it would pierce.', lean: 'even', effects: {} },
  ],
  zeal: [
    { id: 'cleave', name: 'Cleave', describe: 'Each blow also hits the 2 nearest monsters beside its target for 40%. Blows deal 20% less damage.', lean: 'horde', effects: {} },
    { id: 'focus', name: 'Focus', describe: 'Every blow strikes the toughest monster in reach until it falls, with 15% more damage.', lean: 'boss', effects: {} },
    { id: 'holyEdge', name: 'Holy Edge', describe: 'Half its damage is magic damage, and it deals 10% more damage.', lean: 'even', effects: half('magic') },
  ],
  charge: [
    { id: 'arrival', name: 'Arrival', describe: 'The blow at the end also sets off a holy blast around you for 15% of it. It takes 40% longer to recharge.', lean: 'horde', effects: { cooldown: 1.4 } },
    { id: 'lance', name: 'Lance', describe: 'The blow at the end stuns, and deals 60% more damage to elites and bosses.', lean: 'boss', effects: {} },
    { id: 'trail', name: 'Trail', describe: 'Your path burns for 2.5 seconds. Hits on the dash deal 15% less damage.', lean: 'even', effects: {} },
  ],
  holyShield: [
    { id: 'retribution', name: 'Retribution', describe: 'Each block also sets off a holy nova for 7% of the smite, at most once a second. Its Chance to Block is a third lower.', lean: 'horde', effects: {}, byPlay: true },
    { id: 'ward', name: 'Ward', describe: 'Each missile it blocks flies back and smites its shooter instead of the nearest monster.', lean: 'even', effects: {}, byPlay: true },
  ],
  smite: [
    { id: 'rebound', name: 'Rebound', describe: 'The monster knocked back hits the 3 nearest monsters for 30% of the bash. It deals 15% less damage.', lean: 'horde', effects: {} },
    { id: 'pin', name: 'Pin', describe: 'It stuns twice as long instead of knocking back, and the monster takes 5% more damage for 2 seconds.', lean: 'even', effects: {} },
    { id: 'holyEdge', name: 'Holy Edge', describe: 'Half its damage is magic damage, and it deals 10% more damage.', lean: 'even', effects: half('magic') },
  ],
  sacrifice: [
    { id: 'bloodletting', name: 'Bloodletting', describe: 'Each blow also hits the 3 nearest monsters around its target for 15%. It deals 20% less damage.', lean: 'horde', effects: {} },
    { id: 'martyr', name: 'Martyr', describe: "It costs 3% of your life and is used down to 20% life. It deals 0.8% more damage for each 1% of life you're missing.", lean: 'even', effects: {} },
    { id: 'atonement', name: 'Atonement', describe: 'It costs no life and is used even below 40% life. It deals 5% less damage.', lean: 'even', effects: {} },
  ],
  vengeance: [
    { id: 'burst', name: 'Burst', describe: 'Its splash reaches over twice as far, but deals 20% instead of half.', lean: 'horde', effects: {} },
    { id: 'focused', name: 'Focused', describe: 'Its target takes 25% more damage, and those beside take 30% less.', lean: 'boss', effects: {} },
    { id: 'attuned', name: 'Attuned', describe: 'The whole blow is the element each monster resists least. It deals 15% less damage.', lean: 'even', effects: {} },
  ],
  conversion: [
    { id: 'legion', name: 'Legion', describe: 'It converts twice as many monsters, each for half as long.', lean: 'horde', effects: {}, byPlay: true },
    { id: 'fealty', name: 'Fealty', describe: 'It can convert a champion too, one at a time beside the others. It takes 25% longer to recharge.', lean: 'boss', effects: { cooldown: 1.25 }, byPlay: true },
    { id: 'beacon', name: 'Beacon', describe: 'One converted monster at a time draws in the monsters around it, farther and longer as Conversion rises.', lean: 'horde', effects: {}, byPlay: true },
  ],
  hammerOfZakarum: [
    { id: 'swarm', name: 'Swarm', describe: 'It throws 2 more hammers, but each deals 70% of the damage.', lean: 'even', effects: {} },
    { id: 'tightOrbit', name: 'Tight Orbit', describe: 'The hammers circle close around you twice as fast, hitting again each turn. They deal 65% less damage.', lean: 'boss', effects: {} },
    { id: 'hammerfall', name: 'Hammerfall', describe: 'Each hammer crashes at the end of its spiral, hitting monsters nearby for 80% of its damage.', lean: 'even', effects: {} },
  ],
  fistOfTheHeavens: [
    { id: 'storm', name: 'Storm', describe: 'Lightning strikes 4 random monsters instead, each for 70%, and 6 holy bolts burst from each.', lean: 'horde', effects: {} },
    { id: 'judgement', name: 'Judgement', describe: 'Lightning strikes only the toughest monster, for 230% of the damage.', lean: 'boss', effects: {} },
    { id: 'twinStrike', name: 'Twin Strike', describe: 'Each lightning strikes twice, a moment apart, for 60% each, 20% more in all. Each strike sends out 4 holy bolts.', lean: 'even', effects: {} },
  ],
  fanaticZeal: [
    { id: 'sweep', name: 'Sweep', describe: 'Each blow sweeps 18% instead of 15% through a wider arc. Blows deal 20% less damage.', lean: 'horde', effects: {} },
    { id: 'fervor', name: 'Fervor', describe: 'Each blow on the same monster deals 2.5% more, up to 25%, until you switch target.', lean: 'boss', effects: {} },
    { id: 'holyEdge', name: 'Holy Edge', describe: 'Half its damage is lightning damage, and it deals 22% less damage.', lean: 'even', effects: half('lightning') },
  ],
  holyCharge: [
    { id: 'crusade', name: 'Crusade', describe: 'It charges 5 times, each blow dealing 25% less damage. The holy burst at each stop keeps its full damage.', lean: 'even', effects: {} },
    { id: 'lance', name: 'Lance', describe: "Each charge's blow stuns, and deals 60% more damage to elites and bosses.", lean: 'boss', effects: {} },
    { id: 'trail', name: 'Trail', describe: 'Each dash leaves burning blessed ground for 2.5 seconds. It sets off no holy bursts at the stops.', lean: 'even', effects: {} },
  ],
  exile: [
    { id: 'echo', name: 'Echo', describe: 'The blast strikes again 1 second later, but each deals 52% of the damage.', lean: 'even', effects: {} },
    { id: 'focused', name: 'Focused', describe: 'The blast comes every 2 seconds instead of 4, about half as wide, for 60% of the damage.', lean: 'boss', effects: { cooldown: 0.5 } },
    { id: 'retribution', name: 'Retribution', describe: 'The blast comes each time you block, at most every 0.8 seconds instead of 4, each for 45% of the damage.', lean: 'even', effects: {}, byPlay: true },
  ],
  rusthandle: [
    { id: 'cascade', name: 'Cascade', describe: 'Each burst also leaps to the 2 nearest monsters beyond its splash, for the full damage.', lean: 'horde', effects: {} },
    { id: 'duel', name: 'Duel', describe: 'An elite or a boss in reach takes two blows of 60% each, in place of the other targets. Those beside still take half.', lean: 'boss', effects: {} },
    { id: 'attuned', name: 'Attuned', describe: 'Each blow is wholly the element its target resists least. It deals 5% less damage.', lean: 'even', effects: {} },
  ],
  almaNegra: [
    { id: 'wideWave', name: 'Wide Wave', describe: 'The shockwave reaches 70% farther, but deals 19% instead of 20%.', lean: 'horde', effects: {} },
    { id: 'faultLine', name: 'Fault Line', describe: 'The shockwave runs in a line behind the monster instead, for 50% instead of 20%.', lean: 'even', effects: {} },
    { id: 'holyEdge', name: 'Holy Edge', describe: 'Half its bash and shockwave damage is lightning damage, and it deals 22% less damage.', lean: 'even', effects: half('lightning') },
  ],
  bloodrise: [
    { id: 'whirl', name: 'Whirl', describe: 'The sweep goes all around you, but deals 12% instead of 30%.', lean: 'horde', effects: {} },
    { id: 'martyr', name: 'Martyr', describe: "It costs 3% of your life, held back below 20% life. It deals 0.8% more damage for each 1% of life you're missing.", lean: 'even', effects: {} },
    { id: 'hemorrhage', name: 'Hemorrhage', describe: 'The sweep opens wounds that deal 60% of the blow over 3 seconds, instead of 30% at once.', lean: 'even', effects: {} },
  ],
  might: [
    { id: 'crowd', name: 'Crowd', describe: 'It is half as strong alone, and up to 1.5 times as strong with 10 monsters nearby.', lean: 'horde', effects: {}, byPlay: true },
    { id: 'duel', name: 'Duel', describe: 'It is 40% stronger while an elite or a boss is nearby, and 40% weaker otherwise.', lean: 'boss', effects: {}, byPlay: true },
    { id: 'rally', name: 'Rally', describe: 'Your monsters from Conversion also get its full bonus, but yours is 10% lower.', lean: 'even', effects: {}, byPlay: true },
  ],
  holyFire: [
    { id: 'pyre', name: 'Pyre', describe: 'Each monster slain in it bursts on the 3 nearest for 70% of its damage. It deals 30% less damage.', lean: 'horde', effects: {}, byPlay: true },
    { id: 'focused', name: 'Focused', describe: 'It reaches half as far but deals 70% more damage.', lean: 'boss', effects: {}, byPlay: true },
    { id: 'trail', name: 'Trail', describe: 'It reaches half as far, but the ground you walk on burns at its full damage for 2 seconds, and the burns add up.', lean: 'even', effects: {}, byPlay: true },
  ],
  holyFreeze: [
    { id: 'wider', name: 'Wider', describe: 'It hits 70% farther, for 40% less damage. Its slow keeps its reach.', lean: 'horde', effects: {}, byPlay: true },
    { id: 'glacier', name: 'Glacier', describe: 'It no longer slows. Every 3 seconds it freezes monsters around you for 0.6 seconds, dealing 1.5 times the damage.', lean: 'even', effects: {}, byPlay: true },
    { id: 'deepFreeze', name: 'Deep Freeze', describe: 'It reaches half as far, slow included, but deals 60% more damage.', lean: 'boss', effects: {}, byPlay: true },
  ],
  holyShock: [
    { id: 'arc', name: 'Arc', describe: 'Instead of a ring, each jolt chains from you through up to 8 monsters, for 50% more damage.', lean: 'boss', effects: {}, byPlay: true },
    { id: 'wider', name: 'Wider', describe: 'It reaches 70% farther, but deals 40% less damage.', lean: 'horde', effects: {}, byPlay: true },
    { id: 'thunderhead', name: 'Thunderhead', describe: 'It jolts every 3 seconds instead of every 2, for 1.5 times the damage, stunning for 0.3 seconds.', lean: 'even', effects: {}, byPlay: true },
  ],
  concentration: [
    { id: 'bloodrush', name: 'Bloodrush', describe: 'It starts at half strength and gains 5% per kill nearby, up to 1.5 times. It resets 3 seconds after the last kill.', lean: 'horde', effects: {}, byPlay: true },
    { id: 'momentum', name: 'Momentum', describe: 'It starts at half strength, reaching 1.5 times after 6 seconds of fighting. It resets 2 seconds after a fight ends.', lean: 'boss', effects: {}, byPlay: true },
    { id: 'steadfast', name: 'Steadfast', describe: "It is 10% weaker, but you can't be chilled or frozen while you have it.", lean: 'even', effects: {}, byPlay: true },
  ],
  fanaticism: [
    { id: 'crowd', name: 'Crowd', describe: 'It is half as strong alone, and up to 1.5 times as strong with 10 monsters nearby.', lean: 'horde', effects: {}, byPlay: true },
    { id: 'bloodlust', name: 'Bloodlust', describe: 'It is twice as strong below 50% life, and 15% weaker above.', lean: 'even', effects: {}, byPlay: true },
    { id: 'duel', name: 'Duel', describe: 'It is 40% stronger while an elite or a boss is nearby, and 40% weaker otherwise.', lean: 'boss', effects: {}, byPlay: true },
  ],
  conviction: [
    { id: 'wider', name: 'Wider', describe: 'It reaches 80% farther, but lowers resistances 40% less.', lean: 'horde', effects: {}, byPlay: true },
    { id: 'brand', name: 'Brand', describe: 'It affects only the toughest monster, from much farther away, and lowers its resistances 50% more.', lean: 'boss', effects: {}, byPlay: true },
    { id: 'lingering', name: 'Lingering', describe: 'Monsters keep it for 3 seconds after leaving it, but it lowers resistances 10% less.', lean: 'even', effects: {}, byPlay: true },
  ],
  thorns: [
    { id: 'bramble', name: 'Bramble', describe: 'What it sends back also hits the 3 nearest monsters for half. It sends back 20% less.', lean: 'horde', effects: {}, byPlay: true },
    { id: 'spite', name: 'Spite', describe: 'Monsters that hit you with physical missiles also take back half as much.', lean: 'even', effects: {}, byPlay: true },
    { id: 'duel', name: 'Duel', describe: 'It sends back twice as much to elites and bosses, and half as much to the rest.', lean: 'boss', effects: {}, byPlay: true },
  ],
  blessedAim: [
    { id: 'sundering', name: 'Sundering', describe: 'Its chance is 30% lower, but its critical strikes also hit the 3 nearest monsters for half.', lean: 'horde', effects: {}, byPlay: true },
    { id: 'executioner', name: 'Executioner', describe: 'Its chance works only on elites and bosses, but is 60% higher.', lean: 'boss', effects: {}, byPlay: true },
    { id: 'stunning', name: 'Stunning', describe: 'Its chance is 10% lower, but its critical strikes stun for 0.4 seconds.', lean: 'even', effects: {}, byPlay: true },
  ],
  vigor: [
    { id: 'stride', name: 'Stride', describe: 'It is twice as strong while no monster is near you, and gives nothing when one is.', lean: 'even', effects: {}, byPlay: true },
    { id: 'flight', name: 'Flight', describe: 'It is twice as strong below 40% life, and half as strong above.', lean: 'even', effects: {}, byPlay: true },
    { id: 'rally', name: 'Rally', describe: 'Your converted monsters also move faster with its full bonus, but yours is 30% lower.', lean: 'even', effects: {}, byPlay: true },
  ],
  defiance: [
    { id: 'lastStand', name: 'Last Stand', describe: 'It is twice as strong below 40% life, and 15% weaker above.', lean: 'even', effects: {}, byPlay: true },
    { id: 'bulwark', name: 'Bulwark', describe: 'It is 40% as strong, plus 15% for each monster in reach.', lean: 'even', effects: {}, byPlay: true },
    { id: 'rebuke', name: 'Rebuke', describe: 'It is 25% weaker, but each melee blow on you knocks its attacker back.', lean: 'even', effects: {}, byPlay: true },
  ],
  prayer: [
    { id: 'vigil', name: 'Vigil', describe: 'It heals 2.5 times as much below 40% life, and half as much above.', lean: 'even', effects: {}, byPlay: true },
    { id: 'reserve', name: 'Reserve', describe: "Above 60% life it stores its healing, up to 8 seconds' worth, and heals it all at once below.", lean: 'even', effects: {}, byPlay: true },
    { id: 'benediction', name: 'Benediction', describe: 'It also heals your monsters from Conversion 4% of their life each second, but heals you 10% less.', lean: 'even', effects: {}, byPlay: true },
  ],
  resistFire: [
    { id: 'absorb', name: 'Absorb', describe: 'It gives 20 points less resistance, but 10% of the fire damage you take heals you.', lean: 'even', effects: {}, byPlay: true },
    { id: 'retort', name: 'Retort', describe: 'It gives 20 points less resistance. A fire hit on you deals as much to monsters nearby, at most every 2 seconds.', lean: 'even', effects: {}, byPlay: true },
  ],
  resistCold: [
    { id: 'absorb', name: 'Absorb', describe: 'It gives 20 points less resistance, but 10% of the cold damage you take heals you.', lean: 'even', effects: {}, byPlay: true },
    { id: 'retort', name: 'Retort', describe: 'It gives 20 points less resistance. A cold hit on you deals as much to monsters nearby, at most every 2 seconds.', lean: 'even', effects: {}, byPlay: true },
  ],
  resistLightning: [
    { id: 'absorb', name: 'Absorb', describe: 'It gives 20 points less resistance, but 10% of the lightning damage you take heals you.', lean: 'even', effects: {}, byPlay: true },
    { id: 'retort', name: 'Retort', describe: 'It gives 20 points less resistance. A lightning hit on you deals as much to monsters nearby, at most every 2 seconds.', lean: 'even', effects: {}, byPlay: true },
  ],
  salvation: [
    { id: 'lastStand', name: 'Last Stand', describe: 'It gives 50% more resistance below 40% life.', lean: 'even', effects: {}, byPlay: true },
    { id: 'absorb', name: 'Absorb', describe: '6% of the fire, cold and lightning damage you take heals you.', lean: 'even', effects: {}, byPlay: true },
  ],
  cleansing: [
    { id: 'purge', name: 'Purge', describe: 'poison and chill no longer wear off faster. Every 4 seconds it clears poison, chill and curses at once.', lean: 'even', effects: {}, byPlay: true },
    { id: 'shared', name: 'Shared', describe: 'It also heals your converted monsters a little, but is 40% weaker on you.', lean: 'even', effects: {}, byPlay: true },
  ],
  meditation: [
    { id: 'rapture', name: 'Rapture', describe: 'It is twice as strong for 5 seconds after an elite or a boss dies nearby, and half as strong otherwise.', lean: 'boss', effects: {}, byPlay: true },
    { id: 'contemplation', name: 'Contemplation', describe: 'Skills no longer recharge faster. It heals 0.4% of your life each second instead.', lean: 'even', effects: {}, byPlay: true },
  ],
  redemption: [
    { id: 'ascension', name: 'Ascension', describe: 'It heals nothing. Every 12th time it would, a holy blast deals 40 damage a level to monsters around you.', lean: 'horde', effects: {}, byPlay: true },
    { id: 'sacrament', name: 'Sacrament', describe: 'Only slain elites and bosses heal you, every time, for 8 times as much.', lean: 'boss', effects: {}, byPlay: true },
  ],
  sanctuary: [
    { id: 'hallowed', name: 'Hallowed', describe: 'It no longer throws the undead out, and deals twice the damage.', lean: 'even', effects: {}, byPlay: true },
    { id: 'wider', name: 'Wider', describe: 'It reaches 60% farther, but deals 35% less damage.', lean: 'horde', effects: {}, byPlay: true },
    { id: 'consecrate', name: 'Consecrate', describe: 'It hurts every monster in it, not only the undead, for 35% of the damage, and throws none out.', lean: 'horde', effects: {}, byPlay: true },
  ],
};
