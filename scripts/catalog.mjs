import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

export const root = resolve(import.meta.dirname, "..");
const read = (path) => JSON.parse(readFileSync(resolve(root, path)));
export const { renderer, developmentRenderer, sources, packages } = read("compatibility/catalog.json");
export const matrix = read("compatibility/matrix.json");
export const libraries = read("adapters/libraries.json");
// Keep the published preview reproducible when the new renderer can drop a binding.
export const { withoutBinding, ...additional } = read("pilot/libraries.json");
export const developmentLibraries = { ...libraries, ...additional.libraries };
for (const name of withoutBinding) {
  assert.ok(
    Object.hasOwn(packages, name) && !Object.hasOwn(additional.libraries, name),
    "Invalid upstream package " + name,
  );
  delete developmentLibraries[name];
}
export const toolchain = read("fixtures/toolchain.json");

export function plan(profile, host, expanded = false) {
  assert.ok(Object.hasOwn(matrix, profile), "Unknown profile");
  assert.ok(Object.hasOwn(toolchain.hosts, host), "Unknown host");
  const changes = matrix[profile];
  const companion = profile !== "published";
  assert.equal(changes === null, !companion);
  for (const name of Object.keys(changes ?? {}))
    assert.ok(
      Object.hasOwn(libraries, name) ||
        (profile === "candidate" && Object.hasOwn(additional.libraries, name)),
      "A scoped preview requires a new release: " + name,
    );
  const pins = { "react-native-roku": { name: "react-native-roku", ...renderer } };
  const peers = {};
  for (const [name, p] of Object.entries(packages)) {
    if (
      companion &&
      (Object.hasOwn(libraries, name) ||
        (expanded && (Object.hasOwn(additional.libraries, name) || withoutBinding.includes(name))))
    ) {
      const { version, integrity } = changes[name] ?? { version: p.upstream, integrity: p.integrity };
      pins[name] = { name, version, integrity };
      if (!expanded || Object.hasOwn(developmentLibraries, name)) peers[name] = version;
    } else pins[name] = { name: p.preview, version: p.version, integrity: p.previewIntegrity };
  }
  const deps = { ...toolchain.shared, "react-native": toolchain.hosts[host] };
  for (const [name, p] of Object.entries(pins)) {
    assert.match(p.version, /^\d+\.\d+\.\d+(?:-[\w.-]+)?$/);
    assert.match(p.integrity, /^sha512-[A-Za-z0-9+/]{86}==$/);
    deps[name] = p.name === name ? p.version : "npm:" + p.name + "@" + p.version;
  }
  // The original Reanimated JS entry imports React Native Web style utilities.
  if (expanded && companion) deps["react-native-web"] = "0.21.4";
  return { deps, peers, pins, companion };
}

// pnpm 11 writes package integrity on the line below its exact package key.
export function checkLock(text, pins) {
  const lines = text.split("\n");
  for (const { name, version, integrity } of Object.values(pins)) {
    const key = name + "@" + version;
    const index = lines.findIndex((line) => line === "  " + key + ":" || line === "  '" + key + "':");
    assert.ok(index >= 0, "Missing " + key);
    assert.equal(lines[index + 1], "    resolution: {integrity: " + integrity + "}", key + " integrity");
  }
  for (const line of lines)
    if (!line.trimStart().startsWith("deprecated:"))
      assert.doesNotMatch(line, /file:\/|link:\/|tarball:|git\+|https?:\/\//);
}

// Temporary approval for the initial public fixture run. The digest binds all
// 26 published names, exact versions and SHA-512 values. Never roll it forward.
export function previewAgeExceptions(pins, now = Date.now()) {
  if (now >= Date.parse("2026-12-23T14:10:00Z")) return [];
  const published = Object.values(plan("published", "rn").pins);
  const entry = (p) => p.name + "@" + p.version + " " + p.integrity;
  const approved = new Set(published.map(entry));
  const digest = createHash("sha256")
    .update([...approved].sort().join("\n"))
    .digest("hex");
  if (digest !== "b7b7f3b9117453570456d93c6e515740a7b7574fad98b93aa85becbb78e071a8") return [];
  return Object.values(pins)
    .filter((p) => approved.has(entry(p)))
    .map((p) => p.name + "@" + p.version);
}
