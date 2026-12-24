// The preview suite stays on the released aliases. The current bindings
// need a clean build from the renderer commit reviewed with this change.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, renameSync, rmSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { developmentRenderer as pin, root } from "./catalog.mjs";
import { integrity, matchesRenderer, pack } from "./companion.mjs";

const source = "https://github.com/react-native-roku/react-native-roku.git";

export function snapshot(directory, commit, archive) {
  assert.match(commit, /^[a-f0-9]{40}$/);
  const run = (command, ...args) => execFileSync(command, args, { cwd: directory, stdio: "inherit" });
  run("git", "init", "--quiet");
  run("git", "fetch", "--no-tags", "--depth=1", source, commit);
  run("git", "checkout", "--quiet", "--detach", commit);
  run("pnpm", "install", "--frozen-lockfile");
  run("pnpm", "release:snapshot", "--out=" + archive);
}

export function prepareRenderer(renderer = pin, output = resolve(root, "reports"), build = snapshot) {
  mkdirSync(output, { recursive: true });
  const target = resolve(output, "renderer.tgz");
  if (existsSync(target) && matchesRenderer(target, renderer)) return target;
  const dir = mkdtempSync(resolve(output, "renderer-"));
  try {
    const checkout = resolve(dir, "checkout");
    mkdirSync(checkout);
    const file = resolve(dir, "renderer.tgz");
    if (renderer.registry) download(checkout, renderer.version, file);
    else build(checkout, renderer.commit, file);
    assert.ok(matchesRenderer(file, renderer), "Renderer differs from compatibility/catalog.json");
    renameSync(file, target);
    return target;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function download(cwd, version, output) {
  assert.match(version, /^\d+\.\d+\.\d+(?:-[\w.-]+)?$/);
  const [result] = JSON.parse(execFileSync("npm", [
    "pack", "--json", "--ignore-scripts", "--registry=https://registry.npmjs.org",
    "react-native-roku@" + version,
  ], { cwd }));
  assert.equal(result.name, "react-native-roku");
  assert.equal(result.version, version);
  const file = resolve(cwd, result.filename);
  assert.equal(integrity(file), result.integrity, "Registry integrity mismatch");
  renameSync(file, output);
}

export function registryPin(source, provenance, digest, before, after) {
  assert.equal(provenance.name, "react-native-roku");
  assert.equal(provenance.version, source.version);
  assert.equal(provenance.mode, "release");
  assert.equal(provenance.tag, "v" + source.version);
  assert.equal(provenance.clean, true);
  assert.match(provenance.commit, /^[a-f0-9]{40}$/);
  assert.deepEqual(after, before, "Registry promotion changes the packed companion");
  return { version: source.version, commit: provenance.commit, registry: true, integrity: digest };
}

export function promote(version, fetchRelease = download) {
  assert.equal(version, pin.version, "Promote the version reviewed from source");
  assert.ok(!pin.registry, "Already using the registry release");
  assert.ok(!process.env.ROKU_RENDERER_INTEGRITY && !process.env.ROKU_RENDERER_COMMIT,
    "Unset local renderer overrides before promotion");
  const source = prepareRenderer();
  const tmp = mkdtempSync(resolve(root, "reports/promote-"));
  try {
    const archive = resolve(tmp, "release.tgz");
    fetchRelease(tmp, version, archive);
    execFileSync("python3", ["-B", "-m", "scripts.renderer_manifest", "--compare", source, archive], { cwd: root });
    const provenance = JSON.parse(execFileSync("tar", ["-xOzf", archive, "package/provenance.json"]));
    const digest = integrity(archive);
    const packWith = (file, renderer) => {
      const directory = mkdtempSync(resolve(tmp, "pack-"));
      return readFileSync(pack(directory, file, "baseline", renderer).companion);
    };
    const before = packWith(source, pin);
    const after = packWith(archive, { version, commit: provenance.commit, integrity: digest });
    const next = registryPin(pin, provenance, digest, before, after);
    const file = resolve(root, "compatibility/catalog.json");
    const catalog = JSON.parse(readFileSync(file));
    catalog.developmentRenderer = next;
    writeFileSync(file, JSON.stringify(catalog, null, 2) + "\n");
    console.log("Verified identical packed companion bytes and switched to react-native-roku@" + version);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

if (import.meta.main) {
  const [action, version, ...extra] = process.argv.slice(2);
  if (!action) console.log(prepareRenderer());
  else {
    assert.ok(action === "--use" && version && !extra.length, "pnpm renderer:use VERSION");
    promote(version);
  }
}
