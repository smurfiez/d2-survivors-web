/**
 * Node's Math against headless Chrome's (HOR-513): 20,000 inputs to each function, in each engine, and how many answers
 * differ (with the first). Node 22's V8 and Chrome 140's differ by a unit in the last place in sin, cos and pow on a few
 * percent of inputs; the rest agree. Node 26's and Chrome 156's on tan, exp, log, atan2 and more as well (HOR-1167).
 * What the simulation's own math works around (src/game/simMath.ts, HOR-1651; seed.ts --pin-math puts it in Math's
 * place): its functions, probed again after the engines' own, must all agree.
 *
 * Usage: node tools/harness/headless/mathprobe.ts [--port 16650]
 */
import { launch, sleep } from '../../video/browser.ts';
import { fdlibm } from '../../../src/game/simMath.ts';

const portAt = process.argv.indexOf('--port');
const port = portAt >= 0 ? Number(process.argv[portAt + 1]) : 16650;
const probe = () => {
  let s = 12345;
  const r = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
  const out: Record<string, string[]> = {};
  const fns: Record<string, (a: number, b: number) => number> = {
    tanw: (a) => Math.tan(a * 2000 - 1000), expw: (a) => Math.exp(a * 1400 - 700), logw: (a) => Math.log(a * 1e9 + 1e-9), atan2w: (a, b) => Math.atan2(a * 1e4 - 5e3, b * 1e4 - 5e3), sin: (a) => Math.sin(a * 20 - 10), cos: (a) => Math.cos(a * 20 - 10), tan: (a) => Math.tan(a * 3), atan2: (a, b) => Math.atan2(a - 0.5, b - 0.5), atan: (a) => Math.atan(a * 10 - 5),
    exp: (a) => Math.exp(a * 10 - 5), log: (a) => Math.log(a * 100 + 0.001), pow: (a, b) => Math.pow(a * 10, b * 3), powi: (a) => (a * 10) ** 2, hypot: (a, b) => Math.hypot(a * 100 - 50, b * 100 - 50),
    sqrt: (a) => Math.sqrt(a * 1000), cbrt: (a) => Math.cbrt(a * 1000), log2: (a) => Math.log2(a * 100 + 0.01), log10: (a) => Math.log10(a * 100 + 0.01), asin: (a) => Math.asin(a * 2 - 1), acos: (a) => Math.acos(a * 2 - 1), sinh: (a) => Math.sinh(a), expm1: (a) => Math.expm1(a), log1p: (a) => Math.log1p(a),
  };
  for (const [name, f] of Object.entries(fns)) {
    const diffs: string[] = [];
    for (let i = 0; i < 20000; i++) { const a = r(), b = r(); diffs.push(String(f(a, b))); }
    out[name] = diffs;
  }
  return out;
};
const node = probe();
const b = await launch({ port, width: 400, height: 300, scale: 1, gpu: false, name: 'mathprobe' });
await b.cdp.send('Page.navigate', { url: 'about:blank' });
await sleep(500);
const chrome = await b.cdp.evaluate(`(${probe.toString()})()`);
const agent = await b.cdp.evaluate('navigator.userAgent');
// The same again with the simulation's functions in both (simMath.ts, as --pin-math pins them): sin, cos, atan, atan2,
// exp, log, pow, hypot.
Object.assign(Math, fdlibm());
const nodePinned = probe();
const chromePinned = await b.cdp.evaluate(`Object.assign(Math, (${fdlibm.toString()})()); (${probe.toString()})()`);
await b.close();
const PINNED = new Set(['sin', 'cos', 'atan', 'atan2', 'atan2w', 'exp', 'expw', 'log', 'logw', 'pow', 'powi', 'hypot']);
let parted = 0;
for (const [label, a, c] of [['native', node, chrome], ['pinned', nodePinned, chromePinned]] as const) {
  console.log(`-- ${label}`);
  for (const name of Object.keys(a)) {
    if (label === 'pinned' && !PINNED.has(name)) continue;
    const n = a[name].filter((v, i) => v !== c[name][i]).length;
    const i = a[name].findIndex((v, i) => v !== c[name][i]);
    if (label === 'pinned' && n) parted++;
    console.log(name, n, i >= 0 ? `${a[name][i]} vs ${c[name][i]}` : '');
  }
}
console.log(`Node ${process.version} (V8 ${process.versions.v8}) against ${agent}`);
console.log(parted ? `${parted} pinned functions part: --pin-math runs won't be the same to the bit` : 'The pinned functions agree to the bit.');
process.exit(parted ? 1 : 0);
