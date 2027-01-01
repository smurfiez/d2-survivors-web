// Phones are not a platform (the owner, 30 Nov): the text players read never names them. This holds the changelog,
// its pending fragments, the translations, the website's and the wiki's words to it, in English, Korean and Chinese.
// The Android app is the one exception: "Android" may name it, while phone, mobile, iPhone, iPad and tablet stay banned.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { expect, test } from 'vitest';

const root = fileURLToPath(new URL('..', import.meta.url));

// "Tablet" alone is the site's stone tablets, so only the Korean and Chinese words for one count.
const DEVICE = /\b(phones?|smartphones?|iphones?|ipads?|mobile)\b|휴대폰|핸드폰|태블릿|모바일|아이폰|아이패드|手机|手機|平板|行動裝置|移动设备/i;

const files = (dir: string, ext: string): string[] =>
  existsSync(join(root, dir)) ? readdirSync(join(root, dir)).filter((f) => f.endsWith(ext)).map((f) => `${dir}/${f}`) : [];

const PLAYER_TEXT = [
  'public/changelog.json',
  ...files('changes', '.json'),
  'src/game/lang/ko.json',
  'src/game/lang/zh.json',
  'src/game/lang/zh-TW.json',
  ...files('src/wiki/pages', '.ts'),
  'src/landing/faq.ts',
  'src/landing/home.ts',
  'src/landing/siteText.ts',
  'index.html',
  'public/download/index.html',
];

test.each(PLAYER_TEXT.filter((f) => existsSync(join(root, f))))('%s never names phones or tablets', (file) => {
  const hits = readFileSync(join(root, file), 'utf8')
    .split('\n')
    .map((line, i) => [i + 1, line] as const)
    // The fork's title-menu entry PLAY ON MOBILE is deliberate (and its translations say mobile).
    .filter(([, line]) => !line.includes('"PLAY ON MOBILE"'))
    .filter(([, line]) => DEVICE.test(line))
    .map(([n, line]) => `${n}: ${line.trim().slice(0, 160)}`);
  expect(hits).toEqual([]);
});
