// The original's record (HOR-9404, docs/reference/provenance.md): which software this is and where it comes from, set
// once as a page starts, as `globalThis.__D2S_ORIGIN__`, for anyone to read in the browser's console. It identifies the
// software, never the player: nothing is collected, sent or stored, and nothing reads it back. The project's mark is
// the same in every build; the release's (tools/provenance/notice.ts releaseMark) changes with each commit, so
// a build says which commit it came from. It is plain and open on purpose: no hidden code, no
// instructions, nothing that behaves differently on another site.

/** The project's mark, in every build of the game, the website and the desktop app (HOR-9404). A fork can pick its own. */
export const PROJECT_MARK = 'd2s-community';
/** The build's home: project.json's domain (tools/project.ts). */
export const ORIGIN_SITE = 'https://d2survivors.example/';

// The release's mark, stamped in by tools/page-stamps.ts pageDefines; '' where a loader defines none (tests, Node).
declare const __D2S_RELEASE__: string | undefined;

export interface Origin {
  readonly software: string;
  readonly site: string;
  readonly mark: string;
  readonly release: string;
  readonly notice: string;
}

/** Sets `globalThis.__D2S_ORIGIN__` once; a second call (another entry on the same page) leaves it as it is. */
export function markOrigin(): void {
  const scope = globalThis as { __D2S_ORIGIN__?: Origin };
  if (scope.__D2S_ORIGIN__) return;
  const origin: Origin = Object.freeze({
    software: 'D2 Survivors',
    site: ORIGIN_SITE,
    mark: PROJECT_MARK,
    release: typeof __D2S_RELEASE__ === 'string' ? __D2S_RELEASE__ : '',
    notice: `Home: ${ORIGIN_SITE}. © 2026 framara, D2 Survivors Community Licence 1.0: see LICENSE.txt.`,
  });
  Object.defineProperty(scope, '__D2S_ORIGIN__', { value: origin, enumerable: false });
}
