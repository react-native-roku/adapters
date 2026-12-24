// The preview suite stays on the released aliases. The current bindings
// need a clean build from the renderer commit reviewed with this change.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, renameSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { developmentRenderer as pin, root } from "./catalog.mjs";
import { integrity } from "./companion.mjs";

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
  if (existsSync(target) && integrity(target) === renderer.integrity) return target;
  const dir = mkdtempSync(resolve(output, "renderer-"));
  try {
    const checkout = resolve(dir, "checkout");
    mkdirSync(checkout);
    const file = resolve(dir, "renderer.tgz");
    build(checkout, renderer.commit, file);
    assert.equal(integrity(file), renderer.integrity, "Snapshot differs from compatibility/catalog.json");
    renameSync(file, target);
    return target;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

if (import.meta.main) console.log(prepareRenderer());
