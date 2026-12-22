// The development renderer adds entry and subpath declarations to companions.
// Keep this work out of every released-renderer fixture.
import { createHash } from "node:crypto";
import { readFileSync, cpSync, copyFileSync } from "node:fs";
import { resolve } from "node:path";
import assert from "node:assert/strict";
import { packages, libraries, root, checkLock } from "./catalog.mjs";
import extra from "../pilot/libraries.json" with { type: "json" };
import paths from "../pilot/paths.json" with { type: "json" };

export function expand(app, renderer, { deps, peers, pins }) {
  const tarball = resolve(app, "renderer.tgz");
  copyFileSync(renderer, tarball);
  const integrity = "sha512-" + createHash("sha512").update(readFileSync(tarball)).digest("base64");
  deps["react-native-roku"] = "file:./renderer.tgz";
  for (const name of Object.keys(extra.libraries)) {
    const pin = packages[name];
    cpSync(resolve(root, "pilot", name), resolve(app, "companion", name), { recursive: true });
    pins[name] = { name, version: pin.upstream, integrity: pin.integrity };
    deps[name] = peers[name] = pin.upstream;
  }
  return {
    fields: { ...extra, libraries: { ...libraries, ...extra.libraries } },
    paths: {
      "react-native": ["./node_modules/react-native-roku/dist/types/react-native/index.d.ts"],
      ...paths,
    },
    integrity,
  };
}

export function checkPilotLock(text, pins, integrity) {
  const resolution = "integrity: " + integrity + ", tarball: file:renderer.tgz";
  assert.ok(
    text.includes("react-native-roku@file:renderer.tgz:\n    resolution: {" + resolution + "}"),
    "Local renderer integrity mismatch",
  );
  const { "react-native-roku": renderer, ...others } = pins;
  checkLock(text.replace(resolution, "integrity: " + integrity), others);
}
