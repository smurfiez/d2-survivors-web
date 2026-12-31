# Languages

English, Korean, Simplified and Traditional Chinese: how the language is chosen, where text is translated, where Korean and Chinese come from, and the tests that hold every string to them.

<!-- covers:
  src/game/lang/**
  tools/korean-fonts.ts
  tools/chinese-fonts.ts
  tools/d2r-chinese.ts
  tools/d2r-traditional.ts
  tests/koreanCoverage.test.ts
  tests/chineseCoverage.test.ts
  tests/traditionalCoverage.test.ts
  tests/chinese.test.ts
  tests/gameText.ts
  src/game/frontend/optionRows.ts
-->

The game plays in English, Korean (HOR-404), Simplified Chinese (HOR-8561) or Traditional Chinese (HOR-8586). Text is translated where it's drawn, not where it's written: the English the code composes goes through `tr()` (`src/game/lang/index.ts`) on its way into D2's bitmap fonts (`BitmapFont` in `ui.ts`) and the HTML (`lang/dom.ts`), so code keeps writing English.

## Choosing the language

- The browser's own when it's set to Korean or any Chinese (the first of `navigator.languages` that is, `browserLanguage()`): Traditional for Taiwan's, Hong Kong's and Macau's (zh-TW, zh-HK, zh-MO) or any zh-Hant, Simplified for any other Chinese; else English. Or picked in Options → GAME OPTIONS → LANGUAGE (`src/game/frontend/optionRows.ts`, HOR-1221), which steps English → 한국어 → 简体中文 → 繁體中文 outside a run, since picking one reloads the page: what's drawn is drawn again in the new language.
- With the d2_zh.js translation mod in the page (its `__D2ZH` global, `translationMod()`), which draws its own Chinese over the game's English, the browser's language picks nothing: the game stays English under it, as before it had Chinese, unless the player picked a language in Options (`pickLanguage()`, HOR-8585: on 20261124.1 the game's own Chinese came up under the mod and every line was two Chineses on top of each other). The mod run after the page loaded, as its bookmarklet is, turns a browser-picked Chinese back to English, kept, and reloads the page once (`modTakesOver()`, checked every 2 seconds in `startLanguage()`).
- The pick is kept in the browser's localStorage as `d2s:lang` (`lang/index.ts` `language()`, `setLanguage()`), which the site's own pages read and write too (`src/landing/site.ts`, English and Korean only). Without storage the pick lasts the page.
- `startLanguage()` loads the language's table (`ko.json`, `zh.json`, `zh-TW.json`) and its script's fonts before anything is drawn (`src/main.ts`, and the setup screen's `ownFiles/setup.ts`), and sets the page's `lang` (`ko`, `zh-Hans`, `zh-Hant-TW`). Both Chinese write dates and lists the Chinese way (`isChinese()`).
- The online server and the report server write and take only English and Korean: a Chinese player is sent `en` (`serverLanguage()`), and their report's text names `zh` or `zh-TW` in its language line.

## Korean

- Korean is `src/game/lang/ko.json`, in Diablo II: Resurrected's Korean words, the ones Korean players know today (원소술사, 얼음 보주, 피해, 생명력, 화염), not the 2000 client's transliterations (소서리스, 프로즌 오브, 데미지, 라이프). Its names (classes, skills, items, uniques, rare names, monsters, areas, stat labels) are a Korean player's D2R-based translation, smurf / hyunmin yi's, credited in the site's Korean footer (`src/landing/siteText.ts`); the game's own text is ours, in the same words.
- A name with two meanings keeps the rarer one under a prefix: `item:` for an item's D2R name (`trItem`: Maul the base, not the Druid's skill, HOR-882) and `title:` for a hero's title (`trTitle`: Champion, HOR-687), which the code translates before drawing.
- A rare's name, and a crafted item's (HOR-8111: D2's rare words too), stays as it is in the game's own boxes (`trItem`), as D2R's are; the site's ladder reads the plain table for both (`src/landing/leaderboards.ts` `gameItem`).
- What isn't found stays English; in a dev build `missingText()` in the console lists it.

## Chinese

- Chinese is `src/game/lang/zh.json`, in D2R's own zhCN, by the owner's choice: its names come straight from D2R's string tables, which give every string in every language side by side (巫师 the Sorceress, 猎法者 the Assassin, 冰封球, 伤害, 生命). `node tools/d2r-chinese.ts "<D2R's install>"` reads them from the install's CASC storage and fills every `ko.json` key D2R has a zhCN for, by its English, its Korean telling two meanings apart, and rare names from D2R's two rare-name words (its zhCN RareFormat, no space); runeword rune strings from the runes' short names. It only fills the keys zh.json lacks, so an entry already there, a person's fix of a match that took another meaning among them (Share 占比, not D2R's 共享), is never overwritten; `--missing <file>` lists what's left English.
- Rare names are composed only from the words the game rolls (`RARE_PREFIXES`, `RARE_SUFFIXES` in `src/game/items.ts`, `rareWordLists()`), and a name is matched by its Korean alone only under a prefix (`affix:`, `monster:`...): a common Korean word is D2R's for something else.
- The game's own text in `zh.json` is ours, in the same words.
- A random unique's name is D2R's zhCN Monster2Format, its three picks run together (`koreanMonsterName` in `randomUniques.ts`).
- `zh.json`'s `format:magic` is D2R's zhCN MagicFormat, `%2%0%1`: a magic item's name is its suffix, its prefix and its base, run together (`Translator.translateMagic`; Korean's stays `%2 %0 %1`).
- Chinese runs on without spaces, so the bitmap fonts break a Chinese line between any two Hanzi, never before closing punctuation (，。：）) or after opening (（「), and at spaces as English does (`breakable()` in `ui.ts`).
- The online server's own lines (a shut server's owner line) are English or Korean: a Chinese player reads the English.

## Traditional Chinese

- Traditional Chinese is `src/game/lang/zh-TW.json`, in D2R's own zhTW, Taiwan's, as zh.json is in its zhCN (魔法使 the Sorceress, 刺客 the Assassin, 傷害, 準確率, 俠盜營地, 獨特 for unique items). `node tools/d2r-traditional.ts "<D2R's install>"` fills it from the same string tables, which carry zhTW beside zhCN: every zh.json entry D2R gave (tools/d2r-chinese.ts) finds its zhTW in the same string, by its English and zh.json's zhCN; rare names by their two words' keys; runeword runes by their short names; anything else by its zhCN where every D2R string with that zhCN reads one way in zhTW. A zhTW with English in it where the zhCN has none is skipped (D2R's untranslated rows). It only fills the keys zh-TW.json lacks; `--missing <file>` lists the rest with their zhCN.
- The game's own text in `zh-TW.json` is ours, translated from zh.json and the English with Taiwan usage (載入, 伺服器, 帳號, 螢幕, 滑鼠) and D2R's zhTW words, quotes in 「」, not converted character by character. A few D2R matches that took another sense are fixed by hand (Temper 淬火, Charsi's forge, not D2R's 和緩).
- D2R's zhTW MagicFormat, RareFormat and Monster2Format are zhCN's (`%2%0%1`, `%0%1`), so names run together the same way.

## How a string is found

`Translator` in `lang/translate.ts` finds a string by its English in any case and spacing:

- exactly, in the language's table;
- as a template of its numbers (`# blades thrown...`, its translation putting `{0}`, `{1}`... where the numbers go); a number keeps its thousands and decimal marks and a short number its unit, so `1.670.606` and `12.64B` are each one `#` (`NUMBER`, HOR-9160's `numberText.ts`);
- as one of the code's template strings, each `${}` a `*` whose text is translated in turn (`* approaches`): the template with the most fixed text first;
- or by D2's ways of joining words: lines on their own, a list's ` · ` (or ` / `, ` - `), `Label: value` (with one colon, whichever width the label's own translation ends in), D2's "to" before a stat or skill, an item stat's value before or after its words.

A string already in the language's script (Hangul, Hanzi) is left as it is.

The HTML is translated as it shows (`lang/dom.ts`, a MutationObserver): every text node, and the `title`, `aria-label`, `placeholder` and `alt` attributes, but not inputs, code or a `[data-no-translate]` element.

## The coverage tests

Everything ships in every language, and `tests/koreanCoverage.test.ts`, `tests/chineseCoverage.test.ts` and `tests/traditionalCoverage.test.ts` hold it so:

- every word-like string and template in the game's source must read fully in each language: `src/game` and `src/main.ts`, less the dev gallery and probes (`tests/gameText.ts`);
- every line a unique or set item can roll (when `public/d2` is extracted), and every magic item's name;
- every patch note since the language came (Korean: build 20261016.21; Simplified Chinese: `CHINESE_SINCE`, 20261124; Traditional: `TRADITIONAL_SINCE`, 20261125) and every line waiting in `changes/` (HOR-512); `tools/changelog.ts` checks each fragment's lines in all three before a release folds them in;
- both Chinese also check each template keeps the Korean's `{n}` placeholders.

A line reads when it has the language's script and no Latin word left but those `lang/coverage.ts` keeps (`KEPT`: keys, names and marks such as Esc, D2, II, GitHub; Chinese also `KEPT_CHINESE`: Steam, Discord, GitHub, Ko-fi), file names, handles and versions aside. The only exceptions are listed in `src/game/lang/english-only.json`, shared by both: ids, sound names, diagnostics, and the few names kept as they are (II, Esc, D2 SURVIVORS, KO-FI); the Korean test also fails on a listed string the source no longer has. New English text fails all three until it gets its Korean in `ko.json`, its Simplified Chinese in `zh.json` and its Traditional in `zh-TW.json`, in D2R's words. `tests/lang.test.ts`, `tests/koreanItemNames.test.ts` and `tests/chinese.test.ts` test the translator, the wrapping and the language's choice.

## Hangul fonts

Hangul is drawn in D2R's own Korean fonts, as D2R draws it: kodia (its Korean Exocet) beside D2's Exocet fonts (the buttons' and font24-42) and Iris L, bold, beside its text fonts, each about the size of the D2 font's capitals, in the colour and outline D2's letters have beside it (`BitmapFont` in `ui.ts`); the HTML's styles name them too.

- `node tools/korean-fonts.ts "<D2R's data/hd/ui/fonts>"` (extracted from D2R's CASC with CascView) cuts them to KS X 1001's 2,350 syllables and ko.json's into `public/fonts-ko/` (git-ignored, about 250 KB as WOFF2). Run it again if ko.json gains a syllable outside KS X 1001.
- The setup screen and the plain page have them, at `fonts-ko/`, before any game file is in (HOR-497). Vite copies them into the build; `deploy/deploy.sh` takes them out of the website's, and the desktop app keeps them: its `desktop/verify-package.ts` fails a package without them ([The desktop app](desktop.md)).
- A checkout without them (`npm run fetch-d2` doesn't copy them) falls back to Galmuri (SIL Open Font License, the `galmuri` package), a pixel font, with a console warning: its 11-pixel design for the small and big fonts, its 14-pixel one for font24 and font30.

## Hanzi fonts

Hanzi are drawn in D2R's own zhCN fonts the same way (`scriptFonts('zh')`): AR FangXinShu beside D2's Exocet fonts and Blizzard Global, bold, beside its text fonts.

- `node tools/chinese-fonts.ts "<D2R's install>"` reads them straight from the install's CASC storage (the Traditional ones too, below) and cuts the Simplified ones to GB2312's first level (the 3,755 most common Hanzi), every character in zh.json, and CJK punctuation and the full-width forms, into `public/fonts-zh/` (`title.woff2`, `text.woff2`, git-ignored, about 900 KB together). Run it again after zh.json or zh-TW.json gains characters.
- The desktop app serves them to the setup screen beside `fonts-ko/`, `desktop/verify-package.ts` fails a package without them (a `--trial` one only says so), and `deploy/live-release.sh` copies them into the release worktree as it does `fonts-ko/`.
- A checkout without them draws Hanzi in the system's own CJK font (Microsoft YaHei, PingFang SC, Noto Sans CJK SC...), with a console warning.
- Traditional Chinese (`scriptFonts('zh-TW')`) is drawn in D2R's zhTW fonts: the same AR FangXinShu beside the Exocet fonts and Blizzard Global TC, Taiwan's forms, beside the text fonts. The same command cuts them to Big5's common Hanzi (5,401), every character in zh-TW.json, and the punctuation into `public/fonts-zh-tw/` (`title.woff2`, `text.woff2`, git-ignored). The desktop app serves them to the setup screen, `desktop/verify-package.ts` fails a package without them (a `--trial` one only says so), and `deploy/live-release.sh` copies them as it does `fonts-zh/`. Without them: Microsoft JhengHei, PingFang TC, Noto Sans CJK TC.

## The player's own font

In the desktop app, a font file the player loads from the menu's Font (HOR-9234, [desktop.md](desktop.md)) draws Hangul and Hanzi too wherever it has their glyphs, at the sizes above, the script's font drawing the rest (`ui.ts` `foreignCss`, `playerFont.ts`). Its internal names stay English (`english-only.json`). The Font menu and its messages are in the computer's language, not the game's (`desktop/playerFont.ts` `FONT_WORDS`).
