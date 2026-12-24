import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { join } from "node:path";
import test from "node:test";

const modules = process.env.EXPO_NODE_MODULES;
const root = join(modules, "..");
const req = createRequire(join(root, "package.json"));
const provider = join(modules, process.env.ROKU_COMPANION_NAME);
const libraries = req(join(provider, "package.json"))["react-native-roku"].libraries;
const files = libraries["expo-file-system"];
assert.equal(files.entry, undefined);
const path = file => JSON.stringify(join(provider, file));
const { rokuPlugin } = req("react-native-roku/build/esbuild");
const result = await req("esbuild").build({
  absWorkingDir: root, stdin: { resolveDir: root, contents: `
    import { registerNativeModule } from "react-native-roku/native";
    registerNativeModule("FileSystem", () => require(${path(files.nativeModules.FileSystem)}).default());
    require(${path(libraries["expo-modules-core"].setup)}).default();
    export const api = require("expo-file-system");
    export const native = require("expo-modules-core").requireNativeModule("FileSystem");
    export const modes = require(${JSON.stringify(join(modules, "expo-file-system/build/File.types.js"))}).FileMode;
  ` },
  plugins: [rokuPlugin({ root })],
  define: { __DEV__: "false", "process.env.NODE_ENV": '"production"' },
  bundle: true, format: "esm", jsx: "automatic", platform: "neutral",
  mainFields: ["react-native", "module", "main"], write: false, metafile: true,
});
assert.ok(Object.keys(result.metafile.inputs).some(file => file.endsWith("expo-file-system/build/index.js")));
const { api, native, modes } = await import(
  "data:text/javascript;base64," + Buffer.from(result.outputFiles[0].text + "\n//# sourceURL=expo-file-system-test.mjs").toString("base64")
);
const { File, Directory, FileMode, Paths } = api;
const unavailable = { code: "ERR_UNAVAILABLE" };

test("Expo owns FileMode, path handling and the public classes", () => {
  assert.equal(FileMode, modes);
  assert.equal(Object.getPrototypeOf(File), native.FileSystemFile);
  assert.equal(Object.getPrototypeOf(Directory), native.FileSystemDirectory);
  assert.equal(Paths.basename("file:///folder/picture.png"), "picture.png");
});

test("opening a file or directory and probing storage fail explicitly", () => {
  for (const uri of ["pkg:/manifest", "tmp:/missing", "file:///document"]) {
    assert.throws(() => new File(uri), unavailable);
    assert.throws(() => new Directory(uri), unavailable);
    assert.throws(() => Paths.info(uri), unavailable);
  }
  for (const mode of Object.values(FileMode)) {
    assert.throws(() => File.prototype.open(mode), unavailable);
  }
  assert.throws(() => File.prototype.size, unavailable);
  for (const name of ["cache", "document", "bundle", "totalDiskSpace", "availableDiskSpace"])
    assert.throws(() => Paths[name], unavailable);
  for (const kind of ["FileSystemWatcher", "FileSystemUploadTask", "FileSystemDownloadTask"])
    assert.throws(() => new native[kind](), unavailable);
});

test("native actions reject and Expo applies its own picker cancellation policy", async () => {
  await assert.rejects(native.pickFileAsync({}), unavailable);
  await assert.rejects(File.pickFileAsync("file:///"), unavailable);
  await assert.rejects(Directory.pickDirectoryAsync(), unavailable);
  await assert.rejects(native.downloadFileAsync("https://example.invalid"), unavailable);
  assert.deepEqual(await File.pickFileAsync({}), { result: null, canceled: true });
});
