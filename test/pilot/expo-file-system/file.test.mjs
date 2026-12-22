import assert from "node:assert/strict";
import { resolve } from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";
import { File, FileMode } from "../../../pilot/expo-file-system/roku/index.ts";

test("FileMode matches every value in the installed Expo package", async () => {
  // Compare against the enum module in the pinned fixture, never the native entry.
  const file = resolve(process.env.EXPO_NODE_MODULES, "expo-file-system/build/File.types.js");
  assert.deepEqual(FileMode, (await import(pathToFileURL(file).href)).FileMode);
});

test("shared imports are safe, user document operations fail explicitly", () => {
  for (const uri of ["pkg:/manifest", "tmp:/missing", "file:///document"]) {
    assert.throws(() => new File(uri), { code: "ERR_UNAVAILABLE" });
  }
  for (const mode of Object.values(FileMode)) {
    assert.throws(() => File.prototype.open(mode), { code: "ERR_UNAVAILABLE" });
  }
  assert.throws(() => File.prototype.size, { code: "ERR_UNAVAILABLE" });
  assert.equal(File.prototype.write, undefined);
  assert.equal(File.pickFileAsync, undefined);
});
