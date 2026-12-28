// The site's plain pages (HOR-730): the FAQ (faq/), privacy (privacy/) and legal (legal/). Their text is in the HTML in
// both languages (data-in, site.css shows the page's); this starts the bar and the footer, and names the tab in the
// page's language (the body's data-title-en and data-title-ko).
import { startSite } from './site.ts';
import './site.css';

startSite({
  onApply: (lang) => {
    const title = document.body.dataset[lang === 'ko' ? 'titleKo' : 'titleEn'];
    if (title) document.title = title;
  },
});
