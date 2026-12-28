// The lints that keep the simulation the same on every machine (HOR-1647): what simulation code may not call.
import { readdirSync, readFileSync } from 'node:fs';

/** Each line of `dir`'s .ts files, without its comments, that matches `pattern`, as path:line. */
export function found(dir: string, pattern: RegExp, allowed: Record<string, string>) {
  const out: string[] = [];
  const scan = (at: string) => {
    for (const entry of readdirSync(at, { withFileTypes: true })) {
      const path = `${at}/${entry.name}`;
      const rel = path.slice(dir.length + 1);
      if (Object.keys(allowed).some((a) => (a.endsWith('/') ? rel.startsWith(a) : rel === a))) continue;
      if (entry.isDirectory()) scan(path);
      else if (path.endsWith('.ts'))
        readFileSync(path, 'utf8')
          .split('\n')
          .forEach((line, i) => {
            const code = line.replace(/\/\/.*$/, '').replace(/^\s*(\/\*\*|\*).*$/, '');
            if (pattern.test(code)) out.push(`${rel}:${i + 1}: ${line.trim()}`);
          });
    }
  };
  scan(dir);
  return out;
}
