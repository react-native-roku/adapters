import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { globSync } from "node:fs";
import { resolve } from "node:path";
import { root } from "./catalog.mjs";

// Read the unmodified libraries installed by this exact consumer. Node cannot
// strip TypeScript inside node_modules, so import the original adapter sources.
export function behavior(app, experiment) {
  const files = globSync("test/behavior/*/*.test.mjs", { cwd: root }).sort();
  assert.ok(files.length >= 18, "Missing adapter tests");
  if (experiment) {
    const extra = globSync("test/pilot/*/*.test.mjs", { cwd: root });
    assert.ok(extra.length >= 7, "Missing pilot tests");
    files.push(...extra.sort());
  }
  const modules = resolve(app, "node_modules");
  const env = {
    ...process.env,
    NODE_PATH: "",
    ROKU_COMPANION_NAME: experiment?.name ?? "roku-companion-fixture",
    EXPO_NODE_MODULES: modules,
    REACT_NATIVE_VIDEO_DIR: resolve(modules, "react-native-video"),
    REACT_NATIVE_SAFE_AREA_CONTEXT_DIR: resolve(modules, "react-native-safe-area-context"),
    ASYNC_STORAGE_DIR: resolve(modules, "@react-native-async-storage/async-storage"),
  };
  for (const name of Object.keys(env)) if (/^EXPO(?:_.*)?_DIR$/.test(name)) delete env[name];
  execFileSync(process.execPath, ["--test", ...files.map((f) => resolve(root, f))], {
    cwd: app,
    env,
    stdio: "inherit",
  });
}
