// The shared site chrome details: a signed-in account's label survives a language switch, the slate chrome tokens
// win over the setup page's own body palette, and class names match the game's Korean.
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { takesSiteLine } from '../src/landing/site.ts';

const siteCss = readFileSync('src/landing/site.css', 'utf8');
const leaderboardTs = readFileSync('src/landing/leaderboard.ts', 'utf8');
const ko = JSON.parse(readFileSync('src/game/lang/ko.json', 'utf8')) as Record<string, string>;

describe('the shared chrome', () => {
  test("a signed-in account name is not replaced by the page's Sign in line on a language switch", () => {
    expect(takesSiteLine({ t: 'navSignIn' })).toBe(true);
    expect(takesSiteLine({ t: 'navSignIn', signedIn: '1' })).toBe(false);
    expect(takesSiteLine({ signedIn: '1' })).toBe(false);
    expect(takesSiteLine({})).toBe(false);
  });

  test('the bar and footer keep the slate type and colours on the setup page', () => {
    const rule = /\.site-bar,\s*\.site-footer\s*\{([^}]*)\}/.exec(siteCss)?.[1] ?? '';
    expect(rule).toContain('--text: #cfd2d0');
    expect(rule).toContain('--dim: #9aa5ae');
    expect(rule).toContain("--text-font: 'Alegreya Sans'");
    expect(rule).toContain("--title-font: 'Inknut Antiqua'");
    expect(siteCss).toMatch(/:lang\(ko\)\s+\.site-bar,\s*:lang\(ko\)\s+\.site-footer\s*\{/);
  });

  test("the leaderboard names the Warlock as the game does in Korean", () => {
    expect(ko.Warlock).toBe('악마술사');
    expect(leaderboardTs).toContain("warlock: { en: 'Warlock', ko: '악마술사' }");
    expect(leaderboardTs).not.toContain('워록');
  });
});
