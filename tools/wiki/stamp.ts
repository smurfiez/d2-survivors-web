// node tools/wiki/stamp.ts <build> (HOR-3882): after a live deploy, the release's wiki as published, line by line, into
// src/wiki/published.json, which the next builds' "Changed this build" page compares with (src/wiki/snapshot.ts). The
// maintainer runs it on main once the build is live, and commits the file.
import { writeFileSync } from 'node:fs';
import { ROOT, withWiki } from './load.ts';

const build = process.argv[2];
if (!build || !/^\d{8}\.\d+$/.test(build)) throw new Error('stamp takes the live build, e.g. node tools/wiki/stamp.ts 20261028.1');

await withWiki(({ data, snapshot }) => {
  const lines = snapshot.snapshotOf(data.wikiData());
  writeFileSync(`${ROOT}src/wiki/published.json`, `${JSON.stringify({ build, lines }, null, 1)}\n`);
  console.log(`src/wiki/published.json: build ${build}, ${Object.keys(lines).length} lines. Commit it.`);
});
