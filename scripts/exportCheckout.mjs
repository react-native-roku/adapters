import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { basename, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { packages, root } from "./catalog.mjs";
import { prepareRenderer } from "./renderer.mjs";

const repositories = {
  "async-storage": "react-native-async-storage/async-storage",
  "react-native-safe-area-context": "appandflow/react-native-safe-area-context",
  "react-native-video": "TheWidlarzGroup/react-native-video",
  "react-native-screens": "software-mansion/react-native-screens",
  "react-native-gesture-handler": "software-mansion/react-native-gesture-handler",
  "react-native-svg": "software-mansion/react-native-svg",
  expo: "expo/expo",
};

export function checkoutTag(name, tag) {
  const { repo } = packages[name];
  assert.ok(repositories[repo], "No reviewed upstream for " + name);
  const source = process.env.ROKU_UPSTREAMS
    ? pathToFileURL(resolve(process.env.ROKU_UPSTREAMS, repo)).href
    : "https://github.com/" + repositories[repo] + ".git";
  const output = resolve(root, "reports/exports", basename(name));
  assert.ok(!existsSync(output), "Move the previous checkout before exporting: " + output);
  execFileSync("git", ["check-ref-format", "refs/tags/" + tag]);
  execFileSync("git", ["clone", "--depth=1", "--single-branch", "--branch=" + tag, source, output],
    { stdio: "inherit" });
  const run = (...args) => execFileSync("git", args, { cwd: output });
  run("rev-parse", "--verify", "refs/tags/" + tag + "^{commit}");
  run("remote", "remove", "origin");
  run("switch", "-c", process.env.ROKU_EXPORT_BRANCH ?? "roku/" + basename(name));
  return output;
}

export function hostTools() {
  const archive = prepareRenderer();
  const cwd = resolve(root, "reports/export-host");
  mkdirSync(cwd, { recursive: true });
  writeFileSync(resolve(cwd, "pnpm-workspace.yaml"), 'packages: ["."]\n');
  writeFileSync(resolve(cwd, "package.json"), JSON.stringify({
    private: true, dependencies: { "react-native-roku": "file:" + archive, esbuild: "0.28.1" },
  }));
  execFileSync("pnpm", ["install", "--ignore-scripts", "--no-frozen-lockfile"], { cwd, stdio: "inherit" });
  return resolve(cwd, "node_modules");
}
