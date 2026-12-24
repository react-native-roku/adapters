import assert from "node:assert/strict";
import { bindingMembers, rendererImports } from "../compatibility/bindingNames.mjs";
export { rendererImports };
import introductions from "../compatibility/binding-names.json" with { type: "json" };
import { developmentRenderer } from "./catalog.mjs";

// The ledger follows release order, including earlier React Native minors.
// Never advertise another minor just because all the imports are old.
export function rendererPeer(files, ledger = introductions, version = developmentRenderer.version, level) {
  const [major, minor] = version.split(".");
  const line = major + "." + minor + ".";
  const required = new Set(level === undefined ? [] : ["binding#" + level]);
  const members = new Set();
  for (const [path, bytes] of files) {
    if (!/\.[cm]?[jt]sx?$/.test(path)) continue;
    const source = bytes.toString();
    for (const name of rendererImports(path, source)) required.add(name);
    for (const field of bindingMembers(path, source)) members.add(field);
  }
  let floor = line + "0";
  const imports = new Set(required);
  for (const [since, exports] of Object.entries(ledger)) {
    for (const key of exports) {
      const [entry, name, field] = key.split("#");
      const wildcard = entry + "#*";
      if (!imports.has(entry + "#" + name) && !imports.has(wildcard)) continue;
      if (field !== undefined && !members.has(field)) continue;
      required.delete(key);
      required.delete(wildcard);
      if (since.startsWith(line)) floor = since;
    }
  }
  assert.equal(required.size, 0, "Unknown renderer imports: " + [...required].join(", "));
  return ">=" + floor + " <" + major + "." + (Number(minor) + 1) + ".0-0";
}
