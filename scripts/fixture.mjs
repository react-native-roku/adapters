import { execFileSync } from "node:child_process";
import {
  cpSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { resolve } from "node:path";
import { tmpdir } from "node:os";
import assert from "node:assert/strict";
import {
  root,
  plan,
  libraries,
  packages,
  matrix,
  toolchain,
  checkLock,
  previewAgeExceptions,
} from "./catalog.mjs";
import { verify, verifyVideo } from "./verify.mjs";
import { expand, checkPilotLock } from "./pilot.mjs";
import { pack, exceptions, integrity, snapshotPeerRule } from "./companion.mjs";
import { prepareRenderer } from "./renderer.mjs";
import { behavior } from "./behavior.mjs";

const [command, arg, host = "all", selected, ...extra] = process.argv.slice(2);
const explicit = command === "pilot" || command === "companion";
const profile = explicit ? (selected ?? "baseline") : (arg ?? "all");
assert.ok(
  !extra.length &&
    (explicit
      ? ["previous", "baseline", "candidate"].includes(profile)
      : !selected && ["check", "lock", "audit"].includes(command)),
  "Usage: node scripts/fixture.mjs check|lock|audit [profile] [rn|tv] or companion [renderer.tgz] [rn|tv|all] [profile]",
);
assert.equal(execFileSync("pnpm", ["--version"], { cwd: tmpdir(), encoding: "utf8" }).trim(), "11.23.0");
// The published profile exercises the original scoped packages and their
// frozen registry lock. Check every other profile with the actual companion.
// Its consumer install validates the local archive digests and runs pnpm audit.
if (command === "check" && profile === "all") {
  for (const name of Object.keys(matrix))
    execFileSync(process.execPath, [process.argv[1], "check", name, host], { stdio: "inherit" });
  process.exit(0);
}
const pilot = explicit || (command === "check" && profile !== "published");
if (pilot) {
  assert.ok(["previous", "baseline", "candidate"].includes(profile));
  assert.ok(host === "all" || Object.hasOwn(toolchain.hosts, host));
}
const registry = "--registry=https://registry.npmjs.org";
function sourceState() {
  const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();
  return {
    adapterCommit: git("rev-parse", "HEAD"),
    adapterClean: !git("status", "--porcelain"),
    matrixIntegrity: integrity(resolve(root, "compatibility/matrix.json")),
  };
}

const directory = realpathSync(mkdtempSync(resolve(tmpdir(), "roku-matrix-")));
try {
  const initial = pilot && host === "all" ? sourceState() : undefined;
  const build = pilot
    ? pack(directory, explicit ? resolve(arg ?? "reports/renderer.tgz") : prepareRenderer(), profile)
    : undefined;
  const out = initial && resolve(root, "reports/companion", build.version);
  if (out) {
    // A failed retry of this exact version must not look like a new pass.
    rmSync(resolve(out, "verified.json"), { force: true });
  }
  if (build) {
    build.localPackages = JSON.parse(
      execFileSync("python3", ["-B", "-m", "scripts.css_port", directory, ...exceptions], { cwd: root }),
    );
  }
  if (build && host === "all") {
    const video = mkdtempSync(resolve(directory, "video-"));
    await run(video, profile, "rn", plan(profile, "rn", true), build, true);
    rmSync(video, { recursive: true, force: true });
  }
  for (const p of profile === "all" ? Object.keys(matrix) : [profile]) {
    for (const h of host === "all" ? Object.keys(toolchain.hosts) : [host]) {
      const app = mkdtempSync(resolve(directory, "consumer-"));
      await run(app, p, h, plan(p, h, pilot), build);
      rmSync(app, { recursive: true, force: true });
    }
  }
  if (out) {
    assert.deepEqual(sourceState(), initial, "Adapter inputs changed during verification");
    mkdirSync(out, { recursive: true });
    for (const [source, file, digest] of [
      [build.companion, "adapters.tgz", build.companionIntegrity],
      [build.runtime, "renderer.tgz", build.rendererIntegrity],
    ]) {
      assert.equal(integrity(source), digest);
      copyFileSync(source, resolve(out, file));
    }
    for (const pkg of Object.values(build.localPackages)) {
      const archive = resolve(directory, pkg.file);
      assert.equal(integrity(archive), pkg.integrity);
      copyFileSync(archive, resolve(out, pkg.file));
    }
    const { name, version, commit, rendererIntegrity, companionIntegrity } = build;
    const report = {
      profile,
      ...initial,
      name,
      version,
      commit,
      rendererIntegrity,
      companionIntegrity,
      hosts: ["rn", "tv", "video-only rn"],
      exceptions,
      localPackages: build.localPackages,
      buildPlugins: [name, ...exceptions],
      types: name + "/tsconfig.json",
    };
    const pending = resolve(out, "verified-" + process.pid + ".tmp");
    writeFileSync(pending, JSON.stringify(report, null, 2) + "\n");
    renameSync(pending, resolve(out, "verified.json"));
    console.log("Verified local package", out, report);
  }
} finally {
  rmSync(directory, { recursive: true, force: true });
}

async function run(app, profile, host, { deps, peers, pins, companion }, experiment, videoOnly = false) {
  console.log(command, profile, host, videoOnly ? "video only" : "full");
  const write = (file, data) => writeFileSync(resolve(app, file), JSON.stringify(data, null, 2) + "\n");
  const pnpm = (...args) =>
    execFileSync("pnpm", args, { cwd: app, stdio: "inherit", env: { ...process.env, NODE_PATH: "" } });
  const dependencies = { "fixture-tsc": "npm:typescript@7.0.2", "@typescript/typescript6": "6.0.2" };
  if (experiment) {
    expand(app, experiment, deps);
    dependencies[experiment.name] = "file:./adapters.tgz";
    if (videoOnly) {
      for (const key of Object.keys(packages))
        if (key !== "react-native-video") {
          delete deps[key];
          delete peers[key];
          delete pins[key];
        }
      delete deps.nativewind;
    } else {
      for (const [key, pkg] of Object.entries(experiment.localPackages)) {
        copyFileSync(resolve(directory, pkg.file), resolve(app, pkg.file));
        deps[key] = "file:./" + pkg.file;
        pins[key] = pkg;
      }
    }
  } else if (companion) {
    cpSync(resolve(root, "adapters"), resolve(app, "companion"), { recursive: true });

    write("companion/package.json", {
      name: "roku-companion-fixture",
      version: "0.0.1",
      private: true,
      peerDependencies: peers,
      "react-native-roku": { libraries },
    });
    dependencies["roku-companion-fixture"] = "file:./companion";
  }
  Object.assign(dependencies, deps);
  write("package.json", { name: "roku-consumer", private: true, dependencies });
  const workspace = {
    overrides: { ...deps, ...toolchain.overrides },
    nodeLinker: "hoisted",
    autoInstallPeers: false,
  };
  if (experiment) {
    const allowedVersions = snapshotPeerRule(experiment);
    if (!videoOnly) {
      const css = experiment.localPackages["react-native-css-interop"];
      allowedVersions[css.name + "@" + css.version + ">react-native-roku"] = experiment.rendererVersion;
    }
    if (Object.keys(allowedVersions).length) workspace.peerDependencyRules = { allowedVersions };
  }
  write("pnpm-workspace.yaml", workspace);
  if (host === "tv") copyFileSync(resolve(root, "scripts/tv-hook.cjs"), resolve(app, ".pnpmfile.cjs"));
  const locks = resolve(root, "fixtures", profile, host);
  const file = resolve(locks, "pnpm-lock.yaml");
  const local = resolve(app, "pnpm-lock.yaml");
  const install = ["install", "--strict-peer-dependencies", "--ignore-scripts", "--prefer-offline", registry];

  if (process.env.ROKU_STORE) install.push("--store-dir=" + resolve(process.env.ROKU_STORE));
  if (existsSync(file) && !pilot) copyFileSync(file, local);
  if (pilot) {
    pnpm(...install, "--lockfile-only", "--no-frozen-lockfile");
    checkPilotLock(readFileSync(local, "utf8"), pins, experiment.rendererIntegrity, experiment);
  }
  if (command === "lock") {
    pnpm(...install, "--lockfile-only", "--no-frozen-lockfile");
    checkLock(readFileSync(local, "utf8"), pins);
    mkdirSync(locks, { recursive: true });
    copyFileSync(local, file);
    return;
  }
  if (pilot) pnpm("audit", registry);
  else checkLock(readFileSync(local, "utf8"), pins);
  if (command === "audit") {
    pnpm("audit", registry);
    return;
  }
  // Only the frozen consumer check reaches this point with registry pins
  // already validated by checkLock. Never affect lock generation or real apps.
  if (
    command === "check" &&
    process.env.GITHUB_ACTIONS === "true" &&
    process.env.GITHUB_REPOSITORY === "react-native-roku/adapters"
  ) {
    const minimumReleaseAgeExclude = previewAgeExceptions(pins);
    if (minimumReleaseAgeExclude.length) {
      console.log("Temporary release age approval for verified fixture pins", minimumReleaseAgeExclude);
      write("pnpm-workspace.yaml", { ...workspace, minimumReleaseAgeExclude });
    }
  }
  pnpm(...install, "--frozen-lockfile");
  pnpm("peers", "check");
  for (const [name, pin] of Object.entries(pins)) {
    const pkg = JSON.parse(readFileSync(resolve(app, "node_modules", name, "package.json")));
    assert.equal(pkg.name, pin.name);
    assert.equal(
      pkg.version,
      name === "react-native-roku" && experiment ? experiment.rendererVersion : pin.version,
      name,
    );
    if (Object.hasOwn(peers, name)) assert.equal(pkg["react-native-roku"], undefined, name);
  }
  if (experiment) {
    const installed = JSON.parse(readFileSync(resolve(app, "node_modules", experiment.name, "package.json")));
    assert.equal(installed.version, experiment.version);
    assert.deepEqual(installed["react-native-roku"], experiment.fields);
  }
  if (videoOnly) {
    await verifyVideo(app, experiment);
    return;
  }
  if (companion) behavior(app, experiment);
  await verify(app, packages, companion, experiment);
  console.log("PASS", pilot ? "companion " + profile : profile, host, Object.keys(peers).length, "companion libraries");
}
