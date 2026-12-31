export const CHANGELOG_BUILD_RE: RegExp;
export const ISO_DATE_RE: RegExp;
export function validateChangelog(entries: unknown, sourceLabel?: string): unknown;
export function renderNoteListHtml(
  entries: { build: string; date: string; lines: { kind: 'new' | 'fix'; text: string }[] }[],
  koMap?: Record<string, string>,
): string;
export function nextChangelogBuild(entries: { build?: string }[], now?: Date): string;
