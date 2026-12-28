// The site's own lines (HOR-730), on every page: the header bar and the footer, in English and Korean. chrome.ts writes
// the English into each page's HTML at build time; site.ts swaps in the page's language by each element's data-t.

export type Lang = 'en' | 'ko';

/** The community's Discord server (a permanent invite). */
export const DISCORD_INVITE = 'https://discord.gg/YOUR-INVITE';
/** Tips, which buy nothing in the game. */
export const KOFI = 'https://tips.example/your-name';
/** Where to write to us: the privacy and legal pages' contact. */
export const EMAIL = 'hello@d2survivors.example';

export const SITE_TEXT: Record<Lang, Record<string, string>> = {
  en: {
    navFaq: 'FAQ',
    navWiki: 'Wiki',
    // The leaderboards' page, as the bar and the footer name it (HOR-4051): its address stays leaderboards/.
    navBoards: 'Ladder',
    navDiscord: 'Discord',
    navKofi: 'Support on Ko-fi',
    navPlay: 'Play',
    navMenu: 'Menu',
    // The Ko-fi panel on PLAY (kofiPanel.ts, HOR-7852), in the owner's words.
    kofiFree: 'D2 Survivors is free and has no ads.',
    kofiCost: "I pay for its servers myself, and they aren't cheap.",
    kofiAsk: "If you'd like to chip in, you can tip me on Ko-fi.",
    kofiTip: 'A tip supports me, the developer, and unlocks nothing in the game.',
    kofiGo: 'Support on Ko-fi',
    kofiPlay: 'No thanks, play',
    footBoards: 'Ladder',
    footFaq: 'FAQ',
    footWiki: 'Wiki',
    footSetup: 'Set up your files',
    footPrivacy: 'Privacy',
    footLegal: 'Legal',
    footX: '@your-name on X',
    credits: 'Made by your-name (@your-name on X)',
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
    navKofi: 'Ko-fi로 후원하기',
    navPlay: '플레이',
    navMenu: '메뉴',
    kofiFree: 'D2 Survivors는 무료이며 광고가 없습니다.',
    kofiCost: '서버 비용은 제가 직접 부담하고 있는데, 적지 않은 금액입니다.',
    kofiAsk: '조금이라도 보태고 싶으시다면 Ko-fi로 저를 후원하실 수 있습니다.',
    kofiTip: '후원은 개발자인 저에 대한 응원이며, 게임 내 보상은 없습니다.',
    kofiGo: 'Ko-fi로 후원하기',
    kofiPlay: '괜찮아요, 바로 플레이',
    footBoards: '래더',
    footFaq: '자주 묻는 질문',
    footWiki: '위키',
    footSetup: '내 파일 설정하기',
    footPrivacy: '개인정보 처리방침',
    footLegal: '법적 고지',
    footX: 'X의 @your-name',
    credits: '제작: your-name (X의 @your-name) · 한국어 번역: 커뮤니티',
    legal1: 'D2 Survivors는 비공식 무료 팬 프로젝트입니다. Blizzard Entertainment, Inc.와 제휴 관계가 없으며, 그 보증, 후원 또는 승인을 받지 않았습니다.',
    legal2:
      '무료로 플레이할 수 있으며 광고가 없습니다. Diablo®, Diablo II®, Lord of Destruction® 및 Blizzard Entertainment®는 미국 및/또는 기타 국가에서 Blizzard Entertainment, Inc.의 상표 또는 등록 상표입니다.',
    legal3: '디아블로 II ©2000, 디아블로 II: 파괴의 군주 ©2001, 디아블로 II: 레저렉션 ©2021 Blizzard Entertainment, Inc. 모든 권리 보유.',
  },
};
