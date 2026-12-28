// The wiki's page on the online boards (HOR-3887; online's since HOR-7588, the slug kept): what the boards rank, how a
// run is proven by the server's replay before it ranks (the You tab's "Pending", HOR-7811), that The Siege has no board
// (HOR-8821), what a run needs to rank, fair play and
// moderation, and names. Hardcore's By level tab is the Hardcore page's, linked. The boards themselves are the site's
// leaderboards/ page and the book in the online camp. Facts: docs/reference/online.md (The boards, Proof by replay,
// Moderation). Never a word that tells a player which check a run failed, or that a run shows to its own player alone:
// every answer is the same whether a check passed or failed (the online design, section 7). The one exception: an
// account with a restriction (hidden, junk loot) is told so under ACCOUNT, and may appeal there (HOR-9453). Players read "boards",
// never "ladder", "realm" or "Battle.net" (HOR-7588). Every number comes from the game's or the server's code.
import { PENDING, TAB_NAMES } from '../../game/leaderboardView.ts';
import { NAME, PROFILE } from '../../game/online/lines.ts';
import { BOARD_LIMIT, BUILD_SHOWN } from '../../leaderboard/board.ts';
import { FIND_MOST, NAME_MAX, NAME_MIN } from '../../leaderboard/name.ts';
import { PAUSE_MOST_MS, SILENCE_MS } from '../../../online/src/runLimits.ts';
import { CRAFT_NAME } from '../../game/acts/craft.ts';
import { FINALE_NAME } from '../../game/acts/pandemonium.ts';
import { INFERNAL_NAME, SIEGE_NAME } from '../../game/siege/siege.ts';
import { both } from '../data.ts';
import type { Line } from '../text.ts';
import type { Section, WrittenPage } from './types.ts';

const line = (en: string, ko: string): Line => ({ en, ko });
/** A game line in both languages: ko.json's Korean, else `fallback`. */
const game = (en: string, fallback: string): Line => ({ en, ko: both(en).ko ?? fallback });
const DISCORD = 'https://discord.gg/YOUR-INVITE';

function sections(): Section[] {
  const [terror, find, you] = (['terror', 'find', 'you'] as const).map((t) => game(TAB_NAMES[t], TAB_NAMES[t]));
  const siege = game(SIEGE_NAME, '공성전');
  const infernal = game(INFERNAL_NAME, '지옥의 공성전');
  const byLevel = game(TAB_NAMES.ladder, '레벨순');
  const pending = game(PENDING, '대기 중');
  const replay = game('A replay of a cleared tier', '완료한 단계 다시 하기');
  const restarted = game('Restarted at 99', '레벨 99에서 다시 시작함');
  const tristram = game(FINALE_NAME, '우버 트리스트럼');
  const craft = game(CRAFT_NAME, '장인의 도구');
  const cowKing = game('The Cow King', '카우킹');
  const playOnline = game('PLAY ONLINE', '온라인 플레이');
  const account = game(PROFILE.title, '계정');
  const deleteAccount = game('DELETE ACCOUNT', '계정 삭제');
  const chooseName = game(NAME.title, '이름 정하기');
  const closed = game('ACCOUNT CLOSED', '계정 정지');
  // The online boards' size is the server's BOARD_MOST (online/src/boards.ts), the same 100 as BOARD_LIMIT.
  const most = BOARD_LIMIT;
  const pauseMinutes = PAUSE_MOST_MS / 60_000;
  // The silence that ends a run, by mode (24 Nov: Softcore's two of its 5-minute batches, Hardcore's three of its 30 s).
  const [softLost, hardLost] = [SILENCE_MS.softcore / 60_000, SILENCE_MS.hardcore / 60_000];

  return [
    {
      id: 'boards',
      title: line('The boards', '순위표'),
      rules: [
        line(
          `The boards are online play’s. Only runs played online, from their start to their end, go on them. Offline play has no boards.`,
          `순위표는 온라인 플레이의 것입니다. 온라인에서 처음부터 끝까지 플레이한 판만 오릅니다. 오프라인 플레이에는 순위표가 없습니다.`,
        ),
        line(
          `Each Terror tier has a board, ranked by the time to clear it. Normal, Nightmare and Hell have no boards.`,
          `공포 영역 단계마다 클리어 시간으로 순위를 매기는 순위표가 있습니다. 보통, 악몽, 지옥에는 순위표가 없습니다.`,
        ),
        line(
          `${siege.en} and ${infernal.en} have no board (<a href="@wiki/the-siege/">${siege.en}</a>).`,
          `${siege.ko}과 ${infernal.ko}에는 순위표가 없습니다(<a href="@wiki/the-siege/">${siege.ko}</a>).`,
        ),
        line(
          `A Terror board shows each player’s best run with each class, fastest first, at most <b>${most}</b>. On a tie the lower level ranks first, then the run that ended first.`,
          `공포 영역 순위표에는 플레이어마다 직업별 최고 기록이 빠른 순서로 최대 <b>${most}</b>개 나옵니다. 시간이 같으면 레벨이 낮은 쪽, 그다음 먼저 끝난 기록이 앞섭니다.`,
        ),
        line(`Each board can show every class or one alone.`, `순위표마다 모든 직업이나 한 직업만 볼 수 있습니다.`),
        line(
          `Picking a class shows the highest Terror tier that class has cleared. The book opens on your hero’s class.`,
          `직업을 고르면 그 직업이 클리어한 가장 높은 공포 영역 단계가 나옵니다. 책은 내 영웅의 직업으로 열립니다.`,
        ),
        line(
          `A row gives the rank, the name, the class, the level, the hero’s <b>${BUILD_SHOWN}</b> highest skills, the time and the date. Clicking it opens the character screen as the hero stood: gear, Charms window, skills and their modifiers, and mercenary. On the website the run’s page also lists every one of Charsi’s ranks the hero bought.`,
          `줄에는 순위, 이름, 직업, 레벨, 가장 높은 기술 <b>${BUILD_SHOWN}</b>개, 시간, 날짜가 나옵니다. 클릭하면 그때 모습의 캐릭터 화면이 열립니다. 장비, 부적 창, 기술과 기술 변형, 용병. 웹사이트의 기록 페이지에는 영웅이 산 찰시의 단계도 모두 나옵니다.`,
        ),
        line(
          `A replay of a cleared tier counts, marked “${replay.en}”. A hero who started over at level 99 is marked “${restarted.en}”.`,
          `클리어한 단계를 다시 한 기록도 인정되며 “${replay.ko}” 표시가 붙습니다. 레벨 99에서 다시 시작한 영웅에게는 “${restarted.ko}” 표시가 붙습니다.`,
        ),
        line(
          `In the online camp the boards are in the book on its stand, under its tabs ${terror.en}, ${find.en} and ${you.en}. On the website the boards are on the <a href="@leaderboards/">boards</a> page, which opens on the Ladder: each class’s top 20 players ranked by their deepest tier, then their time, or every class’s together. It also has each player’s page and “What the top 20 use”: the skills, passives and gear of each class’s top 20 players, each line opening on their clears.`,
          `온라인 야영지에서는 받침대 위의 책에 있으며, 탭은 ${terror.ko}, ${find.ko}, ${you.ko}입니다. 웹사이트에서는 <a href="@leaderboards/">순위표</a> 페이지에 있으며, 첫 화면은 래더입니다. 직업별 상위 20명을 가장 깊은 단계, 그다음 시간순으로, 또는 모든 직업을 함께 보여 줍니다. 플레이어별 페이지도 있습니다. “상위 20명의 선택”에는 직업별 상위 20명의 기술, 패시브, 장비가 나오며, 줄마다 그 클리어가 열립니다.`,
        ),
        line(
          `When an update makes the tiers past one harder, Terror’s boards can start over past it: the runs past it leave the boards, those under way across the update too, the heroes keep their tiers, and a run started after it places as any.`,
          `업데이트로 어떤 단계 너머가 어려워지면 공포 영역 순위표는 그 너머부터 새로 시작할 수 있습니다. 그 너머의 기록은 업데이트를 걸쳐 진행 중이던 판의 기록까지 순위표에서 빠지고, 영웅의 단계는 그대로이며, 업데이트 뒤에 시작한 판은 다른 판처럼 오릅니다.`,
        ),
        line(
          `Softcore and Hardcore have boards of their own. Hardcore’s add a “${byLevel.en}” tab, its heroes by level (<a href="@wiki/hardcore/#leaderboard">Hardcore</a>).`,
          `소프트코어와 하드코어는 순위표가 따로 있습니다. 하드코어에는 영웅을 레벨로 매기는 “${byLevel.ko}” 탭이 더 있습니다(<a href="@wiki/hardcore/#leaderboard">하드코어</a>).`,
        ),
      ],
    },
    {
      id: 'being-checked',
      title: line('Pending', '대기 중'),
      intro: line(
        `Before a run ranks, the server plays it again, every input as the game sent it, to prove it.`,
        `판이 순위에 오르기 전에 서버는 게임이 보낸 입력 그대로 그 판을 다시 플레이해 확인합니다.`,
      ),
      rules: [
        line(
          `A clear that would place on its board, among its class’s best <b>${most}</b> and faster than your own with the class, is replayed. The boards show proven clears alone: until the replay is done, the clear shows only on your book’s ${you.en} tab, as “${pending.en}”.`,
          `순위표에 오를 클리어, 곧 그 직업의 상위 <b>${most}</b>개 안에 들고 그 직업의 내 기록보다 빠른 클리어는 다시 재생됩니다. 순위표에는 확인된 클리어만 나옵니다. 재생이 끝날 때까지 그 클리어는 책의 ${you.ko} 탭에만 “${pending.ko}”으로 나옵니다.`,
        ),
        line(
          `It may wait for more than its own replay: the server also replays the runs the hero’s gear came from and, before a hero’s first run ranks, some of the hero’s earlier runs.`,
          `자기 재생 말고도 기다릴 수 있습니다. 서버는 영웅의 장비가 나온 판도 다시 재생하며, 영웅의 첫 기록이 순위에 오르기 전에는 그 영웅의 이전 판 일부도 다시 재생합니다.`,
        ),
        line(
          `A clear that wouldn’t place isn’t shown. It is replayed once it would, when a better run leaves the board.`,
          `순위표에 오르지 못할 클리어는 나오지 않습니다. 더 좋은 기록이 순위표에서 빠져 오를 수 있게 되면 그때 다시 재생됩니다.`,
        ),
        line(
          `Replays have no set time: they wait their turn on the server. A clear among its board’s best <b>10</b> goes first; one lower in the best ${most} waits for the server’s spare time, longer when many are playing. Once proven, the run ranks on its board and leaves the ${you.en} tab.`,
          `재생에는 정해진 시간이 없으며, 서버에서 차례를 기다립니다. 순위표 상위 <b>10</b>개 안에 드는 클리어가 먼저 재생되고, 상위 ${most}개 중 그보다 낮은 판은 서버에 여유가 생길 때 재생되므로 플레이어가 많을 때는 더 오래 기다립니다. 확인되면 그 판은 순위표에 오르고 ${you.ko} 탭에서 빠집니다.`,
        ),
      ],
    },
    {
      id: 'ranks',
      title: line('What a run needs to rank', '순위에 오르는 조건'),
      rules: [
        line(
          `A Terror tier run ranks as the tier’s boss falls, the Cow King too. Its time is the run’s own, from its start on that tier to the boss’s fall, as the server counts it. A Pandemonium level’s or ${tristram.en}’s run never ranks, though it keeps all it gave.`,
          `공포 영역 단계의 판은 그 단계의 우두머리가 쓰러질 때 순위에 오르며, ${cowKing.ko}도 포함됩니다. 시간은 그 단계의 시작부터 우두머리가 쓰러질 때까지이며, 서버가 셉니다. 판데모니움 지역이나 ${tristram.ko}의 판은 얻은 것은 모두 남지만 순위에는 오르지 않습니다.`,
        ),
        line(
          `A run may pause up to <b>${pauseMinutes}</b> minutes in all and still rank: the Esc menu, the character screen and a hidden page count, the level-up’s cards don’t. In a Terror tier, the runs that rank, the Esc menu says how much is left; ${siege.en}, ${craft.en}, the Pandemonium levels and ${tristram.en} never rank, so it says nothing there. Past it the run plays on and won’t rank.`,
          `판은 모두 합쳐 <b>${pauseMinutes}</b>분까지 일시 정지해도 순위에 오릅니다. Esc 메뉴, 캐릭터 화면, 숨겨진 페이지는 세고, 레벨 업 카드는 세지 않습니다. 순위에 오르는 공포 영역 단계에서는 Esc 메뉴에 남은 시간이 나옵니다. ${siege.ko}, ${craft.ko}, 판데모니움 지역, ${tristram.ko}은 순위에 오르지 않으므로 나오지 않습니다. 넘기면 판은 계속되지만 순위에 오르지 않습니다.`,
        ),
        line(
          `A run’s game must keep up with real time: one that runs much slower, on a computer that can’t keep up, plays on and won’t rank. Lowering the settings in VIDEO OPTIONS helps. When a run stops ranking by this rule, the pause or the server’s checks of the hero and its items, the game says so at once, and why.`,
          `판의 게임 시간은 실제 시간을 따라가야 합니다. 컴퓨터가 따라가지 못해 훨씬 느리게 돌아가는 판은 계속되지만 순위에 오르지 않습니다. 비디오 설정에서 설정을 낮추면 도움이 됩니다. 이 규칙이나 일시 정지, 영웅과 아이템에 대한 서버 검사로 판이 순위에서 빠지면 게임이 그 즉시 이유와 함께 알려 줍니다.`,
        ),
        line(
          `A run whose connection was lost for over <b>${softLost}</b> minutes in Softcore, or <b>${hardLost}</b> in Hardcore, ends and won’t rank, as does one whose page closed, or one ended by starting the hero on another device.`,
          `연결이 소프트코어에서 <b>${softLost}</b>분, 하드코어에서 <b>${hardLost}</b>분 넘게 끊긴 판은 끝나고 순위에 오르지 않습니다. 페이지가 닫힌 판과, 다른 기기에서 그 영웅으로 시작해 끝난 판도 마찬가지입니다.`,
        ),
        line(
          `The server holds every run to the game’s own rules: the hero’s level, points, skills and modifiers must be ones play gives, and every item one the game made, within its rolls.`,
          `서버는 모든 판에 게임 자체의 규칙을 적용합니다. 영웅의 레벨, 포인트, 기술과 기술 변형은 플레이로 얻을 수 있는 것이어야 하고, 모든 아이템은 게임이 만든 것이며 그 범위 안이어야 합니다.`,
        ),
        line(
          `A new release ends no run under way: the run plays to its end on the build it started on, and is replayed on it.`,
          `새 릴리스가 나와도 진행 중인 판은 끝나지 않습니다. 판은 시작한 빌드로 끝까지 플레이되며, 그 빌드로 다시 재생됩니다.`,
        ),
      ],
    },
    {
      id: 'fair-play',
      title: line('Fair play', '공정한 플레이'),
      rules: [
        line(
          `Play the game as it comes: no changed game, scripts, bots or edited saves (<a href="@legal/">the terms</a>).`,
          `게임을 있는 그대로 플레이하세요. 변경한 게임, 스크립트, 봇, 수정한 저장 데이터는 안 됩니다(<a href="@legal/">이용 약관</a>).`,
        ),
        line(
          `Runs the replay refuses, and runs a moderator takes down, leave the public boards. A moderator can also close an account: it can’t play online, and the game says “${closed.en}”.`,
          `재생에서 거부된 판과 관리자가 내린 판은 공개 순위표에서 빠집니다. 관리자는 계정을 폐쇄할 수도 있으며, 그 계정은 온라인으로 플레이할 수 없고 게임에 “${closed.ko}”가 나옵니다.`,
        ),
        line(
          `A closed account stays closed: deleting it doesn’t free its email address, Google or Discord for a new account. To ask why, write on the <a href="${DISCORD}">Discord</a>.`,
          `폐쇄된 계정은 그대로 남습니다. 계정을 삭제해도 그 이메일 주소, Google, 디스코드로 새 계정을 만들 수 없습니다. 이유는 <a href="${DISCORD}">디스코드</a>에 물어보세요.`,
        ),
        line(`Every moderator’s action can be undone, and each is logged with its reason.`, `관리자의 모든 조치는 되돌릴 수 있으며, 조치마다 이유와 함께 기록됩니다.`),
        line(
          `An account with a restriction sees it under ${account.en}: what it is, since when and why. If it’s a mistake, send an appeal from there, once a week. A person reads every one.`,
          `제한이 있는 계정은 ${account.ko}에서 그 내용과 시작 시점, 이유를 볼 수 있습니다. 잘못된 조치라면 그곳에서 일주일에 한 번 이의 신청을 보내세요. 모든 신청을 사람이 직접 읽습니다.`,
        ),
        line(
          `${playOnline.en}, ${account.en}, ${deleteAccount.en} takes your runs off every board, Softcore’s and Hardcore’s, with your account.`,
          `${playOnline.ko}, ${account.ko}, ${deleteAccount.ko}는 계정과 함께 소프트코어와 하드코어의 모든 순위표에서 내 기록을 지웁니다.`,
        ),
      ],
    },
    {
      id: 'names',
      title: line('Names and finding players', '이름과 플레이어 찾기'),
      rules: [
        line(
          `Your account’s name is the one on the boards, in both modes. You pick it at ${chooseName.en} as you first sign in, and change it in the book’s ${you.en} tab.`,
          `계정의 이름이 두 모드의 순위표에 나옵니다. 처음 로그인할 때 ${chooseName.ko}에서 고르고, 책의 ${you.ko} 탭에서 바꿉니다.`,
        ),
        line(
          `A name follows Diablo II’s rule for a character’s: <b>${NAME_MIN}</b> to <b>${NAME_MAX}</b> letters, Korean too, with at most one - or _ inside and never at either end. A short list of slurs is refused.`,
          `이름은 디아블로 II의 캐릭터 이름 규칙을 따릅니다. <b>${NAME_MIN}</b>~<b>${NAME_MAX}</b>자의 글자이며 한글도 되고, 가운데에 - 또는 _ 하나까지 넣을 수 있고 양 끝에는 넣을 수 없습니다. 일부 비하 표현은 거부됩니다.`,
        ),
        line(`A name is one account’s, in any case: “Dana” and “DANA” are one name.`, `이름은 대소문자와 관계없이 한 계정만 씁니다. “Dana”과 “DANA”은 같은 이름입니다.`),
        line(
          `A name may not insult, show hate or pretend to be someone else. A moderator resets one that does to a generic name, and the game asks you to keep it or choose another.`,
          `이름으로 남을 모욕하거나, 혐오를 드러내거나, 다른 사람인 척해서는 안 됩니다. 그런 이름은 관리자가 일반적인 이름으로 초기화하며, 게임이 그 이름을 쓸지 다른 이름을 고를지 묻습니다.`,
        ),
        line(
          `Find a player by name in the box over the website’s boards, or on the book’s “${find.en}” tab. Type <b>${NAME_MIN}</b> letters or more of any part of the name, in any case. Up to <b>${FIND_MOST}</b> players come, the name itself first, then the names that start with it, then the rest.`,
          `웹사이트 순위표 위의 상자나 책의 “${find.ko}” 탭에서 이름으로 플레이어를 찾습니다. 이름의 어느 부분이든 <b>${NAME_MIN}</b>자 이상 입력하며, 대소문자는 가리지 않습니다. 최대 <b>${FIND_MOST}</b>명이 나오며, 이름이 똑같은 플레이어, 그 글자로 시작하는 이름, 나머지 순서입니다.`,
        ),
        line(
          `A player found opens the player’s runs: on the website the player’s page, in the book the runs newest first, each opening its hero.`,
          `찾은 플레이어를 누르면 그 기록이 열립니다. 웹사이트에서는 플레이어 페이지, 책에서는 최신 순서의 기록이며, 기록마다 그 영웅이 열립니다.`,
        ),
      ],
    },
  ];
}

export const page: WrittenPage = {
  slug: 'leaderboard-rules/',
  group: 'endgame',
  title: line('The boards', '순위표'),
  sub: line(
    'What the online boards rank, how the server checks a run before it ranks, and the rules every run is held to.',
    '온라인 순위표가 매기는 것, 서버가 순위에 올리기 전에 판을 확인하는 방법, 모든 판에 적용되는 규칙.',
  ),
  description:
    'How the D2 Survivors online boards work: the fastest Terror tier clears and the deepest runs of The Siege by class, Softcore and Hardcore apart, each run replayed by the server before it ranks, fair play, moderation and names.',
  covers: [
    'src/game/leaderboardView.ts',
    'src/game/online/lines.ts',
    'src/game/online/boardRecord.ts',
    'src/leaderboard/board.ts',
    'src/leaderboard/name.ts',
    'online/src/boards.ts',
    'online/src/boardRows.ts',
    'online/src/replays.ts',
    'online/src/runLimits.ts',
    'online/src/moderation.ts',
    'online/src/standing.ts',
    'online/src/names.ts',
    'online/src/siegeRows.ts',
    'legal/index.html',
  ],
  checked: '4c87bb0ad',
  sections,
};
