// Patch notes rendered at Vite build time from public/changelog.json + the Korean table (src/landing/siteBuild.ts).
import { describe, expect, test } from 'vitest';
import { renderSiteNotes, type NoteEntry } from '../src/landing/siteBuild.ts';

const entries: NoteEntry[] = Array.from({ length: 12 }, (_, i) => ({
  build: `202612${String(20 - i).padStart(2, '0')}.1`,
  date: `2026-12-${String(20 - i).padStart(2, '0')}`,
  lines: [
    { kind: 'fix', text: `Fix number ${i}` },
    ...(i === 0 ? [{ kind: 'new' as const, text: 'A <new> thing' }] : []),
  ],
}));
const ko = { 'Fix number 0': '수정 0' };

describe('the patch notes render', () => {
  test('newest ten open, the rest folded under note-older', () => {
    const out = renderSiteNotes(entries, ko);
    const open = out.split('<details')[0];
    expect([...open.matchAll(/<article\b/g)]).toHaveLength(10);
    expect(out).toContain('<details class="note-older">');
    for (const entry of entries) expect(out).toContain(`id="v${entry.build}"`);
    for (const entry of entries.slice(10)) expect(out.split('<details')[1]).toContain(entry.build);
  });

  test('new and fixed sections and the Korean line where the table has it', () => {
    const out = renderSiteNotes(entries, ko);
    expect(out).toContain('class="note-k note-new"');
    expect(out).toContain('class="note-k note-fix"');
    expect(out).toContain('<span data-in="ko" lang="ko">수정 0</span>');
  });

  test('HTML in a line is escaped', () => {
    const out = renderSiteNotes(entries, ko);
    expect(out).toContain('A &lt;new&gt; thing');
    expect(out).not.toContain('A <new> thing');
  });
});
