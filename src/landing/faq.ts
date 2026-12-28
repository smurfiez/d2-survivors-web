// The site's questions and answers (HOR-730), in English and Korean: the FAQ page (faq/index.html) shows them all and
// the landing a few, both drawn into the HTML at build time by chrome.ts (<!--site:faq-->, <!--site:faq landing-->), so
// there is one copy of each answer. Short answers: a line or two, never a wall of text. An answer may hold a link,
// written as {link:href|text}; href is from the site's root (chrome.ts adds the page's way there) unless it's a URL.

export interface Question {
  id: string;
  en: [question: string, answer: string];
  ko: [question: string, answer: string];
}

/** The landing's few, in its order. */
export const LANDING_QUESTIONS = ['what', 'after', 'need', 'upload'];

export const QUESTIONS: Question[] = [
  {
    id: 'what',
    en: [
      'What is D2 Survivors?',
      "A survivors-like in Diablo II's world. Pick a hero and walk: your skills cast on their own while the hordes come. Seven classes, D2's skills and items, five acts, then Nightmare, Hell and the Terror tiers. The wiki's {link:wiki/getting-started/|Getting started} explains a run.",
    ],
    ko: [
      'D2 Survivors는 무엇인가요?',
      '디아블로 II의 세계에서 펼쳐지는 서바이버라이크입니다. 영웅을 고르고 걸으면 몰려오는 무리 속에서 기술이 저절로 시전됩니다. 일곱 직업, 디아블로 II의 기술과 아이템, 다섯 막, 그리고 악몽, 지옥, 공포 영역 단계. 한 판의 진행은 위키의 {link:wiki/getting-started/|시작하기}에 있습니다.',
    ],
  },
  {
    id: 'free',
    en: ['Is it free?', 'Yes. No ads, no purchases, nothing locked.'],
    ko: ['무료인가요?', '네. 광고도, 결제도, 잠긴 콘텐츠도 없습니다.'],
  },
  {
    id: 'need',
    en: [
      'Do I need Diablo II? Which versions work?',
      'Yes, your own copy: classic Diablo II with Lord of Destruction (patch 1.14), or Diablo II: Resurrected. The game reads its art and sound from your install.',
    ],
    ko: [
      '디아블로 II가 필요한가요? 어떤 버전이 되나요?',
      '네, 직접 가진 게임이 필요합니다. 디아블로 II와 파괴의 군주(1.14 패치) 또는 디아블로 II: 레저렉션. 그래픽과 사운드를 설치된 게임에서 읽어 옵니다.',
    ],
  },
  {
    id: 'official',
    en: ['Is it official?', "No. It's an unofficial fan project, not affiliated with Blizzard Entertainment."],
    ko: ['공식 게임인가요?', '아니요. 비공식 팬 프로젝트이며 Blizzard Entertainment와 관련이 없습니다.'],
  },
  {
    id: 'upload',
    en: [
      'Does it upload my game files?',
      "No. They're read on your computer and stay there, in your browser's storage or the app's folder. Nothing is sent.",
    ],
    ko: [
      '내 게임 파일이 업로드되나요?',
      '아니요. 파일은 내 컴퓨터에서 읽히고 브라우저 저장소나 앱 폴더에 그대로 남습니다. 어디에도 전송되지 않습니다.',
    ],
  },
  {
    id: 'between',
    en: [
      'What carries over from run to run?',
      "Your gear, your gold and your camp. Charsi sells gear and upgrades for your gold, Kashya hires mercenaries and Deckard Cain rewards quests. Once your hero has killed Baal, you keep your level too. More in the wiki's {link:wiki/camp/|The camp}.",
    ],
    ko: [
      '판이 끝나도 무엇이 남나요?',
      '장비, 골드, 야영지가 남습니다. 찰시는 골드로 장비와 업그레이드를 팔고, 카샤는 용병을 고용하며, 데커드 케인은 퀘스트 보상을 줍니다. 영웅이 바알을 처치한 뒤에는 레벨도 판에서 판으로 이어집니다. 자세한 내용은 위키의 {link:wiki/camp/|야영지}에 있습니다.',
    ],
  },
  {
    id: 'after',
    en: [
      'What comes after Hell?',
      "The Terror tiers. Killing Baal on Hell opens tier 1 for that class. Each tier is one act against a time limit, harder than the last, and a clear opens the next. The wiki has {link:wiki/terror/|every tier's rules}.",
    ],
    ko: [
      '지옥 다음에는 무엇이 있나요?',
      '공포 영역 단계입니다. 지옥에서 바알을 처치하면 그 직업의 1단계가 열립니다. 단계마다 제한 시간 안에 막 하나를 깨야 하며, 단계가 오를수록 어려워지고, 클리어하면 다음 단계가 열립니다. {link:wiki/terror/|공포 영역 단계}의 규칙은 위키에 있습니다.',
    ],
  },
  {
    id: 'hardcore',
    en: [
      'Is there Hardcore?',
      "Yes. A Hardcore hero has one life, and a death is for good. Hardcore is a save of its own, and online it has boards of its own. The Dark Wanderer by the camp's bonfire switches between it and Softcore. More in the wiki's {link:wiki/hardcore/|Hardcore}.",
    ],
    ko: [
      '하드코어가 있나요?',
      '네. 하드코어 영웅은 목숨이 하나이며, 죽으면 되살릴 수 없습니다. 하드코어는 저장 데이터가 따로 있고, 온라인에서는 순위표도 따로 있습니다. 야영지 모닥불 곁의 어둠의 방랑자가 소프트코어와 하드코어를 오갑니다. 자세한 내용은 위키의 {link:wiki/hardcore/|하드코어}에 있습니다.',
    ],
  },
  {
    id: 'online',
    en: [
      'What is online play?',
      'PLAY ONLINE on the main menu. Your online heroes are kept on the server, so you can play them in any browser or the desktop app once you sign in, and only they rank on the boards. It is free, and offline play stays as it is. Online play closes on December 31, 2026, and online saves can be copied to offline play until January 31, 2027: PLAY ONLINE, ACCOUNT, COPY TO OFFLINE.',
    ],
    ko: [
      '온라인 플레이는 무엇인가요?',
      '메인 메뉴의 온라인 플레이입니다. 온라인 영웅은 서버에 보관되므로 로그인하면 어느 브라우저나 데스크톱 앱에서든 플레이할 수 있고, 온라인 영웅만 순위표에 오릅니다. 무료이며, 오프라인 플레이는 그대로입니다. 온라인 플레이는 2026년 12월 31일에 종료되며, 온라인 저장 데이터는 2027년 1월 31일까지 온라인 플레이, 계정, 오프라인으로 복사에서 오프라인으로 복사할 수 있습니다.',
    ],
  },
  {
    id: 'sign-in',
    en: [
      'How do I sign in, and who can?',
      'With Google, with Discord, or with a 6-digit code sent to your email address. There is no password. Online accounts are for players 16 and over. Offline play is open to all.',
    ],
    ko: [
      '어떻게 로그인하고, 누가 할 수 있나요?',
      'Google, 디스코드, 또는 이메일 주소로 받은 6자리 코드로 로그인합니다. 비밀번호는 없습니다. 온라인 계정은 16세 이상만 만들 수 있으며, 오프라인 플레이는 누구나 할 수 있습니다.',
    ],
  },
  {
    id: 'offline-heroes',
    en: [
      'Do my offline heroes come online?',
      "No. Online heroes start from nothing, and your offline heroes stay on this device as they are. Only Tyrael's Wings and the golden glow carry over, once, as your account first signs in, from a save on that device the game doesn't mark edited and no other account has claimed.",
    ],
    ko: [
      '오프라인 영웅을 온라인으로 가져갈 수 있나요?',
      '아니요. 온라인 영웅은 처음부터 시작하며, 오프라인 영웅은 이 기기에 그대로 남습니다. 티리엘의 날개와 황금빛만 계정의 첫 로그인 때 한 번 넘어옵니다. 그 기기의 저장 데이터가 수정된 것으로 표시되지 않았고 다른 계정이 가져가지 않았을 때입니다.',
    ],
  },
  {
    id: 'boards',
    en: [
      'Are there boards?',
      "Yes, in online play. Each Terror tier has a board of its fastest clears, class by class, with Softcore and Hardcore apart, and Hardcore also ranks its heroes by level. Only runs played online rank, once the server has replayed them. Offline play has no boards. See the {link:leaderboards/|boards} and their {link:wiki/leaderboard-rules/|rules}.",
    ],
    ko: [
      '순위표가 있나요?',
      '네, 온라인 플레이에 있습니다. 공포 영역 단계마다 가장 빠른 클리어를 직업별로 매기는 순위표가 있고, 소프트코어와 하드코어가 따로 있으며, 하드코어는 영웅을 레벨순으로도 매깁니다. 온라인에서 플레이한 판만, 서버가 다시 재생해 확인한 뒤에 순위에 오릅니다. 오프라인 플레이에는 순위표가 없습니다. {link:leaderboards/|순위표}와 {link:wiki/leaderboard-rules/|규칙}을 보세요.',
    ],
  },
  {
    id: 'being-checked',
    en: [
      'What does “Pending” mean?',
      "Before a run ranks on a board, the server replays it to prove it was played as sent. The boards show proven clears alone; until then your clear shows only on the book's You tab, as “Pending”. On Hardcore's By level tab, a hero's level counts the runs replayed so far.",
    ],
    ko: [
      '“대기 중”은 무슨 뜻인가요?',
      '판이 순위표에 오르기 전에 서버가 그 판을 다시 재생해, 보낸 그대로 플레이되었는지 확인합니다. 순위표에는 확인된 클리어만 나오며, 그동안 내 클리어는 책의 “나” 탭에만 “대기 중”으로 나옵니다. 하드코어의 레벨순 탭에서는 지금까지 확인된 판까지만 영웅의 레벨에 반영됩니다.',
    ],
  },
  {
    id: 'hardcore-online',
    en: [
      'What if my connection drops in Hardcore?',
      "A lost connection never kills. If it's back before the banner's countdown ends, the run goes on. If not, the run ends and won't rank, and the hero waits while the server checks the last seconds that device played, sent the next time the game opens online there. The hero dies only if they hold a death. If they never come, LAY TO REST buries the hero after 24 hours, as a death. More in the wiki's {link:wiki/hardcore/#online|Hardcore}.",
    ],
    ko: [
      '하드코어에서 연결이 끊기면 어떻게 되나요?',
      '연결이 끊겨도 영웅은 죽지 않습니다. 배너의 카운트다운이 끝나기 전에 다시 연결되면 판이 이어집니다. 그러지 못하면 판이 끝나고 순위에 오르지 않으며, 영웅은 서버가 그 기기에서 플레이한 마지막 몇 초를 확인하는 동안 기다립니다. 그 몇 초는 그 기기에서 다음에 온라인으로 게임을 열 때 보내집니다. 그 안에 죽음이 있을 때만 영웅이 죽습니다. 끝내 오지 않으면 24시간 뒤 안식에 들게 하기로 영웅을 죽음으로 묻을 수 있습니다. 자세한 내용은 위키의 {link:wiki/hardcore/#online|하드코어}에 있습니다.',
    ],
  },
  {
    id: 'cheating',
    en: [
      'What happens to cheaters?',
      'Online runs are checked on the server, and a run is replayed before it ranks. A changed game, scripts, bots or edited saves break the {link:legal/|terms}. Refused runs leave the public boards, and moderators can close the account. A closed account\'s email address, Google or Discord can\'t make a new one.',
    ],
    ko: [
      '부정행위를 하면 어떻게 되나요?',
      '온라인 판은 서버에서 검사하며, 순위에 오르기 전에 다시 재생합니다. 변경한 게임, 스크립트, 봇, 수정한 저장 데이터는 {link:legal/|이용 약관} 위반입니다. 거부된 판은 공개 순위표에서 빠지고, 관리자가 계정을 폐쇄할 수 있습니다. 폐쇄된 계정의 이메일 주소, Google, 디스코드로는 새 계정을 만들 수 없습니다.',
    ],
  },
  {
    id: 'queue',
    en: [
      'Why am I waiting in line?',
      "Online play takes a set number of players at once. While it's full, WAITING IN LINE shows your place, and you go in on your own as a place frees: keep that screen open. Offline play is open meanwhile.",
    ],
    ko: [
      '왜 대기열에서 기다리나요?',
      '온라인 플레이는 동시에 받을 수 있는 플레이어 수가 정해져 있습니다. 가득 차면 대기 중 화면에 내 대기 순서가 나오고, 자리가 나면 저절로 들어갑니다. 그 화면을 열어 두세요. 그동안에도 오프라인 플레이는 할 수 있습니다.',
    ],
  },
  {
    id: 'delete-account',
    en: [
      'How do I delete my online account?',
      "In the game: PLAY ONLINE, sign in, then ACCOUNT → DELETE ACCOUNT. Your online heroes, their gear, the stash and your runs on the boards, Softcore's and Hardcore's, are deleted for good. Signing in again makes a new account. The {link:privacy/|privacy page} says what is kept.",
    ],
    ko: [
      '온라인 계정은 어떻게 삭제하나요?',
      '게임에서 온라인 플레이로 로그인한 뒤 계정 → 계정 삭제를 누르세요. 소프트코어와 하드코어의 온라인 영웅, 장비, 보관함과 순위표의 기록이 영구히 삭제됩니다. 다시 로그인하면 새 계정이 만들어집니다. 남는 것은 {link:privacy/|개인정보 처리방침}에 있습니다.',
    ],
  },
  {
    // The owner's support policy for a lost sign-in (HOR-7588, 10 Nov): no recovery. The server keeps no address, only
    // its HMAC (online.md, What it keeps), so it can't tell who owns an account.
    id: 'lost-sign-in',
    en: [
      'I lost my email, Google or Discord. Can I get my account back?',
      'No. The server keeps no email address, so it can\'t tell who owns an account. Google, Discord and email codes open the same account when they share its email address, so keep access to that address.',
    ],
    ko: [
      '이메일, Google, 디스코드를 잃어버렸습니다. 계정을 되찾을 수 있나요?',
      '아니요. 서버는 이메일 주소를 보관하지 않으므로 계정의 주인을 알 수 없습니다. Google, 디스코드, 이메일 코드는 같은 이메일 주소를 쓰면 모두 같은 계정을 엽니다. 그 주소를 계속 쓸 수 있게 해 두세요.',
    ],
  },
  {
    // The owner's support policy for a lost online save (HOR-7588, 10 Nov), as the legal page's Online accounts says
    // it: a server fault's loss restored from a backup up to 30 days old, when we can; play's losses never.
    id: 'lost-hero',
    en: [
      'My online hero or items are gone. Can they come back?',
      'If a server fault lost them, we restore them from a backup, up to 30 days old, when we can: tell us on {link:https://discord.gg/YOUR-INVITE|Discord}. What play takes, as a Hardcore death, is not restored.',
    ],
    ko: [
      '온라인 영웅이나 아이템이 사라졌습니다. 되찾을 수 있나요?',
      '서버 장애로 잃었다면 가능할 때 최대 30일 전까지의 백업에서 되살립니다. {link:https://discord.gg/YOUR-INVITE|디스코드}로 알려 주세요. 하드코어의 죽음처럼 플레이로 잃은 것은 되살리지 않습니다.',
    ],
  },
  {
    id: 'wiki',
    en: [
      'Where can I read how something works?',
      "In the {link:wiki/|wiki}: every class's skills level by level, items, uniques and set items, mercenaries, Deckard Cain's quests, the Terror tiers and Hardcore.",
    ],
    ko: [
      '게임이 어떻게 돌아가는지 어디서 볼 수 있나요?',
      '{link:wiki/|위키}에 있습니다. 직업마다 레벨별 기술, 아이템, 고유 아이템과 세트 아이템, 용병, 데커드 케인의 퀘스트, 공포 영역 단계, 하드코어까지 다룹니다.',
    ],
  },
  {
    id: 'app',
    en: [
      "Browser or desktop app: what's the difference?",
      'The same game. The browser needs nothing installed: point it at your Diablo II once and play. The app runs in its own window, offline, and keeps itself up to date.',
    ],
    ko: [
      '브라우저와 데스크톱 앱은 무엇이 다른가요?',
      '같은 게임입니다. 브라우저는 설치할 것이 없습니다. 디아블로 II 폴더를 한 번 지정하면 바로 플레이합니다. 앱은 자체 창에서 오프라인으로 실행되며 스스로 업데이트됩니다.',
    ],
  },
  {
    id: 'saves',
    en: [
      'Where are my saves, and can I move them?',
      "Offline saves are in the browser you play in, or on disk in the desktop app. PLAY OFFLINE → SAVES exports your Softcore save as a code or a file and imports it in another browser or the app, and START OVER is there too. Hardcore saves can't be moved. Online heroes are on the server. More in the wiki's {link:wiki/saves/|Saves}.",
    ],
    ko: [
      '저장 데이터는 어디에 있고, 옮길 수 있나요?',
      '오프라인 저장 데이터는 플레이하는 브라우저 안에, 데스크톱 앱이면 디스크에 있습니다. 오프라인 플레이 → 저장 데이터에서 소프트코어 저장 데이터를 코드나 파일로 내보내고 다른 브라우저나 앱에서 가져올 수 있으며, 다시 시작도 여기에 있습니다. 하드코어 저장 데이터는 옮길 수 없습니다. 온라인 영웅은 서버에 있습니다. 자세한 내용은 위키의 {link:wiki/saves/|저장 데이터}에 있습니다.',
    ],
  },
  {
    id: 'report',
    en: [
      'How do I report a bug or suggest an idea?',
      'In the game: Esc → REPORT. Or on {link:https://discord.gg/YOUR-INVITE|Discord}, in #bug-reports and #ideas-and-wishlist.',
    ],
    ko: [
      '버그 제보나 아이디어는 어떻게 보내나요?',
      '게임에서 Esc → 제보. 또는 {link:https://discord.gg/YOUR-INVITE|디스코드}의 #bug-reports, #ideas-and-wishlist 채널에 남겨 주세요.',
    ],
  },
  {
    id: 'kofi',
    en: ['What does a Ko-fi tip get me?', "Nothing in the game: it supports the developer's time. No game content is ever sold."],
    ko: ['Ko-fi로 후원하면 무엇을 받나요?', '게임 안에서는 아무것도 없습니다. 개발자의 시간을 응원하는 것입니다. 게임 콘텐츠는 절대 판매하지 않습니다.'],
  },
  {
    id: 'platforms',
    en: [
      'Mac, Windows, Linux?',
      'Desktop apps for Mac (Apple silicon), Windows and Linux (a beta: an x64 AppImage, which runs on the Steam Deck too), and the browser version in any desktop browser.',
    ],
    ko: [
      'Mac, Windows, Linux에서 되나요?',
      'Mac(Apple 실리콘), Windows, Linux(베타, 스팀 덱에서도 실행되는 x64 AppImage)용 데스크톱 앱이 있고, 브라우저판은 데스크톱 브라우저라면 어디서나 됩니다.',
    ],
  },
  {
    // HOR-849: Chromium's default WebGL backend on Windows (ANGLE on Direct3D 11) can hold on to memory over a long
    // session; D3D11on12 doesn't. The desktop app picks it itself (desktop/angle.ts); a web page can't.
    id: 'slowdown',
    en: [
      'Why does it get slower the longer I play in Chrome or Edge on Windows?',
      "On some Windows PCs the browser's default graphics backend (Direct3D 11) keeps memory the longer you play. Open chrome://flags/#use-angle (edge://flags/#use-angle in Edge), set it to D3D11on12 and relaunch the browser. The desktop app already does this.",
    ],
    ko: [
      'Windows의 Chrome이나 Edge에서 오래 할수록 왜 느려지나요?',
      '일부 Windows PC에서는 브라우저의 기본 그래픽 백엔드(Direct3D 11)가 플레이할수록 메모리를 계속 붙잡아 둡니다. chrome://flags/#use-angle(Edge는 edge://flags/#use-angle)을 열어 D3D11on12로 바꾸고 브라우저를 다시 시작하세요. 데스크톱 앱은 이미 이렇게 동작합니다.',
    ],
  },
  {
    id: 'korean',
    en: ['Is it in Korean?', 'Yes: the whole game and this site. Pick 한국어 at the top of the page.'],
    ko: ['한국어를 지원하나요?', '네. 게임 전체와 이 사이트 모두 한국어로 즐길 수 있습니다.'],
  },
];
