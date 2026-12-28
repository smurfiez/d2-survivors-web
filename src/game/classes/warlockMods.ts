// The Warlock's skill modifiers, the Horadric Codex's points (HOR-2581), drafted for his playtest (HOR-4429, WIP):
// three options a skill on docs/design/2026-10-23-skill-modifiers.md's rules. No option is a pure upgrade (each names
// its cost), one leans horde and one boss where the skill allows, and the third is most often an element's half, the
// answer to an immunity. The shared effects (damage, cooldown, area, linger, convert, fan, split) work through the
// engine on whatever deals as the skill (World.source); the rest each skill reads in warlock.ts with castOption.
// Measured on the mods ladder at Terror 4 (HOR-4429, docs/balance/2026-12-15-warlock.md); the options it still flags are
// listed there. Registered only in the playtest build.
import type { ModOption } from '../skillMods.ts';
import type { Element } from '../types.ts';

const half = (to: Element) => ({ convert: { to, share: 0.5 } });
/** An area option's `area` from its radius: 40% wider is 1.96 times the area. */
const wider = (radius: number) => radius * radius;

export const WARLOCK_MODS: Record<string, ModOption[]> = {
  // ——— Demon ———
  summonGoatman: [
    { id: 'lure', name: 'Lure', describe: 'The monsters around your demon are drawn in to it, from farther as the skill rises, as a Grim Ward draws them, but your demons deal 15% less damage. The demons it becomes keep it.', lean: 'horde', effects: {}, byPlay: true },
    { id: 'champion', name: 'Champion', describe: 'One Goatman alone, with 4 times the life and damage, but when it dies the next comes only after 6 seconds.', lean: 'boss', effects: {} },
    { id: 'hellfire', name: 'Hellfire', describe: "Half of each Goatman's blow is fire damage.", lean: 'even', effects: half('fire') },
  ],
  summonTainted: [
    { id: 'legion', name: 'Legion', describe: 'Twice as many Tainted, each with 33% of the life and damage.', lean: 'horde', effects: {} },
    { id: 'champion', name: 'Champion', describe: 'One Tainted alone, with 4 times the life and damage, but when it dies the next comes only after 6 seconds.', lean: 'boss', effects: {} },
    { id: 'frostbound', name: 'Frostbound', describe: 'Half of each fireball is cold damage, which chills.', lean: 'even', effects: half('cold') },
  ],
  summonDefiler: [
    { id: 'wideLink', name: 'Wide Link', describe: 'It links up to 10 monsters from 40% farther, but its blows deal 30% less damage.', lean: 'horde', effects: {} },
    { id: 'bond', name: 'Bond', describe: 'It links no monsters, but an elite or boss its blows strike takes 25% more damage for 4 seconds.', lean: 'boss', effects: {} },
    { id: 'plague', name: 'Plague', describe: "Half of each Defiler's blow is poison damage.", lean: 'even', effects: half('poison') },
  ],
  deathMark: [
    { id: 'wideMark', name: 'Wide Mark', describe: 'It marks the 3 toughest monsters in reach, but each takes only half as much more damage.', lean: 'horde', effects: {} },
    { id: 'doom', name: 'Doom', describe: 'The mark lasts twice as long and adds 10% more, but it takes 40% longer to recharge.', lean: 'boss', effects: { cooldown: 1.4 } },
    { id: 'contagion', name: 'Contagion', describe: 'When the marked monster dies, its mark passes to the nearest monster. The mark lasts 40% less time.', lean: 'even', effects: {} },
  ],
  bloodBoil: [
    { id: 'wider', name: 'Wider', describe: 'Its bursts are 50% wider, but deal 38% less damage.', lean: 'horde', effects: { area: wider(1.5), damage: 0.62 } },
    { id: 'focused', name: 'Focused', describe: 'Only the demon nearest the toughest monster boils, for 2.2 times the damage, but it spends twice as much life.', lean: 'boss', effects: { damage: 2.2 } },
    { id: 'frostblood', name: 'Frostblood', describe: 'Half its damage is cold damage, which chills.', lean: 'even', effects: half('cold') },
  ],
  engorge: [
    { id: 'wider', name: 'Wider', describe: 'Its bursts are 50% wider, but deal 38% less damage.', lean: 'horde', effects: { area: wider(1.5), damage: 0.62 } },
    { id: 'feast', name: 'Feast', describe: 'A fed demon deals 60% more instead of 30%, but its burst deals 25% less.', lean: 'boss', effects: {} },
    { id: 'frostblood', name: 'Frostblood', describe: 'Half its damage is cold damage, which chills.', lean: 'even', effects: half('cold') },
  ],
  bindDemon: [
    { id: 'dominate', name: 'Dominate', describe: 'Up to 2 demons stay bound, each with 60% of the life and damage.', lean: 'horde', effects: {} },
    { id: 'thrall', name: 'Thrall', describe: 'A bound demon has 5 times its life, but binding succeeds 35% of the time.', lean: 'boss', effects: {} },
    { id: 'hellbound', name: 'Hellbound', describe: "Half of a bound demon's blow is fire damage.", lean: 'even', effects: half('fire') },
  ],
  consume: [
    { id: 'wider', name: 'Wider', describe: 'Its bursts are 50% wider, but deal 38% less damage.', lean: 'horde', effects: { area: wider(1.5), damage: 0.62 } },
    { id: 'martyr', name: 'Martyr', describe: 'The sacrifice heals you 60% of its life, but its burst deals 30% less.', lean: 'even', effects: {} },
    { id: 'frostblood', name: 'Frostblood', describe: 'Half its damage is cold damage, which chills.', lean: 'even', effects: half('cold') },
  ],
  // ——— Eldritch ———
  cleave: [
    { id: 'whirl', name: 'Whirl', describe: 'It sweeps all around you, but deals 30% less damage.', lean: 'horde', effects: { damage: 0.7 } },
    { id: 'heavy', name: 'Heavy', describe: 'It strikes only the nearest monster, for 60% more damage.', lean: 'boss', effects: {} },
    { id: 'spectral', name: 'Spectral', describe: 'Half its damage is magic damage.', lean: 'even', effects: half('magic') },
  ],
  eldritchBlast: [
    { id: 'chain', name: 'Chain', describe: 'Each blast leaps on to one more monster for 75% of its damage. It deals 15% less damage.', lean: 'horde', effects: { damage: 0.85 } },
    { id: 'focused', name: 'Focused', describe: 'It blasts only the toughest monster in reach, for 3.6 times the damage.', lean: 'boss', effects: {} },
    { id: 'hellfire', name: 'Hellfire', describe: 'Half its damage is fire damage.', lean: 'even', effects: half('fire') },
  ],
  echoingStrike: [
    { id: 'fan', name: 'Fan', describe: 'Each echo is joined by two more in a wide fan, but every echo deals 55% less damage.', lean: 'horde', effects: { damage: 0.45, fan: { extra: 2, spread: 0.9 } } },
    { id: 'heavy', name: 'Heavy', describe: 'Only one echo flies, slower and larger, with all their damage and 5% more.', lean: 'boss', effects: {} },
    { id: 'frostEcho', name: 'Frost Echo', describe: 'Half its damage is cold damage, which chills.', lean: 'even', effects: half('cold') },
  ],
  bladeWarp: [
    { id: 'wider', name: 'Wider', describe: 'Its burst is 50% wider, but deals 38% less damage.', lean: 'horde', effects: { area: wider(1.5), damage: 0.62 } },
    { id: 'ambush', name: 'Ambush', describe: 'It warps you to the toughest monster in reach, not the thickest pack, and its burst deals 40% more.', lean: 'boss', effects: {} },
    { id: 'storm', name: 'Storm', describe: 'Half its damage is lightning damage.', lean: 'even', effects: half('lightning') },
  ],
  mirroredBlades: [
    { id: 'legion', name: 'Legion', describe: 'The mirrors reach 40% farther, but strike at 40% of its blow.', lean: 'horde', effects: {} },
    { id: 'twin', name: 'Twin', describe: 'Both mirrors swing with your blade at the monsters in front, each at 30% of its blow. None strike behind or aside.', lean: 'boss', effects: {} },
    { id: 'hellforged', name: 'Hellforged', describe: 'Half its damage is fire damage.', lean: 'even', effects: half('fire') },
  ],
  // ——— Chaos ———
  miasmaBolt: [
    { id: 'split', name: 'Split', describe: 'Each bolt splits into 3 when it hits, each with 30% of its damage. It deals 25% less damage.', lean: 'horde', effects: { damage: 0.75, split: { into: 3, share: 0.3 } } },
    { id: 'lingering', name: 'Lingering', describe: 'Its cloud lingers twice as long, but it deals 35% less damage.', lean: 'even', effects: { linger: 2, damage: 0.65 } },
    { id: 'venom', name: 'Venom', describe: 'Half its damage is poison damage.', lean: 'even', effects: half('poison') },
  ],
  miasmaChains: [
    { id: 'wideNet', name: 'Wide Net', describe: 'It binds 3 more monsters, but each chain deals 30% less damage.', lean: 'horde', effects: { damage: 0.7 } },
    { id: 'tether', name: 'Tether', describe: 'All its chains bind only the 2 toughest monsters in reach, each for 20% more damage.', lean: 'boss', effects: {} },
    { id: 'venom', name: 'Venom', describe: 'Half its damage is poison damage.', lean: 'even', effects: half('poison') },
  ],
  abyss: [
    { id: 'wider', name: 'Wider', describe: 'The rift is 40% wider, but deals 35% less damage.', lean: 'horde', effects: { area: wider(1.4), damage: 0.65 } },
    { id: 'singularity', name: 'Singularity', describe: 'It opens under the toughest monster in reach, 40% narrower, and collapses for 60% more damage.', lean: 'boss', effects: {} },
    { id: 'hellmouth', name: 'Hellmouth', describe: 'Half its damage is fire damage.', lean: 'even', effects: half('fire') },
  ],
  ringOfFire: [
    { id: 'wider', name: 'Wider', describe: 'The ring is 40% wider, but deals 35% less damage.', lean: 'horde', effects: { area: wider(1.4), damage: 0.65 } },
    { id: 'pulse', name: 'Pulse', describe: 'It casts 1.7 times as often, but each ring deals 55% of its damage.', lean: 'even', effects: { cooldown: 1 / 1.7, damage: 0.55 } },
    { id: 'frostRing', name: 'Frost Ring', describe: 'Half its damage is cold damage, which chills.', lean: 'even', effects: half('cold') },
  ],
  flameWave: [
    { id: 'wider', name: 'Wider', describe: 'Its flames are 40% wider, but deal 35% less damage.', lean: 'horde', effects: { area: wider(1.4), damage: 0.65 } },
    { id: 'lingering', name: 'Lingering', describe: 'Its burning ground lasts twice as long, but it deals 40% less damage.', lean: 'even', effects: { linger: 2, damage: 0.6 } },
    { id: 'frostWave', name: 'Frost Wave', describe: 'Half its damage is cold damage, which chills.', lean: 'even', effects: half('cold') },
  ],
  apocalypse: [
    { id: 'wider', name: 'Wider', describe: 'It strikes 40% wider, but deals 35% less damage.', lean: 'horde', effects: { area: wider(1.4), damage: 0.65 } },
    { id: 'comet', name: 'Comet', describe: 'Every strike falls only on the toughest monster in reach, for 30% more damage.', lean: 'boss', effects: {} },
    { id: 'hellfrost', name: 'Hellfrost', describe: 'Half its damage is cold damage, which chills.', lean: 'even', effects: half('cold') },
  ],
  sigilLethargy: [
    { id: 'wider', name: 'Wider', describe: 'The sigil is 40% wider, but slows 35%, not 50%.', lean: 'horde', effects: { area: wider(1.4) } },
    { id: 'brand', name: 'Brand', describe: 'It is laid under the toughest monster in reach, 40% narrower, and slows 80%, not 50%.', lean: 'boss', effects: { area: wider(0.6) } },
    { id: 'lingering', name: 'Lingering', describe: 'It lasts 60% longer, but takes 50% longer to recharge.', lean: 'even', effects: { linger: 1.6, cooldown: 1.5 } },
  ],
  sigilRancor: [
    { id: 'wider', name: 'Wider', describe: 'The sigil is 40% wider, but its enraged deal 35% less damage.', lean: 'horde', effects: { area: wider(1.4), damage: 0.65 } },
    { id: 'brand', name: 'Brand', describe: 'It is laid under the toughest monster in reach, 40% narrower, and its enraged deal 60% more damage.', lean: 'boss', effects: { area: wider(0.6) } },
    { id: 'lingering', name: 'Lingering', describe: 'It lasts 60% longer, but takes 50% longer to recharge.', lean: 'even', effects: { linger: 1.6, cooldown: 1.5 } },
  ],
  sigilDeath: [
    { id: 'wider', name: 'Wider', describe: 'The sigil is 40% wider, but slays monsters under 10% of their life, not 13%.', lean: 'horde', effects: { area: wider(1.4) } },
    { id: 'reaper', name: 'Reaper', describe: 'It slays monsters under 19% of their life, not 13%, but is 40% narrower.', lean: 'boss', effects: { area: wider(0.6) } },
    { id: 'lingering', name: 'Lingering', describe: 'It lasts 60% longer, but takes 50% longer to recharge.', lean: 'even', effects: { linger: 1.6, cooldown: 1.5 } },
  ],
};
