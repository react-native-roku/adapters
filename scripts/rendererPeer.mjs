import assert from "node:assert/strict";
import ts from "@typescript/typescript6";
import introductions from "../compatibility/binding-names.json" with { type: "json" };
import { developmentRenderer } from "./catalog.mjs";

// Use the source spelling, before TypeScript erases types or renames imports.
// Namespace imports and computed access can use any export of that entry.
export function rendererImports(path, text) {
  const names = new Set();
  const file = ts.createSourceFile(path, text, ts.ScriptTarget.Latest);
  function visit(node) {
    let source;
    let imported = [];
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
      source = node.moduleSpecifier;
      const clause = node.importClause;
      if (clause?.name) imported.push("default");
      const bindings = clause?.namedBindings ?? node.exportClause;
      if (bindings?.elements) {
        for (const spec of bindings.elements) imported.push((spec.propertyName ?? spec.name).text);
      } else if (bindings || ts.isExportDeclaration(node)) imported.push("*");
    } else if (ts.isImportTypeNode(node)) {
      source = node.argument.literal;
      let property = node.qualifier;
      while (property && ts.isQualifiedName(property)) property = property.left;
      imported.push(property?.text ?? "*");
    } else if (ts.isCallExpression(node) &&
      (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
        (ts.isIdentifier(node.expression) && node.expression.text === "require"))) {
      source = node.arguments[0];
      imported.push("*");
    } else if (ts.isExternalModuleReference(node)) {
      source = node.expression;
      imported.push("*");
    }
    if (source && ts.isStringLiteralLike(source) && /^react-native-roku(?:\/|$)/.test(source.text)) {
      for (const name of imported) names.add(source.text + "#" + name);
    }
    ts.forEachChild(node, visit);
  }
  visit(file);
  return names;
}

// The ledger follows release order, including earlier React Native minors.
// Never advertise another minor just because all the imports are old.
export function rendererPeer(files, ledger = introductions, version = developmentRenderer.version) {
  const [major, minor] = version.split(".");
  const line = major + "." + minor + ".";
  const required = new Set();
  for (const [path, bytes] of files) {
    if (!/\.[cm]?[jt]sx?$/.test(path)) continue;
    for (const name of rendererImports(path, bytes.toString())) required.add(name);
  }
  let floor = line + "0";
  const namespaces = new Set([...required].filter((name) => name.endsWith("#*")));
  for (const [since, exports] of Object.entries(ledger)) {
    for (const key of exports) {
      const wildcard = key.slice(0, key.lastIndexOf("#")) + "#*";
      const used = required.delete(key);
      if (!used && !namespaces.has(wildcard)) continue;
      required.delete(wildcard);
      if (since.startsWith(line)) floor = since;
    }
  }
  assert.equal(required.size, 0, "Unknown renderer imports: " + [...required].join(", "));
  return ">=" + floor + " <" + major + "." + (Number(minor) + 1) + ".0-0";
}
