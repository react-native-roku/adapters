// Parse a bounded selection of integrity-checked sources. Never import upstream code.
import ts from "@typescript/typescript6";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const printer = ts.createPrinter({ removeComments: true });
const print = (source, node) => printer.printNode(ts.EmitHint.Unspecified, node, source);
const targets = {
  "react-native-video": {
    interfaces: ["VideoManagerType", "VideoNativeProps"],
    imports: [
      "src/Video.tsx",
      "src/VideoDecoderProperties.ts",
      "src/types/index.ts",
      "src/specs/NativeVideoManager.ts",
      "lib/index.d.ts",
    ],
  },
  "@react-native-async-storage/async-storage": {
    interfaces: ["Spec"],
    imports: ["src/AsyncStorage.native.ts", "src/NativeAsyncStorageModule.ts"],
  },
};

function inspect(files, spec) {
  const members = new Map(),
    aliases = new Map(),
    dynamic = new Set(),
    found = new Set();
  for (const [path, text] of Object.entries(files)) {
    if (!/\.tsx?$/.test(path)) continue;
    const file = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true);
    if (file.parseDiagnostics.length) throw Error("Could not parse " + path);
    for (const node of file.statements) {
      if (ts.isTypeAliasDeclaration(node)) aliases.set(node.name.text, print(file, node.type));
      if (!ts.isInterfaceDeclaration(node) || !spec.interfaces.includes(node.name.text)) continue;
      found.add(node.name.text);
      for (const member of node.members) {
        if (!member.name || ts.isComputedPropertyName(member.name)) {
          dynamic.add(path + " " + node.name.text);
          continue;
        }
        const id = node.name.text + "." + member.name.getText(file);
        const signature = print(file, member);
        members.set(id, members.has(id) ? members.get(id) + "\n" + signature : signature);
      }
    }
    function visit(node) {
      if (
        ts.isElementAccessExpression(node) &&
        /^(NativeModules|VideoManager|RCTAsyncStorage|NativeVideoManager)$/.test(
          node.expression.getText(file),
        ) &&
        !ts.isStringLiteralLike(node.argumentExpression)
      )
        dynamic.add(path + " " + node.expression.getText(file));
      ts.forEachChild(node, visit);
    }
    visit(file);
  }
  // Include referenced event payloads so changing a type alias cannot hide a regression.
  for (const [id, value] of members) {
    const seen = new Set();
    const include = (text) => {
      for (const token of text.match(/[A-Za-z_$][\w$]*/g) ?? []) {
        if (seen.has(token) || !aliases.has(token)) continue;
        seen.add(token);
        include(aliases.get(token));
      }
    };
    include(value);
    members.set(id, JSON.stringify([value, ...[...seen].sort().map((key) => [key, aliases.get(key)])]));
  }
  return { members, dynamic, found };
}

export function compareContracts(name, before, after) {
  const spec = targets[name];
  const old = inspect(before, spec),
    next = inspect(after, spec);
  const blockers = [],
    review = [];
  for (const path of spec.imports)
    if (!Object.hasOwn(before, path) || !Object.hasOwn(after, path))
      blockers.push("Missing required file " + path);
  for (const key of spec.interfaces)
    if (!old.found.has(key) || !next.found.has(key)) blockers.push("Missing interface " + key);
  for (const [id, text] of old.members) {
    if (!next.found.has(id.split(".")[0])) continue;
    if (!next.members.has(id)) blockers.push("Removed " + id);
    else if (text !== next.members.get(id)) blockers.push("Changed signature " + id);
  }
  for (const id of next.members.keys()) if (!old.members.has(id)) review.push("Added " + id);
  for (const key of next.dynamic) review.push("Dynamic access in " + key);
  return { blockers: blockers.sort(), review: review.sort() };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const { name, before, after } = JSON.parse(readFileSync(0, "utf8"));
  console.log(JSON.stringify(compareContracts(name, before, after)));
}
