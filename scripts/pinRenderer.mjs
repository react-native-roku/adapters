import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { bindingReport } from "./bindingReport.mjs";
import { integrity } from "./companion.mjs";
import { root } from "./catalog.mjs";

const [path,...extra] = process.argv.slice(2);
assert.ok(path && !extra.length, "pnpm renderer:pin ARCHIVE");
const archive = resolve(path);
const { commit, version } = JSON.parse(execFileSync("tar", ["-xOzf", archive, "package/provenance.json"]));
assert.match(commit,/^[0-9a-f]{40}$/);
const contentSha256 = execFileSync("python3", ["-B","-m","scripts.renderer_manifest",archive,commit,version],
  { cwd:root,encoding:"utf8" }).trim();
const file = resolve(root,"compatibility/catalog.json");
const catalog = JSON.parse(readFileSync(file));
catalog.developmentRenderer = {version, commit, contentSha256, integrity:integrity(archive)};
bindingReport(archive,true);
writeFileSync(file, JSON.stringify(catalog,null,2) + "\n");
console.log("Pinned clean renderer", version, commit, "Review compatibility/ before committing.");
