// Build the companion from the same registrations used by the preview checks.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve, basename, dirname } from "node:path";
import { developmentLibraries, withoutBinding, packages, developmentRenderer as renderer, root, plan, additional as extra } from "./catalog.mjs";
import { deepImports, fileRoles } from "./ownership.mjs";
import { bindingReport } from "./bindingReport.mjs";
import { rendererPeer } from "./rendererPeer.mjs";
import ts from "@typescript/typescript6";
import paths from "../pilot/paths.json" with { type: "json" };

export const name = "@react-native-roku/adapters";
export const fields = { binding: 1, ...extra, libraries: developmentLibraries };
export const targets = Object.keys(fields.libraries);
export const exceptions = Object.keys(packages).filter((key) => !targets.includes(key) && !withoutBinding.includes(key));
export const integrity = (file) => "sha512-" + createHash("sha512").update(readFileSync(file)).digest("base64");

// Gzip headers vary across operating systems. Source pins cover the clean
// commit and the names, modes and hashes of every file in the package.
// Registry tarballs and explicit qualification overrides still use exact SRI.
export function matchesRenderer(file, pin) {
  if (!pin.contentSha256) return integrity(file) === pin.integrity;
  const result = spawnSync("python3", ["-B", "-m", "scripts.renderer_manifest", file, pin.commit, pin.version], {
    cwd: root, encoding: "utf8",
  });
  if (result.error) throw result.error;
  return result.status === 0 && result.stdout.trim() === pin.contentSha256;
}

// Resolve against the archive allowlist. Bundlers erase broken type imports
// and a checkout can contain files that never reach the consumer.
export function checkRelativeImports(files, bindingImports) {
  const host = {
    fileExists: (path) => files.has(path),
    readFile: (path) => files.get(path)?.toString(),
  };
  const options = { moduleResolution: ts.ModuleResolutionKind.Bundler, allowJs: true };
  for (const [path, data] of files) {
    if (!/\.(tsx?|mjs)$/.test(path)) continue;
    for (const { fileName } of ts.preProcessFile(data.toString(), true, true).importedFiles) {
      if (bindingImports && /^react-native-roku(?:\/|$)/.test(fileName))
        assert.ok(bindingImports.includes(fileName), path + " imports " + fileName + " outside the binding contract");
      if (!fileName.startsWith(".")) continue;
      const { resolvedModule } = ts.resolveModuleName(fileName, path, options, host);
      assert.ok(resolvedModule, path + " imports missing companion file " + fileName);
    }
  }
}

export function manifest(profile, files = companionSources()) {
  const { peers, companion } = plan(profile, "rn", true);
  assert.ok(companion, "Expected a companion profile");
  return {
    name,
    ...(profile === "baseline"
      ? { version: "0.88.0-rc.0", publishConfig: { access: "public", tag: "next" } }
      : { version: "0.0.0-" + profile, private: true }),
    license: "MIT",
    description: "Roku bindings and compatibility adapters for React Native and Expo libraries.",
    repository: { type: "git", url: "git+https://github.com/react-native-roku/adapters.git" },
    exports: {
      "./package.json": "./package.json",
      "./tsconfig.json": "./tsconfig.json",
    },
    peerDependencies: {
      "react-native-roku": rendererPeer(files, undefined, undefined, fields.binding),
      ...Object.fromEntries(Object.entries(peers).map(([key, version]) => [key, "~" + version])),
    },
    peerDependenciesMeta: Object.fromEntries(["react-native-roku", ...targets].map((key) => [key, { optional: true }])),
    "react-native-roku": fields,
  };
}

export function libraryClass(name, spec) {
  const { platform, replacements } = fileRoles(name, spec);
  if (spec.entry || spec.subpaths || replacements.length) return "replacement";
  return Object.keys(platform).length ? "platform file" : "binding";
}

// Count shipped files, excluding the shared helpers and the build plugin.
// Every provider reports the exact version used for these observations.
export function supportInventory(files, profile) {
  const { peers } = plan(profile, "rn", true);
  const rows = {};
  for (const [target, spec] of Object.entries(fields.libraries)) {
    const folder = basename(target) + "/roku/";
    const imports = new Set();
    const { platform, replacements } = fileRoles(target, spec);
    const sizes = new Map();
    let lines = 0;
    for (const [file, data] of files) {
      if (!file.startsWith(folder) || !/\.[cm]?[jt]sx?$/.test(file)) continue;
      const source = data.toString();
      const count = source.split("\n").length - Number(source.endsWith("\n"));
      sizes.set("./" + file, count);
      lines += count;
      for (const key of deepImports(source, targets)) imports.add(key);
    }
    assert.ok(lines && peers[target], "Missing source or tested version for " + target);
    const total = (keys) => [...new Set(keys.map((key) => spec.files[key]))].reduce((sum, path) => {
      assert.ok(sizes.has(path), "File missing from inventory: " + path);
      return sum + sizes.get(path);
    }, 0);
    const platformLines = total(Object.keys(platform));
    rows[target] = {
      class: libraryClass(target, spec),
      platformFiles: platform,
      platformLines,
      replacementFiles: replacements,
      replacementLines: spec.entry || spec.subpaths ? lines - platformLines : total(replacements),
      lines,
      tested: peers[target],
      privateImports: [...imports].sort(),
    };
  }
  return rows;
}

function companionSources() {
  const files = new Map();
  const add = (path, bytes) => {
    assert.ok(!files.has(path), "Duplicate adapter file " + path);
    files.set(path, bytes);
  };
  // The allowlist excludes tests, local configuration and untracked files.
  const tracked = execFileSync("git", ["ls-files", "-z", "--", "adapters", "pilot"], {
    cwd: root,
    encoding: "utf8",
  }).split("\0").sort();
  for (const file of ["LICENSE", "classes.ts", "coverage.ts", "errors.ts"]) {
    const path = "adapters/expo-shared/" + file;
    assert.ok(tracked.includes(path), "Missing shared Expo file " + path);
    add("expo-shared/" + file, readFileSync(resolve(root, path)));
  }
  const folders = new Set(targets.map((key) => basename(key)));
  for (const path of tracked) {
    const [, folder, subdir] = path.split("/");
    if (!folders.has(folder) || subdir !== "roku") continue;
    assert.match(path, /(?:\/LICENSE|\.(?:tsx?|mjs))$/);
    add(path.slice(path.indexOf("/") + 1), readFileSync(resolve(root, path)));
  }
  for (const key of folders) assert.ok(files.has(key + "/roku/LICENSE"), "Missing license " + key);
  assert.ok(tracked.includes("pilot/project.mjs"));
  add("project.mjs", readFileSync(resolve(root, "pilot/project.mjs")));
  return files;
}

export function packFiles(directory, files) {
  const source = resolve(directory, "source");
  mkdirSync(source);
  for (const [path, data] of files) {
    mkdirSync(dirname(resolve(source, path)), { recursive: true });
    const file = resolve(source, path);
    writeFileSync(file, data);
    // Creation modes are masked by the calling process. The archive records
    // each file's actual permissions, including the generated manifest.
    chmodSync(file, 0o644);
  }
  const [result] = JSON.parse(
    execFileSync(
      "npm",
      [
        "pack",
        "--offline",
        "--ignore-scripts",
        "--json",
        "--cache",
        resolve(directory, "npm-cache"),
        "--pack-destination",
        directory,
      ],
      { cwd: source, encoding: "utf8" },
    ),
  );
  assert.deepEqual(result.files.map((f) => f.path).sort(), [...files.keys()].sort());
  return result;
}

export function pack(directory, archive, profile, pin = renderer) {
  const runtime = resolve(directory, "renderer.tgz");
  copyFileSync(archive, runtime);
  const rendererIntegrity = integrity(runtime);
  const { ROKU_RENDERER_COMMIT: commit, ROKU_RENDERER_INTEGRITY: digest } = process.env;
  assert.equal(Boolean(commit), Boolean(digest), "Supply both the renderer commit and integrity");
  assert.ok(digest ? rendererIntegrity === digest : matchesRenderer(runtime, pin), "Renderer integrity mismatch");
  const provenance = JSON.parse(execFileSync("tar", ["-xOzf", runtime, "package/provenance.json"]));
  assert.ok(
    provenance.name === "react-native-roku" &&
      provenance.version === pin.version &&
      provenance.clean === true &&
      provenance.commit === (commit || pin.commit),
    "Use a clean, reviewed renderer archive",
  );
  bindingReport(runtime);
  const files = companionSources();
  const pkg = manifest(profile, files);
  const add = (path, bytes) => files.set(path, bytes);
  const bindingImports = JSON.parse(execFileSync("tar", ["-xOzf", runtime, "package/build/bindingImports.json"]));
  checkRelativeImports(files, bindingImports);
  add("LICENSE", readFileSync(resolve(root, "LICENSE")));
  add("roku-inventory.json", JSON.stringify(supportInventory(files, profile), null, 2) + "\n");
  add("roku-support.json", readFileSync(resolve(root, "roku-support.json")));
  add("README.md", readFileSync(resolve(root, "README.md")));
  add(
    "tsconfig.json",
    JSON.stringify(
      {
        extends: "react-native-roku/tsconfig",
        compilerOptions: {
          paths: { "react-native": ["../../react-native-roku/dist/types/react-native/index.d.ts"], ...paths },
        },
      },
      null,
      2,
    ) + "\n",
  );
  add("package.json", JSON.stringify(pkg, null, 2) + "\n");
  const result = packFiles(directory, files);
  const companion = resolve(directory, result.filename);
  assert.equal(integrity(companion), result.integrity);
  return {
    name,
    version: pkg.version,
    runtime,
    rendererIntegrity,
    commit: provenance.commit,
    rendererVersion: pin.version,
    rendererRange: pkg.peerDependencies["react-native-roku"],
    snapshot: provenance.mode === "snapshot",
    companion,
    companionIntegrity: result.integrity,
    fields,
    profile,
  };
}

// Pre-release snapshots can contain the next API before the version changes.
// Only the exact, verified development snapshot may stand in for that release
// in the local fixture. Never lower the peer advertised by the package.
export function snapshotPeerRule(build) {
  if (!build.snapshot || build.commit !== renderer.commit ||
      build.name !== name || build.rendererVersion !== "0.88.4-rc.1" ||
      build.rendererRange !== ">=0.88.4-rc.2 <0.89.0-0") return {};
  return { [name + "@" + build.version + ">react-native-roku"]: build.rendererVersion };
}
