// The wiki's Monsters page (HOR-3887): monster level and how life, damage and experience grow, D2's /players, the
// ranks (champions and their flavours, uniques, super uniques, minions, act bosses), the elite mods and auras as the
// code applies them, how monsters fight, their missiles and curses, the named monsters and bosses act by act, and
// immunities. Every number is the game's own: its constants, or what its functions give; the few `// literal:` ones
// mirror a line the code doesn't export. No monster's own Diablo II stats (monstats.txt's life, damage or
// resistances) are written here: those are the player's files.
import { ACT_LENGTH, ACTS, CHAMPION_EVERY } from '../../game/acts/index.ts';
import { COW_KING_AT, FARM_LENGTH, HERD_SHARE } from '../../game/acts/cows.ts';
import { ENCHANTED_BOLT_REST, ENCHANTED_BOLTS, enchantedChill } from '../../game/combat.ts';
import { cowStep } from '../../game/cowTier.ts';
import {
  BOSS_PLAYERS_FROM,
  BOSS_PLAYERS_PAST,
  CONTINUED_BOSS,
  CONTINUED_PLAYERS,
  CONTINUED_TAKEN,
  D2_MAX_PLAYERS,
  DIFFICULTY,
  FRESH_HARD_BOSS,
  monsterHitShare,
  PAST_8_FROM,
  playersAt,
  playersDamage,
  playersExperience,
  playersLife,
  TAKEN,
  tierBossPlayers,
  tierPlayersTop,
  type Difficulty,
} from '../../game/difficulty.ts';
import { ENCHANT_SHARE, multishotAngles, RIFT_BOLTS } from '../../game/enemies.ts';
import { ELITE_LEVELS, TERROR_ZONE } from '../../game/experience.ts';
import { DIFFICULTY_ITEM_LEVELS } from '../../game/items.ts';
import koTable from '../../game/lang/ko.json';
import { Translator } from '../../game/lang/translate.ts';
import {
  AURA_ENCHANTED,
  AURA_TOP_LEVEL,
  convictionResist,
  fanaticismDamage,
  fanaticismSpeed,
  holyFreezeSlow,
  mightDamage,
  PERDELAY,
  rollAura,
  type MonsterAuraId,
} from '../../game/monsterAuras.ts';
import { GUIDED } from '../../game/monsterMissiles.ts';
import { CHAMPION_CHANCE, koreanMonsterName, MINION_MODS, modResists, RANDOM_MODS, RANDOM_UNIQUE_MINIONS, randomUniqueMods } from '../../game/randomUniques.ts';
import { SIEGE_NAME } from '../../game/siege/siege.ts';
import { WAVES } from '../../game/terrorWaves.ts';
import { TIER_LIFE_FROM, TIER_LIFE_STEP } from '../../leaderboard/rules.ts';
import { HELL_OPENING_IMMUNE } from '../../game/upgrades.ts';
import type { Element } from '../../game/types.ts';
import { ELEMENTS, type Line } from '../text.ts';
import type { Section, WrittenPage } from './types.ts';

const pct = (x: number) => `${Math.round(x * 100)}%`;
const num = (x: number) => String(Number(x.toFixed(2)));
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
const line = (en: string, ko: string): Line => ({ en, ko });

const translator = new Translator([koTable as Record<string, string>]);
const HANGUL = /[가-힣]/;
/** A game name in both languages: D2R's Korean for it (ko.json, its monster: entry first), else the English. */
const name = (en: string): Line => {
  const ko = translator.translateAs('monster', en);
  return { en, ko: HANGUL.test(ko) ? ko.replace(/\s*\(.*\)$/, '') : en };
};
/** A name's plural: "Vile Witches", "Stygian Furies", "Sand Leapers". */
const pluralOf = (en: string) => (/(ch|sh|s)$/.test(en) ? `${en}es` : /[^aeiou]y$/.test(en) ? `${en.slice(0, -1)}ies` : `${en}s`);
/** Several names: "A, B and C" and "A, B, C". */
const names = (list: string[], plural = false): Line => {
  const lines = list.map(name);
  const en = lines.map((l) => (plural ? pluralOf(l.en) : l.en));
  return { en: en.length > 1 ? `${en.slice(0, -1).join(', ')} and ${en.at(-1)}` : en[0], ko: lines.map((l) => l.ko).join(', ') };
};
/** `word` with its Korean particle, by whether its last syllable ends in a consonant. */
const josa = (word: string, [after, bare]: [string, string]) => {
  const c = word.charCodeAt(word.length - 1);
  return word + (c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 !== 0 ? after : bare);
};
const EUN: [string, string] = ['은', '는'];
const I: [string, string] = ['이', '가'];
const EUL: [string, string] = ['을', '를'];
/** One `n`th in words. */
const part = (x: number): Line => ({ 2: line('half', '절반'), 3: line('a third', '3분의 1'), 4: line('a quarter', '4분의 1') })[Math.round(1 / x)] ?? line(pct(x), pct(x));

const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
/** A name that opens with "The", in the middle of a sentence. */
const lower = (s: string) => s.replace(/^The /, 'the ');

const DIFFS: Difficulty[] = ['normal', 'nightmare', 'hell'];
const DIFF_NAME: Record<Difficulty, Line> = { normal: line('Normal', '보통'), nightmare: line('Nightmare', '악몽'), hell: line('Hell', '지옥') };

// literal: src/game/enemies.ts:78-79 ELITE.d2 (champion life 8, damage 1.5, pace 1.15, experience 3; unique life 12,
// damage 1.25, experience 5), :85 QUEST_BOSS_LIFE (3), :97 MINION_LIFE (2), :99 UNIQUE_MINION_XP (5).
const ELITE = { champion: { life: 8, damage: 1.5, pace: 1.15, xp: 3 }, unique: { life: 12, damage: 1.25, xp: 5 }, questBoss: 3, minion: 2, minionXp: 5 };
// literal: src/game/enemies.ts:480-494 MODS: Extra Strong might 2, Extra Fast speed 1.4 and haste 1.5, Fanatic speed
// 1.2, Berserker might 1.85 and life 0.25, Possessed life 2.
const MODS = { strong: 2, fast: { pace: 1.4, attack: 1.5 }, fanatic: 1.2, berserker: { might: 1.85, life: 0.25 }, possessed: 2 };
// literal: src/game/monsterMissiles.ts:285-286 hitMods: Cold Enchanted's and a Ghostly champion's chill 2 s, Spectral
// Hit's 1.5 s on a third of its hits (simRandom() < 0.33).
const HIT_CHILL = { cold: 2, spectral: 1.5, spectralShare: 0.33 };
// literal: src/game/playerAfflictions.ts:32 AMPLIFY_SECONDS (6) and :37 DECREPIFY_SECONDS (5).
const CURSE_SECONDS = { amplify: 6, decrepify: 5 };
// literal: src/game/enemies.ts:917 staggerEnemy, `amount < e.maxLife / 8`: a hit of an eighth of its life makes it flinch.
const FLINCH = 8;
// literal: src/game/enemies.ts:167 HEAL_SHARE (0.35) and :173 HEAL_UNDER (a priest's 0.6, the Council's 0.7, HOR-4056).
const HEAL = { share: 0.35, priest: 0.6, council: 0.7 };
// literal: src/game/enemies.ts:253 BONE_SPIRIT_SHARE (0.15), half D2's 30% (monstats aip6).
const BONE_SPIRIT = { share: 0.15, d2: 0.3 };
// literal: src/game/enemies.ts:400-401 SHOUT_TIME (8) and SHOUT_RESIST (0.75).
const SHOUT = { seconds: 8, taken: 0.75 };
// literal: src/game/enemies.ts:348 and :350 PRISON_TIME (5) and PRISON_REST (14).
const PRISON = { seconds: 5, every: 14 };
// literal: src/game/enemies.ts:385 CORPSES_PER_CAST (2): Nihlathak's Corpse Explosion bursts this many at a time.
const NIHLATHAK_CORPSES = 2;
// literal: src/game/stage.ts:1204 championPack's `2 + Math.floor(simRandom() * 2)`: a pack of 2 or 3.
const CHAMPION_PACK = [2, 3];
// literal: src/game/enemies.ts:449-450 EFFIGY_BELOW (0.85) and EFFIGY_LIFE (0.3).
const EFFIGY = { below: 0.85, life: 0.3 };

/** The second each /players step comes at in a run that started on `difficulty`, by the game's own rule (difficulty.ts playersAt). */
function normalSteps(difficulty: Difficulty = 'normal') {
  const steps: { players: number; at: number }[] = [];
  for (let at = 0; at <= ACT_LENGTH; at++) {
    const players = playersAt({ difficulty, time: at, actStart: 0, terror: undefined, pastBaal: 0 } as Parameters<typeof playersAt>[0]);
    if (steps.at(-1)?.players !== players) steps.push({ players, at });
  }
  return steps;
}

/** The first monster level whose hit is cut on Normal (difficulty.ts monsterHitShare). */
function firstCutLevel() {
  let level = 1;
  while (monsterHitShare(level) >= 1 && level < 99) level++;
  return level;
}

/** What a mod adds to a monster's resistances with none of its own (randomUniques.ts modResists). */
const adds = (mod: string) => modResists({}, [mod]) ?? {};
/** The resistance at which a mod stops adding to `element` (randomUniques.ts modResists' `below`). */
function addsBelow(mod: string, element: Element) {
  for (let r = 0; r <= 200; r++) if (modResists({ [element]: r }, [mod])?.[element] === r) return r;
  return Infinity;
}
/** How many immunities stop the mods adding resistance (randomUniques.ts modResists). */
function immunityCap() {
  const others: Element[] = ['fire', 'cold', 'poison', 'physical', 'magic'];
  let cap = 0;
  while (cap < others.length && modResists(Object.fromEntries(others.slice(0, cap).map((e) => [e, 100])), ['lightning'])) cap++;
  return cap;
}

const event = (act: number, id: string) => ACTS[act].events.find((e) => 'id' in e && e.id === id) as { life?: number } | undefined;

function sections(): Section[] {
  const normal = DIFFICULTY.normal;
  const nightmare = DIFFICULTY.nightmare;
  const hell = DIFFICULTY.hell;
  const steps = normalSteps();
  const cut = firstCutLevel();
  // What a monster with 100 times its Normal life (or hit) in Diablo II's Nightmare or Hell has here: a share of the jump.
  const jump = (share: number) => Math.round(Math.pow(100, share));
  const nmLife = jump(CONTINUED_TAKEN.life.nightmare);
  const hellLife = jump(CONTINUED_TAKEN.life.hell);
  const fullHit = CONTINUED_TAKEN.damage === 1 && CONTINUED_TAKEN.xp.nightmare === 1 && CONTINUED_TAKEN.xp.hell === 1;
  // A new level-1 hero's Nightmare or Hell run: TAKEN's shares, /players climbing to its top, FRESH_HARD_BOSS.
  const freshSteps = normalSteps('nightmare');
  const exampleUnique = 'Gloom Fang the Hungry';
  const exampleUniqueKo = koreanMonsterName((context, text) => translator.translateAs(context, text), exampleUnique);
  const [minMinions, maxMinions] = RANDOM_UNIQUE_MINIONS;
  const uniqueMods = DIFFS.map((d) => randomUniqueMods(d).length);
  const flavours = normal.champions.length;
  const resist = adds('resist');
  const spectral = adds('spectralhit');
  const immunities = immunityCap();
  const hellImmune = HELL_OPENING_IMMUNE.map((e) => ELEMENTS[e]);
  const auraOf = (id: MonsterAuraId, level: number) => rollAura(level, 1, id).level;
  const auraLevels = [20, 50, 85, AURA_TOP_LEVEL];
  const holyShockFrom = AURA_ENCHANTED.find((a) => a.id === 'holyShock')!.from;
  const ancient = event(4, 'ancient-barbarian-1')?.life ?? 1;
  const general = event(4, 'baal-subject-1')?.life ?? 1;
  const hephasto = event(3, 'the-feature-creep')?.life ?? 1;
  const mephisto = ACTS[2].boss.life ?? 1;
  const throneWaves = ACTS[4].events.filter((e) => e.type === 'superUnique' && e.wave).length;
  const seals = ACTS[3].events.filter((e) => e.type === 'superUnique' && e.seal).length;
  const guided = GUIDED.monbonespirit;
  const extraShots = multishotAngles({ x: 0, y: 0 }, { x: 200, y: 0 }, 0).length;
  // The High Council: those in Travincal, and those by Mephisto's door in the act's last minute.
  const councilAt = ACTS[2].events.filter((e) => e.type === 'superUnique' && e.monster.startsWith('councilmember')).map((e) => e.at);
  const byDoor = councilAt.filter((at) => at >= ACT_LENGTH - 60).length;
  const inTravincal = councilAt.length - byDoor;
  const k = (l: Line) => l.ko;
  // The Siege's name: ko.json's own line for it.
  const siege = line(SIEGE_NAME, (koTable as Record<string, string>)[SIEGE_NAME] ?? SIEGE_NAME);

  const fallen = name('Fallen');
  const shaman = name('Fallen Shaman');
  const andariel = name('Andariel');
  const duriel = name('Duriel');
  const meph = name('Mephisto');
  const diablo = name('Diablo');
  const baal = name('Baal');
  const izual = name('Izual');
  const nihlathak = name('Nihlathak');
  const cowKing = name('The Cow King');
  const bovine = name('Hell Bovine');
  const raven = name('Blood Raven');
  const radament = name('Radament');
  const summoner = name('The Summoner');
  const coldworm = name('Coldworm the Burrower');
  const deSeis = name('Lord De Seis');
  const heph = name('Hephasto the Armorer');
  const council = names(['Toorc Icefist', 'Geleb Flamefinger', 'Ismail Vilehand', 'Bremm Sparkfist', 'Wyand Voidbringer', 'Maffer Dragonhand']);
  const teleporters = names(['Icehawk Riftwing', 'Wyand Voidbringer']);
  const ancients = names(['Talic the Defender', 'Madawc the Guardian', 'Korlic the Protector']);
  const talic = name('Talic the Defender');
  const madawc = name('Madawc the Guardian');
  const korlic = name('Korlic the Protector');
  const sealBosses = names(['Infector of Souls', 'Lord De Seis', 'Grand Vizier of Chaos']);
  const generals = names(['Colenzo the Annihilator', 'Achmel the Cursed', 'Bartuc the Bloody', 'Ventar the Unholy', 'Lister the Tormentor']);
  const pindle = name('Pindleskin');
  // literal: the monsters whose monstats row has the boss flag (bestiary.ts MonsterType.boss, enemies.ts:604-605
  // QUEST_BOSS_LIFE) among the acts' named uniques and super uniques: Blood Raven, Griswold, Radament, the Summoner,
  // Izual and Nihlathak (monster-catalog.json flags), and the Smith, whose row has none but whose life is boss-sized
  // (enemies.ts:87 BOSS_SIZED, HOR-3968).
  const questBosses = names(['Blood Raven', 'The Smith', 'Griswold', 'Radament', 'The Summoner', 'Izual', 'Nihlathak']);
  questBosses.en = questBosses.en.replaceAll(' The ', ' the ');

  const mod = (en: string, ko: string) => line(en, ko);
  const minionCarries = (id: string) => (MINION_MODS.includes(id) ? line('Yes', '예') : line('No', '아니요'));

  return [
    {
      id: 'level',
      title: line('Monster level and strength', '괴물 레벨과 강함'),
      rules: [
        line(
          `Every monster has a Diablo II monster level. As in Diablo II, its life, damage and experience are its own share of what that level gives, scaled to the game’s pace.`,
          `모든 괴물에게는 디아블로 II의 괴물 레벨이 있습니다. 디아블로 II처럼 생명력, 피해, 경험치는 그 레벨의 값에 괴물마다 정해진 비율을 곱한 것이며, 이 게임의 속도에 맞게 조정됩니다.`,
        ),
        line(
          `On Normal a monster stands at its own level. On Nightmare and Hell its experience and drops go by the difficulty’s area levels, as in Diablo II: from <b>${DIFFICULTY_ITEM_LEVELS.nightmare[0]}</b> in the Blood Moor to <b>${DIFFICULTY_ITEM_LEVELS.nightmare[1]}</b> in the Throne of Destruction on Nightmare, and from <b>${DIFFICULTY_ITEM_LEVELS.hell[0]}</b> to <b>${DIFFICULTY_ITEM_LEVELS.hell[1]}</b> in Hell. Each act’s levels are in <a href="@wiki/items/#item-level">Items</a>.`,
          `보통에서는 괴물이 자기 레벨을 가집니다. 악몽과 지옥에서는 디아블로 II처럼 경험치와 드롭이 그 난이도의 지역 레벨을 따릅니다. 악몽은 핏빛 황무지의 <b>${DIFFICULTY_ITEM_LEVELS.nightmare[0]}</b>부터 파괴의 왕좌의 <b>${DIFFICULTY_ITEM_LEVELS.nightmare[1]}</b>까지, 지옥은 <b>${DIFFICULTY_ITEM_LEVELS.hell[0]}</b>부터 <b>${DIFFICULTY_ITEM_LEVELS.hell[1]}</b>까지입니다. 막마다의 레벨은 <a href="@wiki/items/#item-level">아이템</a>에 있습니다.`,
        ),
        line(
          `A champion stands <b>${ELITE_LEVELS.champion}</b> levels above its monster, and a unique and its minions <b>${ELITE_LEVELS.unique}</b>, as in Diablo II. Act bosses, super uniques and the uniques the acts name can rise to meet your level: see <a href="@wiki/a-run/#boss">A run</a>.`,
          `디아블로 II처럼 정예 괴물은 원래 괴물보다 <b>${ELITE_LEVELS.champion}</b>레벨, 고유 괴물과 그 하수인은 <b>${ELITE_LEVELS.unique}</b>레벨 높습니다. 막 우두머리, 특수 고유 괴물, 막에 이름이 정해진 고유 괴물은 내 레벨에 맞춰 오를 수 있습니다. <a href="@wiki/a-run/#boss">한 판</a>을 참고하세요.`,
        ),
        line(
          `On Nightmare and Hell a monster takes Diablo II’s jump in life over its Normal self: one with 100 times its Normal life in Diablo II has <b>${nmLife}</b> times here on Nightmare and <b>${hellLife}</b> in Hell.`,
          `악몽과 지옥에서 괴물은 보통에 비해 디아블로 II의 증가폭만큼 생명력이 오릅니다. 디아블로 II에서 보통의 100배 생명력을 가진 괴물은 여기서 악몽 <b>${nmLife}</b>배, 지옥 <b>${hellLife}</b>배입니다.`,
        ),
        ...(fullHit
          ? [
              line(
                `On Nightmare and Hell a monster’s damage and experience take Diablo II’s jump from Normal in full.`,
                `악몽과 지옥에서 괴물의 피해와 경험치는 보통에서 오르는 디아블로 II의 증가폭을 그대로 받습니다.`,
              ),
            ]
          : []),
        line(
          `On Normal, monsters from level <b>${cut}</b> on hit for less than Diablo II’s: a level-20 monster for <b>${pct(monsterHitShare(20))}</b> of its hit, a level-30 one <b>${pct(monsterHitShare(30))}</b>, a level-40 one <b>${pct(monsterHitShare(40))}</b>. On Nightmare and Hell every monster hits in full.`,
          `보통에서는 <b>${cut}</b>레벨 이상의 괴물이 디아블로 II보다 약하게 때립니다. 20레벨 괴물은 피해의 <b>${pct(monsterHitShare(20))}</b>, 30레벨은 <b>${pct(monsterHitShare(30))}</b>, 40레벨은 <b>${pct(monsterHitShare(40))}</b>로 때립니다. 악몽과 지옥에서는 모든 괴물이 온전히 때립니다.`,
        ),
        line(
          `A <a href="@wiki/terror/#monsters">Terror tier</a>’s monsters stand at the tier’s monster level, which climbs with the tier. In <a href="@wiki/the-siege/#run">${siege.en}</a> they stand at the tier its clock has reached as they come.`,
          `<a href="@wiki/terror/#monsters">공포 영역 단계</a>의 괴물은 단계에 따라 오르는 그 단계의 괴물 레벨을 가집니다. <a href="@wiki/the-siege/#run">${siege.ko}</a>에서는 괴물이 나올 때 시계가 도달한 단계의 레벨을 가집니다.`,
        ),
        line(
          `This page’s Nightmare and Hell numbers are those of a run with your banked hero, which is every run there. Where your class has the difficulty open but no banked hero (an older save, say), a run there with a new hero at level 1 is softer: a monster with 100 times its Normal life in Diablo II has <b>${jump(TAKEN.life.nightmare)}</b> times here on Nightmare and <b>${jump(TAKEN.life.hell)}</b> in Hell, one that hits 100 times as hard hits <b>${jump(TAKEN.damage.nightmare)}</b> and <b>${jump(TAKEN.damage.hell)}</b> times as hard, /players climbs to <b>${freshSteps.at(-1)!.players}</b> over each act, and an act boss has <b>${FRESH_HARD_BOSS.life}</b> times his life.`,
          `이 페이지의 악몽과 지옥 수치는 보관된 영웅으로 하는 판의 수치이며, 그곳의 모든 판이 그렇습니다. 직업이 그 난이도를 열었지만 보관된 영웅이 없으면(예전 저장 데이터 등) 레벨 1 새 영웅으로 하는 판은 더 약합니다. 디아블로 II에서 보통의 100배 생명력을 가진 괴물은 여기서 악몽 <b>${jump(TAKEN.life.nightmare)}</b>배, 지옥 <b>${jump(TAKEN.life.hell)}</b>배이고, 100배로 때리는 괴물은 <b>${jump(TAKEN.damage.nightmare)}</b>배, <b>${jump(TAKEN.damage.hell)}</b>배로 때리며, /players는 막마다 <b>${freshSteps.at(-1)!.players}</b>까지 오르고, 막 우두머리의 생명력은 <b>${FRESH_HARD_BOSS.life}</b>배입니다.`,
        ),
      ],
    },
    {
      id: 'players',
      title: line('/players', '/players'),
      rules: [
        line(
          `Diablo II’s /players setting makes every monster tougher, as if more players were in the game. Here it climbs over each act on its own.`,
          `디아블로 II의 /players 설정은 게임에 플레이어가 더 있는 것처럼 모든 괴물을 강하게 만듭니다. 여기서는 막마다 저절로 올라갑니다.`,
        ),
        line(
          `On Normal each act opens at /players <b>${steps[0].players}</b> and steps up ${steps
            .slice(1)
            .map((s) => `to <b>${s.players}</b> at ${clock(s.at)}`)
            .join(', ')}, where it stays through the act boss.`,
          `보통에서는 막마다 /players <b>${steps[0].players}</b>로 시작해 ${steps
            .slice(1)
            .map((s) => `${clock(s.at)}에 <b>${s.players}</b>`)
            .join(', ')}로 오르고, 막 우두머리까지 그대로입니다.`,
        ),
        line(
          `On Nightmare and Hell every act plays at /players <b>${CONTINUED_PLAYERS}</b> from its first second, Diablo II’s top. A new hero’s run at level 1 there climbs instead, a step every <b>${freshSteps[1].at}</b> seconds, to <b>${freshSteps.at(-1)!.players}</b>.`,
          `악몽과 지옥에서는 모든 막이 첫 초부터 디아블로 II의 최대치인 /players <b>${CONTINUED_PLAYERS}</b>로 진행됩니다. 그곳에서 레벨 1 새 영웅으로 하는 판은 대신 <b>${freshSteps[1].at}</b>초마다 한 단계씩 <b>${freshSteps.at(-1)!.players}</b>까지 오릅니다.`,
        ),
        line(
          `Each player past the first adds <b>+${pct(playersLife(2) - 1)}</b> to a monster’s life and experience, as in Diablo II. On Nightmare and Hell each also adds <b>+${num((playersDamage('hell', 2) - 1) * 100)}%</b> to its damage. Normal’s monsters don’t hit harder for it.`,
          `디아블로 II처럼 첫 번째 이후 플레이어 한 명마다 괴물의 생명력과 경험치가 <b>+${pct(playersLife(2) - 1)}</b> 늘어납니다. 악몽과 지옥에서는 피해도 <b>+${num((playersDamage('hell', 2) - 1) * 100)}%</b>씩 늘어납니다. 보통의 괴물은 피해가 늘지 않습니다.`,
        ),
        line(
          `An act boss takes no /players outside a Terror tier: his life grows the further into the run he comes instead.`,
          `공포 영역 단계가 아니면 막 우두머리는 /players를 받지 않습니다. 대신 한 판에서 늦게 나올수록 생명력이 커집니다.`,
        ),
        line(
          `A <a href="@wiki/terror/#monsters">Terror tier</a> plays at /players <b>${tierPlayersTop(1)}</b> at tier 1 and one more each tier from tier <b>${PAST_8_FROM}</b>: <b>${tierPlayersTop(PAST_8_FROM)}</b> there. Past ${D2_MAX_PLAYERS} it adds life and damage, but no more experience, and no more Attack Rating: monsters aim as at /players ${D2_MAX_PLAYERS} (<a href="@wiki/stats/#defense">Stats</a>).`,
          `<a href="@wiki/terror/#monsters">공포 영역 단계</a>는 1단계에서 /players <b>${tierPlayersTop(1)}</b>이며, <b>${PAST_8_FROM}</b>단계부터 단계마다 하나씩 올라 그 단계에서 <b>${tierPlayersTop(PAST_8_FROM)}</b>입니다. ${D2_MAX_PLAYERS}을 넘으면 생명력과 피해만 늘고 경험치와 공격 등급은 늘지 않습니다. 괴물은 /players ${D2_MAX_PLAYERS}처럼 적중을 굴립니다(<a href="@wiki/stats/#defense">수치</a>).`,
        ),
        line(
          `Past tier <b>${BOSS_PLAYERS_FROM}</b> a tier’s act boss counts, for his life alone, the tier’s /players plus <b>${BOSS_PLAYERS_PAST}</b> for each tier past ${BOSS_PLAYERS_FROM}: /players <b>${tierBossPlayers(200)}</b> at tier 200, where his horde plays at <b>${tierPlayersTop(200)}</b>. His damage and experience stay the tier’s. A Pandemonium level’s uber and Uber Tristram’s Prime Evils keep the tier’s.`,
          `<b>${BOSS_PLAYERS_FROM}</b>단계를 넘으면 단계의 막 우두머리는 생명력에 한해 단계의 /players에 ${BOSS_PLAYERS_FROM}단계를 넘은 단계마다 <b>${BOSS_PLAYERS_PAST}</b>씩 더해 셉니다. 200단계에서 무리는 /players <b>${tierPlayersTop(200)}</b>, 우두머리는 <b>${tierBossPlayers(200)}</b>입니다. 피해와 경험치는 단계 그대로입니다. 판데모니움 지역의 우버와 우버 트리스트럼의 대악마는 단계의 /players를 그대로 가집니다.`,
        ),
        line(
          // HOR-8337: past TIER_LIFE_FROM a tier's monsters climb by a fixed step (rules.ts tierLifeScale, enemies.ts lifeScale).
          `Past tier <b>${TIER_LIFE_FROM}</b> each tier’s monsters have <b>${Math.round((TIER_LIFE_STEP - 1) * 10000) / 100}%</b> more life than the tier before’s. Their damage doesn’t grow with it (<a href="@wiki/terror/#monsters">Terror tiers</a>).`,
          `<b>${TIER_LIFE_FROM}</b>단계를 넘으면 각 단계의 괴물은 이전 단계보다 생명력이 <b>${Math.round((TIER_LIFE_STEP - 1) * 10000) / 100}%</b> 많습니다. 피해는 이에 따라 늘지 않습니다(<a href="@wiki/terror/#monsters">공포 영역 단계</a>).`,
        ),
      ],
      tables: [
        {
          head: [line('/players', '/players'), line('Life', '생명력'), line('Experience', '경험치'), line('Damage, Nightmare and Hell', '피해 (악몽, 지옥)')],
          numeric: true,
          rows: Array.from({ length: D2_MAX_PLAYERS }, (_, i) => i + 1).map((p) => [
            p,
            `×${num(playersLife(p))}`,
            `×${num(playersExperience(p))}`,
            `×${num(playersDamage('hell', p))}`,
          ]),
        },
      ],
    },
    {
      id: 'ranks',
      title: line('Ranks', '등급'),
      rules: [
        line(
          `Monsters come in five ranks: the horde’s ordinary monsters, champions (blue names), uniques (gold names, with minions), super uniques (Diablo II’s named monsters, such as Bishibosh) and the act bosses.`,
          `괴물은 다섯 등급입니다. 무리의 일반 괴물, 정예 괴물(파란 이름), 고유 괴물(금색 이름, 하수인 동반), 특수 고유 괴물(비시보시 같은 디아블로 II의 이름 있는 괴물), 막 우두머리입니다.`,
        ),
        line(
          `A champion comes in a pack of <b>${CHAMPION_PACK[0]}</b> or <b>${CHAMPION_PACK[1]}</b> of its kind. Every act sends one every <b>${CHAMPION_EVERY}</b> seconds, and the field brings more: see <a href="@wiki/a-run/#elites">A run</a>.`,
          `정예 괴물은 같은 종류 <b>${CHAMPION_PACK[0]}</b>-<b>${CHAMPION_PACK[1]}</b>마리가 무리로 옵니다. 막마다 <b>${CHAMPION_EVERY}</b>초에 한 번 나오고, 필드도 더 데려옵니다. <a href="@wiki/a-run/#elites">한 판</a>을 참고하세요.`,
        ),
        line(
          `<b>${Math.round((1 - CHAMPION_CHANCE) * 5)}</b> in 5 of the field’s elite packs are random uniques, a monster of the area with a name such as “${exampleUnique}” and <b>${minMinions}</b>-<b>${maxMinions}</b> minions of its kind. It has <b>${uniqueMods[0]}</b> random mod on Normal, <b>${uniqueMods[1]}</b> on Nightmare and <b>${uniqueMods[2]}</b> in Hell, none twice.`,
          `필드의 정예 무리 5개 중 <b>${Math.round((1 - CHAMPION_CHANCE) * 5)}</b>개는 무작위 고유 괴물입니다. “${exampleUniqueKo}” 같은 이름을 가진 그 지역의 괴물로, 같은 종류의 하수인 <b>${minMinions}</b>-<b>${maxMinions}</b>마리를 거느립니다. 무작위 속성이 보통 <b>${uniqueMods[0]}</b>개, 악몽 <b>${uniqueMods[1]}</b>개, 지옥 <b>${uniqueMods[2]}</b>개 붙으며, 같은 속성은 두 번 붙지 않습니다.`,
        ),
        line(
          `A super unique comes with Diablo II’s own mods and minions, plus <b>${nightmare.extraMods}</b> random mod on Nightmare and <b>${hell.extraMods}</b> in Hell. ${summoner.en} has none: Diablo II places him as his plain monster.`,
          `특수 고유 괴물은 디아블로 II의 고유 속성과 하수인을 가지고 오며, 악몽에서는 무작위 속성 <b>${nightmare.extraMods}</b>개, 지옥에서는 <b>${hell.extraMods}</b>개가 더 붙습니다. ${josa(k(summoner), EUN)} 속성이 없습니다. 디아블로 II가 그를 일반 괴물로 배치하기 때문입니다.`,
        ),
        line(
          `Act bosses, super uniques and the uniques the acts name come for you at about your pace, and catch up faster from off the screen. Champions and random uniques move at their own pace.`,
          `막 우두머리, 특수 고유 괴물, 막에 이름이 정해진 고유 괴물은 대략 내 속도로 다가오며, 화면 밖에서는 더 빨리 따라잡습니다. 정예 괴물과 무작위 고유 괴물은 자기 속도로 움직입니다.`,
        ),
        line(
          `A champion has <b>${ELITE.champion.life}</b> times its monster’s life on Normal, <b>×${ELITE.champion.damage}</b> its physical damage, <b>${pct(ELITE.champion.pace - 1)}</b> more pace and <b>${ELITE.champion.xp}</b> times its experience. On Nightmare and Hell it has a smaller share of extra life, as in Diablo II (the table below).`,
          `정예 괴물은 보통에서 원래 괴물의 생명력 <b>${ELITE.champion.life}</b>배, 물리 피해 <b>×${ELITE.champion.damage}</b>, 속도 <b>${pct(ELITE.champion.pace - 1)}</b> 증가, 경험치 <b>${ELITE.champion.xp}</b>배를 가집니다. 악몽과 지옥에서는 디아블로 II처럼 추가 생명력의 비율이 작아집니다(아래 표).`,
        ),
        line(
          `A unique or a super unique has <b>${ELITE.unique.life}</b> times its monster’s life on Normal, <b>×${ELITE.unique.damage}</b> its physical damage and <b>${ELITE.unique.xp}</b> times its experience. A named one whose life is already a boss’s in Diablo II (${questBosses.en}) has <b>${ELITE.questBoss}</b> times its life instead.`,
          `고유 괴물과 특수 고유 괴물은 보통에서 원래 괴물의 생명력 <b>${ELITE.unique.life}</b>배, 물리 피해 <b>×${ELITE.unique.damage}</b>, 경험치 <b>${ELITE.unique.xp}</b>배를 가집니다. 디아블로 II에서 이미 우두머리만큼 생명력이 큰 이름 있는 괴물(${questBosses.ko})은 대신 생명력 <b>${ELITE.questBoss}</b>배입니다.`,
        ),
        line(
          `A unique’s minions have <b>${ELITE.minion}</b> times their monster’s life on Normal and give <b>${ELITE.minionXp}</b> times its experience, as in Diablo II. They carry only some of their leader’s mods (the mods table below), and gain no resistance from them.`,
          `디아블로 II처럼 고유 괴물의 하수인은 보통에서 원래 괴물의 생명력 <b>${ELITE.minion}</b>배를 가지고 경험치 <b>${ELITE.minionXp}</b>배를 줍니다. 우두머리의 속성 중 일부만 가지며(아래 속성 표), 속성으로 저항이 오르지 않습니다.`,
        ),
        line(
          `A monster flinches when a single hit takes an ${FLINCH === 8 ? 'eighth' : `1/${FLINCH}`} of its life or more. Diablo II’s bosses never flinch. As it flinches, is knocked back or dies, a blow of fire, cold or lightning, a Crushing Blow or thorns shows on it, as in Diablo II, and one standing in a fire burns. Many monsters bleed as they’re hit, some green, and others, such as skeletons and ghosts, not at all. One in five monsters that die chilled or frozen shatters into ice, and a Cold Enchanted unique always does. Its corpse is still there for your corpse skills, though you can’t see it. Some monsters die their own way, as in Diablo II: an Undead Fetish falls apart into bones, a Doom Knight burns, a frog demon bursts, a vulture sheds its feathers, and a Fetish Shaman leaves a Fetish’s body.`,
          `한 번의 공격으로 생명력의 ${FLINCH}분의 1 이상을 잃으면 괴물이 움찔합니다. 디아블로 II의 우두머리는 움찔하지 않습니다. 움찔하거나 밀려나거나 죽을 때 디아블로 II처럼 화염, 냉기, 번개 공격과 강타, 가시가 괴물에게 보이며, 불 위에 선 괴물은 불탑니다. 많은 괴물이 맞을 때 피를 흘리며, 일부는 초록 피를 흘리고, 해골과 유령 같은 괴물은 피를 흘리지 않습니다. 냉기에 걸리거나 얼어붙은 채 죽는 괴물 다섯 중 하나는 얼음으로 산산조각 나며, 냉기 강화 고유 괴물은 언제나 그렇습니다. 시체는 보이지 않아도 시체 기술에 쓸 수 있게 남아 있습니다. 디아블로 II처럼 일부 괴물은 저마다의 방식으로 죽습니다. 언데드 우상족은 뼈로 흩어지고, 파멸의 기사는 불타며, 개구리 악마는 터지고, 독수리는 깃털을 흩날리고, 우상족 영매는 우상족의 시체를 남깁니다.`,
        ),
        line(
          `What each rank drops is in <a href="@wiki/items/#drops">Items</a>. The last of an act’s timed champion pack, each named unique and super unique, and each act boss also leave a chest: see <a href="@wiki/a-run/#chests">A run</a>.`,
          `등급마다 떨어뜨리는 것은 <a href="@wiki/items/#drops">아이템</a>에 있습니다. 막의 정해진 시간에 오는 정예 괴물 무리 중 마지막 괴물, 막에 이름이 정해진 고유 괴물과 특수 고유 괴물, 막 우두머리는 상자도 남깁니다. <a href="@wiki/a-run/#chests">한 판</a>을 참고하세요.`,
        ),
      ],
      tables: [
        {
          head: [line('Rank', '등급'), ...DIFFS.map((d) => ({ en: `Life, ${DIFF_NAME[d].en}`, ko: `생명력 (${DIFF_NAME[d].ko})` }))],
          numeric: true,
          rows: [
            [line('Champion', '정예 괴물'), ...DIFFS.map((d) => `×${num(ELITE.champion.life * DIFFICULTY[d].championLife)}`)],
            [line('Unique, super unique', '고유 괴물, 특수 고유 괴물'), ...DIFFS.map((d) => `×${num(ELITE.unique.life * DIFFICULTY[d].uniqueLife)}`)],
            [line('Minion', '하수인'), ...DIFFS.map((d) => `×${num(ELITE.minion * DIFFICULTY[d].minionLife)}`)],
          ],
        },
      ],
    },
    {
      id: 'champions',
      title: line('Champion packs', '정예 괴물 무리'),
      rules: [
        line(
          `A champion pack is all of one Diablo II flavour, each one time in ${flavours === 5 ? 'five' : flavours} on every difficulty: Champion, Ghostly, Fanatic, Possessed or Berserker.`,
          `정예 괴물 무리는 모두 한 가지 디아블로 II 유형이며, 모든 난이도에서 각 유형이 ${flavours}번에 한 번씩 나옵니다. 정예, 유령, 광신도, 빙의된, 광전사입니다.`,
        ),
        line(`Champion: a plain champion.`, `정예: 일반 정예 괴물입니다.`),
        line(
          `Ghostly: see-through, at its monster’s own pace, with <b>${modResists({}, ['ghostly'])!.physical}%</b> physical resistance. Its hits chill you for <b>${HIT_CHILL.cold}</b> seconds.`,
          `유령: 반투명하며 원래 괴물의 속도로 움직이고, 물리 저항이 <b>${modResists({}, ['ghostly'])!.physical}%</b>입니다. 공격에 맞으면 <b>${HIT_CHILL.cold}</b>초 동안 냉기에 걸립니다.`,
        ),
        line(
          `Fanatic: moves <b>${pct(MODS.fanatic - 1)}</b> faster than other champions, and swings at a champion’s pace.`,
          `광신도: 다른 정예 괴물보다 <b>${pct(MODS.fanatic - 1)}</b> 빠르게 움직이며, 공격 속도는 정예 괴물과 같습니다.`,
        ),
        line(
          `Possessed: <b>${MODS.possessed}</b> times a champion’s life. Curses, Battle Cry and Inner Sight take it as any champion.`,
          `빙의된: 정예 괴물의 <b>${MODS.possessed}</b>배 생명력을 가집니다. 저주와 전투의 함성, 내면의 시야는 다른 정예 괴물처럼 걸립니다.`,
        ),
        line(
          `Berserker: ${part(MODS.berserker.life).en} of a champion’s life, <b>+${pct(MODS.berserker.might - 1)}</b> physical damage on top of a champion’s, and its monster’s own pace.`,
          `광전사: 정예 괴물 생명력의 ${part(MODS.berserker.life).ko}, 정예 괴물의 피해에 더해 물리 피해 <b>+${pct(MODS.berserker.might - 1)}</b>, 원래 괴물의 속도를 가집니다.`,
        ),
        line(
          `A champion pack outside a Terror tier has no other mod. In a Terror tier every elite carries the tier’s affixes: see <a href="@wiki/terror/#affixes">Terror tiers</a>.`,
          `공포 영역 단계가 아니면 정예 괴물 무리에는 다른 속성이 없습니다. 공포 영역 단계에서는 모든 정예가 단계의 속성을 가집니다. <a href="@wiki/terror/#affixes">공포 영역 단계</a>를 참고하세요.`,
        ),
      ],
    },
    {
      id: 'mods',
      title: line('Elite mods', '정예 속성'),
      intro: line(
        `A unique’s random mods, and a super unique’s, are Diablo II’s. The table says what each does here, and whether its minions carry it.`,
        `고유 괴물과 특수 고유 괴물의 무작위 속성은 디아블로 II의 것입니다. 아래 표는 이 게임에서 각 속성이 하는 일과 하수인에게 이어지는지를 보여 줍니다.`,
      ),
      rules: [
        line(
          `A unique rolls from <b>${RANDOM_MODS.length}</b> mods. Magic Resistant never rolls on Normal. Multiple Shots rolls only on a monster that shoots, and Extra Fast only on one that walks. Lightning Enchanted never rolls on Sand Leapers.`,
          `고유 괴물은 <b>${RANDOM_MODS.length}</b>개의 속성 중에서 고릅니다. 마법 저항은 보통에서 나오지 않습니다. 다발 사격은 쏘는 괴물에게만, 매우 빠름은 걷는 괴물에게만 붙습니다. 번개 강화는 모래 껑충이에게 붙지 않습니다.`,
        ),
        line(
          `Extra Strong and an aura’s Might or Fanaticism raise only a monster’s physical damage, as in Diablo II: never its fire, cold or lightning, nor a skill missile’s own damage.`,
          `디아블로 II처럼 매우 강함과 오라의 위세, 광신은 괴물의 물리 피해만 올립니다. 화염, 냉기, 번개 피해나 기술 투사체 자체의 피해는 올리지 않습니다.`,
        ),
        line(
          `Fire, Cold and Lightning Enchanted add their element to every melee blow: about <b>${pct(ENCHANT_SHARE.unique)}</b> of the hit again for a champion or a unique, <b>${pct(ENCHANT_SHARE.minion.nightmare)}</b> for a minion on Nightmare and Hell, and nothing for a minion on Normal. Your resistance to it cuts it apart from the blow. Their shots carry none of the element, though a Cold Enchanted monster’s shots still chill you.`,
          `화염, 냉기, 번개 강화는 모든 근접 공격에 그 원소를 더합니다. 정예 괴물과 고유 괴물은 공격의 약 <b>${pct(ENCHANT_SHARE.unique)}</b>, 악몽과 지옥의 하수인은 <b>${pct(ENCHANT_SHARE.minion.nightmare)}</b>를 더하고, 보통의 하수인은 더하지 않습니다. 그 원소의 저항이 공격과 따로 줄여 줍니다. 원거리 공격에는 원소가 실리지 않지만, 냉기 강화 괴물의 원거리 공격은 여전히 냉기에 걸리게 합니다.`,
        ),
        line(
          `Only a champion or a unique bursts: Lightning Enchanted when struck, Fire and Cold Enchanted as it dies. A minion’s Enchanted only adds its element. Nothing bursts when the act boss’s fall takes the field down.`,
          `터지는 것은 정예 괴물과 고유 괴물뿐입니다. 번개 강화는 맞을 때, 화염과 냉기 강화는 죽을 때 터집니다. 하수인의 원소 강화는 원소만 더합니다. 막 우두머리가 쓰러지며 필드의 괴물이 함께 쓰러질 때는 아무것도 터지지 않습니다.`,
        ),
        line(
          `Lightning Enchanted lets out <b>${ENCHANTED_BOLTS}</b> charged bolts when hit, at most once every <b>${num(ENCHANTED_BOLT_REST)}</b> seconds. Each bolt strikes you on its own, all lightning.`,
          `번개 강화는 맞으면 번개 줄기 <b>${ENCHANTED_BOLTS}</b>개를 내보내며, 최대 <b>${num(ENCHANTED_BOLT_REST)}</b>초에 한 번입니다. 줄기는 하나하나 따로 맞으며, 모두 번개 피해입니다.`,
        ),
        line(
          `Only a hit lets the bolts out, as in Diablo II: a fire, a poison cloud or anything else burning on the ground under it never does.`,
          `디아블로 II처럼 줄기는 공격에 맞을 때만 나옵니다. 바닥에서 타는 불, 독 구름 같은 것으로는 나오지 않습니다.`,
        ),
        line(
          `Fire Enchanted bursts into flame as it dies if you’re close: a blast of physical damage and the same again as fire, which grows with its life, a smaller share of it on Nightmare and less again in Hell.`,
          `화염 강화는 죽을 때 가까이 있으면 불꽃으로 터집니다. 물리 피해와 같은 양의 화염 피해를 주며, 생명력에 따라 커지고 악몽에서는 그 비율이 작아지며 지옥에서는 더 작아집니다.`,
        ),
        line(
          `Cold Enchanted dies in a frost nova that chills you, longer the higher its level: <b>${num(enchantedChill({ enchanted: { level: 8, point: 0, life: 0 } }))}</b> seconds from a level-8 unique, <b>${num(enchantedChill({ enchanted: { level: 84, point: 0, life: 0 } }))}</b> from a level-84 one, and never more than <b>${num(enchantedChill({ enchanted: { level: 88, point: 0, life: 0 } }))}</b>, a level-88 one’s, in Terror too, before your cold resistance. Its hits chill you for <b>${HIT_CHILL.cold}</b> seconds.`,
          `냉기 강화는 죽을 때 서릿발을 일으켜 나를 냉기에 걸리게 하며, 레벨이 높을수록 오래갑니다. 냉기 저항 적용 전에 8레벨 고유 괴물은 <b>${num(enchantedChill({ enchanted: { level: 8, point: 0, life: 0 } }))}</b>초, 84레벨은 <b>${num(enchantedChill({ enchanted: { level: 84, point: 0, life: 0 } }))}</b>초이며, 공포 영역에서도 88레벨의 <b>${num(enchantedChill({ enchanted: { level: 88, point: 0, life: 0 } }))}</b>초를 넘지 않습니다. 공격에 맞으면 <b>${HIT_CHILL.cold}</b>초 동안 냉기에 걸립니다.`,
        ),
        line(
          `A super unique or quest unique that rose to meet your level keeps its own level and life for its Enchanted bolts, nova and blast: they are as strong as before it rose.`,
          `내 레벨에 맞춰 올라온 특수 고유 괴물과 퀘스트 고유 괴물의 원소 강화 줄기, 서릿발, 폭발은 올라오기 전의 자기 레벨과 생명력을 따르므로, 올라오기 전과 위력이 같습니다.`,
        ),
        line(
          `A unique’s mods raise its own resistances (the table), but never one it’s already immune to, so curses, auras and your -% to Enemy Resistance can still break that immunity. Once it has <b>${immunities}</b> immunities, no further mod raises any.`,
          `고유 괴물의 속성은 자기 저항을 올리지만(표), 이미 면역인 저항은 올리지 않으므로 저주, 오라, 적 저항 감소로 그 면역을 여전히 깰 수 있습니다. 면역이 <b>${immunities}</b>개가 되면 더 이상 어떤 속성도 저항을 올리지 않습니다.`,
        ),
      ],
      tables: [
        {
          head: [line('Mod', '속성'), line('What it does', '효과'), line('Minions carry it', '하수인에게 이어짐')],
          rows: [
            [line('Extra Strong', '매우 강함'), mod(`<b>+${pct(MODS.strong - 1)}</b> physical damage.`, `물리 피해 <b>+${pct(MODS.strong - 1)}</b>.`), minionCarries('strong')],
            [
              line('Extra Fast', '매우 빠름'),
              mod(
                `Moves <b>${pct(MODS.fast.pace - 1)}</b> and attacks <b>${pct(MODS.fast.attack - 1)}</b> faster.`,
                `이동 속도 <b>${pct(MODS.fast.pace - 1)}</b>, 공격 속도 <b>${pct(MODS.fast.attack - 1)}</b> 증가.`,
              ),
              minionCarries('fast'),
            ],
            [
              line('Cursed', '저주'),
              mod(
                `Each blow or shot that lands curses you with Amplify Damage for <b>${CURSE_SECONDS.amplify}</b> seconds (see <a href="@wiki/damage/#on-you">Damage</a>).`,
                `적중할 때마다 <b>${CURSE_SECONDS.amplify}</b>초 동안 피해 증폭 저주를 겁니다(<a href="@wiki/damage/#on-you">피해</a> 참고).`,
              ),
              minionCarries('curse'),
            ],
            [
              line('Magic Resistant', '마법 저항'),
              mod(
                `<b>+${resist.fire}%</b> fire, cold and lightning resistance, each still under ${addsBelow('resist', 'fire')}%.`,
                `화염, 냉기, 번개 저항 <b>+${resist.fire}%</b>, 각각 ${addsBelow('resist', 'fire')}% 미만일 때.`,
              ),
              minionCarries('resist'),
            ],
            [
              line('Fire Enchanted', '화염 강화'),
              mod(
                `Fire on every melee blow, a fire blast as it dies, <b>+${adds('fire').fire}%</b> fire resistance.`,
                `모든 근접 공격에 화염, 죽을 때 화염 폭발, 화염 저항 <b>+${adds('fire').fire}%</b>.`,
              ),
              minionCarries('fire'),
            ],
            [
              line('Cold Enchanted', '냉기 강화'),
              mod(
                `Cold on every melee blow, a chill on every hit, a frost nova as it dies, <b>+${adds('cold').cold}%</b> cold resistance.`,
                `모든 근접 공격에 냉기, 모든 공격에 냉기 효과, 죽을 때 서릿발, 냉기 저항 <b>+${adds('cold').cold}%</b>.`,
              ),
              minionCarries('cold'),
            ],
            [
              line('Lightning Enchanted', '번개 강화'),
              mod(
                `Lightning on every melee blow, charged bolts when struck, <b>+${adds('lightning').lightning}%</b> lightning resistance.`,
                `모든 근접 공격에 번개, 맞을 때 번개 줄기, 번개 저항 <b>+${adds('lightning').lightning}%</b>.`,
              ),
              minionCarries('lightning'),
            ],
            [
              line('Mana Burn', '마나 연소'),
              mod(
                `Each blow and shot that lands sets your skills’ recharges back, by what it would drain of a Diablo II mana pool, at most a whole recharge. A minion’s does nothing on Normal. <b>+${adds('manahit').magic}%</b> magic resistance.`,
                `적중한 근접 공격과 원거리 공격마다 디아블로 II의 마나에서 빼앗았을 만큼 기술의 재사용 대기 시간을 되돌리며, 최대 한 번의 재사용 대기 시간입니다. 보통의 하수인은 효과가 없습니다. 마법 저항 <b>+${adds('manahit').magic}%</b>.`,
              ),
              minionCarries('manahit'),
            ],
            [
              line('Teleportation', '순간이동'),
              mod(`Once you’re a short way off, it blinks to your side every few seconds.`, `내가 조금만 떨어져도 몇 초마다 내 옆으로 순간이동합니다.`),
              minionCarries('teleport'),
            ],
            [
              line('Spectral Hit', '혼령 타격'),
              mod(
                `${cap(part(HIT_CHILL.spectralShare).en)} of its hits chill you for <b>${HIT_CHILL.spectral}</b> seconds. <b>+${spectral.fire}%</b> fire, cold and lightning resistance, each still under ${addsBelow('spectralhit', 'fire')}%.`,
                `공격의 ${part(HIT_CHILL.spectralShare).ko}이 <b>${HIT_CHILL.spectral}</b>초 동안 냉기를 겁니다. 화염, 냉기, 번개 저항 <b>+${spectral.fire}%</b>, 각각 ${addsBelow('spectralhit', 'fire')}% 미만일 때.`,
              ),
              minionCarries('spectralhit'),
            ],
            [
              line('Stone Skin', '돌 피부'),
              mod(`<b>+${adds('stoneskin').physical}%</b> physical resistance.`, `물리 저항 <b>+${adds('stoneskin').physical}%</b>.`),
              minionCarries('stoneskin'),
            ],
            [
              line('Multiple Shots', '다발 사격'),
              mod(`Each shot comes with <b>${extraShots}</b> more, aimed either side of you.`, `한 번 쏠 때마다 내 양옆을 겨냥한 <b>${extraShots}</b>발이 더 날아옵니다.`),
              minionCarries('multishot'),
            ],
            [
              line('Aura Enchanted', '오라 강화'),
              mod(`It bears one of the Paladin’s auras (below). Its minions stand in it.`, `팔라딘의 오라 중 하나를 가집니다(아래). 하수인은 그 오라 안에 섭니다.`),
              minionCarries('aura'),
            ],
          ],
        },
      ],
    },
    {
      id: 'auras',
      title: line('Monsters’ auras', '괴물의 오라'),
      rules: [
        line(
          `An Aura Enchanted unique bears one of <b>${AURA_ENCHANTED.length}</b> auras at random, at a level from its monster level. Holy Shock comes only from monster level <b>${holyShockFrom}</b>. ${deSeis.en}, Aura Enchanted by Diablo II’s own mods, always bears Fanaticism.`,
          `오라 강화 고유 괴물은 <b>${AURA_ENCHANTED.length}</b>가지 오라 중 하나를 무작위로 가지며, 오라 레벨은 괴물 레벨에 따라 정해집니다. 신성한 충격은 괴물 레벨 <b>${holyShockFrom}</b>부터 나옵니다. 디아블로 II의 고유 속성으로 오라 강화를 가진 ${josa(k(deSeis), EUN)} 항상 광신을 가집니다.`,
        ),
        line(
          `Its aura grows with its monster level up to <b>${AURA_TOP_LEVEL}</b>, Diablo II’s highest. Past it, on the deeper Terror tiers, the aura holds that strength, though its strikes still grow with the tier’s monster damage.`,
          `오라는 괴물 레벨 <b>${AURA_TOP_LEVEL}</b>(디아블로 II의 최고 레벨)까지 함께 강해집니다. 그보다 깊은 공포 영역 단계에서는 그 세기에 머물지만, 오라의 공격은 단계의 괴물 피해에 따라 계속 강해집니다.`,
        ),
        line(
          `Might and Fanaticism raise the physical damage of the unique and its minions. Fanaticism also raises their attack speed, and its bearer’s damage twice as much as the rest’s.`,
          `위세와 광신은 고유 괴물과 하수인의 물리 피해를 올립니다. 광신은 공격 속도도 올리며, 오라를 가진 괴물은 나머지보다 피해가 두 배로 오릅니다.`,
        ),
        line(
          `Blessed Aim does nothing here: every monster’s blow lands unless you avoid or block it.`,
          `축복받은 조준은 이 게임에서 아무 효과가 없습니다. 피하거나 막지 않으면 괴물의 공격은 항상 적중합니다.`,
        ),
        line(
          `Conviction lowers your fire, cold and lightning resistance while you stand in it. Holy Freeze slows you while you stand in it. Of several, the strongest counts.`,
          `선고는 그 안에 서 있는 동안 화염, 냉기, 번개 저항을 낮춥니다. 신성한 빙결은 그 안에 서 있는 동안 나를 느리게 합니다. 여러 개면 가장 강한 것이 적용됩니다.`,
        ),
        line(
          `Holy Fire, Holy Freeze and Holy Shock strike you every <b>${num(PERDELAY)}</b> seconds while you stand in them, with nothing to avoid or block it, and the bearer’s own melee blows carry their element.`,
          `신성한 불꽃, 신성한 빙결, 신성한 충격은 그 안에 서 있는 동안 <b>${num(PERDELAY)}</b>초마다 나를 공격하며, 피하거나 막을 수 없습니다. 오라를 가진 괴물의 근접 공격에도 그 원소가 실립니다.`,
        ),
        line(
          `A Terror tier’s aura affix replaces a unique’s own, ${deSeis.en}’s too: see <a href="@wiki/terror/#affixes">Terror tiers</a>.`,
          `공포 영역 단계의 오라 속성은 고유 괴물의 오라를 대신하며, ${k(deSeis)}의 오라도 마찬가지입니다. <a href="@wiki/terror/#affixes">공포 영역 단계</a>를 참고하세요.`,
        ),
      ],
      tables: [
        {
          head: [line('Aura', '오라'), ...auraLevels.map((l) => line(`Monster level ${l}`, `괴물 레벨 ${l}`))],
          rows: [
            [line('Might', '위세'), ...auraLevels.map((l) => line(`+${mightDamage(auraOf('might', l))}% damage`, `피해 +${mightDamage(auraOf('might', l))}%`))],
            [
              line('Fanaticism', '광신'),
              ...auraLevels.map((l) => {
                const at = auraOf('fanaticism', l);
                return line(
                  `+${fanaticismDamage(at, true)}% damage (its minions +${fanaticismDamage(at, false)}%), +${fanaticismSpeed(at)}% attack speed`,
                  `피해 +${fanaticismDamage(at, true)}%(하수인 +${fanaticismDamage(at, false)}%), 공격 속도 +${fanaticismSpeed(at)}%`,
                );
              }),
            ],
            [
              line('Conviction', '선고'),
              ...auraLevels.map((l) => line(`-${convictionResist(auraOf('conviction', l))}% to your resistances`, `내 저항 -${convictionResist(auraOf('conviction', l))}%`)),
            ],
            [
              line('Holy Freeze', '신성한 빙결'),
              ...auraLevels.map((l) => line(`-${holyFreezeSlow(auraOf('holyFreeze', l))}% to your pace`, `내 속도 -${holyFreezeSlow(auraOf('holyFreeze', l))}%`)),
            ],
          ],
        },
      ],
    },
    {
      id: 'fighting',
      title: line('How monsters fight', '괴물의 전투 방식'),
      rules: [
        line(
          `A monster that runs in Diablo II runs at you once it’s about a screen’s reach from you, and walks from farther off. Many monsters run no faster than they walk.`,
          `디아블로 II에서 달리는 괴물은 나와 대략 화면 하나 거리 안에 들어오면 달려오고, 그보다 멀면 걸어옵니다. 많은 괴물은 달려도 걷는 것보다 빠르지 않습니다.`,
        ),
        line(
          `Most walk up and swing. A swing lands on its animation’s attack frame, and only if you’re still in reach: step away in time and it misses. In reach, it then rolls to hit against your Defense (<a href="@wiki/stats/#defense">Stats</a>).`,
          `대부분은 다가와서 휘두릅니다. 휘두르기는 애니메이션의 공격 프레임에 들어가며, 그때도 사거리 안에 있어야 맞습니다. 제때 물러나면 빗나갑니다. 사거리 안이면 내 방어력에 대해 적중을 굴립니다(<a href="@wiki/stats/#defense">수치</a>).`,
        ),
        line(
          `Monsters that swing, shoot, swoop, leap or charge, and the Zakarum priests and ${name('Fallen Shaman').en}s, go for whichever of you, your mercenary and your summons stands nearest, as Diablo II’s go for the nearest of the party. The rest keep to you.`,
          `휘두르거나, 쏘거나, 달려들거나, 뛰어들거나, 돌진하는 괴물과 자카룸 사제, ${josa(name('Fallen Shaman').ko, EUN)} 디아블로 II의 괴물이 파티에서 가장 가까운 이를 노리듯 나, 용병, 소환수 중 가장 가까이 있는 쪽을 노립니다. 나머지는 나만 노립니다.`,
        ),
        line(`Archers and casters keep their distance and shoot, and swing only when you come close.`, `궁수와 주문을 쓰는 괴물은 거리를 두고 쏘며, 가까이 다가가야 휘두릅니다.`),
        line(
          `${names(['Foul Crow', 'Carrion Bird', 'Sucker'], true).en} swoop in, strike and wheel away.`,
          `${josa(names(['Foul Crow', 'Carrion Bird', 'Sucker']).ko, EUN)} 달려들어 공격하고 빙 돌아 물러납니다.`,
        ),
        line(
          `${name('Foul Crow Nest').en}s stand still and lay crows. ${coldworm.en} lays ${name('Sand Maggot').en}s where she lies.`,
          `${josa(name('Foul Crow Nest').ko, EUN)} 가만히 서서 까마귀를 낳습니다. ${josa(k(coldworm), EUN)} 누운 자리에서 ${josa(name('Sand Maggot').ko, EUL)} 낳습니다.`,
        ),
        line(
          `${name('Sand Maggot').en}s spit from afar and lay eggs that hatch into their young. None are laid while the field is nearly full.`,
          `${josa(name('Sand Maggot').ko, EUN)} 멀리서 침을 뱉고 알을 낳으며, 알에서 새끼가 부화합니다. 필드가 거의 가득 차 있으면 알을 낳지 않습니다.`,
        ),
        line(`${name('Sand Leaper').en}s leap at you from a distance, then bite once they land.`, `${josa(name('Sand Leaper').ko, EUN)} 멀리서 나에게 뛰어든 뒤 착지해서 뭅니다.`),
        line(
          `${names(['Claw Viper', 'Siege Beast'], true).en.replace(' and ', ', ')} and the ${name('Reanimated Horde').en} rush at you from a distance, faster than they walk, and Duriel charges.`,
          `${josa(names(['Claw Viper', 'Siege Beast', 'Reanimated Horde']).ko, EUN)} 멀리서 걷는 것보다 빠르게 돌진하며, 두리엘도 돌진합니다.`,
        ),
        line(
          `A ${name('Siege Beast').en} carries an imp on its back that shoots at you until the beast falls.`,
          `${josa(name('Siege Beast').ko, EUN)} 등에 임프를 태우고 있으며, 야수가 쓰러질 때까지 임프가 나를 쏩니다.`,
        ),
        line(
          `${name('Fallen Shaman').en}s and ${name('Fetish Shaman').en}s raise their kin that fell near them a little before. ${radament.en} and the ${names(['Hollow One', 'Guardian', 'Unraveler'], true).en} raise the undead that fall near them.`,
          `${josa(names(['Fallen Shaman', 'Fetish Shaman']).ko, EUN)} 조금 전 근처에서 쓰러진 동족을 되살립니다. ${radament.ko}, ${josa(names(['Hollow One', 'Guardian', 'Unraveler']).ko, EUN)} 근처에서 쓰러진 언데드를 되살립니다.`,
        ),
        line(
          `Zakarum priests (${names(['Sexton', 'Cantor', 'Heirophant'], true).en}) heal the most hurt ${names(['Zealot'], true).en} or fellow priest near them, never themselves, by <b>${pct(HEAL.share)}</b> of its life, every few seconds, once it’s at <b>${pct(HEAL.priest)}</b> or less, as Diablo II’s do. The High Council heals any monster near it, themselves included, below <b>${pct(HEAL.council)}</b>; each heal a Council Member gives himself is half the one before, unlike Diablo II’s, so he always goes down. As in Diablo II, a Council Member walks up to you and now and then engages you, nearly always once you’re close, and heals nothing while it fights you, till it breaks off. Neither heals an act boss, nor a monster your Prevent Monster Heal has struck.`,
          `자카룸 사제(${names(['Sexton', 'Cantor', 'Heirophant']).ko})는 디아블로 II처럼 몇 초마다 근처에서 가장 많이 다친 ${names(['Zealot']).ko}나 다른 사제의 생명력이 <b>${pct(HEAL.priest)}</b> 이하이면 <b>${pct(HEAL.share)}</b> 회복시키며, 자신은 치유하지 않습니다. 고위 의회는 자신을 포함해 근처의 모든 괴물을 <b>${pct(HEAL.council)}</b> 미만이면 회복시킵니다. 디아블로 II와 달리 의회원이 자신을 치유할 때마다 그 양은 지난번의 절반이 되므로, 결국 쓰러집니다. 디아블로 II처럼 의회원은 내게 다가와 이따금 맞붙어 싸우며, 내가 가까이 있으면 거의 언제나 그렇습니다. 그렇게 싸우는 동안에는 물러날 때까지 아무도 치유하지 않습니다. 둘 다 막 우두머리와 괴물 회복 저지에 맞은 괴물은 치유하지 않습니다.`,
        ),
        line(
          `Spiders spin a web at you that slows you for a moment. It isn’t cold: Cannot Be Frozen doesn’t stop it.`,
          `거미는 거미줄을 쏴서 잠시 나를 느리게 합니다. 냉기가 아니므로 빙결되지 않음으로 막을 수 없습니다.`,
        ),
        line(
          `${names(['Balrog', 'Pit Lord', 'Venom Lord'], true).en} breathe their Inferno at you from close by.`,
          `${josa(names(['Balrog', 'Pit Lord', 'Venom Lord']).ko, EUN)} 가까이에서 지옥불을 뿜습니다.`,
        ),
        line(
          `${names(['Corpulent', 'Corpse Spitter'], true).en} eat a corpse, step out of your reach and spit it at you. Unfed, they walk up and hit.`,
          `${josa(names(['Corpulent', 'Corpse Spitter']).ko, EUN)} 시체를 먹고 사거리 밖으로 물러나 나에게 뱉습니다. 먹은 것이 없으면 다가와서 때립니다.`,
        ),
        line(
          `${names(['Flesh Spawner', 'Stygian Hag'], true).en} give birth to their young now and then.`,
          `${josa(names(['Flesh Spawner', 'Stygian Hag']).ko, EUN)} 이따금 새끼를 낳습니다.`,
        ),
        line(
          `${name('Demon Imp').en}s keep their distance, shoot, and blink elsewhere now and then.`,
          `${josa(name('Demon Imp').ko, EUN)} 거리를 두고 쏘며, 이따금 다른 곳으로 순간이동합니다.`,
        ),
        line(
          `${name('Death Mauler').en}s dig their claws in from a distance, and spikes burst out under where you stood.`,
          `${josa(name('Death Mauler').ko, EUN)} 멀리서 발톱을 땅에 박아, 내가 서 있던 자리 밑에서 가시가 솟게 합니다.`,
        ),
        line(`${name('Frozen Creeper').en}s breathe an Arctic Blast at you from close by.`, `${josa(name('Frozen Creeper').ko, EUN)} 가까이에서 극지 돌풍을 뿜습니다.`),
        line(
          `The ${name('Reanimated Horde').en} rise once more a few seconds after they fall, unless their body is gone by then. Their champions and uniques don’t. ${name('Frenzied Ice Spawn').en} run at you and burst.`,
          `${josa(name('Reanimated Horde').ko, EUN)} 쓰러지고 몇 초 뒤 한 번 다시 일어납니다. 그 사이 시체가 사라졌으면 일어나지 않으며, 정예 괴물과 고유 괴물은 일어나지 않습니다. ${josa(name('Frenzied Ice Spawn').ko, EUN)} 나에게 달려와 터집니다.`,
        ),
        line(
          `${names(['Vile Witch', 'Stygian Fury'], true).en} keep their distance, shoot, and now and then curse you with Amplify Damage.`,
          `${josa(names(['Vile Witch', 'Stygian Fury']).ko, EUN)} 거리를 두고 쏘며, 이따금 피해 증폭 저주를 겁니다.`,
        ),
        line(
          `${name('Oblivion Knight').en}s keep their distance, shoot poison skulls and Bone Spirits, and curse you with Decrepify while you aren’t already decrepified. Unlike Diablo II’s <b>${pct(BONE_SPIRIT.d2)}</b>, only <b>${pct(BONE_SPIRIT.share)}</b> of their shots are Bone Spirits.`,
          `${josa(name('Oblivion Knight').ko, EUN)} 거리를 두고 독 해골과 뼈 영혼을 쏘며, 노화에 걸려 있지 않으면 노화 저주를 겁니다. 디아블로 II의 <b>${pct(BONE_SPIRIT.d2)}</b>와 달리 쏘는 것의 <b>${pct(BONE_SPIRIT.share)}</b>만 뼈 영혼입니다.`,
        ),
      ],
    },
    {
      id: 'missiles',
      title: line('Missiles and curses', '투사체와 저주'),
      rules: [
        line(
          `Monsters’ missiles fly straight at where you stood as they were fired, but charged bolts wander and Bone Spirits turn after you (below). They hit whichever of you, your mercenary and your summons they meet.`,
          `괴물의 투사체는 쏠 때 내가 서 있던 곳으로 곧게 날아가지만, 번개 줄기는 흔들리며 날아가고 뼈 영혼은 나를 향해 방향을 틉니다(아래). 나, 용병, 소환수 중 만나는 쪽을 맞힙니다.`,
        ),
        line(
          `A ring of missiles (a frost nova, Diablo’s Fire Nova, Baal’s rings) strikes you once, not with every piece over you, as in Diablo II. Charged bolts strike you each.`,
          `디아블로 II처럼 둥글게 퍼지는 투사체(서릿발, 디아블로의 화염 고리, 바알의 고리)는 여러 조각이 겹쳐도 한 번만 맞습니다. 번개 줄기는 하나하나 맞습니다.`,
        ),
        line(
          `A Bone Spirit turns at you every <b>${num(guided.every)}</b> seconds, but only while you’re neither too close nor too far: outrun it far enough and it flies straight on. It vanishes when its caster dies, or at the end of its flight.`,
          `뼈 영혼은 <b>${num(guided.every)}</b>초마다 나에게 방향을 틀지만, 너무 가깝거나 너무 멀지 않을 때만입니다. 충분히 멀리 달아나면 곧게 날아갑니다. 시전한 괴물이 죽거나 비행 거리가 끝나면 사라집니다.`,
        ),
        line(
          `A missile with physical damage rolls to hit against your Defense, and only such a missile can be blocked by a shield. One that misses you, or that you avoid, does nothing to you, its poison, chill and curse with it: see <a href="@wiki/damage/#your-defenses">Damage</a>.`,
          `물리 피해가 있는 투사체는 내 방어력에 대해 적중을 굴리며, 방패도 그런 투사체만 막습니다. 빗나가거나 피한 투사체는 독, 냉기, 저주까지 아무 효과가 없습니다. <a href="@wiki/damage/#your-defenses">피해</a>를 참고하세요.`,
        ),
        line(
          `Monsters curse you with two of Diablo II’s curses: Amplify Damage (Cursed uniques, ${names(['Vile Witch', 'Stygian Fury'], true).en}) for <b>${CURSE_SECONDS.amplify}</b> seconds and Decrepify (${name('Oblivion Knight').en}s) for <b>${CURSE_SECONDS.decrepify}</b> seconds, on every difficulty, shorter only under the Assassin’s Fade. A new one replaces the other.`,
          `괴물은 디아블로 II의 저주 두 가지를 겁니다. 피해 증폭(저주 고유 괴물, ${names(['Vile Witch', 'Stygian Fury']).ko})은 <b>${CURSE_SECONDS.amplify}</b>초, 노화(${name('Oblivion Knight').ko})는 <b>${CURSE_SECONDS.decrepify}</b>초이며, 모든 난이도에서 같고 암살자의 흐리기만 이를 줄입니다. 새 저주가 이전 저주를 대신합니다.`,
        ),
      ],
    },
    {
      id: 'act-bosses',
      title: line('Act bosses', '막 우두머리'),
      rules: [
        line(
          `Each act ends with its boss: ${names(ACTS.map((a) => a.boss.name)).en}. When he comes, how he weakens and what follows his fall are in <a href="@wiki/a-run/#boss">A run</a>.`,
          `막마다 우두머리로 끝납니다. ${names(ACTS.map((a) => a.boss.name)).ko}입니다. 등장 시점, 약해지는 방식, 쓰러진 뒤의 일은 <a href="@wiki/a-run/#boss">한 판</a>에 있습니다.`,
        ),
        line(
          `An act boss hits for Diablo II’s share of your life: what his blow takes from a Diablo II character of his level.`,
          `막 우두머리는 디아블로 II의 비율로 생명력을 빼앗습니다. 그의 공격이 같은 레벨의 디아블로 II 캐릭터에게서 빼앗는 비율입니다.`,
        ),
        line(
          `On Nightmare and Hell an act boss has <b>${CONTINUED_BOSS.life}</b> times his life. On Normal he keeps his own level, and on Nightmare and Hell he rises to your level + <b>${TERROR_ZONE.lead}</b>, up to <b>${TERROR_ZONE.cap.nightmare}</b> and <b>${TERROR_ZONE.cap.hell}</b>, never below his own.`,
          `악몽과 지옥에서 막 우두머리의 생명력은 <b>${CONTINUED_BOSS.life}</b>배입니다. 보통에서는 자기 레벨을 유지하고, 악몽과 지옥에서는 내 레벨 + <b>${TERROR_ZONE.lead}</b>로 오르며 각각 최대 <b>${TERROR_ZONE.cap.nightmare}</b>, <b>${TERROR_ZONE.cap.hell}</b>이고, 자기 레벨보다 낮아지지는 않습니다.`,
        ),
        line(
          `An act boss keeps to you, never your mercenary or your summons. He never flinches, isn’t knocked back, and no priest heals him. Freezes and the curses that take a mind hold him less, or not at all: see <a href="@wiki/damage/#on-monsters">Damage</a>.`,
          `막 우두머리는 용병이나 소환수가 아닌 나만 노립니다. 움찔하지 않고, 밀려나지 않으며, 사제가 치유하지 않습니다. 빙결과 정신을 빼앗는 저주는 덜 통하거나 통하지 않습니다. <a href="@wiki/damage/#on-monsters">피해</a>를 참고하세요.`,
        ),
        line(
          `Every few seconds while you’re close, ${andariel.en} uses her poison spray, a cone of poison clouds, or her poison nova, a ring of poison bolts, either at random. Between them she walks up and hits.`,
          `${josa(k(andariel), EUN)} 가까이 있으면 몇 초마다 독구름을 원뿔로 뿌리는 독 분사나 독 화살을 고리로 쏘는 독 회오리 중 하나를 무작위로 씁니다. 그 사이에는 다가와서 때립니다.`,
        ),
        line(
          `${duriel.en} bears Holy Freeze: you’re chilled while you stay near him. With Cannot Be Frozen its slow still holds, as in Diablo II, but you don’t turn blue. He charges at you from a distance.`,
          `${josa(k(duriel), EUN)} 신성한 빙결을 가집니다. 그의 근처에 있는 동안 냉기에 걸립니다. 디아블로 II처럼 빙결되지 않음도 이 감속은 막지 못하지만, 영웅이 파랗게 물들지는 않습니다. 멀리서 돌진해 옵니다.`,
        ),
        line(
          `${meph.en} casts every two seconds or so within a wide reach: Lightning, a fan of Charged Bolts, his cold skull missile, Frost Nova, a Blizzard where you stood and Poison Nova. He has <b>${pct(mephisto)}</b> of the life the other act bosses’ rule gives.`,
          `${josa(k(meph), EUN)} 넓은 범위에서 2초쯤마다 주문을 씁니다. 번개, 부채꼴의 번개 줄기, 냉기 해골 투사체, 서릿발, 내가 서 있던 곳의 눈보라, 맹독 확산입니다. 다른 막 우두머리 규칙이 주는 생명력의 <b>${pct(mephisto)}</b>를 가집니다.`,
        ),
        line(
          `${diablo.en} casts every two seconds or so: his Red Lightning Hose swept after you, a Fire Nova, Firestorm’s trails of flame, and up close his Cold Touch, which chills you for a moment.`,
          `${josa(k(diablo), EUN)} 2초쯤마다 주문을 씁니다. 나를 쫓아 휩쓰는 붉은 번개, 화염 고리, 화염폭풍의 불길, 가까이에서는 잠시 나를 냉각시키는 냉기의 손길입니다.`,
        ),
        line(
          `${diablo.en}’s Bone Prison raises pieces of bone round you that hold you in until you break them or they crumble after <b>${PRISON.seconds}</b> seconds. He casts it no more often than every <b>${PRISON.every}</b> seconds.`,
          `${diablo.ko}의 뼈 감옥은 내 주위에 뼈 조각을 세워, 부수거나 <b>${PRISON.seconds}</b>초 뒤 무너질 때까지 나를 가둡니다. 최대 <b>${PRISON.every}</b>초에 한 번 씁니다.`,
        ),
        // literal: src/game/monsterMissiles.ts NEXT_HIT['baal inferno'] (4 frames) over enemies.ts RIFT_EVERY (a bolt every 2
        // frames): at most every other bolt of Mana Rift strikes the hero.
        line(
          `${baal.en} casts Hoarfrost (a ring of cold), Incineration (a ring of fire), Mana Rift (a stream of <b>${RIFT_BOLTS}</b> magic bolts, which no shield blocks and of which at most every other one strikes you) and Festering Appendages (tentacles that rise round you for a while).`,
          `${josa(k(baal), EUN)} 냉기 고리, 화염 고리, 방패로 막을 수 없고 많아야 두 발에 한 발만 맞는 마법 화살 <b>${RIFT_BOLTS}</b>발의 흐름, 그리고 잠시 내 주위에 솟는 부패한 촉수를 씁니다.`,
        ),
        line(
          `Once ${baal.en} is under <b>${pct(EFFIGY.below)}</b> of his life, he sends out a clone with <b>${pct(EFFIGY.life)}</b> of his full life, one at a time. It fights as he does and vanishes when struck down. The clone and the tentacles leave no experience and no drop.`,
          `${k(baal)}의 생명력이 <b>${pct(EFFIGY.below)}</b> 아래로 내려가면 최대 생명력의 <b>${pct(EFFIGY.life)}</b>를 가진 분신을 한 번에 하나씩 내보냅니다. 분신은 바알처럼 싸우며 쓰러지면 사라집니다. 분신과 촉수는 경험치와 전리품을 남기지 않습니다.`,
        ),
        line(`When you draw away from ${baal.en}, he teleports to your side every several seconds.`, `${k(baal)}에게서 멀어지면 몇 초마다 그가 내 옆으로 순간이동합니다.`),
        line(
          `The Terror tiers’ ubers (the Diablo Clone, the Pandemonium levels’ ubers and Uber Tristram’s Prime Evils) fight as their Diablo II bosses do, never weaken with time, and are on <a href="@wiki/ubers/">The ubers</a>.`,
          `공포 영역 단계의 우버 보스(디아블로 클론, 판데모니움 지역의 우버, 우버 트리스트럼의 대악마)는 디아블로 II의 해당 우두머리처럼 싸우고, 시간이 지나도 약해지지 않으며, <a href="@wiki/ubers/">우버 보스</a>에 있습니다.`,
        ),
      ],
    },
    {
      id: 'named',
      title: line('Named monsters, act by act', '막별 이름 있는 괴물'),
      intro: line(
        `When each comes is in <a href="@wiki/a-run/#acts">A run</a>. What they do beyond their kind:`,
        `각각의 등장 시점은 <a href="@wiki/a-run/#acts">한 판</a>에 있습니다. 같은 종류의 괴물과 다른 점은 다음과 같습니다.`,
      ),
      rules: [
        line(
          `Act I: ${raven.en} keeps her distance, shoots and raises zombies round her every several seconds. Griswold’s fall gives Wirt’s Leg or opens the Secret Cow Level: see <a href="@wiki/a-run/#acts">A run</a>.`,
          `1막: ${josa(k(raven), EUN)} 거리를 두고 쏘며, 몇 초마다 주위에 좀비를 일으킵니다. 그리스월드가 쓰러지면 워트의 의족을 주거나 비밀의 젖소방을 엽니다. <a href="@wiki/a-run/#acts">한 판</a>을 참고하세요.`,
        ),
        line(
          `Act II: ${radament.en} shoots and raises the undead round him. ${coldworm.en} never moves and lays ${name('Sand Maggot').en}s, and comes into view rather than off the screen. ${summoner.en} casts Glacial Spike, which chills you, Fire Ball and Frost Nova, with no mod on any difficulty.`,
          `2막: ${josa(k(radament), EUN)} 쏘고 주위의 언데드를 되살립니다. ${josa(k(coldworm), EUN)} 움직이지 않고 ${josa(name('Sand Maggot').ko, EUL)} 낳으며, 화면 밖이 아니라 보이는 곳에 나타납니다. ${josa(k(summoner), EUN)} 나를 냉각시키는 빙하 가시, 화염구, 서릿발을 쓰며, 어느 난이도에서도 속성이 없습니다.`,
        ),
        line(
          `Act III: the High Council (${council.en}) heal their hurt allies, <b>${inTravincal}</b> of them in Travincal and <b>${byDoor}</b> by Mephisto’s door. ${teleporters.en} blink to your side.`,
          `3막: 고위 의회(${council.ko})는 다친 동료를 치유하며, <b>${inTravincal}</b>명은 트라빈칼에, <b>${byDoor}</b>명은 메피스토의 문 앞에 있습니다. ${josa(teleporters.ko, EUN)} 내 옆으로 순간이동합니다.`,
        ),
        line(
          `Act IV: ${izual.en} casts a Frost Nova when you’re near. ${heph.en} has ${part(hephasto).en} of the life a super unique of his kind would have. While one of the Chaos Sanctuary’s <b>${seals}</b> seal bosses (${sealBosses.en}) stands, the field lulls. ${deSeis.en} always bears Fanaticism.`,
          `4막: ${josa(k(izual), EUN)} 가까이 있으면 서릿발을 씁니다. ${josa(k(heph), EUN)} 같은 종류의 특수 고유 괴물이 가질 생명력의 ${part(hephasto).ko}을 가집니다. 혼돈의 성역의 봉인 우두머리 <b>${seals}</b>명(${sealBosses.ko}) 중 하나가 서 있는 동안 필드가 잠잠해집니다. ${josa(k(deSeis), EUN)} 항상 광신을 가집니다.`,
        ),
        line(
          `Act V: ${nihlathak.en} keeps his distance, bursts up to <b>${NIHLATHAK_CORPSES}</b> corpses near you at a time (half physical, half fire), breathes an Arctic Blast, and teleports away when you come close. ${pindle.en} doesn’t rise again as his Reanimated Horde do.`,
          `5막: ${josa(k(nihlathak), EUN)} 거리를 두고, 내 근처의 시체를 한 번에 최대 <b>${NIHLATHAK_CORPSES}</b>구 터뜨리며(절반 물리, 절반 화염), 극지 돌풍을 뿜고, 가까이 가면 멀리 순간이동합니다. ${josa(k(pindle), EUN)} 그의 소생한 무리처럼 다시 일어나지 않습니다.`,
        ),
        line(
          `The Ancients (${ancients.en}) come together on the Arreat Summit, each with ${part(ancient).en} of a super unique’s life, and hold it while you’re on it, as in Diablo II. ${talic.en} spins at you in a Whirlwind, ${korlic.en} leaps at you with his Leap Attack, and ${madawc.en} throws axes and Shouts.`,
          `고대인(${ancients.ko})은 아리앗 정상에 함께 나오며, 각각 특수 고유 괴물 생명력의 ${part(ancient).ko}을 가지며, 디아블로 II처럼 내가 정상에 있는 동안 그곳을 지킵니다. ${josa(k(talic), EUN)} 소용돌이로 돌며 다가오고, ${josa(k(korlic), EUN)} 도약 공격으로 뛰어들며, ${josa(k(madawc), EUN)} 도끼를 던지고 외침을 씁니다.`,
        ),
        line(
          `Madawc’s Shout makes the Ancients near him take <b>${pct(1 - SHOUT.taken)}</b> less damage for <b>${SHOUT.seconds}</b> seconds.`,
          `마도크의 외침은 근처의 고대인이 <b>${SHOUT.seconds}</b>초 동안 피해를 <b>${pct(1 - SHOUT.taken)}</b> 덜 받게 합니다.`,
        ),
        line(
          `Baal’s <b>${throneWaves}</b> waves in the Throne of Destruction are each led by one of his generals (${generals.en}), with ${part(general).en} of a super unique’s life. Each steps out of his summoning bolts in view, near you.`,
          `파괴의 왕좌에서 바알의 웨이브 <b>${throneWaves}</b>개는 각각 그의 장군 하나(${generals.ko})가 이끌며, 장군은 특수 고유 괴물 생명력의 ${part(general).ko}을 가집니다. 장군은 바알의 소환 번개에서 내 가까이, 보이는 곳에 나타납니다.`,
        ),
      ],
    },
    {
      id: 'cows',
      title: line('The Secret Cow Level', '비밀의 젖소방'),
      rules: [
        line(
          `The Secret Cow Level holds only ${bovine.en}s. ${cowKing.en} steps out with his pack at <b>${clock(COW_KING_AT)}</b>, and his death opens the portal back. If he still stands at <b>${clock(FARM_LENGTH)}</b>, it opens anyway.`,
          `비밀의 젖소방에는 ${bovine.ko}만 나옵니다. ${josa(k(cowKing), I)} <b>${clock(COW_KING_AT)}</b>에 무리와 함께 나오며, 그가 죽으면 돌아가는 차원문이 열립니다. <b>${clock(FARM_LENGTH)}</b>까지 살아 있어도 차원문은 열립니다.`,
        ),
        line(
          `On Nightmare and Hell, in a run with your banked hero, its herd stands at the farm’s own Diablo II level. On Normal, and in a new hero’s run at level 1, it stands at the level of the area you left, with ${part(HERD_SHARE).en} of its life and experience.`,
          `악몽과 지옥에서 보관된 영웅으로 하는 판에서는 소 떼가 비밀의 젖소방의 디아블로 II 레벨을 가집니다. 보통과 레벨 1 새 영웅으로 하는 판에서는 떠나온 지역의 레벨을 가지며, 생명력과 경험치는 ${part(HERD_SHARE).ko}입니다.`,
        ),
        line(
          `${cowKing.en} always drops an item, by his own Diablo II treasure class: see <a href="@wiki/items/#drops">Items</a>.`,
          `${josa(k(cowKing), EUN)} 자신의 디아블로 II 보물 등급에 따라 항상 아이템을 떨어뜨립니다. <a href="@wiki/items/#drops">아이템</a>을 참고하세요.`,
        ),
        line(
          `The Cow tier, the Secret Cow Level played at a tier behind a red portal of <a href="@wiki/the-siege/#doors">The Siege</a>, sends its herd in the tier’s <b>${WAVES}</b> waves, then ${lower(cowKing.en)} after them. His death clears the tier, and he weakens as an act boss does. Its colours, music and moos turn stranger in <b>${cowStep(Infinity)}</b> steps as the waves go on, but the herd grows no harder.`,
          `<a href="@wiki/the-siege/#doors">공성전</a>의 붉은 차원문 너머에서 단계로 플레이하는 비밀의 젖소방인 젖소 단계에서는 소 떼가 단계의 <b>${WAVES}</b>개 웨이브로 오고, 그 뒤에 ${josa(k(cowKing), I)} 나옵니다. 그가 죽으면 단계를 클리어하며, 막 우두머리처럼 약해집니다. 웨이브가 진행되면서 색과 음악, 울음소리가 <b>${cowStep(Infinity)}</b>단계에 걸쳐 더 기묘해지지만 소 떼가 더 강해지지는 않습니다.`,
        ),
      ],
    },
    {
      id: 'immunities',
      title: line('Immunities', '면역'),
      rules: [
        line(
          `A monster with 100% or more resistance to a damage type is immune to it and takes none of it, not even a chill. Most kinds in Hell are immune to something, and a few in Nightmare, as in Diablo II.`,
          `피해 유형에 대한 저항이 100% 이상인 괴물은 그 유형에 면역이며, 냉기 효과조차 받지 않습니다. 디아블로 II처럼 지옥에서는 대부분의 괴물이, 악몽에서는 일부가 무언가에 면역입니다.`,
        ),
        line(
          `A unique’s mods can make it immune: Fire, Cold and Lightning Enchanted add <b>${adds('fire').fire}%</b> to their element, Stone Skin <b>${adds('stoneskin').physical}%</b> to physical (the mods table). Achmel the Cursed’s Poison Strike adds <b>${adds('poisonhit').poison}%</b> to poison. None adds to an element it’s already immune to, where Diablo II’s do, so a Lightning Enchanted lightning immune breaks as any other does. A Ghostly champion’s physical resistance is set to <b>${modResists({}, ['ghostly'])!.physical}%</b>.`,
          `고유 괴물은 속성으로 면역이 될 수 있습니다. 화염, 냉기, 번개 강화는 그 원소에 <b>${adds('fire').fire}%</b>, 돌 피부는 물리에 <b>${adds('stoneskin').physical}%</b>를 더합니다(속성 표). ${name('Achmel the Cursed').ko}의 독 타격은 독에 <b>${adds('poisonhit').poison}%</b>를 더합니다. 디아블로 II와 달리 이미 면역인 원소에는 더하지 않으므로, 번개 강화가 붙은 번개 면역 괴물도 다른 면역 괴물처럼 깰 수 있습니다. 유령 정예 괴물의 물리 저항은 <b>${modResists({}, ['ghostly'])!.physical}%</b>로 정해집니다.`,
        ),
        line(
          `Hell’s Act I opens on monsters immune to ${hellImmune.map((e) => e.en.toLowerCase()).join(' and ')}: its ${fallen.en} and ${shaman.en}s, and most of the Blood Moor. Your first card there leans away from ${hellImmune.map((e) => e.en.toLowerCase()).join(' and ')}: see <a href="@wiki/skill-systems/#first-card">Skill systems</a>.`,
          `지옥의 1막은 ${hellImmune.map((e) => e.ko).join(', ')}에 면역인 괴물로 시작합니다. ${fallen.ko}, ${shaman.ko}, 그리고 핏빛 황무지의 대부분입니다. 그곳의 첫 카드는 ${hellImmune.map((e) => e.ko).join(', ')} 기술을 피합니다. <a href="@wiki/skill-systems/#first-card">기술 체계</a>를 참고하세요.`,
        ),
        line(
          `Your skills aim past monsters immune to them, at what they can hurt. A missile still bursts on an immune monster in its way.`,
          `기술은 면역인 괴물을 지나쳐 피해를 줄 수 있는 괴물을 노립니다. 투사체는 길을 막은 면역 괴물에게도 터집니다.`,
        ),
        line(
          `The monster bar at the top of the screen shows the elite under your cursor, else the act boss, else an elite in view: the one it showed while that stays in view, else the nearest. It lists the monster’s immunities in Diablo II’s colours, and one that a curse, an aura or your -% to Enemy Resistance breaks drops off the list. Under them are its resistances as your hits meet them, one number for each element in its colour: physical, magic, fire, lightning, cold and poison, after its curses, the auras it stands in, your Lower Resist, your -% to Enemy Resistance and your Sunder Charms. An immune one shows 100 or more.`,
          `화면 위쪽의 괴물 막대는 커서 아래의 정예를, 없으면 막 우두머리를, 그것도 없으면 보이는 정예를 보여 줍니다. 보여 주던 정예가 화면에 있으면 그대로, 아니면 가장 가까운 정예입니다. 그 괴물의 면역을 디아블로 II의 색으로 보여 주며, 저주, 오라, 적 저항 감소로 깨진 면역은 목록에서 사라집니다. 그 아래에는 당신의 공격이 마주하는 그 괴물의 저항이 원소마다 그 색의 숫자 하나로 나옵니다. 물리, 마법, 화염, 번개, 냉기, 독 순서이며, 저주, 그 괴물이 선 오라, 당신의 저항 감소, 적 저항 감소, 파괴 부적을 반영한 값입니다. 면역이면 100 이상입니다.`,
        ),
        line(
          `How an immunity breaks is in <a href="@wiki/damage/#resistances">Damage</a>. In a Terror tier the boss waits for every champion and unique you can hurt to fall, but not for one immune to all you deal. In a Pandemonium level, once you have struck anything, a kind you can’t hurt at all stops coming (<a href="@wiki/ubers/">The ubers</a>).`,
          `면역이 깨지는 방식은 <a href="@wiki/damage/#resistances">피해</a>에 있습니다. 공포 영역 단계에서 우두머리는 내가 피해를 줄 수 있는 정예 괴물과 고유 괴물이 모두 쓰러지기를 기다리지만, 내가 주는 모든 피해에 면역인 괴물은 기다리지 않습니다. 판데모니움 지역에서는 무엇이든 한 번 공격한 뒤로 내가 전혀 피해를 줄 수 없는 종류의 괴물은 더 나오지 않습니다(<a href="@wiki/ubers/">우버 보스</a>).`,
        ),
      ],
    },
  ];
}

export const page: WrittenPage = {
  slug: 'monsters/',
  group: 'world',
  title: line('Monsters', '괴물'),
  sub: line(
    'Monster levels and /players, the ranks, elite mods and auras, how monsters fight, the act bosses and named monsters, and immunities.',
    '괴물 레벨과 /players, 등급, 정예 속성과 오라, 괴물의 전투 방식, 막 우두머리와 이름 있는 괴물, 면역.',
  ),
  description:
    'How D2 Survivors’ monsters work, from the game’s code: monster level by difficulty, /players, champions, uniques, super uniques and minions, every elite mod and aura, how each kind fights, the act bosses act by act, and immunities.',
  covers: [
    'src/game/enemies.ts',
    'src/game/bestiary.ts',
    'src/game/monsterAuras.ts',
    'src/game/monsterMissiles.ts',
    'src/game/randomUniques.ts',
    'src/game/difficulty.ts',
    'src/game/monlvl.ts',
    'src/game/experience.ts',
    'src/game/items.ts',
    'src/game/afflictions.ts',
    'src/game/stage.ts',
    'src/game/combat.ts',
    'src/game/playerAfflictions.ts',
    'src/game/monsterBar.ts',
    'src/game/upgrades.ts',
    'src/game/acts/index.ts',
    'src/game/acts/act1.ts',
    'src/game/acts/act2.ts',
    'src/game/acts/act3.ts',
    'src/game/acts/act4.ts',
    'src/game/acts/act5.ts',
    'src/game/acts/cows.ts',
    'src/game/cowLevel.ts',
    'src/game/cowTier.ts',
    'src/game/terrorWaves.ts',
    'src/game/terrorAffixes.ts',
    'src/game/terror.ts',
    'src/game/field.ts',
    'src/game/strikes.ts',
    'src/game/meta.ts',
    'src/game/resume.ts',
    'src/game/defense.ts',
    'src/game/summonBodies.ts',
    'src/game/pit.ts',
    'src/game/siege/siege.ts',
  ],
  checked: '4c87bb0ad',
  sections,
};
