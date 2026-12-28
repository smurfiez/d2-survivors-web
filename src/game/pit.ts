// The Pit (HOR-8179): a Terror tier as a pure push, no loot until its boss. Its own module, so the tests that stand in
// for pickups.ts (combat.ts's drops) keep the rule.
import type { World } from './types.ts';

/**
 * The Pit's switch (HOR-8852, the owner, 30 Nov, after the endgame's first live day: "can you do that TZ drops loot as it
 * used to. can you do that siege drops essences too? so players can play whatever they want"): off, a Terror tier drops
 * loot all run as before HOR-8179 (pitTier is never true), its stray Burning Essence beside a drop and its treasure
 * thief back, and The Siege drops the essences a tier does (pickups.ts dropTerrorEssences, dropEssence). On, the 17 Nov
 * economy: the Pit's rules below, The Siege without essences. One switch for the game, its replay and the server's
 * bounds (serverRules.ts pitRun, itemCheck.ts essencesMost), which read the build's own; tests turn it on to keep the
 * Pit's rules proven.
 */
export const PIT = { on: false };

/**
 * Whether `world` plays a Terror tier as the Pit (HOR-8179, docs/design/2026-11-17-pit-and-endless.md, the owner's
 * decision of 17 Nov): its monsters drop nothing but potions and the Pandemonium keys (no item, gold pile, Codex or
 * stray essence, an elite's chest potions alone), and its boss pays it all as he falls (combat.ts kill). A tier's run
 * and its replay; not the Cow tier (a farm by nature, which moves to The Siege, HOR-8155), a Pandemonium level or Uber
 * Tristram (they pay from their bosses, unchanged), the training ground, Tools of the Trade's run (HOR-8111, its own
 * drops) or a run of The Siege (HOR-8155), whose world carries a tier too but whose loot drops all run. Never with the
 * switch off (PIT).
 */
export const pitTier = (world: Pick<World, 'terror' | 'training' | 'craft' | 'siege'>) => PIT.on && plainTier(world);

/**
 * Whether `world` plays a plain Terror tier, whatever the Pit's switch (PIT): a tier's run and its replay, not the Cow
 * tier, a Pandemonium level, Uber Tristram, the training ground, Tools of the Trade's run or a run of The Siege. What
 * no loot rule decides: Griswold's cow portal and leg stay out of a tier (HOR-8623, cowLevel.ts griswoldFind).
 */
export const plainTier = (world: Pick<World, 'terror' | 'training' | 'craft' | 'siege'>) =>
  !!world.terror && !world.terror.cow && !world.terror.uber && !world.terror.finale && !world.training && !world.craft && !world.siege;

/**
 * The Pit's key holders drop their key at this share of a tier's chance (the endgame economy, decided 17 Nov,
 * docs/balance/2026-11-17-endgame-economy.md): a fast low tier replayed for keys paid them as well as The Siege, which
 * is their farm; at half they're the Pit's bonus (3-5 an hour against The Siege's 15-20). After the chance's cap at 1
 * (HOR-8246): at every depth half a sure drop. pandemonium.ts keyChance.
 */
export const PIT_KEY_SHARE = 0.5;

/**
 * From this tier the Pit's boss drops one Burning Essence of Terror more (the endgame economy, decided 17 Nov): in place
 * of the strays a tier's drops brought beside items before HOR-8179 (0.57 a clear), so an hour of the push feeds
 * Charsi's Forge as an hour of Terror did. pickups.ts dropTerrorEssences, itemCheck.ts essencesMost.
 */
export const PIT_STRAY_TIER = 100;

/** The Burning Essences a Pit boss drops at `tier` beside his act's (pickups.ts actBossEssences): one from PIT_STRAY_TIER. */
export const pitEssences = (tier: number) => (tier >= PIT_STRAY_TIER ? 1 : 0);
