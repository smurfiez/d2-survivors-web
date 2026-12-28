// The wiki's Difficulties page (HOR-3887): Normal, Nightmare and Hell, how each opens, what the class's hero carries
// from one to the next, what each changes (a table to compare them), and the Secret Cow Level and the Cow tier. Every
// number comes from the game's code.
import { ACT_LENGTH, ACTS, CHAMPION_EVERY } from '../../game/acts/index.ts';
import { COW_KING_AT, cowKingTreasure, FARM_LENGTH, FARM_LEVEL, FARM_NAME, HERD_SHARE } from '../../game/acts/cows.ts';
import { COW_STEP } from '../../game/cowTier.ts';
import { COW_TIER_MAGIC_FIND, COW_TIER_SOJ } from '../../game/config.ts';
import {
  CONTINUED_BOSS,
  CONTINUED_PLAYERS,
  DIFFICULTY,
  FRESH_HARD_BOSS,
  DIFFICULTY_NAMES,
  freshStartLine,
  keptLine,
  keptNote,
  MAX_PLAYERS,
  NORMAL_MAX_PLAYERS,
  playersDamage,
  playersLife,
  type Difficulty,
} from '../../game/difficulty.ts';
import { deathCost } from '../../game/deathScreen.ts';
import { TERROR_ZONE } from '../../game/experience.ts';
import { ACT_BOSS_ITEM_LEVELS, DIFFICULTY_ITEM_LEVELS, WIRTS_LEG_HINT } from '../../game/items.ts';
import { ENDGAME_UNIQUE, MAX_ITEM_LEVEL } from '../../game/pickups.ts';
import { SIEGE_NAME, SIEGE_RULES } from '../../game/siege/siege.ts';
import { TERROR_OFFERS, TIER_DEATH_XP } from '../../game/terror.ts';
import { WAVES } from '../../game/terrorWaves.ts';
import { difficultySlots } from '../../game/upgrades.ts';
import { OPENS } from '../../game/waypointStarts.ts';
import { both } from '../data.ts';
import type { Line } from '../text.ts';
import type { Section, Table, WrittenPage } from './types.ts';

const pct = (x: number) => `${Math.round(x * 100)}%`;
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
const line = (en: string, ko: string): Line => ({ en, ko });
/** A game line in both languages: ko.json's Korean, else `fallback`. */
const game = (en: string, fallback: string): Line => ({ en, ko: both(en).ko ?? fallback });
/** A game name: ko.json's Korean, else the English. */
const name = (en: string): Line => ({ en, ko: both(en).ko ?? en });
/** A name mid-sentence: “the Cow King”, not “The Cow King”. */
const mid = (l: Line): Line => ({ en: l.en.replace(/^The /, 'the '), ko: l.ko });

const DIFFS: Difficulty[] = ['normal', 'nightmare', 'hell'];
const DIFF_KO: Record<Difficulty, string> = { normal: '보통', nightmare: '악몽', hell: '지옥' };
const diffName = (d: Difficulty) => line(DIFFICULTY_NAMES[d], DIFF_KO[d]);
/** A divisor as the share of a length it leaves: "in full", "half", "a quarter". */
const share = (divisor: number): Line =>
  divisor === 1 ? line('in full', '그대로') : divisor === 2 ? line('half', '절반') : divisor === 4 ? line('a quarter', '4분의 1') : line(`1/${divisor}`, `${divisor}분의 1`);
const times = (x: number) => `×${Math.round(x * 100) / 100}`;

function sections(): Section[] {
  const leg = name("Wirt's Leg");
  const King = name('The Cow King');
  const cowKing = mid(King);
  const Farm = name(FARM_NAME);
  const farm = mid(Farm);
  const griswold = name('Griswold');
  const baal = name('Baal');
  const hint = game(WIRTS_LEG_HINT, '더 험난한 세계에서, 트리스트럼으로 가져가라.');
  const kept = game(keptLine('Sorceress', 48, 'nightmare'), '레벨 48 원소술사가 이제 악몽에 들어갈 수 있습니다.');
  const note = keptNote('Sorceress', 48, 'nightmare');
  const noteTitle = game(note.title, '영웅이 저장되었습니다');
  const fresh = game(freshStartLine('hell', false)!, '새 영웅이 레벨 1에서 시작합니다. 악몽에서 바알을 처치하면 영웅을 지옥으로 데려갈 수 있습니다.');
  const backToBank = game(deathCost('Sorceress', 48, null), '잃은 것: 마지막으로 바알이 쓰러진 뒤 얻은 것. 원소술사가 다시 레벨 48이 됩니다.');
  const backTo1 = game(deathCost('Sorceress', null, null), '잃은 것: 이번 등반. 원소술사가 레벨 1부터 다시 시작합니다.');
  const goesBack = game('Your hero goes back to level 48. Click again', '영웅이 레벨 48로 돌아갑니다. 한 번 더 클릭하세요');
  const opensN = game(OPENS.nightmare, '보통 난이도의 바알을 처치하면 열립니다');
  const opensH = game(OPENS.hell, '악몽 난이도의 바알을 처치하면 열립니다');
  const griswoldAt = ACTS[0].events.find((e) => e.type === 'superUnique' && e.id === 'griswold')!.at;
  const normalStep = ACT_LENGTH / NORMAL_MAX_PLAYERS;
  const freshStep = ACT_LENGTH / MAX_PLAYERS;
  const siegeCowOneIn = Math.round(1 / SIEGE_RULES.cowChance);
  const siege = name(SIEGE_NAME);
  const grace = (d: Difficulty) => DIFFICULTY[d].doomGrace + (d === 'normal' ? 0 : CONTINUED_BOSS.grace);
  const ebbed = (d: Difficulty) => DIFFICULTY[d].doomEnd + (d === 'normal' ? 0 : CONTINUED_BOSS.grace);
  const range = ([a, b]: readonly number[]) => `${a} → ${b}`;
  const bossRange = (d: Difficulty) => `${ACT_BOSS_ITEM_LEVELS[d][0]} → ${ACT_BOSS_ITEM_LEVELS[d].at(-1)}`;
  const top = (d: Difficulty) => (d === 'normal' ? NORMAL_MAX_PLAYERS : CONTINUED_PLAYERS);

  const compare: Table = {
    head: [line('Rule', '규칙'), diffName('normal'), diffName('nightmare'), diffName('hell')],
    rows: [
      [line('Opens', '열리는 조건'), line('From the start', '처음부터'), line('Normal’s Baal', '보통의 바알'), line('Nightmare’s Baal', '악몽의 바알')],
      [
        line('Area level, Blood Moor to Throne of Destruction', `지역 레벨, ${name('Blood Moor').ko}에서 ${name('Throne of Destruction').ko}까지`),
        ...DIFFS.map((d) => range(DIFFICULTY_ITEM_LEVELS[d])),
      ],
      [line('Act bosses’ own levels, Andariel to Baal', `막 우두머리 자체 레벨, ${name('Andariel').ko}에서 ${name('Baal').ko}까지`), ...DIFFS.map(bossRange)],
      [
        line('/players', '/players'),
        line(`1 → ${NORMAL_MAX_PLAYERS} through each act`, `막마다 1 → ${NORMAL_MAX_PLAYERS}`),
        line(`${CONTINUED_PLAYERS} all through`, `처음부터 ${CONTINUED_PLAYERS}`),
        line(`${CONTINUED_PLAYERS} all through`, `처음부터 ${CONTINUED_PLAYERS}`),
      ],
      [line('Monster life at the top /players, against /players 1', '최고 /players의 괴물 생명력, /players 1 대비'), ...DIFFS.map((d) => times(playersLife(top(d))))],
      [line('Monster damage at the top /players, against /players 1', '최고 /players의 괴물 피해, /players 1 대비'), ...DIFFS.map((d) => times(playersDamage(d, top(d))))],
      [line('Your resistances', '내 저항'), ...DIFFS.map((d) => (DIFFICULTY[d].resistPenalty ? String(DIFFICULTY[d].resistPenalty) : '0'))],
      [line('Skill and passive slots', '기술 칸과 지속 효과 칸'), ...DIFFS.map((d) => `${difficultySlots(d)} + ${difficultySlots(d)}`)],
      [line('Chills and freezes on monsters last', '괴물에게 건 냉각과 빙결 지속 시간'), ...DIFFS.map((d) => share(DIFFICULTY[d].coldDivisor))],
      [line('Curses that take over a monster’s mind last', '괴물의 정신을 지배하는 저주 지속 시간'), ...DIFFS.map((d) => share(DIFFICULTY[d].curseDivisor))],
      [line('Levels added to the skills monsters shoot with', '괴물이 쏘는 기술에 더해지는 레벨'), ...DIFFS.map((d) => `+${DIFFICULTY[d].monsterSkillBonus}`)],
      [
        line('Random mods added to a super unique or quest unique', '특수 고유 괴물과 퀘스트 고유 괴물에 더해지는 무작위 속성'),
        ...DIFFS.map((d) => `+${DIFFICULTY[d].extraMods}`),
      ],
      [
        line('Static Field takes a monster down to', '전자기장이 괴물을 줄이는 하한'),
        ...DIFFS.map((d) => (DIFFICULTY[d].staticFieldMin ? pct(DIFFICULTY[d].staticFieldMin) : line('1 life', '생명력 1'))),
      ],
      [
        line('A Fire Enchanted unique’s death blast, as a share of its life, against Normal’s', '화염 강화 고유 괴물의 죽음 폭발, 생명력 대비 비율, 보통 대비'),
        ...DIFFS.map((d) => times(DIFFICULTY[d].corpseBlast / DIFFICULTY.normal.corpseBlast)),
      ],
      [line('Act boss life, on top of the difficulty’s own', '막 우두머리 생명력, 난이도 자체 증가에 더해'), '×1', times(CONTINUED_BOSS.life), times(CONTINUED_BOSS.life)],
      [line('Act boss weakens, after he comes', '막 우두머리 약화, 등장 후'), ...DIFFS.map((d) => clock(grace(d)))],
      [line('Act boss has ebbed away by', '막 우두머리가 사라지는 시점'), ...DIFFS.map((d) => clock(ebbed(d)))],
      [line('Gold piles', '골드 더미'), ...DIFFS.map((d) => times(DIFFICULTY[d].gold))],
      [line('Each drop’s chance to be unique, a runeword or set, about', '드롭이 고유 아이템, 룬어, 세트 아이템일 확률, 약'), '×1', '×1', times(ENDGAME_UNIQUE.hell)],
    ],
  };

  return [
    {
      id: 'opening',
      title: line('Opening Nightmare and Hell', '악몽과 지옥 열기'),
      rules: [
        line(
          `Every class starts on Normal. Killing Baal on Normal opens Nightmare for that class, and killing him on Nightmare opens Hell, as a Diablo II character earns them.`,
          `모든 직업은 보통에서 시작합니다. 보통에서 바알을 처치하면 그 직업의 악몽이, 악몽에서 처치하면 지옥이 열립니다. 디아블로 II의 캐릭터가 난이도를 여는 방식과 같습니다.`,
        ),
        line(
          `Killing Baal on Hell opens the <a href="@wiki/terror/">Terror tiers</a> and <a href="@wiki/the-siege/">${siege.en}</a> for that class.`,
          `지옥에서 바알을 처치하면 그 직업의 <a href="@wiki/terror/">공포 영역 단계</a>와 <a href="@wiki/the-siege/">${siege.ko}</a>이 열립니다.`,
        ),
        line(`Each class opens its own. Another class’s Baal opens nothing for this one.`, `직업마다 따로 엽니다. 다른 직업이 바알을 처치해도 이 직업에는 아무것도 열리지 않습니다.`),
        line(
          `The waypoint’s Act I has a row for each difficulty. One your class hasn’t opened is greyed, its waypoint crossed out, and says what opens it: “${opensN.en}”, “${opensH.en}”.`,
          `웨이포인트의 1막에는 난이도마다 줄이 있습니다. 직업이 열지 않은 난이도는 회색이고 웨이포인트에 가위표가 있으며, 여는 방법이 표시됩니다. “${opensN.ko}”, “${opensH.ko}”.`,
        ),
        line(`Killing Baal again on an easier difficulty never closes a harder one.`, `더 쉬운 난이도에서 바알을 다시 처치해도 더 어려운 난이도는 닫히지 않습니다.`),
        line(
          `Akara’s start over closes them again: the new hero opens Nightmare and Hell anew. So does a death in <a href="@wiki/hardcore/">Hardcore</a>, for the class’s next hero.`,
          `${name('Akara').ko}의 처음부터 다시 시작은 난이도를 다시 닫습니다. 새 영웅이 악몽과 지옥을 새로 엽니다. <a href="@wiki/hardcore/">하드코어</a>에서 죽은 경우에도 직업의 다음 영웅에게 마찬가지입니다.`,
        ),
        line(
          `In Softcore, swapping an earlier hero back in at Akara opens again what that hero had opened.`,
          `소프트코어에서 ${name('Akara').ko}에게서 예전 영웅으로 바꾸면 그 영웅이 열었던 난이도가 다시 열립니다.`,
        ),
      ],
    },
    {
      id: 'your-hero',
      title: line('Your hero from one difficulty to the next', '난이도에서 난이도로 가는 영웅'),
      rules: [
        line(
          `Each class has one hero, and every difficulty takes that hero. Each Baal you kill, each Terror tier you clear and each run of ${siege.en} as it ends banks your hero as you stand: level, experience, build and belt (<a href="@wiki/saves/#one-hero">Saves</a>).`,
          `직업마다 영웅이 하나이며, 모든 난이도가 그 영웅을 데려갑니다. 바알을 처치하거나 공포 영역 단계를 클리어하거나 ${siege.ko} 판이 끝날 때마다 그 순간의 레벨, 경험치, 빌드, 벨트로 영웅이 보관됩니다(<a href="@wiki/saves/#one-hero">저장</a>).`,
        ),
        line(
          `Baal’s screen says it in gold: “${kept.en}” The first time, a notice says so too: “${noteTitle.en}”.`,
          `바알 화면에 금색으로 “${kept.ko}”라고 나옵니다. 처음에는 “${noteTitle.ko}” 알림도 나옵니다.`,
        ),
        line(
          `There are two ways into the next difficulty. CONTINUE TO NIGHTMARE (or HELL) on Baal’s screen goes on with the run (<a href="@wiki/a-run/#baal">A run</a>). The waypoint’s row starts a new run with your hero from the bank.`,
          `다음 난이도로 가는 방법은 두 가지입니다. 바알 화면의 악몽(또는 지옥)으로 계속하기는 판을 이어 갑니다(<a href="@wiki/a-run/#baal">판</a>). 웨이포인트의 줄은 보관된 영웅으로 새 판을 시작합니다.`,
        ),
        line(
          `The row of the difficulty past the one you banked on goes on past Baal as CONTINUE does: you get its new skill and passive slots at once, as cards. Any other open row starts you in its Act I as you are.`,
          `보관한 난이도 바로 다음 난이도의 줄은 계속하기처럼 바알을 넘어 이어 갑니다. 새 기술 칸과 지속 효과 칸을 바로 카드로 받습니다. 그 밖에 열린 줄은 지금 모습 그대로 그 난이도의 1막에서 시작합니다.`,
        ),
        line(
          `A new run from the waypoint has a new run’s Resurrects, rerolls, skips and banishes.`,
          `웨이포인트에서 시작한 새 판은 새 판의 ${name('Resurrect').ko}, 리롤, 스킵, 제외 횟수를 가집니다.`,
        ),
        line(
          `On Nightmare and Hell your hero carries every level reached, so a run there plays as one gone on past Baal, whichever way it began. Normal plays by Normal’s rules, even for a level-99 hero.`,
          `악몽과 지옥에서는 영웅이 모든 레벨을 가지고 가므로, 어떻게 시작했든 바알을 넘어 이어 간 판처럼 진행됩니다. 보통은 레벨 99 영웅이어도 보통의 규칙대로 진행됩니다.`,
        ),
        line(
          `Your hero keeps the skill and passive slots earned: replaying an easier difficulty, you play it with the harder one’s slots.`,
          `영웅은 얻은 기술 칸과 지속 효과 칸을 유지합니다. 더 쉬운 난이도를 다시 하면 더 어려운 난이도의 칸으로 진행합니다.`,
        ),
        line(
          `In Softcore a death on Normal, Nightmare or Hell sends your hero back to the bank. The death screen says what it cost: “${backToBank.en}”, or before your first Baal, “${backTo1.en}” In <a href="@wiki/hardcore/">Hardcore</a> a death is for good.`,
          `소프트코어에서 보통, 악몽, 지옥에서 죽으면 영웅이 보관된 모습으로 돌아갑니다. 사망 화면에 잃은 것이 나옵니다. “${backToBank.ko}”, 첫 바알 처치 전이면 “${backTo1.ko}” <a href="@wiki/hardcore/">하드코어</a>에서는 죽음이 영원합니다.`,
        ),
        line(
          `A new run from the waypoint over a saved Normal, Nightmare or Hell run ends that run: the levels it gained past your bank go, as a Softcore death there costs them. The row asks for a second click first, saying so: “${goesBack.en}”.`,
          `저장된 보통, 악몽, 지옥 판이 있을 때 웨이포인트에서 새 판을 시작하면 그 판이 끝나고, 소프트코어에서 그곳에서 죽을 때처럼 보관된 뒤로 얻은 레벨이 사라집니다. 줄을 처음 누르면 “${goesBack.ko}”라고 알려 주며 한 번 더 눌러야 합니다.`,
        ),
        line(
          `In a Softcore Terror tier a death costs the tier and <b>${pct(TIER_DEATH_XP)}</b> of a level’s experience instead (<a href="@wiki/terror/">Terror tiers</a>). In a Softcore run of ${siege.en} it ends the run and costs the same <b>${pct(TIER_DEATH_XP)}</b>, and you keep all you picked up (<a href="@wiki/the-siege/#end">${siege.en}</a>).`,
          `소프트코어 공포 영역 단계에서는 대신 단계와 한 레벨 경험치의 <b>${pct(TIER_DEATH_XP)}</b>를 잃습니다(<a href="@wiki/terror/">공포 영역 단계</a>). 소프트코어 ${siege.ko}에서는 판이 끝나고 똑같이 <b>${pct(TIER_DEATH_XP)}</b>를 잃으며, 주운 것은 모두 남습니다(<a href="@wiki/the-siege/#end">${siege.ko}</a>).`,
        ),
        line(
          `Where a harder row has no banked hero to take, it says “${name('A new hero at level 1').en}”, and the run opens with the line “${fresh.en}”`,
          `더 어려운 줄에 데려갈 보관된 영웅이 없으면 “${name('A new hero at level 1').ko}”이 표시되고, 판이 시작될 때 “${fresh.ko}”라는 줄이 나옵니다.`,
        ),
      ],
    },
    {
      id: 'compare',
      title: line('The difficulties side by side', '난이도 비교'),
      intro: line(
        `Nightmare’s and Hell’s numbers are those of a run with your banked hero, which is every run there. Where your class has the difficulty open but no banked hero (an older save, say), a new hero at level 1 plays there a little differently (below).`,
        `악몽과 지옥의 수치는 보관된 영웅으로 하는 판의 수치이며, 그곳의 모든 판이 그렇습니다. 직업이 그 난이도를 열었지만 보관된 영웅이 없으면(예전 저장 데이터 등) 레벨 1 새 영웅으로 하는 판은 조금 다르게 진행됩니다(아래).`,
      ),
      tables: [compare],
    },
    {
      id: 'what-changes',
      title: line('What each difficulty changes', '난이도마다 달라지는 것'),
      rules: [
        line(
          `On Nightmare and Hell the monsters are Diablo II’s Nightmare and Hell monsters, much tougher than Normal’s, with Diablo II’s resistances and immunities. Most of Hell’s monsters are immune to an element, and a few of Nightmare’s (<a href="@wiki/damage/#resistances">Damage</a>).`,
          `악몽과 지옥의 괴물은 디아블로 II의 악몽과 지옥 괴물이며, 보통보다 훨씬 강하고 디아블로 II의 저항과 면역을 가집니다. 지옥의 괴물은 대부분 한 원소에 면역이고, 악몽은 일부만 그렇습니다(<a href="@wiki/damage/#resistances">피해</a>).`,
        ),
        line(`Some of Act V’s areas bring other monsters on Nightmare and Hell, as Diablo II’s do.`, `5막의 일부 지역은 디아블로 II처럼 악몽과 지옥에서 다른 괴물이 나옵니다.`),
        line(
          `Diablo II’s /players setting raises every monster’s life and experience, and on Nightmare and Hell its damage and its Attack Rating too, so it hits you more often through your Defense (<a href="@wiki/stats/#defense">Stats</a>). An act boss has his own rule.`,
          `디아블로 II의 /players 설정은 모든 괴물의 생명력과 경험치를 올리며, 악몽과 지옥에서는 피해와 공격 등급도 올려 내 방어력을 뚫고 더 자주 적중합니다(<a href="@wiki/stats/#defense">수치</a>). 막 우두머리에게는 따로 규칙이 있습니다.`,
        ),
        line(
          `On Normal /players is 1 as each act opens and rises one step every <b>${normalStep}</b> seconds, to <b>${NORMAL_MAX_PLAYERS}</b> for the rest of the act, its boss fight included. On Nightmare and Hell it is <b>${CONTINUED_PLAYERS}</b>, Diablo II’s top, from each act’s first second.`,
          `보통에서 /players는 막이 열릴 때 1이며, <b>${normalStep}</b>초마다 한 단계씩 올라 우두머리와의 싸움까지 막의 나머지 동안 <b>${NORMAL_MAX_PLAYERS}</b>가 됩니다. 악몽과 지옥에서는 막의 첫 초부터 디아블로 II의 최고치인 <b>${CONTINUED_PLAYERS}</b>입니다.`,
        ),
        line(
          `A run with a new hero at level 1 on Nightmare or Hell, where your class has it open but no banked hero, climbs instead, a step every <b>${freshStep}</b> seconds, to <b>${MAX_PLAYERS}</b>. Its act bosses have <b>×${FRESH_HARD_BOSS.life}</b> their life rather than <b>×${CONTINUED_BOSS.life}</b>, and weaken and ebb away <b>${CONTINUED_BOSS.grace}</b> seconds sooner than the table says.`,
          `직업이 악몽이나 지옥을 열었지만 보관된 영웅이 없어 레벨 1 새 영웅으로 하는 판은 대신 <b>${freshStep}</b>초마다 한 단계씩 <b>${MAX_PLAYERS}</b>까지 오릅니다. 그 판의 막 우두머리는 생명력이 <b>×${CONTINUED_BOSS.life}</b>가 아니라 <b>×${FRESH_HARD_BOSS.life}</b>이고, 표보다 <b>${CONTINUED_BOSS.grace}</b>초 일찍 약해지고 사라집니다.`,
        ),
        line(
          `Your fire, cold, lightning and poison resistances drop by <b>${-DIFFICULTY.nightmare.resistPenalty}</b> on Nightmare and <b>${-DIFFICULTY.hell.resistPenalty}</b> in Hell. A chill a monster puts on you lasts in full on every difficulty (<a href="@wiki/damage/#on-you">Damage</a>).`,
          `화염, 냉기, 번개, 독 저항이 악몽에서 <b>${-DIFFICULTY.nightmare.resistPenalty}</b>, 지옥에서 <b>${-DIFFICULTY.hell.resistPenalty}</b> 낮아집니다. 괴물이 나에게 거는 냉각은 모든 난이도에서 그대로 지속됩니다(<a href="@wiki/damage/#on-you">피해</a>).`,
        ),
        line(
          `Champions, uniques and a unique’s minions get a smaller share of extra life over their monster on Nightmare and Hell, as in Diablo II, whose monsters there have so much more already.`,
          `악몽과 지옥에서 정예 괴물, 고유 괴물, 고유 괴물의 하수인은 디아블로 II처럼 일반 괴물에 비해 더 적은 비율의 추가 생명력을 받습니다. 그곳의 괴물은 이미 생명력이 훨씬 많기 때문입니다.`,
        ),
        line(
          `On Nightmare and Hell, act bosses, super uniques and quest uniques rise to meet your level, up to <b>${TERROR_ZONE.lead}</b> levels past it. On Normal only super uniques and quest uniques rise, to your level alone (<a href="@wiki/a-run/#boss">A run</a>).`,
          `악몽과 지옥에서는 막 우두머리, 특수 고유 괴물, 퀘스트 고유 괴물이 내 레벨에 맞춰 최대 <b>${TERROR_ZONE.lead}</b>레벨 높게 오릅니다. 보통에서는 특수 고유 괴물과 퀘스트 고유 괴물만 내 레벨까지 오릅니다(<a href="@wiki/a-run/#boss">판</a>).`,
        ),
        line(
          `A kill’s experience follows Diablo II’s level-difference rule. On Nightmare and Hell it goes by the difficulty’s monster level, which climbs evenly from Act I to Act V across the table’s area levels. An act boss goes by his own level there.`,
          `처치 경험치는 디아블로 II의 레벨 차이 규칙을 따릅니다. 악몽과 지옥에서는 그 난이도의 괴물 레벨을 기준으로 하며, 이 레벨은 표의 지역 레벨 범위에서 1막부터 5막까지 고르게 오릅니다. 막 우두머리는 그곳에서 자기 레벨을 기준으로 합니다.`,
        ),
        line(
          `A drop rolls at the level of the area it falls in, an elite’s a few levels above, and an act boss’s at his level, up to <b>${MAX_ITEM_LEVEL}</b> (<a href="@wiki/items/">Items</a>).`,
          `드롭은 떨어진 지역의 레벨로, 정예의 드롭은 그보다 몇 레벨 높게, 막 우두머리의 드롭은 우두머리의 레벨로 정해지며 최대 <b>${MAX_ITEM_LEVEL}</b>입니다(<a href="@wiki/items/">아이템</a>).`,
        ),
      ],
    },
    {
      id: 'cow-level',
      title: Farm,
      rules: [
        line(
          `${griswold.en} comes in Act I at <b>${clock(griswoldAt)}</b>. Where he falls he drops ${leg.en}, unless you have one already: in your inventory, in the stash or lying where you put it down in this run.`,
          `${griswold.ko}는 1막 <b>${clock(griswoldAt)}</b>에 나옵니다. 그가 쓰러진 자리에 ${leg.ko}이 떨어집니다. 인벤토리나 보관함에 이미 하나가 있거나, 이번 판에서 내려놓은 의족이 바닥에 있으면 떨어지지 않습니다.`,
        ),
        line(
          `${leg.en} is a unique item in gold that stays with your hero from run to run. Its box says: “${hint.en}” Charsi won’t buy it.`,
          `${leg.ko}은 금색 고유 아이템이며 판이 바뀌어도 영웅에게 남습니다. 설명에는 “${hint.ko}”라고 나옵니다. ${name('Charsi').ko}는 이것을 사지 않습니다.`,
        ),
        line(
          `With the leg in your inventory as ${griswold.en} falls, his fall opens a red portal to ${farm.en} instead. The leg is used up as you walk in, so a portal left unused costs nothing. A leg in the stash opens nothing.`,
          `${griswold.ko}가 쓰러질 때 ${leg.ko}이 인벤토리에 있으면, 대신 ${farm.ko}으로 가는 붉은 차원문이 열립니다. 차원문에 들어갈 때 의족이 사라지므로, 들어가지 않은 차원문은 의족을 소모하지 않습니다. 보관함에 있는 의족으로는 열리지 않습니다.`,
        ),
        line(`The portal closes as Act I’s boss falls. If you didn’t walk in, the leg stays in your inventory.`, `1막 우두머리가 쓰러지면 차원문이 닫힙니다. 들어가지 않았다면 의족은 인벤토리에 남습니다.`),
        line(
          `In a Terror tier and in ${siege.en} ${griswold.en} drops no leg and opens no portal: there the leg turns one of ${siege.en}’s red portals into the Cow tier (below).`,
          `공포 영역 단계와 ${siege.ko}에서는 ${griswold.ko}가 의족을 떨어뜨리지도 차원문을 열지도 않습니다. 그곳에서는 의족이 ${siege.ko}의 붉은 차원문 하나를 젖소 단계로 바꿉니다(아래).`,
        ),
        line(
          `Unlike Diablo II, there is no Horadric Cube or Tome of Town Portal to it, and you needn’t have killed ${baal.en} first: the leg opens it on Normal, Nightmare and Hell alike.`,
          `디아블로 II와 달리 호라드림 큐브나 ${name('Tome of Town Portal').ko}가 필요 없고, ${baal.ko}을 먼저 처치하지 않아도 됩니다. 어느 난이도에서든 의족으로 열립니다.`,
        ),
        line(
          `Unlike Diablo II, killing ${cowKing.en} never shuts the portal for good. Each trip costs a leg.`,
          `디아블로 II와 달리 ${cowKing.ko}을 처치해도 차원문이 영원히 닫히지 않습니다. 갈 때마다 의족 하나가 듭니다.`,
        ),
        line(
          `${Farm.en} lasts <b>${clock(FARM_LENGTH)}</b> at most, under the Chaos Sanctuary’s music. Its only monsters are Hell Bovines, with a champion pack at <b>${clock(CHAMPION_EVERY)}</b>.`,
          `${farm.ko}은 최대 <b>${clock(FARM_LENGTH)}</b> 동안 이어지며, ${name('Chaos Sanctuary').ko}의 음악이 나옵니다. 괴물은 ${both('monster:Hell Bovine').ko ?? '지옥 젖소'}뿐이며, <b>${clock(CHAMPION_EVERY)}</b>에 정예 괴물 무리가 하나 나옵니다.`,
        ),
        line(
          `${King.en} steps out of the herd at <b>${clock(COW_KING_AT)}</b>, Lightning Enchanted and Magic Resistant, with his pack, who share his Lightning Enchanted. On Nightmare and Hell he has <b>${DIFFICULTY.nightmare.extraMods}</b> and <b>${DIFFICULTY.hell.extraMods}</b> random mods more, as every super unique has. His death opens the portal back, and so does the farm’s time running out.`,
          `${cowKing.ko}은 <b>${clock(COW_KING_AT)}</b>에 소 떼 속에서 나오며, ${name('Lightning Enchanted').ko}와 ${name('Magic Resistant').ko}을 가지고 하수인들과 함께 옵니다. 하수인들도 번개 강화를 가집니다. 악몽과 지옥에서는 다른 특수 고유 괴물처럼 무작위 속성이 각각 <b>${DIFFICULTY.nightmare.extraMods}</b>개, <b>${DIFFICULTY.hell.extraMods}</b>개 더 붙습니다. 그가 죽거나 시간이 다 되면 돌아가는 차원문이 열립니다.`,
        ),
        line(
          `The portal back leads to Act I where you left it, with the items you left on its floor still there. Act I’s clock stands still while you are away.`,
          `돌아가는 차원문은 떠났던 1막의 그 자리로 이어지며, 1막 바닥에 두고 간 아이템도 그대로 남아 있습니다. 떠나 있는 동안 1막의 시계는 멈춥니다.`,
        ),
        line(
          `On Nightmare and Hell, in a run with your banked hero, the herd is at Diablo II’s farm level: <b>${FARM_LEVEL.nightmare}</b> on Nightmare and <b>${FARM_LEVEL.hell}</b> in Hell.`,
          `악몽과 지옥에서 보관된 영웅으로 하는 판에서는 소 떼가 디아블로 II의 ${farm.ko} 레벨입니다. 악몽 <b>${FARM_LEVEL.nightmare}</b>, 지옥 <b>${FARM_LEVEL.hell}</b>.`,
        ),
        line(
          `On Normal, and in a run with a new hero at level 1, the herd is at the level of the area you left, with <b>${pct(HERD_SHARE)}</b> of its life and experience, so the farm can always be played.`,
          `보통과 레벨 1 새 영웅으로 하는 판에서는 소 떼가 떠나온 지역의 레벨이며, 생명력과 경험치는 <b>${pct(HERD_SHARE)}</b>입니다. 그래서 언제든 ${farm.ko}을 플레이할 수 있습니다.`,
        ),
        line(
          `${King.en} ${cowKingTreasure('hell').chance === 1 ? 'always drops' : 'drops'} an item, magic or better (<a href="@wiki/items/">Items</a>).`,
          `${cowKing.ko}은 ${cowKingTreasure('hell').chance === 1 ? '항상 ' : ''}마법 이상 아이템을 하나 떨어뜨립니다(<a href="@wiki/items/">아이템</a>).`,
        ),
      ],
    },
    {
      id: 'cow-tier',
      title: line('The Cow tier', '젖소 단계'),
      rules: [
        line(
          `The Cow tier is ${farm.en} played at a tier, and ${siege.en} is where it waits: each red portal at an act boss’s fall has a <b>1 in ${siegeCowOneIn}</b> chance to lead to it, at most one of the three, and carrying ${leg.en} in your inventory turns one of the three, at random, into it when none is already. The leg is used up as you go in (<a href="@wiki/the-siege/#doors">${siege.en}</a>).`,
          `젖소 단계는 단계로 플레이하는 ${farm.ko}이며, ${siege.ko}에서 기다립니다. 막 우두머리가 쓰러질 때 열리는 붉은 차원문이 각각 <b>${siegeCowOneIn}분의 1</b> 확률로 그곳으로 이어지며, 셋 중 최대 하나입니다. ${leg.ko}을 인벤토리에 가지고 있으면 그런 차원문이 없을 때 셋 중 무작위로 한 차원문이 그곳으로 이어집니다. 들어갈 때 의족이 사라집니다(<a href="@wiki/the-siege/#doors">${siege.ko}</a>).`,
        ),
        line(
          `The <b>${TERROR_OFFERS}</b> Terror tier offers no longer hold it (<a href="@wiki/terror/#climb">Terror tiers</a>). An offer that is already ${farm.en} stays until you take it or a death rolls the offers again, and taking it uses no leg.`,
          `공포 영역 단계의 제안 <b>${TERROR_OFFERS}</b>개에는 더 이상 나오지 않습니다(<a href="@wiki/terror/#climb">공포 영역 단계</a>). 이미 ${farm.ko}인 제안은 고르거나 죽어서 제안이 다시 정해질 때까지 남으며, 골라도 의족은 쓰이지 않습니다.`,
        ),
        line(
          `Behind ${siege.en}’s portal the Cow tier is an act of the run, at its tier, with no affixes or time limit; an offer kept from before plays as any tier, with the tier’s monster level, affixes, waves and time limit. Hell Bovines come in its <b>${WAVES}</b> waves, and ${cowKing.en} with his pack as the next. His death clears it as an act boss’s does. Every item that drops in it rolls with <b>+${COW_TIER_MAGIC_FIND}%</b> Magic Find, and a unique that drops there is ${name('The Stone of Jordan').en} <b>${COW_TIER_SOJ} times</b> as often as elsewhere.`,
          `${siege.ko}의 차원문 너머의 젖소 단계는 그 판의 한 막이며, 판의 단계로 속성과 제한 시간 없이 진행됩니다. 전부터 남아 있던 제안은 다른 단계와 똑같이 단계의 괴물 레벨, 속성, 웨이브, 제한 시간으로 진행됩니다. <b>${WAVES}</b>개 웨이브에 걸쳐 ${both('monster:Hell Bovine').ko ?? '지옥 젖소'}가 나오고, 그다음 웨이브로 ${cowKing.ko}이 하수인과 함께 나옵니다. 그가 죽으면 막 우두머리처럼 클리어됩니다. 이곳에서 떨어지는 모든 아이템은 마법 발견 <b>+${COW_TIER_MAGIC_FIND}%</b>로 굴려지며, 이곳에서 떨어지는 고유 아이템은 다른 곳보다 <b>${COW_TIER_SOJ}배</b> 자주 ${name('The Stone of Jordan').ko}입니다.`,
        ),
        line(
          `${King.en} weakens as an act boss does: <b>${clock(grace('hell'))}</b> after he comes, and he has ebbed away by <b>${clock(ebbed('hell'))}</b>.`,
          `${cowKing.ko}은 막 우두머리처럼 약해집니다. 등장 후 <b>${clock(grace('hell'))}</b>에 약해지고 <b>${clock(ebbed('hell'))}</b>까지 사라집니다.`,
        ),
        line(
          `It gets trippier every <b>${COW_STEP / 60}</b> minutes of its clock, in look and sound alone: from the start the colours drift and the herd moos; after <b>${COW_STEP / 60}</b> minutes the music wobbles too. The moos come oftener at each step. The colours only ever drift a little either way, never round the whole colour wheel. The herd is as hard as any tier’s act all through.`,
          `시계로 <b>${COW_STEP / 60}</b>분마다 더 몽롱해지지만, 겉모습과 소리만 바뀝니다. 처음부터 색이 흔들리고 소 떼가 음매 웁니다. <b>${COW_STEP / 60}</b>분 뒤에는 음악도 일렁입니다. 단계마다 음매 소리가 잦아집니다. 색은 양쪽으로 조금씩 흔들릴 뿐, 색상환을 한 바퀴 돌지 않습니다. 소 떼는 내내 다른 단계의 막만큼 강합니다.`,
        ),
        line(
          `The colours drift smoothly and never flash. With your system set to reduce motion, they hold still. The camp and the menus show their own colours.`,
          `색은 부드럽게 바뀌며 깜빡이지 않습니다. 시스템에서 동작 줄이기를 켜면 색이 바뀌지 않습니다. 야영지와 메뉴는 원래 색으로 보입니다.`,
        ),
        line(
          `Its herd drops items and gold all through, as a tier’s monsters do, at its number’s pay, with its affixes’ gold drops. ${King.en} drops his own drop and a tier boss’s Burning Essences of Terror, no more, besides the Magic Find above (<a href="@wiki/terror/#pit">Terror tiers</a>). A replay of a cleared tier is never the Cow tier.`,
          `소 떼는 단계의 괴물처럼 내내 그 번호의 보상으로 아이템과 골드를 떨어뜨리고, 속성의 골드 드롭도 있습니다. ${cowKing.ko}은 자신의 드롭과 단계 우두머리의 불타는 공포의 정수를 떨어뜨리며, 위의 마법 발견 외에 그 이상은 없습니다(<a href="@wiki/terror/#pit">공포 영역 단계</a>). 클리어한 단계를 다시 할 때는 젖소 단계가 나오지 않습니다.`,
        ),
      ],
    },
  ];
}

export const page: WrittenPage = {
  slug: 'difficulties/',
  group: 'endgame',
  title: line('Difficulties', '난이도'),
  sub: line(
    'Normal, Nightmare and Hell: how each opens, what carries over, what each changes, and the Secret Cow Level.',
    '보통, 악몽, 지옥: 여는 방법, 이어지는 것, 달라지는 것, 그리고 비밀의 젖소방.',
  ),
  description: 'D2 Survivors’ difficulties: how Nightmare and Hell open, what your hero carries, what each changes side by side, and the Secret Cow Level and the Cow tier.',
  covers: [
    'src/game/difficulty.ts',
    'src/game/items.ts',
    'src/game/meta.ts',
    'src/game/resume.ts',
    'src/game/waypointStarts.ts',
    'src/game/deathScreen.ts',
    'src/game/stage.ts',
    'src/game/enemies.ts',
    'src/game/experience.ts',
    'src/game/upgrades.ts',
    'src/game/pickups.ts',
    'src/game/terror.ts',
    'src/game/cowLevel.ts',
    'src/game/cowTier.ts',
    'src/game/acts/cows.ts',
    'src/game/acts/index.ts',
    'src/game/acts/act1.ts',
    'src/game/combat.ts',
    'src/game/bestiary.ts',
    'src/game/classes/sorceress.ts',
    'src/game/Game.ts',
    'src/game/terrorWaves.ts',
    'src/game/tierClock.ts',
    'src/game/defense.ts',
    'src/game/pit.ts',
    'src/game/siege/siege.ts',
  ],
  checked: '4c87bb0ad',
  sections,
};
