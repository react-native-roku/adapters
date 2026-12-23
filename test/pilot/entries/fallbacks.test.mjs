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
  export * as navigation from ${JSON.stringify(join(provider, libraries["expo-router"].subpaths["react-navigation"]))};
  export { default as createPicker } from ${JSON.stringify(factory)};
  export function loadPicker() { return require("expo-document-picker"); }
  export { State as upstreamState } from "react-native-gesture-handler/src/State";
  export { Directions as upstreamDirections } from "react-native-gesture-handler/src/Directions";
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
const { navigation, createPicker, loadPicker, images, work, screens, gestures, upstreamState, upstreamDirections } = await import(
  "data:text/javascript;base64," + Buffer.from(outputFiles[0].contents).toString("base64")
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

test("unavailable navigators return independent state and never handle actions", () => {
  for (const create of [navigation.DrawerRouter, navigation.StackRouter, navigation.TabRouter]) {
    const router = create();
    const initial = router.getInitialState();
    for (const read of [router.getRehydratedState, router.getStateForRouteNamesChange, router.getStateForRouteFocus]) {
      assert.deepEqual(read(), initial);
      assert.notEqual(read(), initial);
    }
    assert.equal(router.getStateForAction({}), null);
    assert.equal(router.shouldActionChangeFocus({}), false);
  }
});
