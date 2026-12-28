// The ownership notice and the build's marks (HOR-9404, docs/reference/provenance.md), in one place for every build that
// ships our code: the game and the landing (vite.config.ts, through `provenance()` below), the plain website
// (tools/site/build.ts) and the desktop app (desktop/build.ts, desktop/setupBuild.ts). Everything here is added at build
// time, after minification, so the notice survives it; the game's code is unchanged but for src/provenance.ts's one
// record. Plain and informational throughout: nothing hidden, nothing that runs differently anywhere.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Plugin } from 'vite';
import { CODE_BANNER } from '../code-notice.ts';
import { ORIGIN_SITE, PROJECT_MARK } from '../../src/provenance.ts';

export { ORIGIN_SITE, PROJECT_MARK };

/** The release's mark: the project's mark and the commit, hashed. The same commit always gives the same mark. */
export function releaseMark(commit: string): string {
  return `d2s-r-${createHash('sha256').update(`${PROJECT_MARK}:${commit}`).digest('hex').slice(0, 12)}`;
}

/** The checkout's commit (in full, with a + when built with uncommitted changes), or 'dev' without git. */
export function buildCommit(root: string): string {
  const git = (args: string[]) => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  try {
    return `${git(['rev-parse', 'HEAD'])}${git(['status', '--porcelain', '--untracked-files=no', '--', '.', ':!.claude']) ? '+' : ''}`;
  } catch {
    return 'dev';
  }
}

/** Each page's head: the notice as a comment, and the generator and origin metas. Added once; a page that has them is left. */
export function markHtml(html: string, release: string): string {
  if (html.includes(`content="${PROJECT_MARK}`)) return html;
  const head = /<head(\s[^>]*)?>/i.exec(html);
  if (!head) return html;
  const at = head.index + head[0].length;
  const lines = [
    `<!-- D2 Survivors · ${ORIGIN_SITE} · © 2026 framara · D2 Survivors Community Licence 1.0, see LICENSE.txt -->`,
    `<meta name="generator" content="D2 Survivors (${ORIGIN_SITE})" />`,
    `<meta name="d2s-origin" content="${PROJECT_MARK} ${release}" />`,
  ];
  return `${html.slice(0, at)}\n    ${lines.join('\n    ')}${html.slice(at)}`;
}

/**
 * The Vite plugin: every HTML page gets markHtml's lines, every style sheet and copied script the ownership notice, and
 * LICENSE.txt goes at the build's root. The chunks have the notice from vite.config.ts `postBanner`, which goes on before
 * a chunk is named by its content; this runs after the naming, so what it adds to a hashed file is the same in every
 * release, and the release's mark goes only in the pages and in the origin record (src/provenance.ts, by define).
 */
export function provenance(root: string): Plugin {
  const release = releaseMark(buildCommit(root));
  return {
    name: 'd2s-provenance',
    apply: 'build',
    enforce: 'post',
    generateBundle(_options, bundle) {
      for (const file of Object.values(bundle)) {
        if (file.type === 'chunk') continue;
        const name = file.fileName;
        if (!/\.(js|css|html)$/.test(name)) continue;
        const source = typeof file.source === 'string' ? file.source : new TextDecoder().decode(file.source);
        if (name.endsWith('.html')) file.source = markHtml(source, release);
        else if ((name.endsWith('.js') || name.endsWith('.css')) && !source.startsWith(CODE_BANNER)) file.source = `${CODE_BANNER}\n${source}`;
      }
      this.emitFile({ type: 'asset', fileName: 'LICENSE.txt', source: readFileSync(join(root, 'LICENSE.txt'), 'utf8') });
    },
  };
}
