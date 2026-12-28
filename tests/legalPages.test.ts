// The privacy and legal pages as the owner approved them (HOR-7092, 9 Nov): no draft marker left, both languages,
// no word players must not read, and "Last updated" either opening day's placeholder or a date (tools/opening-date.ts).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { DATED_PAGES, datedPage, PLACEHOLDER, writtenDate } from '../tools/opening-date.ts';

const ROOT = join(import.meta.dirname, '..');
const read = (page: string) => readFileSync(join(ROOT, page), 'utf8');
/** One language's half of a page, its tags out. */
const half = (html: string, lang: 'en' | 'ko') => {
  const start = html.indexOf(`<div data-in="${lang}" lang="${lang}">`);
  expect(start).toBeGreaterThan(0);
  const end = lang === 'en' ? html.indexOf('<div data-in="ko"', start) : html.indexOf('</article>', start);
  return html.slice(start, end).replace(/<[^>]+>/g, ' ');
};

describe('the privacy and legal pages', () => {
  test.each(DATED_PAGES)('%s: no draft left, in either language', (page) => {
    expect(read(page)).not.toMatch(/\[DRAFT|DRAFT \(/);
  });

  test.each(DATED_PAGES)('%s: "Last updated" is opening day’s placeholder or a date, in both languages', (page) => {
    const head = /<span data-in="en">Last updated: ([^<]+)<\/span><span data-in="ko" lang="ko">최종 업데이트: ([^<]+)<\/span>/.exec(read(page));
    expect(head).not.toBeNull();
    const [, en, ko] = head!;
    if (en === PLACEHOLDER.en) expect(ko).toBe(PLACEHOLDER.ko);
    else {
      expect(en).toMatch(/^\d{1,2} [A-Z][a-z]+ \d{4}$/);
      expect(ko).toMatch(/^\d{4}년 \d{1,2}월 \d{1,2}일$/);
    }
  });

  test.each(DATED_PAGES)('%s: no word players must not read', (page) => {
    const text = read(page).replace(/<[^>]+>/g, ' ').toLowerCase();
    for (const word of ['realm', 'ladder', 'battle.net']) expect(text).not.toContain(word);
  });

  test('the owner’s answers stand in both languages: age 16, the log’s 2 years, names, losses, the law, transfers', () => {
    const privacy = read('privacy/index.html');
    const legal = read('legal/index.html');
    for (const html of [privacy, legal]) {
      expect(half(html, 'en')).toContain('16 and over');
      expect(half(html, 'ko')).toContain('16세 이상');
    }
    expect(privacy).not.toMatch(/under 14|14세 미만/);
    expect(half(privacy, 'en')).toContain('The log is kept 2 years');
    expect(half(privacy, 'ko')).toContain('2년간 보관');
    expect(half(privacy, 'en')).toContain('standard contractual clauses and the EU-US Data Privacy Framework');
    expect(half(privacy, 'ko')).toContain('EU 표준계약조항과 EU-미국 데이터 프라이버시 프레임워크');
    expect(privacy.match(/https:\/\/www\.cloudflare\.com\/cloudflare-customer-dpa\//g)).toHaveLength(2);
    // Korea's PIPA: the transfers' table on the Korean page, and the privacy contact as a role.
    const ko = half(privacy, 'ko');
    for (const to of ['Cloudflare, Inc.', 'Google LLC', 'Discord Inc.']) expect(ko).toContain(to);
    expect(ko).toMatch(/개인정보 보호책임자:\s*D2 Survivors 운영자/);
    expect(privacy.slice(privacy.indexOf('개인정보 보호책임자'))).toContain('hello@d2survivors.example');
    expect(half(legal, 'en')).toContain('A moderator can reset one that does to a generic name');
    expect(half(legal, 'ko')).toContain('일반적인 이름으로 초기화');
    expect(half(legal, 'en')).toContain('up to 30 days old');
    expect(half(legal, 'ko')).toContain('최대 30일');
    expect(half(legal, 'en')).toContain('the law of OPERATOR COUNTRY');
    expect(half(legal, 'ko')).toContain('OPERATOR COUNTRY의 법');
  });

  test('opening day dates both languages, and refuses a page already dated or a day that isn’t one', () => {
    expect(writtenDate('2026-11-11')).toEqual({ en: '11 November 2026', ko: '2026년 11월 11일' });
    expect(writtenDate('2026-02-30')).toBeNull();
    expect(writtenDate('11/11/2026')).toBeNull();
    const page = `<p>Last updated: ${PLACEHOLDER.en}</p><p>최종 업데이트: ${PLACEHOLDER.ko}</p>`;
    expect(datedPage(page, '2026-11-11')).toBe('<p>Last updated: 11 November 2026</p><p>최종 업데이트: 2026년 11월 11일</p>');
    expect(() => datedPage(datedPage(page, '2026-11-11'), '2026-11-12')).toThrow(/already dated/);
    expect(() => datedPage(page, 'soon')).toThrow(/isn't a day/);
  });
});
