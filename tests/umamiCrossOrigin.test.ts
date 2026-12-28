// Placeholder analytics (Umami on analytics.example) must not ship in play/index.html;
// play/index.html should only load same-origin module scripts and never external http(s) script tags.
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';

describe('play/index.html external script check', () => {
  const page = readFileSync('play/index.html', 'utf8');

  test('does not load placeholder analytics.example script', () => {
    expect(page).not.toContain('analytics.example');
    expect(page).not.toContain('00000000-0000-4000-8000-000000000007');
  });

  test('has no external http(s) <script src=...> tags', () => {
    const sources = [...page.matchAll(/<script[^>]*\ssrc="([^"]+)"/g)].map((m) => m[1]);
    expect(sources.every((src) => !/^https?:\/\//.test(src))).toBe(true);
  });
});
