/**
 * The privacy and legal pages' "Last updated" dated on opening day (HOR-7092): until then each says the placeholder,
 * [OPENING DAY] in English and [개장일] in Korean, and opening day's commit runs this with the day (docs/release.md,
 * Opening day). It writes the date in each language and refuses a page without its placeholder.
 *
 * Usage: node tools/opening-date.ts 2026-11-11
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(import.meta.url), '../..');

/** The pages dated, from the checkout's root. */
export const DATED_PAGES = ['privacy/index.html', 'legal/index.html'];
/** What each language's "Last updated" says until opening day. */
export const PLACEHOLDER = { en: '[OPENING DAY]', ko: '[개장일]' } as const;

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** A day (YYYY-MM-DD) as the pages write it: "11 November 2026", "2026년 11월 11일". Null for no such day. */
export function writtenDate(day: string): { en: string; ko: string } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!match) return null;
  const [year, month, date] = match.slice(1).map(Number);
  const at = new Date(Date.UTC(year, month - 1, date));
  if (at.getUTCFullYear() !== year || at.getUTCMonth() !== month - 1 || at.getUTCDate() !== date) return null;
  return { en: `${date} ${MONTHS[month - 1]} ${year}`, ko: `${year}년 ${month}월 ${date}일` };
}

/** A page with its placeholders dated; it throws where either is missing. */
export function datedPage(html: string, day: string): string {
  const written = writtenDate(day);
  if (!written) throw new Error(`${day} isn't a day: YYYY-MM-DD.`);
  for (const lang of ['en', 'ko'] as const) {
    if (!html.includes(PLACEHOLDER[lang])) throw new Error(`No ${PLACEHOLDER[lang]} on the page: already dated?`);
    html = html.replaceAll(PLACEHOLDER[lang], written[lang]);
  }
  return html;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const day = process.argv[2] ?? '';
  try {
    const pages = DATED_PAGES.map((page) => [page, datedPage(readFileSync(resolve(ROOT, page), 'utf8'), day)] as const);
    for (const [page, html] of pages) writeFileSync(resolve(ROOT, page), html);
    console.log(`Dated ${DATED_PAGES.join(' and ')}: ${writtenDate(day)!.en}.`);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
