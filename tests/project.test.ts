// The project's settings (tools/project.ts, project.json): a new value reaches every form the old one stands in.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { isOptional, isPlaceholder, rewrite, tooPlain, withChanges } from '../tools/project.ts';

const old = { domain: 'game.example', author: 'your-name', socialPage: 'https://social.example/your-name' };

describe('the project settings', () => {
  it('writes a new domain in addresses, hosts, mail and regular expressions', () => {
    const next = withChanges(old, ['domain=my-game.org']);
    expect(rewrite('https://api.game.example/ hello@game.example /x@game\\.example$/', old, next)).toBe('https://api.my-game.org/ hello@my-game.org /x@my-game\\.org$/');
  });

  it('writes it after a line break in a string and in a percent-encoded address', () => {
    const next = withChanges(old, ['domain=my-game.org']);
    expect(rewrite(String.raw`'\ngame.example {' ?to=https%3A%2F%2Fgame.example%2F notgame.example`, old, next)).toBe(String.raw`'\nmy-game.org {' ?to=https%3A%2F%2Fmy-game.org%2F notgame.example`);
  });

  it("changes a page's address whole, without the author's name inside it cutting it", () => {
    const next = withChanges(old, ['author=sam', 'socialPage=https://social.test/other']);
    expect(rewrite('by your-name, https://social.example/your-name', old, next)).toBe('by sam, https://social.test/other');
  });

  it("leaves an address that isn't changed as it was, though the author's name is in it", () => {
    const next = withChanges(old, ['author=sam']);
    const once = rewrite('by your-name, https://social.example/your-name', old, next);
    expect(once).toBe('by sam, https://social.example/your-name');
    expect(rewrite(once, next, withChanges(next, ['socialPage=https://social.test/sam']))).toBe('by sam, https://social.test/sam');
  });

  it('set twice: whole values alone are replaced, and an ordinary word never', () => {
    const first = withChanges(old, ['author=me-2']);
    const text = rewrite('by your-name: some-me-23, Encampment', old, first);
    expect(rewrite(text, first, withChanges(first, ['author=bob']))).toBe('by bob: some-me-23, Encampment');
    const word = withChanges(old, ['author=me']);
    expect(tooPlain(old, word)).toEqual([]);
    expect(tooPlain(word, withChanges(word, ['author=bob']))).toEqual(['author']);
  });

  it('names what everyone needs apart from what a fork may do without', () => {
    expect(['domain', 'operatorName', 'operatorCountry', 'author', 'githubRepository', 'desktopAppId'].some(isOptional)).toBe(false);
    expect(['tipsPage', 'analyticsSiteId', 'macTeamId', 'linearTeamId'].every(isOptional)).toBe(true);
  });

  it('refuses a key it lacks and a value that would break a file', () => {
    expect(() => withChanges(old, ['nope=1'])).toThrow(/Not a setting/);
    expect(() => withChanges(old, ["author=a'b"])).toThrow(/one line/);
    expect(() => withChanges(old, ['domain=https://my-game.org/'])).toThrow(/bare host/);
  });

  it('knows a placeholder, and the files hold what project.json says', () => {
    expect([...Object.values(old), '00000000-0000-4000-8000-000000000001', 'OPERATOR NAME'].every(isPlaceholder)).toBe(true);
    expect(isPlaceholder('my-game.org')).toBe(false);
    const settings = JSON.parse(readFileSync('project.json', 'utf8')) as Record<string, string>;
    expect(readFileSync('src/game/official.ts', 'utf8')).toContain(`OFFICIAL_HOST = '${settings.domain}'`);
    expect(readFileSync('desktop/identity.ts', 'utf8')).toContain(`https://${settings.domain}/download/`);
  });
});
