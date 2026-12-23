import assert from "node:assert/strict";
import { globSync, mkdirSync, mkdtempSync, realpathSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, relative, resolve } from "node:path";
import test from "node:test";
import { fields, manifest } from "../scripts/companion.mjs";
import { libraries, root } from "../scripts/catalog.mjs";
import { bindingSource, writeBinding } from "../scripts/exportBinding.mjs";

test("upstream exports use only the companion's native sources and package-local imports", (t) => {
  const dir = realpathSync(mkdtempSync(resolve(tmpdir(), "binding-exports-")));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const [name, spec] of Object.entries(fields.libraries)) {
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
    writeBinding(name, pkg);
    const result = JSON.parse(readFileSync(file));
    assert.deepEqual(result.files, ["src", "roku"]);
    assert.equal(result.peerDependencies.react, "*");
    assert.equal(result.peerDependencies["react-native-roku"], manifest("baseline").peerDependencies["react-native-roku"]);
    assert.equal(result.peerDependenciesMeta["react-native-roku"].optional, true);
    assert.deepEqual(result["react-native-roku"], {
      binding: 1,
      ...JSON.parse(JSON.stringify(spec).replaceAll("./" + folder + "/roku/", "./roku/")),
    });
    const exported = resolve(pkg, "roku");
    const expected = new Set();
    for (const path of globSync(["**/*.ts", "**/*.tsx", "LICENSE"], { cwd: source })) {
      if (path === "coverage.ts" || path === "index.tsx") continue;
      expected.add(path);
      const original = readFileSync(resolve(source, path), "utf8");
      for (const [, helper] of original.matchAll(/"\.\.\/\.\.\/expo-shared\/(\w+\.ts)"/g)) {
        expected.add("shared/" + helper);
        expected.add("shared/LICENSE");
      }
      let restored = readFileSync(resolve(exported, path), "utf8")
        .replaceAll(/"\.\/shared\/(classes|errors)\.ts"/g, '"../../expo-shared/$1.ts"');
      if (name === "react-native-video") {
        restored = restored.replaceAll('from "../src/index"', 'from "react-native-video"')
          .replaceAll('from "../src/', 'from "react-native-video/src/');
        if (path === "RCTVideo.tsx") restored = restored.replaceAll('from "./public"', 'from "./index"');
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
