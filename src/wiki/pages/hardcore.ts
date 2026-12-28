// The wiki's Hardcore page (HOR-3887): one life a hero, its own save and camp, the graveyard, what a death takes and
// keeps, Hardcore's online boards and By level tab (proven levels alone, HOR-7484), and Hardcore online: a lost
// connection never kills, the hero waits for its last seconds, settled from what the server got if they never come
// (HOR-7588, HOR-9228; docs/reference/online.md). The
// save's own rules (export, private windows, copies) are the Saves page's, linked. Players read "boards", never
// "ladder", "realm" or "Battle.net". Every number comes from the game's or the server's code.
import { GRAVE_COUNT } from '../../game/camp.ts';
import { DIFFICULTIES, type Difficulty } from '../../game/difficulty.ts';
import { HARDCORE_DEATH_LINE } from '../../game/hardcoreDeath.ts';
import { CONNECTION_BACK, LOCKED, TAIL_DIED } from '../../game/online/lines.ts';
import { NOT_IN_HARDCORE } from '../../game/meta.ts';
import { HARDCORE_TEST_PAGE_LINE } from '../../game/modeSwitch.ts';
import { titleFor } from '../../game/titles.ts';
import { INFERNAL_NAME, INFERNAL_UNLOCK, SIEGE_NAME } from '../../game/siege/siege.ts';
import { SETTLE_AFTER_MS } from '../../../online/src/runLimits.ts';
import { both } from '../data.ts';
import type { Line } from '../text.ts';
import type { Section, Table, WrittenPage } from './types.ts';

const line = (en: string, ko: string): Line => ({ en, ko });
/** A game line in both languages: ko.json's Korean, else `fallback`. */
const game = (en: string, fallback: string): Line => ({ en, ko: both(en).ko ?? fallback });
/** A game name: ko.json's Korean, else the English. */
const name = (en: string): Line => ({ en, ko: both(en).ko ?? en });

const DIFF: Record<Difficulty, Line> = { normal: line('Normal', '보통'), nightmare: line('Nightmare', '악몽'), hell: line('Hell', '지옥') };

function sections(): Section[] {
  const charsi = name('Charsi').ko;
  const siege = name(SIEGE_NAME);
  const infernal = name(INFERNAL_NAME);
  const akara = name('Akara').ko;
  const deathLine = game(HARDCORE_DEATH_LINE, '당신의 위대한 용기는 길이 기억될 것입니다.');
  const notSold = game(NOT_IN_HARDCORE, '하드코어에서는 판매하지 않습니다');
  const startOver = name('START OVER');
  const restLine = name('Laid to rest by START OVER');
  const ladder = name('By level');
  const find = name('Find');
  const noClear = game('No clear yet to open', '아직 열어 볼 완료 기록이 없습니다');
  const livingOnly = game('Living only', '살아 있는 영웅만');
  const neverKills = game('A lost connection never kills.', '연결이 끊겨도 영웅은 죽지 않습니다.');
  const back = game(CONNECTION_BACK, '다시 연결되었습니다.');
  const waiting = game(LOCKED.title, '영웅이 기다리는 중');
  const died = game(TAIL_DIED.title, '영웅이 사망했습니다');
  const settleMinutes = SETTLE_AFTER_MS / 60_000;
  // The game's own title translation (lang/index.ts trTitle, ko.json's "title:" entries): ko.json's bare Champion is the monster's.
  const title = (t: string) => both(`title:${t}`).ko ?? t;
  const testPage = game(HARDCORE_TEST_PAGE_LINE, '테스트 페이지에서는 하드코어 게임을 시작할 수 없습니다');

  const titles: Table = {
    head: [line('Baal slain on', '바알 처치 난이도'), line('Softcore title', '소프트코어 칭호'), line('Hardcore title', '하드코어 칭호')],
    rows: DIFFICULTIES.map((d) => {
      const soft = d === 'hell' ? `${titleFor('sorceress', d)} / ${titleFor('barbarian', d)}` : titleFor('sorceress', d);
      const softKo = d === 'hell' ? `${title(titleFor('sorceress', d))} / ${title(titleFor('barbarian', d))}` : title(titleFor('sorceress', d));
      return [DIFF[d], line(soft, softKo), line(titleFor('sorceress', d, true), title(titleFor('sorceress', d, true)))];
    }),
  };

  return [
    {
      id: 'one-life',
      title: line('One life a hero', '영웅마다 목숨 하나'),
      rules: [
        line(
          `In Hardcore a hero has one life, as in Diablo II’s Hardcore: the first time the hero’s life reaches 0, the hero is dead for good.`,
          `하드코어에서 영웅의 목숨은 하나입니다. 디아블로 II의 하드코어처럼 생명력이 처음 0이 되는 순간 영원히 죽습니다.`,
        ),
        line(
          `Charsi sells no Resurrect in Hardcore. Its row says “${notSold.en}”.`,
          `하드코어에서 ${charsi}는 ${name('Resurrect').ko}을 팔지 않습니다. 그 줄에는 “${notSold.ko}”라고 나옵니다.`,
        ),
        line(
          `The death is written before anything shows. Closing the tab or the app during the fall keeps nothing of the hero.`,
          `죽음은 화면에 무엇이 나오기 전에 기록됩니다. 쓰러지는 동안 탭이나 앱을 닫아도 영웅은 남지 않습니다.`,
        ),
        line(
          `The death screen offers only MAIN MENU, and says Diablo II’s “${deathLine.en}” in place of what the death cost.`,
          `사망 화면에는 메인 메뉴만 있으며, 잃은 것 대신 디아블로 II의 “${deathLine.ko}”가 나옵니다.`,
        ),
        line(
          `SAVE AND EXIT, a closed tab or a crash mid-run isn’t a death: the hero lives, and CONTINUE starts the act over (<a href="@wiki/saves/#saving-a-run">Saves</a>).`,
          `판 도중의 저장 후 나가기, 탭 닫기, 오류로 인한 종료는 죽음이 아닙니다. 영웅은 살아 있고, 계속하기는 그 막을 처음부터 다시 시작합니다(<a href="@wiki/saves/#saving-a-run">저장</a>).`,
        ),
        line(
          `In ${siege.en} a death is for good too. Its blue Town Portal at each act boss’s fall, which opens nearest the hero, and the gate falling end the run alive, with everything carried (<a href="@wiki/the-siege/#end">${siege.en}</a>).`,
          `${siege.ko}에서도 죽음은 영원합니다. 막 우두머리가 쓰러질 때마다 영웅에게 가장 가까이 열리는 파란 마을 차원문과 성문 붕괴는 지닌 것을 모두 가진 채 살아서 판을 끝냅니다(<a href="@wiki/the-siege/#end">${siege.ko}</a>).`,
        ),
        line(
          `A Terror tier’s time running out ends the run without killing the hero. It costs what a Softcore death in that tier costs (<a href="@wiki/terror/#climb">Terror tiers</a>).`,
          `공포 영역 단계의 제한 시간이 끝나면 영웅은 죽지 않고 판만 끝납니다. 그 단계에서 소프트코어로 죽었을 때 잃는 만큼 잃습니다(<a href="@wiki/terror/#climb">공포 영역 단계</a>).`,
        ),
      ],
    },
    {
      id: 'save-and-camp',
      title: line('Its own save and camp', '따로 있는 저장 데이터와 야영지'),
      rules: [
        line(
          `Hardcore is a save of its own beside Softcore’s, with its own heroes, gold, stash and upgrades. Nothing crosses between them (<a href="@wiki/saves/#softcore-and-hardcore">Saves</a>).`,
          `하드코어는 소프트코어와 별개의 저장 데이터이며, 영웅, 골드, 보관함, 업그레이드가 따로 있습니다. 둘 사이에는 아무것도 오가지 않습니다(<a href="@wiki/saves/#softcore-and-hardcore">저장</a>).`,
        ),
        line(
          `Softcore’s LOOT FILTER is copied as Hardcore’s save is made.`,
          `하드코어 저장 데이터를 만들 때 소프트코어의 ${name('LOOT FILTER').ko}가 복사됩니다.`,
        ),
        line(
          `No Hardcore run starts on a page with a play-changing setting in its address, or in a browser run by automation. The waypoint says “${testPage.en}”.`,
          `주소에 플레이를 바꾸는 설정이 있는 페이지나 자동화로 움직이는 브라우저에서는 하드코어 판이 시작되지 않습니다. 웨이포인트에 “${testPage.ko}”라고 나옵니다.`,
        ),
        line(
          `The ${name('Dark Wanderer').en} by the camp’s bonfire takes you from one camp to the other. The first time you go to Hardcore he warns you first, and on Safari outside a Home Screen app every time (<a href="@wiki/camp/#dark-wanderer">The camp</a>).`,
          `야영지 모닥불 옆의 ${name('Dark Wanderer').ko}가 한 야영지에서 다른 야영지로 데려갑니다. 처음 하드코어로 갈 때는 먼저 경고하며, 홈 화면 앱이 아닌 사파리에서는 매번 경고합니다(<a href="@wiki/camp/#dark-wanderer">야영지</a>).`,
        ),
        line(
          `Hardcore’s camp is at night, with Tristram’s music. “Hardcore” shows in red under the Rogue Encampment, and the names of the heroes round the bonfire are red (<a href="@wiki/camp/#hardcore">The camp</a>).`,
          `하드코어 야영지는 밤이며 ${name('Tristram').ko} 음악이 나옵니다. ${name('Rogue Encampment').ko} 아래에 빨간색으로 “${name('Hardcore').ko}”가 표시되고, 모닥불 주위 영웅들의 이름은 빨간색입니다(<a href="@wiki/camp/#hardcore">야영지</a>).`,
        ),
        line(
          `A class earns Diablo II’s Hardcore title as Baal falls to it, in place of Softcore’s.`,
          `직업은 바알을 처치할 때 소프트코어 칭호 대신 디아블로 II의 하드코어 칭호를 얻습니다.`,
        ),
        line(
          `Hardcore saves can’t be exported or imported, and Hardcore needs a browser that keeps its save (<a href="@wiki/saves/#softcore-and-hardcore">Saves</a>).`,
          `하드코어 저장 데이터는 내보내거나 가져올 수 없으며, 하드코어를 하려면 저장 데이터를 보존하는 브라우저가 필요합니다(<a href="@wiki/saves/#softcore-and-hardcore">저장</a>).`,
        ),
      ],
      tables: [titles],
    },
    {
      id: 'graveyard',
      title: line('The graveyard', '묘지'),
      rules: [
        line(
          `The newest <b>${GRAVE_COUNT}</b> fallen heroes stand as graves in the graveyard in the camp’s south corner, the newest first. Under the pointer each gives the level and class, where the hero fell, what slew the hero and the day.`,
          `가장 최근에 쓰러진 영웅 <b>${GRAVE_COUNT}</b>명이 야영지 남쪽 구석의 묘지에 최신순으로 무덤으로 서 있습니다. 포인터를 올리면 레벨과 직업, 쓰러진 곳, 처치한 괴물, 날짜가 나옵니다.`,
        ),
        line(`The grave of a hero buried by ${startOver.en} says “${restLine.en}”.`, `${startOver.ko}으로 묻힌 영웅의 무덤에는 “${restLine.ko}”라고 나옵니다.`),
        line(
          `The game keeps the graves outside the save too. A save copied back from before a death can’t raise the dead: the hero is dead again as it loads.`,
          `게임은 무덤을 저장 데이터 밖에도 보관합니다. 죽기 전의 저장 데이터를 되돌려도 영웅은 살아나지 않으며, 불러오는 순간 다시 죽은 상태가 됩니다.`,
        ),
      ],
    },
    {
      id: 'a-death',
      title: line('What a death takes and keeps', '죽으면 잃는 것과 남는 것'),
      rules: [
        line(
          `A Hardcore death takes the hero: level, experience, build, bank and saved run, golden glow and best Terror tier.`,
          `하드코어의 죽음은 영웅을 앗아 갑니다. 레벨, 경험치, 빌드, 보관된 영웅과 저장된 진행, 금빛 광채, 최고 공포 영역 단계가 사라집니다.`,
        ),
        line(
          `It takes everything the hero wears and carries, both weapon sets, and the Charms window. An item held from the stash goes back to it. One held from the hero’s own gear dies with the hero.`,
          `착용하고 지닌 모든 것, 두 무기 세트, 부적 창도 사라집니다. 보관함에서 꺼내 들고 있던 아이템은 보관함으로 돌아갑니다. 자기 장비에서 들고 있던 아이템은 함께 사라집니다.`,
        ),
        line(
          `It takes the hero’s difficulties past Normal, Baal kills and title, Terror tiers, Akara’s free resets and the run’s gold not yet banked.`,
          `보통 이후의 난이도, 바알 처치 기록과 칭호, 공포 영역 단계, ${akara}의 무료 초기화, 아직 보관하지 않은 판의 골드도 사라집니다.`,
        ),
        line(`The mercenary fighting beside the hero loses his gear. He waits for the class’s next hero.`, `함께 싸우던 용병은 장비를 잃고, 직업의 다음 영웅을 기다립니다.`),
        line(
          `The save keeps the banked gold, Charsi’s upgrades and Imbues, every stash tab, the keys and organs (<a href="@wiki/ubers/">The ubers</a>), Deckard Cain’s freedom and quests, the skill modifiers, the hired mercenaries and the LOOT FILTER.`,
          `저장 데이터에는 보관한 골드, ${charsi}의 업그레이드와 마법 부여, 모든 보관함 탭, 열쇠와 장기(<a href="@wiki/ubers/">우버 보스</a>), ${name('Deckard Cain').ko}의 구출과 퀘스트, 기술 변형, 고용한 용병, ${name('LOOT FILTER').ko}가 남습니다.`,
        ),
        line(
          `Cain’s rewards the hero carried unread go back to him, for the class’s next hero.`,
          `지니고만 있고 읽지 않은 케인의 보상은 케인에게 돌아가 직업의 다음 영웅에게 건네집니다.`,
        ),
        line(
          `The class’s ${siege.en} record goes with the hero: ${infernal.en} shut again and its best run gone. Its next hero opens ${siege.en} again by slaying Baal on Hell, and ${infernal.en} by clearing Terror <b>${INFERNAL_UNLOCK}</b>.`,
          `직업의 ${siege.ko} 기록도 영웅과 함께 사라집니다. ${infernal.ko}은 다시 닫히고 최고 기록도 없어집니다. 직업의 다음 영웅은 지옥 난이도에서 바알을 처치해 ${siege.ko}을 다시 열고, 공포 영역 <b>${INFERNAL_UNLOCK}</b>단계를 완료해 ${infernal.ko}을 엽니다.`,
        ),
        line(`The class’s next hero starts at level 1 on Normal.`, `직업의 다음 영웅은 보통에서 레벨 1로 시작합니다.`),
        line(
          `Akara’s start over in Hardcore retires the hero for good, and a new one starts at level 1. Hardcore has no swap back.`,
          `하드코어에서 ${akara}의 처음부터 다시 시작은 영웅을 영원히 은퇴시키고, 새 영웅이 레벨 1에서 시작합니다. 하드코어에는 되돌리는 교체가 없습니다.`,
        ),
        line(
          `${startOver.en} (PLAY OFFLINE, SAVES) in Hardcore buries every living hero first, each as a death, then wipes Hardcore’s save alone.`,
          `하드코어에서 ${startOver.ko}(오프라인 플레이, 저장 데이터)은 먼저 살아 있는 모든 영웅을 죽음처럼 묻은 뒤, 하드코어 저장 데이터만 지웁니다.`,
        ),
      ],
    },
    {
      id: 'leaderboard',
      title: line('Hardcore’s boards', '하드코어 순위표'),
      rules: [
        line(
          `Hardcore’s boards are online play’s, for heroes played online. Offline play has no boards.`,
          `하드코어 순위표는 온라인 플레이의 것이며, 온라인에서 플레이한 영웅만 오릅니다. 오프라인 플레이에는 순위표가 없습니다.`,
        ),
        line(
          `Hardcore has a board of its own for each Terror tier, with Softcore’s rules and checks (<a href="@wiki/leaderboard-rules/">The boards</a>). No Softcore run goes on them, and no Hardcore run on Softcore’s. A clear of Normal, Nightmare or Hell goes on no board, but raises the hero on “${ladder.en}”.`,
          `하드코어는 공포 영역 단계마다 순위표를 따로 가지며, 규칙과 검사는 소프트코어와 같습니다(<a href="@wiki/leaderboard-rules/">순위표</a>). 소프트코어 기록은 여기에 오르지 않고, 하드코어 기록은 소프트코어 순위표에 오르지 않습니다. 보통, 악몽, 지옥 클리어는 어느 순위표에도 오르지 않지만 “${ladder.ko}”에서 영웅을 올립니다.`,
        ),
        line(
          `In Hardcore’s online camp the book on its stand opens on Hardcore’s boards, “Hardcore” in red beside the board’s name, with a tab more, “${ladder.en}”. Its “${find.en}” tab finds Hardcore’s players by name.`,
          `하드코어 온라인 야영지에서 받침대 위의 책은 하드코어 순위표로 열리며, 순위표 이름 옆에 빨간색 “${name('Hardcore').ko}”가 표시되고, “${ladder.ko}” 탭이 하나 더 있습니다. “${find.ko}” 탭에서는 하드코어 플레이어를 이름으로 찾습니다.`,
        ),
        line(
          `“${ladder.en}” lists every online Hardcore hero by level and experience, then by the deepest Terror tier cleared, the living and the dead together.`,
          `“${ladder.ko}” 탭에는 모든 온라인 하드코어 영웅이 레벨과 경험치, 그다음 클리어한 가장 깊은 공포 영역 단계 순으로 나오며, 산 영웅과 죽은 영웅이 함께 있습니다.`,
        ),
        line(
          `A hero’s level there is the one the server has proven: the level and experience as the hero’s latest proven run ended, and level 1 before any.`,
          `그곳의 영웅 레벨은 서버가 확인한 레벨입니다. 확인된 가장 최근 판이 끝났을 때의 레벨과 경험치이며, 확인된 판이 없으면 레벨 1입니다.`,
        ),
        line(
          `The dead are in red, with the day they fell, and where on the row’s hover. “${livingOnly.en}” shows the living alone.`,
          `죽은 영웅은 빨간색이며, 쓰러진 날짜가 나오고, 줄에 포인터를 올리면 쓰러진 곳이 나옵니다. “${livingOnly.ko}”으로 산 영웅만 볼 수 있습니다.`,
        ),
        line(
          `A row opens the hero’s latest Terror tier clear on the character screen, or says “${noClear.en}”. The website’s <a href="@leaderboards/">boards</a> page has a Softcore and Hardcore switch, and its “${ladder.en}” tab too.`,
          `줄을 누르면 가장 최근 공포 영역 단계 클리어가 캐릭터 화면으로 열리며, 없으면 “${noClear.ko}”라고 나옵니다. 웹사이트의 <a href="@leaderboards/">순위표</a> 페이지에도 소프트코어와 하드코어 전환과 “${ladder.ko}” 탭이 있습니다.`,
        ),
      ],
    },
    {
      id: 'online',
      title: line('Hardcore online', '온라인 하드코어'),
      intro: line(
        `Online, a Hardcore hero lives on the server, and its run reaches the server as it plays. A lost connection never kills.`,
        `온라인에서 하드코어 영웅은 서버에 있으며, 판은 플레이하는 동안 서버로 전해집니다. 연결이 끊겨도 영웅은 죽지 않습니다.`,
      ),
      rules: [
        line(
          `As the connection drops a banner counts down to the run’s end, with “${neverKills.en}” under it. Back before it ends, the run goes on: “${back.en}”`,
          `연결이 끊기면 배너가 판이 끝날 때까지 남은 시간을 세며, 그 아래에 “${neverKills.ko}”가 나옵니다. 그 전에 다시 연결되면 판이 이어집니다. “${back.ko}”`,
        ),
        line(
          `Otherwise the run ends and won’t rank. The hero keeps what the server had of the run, and waits, “${waiting.en}”, while the server checks the run’s last seconds. The game keeps them on the device that played them and sends them as soon as it’s online again.`,
          `그러지 못하면 판이 끝나고 순위에 오르지 않습니다. 영웅은 서버가 받은 만큼의 판을 간직하며, 서버가 그 판의 마지막 몇 초를 확인하는 동안 기다립니다(“${waiting.ko}”). 게임은 그 몇 초를 플레이한 기기에 보관했다가, 다시 온라인이 되면 바로 보냅니다.`,
        ),
        line(
          `The server plays those seconds again. If the hero fell in them, the death stands: “${died.en}”. Otherwise the hero plays on.`,
          `서버는 그 몇 초를 다시 플레이합니다. 그 안에 영웅이 쓰러졌다면 죽음이 그대로 남습니다(“${died.ko}”). 그렇지 않으면 영웅은 계속 플레이합니다.`,
        ),
        line(
          `If they haven’t come <b>${settleMinutes}</b> minutes after the run ended (that device out of reach, say), the server settles the run from what it got: the hero plays on from there, on any device, and what it never got counts for nothing. If that device sends them later and the hero fell in them, the death still stands.`,
          `판이 끝나고 <b>${settleMinutes}</b>분이 지나도 오지 않으면(그 기기를 쓸 수 없는 경우 등), 서버는 받은 만큼으로 판을 정리합니다. 영웅은 어느 기기에서든 그 시점부터 계속 플레이하며, 서버가 받지 못한 부분은 반영되지 않습니다. 나중에 그 기기가 그 몇 초를 보냈는데 그 안에 영웅이 쓰러졌다면, 죽음은 그대로 남습니다.`,
        ),
        line(
          `A run whose page closed ends and won’t rank, and its hero is never left waiting. Starting the hero on another device ends the run under way there, and it won’t rank.`,
          `페이지가 닫힌 판은 끝나고 순위에 오르지 않지만, 영웅이 기다리게 되지는 않습니다. 다른 기기에서 그 영웅으로 시작하면 그곳에서 진행 중이던 판이 끝나고 순위에 오르지 않습니다.`,
        ),
      ],
    },
  ];
}

export const page: WrittenPage = {
  slug: 'hardcore/',
  group: 'endgame',
  title: line('Hardcore', '하드코어'),
  sub: line(
    'One life a hero: its save and camp, the graveyard, what a death takes, its online boards, and a lost connection online.',
    '영웅마다 목숨 하나: 저장 데이터와 야영지, 묘지, 죽으면 잃는 것, 온라인 순위표, 온라인에서 연결이 끊길 때.',
  ),
  description: 'D2 Survivors’ Hardcore: one life a hero, its own save and camp, the graveyard, what a death takes and keeps, its online boards and By level tab, and how a lost connection online never kills.',
  covers: [
    'src/game/hardcoreDeath.ts',
    'src/game/hcLife.ts',
    'src/game/graves.ts',
    'src/game/campGraves.ts',
    'src/game/darkWanderer.ts',
    'src/game/saveMode.ts',
    'src/game/meta.ts',
    'src/game/titles.ts',
    'src/game/akaraMenu.ts',
    'src/game/leaderboardView.ts',
    'src/game/online/lines.ts',
    'src/game/Game.ts',
    'src/game/terror.ts',
    'src/game/camp.ts',
    'src/game/campHeroes.ts',
    'src/game/modeSwitch.ts',
    'src/game/fallen.ts',
    'src/game/runSave.ts',
    'online/src/runs.ts',
    'online/src/runLimits.ts',
    'online/src/boardRows.ts',
    'src/game/siege/siege.ts',
    'online/src/replays.ts',
  ],
  checked: '4c87bb0ad',
  sections,
};
