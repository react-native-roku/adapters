import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import { resolve, sep, basename } from "node:path";
import { root, plan, packages, libraries, sources, matrix, toolchain, checkLock } from "../scripts/catalog.mjs";

test("each preview has a unique alias and immutable Git and npm inputs", () => {
  assert.equal(Object.keys(sources).length, 9);
  assert.equal(Object.keys(packages).length, 25);
  assert.equal(new Set(Object.values(packages).map((p) => p.preview)).size, 25);
  for (const [name, p] of Object.entries(packages)) {
    assert.equal(p.preview, "@react-native-roku/" + basename(name) + "-roku");
    assert.match(p.integrity, /^sha512-[A-Za-z0-9+/]{86}==$/);
    assert.match(sources[p.repo].base, /^[a-f\d]{40}$/);
    assert.match(sources[p.repo].commit, /^[a-f\d]{40}$/);
  }
});

test("companion bindings resolve inside their own library and carry their license", () => {
  assert.equal(Object.keys(libraries).length, 13);
  for (const [name, lib] of Object.entries(libraries)) {
    assert.ok(Object.hasOwn(packages, name));
    const directory = resolve(root, "adapters", basename(name), "roku");
    assert.ok(statSync(resolve(directory, "LICENSE")).isFile());
    const verify = (value) => {
      if (typeof value === "string") {
        const full = resolve(root, "adapters", value);
        assert.ok(full.startsWith(directory + sep));
        assert.ok(statSync(full).isFile());
      } else if (value && typeof value === "object") Object.values(value).forEach(verify);
    };
    for (const key of Object.keys(lib))
      assert.ok(
        ["files", "nativeModules", "nativeComponents", "setup", "nativeFiles", "appManifest"].includes(key),
        key,
      );
    verify(lib);
  }
});

test("unknown profiles, hosts and unbuilt scoped upgrades fail closed", () => {
  assert.throws(() => plan("toString", "tv"));
  assert.throws(() => plan("baseline", "web"));
  matrix.invalid = { "expo-router": { version: "58.0.35" } };
  try {
    assert.throws(() => plan("invalid", "rn"), /scoped preview/);
  } finally {
    delete matrix.invalid;
  }
});

for (const profile of Object.keys(matrix)) {
  for (const host of Object.keys(toolchain.hosts)) {
    test(profile + " " + host + " reproducible inputs", () => {
      const { pins, deps, companion, peers } = plan(profile, host);
      assert.equal(companion, profile !== "published");
      assert.equal(Object.keys(peers).length, companion ? 13 : 0);
      assert.equal(deps["react-native"], host === "tv" ? "npm:react-native-tvos@0.88.1-0" : "0.88.1");
      for (const name of Object.keys(packages)) {
        if (companion && Object.hasOwn(libraries, name)) {
          assert.equal(peers[name], matrix[profile][name]?.version ?? packages[name].upstream);
          assert.equal(deps[name], peers[name]);
        } else assert.equal(deps[name], "npm:" + packages[name].preview + "@" + packages[name].version);
      }
      const lock = readFileSync(resolve(root, "fixtures", profile, host, "pnpm-lock.yaml"), "utf8");
      checkLock(lock, pins);
      assert.throws(() => checkLock(lock.replace(pins.expo.integrity, "sha512-incorrect"), pins), /integrity/);
    });
  }
}
