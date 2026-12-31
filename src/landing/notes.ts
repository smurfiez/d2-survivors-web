// Patch notes as a Vite page (HOR-8691): the shared site chrome and language switch; the release list itself is
// rendered into the HTML at build time by the siteNotes plugin (src/landing/notesHtml.ts).
import { startSite } from './site.ts';
import './site.css';

startSite({
  onApply: (lang) => {
    const title = document.body.dataset[lang === 'ko' ? 'titleKo' : 'titleEn'];
    if (title) document.title = title;
  },
});
