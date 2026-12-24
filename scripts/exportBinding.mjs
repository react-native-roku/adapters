// Export an existing native binding into a clean, local checkout of its upstream tag.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { basename, dirname, resolve } from "node:path";
import { fields, libraryClass } from "./companion.mjs";
import { checkoutTag, hostTools } from "./exportCheckout.mjs";
import { fileRoles } from "./ownership.mjs";
import { rendererPeer } from "./rendererPeer.mjs";
import { libraries, packages, root } from "./catalog.mjs";

export function bindingSource(name) {
  const spec = fields.libraries[name];
  assert.ok(Object.hasOwn(fields.libraries, name), "Unknown binding " + name);
  const { platform } = fileRoles(name, spec);
  assert.ok(libraryClass(name, spec) === "binding" || Object.keys(platform).length,
    "Only native bindings and platform files can be exported: " + name);
  const folder = basename(name);
  const directory = resolve(root, Object.hasOwn(libraries, name) ? "adapters" : "pilot", folder, "roku");
  const {files = {}, ...rest} = spec;
  const declaration = { binding: fields.binding, ...rest };
  const variants = new Map(Object.entries(files).map(([key, file]) =>
    [file.slice(("./" + folder + "/roku/").length), platform[key]]));
  for (const kind of ["nativeModules", "nativeComponents"]) {
    if (!spec[kind]) continue;
    declaration[kind] = Object.fromEntries(Object.entries(spec[kind]).map(([key, path]) =>
      [key, path.replace("./" + folder + "/roku/", "./roku/")]));
  }
  return { declaration, directory, variants };
}

export function packageDirectory(name, checkout) {
  const repo = packages[name].repo;
  const workspace = repo === "expo" || repo === "react-native-gesture-handler";
  const directory = workspace ? resolve(checkout, "packages", name)
    : repo === "async-storage" ? resolve(checkout, "packages/default-storage")
    : checkout;
  assert.equal(realpathSync(directory), directory);
  return directory;
}

export function writeBinding(name, directory) {
  const { declaration, directory: source, variants } = bindingSource(name);
  const file = resolve(directory, "package.json");
  assert.equal(realpathSync(file), file);
  const text = readFileSync(file, "utf8");
  const pkg = JSON.parse(text);
  assert.equal(pkg.name, name);
  assert.ok(!Object.hasOwn(pkg, "react-native-roku") && !existsSync(resolve(directory, "roku")),
    "Upstream already contains Roku code");
  const native = Boolean(declaration.nativeModules || declaration.nativeComponents);
  const files = new Map();
  for (const [sourcePath, target] of variants) {
    // Shared replacements are never proposed upstream.
    if (!target) continue;
    assert.ok(/^src\/(?:[\w-]+\/)*[\w-]+\.roku\.tsx?$/.test(target));
    const dest = resolve(directory, target);
    assert.equal(realpathSync(dirname(dest)), dirname(dest));
    const stem = dest.split(".roku.")[0];
    assert.ok(["web","ios","android","native"].some(platform =>
      [".tsx",".ts"].some(ext=>existsSync(stem+"."+platform+ext))), "No upstream platform sibling for " + target);
    const data = readFileSync(resolve(source,sourcePath),"utf8");
    writeFileSync(dest,data,{flag:"wx"});
    files.set(target,data);
  }
  const variantsWritten = [...files.keys()];
  if (!native) return variantsWritten;
  pkg["react-native-roku"] = declaration;
  if (pkg.files && !pkg.files.includes("roku")) pkg.files.push("roku");

  const write = (path, data) => {
    files.set(path,data);
    const destination = resolve(directory, "roku", path);
    mkdirSync(dirname(destination), { recursive: true });
    writeFileSync(destination, data, { flag: "wx" });
  };
  const shared = new Set();
  mkdirSync(resolve(directory, "roku"));
  const tracked = execFileSync("git", ["ls-files", "-z", "--", "*.ts", "*.tsx", "LICENSE"],
    { cwd: source, encoding: "utf8" }).split("\0").filter(Boolean);
  assert.ok(tracked.includes("LICENSE"), "Missing binding license");
  for (const path of tracked) {
    // The companion's type alias points back to the installed Expo package.
    // The library itself should correct the original declaration.
    if (name === "expo-image" && path === "public.d.ts") continue;
    // Coverage metadata belongs to the companion.
    if (variants.has(path) || path.endsWith("coverage.ts")) continue;
    let data = readFileSync(resolve(source, path), "utf8");
    data = data.replaceAll(/"\.\.\/\.\.\/expo-shared\/(\w+\.ts)"/g, (_, helper) => {
      shared.add(helper);
      return '"./shared/' + helper + '"';
    });
    if (name === "react-native-video") {
      data = data.replaceAll(/from (["'])react-native-video\/src\//g, "from $1../src/");
    }
    write(path, data);
  }
  if (shared.size) {
    for (const path of [...shared, "LICENSE"])
      write("shared/" + path, readFileSync(resolve(root, "adapters/expo-shared", path)));
  }
  // The upstream TypeScript build emits only src to lib. Keep the separate
  // platform sources out of that build and the renderer peer optional.
  const config = resolve(directory, "tsconfig.json");
  if (name === "react-native-video" && existsSync(config)) {
    assert.equal(realpathSync(config), config);
    const text = readFileSync(config, "utf8");
    const { compilerOptions, exclude } = JSON.parse(text);
    if (compilerOptions?.rootDir === "./src" && !exclude?.includes("roku")) {
      assert.ok(Array.isArray(exclude) && text.includes('"exclude": ['),
        "Review the upstream tsconfig before exporting");
      writeFileSync(config, text.replace('"exclude": [', '"exclude": ["roku", '));
    }
  }
  const peer = "react-native-roku";
  (pkg.peerDependencies ??= {})[peer] = rendererPeer(files, undefined, undefined, fields.binding);
  (pkg.peerDependenciesMeta ??= {})[peer] = { optional: true };
  writeFileSync(file, JSON.stringify(pkg, null, text.match(/\n([ \t]+)"/)?.[1] ?? 2) + "\n");
  return variantsWritten;
}

if (import.meta.main) {
  const [name, tag, checkout, modules, ...extra] = process.argv.slice(2);
  assert.ok(name && tag && !extra.length, "pnpm export:binding LIBRARY TAG [CHECKOUT [NODE_MODULES]]");
  bindingSource(name);
  const cwd = realpathSync(checkout ?? checkoutTag(name,tag));
  const git = (...args) => execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
  const ref = "refs/tags/" + tag;
  git("check-ref-format", ref);
  assert.equal(git("rev-parse", "--show-toplevel"), cwd, "Supply the checkout root");
  assert.equal(git("rev-parse", "HEAD"), git("rev-parse", "--verify", ref + "^{commit}"), "Expected " + tag);
  assert.equal(git("status", "--porcelain", "--untracked-files=all"), "", "Checkout must be clean");
  const directory = packageDirectory(name, cwd);
  const dependencies = realpathSync(modules ?? hostTools());
  const req = createRequire(resolve(dependencies, "../package.json"));
  req.resolve("react-native-roku/testing/binding");
  const variants = writeBinding(name, directory);
  execFileSync(process.execPath, [resolve(root, "test/export/host.mjs"), dependencies, ...variants],
    { cwd: directory, stdio: "inherit" });
  if (!checkout) git("add", "--", ".");
  console.log("Exported", name, tag, git("rev-parse", "HEAD"), directory);
}
