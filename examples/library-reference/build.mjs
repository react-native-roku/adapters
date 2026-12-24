import { createRequire } from "node:module";
import { cpSync, readFileSync, writeFileSync, copyFileSync, constants } from "node:fs";
import { resolve } from "node:path";
import { execFileSync } from "node:child_process";

import assert from "node:assert/strict";
import { modes, companion, routerMode } from "./modes.mjs";

// node examples/library-reference/build.mjs OUTPUT [MODE [host]]
// OUTPUT is the fresh directory populated by install.mjs. Full builds also
// execute the recording host on each generated frontend.
const [directory, selected, hostOnly] = process.argv.slice(2);
const source = import.meta.dirname;
assert.ok(directory && (!hostOnly || hostOnly === "host"));
for (const mode of modes(directory, selected)) {
  const root = resolve(directory, mode);
  const req = createRequire(resolve(root, "package.json"));
  const { buildRokuProject, prepareRokuProject } = req("react-native-roku/build/project");

  const config = { name: "LibraryReference", entry: "expo-router/entry", labFocus: "native",
    focusEngine: true, background: "#101925", storageNamespace: "LibraryReference" };
  if (mode !== "bundled") {
    if (mode !== "pair") assert.equal(routerMode(root), mode);
    config.buildPlugins = [companion];
    const version = req(companion + "/package.json").version;
    if (version.startsWith("0.0.0-local")) config.trustedLibraries = [companion + "@" + version];
  }
  writeFileSync(resolve(root, "roku.config.json"), JSON.stringify(config));
  for (const file of ["app", "journey.ts", "ui.tsx", "Sample.tsx", "VideoChecks.tsx", "checks.ts", "storage.ts", "Operations.tsx", "operations.json"])
    cpSync(resolve(source, file), resolve(root, file), { recursive: true });
  if (!hostOnly) {
    const { zip, warnings } = await buildRokuProject(root);
    console.log(warnings);
    execFileSync("zip", ["-q", zip, "clip.mp4", "still.png", "captions.srt"], { cwd: source });
    copyFileSync(zip, resolve(directory, mode + ".zip"), constants.COPYFILE_EXCL);
    if (mode === "pair") copyFileSync(zip, resolve(directory, routerMode(root) + ".zip"), constants.COPYFILE_EXCL);
  }

  // The SDK frontend externalizes TypeScript for a later compilation stage.
  // Node needs the standalone frontend with the same production configuration.
  const { generated } = await prepareRokuProject(root, { outputDirectory: resolve(root, ".roku/recording") });
  if (mode === "pair") {
    const graph = JSON.parse(readFileSync(resolve(generated, "frontend.metafile.json")));
    for (const path of Object.keys(graph.inputs))
      assert.ok(!path.startsWith("../"), "Unexpected input outside the reference app: " + path);
  }
  const host = resolve(root, "host.mjs");
  req("esbuild").buildSync({
    stdin: { contents: readFileSync(resolve(source, "host.mjs"), "utf8"), resolveDir: root },
    outfile: host, format: "esm", platform: "node", bundle: true, define: { __DEV__: "false" },
  });
  execFileSync(process.execPath, ["--permission", "--allow-fs-read=" + root, host, resolve(generated, "application.mjs"), mode], {
    cwd: root, env: { CI: "1" }, timeout: 60000, stdio: "inherit",
  });
}
