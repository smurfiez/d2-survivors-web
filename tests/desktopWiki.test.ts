// The wiki in the desktop app (HOR-8613): which links stay in the wiki's window, which go to the browser, and where the
// main menu's WIKI points from the website, the preview and the app.
import { describe, expect, it } from 'vitest';
import { WIKI_HOME, wikiRoute } from '../desktop/wiki.ts';
import { wikiUrl } from '../src/game/betaNote.ts';

describe('wikiRoute', () => {
  it("keeps the wiki's own pages in its window", () => {
    expect(wikiRoute(WIKI_HOME)).toEqual({ to: 'wiki', url: 'app://game/wiki/' });
    expect(wikiRoute('app://game/wiki/skills/amazon/#magic-arrow')).toEqual({ to: 'wiki', url: 'app://game/wiki/skills/amazon/#magic-arrow' });
  });

  it("sends the site's other pages to the website, never the game's page into the wiki's window", () => {
    expect(wikiRoute('app://game/play/')).toEqual({ to: 'browser', url: 'https://d2survivors.example/play/' });
    expect(wikiRoute('app://game/leaderboards/?board=tier-12')).toEqual({ to: 'browser', url: 'https://d2survivors.example/leaderboards/?board=tier-12' });
    expect(wikiRoute('app://game/?home')).toEqual({ to: 'browser', url: 'https://d2survivors.example/?home' });
    // Not the wiki: a folder that only starts like it.
    expect(wikiRoute('app://game/wikis/')).toEqual({ to: 'browser', url: 'https://d2survivors.example/wikis/' });
  });

  it('sends links out to the browser and refuses anything else', () => {
    expect(wikiRoute('https://discord.gg/YOUR-INVITE')).toEqual({ to: 'browser', url: 'https://discord.gg/YOUR-INVITE' });
    expect(wikiRoute('mailto:someone@example.com')).toEqual({ to: 'browser', url: 'mailto:someone@example.com' });
    expect(wikiRoute('app://setup/index.html')).toEqual({ to: 'none' });
    expect(wikiRoute('file:///etc/passwd')).toEqual({ to: 'none' });
    expect(wikiRoute('javascript:alert(1)')).toEqual({ to: 'none' });
    expect(wikiRoute('not a url')).toEqual({ to: 'none' });
  });
});

describe('wikiUrl', () => {
  it("is the wiki beside the game's page", () => {
    expect(wikiUrl('https://d2survivors.example/play/')).toBe('https://d2survivors.example/wiki/');
    expect(wikiUrl('https://d2survivors.example/play/index.html?x=1')).toBe('https://d2survivors.example/wiki/');
    expect(wikiUrl('https://d2survivors.example/next/play/')).toBe('https://d2survivors.example/next/wiki/');
    expect(wikiUrl('app://game/play/index.html')).toBe('app://game/wiki/');
    expect(wikiRoute(wikiUrl('app://game/play/index.html')).to).toBe('wiki');
  });
});
