// Node-only Vite plugins for the Vite-built site (never imported by browser entries): patch-notes rendering from
// public/changelog.json + the game's Korean table, and the leaderboard's item-words asset.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import type { Plugin } from 'vite';
import { renderNoteListHtml, validateChangelog } from '../../tools/browser/lib/changelog.mjs';
import { itemWords } from '../../tools/site/words.ts';
import { withModules } from '../../tools/wiki/load.ts';

export interface NoteEntry {
  build: string;
  date: string;
  lines: { kind: 'new' | 'fix'; text: string }[];
}

export function renderSiteNotes(entries: NoteEntry[], koMap: Record<string, string> = {}): string {
  return renderNoteListHtml(entries, koMap);
}

/** The patch-notes Vite plugin: renders the release list into patch-notes/index.html at build time. */
export function siteNotes(root: string): Plugin {
  const cleanRoot = root.endsWith('/') ? root : `${root}/`;
  return {
    name: 'site-notes',
    transformIndexHtml: {
      order: 'pre',
      handler(html, { filename }) {
        if (!filename.replaceAll('\\', '/').endsWith('patch-notes/index.html')) return html;
        const entries = validateChangelog(JSON.parse(fs.readFileSync(`${cleanRoot}public/changelog.json`, 'utf8')), 'public/changelog.json') as NoteEntry[];
        const koPath = `${cleanRoot}src/game/lang/ko.json`;
        const koMap = fs.existsSync(koPath) ? (JSON.parse(fs.readFileSync(koPath, 'utf8')) as Record<string, string>) : {};
        if (!html.includes('<!--site:notes-->')) throw new Error('site-notes: patch-notes/index.html has no <!--site:notes--> marker');
        return html.replace('<!--site:notes-->', () => renderSiteNotes(entries, koMap));
      },
    },
  };
}

/** The content-named item-words asset path. */
export function itemWordsFileName(source: string): string {
  return `assets/item-words-${createHash('sha256').update(source).digest('hex').slice(0, 8)}.json`;
}

/** The item-words Vite plugin: emits assets/item-words-<hash>.json and points the leaderboard's sheet at it. */
export function itemWordsAsset(): Plugin {
  let fileName = '';
  return {
    name: 'item-words-asset',
    apply: 'build',
    async buildStart() {
      const words = await withModules(async (load) => itemWords(load));
      const source = JSON.stringify(words);
      fileName = itemWordsFileName(source);
      this.emitFile({ type: 'asset', fileName, source });
    },
    transformIndexHtml: {
      order: 'post',
      handler(html, { path }) {
        if (!path.includes('/leaderboards/') || !fileName) return html;
        return html.replace('data-words=""', `data-words="../${fileName}"`);
      },
    },
  };
}

/** The claim page's raw /shim/claim.js script: external, so Vite never bundles it. */
export function claimScript(): Plugin {
  return {
    name: 'claim-script',
    transformIndexHtml: {
      order: 'post',
      handler(html, { filename }) {
        if (!filename.replaceAll('\\', '/').endsWith('claim/index.html')) return html;
        if (html.includes('/shim/claim.js')) return html;
        const idx = html.indexOf('</head>');
        const tag = '<script type="module" src="/shim/claim.js"></script>\n    ';
        return idx === -1 ? tag + html : html.slice(0, idx) + tag + html.slice(idx);
      },
    },
  };
}
