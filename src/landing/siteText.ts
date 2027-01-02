// The site's own lines (HOR-730), on every page: the header bar and the footer, in English and Korean. chrome.ts writes
// the English into each page's HTML at build time; site.ts swaps in the page's language by each element's data-t.

export type Lang = 'en' | 'ko';

/** The community's Discord server (a permanent invite). */
export const DISCORD_INVITE = 'https://discord.gg/uzMwkYVkZZ';
/** The fork's Reddit community. */
export const REDDIT_URL = 'https://www.reddit.com/r/diablo2survivors/';
/** Legacy name kept for imports from older desktop code and tests: the site's community link is Reddit now. */
export const KOFI = REDDIT_URL;
/** Where to write to us: the privacy and legal pages' contact. */
export const EMAIL = 'hello@d2s.smurfiez.com';

export const SITE_TEXT: Record<Lang, Record<string, string>> = {
  en: {
    navFaq: 'FAQ',
    navWiki: 'Wiki',
    // The leaderboards' page, as the bar and the footer name it (HOR-4051): its address stays leaderboards/.
    navBoards: 'Ladder',
    navDiscord: 'Discord',
    navReddit: 'Reddit',
    navPlay: 'Play',
    navNotes: 'Patch notes',
    navDownload: 'Download',
    navSignIn: 'Sign in',
    navMenu: 'Menu',
    footPlay: 'Play',
    footBoards: 'Ladder',
    footFaq: 'FAQ',
    footWiki: 'Wiki',
    footSetup: 'Set up your files',
    footPrivacy: 'Privacy',
    footLegal: 'Legal',
    footLicense: 'License',
    footX: '@framara on X',
    credits: 'D2 Survivors by framara',
    legal1: 'D2 Survivors is an unofficial, free fan project. It is not affiliated with, endorsed, sponsored or approved by Blizzard Entertainment, Inc.',
    // Blizzard's notices (HOR-1315) as short as their wording allows: the trademarks, then each game's copyright. The
    // legal page has each game's notice in full.
    legal2:
      'Free to play, with no ads. Diablo®, Diablo II®, Lord of Destruction® and Blizzard Entertainment® are trademarks or registered trademarks of Blizzard Entertainment, Inc. in the U.S. and/or other countries.',
    legal3: 'Diablo II ©2000, Diablo II: Lord of Destruction ©2001 and Diablo II: Resurrected ©2021 Blizzard Entertainment, Inc. All rights reserved.',
  },
  ko: {
    navFaq: 'FAQ',
    navWiki: '위키',
    navBoards: '래더',
    navDiscord: '디스코드',
    navReddit: 'Reddit',
    navPlay: '플레이',
    navNotes: '패치 노트',
    navDownload: '다운로드',
    navSignIn: '로그인',
    navMenu: '메뉴',
    footPlay: '플레이',
    footBoards: '래더',
    footFaq: '자주 묻는 질문',
    footWiki: '위키',
    footSetup: '내 파일 설정하기',
    footPrivacy: '개인정보 처리방침',
    footLegal: '법적 고지',
    footLicense: '라이선스',
    footX: 'X의 @framara',
    credits: 'D2 Survivors 제작: framara',
    legal1: 'D2 Survivors는 비공식 무료 팬 프로젝트입니다. Blizzard Entertainment, Inc.와 제휴 관계가 없으며, 그 보증, 후원 또는 승인을 받지 않았습니다.',
    legal2:
      '무료로 플레이할 수 있으며 광고가 없습니다. Diablo®, Diablo II®, Lord of Destruction® 및 Blizzard Entertainment®는 미국 및/또는 기타 국가에서 Blizzard Entertainment, Inc.의 상표 또는 등록 상표입니다.',
    legal3: '디아블로 II ©2000, 디아블로 II: 파괴의 군주 ©2001, 디아블로 II: 레저렉션 ©2021 Blizzard Entertainment, Inc. 모든 권리 보유.',
  },
};
