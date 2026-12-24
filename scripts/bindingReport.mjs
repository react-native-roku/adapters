// Read the contract without evaluating code from the archive. A renderer
// update is a reviewed change to the scanner and the exported name history.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { root } from "./catalog.mjs";

export function nameLedger(report) {
  const ledger = {};
  for (const [level, since] of Object.entries(report.levels)) {
    (ledger[since] ??= []).push("binding#" + level);
  }
  for (const [entry, names] of Object.entries(report.entries)) {
    for (const [name, { since, fields }] of Object.entries(names)) {
      const key = entry + "#" + name;
      (ledger[since] ??= []).push(key);
      for (const [member, version] of Object.entries(fields ?? {}))
        (ledger[version] ??= []).push(key + "#" + member);
    }
  }
  // Release candidates precede stable versions of the same patch.
  const parts = version => {
    const match = /^(\d+)\.(\d+)\.(\d+)(?:-([a-z]+)\.(\d+))?$/.exec(version);
    assert.ok(match, "Unknown renderer release " + version);
    const [, major, minor, patch, tag, serial] = match;
    return [+major, +minor, +patch, tag ?? "~", +(serial ?? 0)];
  };
  const ordered = Object.keys(ledger).sort((a,b) => {
    const left = parts(a), right = parts(b);
    for (const i of left.keys()) {
      if (left[i] !== right[i]) return left[i] < right[i] ? -1 : 1;
    }
    return 0;
  });
  return Object.fromEntries(ordered.map(version => [version, ledger[version].sort()]));
}

export function bindingReport(archive, update = false) {
  const get = name => execFileSync("tar", ["-xOzf", archive, "package/build/" + name], { encoding:"utf8" });
  const ledger = nameLedger(JSON.parse(get("bindingAPI.json")));
  const sources = {
    "binding-names.json": JSON.stringify(ledger, null, 2) + "\n",
    "bindingNames.mjs": get("bindingNames.mjs"),
  };
  for (const [name, contents] of Object.entries(sources)) {
    const path = resolve(root, "compatibility", name);
    if (update) writeFileSync(path, contents);
    else assert.ok(readFileSync(path, "utf8") === contents, name + " does not match the renderer. Run pnpm renderer:pin ARCHIVE.");
  }
}
