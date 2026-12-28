// The game's English as its source writes it (HOR-404): every string and template string in src/game and src/main.ts
// that reads like words, a template's `${}` as `*`. tests/koreanCoverage.test.ts holds each to a Korean translation.
import { readdirSync, readFileSync } from 'node:fs';
import { parseAst } from 'rolldown/parseAst';
import { fileURLToPath } from 'node:url';

/** The repo's root, with a trailing slash. */
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const text = (path: string) => new TextDecoder().decode(readFileSync(path));

/** What's plainly code, not words: ids, paths, CSS, key codes, camelCase names. */
function codeLike(s: string) {
  return (
    /^[a-z0-9_.\-/:#*]+$/.test(s) ||
    /[{}<>=;\\]|\.(json|png|webp|m4a|css|ts|js|svg|woff2)\b|^https?:|^#[0-9a-f]{3,8}$/.test(s) ||
    /^[a-z]+[A-Z][A-Za-z0-9]*$/.test(s) ||
    /^(rgba?|url|translate|scale|rotate|var|blur|drop-shadow|clamp|calc|min|max)\(/.test(s) ||
    /^(bold |italic )?\d+px /.test(s)
  );
}

interface Node {
  type: string;
  start?: number;
  [key: string]: unknown;
}

/** The English texts, each with where it's first written (file:line). */
export function gameText(): Map<string, string> {
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = `${dir}/${entry.name}`;
      if (entry.isDirectory()) walk(path);
      // The dev-only gallery and probes, and the translator's own words.
      else if (entry.name.endsWith('.ts') && !/gallery|balanceProbe|viewportProbe/.test(entry.name) && !path.includes('/game/lang/')) files.push(path);
    }
  };
  walk(`${ROOT}src/game`);
  files.push(`${ROOT}src/main.ts`);

  const texts = new Map<string, string>();
  for (const file of files) {
    const code = text(file);
    const at = (n: Node) => `${file.slice(ROOT.length)}:${code.slice(0, n.start ?? 0).split('\n').length}`;
    const add = (raw: string, n: Node) => {
      const words = raw.replace(/\s+/g, ' ').trim();
      const letters = words.replace(/\*/g, '').match(/[A-Za-z]/g)?.length ?? 0;
      if (letters >= 2 && !codeLike(words) && /[A-Z ]/.test(words) && !texts.has(words)) texts.set(words, at(n));
    };
    const visit = (n: unknown, parent: Node | null, key: string | null) => {
      if (!n || typeof n !== 'object') return;
      if (Array.isArray(n)) {
        for (const child of n) visit(child, parent, key);
        return;
      }
      const node = n as Node;
      if (/^(ImportDeclaration|ExportAllDeclaration|TSLiteralType|TSTypeAnnotation|TSTypeAliasDeclaration|TSInterfaceDeclaration)$/.test(node.type)) return;
      if (node.type === 'Literal' && typeof node.value === 'string') {
        const skip =
          (parent?.type === 'Property' && key === 'key') ||
          (parent?.type === 'MemberExpression' && key === 'property') ||
          (parent?.type === 'BinaryExpression' && /[=!]==?/.test(String(parent.operator))) ||
          parent?.type === 'SwitchCase';
        if (!skip) add(node.value, node);
      } else if (node.type === 'TemplateLiteral') {
        const quasis = node.quasis as { value: { cooked: string | null; raw: string } }[];
        add(quasis.map((q) => q.value.cooked ?? q.value.raw).join('*'), node);
      }
      for (const [k, child] of Object.entries(node)) if (k !== 'type' && k !== 'start' && k !== 'end') visit(child, node, k);
    };
    visit(parseAst(code, { lang: 'ts' }), null, null);
  }
  return texts;
}
