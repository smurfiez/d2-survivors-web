// The licence notice on the code we ship: at the top of every script the desktop app's page (vite.config.ts), its main
// process, preload, extractor and setup screen (desktop/build.ts, desktop/setupBuild.ts) and the website
// (tools/site/build.ts) are built into, where a minifier drops ordinary comments. LICENSE.txt opens with the same words
// and holds the licence whole; the app carries it (desktop/electron-builder.json), and the website's footer names it
// (src/site/pages.ts). It speaks for the project's own code alone, never for Diablo II's content or the libraries
// bundled beside it. tests/codeNotice.test.ts keeps them the same.
import { PROJECT_MARK } from '../src/provenance.ts';

export const CODE_NOTICE = [
  'Required Notice: D2 Survivors, copyright (c) 2026 framara, its original author. https://github.com/framara',
  'Licensed under the D2 Survivors Community Licence 1.0: fork it, change it and play it freely; let framara know when you release your own version; never make money from it. The full terms are in LICENSE.txt.',
  "This covers D2 Survivors' own code only. Third-party libraries and Diablo II's content belong to their owners.",
];

/**
 * The notice as a comment (`/*!`, the form minifiers keep), for a bundler's banner, with the project's mark. The release's
 * mark (tools/provenance/notice.ts `releaseMark`) only on files whose names carry no content hash: a hashed file's
 * notice is the same in every release, so an unchanged file keeps its name and its bytes.
 */
export const codeBanner = (release?: string): string => `/*!\n${[...CODE_NOTICE, `${PROJECT_MARK}${release ? ` ${release}` : ''}`].map((line) => ` * ${line}`).join('\n')}\n */`;
export const CODE_BANNER = codeBanner();
