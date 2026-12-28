// D2R's rules (HOR-4429): the game's own rules (src/game/online/serverRules.ts) a second time, with D2R's Warlock
// installed, for the accounts that play on a D2R extraction that has him. online/build.ts bundles everything this file
// reaches as a module graph of its own (the `d2r` namespace), its warlockInstalled.ts saying he's in, so neither copy's
// tables, pools or state touch the other's: the classic game's rules are live's to the byte.
export { serverRules as d2rRules } from '../src/game/online/serverRules.ts';
