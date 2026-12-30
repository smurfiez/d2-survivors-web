// The plain website's language (HOR-8691): English or Korean, kept in the game's own key (d2s:lang, as
// src/landing/site.ts), so a player's choice carries over. Text in both languages sits in the page (data-in); this only
// sets the page's language and the buttons. `onApply` runs after each change, for text a script writes.
import { installNoContextMenu } from '../noContextMenu.ts';
import { markOrigin } from '../provenance.ts';

export type Lang = 'en' | 'ko';

const KEY = 'd2s:lang';

function saved(): Lang {
  try {
    const kept = localStorage.getItem(KEY);
    if (kept === 'en' || kept === 'ko') return kept;
  } catch {
    // No storage: the browser's.
  }
  return (navigator.languages ?? [navigator.language]).some((l) => /^ko\b/i.test(l)) ? 'ko' : 'en';
}

export function startLang(onApply?: (lang: Lang) => void): { lang: () => Lang } {
  // Every plain-site page starts here: the browser's menu shut, then the original's record (HOR-9404, src/provenance.ts).
  installNoContextMenu();
  markOrigin();
  let lang = saved();
  const apply = () => {
    document.documentElement.lang = lang;
    const title = document.body.dataset[lang === 'ko' ? 'titleKo' : 'titleEn'];
    if (title) document.title = title;
    for (const button of document.querySelectorAll<HTMLButtonElement>('.lang button')) button.setAttribute('aria-pressed', String(button.dataset.lang === lang));
    onApply?.(lang);
  };
  for (const button of document.querySelectorAll<HTMLButtonElement>('.lang button')) {
    button.addEventListener('click', () => {
      const next = button.dataset.lang as Lang;
      if (next === lang) return;
      lang = next;
      try {
        localStorage.setItem(KEY, next);
      } catch {
        // This page only.
      }
      apply();
    });
  }
  apply();
  return { lang: () => lang };
}
