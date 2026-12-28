// npm run skill-chart [-- --stamp <version>]: the skill-evolutions chart the Discord pins (HOR-1260), rebuilt from this
// checkout into tools/skill-chart/out/ (git-ignored: the art is Diablo II's). The extractor reads the game through
// Vitest (tests/skillChart.test.ts), then art.ts cuts the T panel's art (ImageMagick and cwebp), page.ts writes the
// page and check.ts checks it without a browser. Then it says whether the page differs from the published one
// (published.json). After a live deploy, run it on main. If it changed, republish to the same link (docs/release.md,
// "The skill chart"), then run it again with --stamp and the version the publish gave, and commit published.json and
// published-data.json, the published page's text that the next page's "What's new" compares against (snapshot.ts).
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildArt } from './art.ts';
import { checkPage } from './check.ts';
import { buildPage } from './page.ts';
import { snapshotText } from './snapshot.ts';

const OUT = fileURLToPath(new URL('out/', import.meta.url));
const PUBLISHED = fileURLToPath(new URL('published.json', import.meta.url));
const PUBLISHED_DATA = fileURLToPath(new URL('published-data.json', import.meta.url));
const args = process.argv.slice(2);
const at = args.indexOf('--stamp');
const stamp = at >= 0 ? Number(args[at + 1]) : null;
if (at >= 0 && !(stamp > 0)) throw new Error('--stamp takes the version the publish gave, e.g. --stamp 3');

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
const root = fileURLToPath(new URL('../../', import.meta.url));
const vitest = spawnSync('npx', ['vitest', 'run', 'tests/skillChart.test.ts', '--silent=false', '--reporter=dot'], { cwd: root, stdio: 'inherit', env: { ...process.env, SKILL_CHART: OUT } });
if (vitest.status !== 0 || !existsSync(`${OUT}evolutions.json`)) throw new Error('the extractor failed (tests/skillChart.test.ts)');
const data = JSON.parse(readFileSync(`${OUT}evolutions.json`, 'utf8'));
const art = buildArt(OUT);
const page = buildPage(OUT);
const check = checkPage(OUT);
if (check.problems.length) {
  console.log(`${check.problems.length} problem(s) in the page:`);
  for (const p of check.problems.slice(0, 40)) console.log(' -', p);
  process.exit(1);
}
console.log(check.summary);
console.log(`art: ${art.files.length} files, ${(art.total / 1024).toFixed(0)} KB; findings.md: ${page.findings} lines`);
if (page.news) console.log(`What's new since Version ${page.news.since.version}: ${page.news.groups.map((g) => `${g.name} ${g.items.length}`).join(', ') || 'nothing'}`);

const published = JSON.parse(readFileSync(PUBLISHED, 'utf8'));
if (stamp) {
  const next = { ...published, version: stamp, build: data.build, commit: data.commit.slice(0, 8), hash: page.hash, published: new Date().toISOString().slice(0, 10) };
  writeFileSync(PUBLISHED, `${JSON.stringify(next, null, 2)}\n`);
  writeFileSync(PUBLISHED_DATA, snapshotText({ ...page.snapshot, version: stamp }));
  console.log(`\npublished.json and published-data.json: Version ${stamp}, build ${data.build}, commit ${next.commit}. Commit them.`);
} else if (page.hash === published.hash) {
  console.log(`\nUnchanged since the published Version ${published.version} (build ${published.build}): nothing to republish.`);
} else {
  console.log(`\nCHANGED since the published Version ${published.version} (build ${published.build}). Republish it to the same link:`);
  console.log(`  ${published.url}`);
  console.log(`  page:  tools/skill-chart/out/skill-evolutions.html`);
  console.log(`  files: ${art.files.map((f) => f.path).join(', ')} (each from tools/skill-chart/out/<path>)`);
  console.log('then: npm run skill-chart -- --stamp <the version the publish gave>, and commit published.json and published-data.json.');
}
