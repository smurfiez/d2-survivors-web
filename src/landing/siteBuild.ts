// Node-only Vite plugins for the Vite-built site (never imported by browser entries): patch-notes rendering from
// public/changelog.json + the game's Korean table.
import fs from 'node:fs';
import type { Plugin } from 'vite';
import { renderNoteListHtml, validateChangelog } from '../../tools/browser/lib/changelog.mjs';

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
