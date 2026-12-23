// Inspect the consumer's actual import namespace. Type-only re-exports must
// never be mistaken for JavaScript values, even when the source is a class.
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { createRequire } from "node:module";

export function checkAPIs(root, packages, companion) {
  const req = createRequire(resolve(root, "package.json"));
  const ts = req("@typescript/typescript6");
  const { library } = req("react-native-roku/build/project").prepareLibraryBindings(root);
  // An original package stays in the API checks after we retire its last binding.
  const projects = Object.keys(packages).sort();
  assert.equal(projects.length, 25);
  const entries = new Map(library.entries);
  const options = ts.parseJsonConfigFileContent(
    {
      extends: companion
        ? companion + "/tsconfig.json"
        : "./node_modules/react-native-roku/tsconfig.consumer.json",
      compilerOptions: { types: ["react"] },
    },
    ts.sys,
    root,
  ).options;
  // Still exercise every former Router override after returning it to Expo.
  const installed = new Set(companion ? [
    "expo-router", "expo-router/head", "expo-router/ui", "expo-router/react-navigation",
    "expo-router/native-tabs", "expo-router/unstable-native-tabs",
    "expo-router/build/global-state/getRouteInfoFromState",
    "expo-router/build/global-state/internalNavigationEvents",
  ] : []);
  const video = companion ? companion + "/video" : "react-native-video";
  const names = [...new Set([...projects, ...entries.keys(), ...installed, video])];
  const routerChecks = [];
  const probe = resolve(root, "public-names.ts");
  const importsByName = names.map((name, i) => `import * as api${i} from "${name}";`);
  // These are values the host can observe, including a mounted hook and ref.
  const api = (name) => "api" + names.indexOf(name);
  const files = api("expo-file-system"),
    router = api("expo-router");
  writeFileSync(
    probe,
    [
      ...importsByName,
      `
type HostMembers = {
  router: typeof ${router}.router;
  hook: ReturnType<typeof ${router}.useRouter>;
  FileMode: typeof ${files}.FileMode;
  File: typeof ${files}.File;
  filePrototype: ${files}.File;
  Animated: typeof ${api("react-native-reanimated")}.default;
  video: ${api(video)}.RokuVideoRef;
};`,
    ].join("\n"),
  );
  const runtime = names.map((name) => {
    if (installed.has(name)) {
      assert.ok(!entries.has(name), "Unexpected Router replacement " + name);
      return req.resolve(name);
    }
    if (companion && name === video) return req.resolve(video);
    if (entries.has(name)) return entries.get(name);
    const dir = resolve(root, "node_modules", name);
    const pkg = JSON.parse(readFileSync(resolve(dir, "package.json")));
    if (typeof pkg["react-native"] !== "string") return req.resolve(name);
    const path = resolve(dir, pkg["react-native"]);
    if (ts.sys.fileExists(path)) return path;
    // Video publishes "src/index" without the TypeScript extension.
    const file = ts.resolveModuleName(path, probe, options, ts.sys).resolvedModule;
    assert.ok(file && !file.resolvedFileName.endsWith(".d.ts"), "Missing React Native source " + path);
    return file.resolvedFileName;
  });
  const program = ts.createProgram([probe, ...runtime], { ...options, allowJs: true });
  const checker = program.getTypeChecker(),
    source = program.getSourceFile(probe);
  const contracts = checker.getTypeAtLocation(source.statements[names.length]);
  const members = {};
  for (const symbol of contracts.getProperties()) {
    const type = checker.getTypeOfSymbolAtLocation(symbol, source);
    const keys = type
      .getProperties()
      .filter(
        (member) =>
          !(member.flags & ts.SymbolFlags.Optional) &&
          !(member.declarations ?? []).some(
            (d) => ts.getCombinedModifierFlags(d) & (ts.ModifierFlags.Private | ts.ModifierFlags.Protected),
          ),
      );
    assert.ok(keys.length || symbol.name === "File", "Missing member declarations for " + symbol.name);
    assert.ok(!(type.flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown)), symbol.name);
    members[symbol.name] = keys.map((key) => key.name);
  }
  assert.equal(Object.keys(members).length, 7);
  writeFileSync(resolve(root, "host-members.json"), JSON.stringify(members));
  const imports = [];
  let failed = false,
    count = 0;
  for (const [i, name] of names.entries()) {
    const identifier = source.statements[i].importClause.namedBindings.name;
    const namespace = checker.getTypeAtLocation(identifier);
    const declared = namespace
      .getProperties()
      .filter((s) => !checker.getTypeOnlyAliasDeclaration(s))
      .map((s) => s.name);
    if (installed.has(name)) {
      // SWC exposes values through getters. Check the runtime namespace in
      // each built app instead of approximating its exports with source regexes.
      assert.ok(!(namespace.flags & ts.TypeFlags.Any) && declared.length, name);
      routerChecks.push(
        importsByName[i],
        `for (const key of ${JSON.stringify(declared)}) if (!Object.hasOwn(api${i}, key)) throw Error("${name} missing " + key);`,
      );
      count += declared.length;
      continue;
    }
    const file = program.getSourceFile(runtime[i]);
    const symbol = file && checker.getSymbolAtLocation(file);
    if ((!symbol && name !== "react-native-css-interop") || namespace.flags & ts.TypeFlags.Any) {
      console.error("Missing public module", name, !!symbol);
      failed = true;
      continue;
    }
    const actual =
      name === "react-native-css-interop"
        ? commonJSExports(runtime[i])
        : new Set(
            checker
              .getExportsOfModule(symbol)
              .filter((s) => {
                if (checker.getTypeOnlyAliasDeclaration(s)) return false;
                const origin = s.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(s) : s;
                return !!(origin.flags & ts.SymbolFlags.Value) && !!origin.valueDeclaration;
              })
              .map((s) => s.name),
          );
    const missing = declared.filter((key) => !actual.has(key));
    if (missing.length) {
      console.error(name, "missing", missing.join(", "));
      failed = true;
    }
    for (const key of declared)
      imports.push(`export { ${key} as value${count++} } from ${JSON.stringify(name)};`);
  }
  if (companion) writeFileSync(resolve(root, "router-exports.ts"), routerChecks.join("\n"));
  assert.ok(!failed, "Public declarations and packed JavaScript disagree");
  console.log(
    "Checked",
    projects.length,
    "package roots,",
    names.length - projects.length,
    "subpaths and",
    count,
    "value exports",
  );
  return imports;
}

// The CSS Interop package publishes CommonJS compiled by TypeScript.
function commonJSExports(file) {
  const source = readFileSync(file, "utf8");
  const values = new Set([...source.matchAll(/\bexports\.(\w+)\s*=/g)].map((m) => m[1]));
  for (const [, path] of source.matchAll(/__exportStar\(require\("([.][^"]+)"\), exports\)/g)) {
    for (const value of commonJSExports(createRequire(file).resolve(path))) values.add(value);
  }
  return values;
}
