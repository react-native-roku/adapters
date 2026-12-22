import { copyFileSync } from "node:fs";
import { resolve } from "node:path";
import assert from "node:assert/strict";
import { checkLock } from "./catalog.mjs";

export function expand(app, build, deps) {
  copyFileSync(build.runtime, resolve(app, "renderer.tgz"));
  copyFileSync(build.companion, resolve(app, "adapters.tgz"));
  deps["react-native-roku"] = "file:./renderer.tgz";
}

export function checkPilotLock(text, pins, integrity, companion) {
  function local(name, filename, digest) {
    const resolution = "integrity: " + digest + ", tarball: file:" + filename;
    const key = name + "@file:" + filename;
    const quoted = name.startsWith("@") ? "'" + key + "'" : key;
    assert.ok(
      text.includes("  " + quoted + ":\n    resolution: {" + resolution + "}"),
      name + " local archive integrity mismatch",
    );
    text = text.replace(resolution, "integrity: " + digest);
  }
  local("react-native-roku", "renderer.tgz", integrity);
  if (companion) local(companion.name, "adapters.tgz", companion.companionIntegrity);
  const { "react-native-roku": renderer, ...others } = pins;
  for (const [key, pin] of Object.entries(others)) {
    if (!pin.file) continue;
    local(pin.name, pin.file, pin.integrity);
    delete others[key];
  }
  checkLock(text, others);
}
