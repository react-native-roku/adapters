import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { packages, renderer, root } from "../scripts/catalog.mjs";

function run(...names) {
  return spawnSync(process.execPath, ["scripts/aliases.mjs", ...names], { cwd: root, encoding: "utf8" });
}

test("preview installs preserve import names and pin the reviewed versions", () => {
  const names = Object.keys(packages);
  const result = run(...names);
  assert.equal(result.status, 0);
  const { dependencies } = JSON.parse(result.stdout);
  assert.equal(dependencies["react-native-roku"], renderer.version);
  assert.equal(Object.keys(dependencies).length, names.length + 1);
  for (const name of names) {
    const { preview, version } = packages[name];
    assert.equal(dependencies[name], "npm:" + preview + "@" + version);
  }
  const storage = "@react-native-async-storage/async-storage";
  assert.deepEqual(Object.keys(JSON.parse(run(storage).stdout).dependencies), ["react-native-roku", storage]);
});

test("an unknown package or a raw scope never yields a partial install", () => {
  for (const name of ["toString", "__proto__", "unknown", packages["react-native-video"].preview]) {
    const result = run("react-native-video", name);
    assert.equal(result.status, 1);
    assert.equal(result.stdout, "");
  }
});
