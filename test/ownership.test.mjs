import assert from "node:assert/strict";
import test from "node:test";
import { checkRelativeImports, fields } from "../scripts/companion.mjs";
import { libraries } from "../scripts/catalog.mjs";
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
  assert.match(result, /Scoped exceptions .* c/);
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
test("every library, native binding, replacement, private import and permission is reviewed", () => {
  const { rows, exceptions } = inventory();
  assert.deepEqual(exceptions, ["react-native-css-interop"]);
  const reviewed = new Map();
  const replacements = new Set();
  assert.equal(fields.buildPlugin, "./project.mjs");
  for (const [name, row] of Object.entries(rows)) {
    if (row.entry) replacements.add(name);
    for (const part of row.subpaths) replacements.add(name + "/" + part);
    const spec = fields.libraries[name] ?? libraries[name];
    reviewed.set(name, [
      ...Object.entries(spec.nativeModules ?? {}).map(([key, file]) => (file === null ? "absent " : "module ") + key),
      ...Object.entries(spec.nativeComponents ?? {}).map(([key, file]) => (file === null ? "absent view " : "view ") + key),
      ...(row.entry ? ["entry"] : []),
      ...(spec.setup ? ["setup " + spec.setup] : []),
      ...(spec.nativeFiles === false ? ["skip native files"] : []),
      ...(spec.appManifest ? ["app manifest"] : []),
      ...row.subpaths.map((key) => "subpath " + key),
      ...row.files.map((key) => "file " + key),
      ...row.imports.map((key) => "import " + key),
    ]);
  }
  for (const key of Object.keys(paths))
    assert.ok(replacements.has(key), "Type override without matching JavaScript replacement: " + key);
  assert.deepEqual(Object.fromEntries(reviewed), {
    expo: ["skip native files", "file build/async-require/messageSocket"],
    "expo-asset": ["module ExpoAsset", "skip native files"],
    "expo-constants": ["module ExponentConstants", "app manifest"],
    "expo-modules-core": [
      "module ExpoModulesCore",
      "absent ExpoGo", "absent ExpoUpdates", "absent ExpoModulesCoreJSLogger",
      "absent ExpoFontUtils", "absent ExpoObserve", "absent ExpoDevMenu", "absent ExpoAppMetrics",
      "absent NativeModulesProxy", "absent NativeUnimoduleProxy", "absent EXDevLauncher", "absent ExponentKernel",
      "setup ./expo-modules-core/roku/setup.ts", "file build/ts-declarations/global",
    ],
    "expo-linear-gradient": ["view ViewManagerAdapter_ExpoLinearGradient", "file build/NativeLinearGradient"],
    "expo-font": ["module ExpoFontLoader", "file build/ExpoFontLoader", "file build/FontHooks"],
    "expo-crypto": ["module ExpoCrypto", "module ExpoCryptoAES"],
    "expo-document-picker": ["module ExpoDocumentPicker"],
    "expo-linking": ["module ExpoLinking"],
    "expo-secure-store": ["module ExpoSecureStore"],
    "expo-splash-screen": ["module ExpoSplashScreen"],
    "expo-status-bar": ["absent ExpoStatusBar"], // Published preview fixture only.
    "expo-web-browser": ["module ExpoWebBrowser"],
    "@react-native-async-storage/async-storage": ["module RNCAsyncStorage"],
    "react-native-safe-area-context": ["module RNCSafeAreaContext", "view RNCSafeAreaProvider", "view RNCSafeAreaView"],
    "expo-image": ["entry"],
    "react-native-screens": ["entry", "import react-native-screens/src/flags"],
    "react-native-gesture-handler": ["entry", "subpath ReanimatedSwipeable", "subpath Swipeable"],
    "react-native-svg": ["entry", "subpath css"],
    "react-native-video": ["module VideoManager", "view RCTVideo", "import react-native-video/src/specs/NativeVideoManager"],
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
      "entry",
      "subpath build/global-state/getRouteInfoFromState",
      "subpath head", "subpath native-tabs", "subpath react-navigation", "subpath ui", "subpath unstable-native-tabs",
      "import expo-router/build/global-state/getRouteInfoFromState",
      "import expo-router/build/index",
      "import expo-router/build/react-navigation/core/NavigatorTypeContext",
      "import expo-router/build/react-navigation/routers/index",
      "import expo-router/build/ui/TabContext",
    ],
  });
});
