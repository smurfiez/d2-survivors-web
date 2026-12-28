// The wiki's question at commit time (HOR-4598), which the commit hook (tools/docs/hook.ts) asks: a commit that adds or
// changes a changelog fragment (changes/<ticket>.json) changes something players see, and the wiki should say so in the
// same commit, written by the session that knows the change. If the commit touches none of the written pages
// (src/wiki/pages/), it names the pages whose `covers` the commit changes, or says none does: the rule may live in code
// no page lists, which the release's stale check (tools/wiki/stale.ts) never sees. The generated pages need no question:
// each build writes them from its code.
import { existsSync, readFileSync } from 'node:fs';
import { pageFiles, readChecked } from './stale.ts';

const PAGES = 'src/wiki/pages/';
const FRAGMENT = /^changes\/[^/]+\.json$/;

export interface WikiAsk {
  /** The changelog fragments the commit adds or changes. */
  fragments: string[];
  /** The written pages whose covered code the commit changes, each with those files. */
  pages: { file: string; files: string[] }[];
}

/**
 * The question for a commit's files (paths from `root`, which ends in a slash), or null when there is none: no
 * fragment, only fragments the commit removes (the release's fold), or a written page in the commit already.
 */
export function wikiAsk(changed: string[], root: string): WikiAsk | null {
  const fragments = changed.filter((file) => FRAGMENT.test(file) && existsSync(`${root}${file}`));
  if (!fragments.length || changed.some((file) => file.startsWith(PAGES))) return null;
  const pages = pageFiles(root).flatMap((file) => {
    const covers = readChecked(file, readFileSync(`${root}${file}`, 'utf8'))?.covers ?? [];
    const files = changed.filter((f) => covers.some((c) => f === c || (c.endsWith('/') && f.startsWith(c))));
    return files.length ? [{ file, files }] : [];
  });
  return { fragments, pages };
}

export function formatWikiAsk({ fragments, pages }: WikiAsk): string {
  const files = (list: string[]) => (list.length > 4 ? `${list.slice(0, 4).join(', ')} and ${list.length - 4} more` : list.join(', '));
  return [
    `Wiki check (tools/wiki/ask.ts): this commit adds a changelog line (${fragments.join(', ')}), a change players see, and leaves the wiki's written pages alone.`,
    ...(pages.length
      ? ['The written pages whose code it changes:', ...pages.map((p) => `  ${p.file}  (${files(p.files)})`)]
      : ['No written page covers the code it changes: if the change is a rule players read, it belongs on a page all the same, and its file in that page\'s covers.']),
    '',
    'Read what the wiki says about the change (the page above, or the one a player would look on). If it is now wrong or',
    'missing, fix the page (English and Korean) and commit it with the change. If it still holds, or the change is no rule',
    '(a crash, a desktop-app or display fix), say so in the commit message on a line of its own, e.g.',
    '"Wiki: items.ts still holds (only the box\'s wording changed)" or "Wiki: none (a desktop-app fix)". Then commit again.',
    'docs/release.md, "The wiki", has the rest.',
  ].join('\n');
}
