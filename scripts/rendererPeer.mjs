import assert from "node:assert/strict";
import { rendererImports } from "../compatibility/bindingNames.mjs";
export { rendererImports };
import introductions from "../compatibility/binding-names.json" with { type: "json" };
import { developmentRenderer } from "./catalog.mjs";

// The ledger follows release order, including earlier React Native minors.
// Never advertise another minor just because all the imports are old.
export function rendererPeer(files, ledger = introductions, version = developmentRenderer.version, level) {
  const [major, minor] = version.split(".");
  const line = major + "." + minor + ".";
  const required = new Set(level === undefined ? [] : ["binding#" + level]);
  for (const [path, bytes] of files) {
    if (!/\.[cm]?[jt]sx?$/.test(path)) continue;
    for (const name of rendererImports(path, bytes.toString())) required.add(name);
  }
  let floor = line + "0";
  const namespaces = new Set([...required].filter((name) => name.endsWith("#*")));
  for (const [since, exports] of Object.entries(ledger)) {
    for (const key of exports) {
      const wildcard = key.slice(0, key.lastIndexOf("#")) + "#*";
      const used = required.delete(key);
      if (!used && !namespaces.has(wildcard)) continue;
      required.delete(wildcard);
      if (since.startsWith(line)) floor = since;
    }
  }
  assert.equal(required.size, 0, "Unknown renderer imports: " + [...required].join(", "));
  return ">=" + floor + " <" + major + "." + (Number(minor) + 1) + ".0-0";
}
