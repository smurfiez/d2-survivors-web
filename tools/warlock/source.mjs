// Access only the named HD resources from the local installation. No extracted model files on disk.
import { openCascFolder } from '../../tools/casc/node.ts';
import { readGr2 } from '../../.playwright-mcp/warlock-deps/reader/reader.js';
const install = process.argv[2];
if (!install) throw Error('Usage: node tools/warlock/bake.mjs <D2R install folder>');
const casc = openCascFolder(install);
export const dir = 'hd/character/player/warlock/';
export function read(path) {
  const bytes = casc.read('data:data/' + path);
  if (!bytes) throw Error('Missing local asset: ' + path);
  return Buffer.from(bytes);
}
export const load = (p) => readGr2(new Uint8Array(read(p.startsWith('hd/') ? p : dir + p)));
export const version = casc.version;
export const close = () => casc.close();
