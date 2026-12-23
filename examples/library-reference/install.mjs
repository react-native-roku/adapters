import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync, copyFileSync } from "node:fs";
import { resolve } from "node:path";
import { plan, toolchain } from "../../scripts/catalog.mjs";

import { modes, companion } from "./modes.mjs";
import assert from "node:assert/strict";

// node examples/library-reference/install.mjs INPUT OUTPUT [pair|bundled|router-own|router-roku-entry]
// INPUT holds renderer.tgz and adapters.tgz. A full comparison also needs
// router-entry/adapters.tgz (or router-own/adapters.tgz if the pair uses the Roku entry).
const [pair, directory, selected] = process.argv.slice(2);
assert.ok(pair && directory, "Supply a package directory and a fresh output directory");
mkdirSync(resolve(directory), { recursive: true });
for (const mode of modes(directory, selected)) {
  const cwd = resolve(directory, mode);
  mkdirSync(cwd);
  const { deps } = plan("baseline", "rn", true);
  delete deps["react-native-css-interop"];
  delete deps.nativewind;
  const dependencies = { ...deps, "react-native-roku": "0.88.3" };
  if (mode !== "bundled") {
    const variant = mode === "pair" ? "." : mode === "router-own" ? "router-own" : "router-entry";
    for (const [name, file] of [[companion, "adapters.tgz"], ["react-native-roku", "renderer.tgz"]]) {
      copyFileSync(resolve(pair, name === companion ? variant : ".", file), resolve(cwd, file));
      dependencies[name] = "file:./" + file;
    }
  }
  const write = (file, value) => writeFileSync(resolve(cwd, file), JSON.stringify(value, null, 2));
  write("package.json", { name: "library-reference", private: true, dependencies });
  write("pnpm-workspace.yaml", { overrides: { ...dependencies, ...toolchain.overrides }, nodeLinker: "hoisted", autoInstallPeers: false });
  execFileSync("pnpm", ["install", "--ignore-scripts", "--prefer-offline", "--registry=https://registry.npmjs.org",
    ...(process.env.ROKU_STORE ? ["--store-dir=" + resolve(process.env.ROKU_STORE)] : [])], { cwd, stdio: "inherit" });
}
