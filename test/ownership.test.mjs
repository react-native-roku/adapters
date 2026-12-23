import assert from "node:assert/strict";
import test from "node:test";
import { checkRelativeImports, fields } from "../scripts/companion.mjs";
import paths from "../pilot/paths.json" with { type: "json" };
import { deepImports, inventory, report } from "../scripts/ownership.mjs";

test("source dependencies include imported types and exclude comments and public subpaths", () => {
  const source = `
    import type { VideoRef } from "@org/video/lib/types";
    export { easing } from "motion/src/easing";
    import "motion/next";
    import "react-native-roku/build";
    import "react-native/Libraries/StyleSheet/ReactNativeStyleAttributes";
    import "react-native/src/private/featureflags/ReactNativeFeatureFlags";
    // import "motion/src/unused";
  `;
  assert.deepEqual(deepImports(source, ["@org/video", "motion"]), [
    "@org/video/lib/types",
    "motion/src/easing",
    "react-native/Libraries/StyleSheet/ReactNativeStyleAttributes",
    "react-native/src/private/featureflags/ReactNativeFeatureFlags",
  ]);
});

test("ownership compares identities even when counts stay the same", () => {
  const row = { lines: 12, entry: false, files: [], subpaths: [], imports: ["a/src/new"] };
  const current = { rows: { a: row, b: row }, exceptions: ["c"] };
  const previous = { rows: { a: { ...row, lines: 42, entry: true, imports: ["a/src/old"] }, c: row } };
  const result = report({ base: "f".repeat(40), current, previous });
  assert.match(result, /a .* -30 lines, restored entry, imports changed/);
  assert.match(result, /b .* added/);
  assert.match(result, /c .* removed/);
  assert.match(result, /Outside the companion .* c/);
  assert.doesNotMatch(report({ current }), /added|removed/);
});

test("packed source cannot rely on a fork's unpublished type files", () => {
  const files = new Map([
    ["lib/roku/index.ts", 'import type { Spec } from "../src/NativeModule";'],
    ["lib/roku/other.ts", 'export { default } from "./index.js";'],
  ]);
  assert.throws(() => checkRelativeImports(files), /missing companion file .*NativeModule/);
  files.set("lib/src/NativeModule.d.ts", "export interface Spec {}");
  checkRelativeImports(files);
});

// Compare identities, not totals. Every exception needs a failing operation,
// an owner and a removal test in ARCHITECTURE.md before changing this list.
test("the companion keeps replacements, private imports and startup access within review", () => {
  const { rows, exceptions } = inventory();
  assert.deepEqual(exceptions, ["react-native-css-interop"]);
  const reviewed = {};
  const replacements = new Set();
  assert.equal(fields.buildPlugin, "./project.mjs");
  for (const [name, row] of Object.entries(rows)) {
    if (row.entry) replacements.add(name);
    for (const part of row.subpaths) replacements.add(name + "/" + part);
    const spec = fields.libraries[name];
    const changes = [
      ...(row.entry ? ["entry"] : []),
      ...(spec.setup ? ["setup " + spec.setup] : []),
      ...(spec.nativeFiles === false ? ["skip native files"] : []),
      ...(spec.appManifest ? ["app manifest"] : []),
      ...row.subpaths.map((key) => "subpath " + key),
      ...row.files.map((key) => "file " + key),
      ...row.imports.map((key) => "import " + key),
    ];
    if (changes.length) reviewed[name] = changes;
  }
  for (const key of Object.keys(paths))
    assert.ok(replacements.has(key), "Type override without matching JavaScript replacement: " + key);
  assert.deepEqual(reviewed, {
    expo: ["skip native files", "file build/async-require/messageSocket"],
    "expo-asset": ["skip native files"],
    "expo-constants": ["app manifest"],
    "expo-modules-core": ["setup ./expo-modules-core/roku/setup.ts", "file build/ts-declarations/global"],
    "expo-linear-gradient": ["file build/NativeLinearGradient"],
    "expo-font": ["file build/ExpoFontLoader", "file build/FontHooks"],
    "expo-image": ["entry"],
    "react-native-screens": ["entry", "import react-native-screens/src/flags"],
    "react-native-gesture-handler": ["entry", "subpath ReanimatedSwipeable", "subpath Swipeable"],
    "react-native-svg": ["entry", "subpath css"],
    "react-native-video": ["import react-native-video/src/specs/NativeVideoManager"],
    "react-native-reanimated": [
      "entry",
      "import react-native-reanimated/lib/typescript/index",
      "import react-native-reanimated/src/Easing",
      "import react-native-reanimated/src/animation/spring/springConfigs",
      "import react-native-reanimated/src/interpolation",
      "import react-native-reanimated/src/platform-specific/jsVersion",
    ],
    "react-native-worklets": ["entry", "import react-native-worklets/lib/typescript/index"],
    "expo-file-system": ["entry"],
    "expo-router": [
      "file build/layouts/experimental-stack/ExperimentalStackView",
      "file build/react-navigation/native-stack/views/FontProcessor",
    ],
  });
});
