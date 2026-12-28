// Lists and extracts files from a Diablo II: Resurrected install's CASC storage (HOR-492), read-only. The install
// folder (the one holding `.build.info` and `Data/`) is always the last argument:
//   node tools/casc.ts info "<D2R install>"                      the build and the counts
//   node tools/casc.ts list [filter] "<D2R install>"             "size<TAB>local<TAB>name" per file; filter: a substring
//   node tools/casc.ts cat <name> "<D2R install>" > out          one file's bytes to stdout
//   node tools/casc.ts extract <filter> <out dir> "<D2R install>"  files whose name holds filter, under out dir
// Names are CascLib's, e.g. `data:data\global\palette\act1\pal.dat`; '/' works for '\' and case doesn't matter. The
// install is only ever read: output goes where you point it, never into the install.
import { mkdirSync, writeFileSync, writeSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { openCascFolder } from './casc/node.ts';

const args = process.argv.slice(2);
const command = args.shift();
const install = args.pop();
const usage = 'usage: node tools/casc.ts info|list|cat|extract ... "<D2R install>" (see the top of tools/casc.ts)';
if (!command || !install) {
  console.error(usage);
  process.exit(2);
}

const started = performance.now();
const casc = openCascFolder(install);
const openMs = performance.now() - started;
const filterOf = (arg: string | undefined) => arg?.toLowerCase().replace(/\//g, '\\');

if (command === 'info') {
  const files = [...casc.files()];
  console.log(`D2R ${casc.version}, build ${casc.buildConfig['build-name']} (${casc.buildConfig['build-comments'] ?? ''})`);
  console.log(`${files.length} named files, ${files.filter((f) => f.local).length} local; ${casc.indexCount} index entries; opened in ${openMs.toFixed(0)} ms`);
} else if (command === 'list') {
  const filter = filterOf(args[0]);
  const lines: string[] = [];
  for (const file of casc.files()) if (!filter || file.name.toLowerCase().includes(filter)) lines.push(`${file.size}\t${file.local ? 1 : 0}\t${file.name}`);
  writeSync(1, lines.join('\n') + (lines.length ? '\n' : ''));
} else if (command === 'cat') {
  const name = args[0] ?? '';
  const data = casc.read(name);
  if (!data) {
    console.error(casc.file(name) ? `${name}: not in the local storage` : `${name}: no such file`);
    process.exit(1);
  }
  for (let at = 0; at < data.length; ) at += writeSync(1, data, at, data.length - at);
} else if (command === 'extract') {
  const [filterArg, outDir] = args;
  if (!filterArg || !outDir) {
    console.error(usage);
    process.exit(2);
  }
  if (!relative(resolve(install), resolve(outDir)).startsWith('..')) {
    console.error('refusing to write inside the install');
    process.exit(1);
  }
  const filter = filterOf(filterArg)!;
  let count = 0;
  let bytes = 0;
  const t0 = performance.now();
  for (const file of casc.files()) {
    if (!file.local || !file.name.toLowerCase().includes(filter)) continue;
    const data = casc.read(file.name)!;
    const out = join(outDir, ...file.name.replace(':', '\\').split('\\'));
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, data);
    count++;
    bytes += data.length;
  }
  console.error(`${count} files, ${(bytes / 1e6).toFixed(1)} MB in ${((performance.now() - t0) / 1000).toFixed(1)} s`);
} else {
  console.error(usage);
  process.exit(2);
}
casc.close();
