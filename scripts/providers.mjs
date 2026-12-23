import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

export function graphFiles(generated, bundler) {
  const file = bundler === "metro" ? "frontend.metro.json" : "frontend.metafile.json";
  const graph = JSON.parse(readFileSync(resolve(generated, file)));
  return Object.keys((graph.metafile ?? graph).inputs).map((f) => f.split("node_modules/").at(-1));
}

export function videoGraph(files, provider) {
  const prefix = provider + "/react-native-video/roku/";
  assert.ok(!files.includes(prefix + "index.tsx"), "Unexpected Video wrapper");
  for (const path of [
    prefix + "RCTVideo.tsx",
    prefix + "VideoManager.ts",
    "react-native-video/src/index.ts",
    "react-native-video/src/Video.tsx",
  ])
    assert.ok(files.includes(path), "Missing Video input " + path);
  for (const file of files.filter((f) => f.startsWith(provider + "/")))
    assert.ok(file.startsWith(prefix), "Unexpected companion input " + file);
}

// Isolated fixture packages in the consumer exercise the renderer's public resolver.
// The installed companion and upstream manifests are never edited.
export async function checkProviders(root, { prepareLibraryBindings, prepareRokuProject }) {
  const write = (path, data) =>
    writeFileSync(resolve(root, path), typeof data === "string" ? data : JSON.stringify(data));
  const config = { name: "ProviderProbe", entry: "App.tsx" };
  const field = { nativeModules: { CaptionPreference: "./factory.js" } };
  const pkg = (name, declaration, peers) => {
    const dir = "node_modules/" + name;
    mkdirSync(resolve(root, dir), { recursive: true });
    write(dir + "/package.json", {
      name,
      version: "1.0.0",
      main: "index.js",
      peerDependencies: peers,
      "react-native-roku": declaration,
    });
    write(dir + "/factory.js", 'export default () => ({language: () => "es"});');
    write(
      dir + "/index.js",
      'import {NativeModules} from "react-native"; export const language = () => NativeModules.CaptionPreference.language();',
    );
  };
  const read = (...names) => {
    write("package.json", {
      name: "probe",
      private: true,
      dependencies: Object.fromEntries(names.map((n) => [n, "1.0.0"])),
    });
    return prepareLibraryBindings(root);
  };
  const peer = "fixture-captions";
  const companion = "fixture-support";
  write("roku.config.json", config);
  pkg(companion, { for: peer, ...field }, { [peer]: "2.0.0" });
  const empty = read(companion);
  assert.equal(empty.library.modules.length, 0);
  assert.equal(empty.library.packages.size, 0);
  assert.match(empty.warnings.join(" "), /does not install/);
  pkg(peer);
  const mismatch = read(peer, companion);
  assert.match(mismatch.warnings.join(" "), /was written for fixture-captions 2.0.0/);
  assert.equal(mismatch.library.modules[0].package, companion);
  pkg(peer, field);
  assert.throws(() => read(peer, companion), /CaptionPreference.*by both/);
  const upstream = read(peer);
  assert.equal(upstream.library.modules[0].package, peer);
  write(
    "App.tsx",
    `
    import React from "react";
    import {Text} from "react-native";
    import {language} from "fixture-captions";
    export default function App() { return <Text>{language()}</Text>; }`,
  );
  write("roku.config.json", { ...config, buildPlugins: ["missing-roku-plugin"] });
  await assert.rejects(prepareRokuProject(root), /missing-roku-plugin.*not installed/);
  for (const bundler of ["esbuild", "metro"]) {
    write("roku.config.json", { ...config, bundler });
    const { generated } = await prepareRokuProject(root, {
      outputDirectory: resolve(root, ".roku", bundler + "-factory"),
    });
    const files = graphFiles(generated, bundler);
    assert.ok(files.includes(peer + "/factory.js"), bundler + " missing upstream factory");
    assert.ok(
      !files.some((f) => f.startsWith(companion + "/") || f.startsWith("@react-native-roku/adapters/")),
    );
  }
  console.log("PASS missing, duplicate, mismatched and upstream-only providers on the packed renderer");
}
