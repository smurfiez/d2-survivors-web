// Verify deminified D2 Survivors web bundle chunks against the originals.
//
//   node tools/deminify/verify.mjs [--out <dir>] [--orig <dir>]
//
// For every .js chunk, checks:
//   1. both original and deminified parse as ESM
//   2. exported public names are identical
//   3. imported specifiers (source, default/namespace/named) are identical
//   4. informational count of remaining 1-2 char local bindings
// Exits 1 on any parse error or mismatch.
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "@babel/parser";
import traverser from "@babel/traverse";

const traverse = traverser.default ?? traverser;

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const argv = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = argv.indexOf(name);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : fallback;
};
const OUT = path.resolve(repoRoot, arg("--out", "work/deminified/web"));
const ORIG = path.resolve(repoRoot, arg("--orig", "extracted/desktop/dist/web"));

const PARSER_OPTIONS = {
  sourceType: "module",
  allowAwaitOutsideFunction: true,
  plugins: [
    "topLevelAwait",
    "dynamicImport",
    "importMeta",
    "importAttributes",
    "explicitResourceManagement",
  ],
};

const SHORT = (name) => name.length <= 2 && !name.startsWith("__");

async function jsFiles(dir, base = dir) {
  const out = [];
  const entries = await fs.readdir(dir, { withFileTypes: true });
  entries.sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...await jsFiles(p, base));
    else if (entry.name.endsWith(".js")) out.push(path.relative(base, p));
  }
  return out;
}

async function readFileStable(file) {
  // One retry: a concurrent deminify run may be mid-write (truncated file).
  let source;
  let lastErr;
  for (let attempt = 0; attempt < 2; attempt++) {
    source = await fs.readFile(file, "utf8");
    try {
      return { source, ast: parse(source, PARSER_OPTIONS) };
    } catch (err) {
      lastErr = err;
      if (attempt === 0) await new Promise((r) => setTimeout(r, 300));
    }
  }
  throw lastErr;
}

function patternNames(node, out) {
  if (!node) return;
  switch (node.type) {
    case "Identifier":
      out.push(node.name);
      break;
    case "ObjectPattern":
      for (const prop of node.properties) {
        if (prop.type === "RestElement") patternNames(prop.argument, out);
        else patternNames(prop.value, out);
      }
      break;
    case "ArrayPattern":
      for (const el of node.elements) patternNames(el, out);
      break;
    case "AssignmentPattern":
      patternNames(node.left, out);
      break;
    case "RestElement":
      patternNames(node.argument, out);
      break;
    default:
      break;
  }
}

function specName(node) {
  if (!node) return "";
  if (node.type === "Identifier") return node.name;
  if (node.type === "StringLiteral") return node.value;
  return String(node.name ?? node.value ?? "");
}

function analyze(ast) {
  const exports = new Set();
  const exportAll = new Set();
  const imports = new Set();
  let shortBindings = 0;
  const shortNames = new Set();

  for (const node of ast.program.body) {
    if (node.type === "ImportDeclaration") {
      const source = node.source.value;
      if (node.specifiers.length === 0) imports.add(JSON.stringify([source, "side-effect", ""]));
      for (const spec of node.specifiers) {
        if (spec.type === "ImportDefaultSpecifier") {
          imports.add(JSON.stringify([source, "default", "default"]));
        } else if (spec.type === "ImportNamespaceSpecifier") {
          imports.add(JSON.stringify([source, "namespace", "*"]));
        } else if (spec.type === "ImportSpecifier") {
          imports.add(JSON.stringify([source, "named", specName(spec.imported)]));
        }
      }
    } else if (node.type === "ExportNamedDeclaration") {
      if (node.declaration) {
        const decl = node.declaration;
        if (decl.type === "VariableDeclaration") {
          for (const d of decl.declarations) {
            const names = [];
            patternNames(d.id, names);
            for (const n of names) exports.add(n);
          }
        } else if (decl.type === "FunctionDeclaration" || decl.type === "ClassDeclaration") {
          if (decl.id) exports.add(decl.id.name);
        }
      }
      for (const spec of node.specifiers) {
        if (spec.type === "ExportSpecifier") {
          exports.add(specName(spec.exported));
        } else if (spec.type === "ExportNamespaceSpecifier") {
          exports.add(specName(spec.exported));
        } else if (spec.type === "ExportDefaultSpecifier") {
          exports.add(specName(spec.exported));
        }
      }
    } else if (node.type === "ExportDefaultDeclaration") {
      exports.add("default");
    } else if (node.type === "ExportAllDeclaration") {
      if (node.exported) exports.add(specName(node.exported));
      else exportAll.add(node.source.value);
    }
  }

  traverse(ast, {
    Scopable(p) {
      for (const name of Object.keys(p.scope.bindings)) {
        if (SHORT(name)) {
          shortBindings++;
          shortNames.add(name);
        }
      }
    },
  });

  return { exports, exportAll, imports, shortBindings, shortNames };
}

function diffSets(a, b) {
  const onlyA = [...a].filter((x) => !b.has(x)).sort();
  const onlyB = [...b].filter((x) => !a.has(x)).sort();
  return { onlyA, onlyB };
}

let files;
try {
  files = await jsFiles(ORIG);
} catch (err) {
  console.error(`cannot read --orig ${ORIG}: ${err.message}`);
  process.exit(1);
}
let outFiles = [];
if (await fs.access(OUT).then(() => true, () => false)) {
  outFiles = await jsFiles(OUT);
}
const outSet = new Set(outFiles);
const origSet = new Set(files);

let parseFailures = 0;
let exportMismatches = 0;
let importMismatches = 0;
let missingFiles = 0;
let extraFiles = 0;
let shortTotal = 0;
const shortByFile = [];
const problems = [];

for (const rel of files) {
  if (!outSet.has(rel)) {
    missingFiles++;
    problems.push(`MISSING out/${rel}`);
    continue;
  }
  const origPath = path.join(ORIG, rel);
  const outPath = path.join(OUT, rel);
  let orig, demin;
  try {
    orig = await readFileStable(origPath);
  } catch (err) {
    parseFailures++;
    problems.push(`PARSE orig/${rel}: ${err.message}`);
    continue;
  }
  try {
    demin = await readFileStable(outPath);
  } catch (err) {
    parseFailures++;
    problems.push(`PARSE out/${rel}: ${err.message}`);
    continue;
  }
  const a = analyze(orig.ast);
  const b = analyze(demin.ast);

  const exportDiff = diffSets(a.exports, b.exports);
  const allDiff = diffSets(a.exportAll, b.exportAll);
  if (exportDiff.onlyA.length || exportDiff.onlyB.length || allDiff.onlyA.length || allDiff.onlyB.length) {
    exportMismatches++;
    const parts = [];
    if (exportDiff.onlyA.length) parts.push(`missing exports [${exportDiff.onlyA.join(", ")}]`);
    if (exportDiff.onlyB.length) parts.push(`extra exports [${exportDiff.onlyB.join(", ")}]`);
    if (allDiff.onlyA.length) parts.push(`missing export* [${allDiff.onlyA.join(", ")}]`);
    if (allDiff.onlyB.length) parts.push(`extra export* [${allDiff.onlyB.join(", ")}]`);
    problems.push(`EXPORT ${rel}: ${parts.join("; ")}`);
  }

  const importDiff = diffSets(a.imports, b.imports);
  if (importDiff.onlyA.length || importDiff.onlyB.length) {
    importMismatches++;
    const parts = [];
    if (importDiff.onlyA.length) parts.push(`missing imports ${importDiff.onlyA.map((x) => JSON.stringify(JSON.parse(x))).join(", ")}`);
    if (importDiff.onlyB.length) parts.push(`extra imports ${importDiff.onlyB.map((x) => JSON.stringify(JSON.parse(x))).join(", ")}`);
    problems.push(`IMPORT ${rel}: ${parts.join("; ")}`);
  }

  shortTotal += b.shortBindings;
  if (b.shortBindings > 0) shortByFile.push({ rel, count: b.shortBindings, names: [...b.shortNames].sort().slice(0, 12) });
}

for (const rel of outFiles) {
  if (!origSet.has(rel)) {
    extraFiles++;
    problems.push(`EXTRA out/${rel}`);
  }
}

if (problems.length) {
  for (const p of problems.slice(0, 60)) console.log(p);
  if (problems.length > 60) console.log(`... and ${problems.length - 60} more problems`);
  console.log("");
}

console.log(`checked ${files.length} js chunks (orig ${files.length}, out ${outFiles.length})`);
console.log(`parse failures: ${parseFailures}`);
console.log(`export mismatches: ${exportMismatches}`);
console.log(`import mismatches: ${importMismatches}`);
console.log(`missing/extra files: ${missingFiles}/${extraFiles}`);
console.log(`remaining 1-2 char local bindings: ${shortTotal} total across ${shortByFile.length} files (informational)`);
for (const s of shortByFile.sort((x, y) => y.count - x.count).slice(0, 10)) {
  console.log(`  ${s.count.toString().padStart(5)}  ${s.rel}  [${s.names.join(", ")}]`);
}

const failed = parseFailures + exportMismatches + importMismatches + missingFiles + extraFiles;
process.exit(failed ? 1 : 0);
