// Exercise the exported factories discovered by the installed renderer.
// Only the upstream checkout is installed as a provider, never the companion.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, resolve } from "node:path";
import { test } from "node:test";

const modules = process.argv[2];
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

test(pkg.name + " " + pkg.version + " library-owned factories", async (t) => {
  const app = mkdtempSync(resolve(tmpdir(), "roku-export-"));
  t.after(() => rmSync(app, { recursive: true, force: true }));
  const link = resolve(app, "node_modules", pkg.name);
  mkdirSync(dirname(link), { recursive: true });
  symlinkSync(process.cwd(), link, "dir");
  writeFileSync(resolve(app, "package.json"), JSON.stringify({ dependencies: { [pkg.name]: pkg.version } }));
  const { library } = req("react-native-roku/build/project").prepareLibraryBindings(app);
  const records = [...library.modules, ...library.components];
  const spec = pkg["react-native-roku"];
  const declared = { ...spec.nativeModules, ...spec.nativeComponents };
  assert.deepEqual(records.map((r) => r.name).sort(), Object.keys(declared).sort());
  const source = records.map(({ name, file }) => {
    assert.equal(realpathSync(file), resolve(declared[name]));
    return 'export {default as ' + name + '} from ' + JSON.stringify(realpathSync(file)) + ';';
  });
  const outfile = resolve(app, "host.cjs");
  req("esbuild").buildSync({
    stdin: { contents: source.join("\n"), resolveDir: process.cwd() },
    nodePaths: [modules], platform: "node", format: "cjs", bundle: true, outfile,
    // A parent workspace may contain a different renderer. Use only the supplied host.
    tsconfigRaw: {},
    alias: {
      "react-native": req("react-native-roku/build").resolveAdapter("react-native"),
      "react-native-roku/primitives": req.resolve("react-native-roku/primitives"),
      react: dirname(req.resolve("react/package.json")),
    },
    define: { __DEV__: "false" },
  });
  const factories = req(outfile);
  const values = new Map(), events = [];
  const platform = {
    appManifest: { slug: "sample" },
    launch: { hold: () => events.push("hold"), release: () => events.push("release") },
    linking: { current: () => "example://home" },
    storage: () => ({
      keys: async () => [...values.keys()],
      read: async (key) => values.get(key) ?? null,
      write: async (key, value) => value === null ? values.delete(key) : values.set(key, value),
    }),
  };
  for (const { name } of library.modules) await probes[name](factories[name](platform), events);
  for (const { name } of library.components) assert.ok(factories[name](platform), name);
});
