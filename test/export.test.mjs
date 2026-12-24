import assert from "node:assert/strict";
import { globSync, mkdirSync, mkdtempSync, realpathSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, relative, resolve } from "node:path";
import test from "node:test";
import { fields } from "../scripts/companion.mjs";
import { libraries, root } from "../scripts/catalog.mjs";
import { bindingSource, packageDirectory, writeBinding } from "../scripts/exportBinding.mjs";

test("upstream exports use only the companion's native sources and package-local imports", (t) => {
  const dir = realpathSync(mkdtempSync(resolve(tmpdir(), "binding-exports-")));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const [name, spec] of Object.entries(fields.libraries)) {
    if (spec.files && ["expo","expo-linear-gradient","expo-font","expo-router"].includes(name)) continue;
    if (spec.entry || spec.files || spec.subpaths) {
      assert.throws(() => bindingSource(name), /Only native bindings/);
      continue;
    }
    const folder = basename(name);
    const source = resolve(root, name in libraries ? "adapters" : "pilot", folder, "roku");
    const pkg = resolve(dir, folder);
    mkdirSync(pkg);
    const file = resolve(pkg, "package.json");
    writeFileSync(file, JSON.stringify({ name, files: ["src"], peerDependencies: { react: "*" } }));
    const tsconfig = resolve(pkg,"tsconfig.json");
    if (name === "react-native-video")
      writeFileSync(tsconfig, '{"compilerOptions":{"rootDir":"./src"},"exclude": ["lib"]}');
    writeBinding(name, pkg);
    if (name === "react-native-video")
      assert.deepEqual(JSON.parse(readFileSync(tsconfig)).exclude,["roku","lib"]);
    const result = JSON.parse(readFileSync(file));
    assert.deepEqual(result.files, ["src", "roku"]);
    assert.equal(result.peerDependencies.react, "*");
    assert.equal(result.peerDependencies["react-native-roku"], name === "react-native-video" ? ">=0.88.4-rc.2 <0.89.0-0" : ">=0.88.4-rc.1 <0.89.0-0");
    assert.equal(result.peerDependenciesMeta["react-native-roku"].optional, true);
    assert.deepEqual(result["react-native-roku"], {
      binding: 1,
      ...JSON.parse(JSON.stringify(spec).replaceAll("./" + folder + "/roku/", "./roku/")),
    });
    const exported = resolve(pkg, "roku");
    const expected = new Set();
    for (const path of globSync(["**/*.ts", "**/*.tsx", "LICENSE"], { cwd: source })) {
      if (name === "expo-image" && path === "public.d.ts") continue;
      if (path === "coverage.ts") continue;
      expected.add(path);
      const original = readFileSync(resolve(source, path), "utf8");
      for (const [, helper] of original.matchAll(/"\.\.\/\.\.\/expo-shared\/(\w+\.ts)"/g)) {
        expected.add("shared/" + helper);
        expected.add("shared/LICENSE");
      }
      let restored = readFileSync(resolve(exported, path), "utf8")
        .replaceAll(/"\.\/shared\/(classes|errors)\.ts"/g, '"../../expo-shared/$1.ts"');
      if (name === "react-native-video") {
        restored = restored.replaceAll(/from (["'])\.\.\/src\//g, "from $1react-native-video/src/");
      }
      assert.equal(restored, original, name + "/" + path);
    }
    for (const path of expected) {
      if (path.startsWith("shared/") && path !== "shared/warn.ts")
        assert.deepEqual(readFileSync(resolve(exported, path)), readFileSync(resolve(root, "adapters/expo-shared", basename(path))));
    }
    assert.deepEqual(new Set(globSync("**/*", { cwd: exported, withFileTypes: true })
      .filter((entry) => entry.isFile()).map((entry) => relative(exported, resolve(entry.parentPath, entry.name)))), expected);
    assert.throws(() => writeBinding(name, pkg), /already contains/);
  }
});

test("export platform choices as upstream siblings without overwriting shared files", t => {
  const root = realpathSync(mkdtempSync(resolve(tmpdir(), "platform-exports-")));
  t.after(() => rmSync(root, {recursive:true,force:true}));
  for (const [name, sibling] of Object.entries({
    expo: "async-require/messageSocket.native.ts",
    "expo-linear-gradient": "NativeLinearGradient.ios.tsx",
    "expo-font": "ExpoFontLoader.web.ts",
    "expo-router": "react-navigation/native-stack/views/FontProcessor.native.tsx",
  })) {
    if (!fields.libraries[name]?.files) continue;
    const pkg = resolve(root,name);
    const path = resolve(pkg,"src",sibling);
    mkdirSync(dirname(path),{recursive:true});
    writeFileSync(path,"original");
    writeFileSync(resolve(pkg,"package.json"),JSON.stringify({name,version:"1.0.0"}));
    const written = writeBinding(name,pkg);
    assert.equal(readFileSync(path,"utf8"),"original");
    const variants=globSync("src/**/*.roku.*",{cwd:pkg});
    assert.deepEqual(written, variants);
    assert.deepEqual(variants,["src/"+sibling.replace(/\.(?:native|ios|web)\./,".roku.")]);
    assert.equal(globSync("roku/**/FontHooks.ts",{cwd:pkg}).length,0);
    const exportedField = JSON.parse(readFileSync(resolve(pkg,"package.json")))["react-native-roku"];
    assert.equal(exportedField?.files,undefined);
  }
});

test("exports target the package inside an upstream workspace", (t) => {
  const checkout = realpathSync(mkdtempSync(resolve(tmpdir(), "workspace-")));
  t.after(() => rmSync(checkout, { recursive: true, force: true }));
  for (const [name, path] of [
    ["react-native-gesture-handler", "packages/react-native-gesture-handler"],
    ["expo-linear-gradient", "packages/expo-linear-gradient"],
    ["@react-native-async-storage/async-storage", "packages/default-storage"],
    ["react-native-screens", "."],
  ]) {
    const directory = resolve(checkout, path);
    mkdirSync(directory, { recursive: true });
    assert.equal(packageDirectory(name, checkout), directory);
  }
});
