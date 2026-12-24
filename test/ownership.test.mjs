import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { execFileSync } from "node:child_process";
import { checkRelativeImports, fields, supportInventory } from "../scripts/companion.mjs";
import { libraries, plan, root } from "../scripts/catalog.mjs";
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
  // This correction only narrows two declarations missing from Expo's JS.
  // The installed namespace test tells us when Expo starts shipping them.
  const { "expo-image": images, "#expo-image-types": upstream, ...overrides } = paths;
  assert.deepEqual(images, ["./expo-image/roku/public.d.ts"]);
  assert.deepEqual(upstream, ["../../expo-image/build/index.d.ts"]);
  for (const key of Object.keys(overrides))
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
    "expo-image": ["module ExpoImage", "view ViewManagerAdapter_ExpoImage"],
    "react-native-screens": ["view RNSScreenStack"],
    "react-native-gesture-handler": ["module RNGestureHandlerModule"],
    "react-native-svg": ["entry", "subpath css"],
    "react-native-video": ["module VideoManager", "view RCTVideo", "import react-native-video/src/specs/NativeVideoManager"],
    "expo-file-system": ["module FileSystem"],
    "expo-router": [
      "file build/layouts/experimental-stack/ExperimentalStackView",
      "file build/react-navigation/native-stack/views/FontProcessor",
    ],
  });
});

test("the packed inventory includes only active libraries and accounts for their owned code", () => {
  const tracked = execFileSync("git", ["ls-files", "-z", "--", "adapters", "pilot"], {cwd: root, encoding: "utf8"});
  const files = new Map(tracked.split("\0").filter(Boolean).map((path) => [
    path.slice(path.indexOf("/") + 1), readFileSync(resolve(root, path)),
  ]));
  const actual = supportInventory(files, "baseline");
  const { rows } = inventory();
  const { peers } = plan("baseline", "rn", true);
  assert.deepEqual(Object.keys(actual), Object.keys(fields.libraries));
  assert.equal(actual["expo-linear-gradient"].class, "platform file");
  assert.equal(actual["expo-font"].platformLines, 20);
  assert.equal(actual["expo-font"].replacementLines, 54);
  for (const [name, row] of Object.entries(actual)) {
    const source = rows[name];
    assert.deepEqual([...Object.keys(row.platformFiles), ...row.replacementFiles].sort(), source.files);
    assert.equal(row.class, source.entry || row.replacementFiles.length || source.subpaths.length
      ? "replacement" : row.platformLines ? "platform file" : "binding");
    assert.ok(row.platformLines + row.replacementLines <= row.lines);
    assert.equal(row.replacementLines > 0, row.class === "replacement");
    assert.equal(row.lines, source.lines);
    assert.equal(row.tested, peers[name]);
    assert.deepEqual(row.privateImports, source.imports);
  }
});
