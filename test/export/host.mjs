// Exercise the exported factories discovered by the installed renderer.
// Only the upstream checkout is installed as a provider, never the companion.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { test } from "node:test";

const [modules, ...variants] = process.argv.slice(2);
const req = createRequire(resolve(modules, "../package.json"));
const pkg = JSON.parse(readFileSync("package.json"));
const unavailable = { code: "ERR_UNAVAILABLE" };
const probes = {
  async ExpoAsset(asset) {
    assert.equal(await asset.downloadAsync("pkg:/photo.png"), "pkg:/photo.png");
  },
  ExponentConstants(constants) {
    assert.equal(constants.executionEnvironment, "bare");
    assert.equal(constants.manifest.slug, "sample");
  },
  async ExpoCrypto(crypto) {
    assert.match(await crypto.digestStringAsync("SHA-256", "sample"), /^[0-9a-f]{64}$/i);
  },
  async ExpoCryptoAES(aes) {
    await assert.rejects(aes.EncryptionKey.generate(), unavailable);
  },
  async FileSystem(files) {
    assert.throws(() => new files.FileSystemFile(), unavailable);
    assert.throws(() => new files.FileSystemDirectory(), unavailable);
    await assert.rejects(files.pickFileAsync(), unavailable);
  },
  async ExpoImage(image) {
    assert.equal(await image.clearDiskCache(), false);
    assert.equal(await image.getCachePathAsync("sample"), null);
    await assert.rejects(image.generateBlurhashAsync(), unavailable);
  },
  async ExpoFontLoader(loader) {
    await loader.loadAsync("Sample", "pkg:/fonts/sample.ttf");
    assert.ok(loader.getLoadedFonts().includes("Sample"));
  },
  RNGestureHandlerModule(gestures) {
    gestures.createGestureHandler("TapGestureHandler", 1);
    gestures.attachGestureHandler(1, 42);
    assert.equal(gestures.installUIRuntimeBindings(), false);
    gestures.dropGestureHandler(1);
  },
  async ExpoDocumentPicker(picker) {
    await assert.rejects(picker.getDocumentAsync(), unavailable);
  },
  ExpoLinking(linking) {
    assert.equal(linking.getLinkingURL(), "example://home");
    linking.clearInitialURL();
    assert.equal(linking.getLinkingURL(), null);
  },
  async ExpoSecureStore(store) {
    await store.setValueWithKeyAsync("value", "sample");
    assert.equal(await store.getValueWithKeyAsync("sample"), "value");
    await store.deleteValueWithKeyAsync("sample");
    assert.equal(await store.getValueWithKeyAsync("sample"), null);
  },
  async ExpoSplashScreen(splash, events) {
    await splash.preventAutoHideAsync();
    await splash.hideAsync();
    assert.deepEqual(events, ["hold", "release"]);
  },
  async ExpoWebBrowser(browser) {
    await assert.rejects(browser.openAuthSessionAsync("example://login"), { code: "ERR_WEB_BROWSER_UNAVAILABLE" });
  },
  async RNCAsyncStorage(store) {
    const batch = (key, items) => new Promise((resolve, reject) =>
      store[key](items, (errors, result) => errors ? reject(errors) : resolve(result)));
    await batch("multiSet", [["sample", "value"]]);
    assert.deepEqual(await batch("multiGet", ["sample"]), [["sample", "value"]]);
    await batch("multiRemove", ["sample"]);
    assert.deepEqual(await batch("multiGet", ["sample"]), [["sample", null]]);
  },
  RNCSafeAreaContext(area) {
    assert.ok(area.getConstants());
  },
  async VideoManager(manager) {
    await assert.rejects(manager.getCurrentPosition(123), /No video is mounted/);
    await assert.rejects(manager.save(), /cannot save/);
  },
};

const spec = pkg["react-native-roku"];
assert.ok(spec || variants.length, "No native factory or platform file exported");
for (const path of variants) {
  test(pkg.name + " compiles " + path, async () => {
    assert.match(path, /\.roku\.tsx?$/);
    const { code } = req("esbuild").transformSync(readFileSync(path, "utf8"), {
      loader: path.endsWith(".tsx") ? "tsx" : "ts",
      format: "esm",
      sourcefile: path,
    });
    if (!spec) {
      // These two platform files are self-contained. Loading the development
      // socket with no browser global and processing a font both need to work.
      const url = "data:text/javascript;base64," + Buffer.from(code).toString("base64");
      const variant = await import(url);
      if (pkg.name === "expo-router") {
        assert.deepEqual(variant.processFonts(["Sample", undefined]), ["Sample", undefined]);
      }
    }
  });
}

if (spec) test(pkg.name + " " + pkg.version + " library-owned factories", async () => {
  const { loadBinding } = req("react-native-roku/testing/binding");
  const bindings = loadBinding();
  for (const [kind, declared] of [["modules",spec.nativeModules],["components",spec.nativeComponents]])
    assert.deepEqual(Object.keys(bindings[kind]).sort(), Object.keys(declared ?? {}).sort());
  const values = new Map(), events = [];
  const platform = {
    fonts: { registerPackaged: (family, face) => values.set(family, face) },
    appManifest: { slug: "sample" },
    launch: { hold: () => events.push("hold"), release: () => events.push("release") },
    linking: { current: () => "example://home" },
    storage: () => ({
      keys: async () => [...values.keys()],
      read: async (key) => values.get(key) ?? null,
      write: async (key, value) => value === null ? values.delete(key) : values.set(key, value),
    }),
  };
  for (const [name, factory] of Object.entries(bindings.modules))
    await probes[name](factory(platform),events);
  for (const [name, factory] of Object.entries(bindings.components)) {
    const view = factory(platform);
    assert.ok(view, name);
    if (name === "RNSScreenStack") {
      const { createElement } = createRequire(req.resolve("react-native-roku/testing/binding"))("react");
      const home = createElement("Screen", { key: "home" });
      const details = createElement("Screen", { key: "details" });
      const draw = (...children) => view.render({ children }, null).props.children;
      const [covered, visible] = draw(home, details);
      assert.equal(covered.props.style.display, "none");
      assert.equal(visible.props.style.flex, 1);
      assert.equal(draw(home)[0].key, covered.key);
    }
  }
});
