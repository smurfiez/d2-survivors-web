// Blizzard's notices (HOR-1315) wherever the project names its games: the game's trademark screen (the title), Blizzard's
// copyright line under the notice and clear of the prompt and the corner; the desktop app's setup screen, word for word;
// the site's footer; the legal page, each game's notice in full; the download page, LEGAL.md and the README. Each in
// Korean where players read it.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test, vi } from 'vitest';
import { NOTICE } from '../desktop/setup/d2look.ts';
import { COPYRIGHT, FOOTER, titleScreen, type Context } from '../src/game/frontend/screens.ts';
import type { View } from '../src/game/frontend/surface.ts';
import ko from '../src/game/lang/ko.json';
import { Translator } from '../src/game/lang/translate.ts';
import { OFFICIAL_LINE } from '../src/game/official.ts';
import { siteChrome } from '../src/landing/chrome.ts';
import { SITE_TEXT } from '../src/landing/siteText.ts';

const flags = vi.hoisted(() => ({ elsewhere: false }));
// The title's SURVIVORS draws through the DOM, and the desktop app's updater reads its bridge off window, neither of
// which a test has; another site's line comes on with the flag.
vi.mock('../src/game/frontend/subtitle.ts', () => ({ drawSubtitle: () => {} }));
vi.mock('../src/game/frontend/updates.ts', () => ({ updates: { ready: null, available: false, restart: () => {} } }));
vi.mock('../src/game/official.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/game/official.ts')>()),
  playingElsewhere: () => flags.elsewhere,
}));

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (path: string) => readFileSync(join(root, path), 'utf8');

/** Blizzard's Copyright Notices page's, for Diablo II and Lord of Destruction; Diablo II: Resurrected's in their form. */
const BLIZZARD = {
  'Diablo II': '©2000 Blizzard Entertainment, Inc. All rights reserved. Diablo and Blizzard Entertainment are trademarks or registered trademarks of Blizzard Entertainment, Inc. in the U.S. and/or other countries.',
  'Diablo II: Lord of Destruction':
    '©2001 Blizzard Entertainment, Inc. All rights reserved. Diablo, Lord of Destruction and Blizzard Entertainment are trademarks or registered trademarks of Blizzard Entertainment, Inc. in the U.S. and/or other countries.',
  'Diablo II: Resurrected': '©2021 Blizzard Entertainment, Inc. All rights reserved. Diablo and Blizzard Entertainment are trademarks or registered trademarks of Blizzard Entertainment, Inc. in the U.S. and/or other countries.',
};
const TRADEMARKS = 'Diablo®, Diablo II®, Lord of Destruction® and Blizzard Entertainment® are trademarks or registered trademarks of Blizzard Entertainment, Inc. in the U.S. and/or other countries.';
const translator = new Translator([ko as Record<string, string>]);

/** font16 as the test measures it: 8 px a letter (as near as its widths average), wrapped at words, 20 px a line. */
function measure(text: string, maxWidth = Infinity) {
  const lines: string[] = [];
  for (const paragraph of text.split('\n')) {
    let line = '';
    for (const word of paragraph.split(' ')) {
      const next = line ? `${line} ${word}` : word;
      if (line && next.length * 8 > maxWidth) {
        lines.push(line);
        line = word;
      } else line = next;
    }
    lines.push(line);
  }
  return { width: Math.max(...lines.map((line) => line.length * 8)), height: lines.length * 20 - 4 };
}

interface Drawn {
  text: string;
  y: number;
  width: number;
  height: number;
}

/** The trademark screen drawn once its prompt shows, in `view`: where each text went. */
function trademarkScreen(view: View) {
  const drawn: Drawn[] = [];
  const printed = (_g: unknown, text: string, _x: number, y: number) => void drawn.push({ text, y, width: text.length * 8, height: 16 });
  const surface = {
    view,
    ui: { fonts: {} },
    color: (name: string) => name,
    text: (text: string, style: { maxWidth?: number }) => ({ text, ...measure(text, style.maxWidth) }),
    picture: () => {},
    anim: () => {},
    print: printed,
    printFit: printed,
  };
  const g = {
    drawImage: (image: { text: string; width: number; height: number }, _x: number, y: number) => void drawn.push({ text: image.text, y, width: image.width, height: image.height }),
    fillRect: () => {},
    save: () => {},
    restore: () => {},
    translate: () => {},
    scale: () => {},
  };
  const logo = { x: 150, y: 30, layers: [{ originX: 0, originY: 0, width: 500, fps: 10, frames: 1, blend: 'normal', file: 'logo.png' }] };
  const screen = titleScreen({ surface, manifest: { title: 'title.png', logo }, nav: { menu: () => {} } } as unknown as Context);
  screen.draw(g as unknown as CanvasRenderingContext2D, 2);
  const find = (text: string) => {
    const found = drawn.find((d) => d.text === text);
    expect(found, text).toBeDefined();
    return found!;
  };
  return { find, drawn };
}

const LANDSCAPE: View = { portrait: false, x: 0, y: 0, width: 800, height: 600, scale: 1, top: 0, bottom: 600 };

describe("the game's trademark screen", () => {
  test("Blizzard's copyright for the three games in one line, beside the unofficial notice and its trademark", () => {
    expect(COPYRIGHT).toBe('©2000, 2001, 2021 Blizzard Entertainment, Inc. All rights reserved.');
    expect(FOOTER).toBe('Unofficial fan project, not affiliated with Blizzard Entertainment. Diablo II® is a trademark of Blizzard Entertainment, Inc.');
  });

  test.each([false, true])('landscape (another site: %s): the copyright under the notice, above the corner, the prompt above both', (elsewhere) => {
    flags.elsewhere = elsewhere;
    const { find } = trademarkScreen(LANDSCAPE);
    const footer = find(FOOTER);
    const copyright = find(COPYRIGHT);
    const prompt = find('Click or press any key');
    // The notice's two lines at 700 px, the copyright's one, a line apart.
    expect([footer.height, copyright.height]).toEqual([36, 16]);
    expect(copyright.y).toBe(footer.y + footer.height + 4);
    // Above the desktop app's update line in the corner (y 586), where the two-line notice always ended.
    expect(copyright.y + copyright.height).toBeLessThanOrEqual(584);
    expect(prompt.y + prompt.height).toBeLessThanOrEqual(footer.y - 8);
    if (elsewhere) {
      const official = find(OFFICIAL_LINE);
      expect(official.y).toBe(copyright.y + copyright.height + 3);
      expect(official.y + official.height).toBeLessThanOrEqual(600 - 6);
    }
    flags.elsewhere = false;
  });

  test('the main menu and the pause card keep the notice alone', () => {
    const source = read('src/game/frontend/screens.ts');
    expect(source.match(/printFooter\(surface, g, true\)/g)).toHaveLength(1);
    expect(source.match(/wrapped\(surface, v, COPYRIGHT/g)).toHaveLength(1);
  });

  test('each line reads in Korean', () => {
    expect(translator.translate(COPYRIGHT)).toBe('©2000, 2001, 2021 Blizzard Entertainment, Inc. 모든 권리 보유.');
    expect(translator.translate(FOOTER)).toMatch(/Blizzard Entertainment, Inc\.의 상표입니다\.$/);
  });
});

describe("the desktop app's setup screen", () => {
  test("says the game's notice and copyright, word for word, in its HTML and in D2's look", () => {
    const legal = /<p class="legal">([\s\S]*?)<\/p>/.exec(read('desktop/setup/index.html'))![1];
    expect(legal.split('<br />')).toEqual([FOOTER, COPYRIGHT]);
    expect(NOTICE).toBe(`${FOOTER}\n${COPYRIGHT}`);
  });

  test('its two lines read in Korean, each as the game has it', () => {
    expect(translator.translate(NOTICE)).toBe(`${translator.translate(FOOTER)}\n${translator.translate(COPYRIGHT)}`);
  });
});

describe("the site's footer", () => {
  test("the unofficial notice, the trademarks and each game's copyright, in English and Korean", () => {
    const { en, ko: korean } = SITE_TEXT;
    expect(en.legal1).toContain('It is not affiliated with, endorsed, sponsored or approved by Blizzard Entertainment, Inc.');
    expect(en.legal2).toContain(TRADEMARKS);
    expect(en.legal3).toBe('Diablo II ©2000, Diablo II: Lord of Destruction ©2001 and Diablo II: Resurrected ©2021 Blizzard Entertainment, Inc. All rights reserved.');
    expect(korean.legal2).toContain('Diablo®, Diablo II®, Lord of Destruction® 및 Blizzard Entertainment®는 미국 및/또는 기타 국가에서 Blizzard Entertainment, Inc.의 상표 또는 등록 상표입니다.');
    expect(korean.legal3).toBe('디아블로 II ©2000, 디아블로 II: 파괴의 군주 ©2001, 디아블로 II: 레저렉션 ©2021 Blizzard Entertainment, Inc. 모든 권리 보유.');
  });

  test('every page draws its three lines', () => {
    const plugin = siteChrome(root) as unknown as { transformIndexHtml: { handler: (html: string, context: { filename: string }) => string } };
    const html = plugin.transformIndexHtml.handler('<body><!--site:footer--></body>', { filename: `${root}faq/index.html` });
    for (const key of ['legal1', 'legal2', 'legal3']) expect(html).toContain(`<p class="site-legal" data-t="${key}">${SITE_TEXT.en[key]}</p>`);
  });
});

describe('the legal page', () => {
  const html = read('legal/index.html');
  const half = (lang: string) => new RegExp(`<div data-in="${lang}" lang="${lang}">([\\s\\S]*?)\\n {8}</div>`).exec(html)![1];
  /** What a reader sees: no comments, no tags, spacing collapsed. */
  const text = (source: string) => source.replace(/<!--[\s\S]*?-->/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

  test("each game's notice in full, word for word, the other trademarks' line, and the unofficial notice kept", () => {
    const en = text(half('en'));
    for (const [game, notice] of Object.entries(BLIZZARD)) expect(en).toContain(`${game} ${notice}`);
    expect(en).toContain('All other trademarks are the property of their respective owners.');
    expect(en).toContain('It is not affiliated with, endorsed, sponsored or approved by Blizzard Entertainment, Inc.');
    expect(en).toContain(TRADEMARKS);
  });

  test('the same in Korean, with D2R’s names for the games', () => {
    const korean = text(half('ko'));
    const names: [string, string, string][] = [
      ['디아블로 II', '©2000', 'Diablo 및 Blizzard Entertainment'],
      ['디아블로 II: 파괴의 군주', '©2001', 'Diablo, Lord of Destruction 및 Blizzard Entertainment'],
      ['디아블로 II: 레저렉션', '©2021', 'Diablo 및 Blizzard Entertainment'],
    ];
    for (const [game, year, marks] of names) {
      expect(korean).toContain(`${game} ${year} Blizzard Entertainment, Inc. 모든 권리 보유. ${marks}는 미국 및/또는 기타 국가에서 Blizzard Entertainment, Inc.의 상표 또는 등록 상표입니다.`);
    }
    expect(korean).toContain('기타 모든 상표는 해당 소유자의 자산입니다.');
  });

  test("its takedown section's source names the runbook, and its text doesn't", () => {
    expect(html).toMatch(/<!-- A takedown request is handled by the runbook, docs\/takedown\.md[\s\S]*?-->\s*<h2>Takedown and rights holders<\/h2>/);
    expect(text(html)).not.toContain('takedown.md');
  });
});

describe('the other pages and files that name the games', () => {
  test("the download page: the site footer's three lines, in English and Korean", () => {
    const footer = /<footer>([\s\S]*?)<\/footer>/.exec(read('public/download/index.html'))![1];
    for (const key of ['legal1', 'legal2', 'legal3']) {
      expect(footer).toContain(`<p class="en">${SITE_TEXT.en[key]}</p>`);
      expect(footer).toContain(`<p class="ko">${SITE_TEXT.ko[key]}</p>`);
    }
  });

  test("LEGAL.md: each game's notice in full; the README's banner: the trademarks and the copyright", () => {
    const legal = read('LEGAL.md');
    for (const [game, notice] of Object.entries(BLIZZARD)) expect(legal).toContain(`**${game}** ${notice}`);
    expect(legal).toContain('All other trademarks are the property of their respective owners.');
    const banner = read('README.md').split('\n')[2];
    expect(banner).toContain('Not affiliated with, endorsed, sponsored or approved by Blizzard Entertainment, Inc.');
    expect(banner).toContain(TRADEMARKS);
    expect(banner).toContain(SITE_TEXT.en.legal3);
  });
});
