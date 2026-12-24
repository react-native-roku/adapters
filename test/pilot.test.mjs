import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import { resolve, sep } from "node:path";
import { developmentRenderer, root, packages, libraries, matrix, plan } from "../scripts/catalog.mjs";
import extra from "../pilot/libraries.json" with { type: "json" };
import paths from "../pilot/paths.json" with { type: "json" };
import { tmpdir } from "node:os";
import { snapshotPeerRule, checkRelativeImports, pack, manifest, name, exceptions, targets } from "../scripts/companion.mjs";
import { checkPilotLock } from "../scripts/pilot.mjs";

test("pilot keeps only the remaining alias and all source paths are local", () => {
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
  for (const name of extra.withoutBinding) active.add(name);
  assert.equal(active.size, 24);
  assert.deepEqual(
    Object.keys(packages)
      .filter((name) => !active.has(name))
      .sort(),
    ["react-native-css-interop"],
  );
  assert.ok(statSync(resolve(root, "pilot", extra.buildPlugin)).isFile());
  // The one external target is the installed Expo declaration. The image
  // adapter re-exports it with two missing constructors marked type-only.
  const { "#expo-image-types": imageTypes, ...local } = paths;
  assert.deepEqual(imageTypes, ["../../expo-image/build/index.d.ts"]);
  for (const [key, [path]] of Object.entries(local)) {
    assert.ok(path.startsWith("./" + key.split("/")[0] + "/roku/"));
    assert.ok(statSync(resolve(root, "pilot", path)).isFile());
  }
});
test("only the supplied renderer archive can enter the pilot graph", () => {
  const lock =
    "  react-native-roku@file:renderer.tgz:\n    resolution: {integrity: sha512-local, tarball: file:renderer.tgz}\n";
  checkPilotLock(lock, {}, "sha512-local");
  assert.throws(() => checkPilotLock(lock, {}, "sha512-other"), /integrity/);
  assert.throws(() => checkPilotLock(lock + "  tarball: file:extra.tgz", {}, "sha512-local"));
});

test("binding level 1 ships tested optional peers and only the baseline is publishable", () => {
  for (const profile of ["previous", "baseline", "candidate"]) {
    const pkg = manifest(profile);
    assert.equal(pkg.name, "@react-native-roku/adapters");
    assert.equal(pkg["react-native-roku"].binding, 1);
    if (profile === "baseline") {
      assert.equal(pkg.private, undefined);
      assert.match(pkg.description, /Roku bindings/);
      assert.deepEqual(pkg.repository, {
        type: "git",
        url: "git+https://github.com/react-native-roku/adapters.git",
      });
      assert.equal(pkg.version, "0.88.0-rc.0");
      assert.deepEqual(pkg.publishConfig, { access: "public", tag: "next" });
    } else assert.equal(pkg.private, true);
    assert.equal(pkg.scripts, undefined);
    assert.equal(pkg.dependencies, undefined);
    assert.equal(pkg.exports["./video"], undefined);
    assert.equal(pkg.peerDependencies["react-native-roku"], ">=0.88.4-rc.2 <0.89.0-0");
    assert.equal(targets.length, 21);
    for (const name of ["react-native-reanimated", "react-native-worklets"]) {
      assert.equal(pkg.peerDependencies[name], undefined);
      assert.equal(plan(profile, "rn", true).pins[name].name, name);
      assert.equal(paths[name], undefined);
    }
    assert.ok(!targets.includes("expo-status-bar"));
    assert.equal(pkg.peerDependencies["expo-status-bar"], undefined);
    assert.equal(pkg["react-native-roku"].withoutBinding, undefined);
    assert.equal(plan(profile, "rn").peers["expo-status-bar"], plan(profile, "rn", true).deps["expo-status-bar"]);
    assert.deepEqual(exceptions, ["react-native-css-interop"]);
    assert.deepEqual(Object.keys(pkg.peerDependenciesMeta), ["react-native-roku", ...targets]);
    assert.equal(pkg.peerDependenciesMeta["react-native-roku"].optional, true);
    for (const key of targets) {
      assert.equal(pkg.peerDependenciesMeta[key].optional, true);
      assert.equal(pkg.peerDependencies[key], "~" + (matrix[profile][key]?.version ?? packages[key].upstream));
    }
    for (const host of ["rn", "tv"]) {
      const { deps, pins } = plan(profile, host, true);
      assert.equal(deps["react-native-web"], undefined);
      assert.equal(pkg.peerDependencies["react-native-web"], undefined);
      assert.equal(pins["expo-status-bar"].name, "expo-status-bar");
      assert.equal(deps["expo-status-bar"], matrix[profile]["expo-status-bar"]?.version ?? packages["expo-status-bar"].upstream);
      for (const key of targets) {
        assert.equal("~" + deps[key], pkg.peerDependencies[key], key + " must install directly from upstream");
        assert.equal(pins[key].name, key);
        assert.equal(pins[key].integrity, matrix[profile][key]?.integrity ?? packages[key].integrity);
      }
      for (const key of exceptions) assert.match(deps[key], /^npm:@react-native-roku\//);
    }
  }
  assert.throws(() => manifest("published"));
});

test("development updates never change the released renderer fixture", () => {
  const key = "react-native-svg";
  const old = matrix.candidate[key];
  const before = plan("candidate", "rn");
  try {
    matrix.candidate[key] = { version: "15.16.999", integrity: packages[key].integrity };
    assert.deepEqual(plan("candidate", "rn"), before);
    assert.equal(plan("candidate", "tv", true).deps[key], "15.16.999");
    assert.equal(manifest("candidate").peerDependencies[key], "~15.16.999");
    assert.equal(manifest("baseline").peerDependencies[key], "~" + packages[key].upstream);
  } finally {
    if (old) matrix.candidate[key] = old;
    else delete matrix.candidate[key];
  }
});

test("the install must resolve both reviewed local archives", () => {
  const lock =
    "  react-native-roku@file:renderer.tgz:\n    resolution: {integrity: sha512-renderer, tarball: file:renderer.tgz}\n" +
    "  '@react-native-roku/adapters@file:adapters.tgz':\n    resolution: {integrity: sha512-good, tarball: file:adapters.tgz}\n";
  const check = (text) => checkPilotLock(text, {}, "sha512-renderer", { name, companionIntegrity: "sha512-good" });
  check(lock);
  assert.throws(() => check(lock.replace("good", "other")), /integrity/);
  assert.throws(() => check(lock.replace("file:adapters.tgz", "file:other.tgz")), /integrity/);
  assert.throws(() => check(lock + "  tarball: https://example.org/a.tgz"));
});

test("reject an unreviewed renderer before packing adapters", (t) => {
  const dir = mkdtempSync(resolve(tmpdir(), "adapter-integrity-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const archive = resolve(dir, "bad.tgz");
  writeFileSync(archive, "not an archive");
  assert.throws(() => pack(dir, archive, "baseline"), /Renderer integrity mismatch/);
});

test("companion sources must stay on the renderer's binding import list", () => {
  const allowed = ["react-native-roku/primitives"];
  const file = (path) => new Map([["binding.ts", Buffer.from(`export * from "${path}"`)]]);
  checkRelativeImports(file(allowed[0]), allowed);
  assert.throws(() => checkRelativeImports(file("react-native-roku/media"), allowed), /outside the binding contract/);
});

test("only the pinned pre-release snapshot may exercise the next video API", () => {
  const build = { name, snapshot: true, version: "0.88.0-rc.0", commit: developmentRenderer.commit,
    rendererVersion: "0.88.4-rc.1", rendererRange: ">=0.88.4-rc.2 <0.89.0-0" };
  assert.deepEqual(snapshotPeerRule(build), {
    "@react-native-roku/adapters@0.88.0-rc.0>react-native-roku": "0.88.4-rc.1",
  });
  for (const patch of [{ name:"other" }, { snapshot:false }, { commit:"other" },
    { rendererVersion:"0.88.4-rc.0" }, { rendererRange:">=0.88.4-rc.3" }])
    assert.deepEqual(snapshotPeerRule({...build,...patch}), {});
});
