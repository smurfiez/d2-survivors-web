// What limits a build's clear in the ladder's arena (HOR-1156's Barbarian pass): `LADDER_PROBE=whirlwind,frenzy
// LADDER_STAGES=terror1 npx vitest run tests/ladderProbe.test.ts --silent=false` prints, for each archetype named (its
// id) at each stage, every skill's hits a second, the life they took and the share of their damage past a monster's
// death, and the hero's time with no monster in reach, his walk and the crowd within his spin. Plays only when
// LADDER_PROBE names archetypes, so a plain `npx vitest run` passes it by.
import { test } from 'vitest';
import { extracted } from './classArena.ts';
import { newProbe } from './hordeArena.ts';
import { ARCHETYPES, learnedAt, measure, STAGES } from '../tools/balance/ladder.ts';

const ids = process.env.LADDER_PROBE?.split(',') ?? [];
const stages = process.env.LADDER_STAGES?.split(',') ?? ['terror1'];
// LADDER_DROP=whirlwind,leapAttack: those skills left out of each build, to see what they do to its clear.
const drop = process.env.LADDER_DROP?.split(',') ?? [];
// LADDER_SWAP=warCry:taunt: a skill of each build in place of another, at the same place in its list.
const swap = Object.fromEntries((process.env.LADDER_SWAP?.split(',') ?? []).map((p) => p.split(':')));

test.skipIf(!ids.length || !extracted)('the ladder probe (HOR-1156)', { timeout: 3_600_000 }, () => {
  for (const stage of STAGES.filter((s) => stages.includes(s.id))) {
    for (let a of ARCHETYPES.filter((x) => ids.includes(x.id))) {
      const p = newProbe();
      a = { ...a, skills: a.skills.map((id) => swap[id] ?? id) };
      const learned = learnedAt(a, stage);
      learned.skills = learned.skills.filter((s) => !drop.includes(s.id));
      const m = measure(a, stage, learned, 20, p);
      const s = p.seconds;
      const lines = [`${a.name} @ ${stage.name}: ${m.kills.toFixed(2)} kills/s, ${(m.horde / 1e3).toFixed(0)}k/s horde, ${(m.boss / 1e3).toFixed(0)}k/s boss`];
      lines.push(`  idle (nothing within ${p.reach} px) ${((100 * p.idle) / s).toFixed(1)}%, walked ${(p.walked / s).toFixed(0)} px/s, crowd within 70 px ${(p.crowd / s).toFixed(1)}`);
      const rows = Object.entries(p.sources).sort((x, y) => y[1].taken - x[1].taken);
      for (const [src, r] of rows) {
        const dealt = r.taken + r.overkill;
        lines.push(`  ${src.padEnd(16)} ${(r.hits / s).toFixed(1).padStart(6)} hits/s  ${(r.taken / s / 1e3).toFixed(0).padStart(6)}k/s taken  ${(r.kills / s).toFixed(2).padStart(5)} kills/s  overkill ${((100 * r.overkill) / Math.max(1, dealt)).toFixed(0)}%  ${(r.taken / Math.max(1, r.hits) / 1e3).toFixed(1)}k a hit`);
      }
      console.log(lines.join('\n'));
    }
  }
});
