import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { join } from "node:path";
import test from "node:test";

const modules = process.env.EXPO_NODE_MODULES;
const root = join(modules, "..");
const req = createRequire(join(root, "package.json"));
const provider = join(modules, process.env.ROKU_COMPANION_NAME);
const libraries = req(join(provider, "package.json"))["react-native-roku"].libraries;
const image = libraries["expo-image"];
assert.equal(image.entry, undefined);
const path = file => JSON.stringify(join(provider, file));
const { rokuPlugin } = req("react-native-roku/build/esbuild");
const result = await req("esbuild").build({
  absWorkingDir: root, stdin: { resolveDir: root, contents: `
    export { createElement } from "react";
    export { createNativeRoot } from "react-native-roku";
    export { RecordingSceneGraph } from "react-native-roku/testing";
    import { registerNativeModule, registerNativeComponent } from "react-native-roku/native";
    registerNativeModule("ExpoImage", () => require(${path(image.nativeModules.ExpoImage)}).default());
    registerNativeComponent("ViewManagerAdapter_ExpoImage", () =>
      require(${path(image.nativeComponents.ViewManagerAdapter_ExpoImage)}).default());
    require(${path(libraries["expo-modules-core"].setup)}).default();
    export const images = require("expo-image");
    export const native = require("expo-modules-core").requireNativeModule("ExpoImage");
    export const lookup = require(${path(image.nativeModules.ExpoImage)}).sourceForView;
  ` },
  plugins: [rokuPlugin({ root })],
  define: { __DEV__: "false", "process.env.NODE_ENV": '"production"' },
  bundle: true, format: "esm", jsx: "automatic", platform: "neutral",
  mainFields: ["react-native", "module", "main"], write: false, metafile: true,
});
assert.ok(Object.keys(result.metafile.inputs).some(file => file.endsWith("expo-image/build/Image.js")));
const bundle = "data:text/javascript;base64," +
  Buffer.from(result.outputFiles[0].text + "\n//# sourceURL=expo-image-test.mjs").toString("base64");
const { images, createElement, createNativeRoot, RecordingSceneGraph } = await import(bundle);

const { Image, ImageBackground } = images;

test("the type correction matches the installed Expo Image values", () => {
  assert.deepEqual(Object.keys(images).sort(), ["Image", "ImageBackground", "useImage"]);
});

test("Image rejects a missing source and reports unavailable cache controls", async () => {
  await assert.rejects(Image.loadAsync(undefined), /needs a source with a URI/);
  assert.equal(await Image.clearDiskCache(), false);
  assert.equal(await Image.clearMemoryCache(), false);
  assert.equal(await Image.getCachePathAsync("missing"), null);
  await assert.rejects(Image.writeToCacheAsync("pkg:/image.png", "key"), { code: "ERR_UNAVAILABLE" });
});

test("the installed Image and ImageBackground receive a single load end from each Poster", async () => {
  const scene = new RecordingSceneGraph();
  const root = createNativeRoot(scene, {
    viewport: { width: 640, height: 360 },
    text: { prepare() {}, metrics: () => ({ lineHeight: 20, width: text => text.length * 7 }) },
  });
  const events = [];
  const poster = uri => [...scene.nodes.values()].find(n => n.type === "poster" && n.fields.uri === uri);
  const render = async (component, source) => {
    root.render(createElement(component, {
      source, style: { width: 80, height: 60 }, contentFit: "contain",
      onLoad: e => events.push([e.source.url, e.source.width, e.source.height]),
      onError: e => events.push(e.error), onLoadEnd: () => events.push("end"),
    }));
    await root.whenCommitted();
    root.flush();
  };
  function decoded(node) {
    scene.emit(node, "bitmapWidth", 32);
    scene.emit(node, "bitmapHeight", 18);
    scene.emit(node, "loadStatus", "ready");
  }
  try {
    const uri = "pkg:/still.png";
    const loaded = Image.loadAsync(uri);
    decoded(poster(uri));
    const ref = await loaded;
    assert.deepEqual([ref.width, ref.height], [32, 18]);
    await render(Image, ref);
    assert.equal(poster(uri).fields.loadDisplayMode, "scaleToFit");
    decoded(poster(uri));
    assert.deepEqual(events, [[uri, 32, 18], "end"]);
    ref.release();
    await render(ImageBackground, "pkg:/missing.png");
    scene.emit(poster("pkg:/missing.png"), "loadStatus", "failed");
    assert.match(events[2], /missing.png/);
    assert.equal(events[3], "end");
    assert.equal(events.length, 4);
    await render(Image, ref);
    assert.equal(poster(uri), undefined);
  } finally {
    root.unmount();
  }
  assert.equal(scene.listenerCount, 0);
});

test("dropping an ImageRef releases its source even without explicit release", () => {
  const child = spawnSync(process.execPath, ["--expose-gc", "--input-type=module"], {
    encoding: "utf8",
    input: `
      import assert from "node:assert/strict";
      import { setImmediate as turn } from "node:timers/promises";
      const { native, lookup } = await import("${bundle}");
      const make = () => new native.Image("pkg:/still.png", 32, 18, 1);
      const held = make();
      const discarded = make().__expo_shared_object_id__;
      assert.equal(lookup(discarded), "pkg:/still.png");
      for (let i = 0; i < 5 && lookup(discarded); i++) {
        await turn();
        global.gc();
      }
      assert.equal(lookup(discarded), undefined);
      assert.equal(lookup(held.__expo_shared_object_id__), "pkg:/still.png");
      held.release();
      assert.equal(lookup(held.__expo_shared_object_id__), undefined);
      globalThis.WeakRef = undefined;
      const manual = make();
      assert.equal(lookup(manual.__expo_shared_object_id__), "pkg:/still.png");
      manual.release();
      assert.equal(lookup(manual.__expo_shared_object_id__), undefined);
    `,
  });
  assert.equal(child.status, 0, child.stderr);
});
