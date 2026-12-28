// The build this page runs (build number · commit), stamped in by vite.config.ts.
declare const __BUILD__: string;

export const BUILD = `Build ${__BUILD__}`;
/** The build alone (number · commit), for URLs that must change with each deploy (ownFiles/importer.ts). */
export const BUILD_ID = __BUILD__;

// The time of the commit it was built from (unix seconds), stamped in by vite.config.ts; 0 where a loader defines none.
declare const __COMMIT_AT__: number | undefined;
/** The commit's time (git's committer time, unix seconds), 0 where unknown: a beta page says it online (HOR-8106). */
export const COMMIT_AT = typeof __COMMIT_AT__ === 'number' ? __COMMIT_AT__ : 0;
