// Each ladder hero against each stage's blows (HOR-2255): her life, D2 mana, Damage Taken (Energy Shield), Damage
// Reduced and resistances at the stage, and how many blows of the stage's monsters she takes before she dies: the
// median kind's and the 90th percentile's of each rank, the act bosses' worst, and the seconds a pack of PACK takes.
// The blows are merc-stages.ts's (every kind of every act's roster with the mods a run gives each rank, each act's
// boss). Played through Vitest (tests/heroGuardRun.test.ts):
//   HERO_GUARD=1 npx vitest run tests/heroGuardRun.test.ts --silent=false
// Needs the extracted catalog and tables under public/d2.
//
// What a blow is: what strike() and a monster missile deal (enemies.ts), through the hero's Damage Taken (Energy
// Shield takes its share off every hit, physical or not, as combat.ts takeHit does), her Damage Reduced (physical),
// and her resistances after the difficulty's penalty. What it leaves out: avoiding the blow (Defense against Attack
// Rating, a shield's block, the Amazon's Dodge, the armors' misses), her regeneration and leech, and life lent by a cast
// buff (Battle Orders, Oak Sage). Those are the pacing arms' to show.
import { maxMana } from '../../src/game/mana.ts';
import { CLASS_ATTRIBUTES } from '../../src/game/upgrades.ts';
import { heroResistance, physicalTaken } from '../../src/game/combat.ts';
import { DIFFICULTY } from '../../src/game/difficulty.ts';
import type { Element, Player, World } from '../../src/game/types.ts';
import { ARCHETYPES, heroAt, STAGES as LADDER_STAGES } from './ladder.ts';
import { blowOn, MERC_STAGES, PACK, stageBlows, SWING, type MercStage } from './merc-stages.ts';

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length ? (s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) : 0;
};
const percentile = (xs: number[], p: number) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))] : 0;
};

export interface GuardRow {
  stage: string;
  build: string;
  cls: string;
  life: number;
  mana: number;
  /** Damage Taken, the share of every hit that lands (Energy Shield). */
  taken: number;
  reduced: number;
  /** Fire, cold and lightning resistance after the difficulty's penalty. */
  resist: [number, number, number];
  /** Blows of each rank to kill her: the median kind's and the 90th percentile's. */
  normal: [number, number];
  champion: [number, number];
  boss: [number, number];
  actBoss: number;
  /** Seconds a pack of PACK of the median normal kind (a champion pack's) takes to kill her. */
  packNormal: number;
  packChampion: number;
}

/** `player`'s guard as a blow reads it: what's left of a physical blow and of each element, Damage Taken on all. */
export function heroGuard(player: Player, difficulty: World['difficulty']) {
  const penalty = DIFFICULTY[difficulty].resistPenalty;
  const taken = player.damageTaken ?? 1;
  return {
    life: player.maxLife,
    physical: physicalTaken(player) * taken * (player.meleeTaken ?? 1),
    left: (element: Element) => (1 - heroResistance(player, element, penalty) / 100) * taken,
  };
}

/**
 * Blows of `share` of her life each until she dies, each first through her Player.absorbHit (Energy Shield's mana, full
 * at the first blow, no refill between them), else life over the blow.
 */
function blowsOf(player: Player, share: number) {
  if (!(share > 0)) return Infinity;
  if (!player.absorbHit) return 1 / share;
  // A clock standing at 0: the absorbs that grow back with world time (Bone Armor's bone) stay as full as the first
  // blow found them. Without it Bone Armor's growth read NaN and every Necromancer took infinite blows (HOR-2673).
  const world = { player, time: 0 } as World;
  let life = player.maxLife;
  for (let n = 1; n <= 1000; n++) {
    const blow = share * player.maxLife;
    life -= blow - player.absorbHit(world, blow);
    if (life <= 0) return n - 1 + (life + blow) / blow;
  }
  return Infinity;
}

/** Every ladder archetype at `stage` (its ladder stage's hero at the stage's level), against the stage's blows. */
export function guardRows(stage: MercStage, builds = ARCHETYPES): GuardRow[] {
  const all = stageBlows(stage);
  const ladder = LADDER_STAGES.find((s) => s.id === stage.ladder)!;
  return builds.map((a) => {
    const player = heroAt(a, { ...ladder, level: stage.level });
    const g = heroGuard(player, stage.difficulty);
    const of = (rank: keyof typeof all) => all[rank].map(({ e }) => blowOn(e, g, stage.difficulty) / g.life);
    const blows = (share: number) => blowsOf(player, share);
    const n = of('normal');
    const c = of('champion');
    const b = of('boss');
    const penalty = DIFFICULTY[stage.difficulty].resistPenalty;
    // Her Energy as the ladder spends it (three points in four to the build's stat), gear's left out.
    const energy = CLASS_ATTRIBUTES[a.cls].energy + (a.stat === 'energy' ? Math.round(5 * (stage.level - 1) * 0.75) : 0);
    return {
      stage: stage.id,
      build: a.id,
      cls: a.cls,
      life: Math.round(g.life),
      mana: Math.round(maxMana(a.cls, player.level, energy)),
      taken: player.damageTaken ?? 1,
      reduced: Math.round((1 - physicalTaken(player)) * 100),
      resist: (['fire', 'cold', 'lightning'] as const).map((e) => Math.round(heroResistance(player, e, penalty))) as [number, number, number],
      normal: [blows(median(n)), blows(percentile(n, 0.9))],
      champion: [blows(median(c)), blows(percentile(c, 0.9))],
      boss: [blows(median(b)), blows(percentile(b, 0.9))],
      actBoss: blows(Math.max(...of('actBoss'))),
      packNormal: (SWING / PACK) * blows(median(n)),
      packChampion: (SWING / PACK) * blows(median(c)),
    };
  });
}

const f1 = (x: number) => (Number.isFinite(x) ? x.toFixed(1) : '∞');

/** The report: a table a stage, each build's guard and blows to die, then each class's median beside the others'. */
export function guardReport(rows: GuardRow[]) {
  const out: string[] = [];
  for (const stage of [...new Set(rows.map((r) => r.stage))]) {
    const at = rows.filter((r) => r.stage === stage);
    out.push(`\n### ${stage}\n`);
    out.push('| Build | Class | Life | Mana | Taken | DR | Res F/C/L | Normal (90th) | Champion (90th) | Unique (90th) | Act boss | Pack of 4, s | Champion pack, s |');
    out.push('| -- | -- | --: | --: | --: | --: | --: | --: | --: | --: | --: | --: | --: |');
    for (const r of [...at].sort((a, b) => a.boss[0] - b.boss[0]))
      out.push(
        `| ${r.build} | ${r.cls} | ${r.life} | ${r.mana} | ${Math.round(r.taken * 100)}% | ${r.reduced}% | ${r.resist.join('/')} | ${f1(r.normal[0])} (${f1(r.normal[1])}) | ${f1(r.champion[0])} (${f1(r.champion[1])}) | ${f1(r.boss[0])} (${f1(r.boss[1])}) | ${f1(r.actBoss)} | ${f1(r.packNormal)} | ${f1(r.packChampion)} |`,
      );
  }
  return out.join('\n');
}

export { MERC_STAGES as GUARD_STAGES };
