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
  work: "react-native-worklets",
  screens: "react-native-screens",
  gestures: "react-native-gesture-handler",
};
const source = Object.entries(entries)
  .map(
    ([symbol, name]) =>
      "export * as " + symbol + " from " + JSON.stringify(join(provider, libraries[name].entry)) + ";",
  )
  .join("\n") + `
  export { createElement, useContext } from "react";
  export { createNativeRoot } from "react-native-roku";
  export { RecordingSceneGraph } from "react-native-roku/testing";
  export { RouterStore, RokuRouterProvider, StackRouter, TabRouter } from ${JSON.stringify(join(provider, libraries["expo-router"].entry))};
  export * as navigation from ${JSON.stringify(join(provider, libraries["expo-router"].subpaths["react-navigation"]))};
  export { default as createPicker } from ${JSON.stringify(factory)};
  export function loadPicker() { return require("expo-document-picker"); }
  export { State as upstreamState } from "react-native-gesture-handler/src/State";
  export { Directions as upstreamDirections } from "react-native-gesture-handler/src/Directions";
`;
const { outputFiles } = req("esbuild").buildSync({
  stdin: { contents: source, resolveDir: modules },
  alias: {
    "react-native-screens": join(provider, libraries["react-native-screens"].entry),
    "react-native": resolveAdapter("react-native"),
    // Exercise Expo's real module lookup without booting the whole Expo app.
    expo: join(modules, "expo-modules-core/build/requireNativeModule.js"),
  },
  bundle: true,
  platform: "node",
  format: "esm",
  write: false,
});
const { createElement, useContext, StackRouter, TabRouter, createNativeRoot, RecordingSceneGraph, RouterStore, RokuRouterProvider,
  navigation, createPicker, loadPicker, images, work, screens, gestures, upstreamState, upstreamDirections } = await import(
  "data:text/javascript;base64," + Buffer.from(outputFiles[0].text + "\n//# sourceURL=packed-fallback-tests.mjs").toString("base64")
);

test("remote fallbacks preserve upstream gesture states and directions", () => {
  assert.deepEqual(gestures.State, upstreamState);
  assert.deepEqual(gestures.Directions, upstreamDirections);
});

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

test("Worklets preserve scheduling order and propagate async failures", async () => {
  const order = [];
  assert.equal(
    work.runOnUISync((n) => n + 1, 1),
    2,
  );
  work.scheduleOnRN(() => order.push("rn"));
  work.scheduleOnUI(() => order.push("ui"));
  assert.deepEqual(order, []);
  await assert.rejects(
    work.runOnUIAsync(() => {
      throw Error("fixture rejection");
    }),
    /fixture rejection/,
  );
  assert.deepEqual(order, ["rn", "ui"]);
  assert.equal(await work.runOnUIAsync((n) => n * 3, 4), 12);
  assert.equal(work.isRNRuntime(), true);
  assert.equal(work.isUIRuntime(), false);
});

test("Screen and freeze settings are independent and reversible", () => {
  const initial = [screens.screensEnabled(), screens.freezeEnabled()];
  try {
    screens.enableScreens(!initial[0]);
    assert.deepEqual([screens.screensEnabled(), screens.freezeEnabled()], [!initial[0], initial[1]]);
    screens.enableFreeze(!initial[1]);
    assert.equal(screens.freezeEnabled(), !initial[1]);
  } finally {
    screens.enableScreens(initial[0]);
    screens.enableFreeze(initial[1]);
  }
});

test("Touch gestures preserve children without firing a callback or becoming thenable", async () => {
  let calls = 0;
  const tap = gestures.Gesture.Tap().onEnd(() => {
    calls++;
  });
  assert.equal(tap.then, undefined);
  assert.equal(await Promise.resolve(tap), tap);
  const tree = gestures.GestureDetector({ gesture: tap, children: "kept" });
  assert.equal(tree.props.children, "kept");
  assert.equal(calls, 0);
});

test("navigation links keep repeated values and omit absent parameters", () => {
  const { buildHref } = navigation.useLinkBuilder();
  const params = { tag: ["a/b", "a b"], skip: undefined, empty: null, page: 0, muted: false };
  const expected = "/shows?muted=false&page=0&tag=a%2Fb&tag=a%20b";
  assert.equal(buildHref("shows", params), expected);
  assert.equal(navigation.Link({ screen: "/shows", params }).props.href, expected);
});

test("Expo owns stack, tab and drawer transitions on both router entries", () => {
  assert.equal(StackRouter, navigation.StackRouter);
  assert.equal(TabRouter, navigation.TabRouter);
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

test("worklets share one queue for named runtimes, IDs and UI work", async () => {
  const events = [];
  const runtime = work.createWorkletRuntime("worker", () => events.push("init"));
  work.scheduleOnRuntime(runtime, () => events.push("runtime"));
  work.scheduleOnRuntimeWithId(runtime.id, () => events.push("id"));
  work.runOnJS(() => events.push("js"))();
  assert.equal(work.runOnRuntimeSyncWithId(runtime.id, (v) => v * 3, 2), 6);
  assert.deepEqual(events, []);
  await assert.rejects(work.runOnRuntimeAsyncWithId(runtime.id, () => { throw Error("failed"); }), /failed/);
  assert.deepEqual(events, ["init", "runtime", "id", "js"]);
  assert.equal(work.abortWorkletRuntime(runtime.id), true);
  assert.equal(work.abortWorkletRuntime(runtime.id), false);
});

test("mounted navigation subscriptions detach and gesture hooks keep instance state", async () => {
  const store = new RouterStore("/home");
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
  const ref = navigation.createNavigationContainerRef();
  const instances = [];
  const themes = [];
  function Screen() {
    themes.push([useContext(navigation.ThemeContext), navigation.useTheme()]);
    instances.push([gestures.useTapGesture(), gestures.useHoverGesture(), gestures.useExclusiveGestures()]);
    return null;
  }
  try {
    root.render(createElement(RokuRouterProvider, { store },
      createElement(navigation.ThemeProvider, { value: navigation.DarkTheme }, createElement(Screen)),
      createElement(Screen),
    ));
    await root.whenCommitted();
    root.flush();
    assert.equal(ref.isReady(), true);
    assert.deepEqual(themes.slice(0, 2), [
      [navigation.DarkTheme, navigation.DarkTheme],
      [undefined, navigation.DefaultTheme],
    ]);
    const [first, second] = instances;
    assert.notEqual(first[0].gestureRelations.waitFor, second[0].gestureRelations.waitFor);
    assert.deepEqual(first[1].config, { hoverEffect: 0 });
    assert.notEqual(first[2].detectorCallbacks, second[2].detectorCallbacks);
    let events = 0;
    const listener = () => events++;
    const old = ref.addListener("state", listener);
    const stop = ref.addListener("state", listener);
    old();
    ref.removeListener("options", listener);
    store.push("/next");
    ref.removeListener("state", listener);
    store.back();
    assert.equal(events, 1);
    stop();
    assert.equal(store.listenerCount, 0);
  } finally {
    root.unmount();
    store.dispose();
  }
});
