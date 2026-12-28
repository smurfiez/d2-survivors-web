// The build this page runs (build number · commit), stamped in by vite.config.ts. The fork's runtime config also
// injects window.__d2Build before the game module loads, and that value wins where it is a non-empty string.
declare const __BUILD__: string;

/** The build id the page was served with (`window.__d2Build`), or null where the page injected none. */
export function runtimeBuildId(): string | null {
  const value = (globalThis as { __d2Build?: unknown }).__d2Build;
  if (typeof value !== 'string') return null;
  const id = value.trim();
  return id ? id : null;
}

export const BUILD_ID = runtimeBuildId() ?? __BUILD__;
export const BUILD = `Build ${BUILD_ID}`;

// The time of the commit it was built from (unix seconds), stamped in by vite.config.ts; 0 where a loader defines none.
declare const __COMMIT_AT__: number | undefined;
/** The commit's time (git's committer time, unix seconds), 0 where unknown: a beta page says it online (HOR-8106). */
export const COMMIT_AT = typeof __COMMIT_AT__ === 'number' ? __COMMIT_AT__ : 0;
