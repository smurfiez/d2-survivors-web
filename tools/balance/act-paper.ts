/**
 * A Terror tier's acts on paper (HOR-8320): each act's average ordinary monster at a tier, as spawnEnemy sets it, with
 * no play. Its life and its first attack's damage go by the act's roster (each phase for its minutes, its monsters by
 * their weights: terrorBalance.ts rosterStrength's weighting), each monster's Hell numbers at the tier's level, the
 * tier's /players and the act's balance (terrorBalance.ts tierBalance); the attack rating is every act's alike
 * (defense.ts monsterAttackRating: the tier's level alone, up to 99). Spells and missiles past the first attack aren't
 * in it: what they do shows in the played measure (tools/harness/act-parity.ts).
 *
 *   ACT_PARITY=1 npx vitest run tests/actParityRun.test.ts --silent=false   (ACT_PARITY=50,150 for other tiers)
 */
import { ACTS, ACT_LENGTH } from '../../src/game/acts/index.ts';
import { monsterType } from '../../src/game/bestiary.ts';
import { HIT_LEVEL_CAP, HIT_PLAYERS_CAP, MONSTER_TH } from '../../src/game/defense.ts';
import { playersDamage, playersLife, tierPlayersTop } from '../../src/game/difficulty.ts';
import { monLvl } from '../../src/game/monlvl.ts';
import { tierLevel, tierScale } from '../../src/game/terror.ts';
import { tierBalance } from '../../src/game/terrorBalance.ts';
import { ACT_NAMES, k, r2 } from '../harness/act-parity.ts';

/** A tier's average ordinary monster in act `act` as spawnEnemy makes it (terrorBalance.ts rosterStrength's weighting). */
export function actOnPaper(act: number, tier: number) {
  const balance = tierBalance(act, false);
  const level = tierLevel(tier);
  const players = tierPlayersTop(tier);
  let life = 0;
  let damage = 0;
  let total = 0;
  let from = 0;
  for (const phase of ACTS[act].phases) {
    const until = Math.min(phase.until, ACT_LENGTH / 60);
    const minutes = Math.max(0, until - from);
    from = until;
    const picks = phase.monsters.map((m) => (typeof m === 'string' ? { id: m, weight: 1 } : m));
    const weights = picks.reduce((n, p) => n + p.weight, 0);
    for (const pick of picks) {
      let type;
      try {
        type = monsterType(pick.id);
      } catch {
        continue;
      }
      if (!(type.hardLevel > 0) || type.behaviour === 'prop' || !weights) continue;
      const share = (minutes * pick.weight) / weights;
      const scale = tierScale(type.hardLevel, level);
      const swing = type.melee[0]?.damage ?? type.ranged[0]?.damage ?? 0;
      life += share * type.life * playersLife(players) * scale.life * balance.life;
      damage += share * swing * type.damageGain * scale.damage * balance.damage * playersDamage('hell', players);
      total += share;
    }
  }
  // defense.ts monsterAttackRating: L-TH(H) at the level up to HIT_LEVEL_CAP, × MONSTER_TH, × /players' damage share.
  const rating = monLvl('hell', 'th', Math.min(HIT_LEVEL_CAP, level)) * MONSTER_TH * playersDamage('hell', Math.min(HIT_PLAYERS_CAP, players));
  return { life: life / total, damage: damage / total, rating };
}

/** The report: each tier's five acts, each against Act V's. */
export function actPaperReport(tiers: number[]) {
  const out = ['## Each act on paper (tools/balance/act-paper.ts)', '', '| Tier | Act | Life | ×V | Damage | ×V | Attack rating | Act balance (life, damage) |', '|---|---|---|---|---|---|---|---|'];
  for (const tier of tiers) {
    const all = ACTS.map((_, act) => actOnPaper(act, tier));
    all.forEach((m, act) => {
      const b = tierBalance(act, false);
      out.push(`| ${tier} | ${ACT_NAMES[act]} | ${k(m.life)} | ${r2(m.life / all[4].life)} | ${k(m.damage)} | ${r2(m.damage / all[4].damage)} | ${Math.round(m.rating)} | ${r2(b.life)}, ${r2(b.damage)} |`);
    });
  }
  return out.join('\n');
}

