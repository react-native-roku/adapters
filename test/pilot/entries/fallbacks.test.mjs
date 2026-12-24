import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { join } from "node:path";
import test from "node:test";

const modules = process.env.EXPO_NODE_MODULES;
const req = createRequire(join(modules, "../package.json"));
const provider = join(modules, process.env.ROKU_COMPANION_NAME);
const { resolveAdapter } = req("react-native-roku/build");
// Resolve each entry from the consumer's installed companion. Test real calls
// in the shared JavaScript runtime without a native screen or media session.
const libraries = req(join(provider, "package.json"))["react-native-roku"].libraries;
const picker = libraries["expo-document-picker"];
assert.equal(picker.entry, undefined);
const factory = join(provider, picker.nativeModules.ExpoDocumentPicker);
const entries = {
  images: "expo-image",
};
const source = Object.entries(entries)
  .map(
    ([symbol, name]) =>
      "export * as " + symbol + " from " + JSON.stringify(join(provider, libraries[name].entry)) + ";",
  )
  .join("\n") + `
  export * as navigation from "expo-router/build/react-navigation/routers/index";
  export { default as createPicker } from ${JSON.stringify(factory)};
  export function loadPicker() { return require("expo-document-picker"); }
`;
const { outputFiles } = req("esbuild").buildSync({
  stdin: { contents: source, resolveDir: modules },
  alias: {
    "react-native": resolveAdapter("react-native"),
    // Exercise Expo's real module lookup without booting the whole Expo app.
    expo: join(modules, "expo-modules-core/build/requireNativeModule.js"),
  },
  bundle: true,
  platform: "node",
  format: "esm",
  write: false,
});
const { navigation, createPicker, loadPicker, images } = await import(
  "data:text/javascript;base64," + Buffer.from(outputFiles[0].text + "\n//# sourceURL=packed-fallback-tests.mjs").toString("base64")
);

test("the installed picker delegates to the Roku module and rejects unavailable selections", async (t) => {
  const native = createPicker();
  const get = t.mock.method(native, "getDocumentAsync");
  const saved = globalThis.expo;
  try {
    globalThis.expo = { modules: { ExpoDocumentPicker: native } };
    const api = loadPicker();
    await assert.rejects(api.getDocumentAsync({ type: "text/plain" }), { code: "ERR_UNAVAILABLE" });
    assert.equal(get.mock.callCount(), 1);
  } finally {
    if (saved === undefined) delete globalThis.expo;
    else globalThis.expo = saved;
  }
});

test("Image rejects a missing source and reports unavailable cache controls", async () => {
  await assert.rejects(images.Image.loadAsync(undefined), /needs a source with a URI/);
  assert.equal(await images.Image.clearDiskCache(), false);
  assert.equal(await images.Image.clearMemoryCache(), false);
});

// Load the installed React Native entry with the same private imports as a Roku app.
assert.equal(libraries["react-native-screens"].entry, undefined);
const root = join(modules, "..");
const { rokuPlugin } = req("react-native-roku/build/esbuild");
const gesture = libraries["react-native-gesture-handler"];
assert.equal(gesture.entry, undefined);
assert.equal(gesture.subpaths, undefined);
const modulePath = join(provider, gesture.nativeModules.RNGestureHandlerModule);
const stock = await req("esbuild").build({
  absWorkingDir: root,
  stdin: { contents: `
    export { createElement, Fragment } from "react";
    export { createNativeRoot, NativeInput } from "react-native-roku";
    export { Pressable, findNodeHandle } from "react-native";
    export { RecordingSceneGraph } from "react-native-roku/testing";
    import { registerNativeModule } from "react-native-roku/native";
    import createModule from ${JSON.stringify(modulePath)};
    export const native = createModule();
    registerNativeModule("RNGestureHandlerModule", () => native);
    export const gestures = require("react-native-gesture-handler");
    export const swipeable = require("react-native-gesture-handler/ReanimatedSwipeable");
    export { State as upstreamState } from "react-native-gesture-handler/src/State";
    export { Directions as upstreamDirections } from "react-native-gesture-handler/src/Directions";
    export * as screens from "react-native-screens";
    export * as upstreamFlags from "react-native-screens/src/flags";
  `, resolveDir: root },
  plugins: [rokuPlugin({ root })],
  // Reanimated schedules work after mount. Give this Node bundle a frame
  // clock like the SDK runtime's, without installing globals on other tests.
  banner: { js: "const requestAnimationFrame = fn => setTimeout(() => fn(performance.now()), 16), cancelAnimationFrame = clearTimeout;" },
  define: { __DEV__: "false", "process.env.NODE_ENV": '"production"' },
  bundle: true,
  format: "esm",
  jsx: "automatic",
  platform: "neutral",
  mainFields: ["react-native", "module", "main"],
  write: false,
  metafile: true,
});
assert.ok(Object.keys(stock.metafile.inputs).some(file => file.endsWith("react-native-screens/src/index.tsx")));
assert.ok(Object.keys(stock.metafile.inputs).some(file => file.endsWith("react-native-gesture-handler/src/index.ts")));
const { screens, upstreamFlags, gestures, swipeable, upstreamState, upstreamDirections, native,
  createElement, Fragment, createNativeRoot, NativeInput, Pressable, findNodeHandle, RecordingSceneGraph } = await import(
  "data:text/javascript;base64," + Buffer.from(stock.outputFiles[0].text + "\n//# sourceURL=upstream-native.mjs").toString("base64")
);

test("Screens keeps native freezing off on unsupported platforms", () => {
  const initial = [screens.screensEnabled(), screens.freezeEnabled()];
  try {
    screens.enableScreens(!initial[0]);
    assert.deepEqual([screens.screensEnabled(), screens.freezeEnabled()], [!initial[0], initial[1]]);
    screens.enableFreeze(!initial[1]);
    assert.equal(screens.freezeEnabled(), false);
  } finally {
    screens.enableScreens(initial[0]);
    screens.enableFreeze(initial[1]);
  }
});

test("the installed Gesture Handler owns states and directions", () => {
  assert.equal(gestures.State, upstreamState);
  assert.equal(gestures.Directions, upstreamDirections);
  assert.equal(typeof swipeable.default, "function");
  assert.equal(native.installUIRuntimeBindings(), false);
});

test("touch handlers attach to a live child, leave remote focus and Select alone, then detach", async (t) => {
  const attach = t.mock.method(native, "attachGestureHandler");
  const drop = t.mock.method(native, "dropGestureHandler");
  const input = new NativeInput();
  const root = createNativeRoot(new RecordingSceneGraph(), {
    viewport: { width: 640, height: 360 },
    text: { prepare() {}, metrics: () => ({ lineHeight: 20, width: text => text.length * 7 }) },
    input,
  });
  const events = [];
  const tap = gestures.Gesture.Tap().runOnJS(true).onEnd(() => events.push("touch"));
  assert.equal(tap.then, undefined);
  assert.equal(await Promise.resolve(tap), tap);
  const ref = { current: null };
  try {
    root.render(createElement(gestures.GestureHandlerRootView, null,
      createElement(gestures.GestureDetector, { gesture: tap },
        createElement(Pressable, {
          ref, nativeID: "action", style: { width: 100, height: 50 },
          onPress: () => events.push("select"), onFocus: () => events.push("focus"),
        }))));
    await root.whenCommitted();
    root.flush();
    const tag = findNodeHandle(ref.current);
    assert.ok(tag > 0);
    assert.deepEqual(attach.mock.calls[0].arguments.slice(0, 2), [tap.handlerTag, tag]);
    input.observeFocus("action", true);
    await root.whenCommitted();
    assert.equal(input.focusedID, "action");
    input.dispatch({ key: "select", phase: "down" });
    input.dispatch({ key: "select", phase: "up" });
    assert.deepEqual(events, ["focus", "select"]);
  } finally {
    root.unmount();
    input.dispose();
  }
  assert.deepEqual(drop.mock.calls.at(-1).arguments, [tap.handlerTag]);
});

test("Screens exposes upstream flag setters so Router can initialize the stack", () => {
  assert.equal(screens.featureFlags, upstreamFlags.featureFlags);
  assert.equal(screens.compatibilityFlags, upstreamFlags.compatibilityFlags);
  screens.featureFlags.experiment.iosPreventReattachmentOfDismissedScreens = true;
});

test("Expo owns the stack, tab and drawer transitions", () => {
  const { StackRouter, TabRouter } = navigation;
  const home = { key: "home", name: "home" };
  const details = { key: "details", name: "details" };
  const options = { routeParamList: {}, routeGetIdList: {}, routeKeyChanges: [] };
  for (const [type, router, action] of [
    ["stack", StackRouter({}), navigation.StackActions.push("details")],
    ["tab", TabRouter({}), navigation.TabActions.jumpTo("details")],
    ["drawer", navigation.DrawerRouter({}), navigation.DrawerActions.openDrawer()],
  ]) {
    const initial = {
      type, key: type + "-1", index: 0, routeKeySeq: 1, stale: false,
      routeNames: ["home", "details"],
      routes: type === "stack" ? [home] : [home, details],
      history: [{ type: "route", key: "home" }],
    };
    const result = router.getStateForAction(initial, action, options);
    assert.ok(navigation.isActionHandled(result));
    assert.equal(initial.index, 0);
    assert.equal(initial.history.length, 1);
    if (type === "drawer") assert.equal(result.state.history.at(-1).status, "open");
    else assert.equal(result.state.routes[result.state.index].name, "details");
    const back = router.getStateForAction(result.state, navigation.CommonActions.goBack(), options);
    assert.equal(back.state.index, 0);
    assert.equal(back.state.history.length, 1);
    const unknown = router.getStateForAction(initial, { type: "UNKNOWN" }, options);
    assert.equal(navigation.isActionHandled(unknown), false);
  }
});

test("mounted gesture hooks keep instance state", async () => {
  const scene = new RecordingSceneGraph();
  const root = createNativeRoot(scene, {
    viewport: { width: 800, height: 600 },
    text: {
      prepare() {},
      metrics: () => ({ lineHeight: 20, width: (text) => text.length * 7 }),
      fontAsset: () => "fixture:/regular.ttf",
      preparedFieldFont: () => scene.root,
      readRetainedFontLineHeight: () => 20,
    },
  });
  const instances = [];
  function Screen() {
    instances.push([gestures.useTapGesture(), gestures.useHoverGesture({ effect: 0 }), gestures.useExclusiveGestures()]);
    return null;
  }
  try {
    root.render(createElement(Fragment, null, createElement(Screen), createElement(Screen)));
    await root.whenCommitted();
    root.flush();
    const [first, second] = instances;
    assert.notEqual(first[0].gestureRelations.waitFor, second[0].gestureRelations.waitFor);
    assert.equal(first[1].config.hoverEffect, 0);
    assert.notEqual(first[2].detectorCallbacks, second[2].detectorCallbacks);
  } finally {
    root.unmount();
  }
});
