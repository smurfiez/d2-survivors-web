// The online server's entry (HOR-7088), bundled by build.ts: the shim the game's modules ask for, then the game's own
// rules put in (src/game/online/serverRules.ts), then the Worker (src/index.ts). Outside src/, as it joins the game's
// code, checked by the root tsconfig, to the Worker's, checked against Cloudflare's runtime (online/tsconfig.json).
import './src/gameShim.ts';
import { serverRules } from '../src/game/online/serverRules.ts';
import { d2rRules } from './d2rRules.ts';
import { useRules } from './src/rules.ts';

// The classic game's rules, and D2R's with the Warlock (HOR-4429): a copy of their own (d2rRules.ts, build.ts `d2r`).
useRules(serverRules, d2rRules);

export { default, AccountObject, Gate, Replayer } from './src/index.ts';
