// The plain website (HOR-8691, deploy/site.md): its pages hold nothing but the project's own text, CSS and scripts, the
// wiki's pages come out of render.ts's shell with the site's chrome and no D2 icon or item list, and the audit refuses
// anything that would bring back an image, a font, a sound, the hosted game's files or the browser game.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { withModules } from '../tools/wiki/load.ts';
import { itemWords, wordsOf } from '../tools/site/words.ts';
import { siteCraftLines } from '../tools/site/craftLines.ts';
import { ALLOWED_FILES, auditFile, bar, DISCORD, DOWNLOADS, fontLicences, homePage, KOFI, leaderboardPage, notesPage, plainWiki } from '../src/site/pages.ts';
import { CLASS_COLOURS, previewPage, RUN_ID } from '../src/site/preview.ts';
import { quiet } from '../src/site/quiet.ts';

const SHELL = `<!doctype html>
<html lang="en">
  <head>
    <title>Uniques · Wiki · D2 Survivors</title>
    <!--site:head-->
    <!--site:seo-->
    <link rel="icon" type="image/png" sizes="32x32" href="../../../favicon-32.png" />
    <link rel="apple-touch-icon" href="../../../apple-touch-icon.png" />
    <script type="module" src="/src/wiki/wiki.ts"></script>
  </head>
  <body class="site doc-page wiki">
    <!--site:bar-->
    <main><p>See <a href="../../../legal/">the terms</a> and <a href="../../../play/setup.html">the setup</a>.</p>
    <div class="wiki-items" data-items="uniques">
          <div class="wiki-items-bar" hidden><select class="wiki-items-category"></select></div>
          <p class="wiki-items-status quiet">Loading</p>
          <div class="wiki-items-none" hidden><p>Needs files</p><p><a class="wiki-items-setup" href="../../../play/setup.html">Set up</a></p></div>
          <div class="wiki-items-list"></div>
        </div>
    <span class="wiki-icon" data-icon="fireBall"><span>F</span></span></main>
    <!--site:footer-->
  </body>
</html>`;

describe('the plain website', () => {
  it('makes a wiki page plain: the site chrome, its own script, no icon file, no dead links, no item list', () => {
    const out = plainWiki(SHELL, 'wiki/items/uniques/', 'wiki-1.js', ['wiki-1.css']);
    expect(out).not.toMatch(/<!--site:/);
    expect(out).not.toContain('/src/wiki/wiki.ts');
    expect(out).toContain('<script type="module" src="../../../assets/wiki-1.js"></script>');
    expect(out).toContain('<link rel="stylesheet" href="../../../assets/wiki-1.css" />');
    expect(out).not.toMatch(/favicon|apple-touch-icon/);
    expect(out).toContain('See the terms and the setup.');
    expect(out).not.toContain('wiki-items-list');
    expect(out).toContain('desktop app’s wiki');
    // The bar leads home from three folders down, and to the wiki, the leaderboard, Discord and Ko-fi.
    expect(out).toContain('<a class="site-home" href="../../../">');
    for (const link of ['../../../wiki/', '../../../leaderboards/', DISCORD, KOFI]) expect(out).toContain(`href="${link}"`);
    expect(auditFile('wiki/items/uniques/index.html', out)).toBeNull();
  });

  it("says where every list drawn from the game's files lives, the jewels' and Tools of the Trade's too (HOR-8848)", async () => {
    // render.ts's own markup for both of a written page's lists: on 1 Dec Tools of the Trade's (data-items="craftLines")
    // slipped past the swap and said "Loading the game's files…" forever on the website.
    const lists = await withModules(async (load) => {
      const { sectionsHtml } = (await load('/src/wiki/render.ts')) as typeof import('../src/wiki/render.ts');
      return (['jewels', 'craftLines'] as const).map((list) => sectionsHtml([{ id: list, title: { en: 'List', ko: '목록' }, list }]));
    });
    for (const list of lists) {
      const out = plainWiki(SHELL.replace(/<div class="wiki-items"[\s\S]*?<\/div>\s*<\/div>/, list), 'wiki/tools-of-the-trade/', 'wiki-1.js', ['wiki-1.css']);
      expect(out).not.toMatch(/wiki-items-(status|list|bar)/);
      expect(out).toContain('desktop app’s wiki');
    }
  }, 60_000);

  it("keeps Tools of the Trade's Every line on the site, its pickers naming the file the build wrote (HOR-8848)", async () => {
    const html = await withModules(async (load) => {
      const { sectionsHtml } = (await load('/src/wiki/render.ts')) as typeof import('../src/wiki/render.ts');
      return SHELL.replace(/<div class="wiki-items"[\s\S]*?<\/div>\s*<\/div>/, sectionsHtml([{ id: 'lines', title: { en: 'Every line', ko: '모든 줄' }, list: 'craftLines' }]));
    });
    const out = plainWiki(html, 'wiki/tools-of-the-trade/', 'wiki-1.js', ['wiki-1.css'], 'lines-abc.json');
    expect(out).toContain('<div class="wiki-items" data-items="craftLines" data-src="lines-abc.json">');
    expect(out).toMatch(/wiki-craft-class[\s\S]*wiki-craft-base[\s\S]*wiki-items-list/);
    expect(out).not.toContain('desktop app’s wiki');
    expect(out).not.toMatch(/wiki-items-(none|setup)/);
    expect(auditFile('wiki/tools-of-the-trade/index.html', out)).toBeNull();
  }, 60_000);

  it.skipIf(!existsSync('public/d2/itemstats.json'))("writes every class's and base's lines as the desktop wiki has them, in English and Korean (HOR-8848)", async () => {
    const { lines, want } = await withModules(async (load) => {
      const lines = await siteCraftLines(load);
      const { useItemStats } = (await load('/src/game/itemStats.ts')) as typeof import('../src/game/itemStats.ts');
      const { craftLineRows } = (await load('/src/wiki/craftLines.ts')) as typeof import('../src/wiki/craftLines.ts');
      const { craftBases } = (await load('/src/game/craft.ts')) as typeof import('../src/game/craft.ts');
      useItemStats(JSON.parse(readFileSync('public/d2/itemstats.json', 'utf8')));
      const want = Object.fromEntries(lines.classes.map((c) => [c.id, craftBases(c.id as never).map((b) => ({ base: b, rows: craftLineRows(b, c.id as never) }))]));
      useItemStats(null);
      return { lines, want };
    });
    const en = (i: number) => lines.text[i][0];
    const kinds = ['affix', 'unique', 'socket', 'recipe'];
    expect(lines.classes.map((c) => en(c.name))).toEqual(['Amazon', 'Assassin', 'Necromancer', 'Barbarian', 'Paladin', 'Sorceress', 'Druid', 'Warlock']);
    for (const c of lines.classes) {
      const got = lines.bases[c.id].map((b) => ({
        base: en(b.name),
        rows: b.rows.map((r) => lines.rows[r]).map(([kind, from, clash, ...cells]) => ({ kind: kinds[kind], ...(from && { from: from.map(en) }), clash: clash === 1, tiers: cells.map((cell) => (cell ? cell.map(en) : null)) })),
      }));
      expect(got, c.id).toEqual(want[c.id].map((b) => ({ base: b.base, rows: b.rows.map((r) => ({ kind: r.kind, ...(r.from && { from: r.from }), clash: r.clash, tiers: r.tiers })) })));
    }
    // A known base: the Sorceress's War Hat, Enhanced Defense at each tier, and its words in the game's Korean.
    const hat = lines.bases.sorceress.find((b) => en(b.name) === 'War Hat')!;
    expect(hat.rows.map((r) => (lines.rows[r].slice(3) as (number[] | 0)[]).map((cell) => (cell ? cell.map(en).join(' / ') : '–')))).toContainEqual(['+10% Enhanced Defense', '+73% Enhanced Defense', '+137% Enhanced Defense', '+200% Enhanced Defense']);
    expect(lines.text[hat.name][1]).toBe('워 햇');
    // A unique line names its uniques at its most (HOR-8848): a Ring's 7% Mana stolen is Manald Heal's.
    const ring = lines.bases.barbarian.find((b) => en(b.name) === 'Ring')!.rows.map((r) => lines.rows[r]);
    expect(ring.find(([kind, , , , , , top]) => kind === 1 && top && en(top[0]) === '7% Mana stolen per hit')?.[1]).toSatisfy((from) => Array.isArray(from) && from.map(en).join() === 'Manald Heal');
    expect(lines.text.every(([e, k]) => e && k)).toBe(true);
    expect(auditFile('wiki/tools-of-the-trade/lines-0123abcd.json', JSON.stringify(lines))).toBeNull();
    // That page's file alone: no other list's lines in the wiki.
    expect(auditFile('wiki/items/uniques/lines-0123abcd.json', '{}')).not.toBeNull();
    expect(auditFile('wiki/search.json', '[]')).toBeNull();
  }, 120_000);

  it('has a front page with the three installers, Discord and Ko-fi, and a leaderboard page', () => {
    const home = homePage('home.js', ['home.css']);
    for (const d of DOWNLOADS) expect(home).toContain(`href="download/${d.file}"`);
    expect(home).toContain(`href="${DISCORD}"`);
    expect(home).toContain(`href="${KOFI}"`);
    expect(auditFile('index.html', home)).toBeNull();
    const boards = leaderboardPage('lb.js', ['lb.css']);
    expect(boards).toContain('<div id="boards"');
    expect(boards).toContain('<dialog class="sheet" id="hero"');
    expect(auditFile('leaderboards/index.html', boards)).toBeNull();
    expect(bar('', 'home')).not.toMatch(/play\//);
  });

  it('refuses images, fonts, sounds, game files and the browser game', () => {
    const refused: [string, string][] = [
      ['index.html', '<img src="x">'],
      ['index.html', '<a href="art/hero.png">'],
      ['a.css', "@font-face { font-family: X; src: url('x.woff2') }"],
      ['a.css', "@font-face { src: url(data:font/woff2;base64,AAAA) }"],
      ['a.css', 'body { background: url(data:image/png;base64,AAAA) }'],
      ['a.js', 'fetch("/d2/ui.json")'],
      ['index.html', '<a href="../play/">PLAY</a>'],
      ['a.css', ":root { --title-font: 'D2R Kodia', serif }"],
      ['a.css', '.icon { --sheet: url(x) }'],
      ['logo.svg', '<svg/>'],
      ['assets/other.png', ''],
      ['hit.mp3', ''],
    ];
    for (const [file, text] of refused) expect(auditFile(file, text), `${file}: ${text}`).not.toBeNull();
    expect(auditFile('a.css', "body { background: url(\"data:image/svg+xml,%3Csvg%3E\") }")).toBeNull();
  });

  it('ships the two OFL fonts alone, each with its licence', () => {
    const fonts = ['assets/fonts/metamorphous-latin-400-normal-MOIPM6WX.woff2', 'assets/fonts/eb-garamond-latin-400-normal-Y34LPGEO.woff2'];
    for (const f of fonts) expect(auditFile(f, '')).toBeNull();
    expect(auditFile('assets/fonts/exocet-ABC.woff2', '')).not.toBeNull();
    expect(auditFile('assets/site.css', "@font-face { src: url(./fonts/metamorphous-latin-400-normal-MOIPM6WX.woff2) }")).toBeNull();
    expect(auditFile('assets/site.css', '@font-face { src: url(./fonts/formal436.woff2) }')).not.toBeNull();
    expect(fontLicences(fonts)).not.toBeNull();
    expect(fontLicences([...fonts, 'assets/fonts/OFL-Metamorphous.txt', 'assets/fonts/OFL-EBGaramond.txt'])).toBeNull();
    expect(auditFile('assets/fonts/OFL-EBGaramond.txt', 'SIL Open Font License ... EBGaramond-Italic.ttf')).toBeNull();
  });

  // classes/trees.ts is not among them: it takes in warlockInstalled.ts and d2url.ts (HOR-9496); every class's trees are
  // everyClassTrees.ts's, plain data.
  it("ships only the project's own sources: no import of a picture, font or game module", () => {
    for (const name of readdirSync('src/site')) {
      const text = readFileSync(`src/site/${name}`, 'utf8');
      expect(ALLOWED_FILES.test(name.replace(/\.ts$/, '.js')), name).toBe(true);
      for (const [, from] of text.matchAll(/^import [^'"]*['"]([^'"]+)['"]/gm)) {
        expect(from, `${name} imports ${from}`).toMatch(/^\.\/|^\.\.\/leaderboard\/api\.ts$|^\.\.\/wiki\/wiki\.css$|^\.\.\/leaderboard\/(api|rules|forge|pack)\.ts$|^\.\.\/game\/classes\/(everyClassTrees|kit)\.ts$|^\.\.\/\.\.\/tools\/site\/words\.ts$|^\.\.\/(provenance|noContextMenu)\.ts$/);
      }
      if (name.endsWith('.css')) expect(auditFile(name, text), name).toBeNull();
    }
  });
});

describe("the website's item words (tools/site/words.ts)", () => {
  it('turns a line into words with its value as {v}, its scale kept', () => {
    expect(wordsOf('+777000% Enhanced Damage')).toEqual({ t: '+{v}% Enhanced Damage' });
    expect(wordsOf('97125% Deadly Strike per Level')).toEqual({ t: '{v}% Deadly Strike per Level', f: 0.125 });
    expect(wordsOf('Cannot Be Frozen')).toEqual({ t: 'Cannot Be Frozen' });
  });

  it("words the common properties from the game's own code, with no game file", async () => {
    const words = await withModules(itemWords);
    expect(words.mods.enhancedDamage.t).toBe('+{v}% Enhanced Damage');
    expect(words.stats.item_maxdamage_percent).toEqual([{ key: 'enhancedDamage', f: 1 }]);
    expect(words.stats.fireresist?.[0].key).toBeTruthy();
    expect(words.mods.skilltab0.t).toContain('Amazon');
    expect(Object.keys(words.stats).length).toBeGreaterThan(100);
    expect(auditFile('assets/item-words-1.json', JSON.stringify(words))).toBeNull();
  }, 60_000);
});

describe("a run's link preview (src/site/preview.ts)", () => {
  const run = {
    name: '<b>Bob</b> "the" Bold',
    board: { kind: 'tier', tier: 2151 },
    time: 273.6,
    hero: {
      class: 'barbarian',
      level: 99,
      skills: [
        { id: 'whirlwind', name: 'Whirlwind', level: 20, tree: 1 },
        { id: 'taunt', name: 'Taunt', level: 8, tree: 2 },
      ],
      gear: [{ slot: 'weapon', item: { b: 'Caduceus', n: 'Beast', r: 'w' } }],
    },
  } as unknown as import('../src/leaderboard/api.ts').StoredRun;

  it('says the run in a line, in its class colour, and sends a person on to it', () => {
    const page = previewPage('rExampleRun000042', run, false);
    expect(page).toContain('og:title" content="&lt;b&gt;Bob&lt;/b&gt; &quot;the&quot; Bold: Barbarian, Terror tier 2151 in 4:33.6"');
    expect(page).toContain('Level 99 Softcore Barbarian. Skills: Whirlwind, Taunt. Wearing Beast.');
    expect(page).toContain(`content="${CLASS_COLOURS.barbarian}"`);
    expect(page).toContain('url=/leaderboards/#run=rExampleRun000042"');
    expect(page).not.toContain('<b>Bob');
    expect(previewPage('rExampleRun000042', null, true)).toContain('#run=rExampleRun000042&amp;hc=1');
  });

  it('takes only a run id', () => {
    expect(RUN_ID.test('rExampleRun000042')).toBe(true);
    for (const bad of ['..', '../etc', 'a"b', 'x'.repeat(50), 'short']) expect(RUN_ID.test(bad), bad).toBe(false);
  });
});

describe('the patch notes page', () => {
  it('lists each release, new and fixed lines, Korean where the game translates it', () => {
    const html = notesPage([{ build: '20261125.1', date: '2026-11-25', lines: [{ kind: 'new', text: 'A new thing' }, { kind: 'fix', text: 'A fix' }] }], { 'A new thing': '새 것' }, 'n.js', ['n.css']);
    expect(html).toContain('<h2>20261125.1</h2>');
    expect(html).toContain('25 Nov 2026');
    expect(html).toContain('<span data-in="ko" lang="ko">새 것</span>');
    expect(html).toContain('<li>A fix</li>');
    expect(html).toContain('og:image');
    expect(auditFile('patch-notes/index.html', html)).toBeNull();
  });
});

describe('the marks said plainly (HOR-8842)', () => {
  it('says the original, the remaster and the expansion, and keeps the game\'s own names', () => {
    expect(quiet('Unlike Diablo II, it never crits. As in Diablo II.')).toBe('Unlike the original, it never crits. As in the original.');
    expect(quiet('Diablo II gives a hireling less. Its damage is Diablo II’s.')).toBe('The original gives a hireling less. Its damage is the original’s.');
    expect(quiet('as a Diablo II character starts, by its monster’s Diablo II treasure class')).toBe('as an original character starts, by its monster’s original treasure class');
    expect(quiet('A Diablo II: Resurrected install works too; as in D2R.')).toBe('An install of the remaster works too; as in the remaster.');
    expect(quiet('the hero select says Lord of Destruction\'s files are needed')).toBe('the hero select says the expansion\'s files are needed');
    expect(quiet('Blizzard and Meteor; Diablo drops a Standard; defeat the Lord of Destruction')).toBe('Blizzard and Meteor; Diablo drops a Standard; defeat the Lord of Destruction');
  });

  it('keeps Korean particles right after 원작', () => {
    expect(quiet('디아블로 II와 달리 디아블로 II를 디아블로 II처럼 디아블로 II가')).toBe('원작과 달리 원작을 원작처럼 원작이');
    expect(quiet('디아블로 II: 레저렉션의 탭, D2R의 버튼')).toBe('리마스터판의 탭, 리마스터판의 버튼');
  });

  it('names the game on the front page once, and nowhere else but the notice', () => {
    const home = homePage('home.js', ['home.css']);
    expect(home.match(/Diablo II/g)).toHaveLength(1);
    expect(home).toContain('Blizzard Entertainment');
    const notes = notesPage([{ build: '1', date: '2026-11-30', lines: [{ kind: 'fix', text: 'Revive walks as in Diablo II' }] }], {}, 'notes.js', []);
    expect(notes).not.toMatch(/Diablo II|Blizzard Entertainment/);
  });
});
