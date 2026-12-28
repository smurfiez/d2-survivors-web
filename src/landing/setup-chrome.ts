// The setup page (play/setup.html) as a page of the site (HOR-730): the header bar and the footer, in the page's
// language. setup.ts draws the setup's own text and can't redraw it in another, so EN / 한국어 reloads the page into it.
import { startSite } from './site.ts';
import './site.css';

startSite({ reload: true });
