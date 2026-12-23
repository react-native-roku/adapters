import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { library } from "./testSupport.mjs";
import { names } from "../../../adapters/react-native-safe-area-context/roku/coverage.ts";

const root = join(
  dirname(fileURLToPath(import.meta.url)),
  "../../../adapters/react-native-safe-area-context",
);
import libraries from "../../../adapters/libraries.json" with { type: "json" };
const lib = library();
const section = libraries["react-native-safe-area-context"];
const manifest = JSON.parse(lib.read("package.json"));
test("companion provides bindings and upstream provides the entry", () => {
  assert.equal(manifest.name, "react-native-safe-area-context");
  assert.equal(manifest["react-native-roku"], undefined);
  assert.deepEqual(Object.keys(section).sort(), ["nativeComponents", "nativeModules"]);
  assert.equal(manifest["react-native"].replace(/^\.\//, ""), "src/index.tsx");
  assert.ok(lib.read("src/index.tsx").length > 0);
});

test("every declared path starts with ./react-native-safe-area-context/roku/ and exists", () => {
  for (const group of ["nativeModules", "nativeComponents"])
    for (const [name, path] of Object.entries(section[group])) {
      assert.ok(path.startsWith("./react-native-safe-area-context/roku/"), `${group} ${name}: ${path}`);
      assert.ok(existsSync(join(root, "..", path)), `${group} ${name}: ${path} is missing`);
    }
});

test("the declared names are exactly the native names the coverage file classifies", () => {
  const declared = [...Object.keys(section.nativeModules), ...Object.keys(section.nativeComponents)].sort();
  assert.deepEqual(declared, Object.keys(names).sort());
});

test("the installed library matches the companion peer", () => {
  assert.equal(
    (process.env.ROKU_COMPANION_NAME === "@react-native-roku/adapters" ? "~" : "") + manifest.version,
    JSON.parse(
      readFileSync(join(process.cwd(), "node_modules", process.env.ROKU_COMPANION_NAME, "package.json")),
    ).peerDependencies[lib.name],
  );
});

test("the Roku files import only react, react-native, and this package's own files", () => {
  for (const file of readdirSync(join(root, "roku")).filter((name) => /\.tsx?$/.test(name))) {
    const source = readFileSync(join(root, "roku", file), "utf8");
    for (const match of source.matchAll(/^(?:import|export)\b[^;]*?from\s+["']([^"']+)["']/gms)) {
      const specifier = match[1];
      assert.ok(
        specifier === "react" || specifier === "react-native" || /^\.\/[\w.]+\.tsx?$/.test(specifier),
        `${file} imports ${specifier}`,
      );
    }
  }
});
