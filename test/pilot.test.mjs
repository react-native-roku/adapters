import test from "node:test";
import assert from "node:assert/strict";
import { statSync } from "node:fs";
import { resolve, sep } from "node:path";
import { root, packages, libraries } from "../scripts/catalog.mjs";
import extra from "../pilot/libraries.json" with { type: "json" };
import paths from "../pilot/paths.json" with { type: "json" };
import { checkPilotLock } from "../scripts/pilot.mjs";

test("pilot keeps only the three remaining aliases and all source paths are local", () => {
  const active = new Set(Object.keys(libraries));
  for (const [name, spec] of Object.entries(extra.libraries)) {
    assert.ok(Object.hasOwn(packages, name) && !active.has(name));
    active.add(name);
    const dir = resolve(root, "pilot", name, "roku");
    assert.ok(statSync(resolve(dir, "LICENSE")).isFile());
    function check(value) {
      if (typeof value === "string") {
        const file = resolve(root, "pilot", value);
        assert.ok(file.startsWith(dir + sep) && statSync(file).isFile());
      } else if (value && typeof value === "object") Object.values(value).forEach(check);
    }
    check(spec);
  }
  assert.equal(active.size, 22);
  assert.deepEqual(
    Object.keys(packages)
      .filter((name) => !active.has(name))
      .sort(),
    ["expo-file-system", "expo-router", "react-native-css-interop"],
  );
  assert.ok(statSync(resolve(root, "pilot", extra.buildPlugin)).isFile());
  for (const [key, [path]] of Object.entries(paths)) {
    assert.ok(path.startsWith("./node_modules/roku-companion-fixture/" + key.split("/")[0] + "/roku/"));
    assert.ok(statSync(resolve(root, "pilot", path.split("roku-companion-fixture/")[1])).isFile());
  }
});
test("only the supplied renderer archive can enter the pilot graph", () => {
  const lock =
    "  react-native-roku@file:renderer.tgz:\n    resolution: {integrity: sha512-local, tarball: file:renderer.tgz}\n";
  checkPilotLock(lock, {}, "sha512-local");
  assert.throws(() => checkPilotLock(lock, {}, "sha512-other"), /integrity/);
  assert.throws(() => checkPilotLock(lock + "  tarball: file:extra.tgz", {}, "sha512-local"));
});
