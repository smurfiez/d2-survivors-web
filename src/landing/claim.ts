// The claim page as a Vite entry: the shared slate chrome, colours and language switch; the claim flow itself is
// /shim/claim.js (injected as an external script by vite.config.ts).
import { startSite } from './site.ts';
import './site.css';
import './claim.css';

startSite({
  onApply: (lang) => {
    const title = document.body.dataset[lang === 'ko' ? 'titleKo' : 'titleEn'];
    if (title) document.title = title;
  },
});
