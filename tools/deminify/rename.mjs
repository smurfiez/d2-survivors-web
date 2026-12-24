// Scope-aware renaming for a minified ES module, single pass.
// Renames short local bindings (1-2 chars, minifier-mangled) and import aliases to
// readable, unique names. Imported/exported *public* names are never changed, so
// cross-chunk imports keep resolving.
//
// Unlike Babel's scope.rename(), this does not re-traverse a scope per binding:
// renames are computed from scope.bindings once, then applied in one visit over
// every identifier (which is what makes 1 MB chunks tractable).
import { parse } from "@babel/parser";
import traverser from "@babel/traverse";
import generateModule from "@babel/generator";

const traverse = traverser.default ?? traverser;
const generate = generateModule.default ?? generateModule;

const SHORT = (name) => name.length <= 2 && !name.startsWith("__");

const moduleStem = (source) => {
  if (!source || !source.startsWith(".")) return null;
  const base = source.split("/").pop().replace(/\.js$/, "");
  const stem = base.split("-")[0].replace(/[^A-Za-z0-9_$]/g, "_");
  return /^[A-Za-z_$]/.test(stem) ? stem : null;
};

function kindPrefix(declPath) {
  const n = declPath.node;
  if (n.type === "FunctionDeclaration" || n.type === "FunctionExpression" ||
      n.type === "ArrowFunctionExpression") return "fn";
  if (n.type === "ClassDeclaration" || n.type === "ClassExpression") return "Cls";
  const init = n.init;
  if (init) {
    if (init.type === "NewExpression" && init.callee.type === "Identifier") {
      const c = init.callee.name;
      return c.length > 2 && /^[A-Za-z]/.test(c) ? c[0].toLowerCase() + c.slice(1) : "inst";
    }
    if (init.type === "ArrayExpression") return "arr";
    if (init.type === "ObjectExpression") return "obj";
    if (init.type === "StringLiteral" || init.type === "TemplateLiteral") return "str";
    if (init.type === "NumericLiteral") return "num";
    if (init.type === "FunctionExpression" || init.type === "ArrowFunctionExpression") return "fn";
  }
  return "v";
}

/** Rename mangled bindings in `code` (ES module). Returns the rewritten source. */
export function renameBindings(code) {
  const ast = parse(code, {
    sourceType: "module",
    allowAwaitOutsideFunction: true,
    plugins: ["topLevelAwait", "dynamicImport", "importMeta", "importAttributes", "explicitResourceManagement"],
  });

  // Every identifier present anywhere in the file: generated names must avoid all of them.
  const taken = new Set();
  traverse(ast, {
    Identifier(p) { taken.add(p.node.name); },
  });
  let counter = 0;
  const fresh = (base) => {
    let name = base;
    while (taken.has(name)) name = `${base}_${++counter}`;
    taken.add(name);
    return name;
  };

  // 1. Decide every rename: binding identifier node -> new name.
  //    (scope.bindings is left keyed by the old names, so lookups by old name
  //    keep working throughout the rename pass below.)
  const renames = new Map();
  traverse(ast, {
    Scopable(scopePath) {
      for (const [oldName, binding] of Object.entries(scopePath.scope.bindings)) {
        if (!SHORT(oldName)) continue;
        let next;
        if (binding.kind === "module") {
          const spec = binding.path.node;
          const source = binding.path.parentPath?.node?.source?.value;
          const stem = moduleStem(source);
          if (!stem) continue;
          const imported = spec.type === "ImportNamespaceSpecifier" ? "ns"
            : spec.type === "ImportDefaultSpecifier" ? "default"
            : spec.imported?.name ?? "default";
          next = fresh(`${stem}_${imported}`);
        } else {
          next = fresh(`${kindPrefix(binding.path)}${++counter}`);
        }
        renames.set(binding.identifier, next);
      }
    },
  });

  // 2. Apply: rename binding identifiers and their references in one traversal.
  traverse(ast, {
    Identifier(p) {
      const parent = p.parentPath;
      // Public module names are never renamed: `export { local as exported }`
      // and `import { imported as local }` keep the imported/exported side.
      if (parent?.isExportSpecifier() && p.key === "exported") return;
      if (parent?.isImportSpecifier() && p.key === "imported") return;
      // A binding declaration node: matched directly, because scope.getBinding()
      // at a function declaration can resolve to an inner shadowing binding.
      let next = renames.get(p.node);
      if (!next) {
        const name = p.node.name;
        if (!SHORT(name)) return;
        const binding = p.scope.getBinding(name);
        if (!binding) return;
        next = renames.get(binding.identifier);
        if (!next) return;
        // Binding/assignment targets (e.g. `t = x`) are not "referenced
        // identifiers" in Babel, but they must be renamed too. Property keys
        // and other non-binding, non-reference positions stay untouched.
        if (!p.isReferencedIdentifier() && !p.isBindingIdentifier()) return;
      }
      p.node.name = next;
      // { a } shorthand would change the property key: expand it instead.
      if (parent?.isObjectProperty() && p.key === "value" && parent.node.shorthand) {
        parent.node.shorthand = false;
      }
    },
  });

  return generate(ast, { comments: true, jsescOption: { minimal: true } }).code;
}
