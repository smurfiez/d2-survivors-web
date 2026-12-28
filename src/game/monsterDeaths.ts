// The deaths D2 gives some monsters of their own (HOR-4954). D2 1.14d's client draws an overlay over a monster as it
// dies by its base monster (monstats BaseId), from code no table names: the Undead Fetishes' bones and cloud, the Doom
// Knights' fire, the Megademons' and the Venom Lord's, the will-o'-wisps', Thorned Hulks', Zakarum cantors' glow, frog
// demons bursting, vultures' feathers, the River of Flame's water watchers' ripple. The extraction packs them with the
// monsters' missiles and names them in the catalog (`death`); each loads with its monster through the bank, so an act
// pays for those of its own monsters only.

/** Base monster (monstats BaseId) → the overlay.txt overlays D2 plays over it as it dies. */
export const DEATH_OVERLAYS: Readonly<Record<string, readonly string[]>> = {
  vulture1: ['vulturedemonfeathers'],
  willowisp1: ['willowispdeath'],
  thornhulk1: ['thornedhulk_death'],
  bonefetish1: ['fetishdeath1', 'fetishdeath2'],
  cantor1: ['zakarumpriest_death'],
  frogdemon1: ['frogdemon_death'],
  tentacle1: ['tentacleheadbloodripple'],
  tentaclehead1: ['tentacleheadbloodripple'],
  doomknight1: ['undeadhorrordeath'],
  doomknight2: ['undeadhorrordeath'],
  doomknight3: ['undeadhorrordeath'],
  megademon1: ['megademondeath'],
  venomlord: ['megademondeath'],
};
