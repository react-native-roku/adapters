// Run the renderer's existing probes on a stock archive and an isolated binding.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const args = process.argv.slice(2);
const candidate = args.at(-1) === "--candidate";
if (candidate) args.pop();
assert.equal(args.length, 5,
  "Expected renderer directory, renderer.tgz, library directory, stock.tgz, fresh output and optional --candidate");
const [root, renderer, library, stock, out] = args.map(p => resolve(p));
const { issuesFor } = await import(pathToFileURL(resolve(root, "scripts/libraryOperations.mjs")));
const read = path => JSON.parse(readFileSync(path));
const sha = (file, algorithm = "sha256") => createHash(algorithm)
  .update(readFileSync(file)).digest(algorithm === "sha512" ? "base64" : "hex");
mkdirSync(out);
const fork = resolve(out, "test.tgz");
const proof = JSON.parse(execFileSync("python3", [
  "-B", "-m", "scripts.reference", library, stock, fork, ...(candidate ? ["--candidate"] : []),
], { cwd: resolve(import.meta.dirname, "..") }));
writeFileSync(resolve(out, "receipt.json"), JSON.stringify(proof, null, 2) + "\n");
const { name, version } = proof;
assert.equal("sha512-" + sha(stock, "sha512"), proof.upstream);
assert.equal("sha512-" + sha(fork, "sha512"), proof.privateArchive);
const rendererHash = sha(renderer);

function scan(bundler, kind, archive) {
  const folder = resolve(out, bundler, kind);
  const args = ["scripts/library-scan.mjs", "--operations", "--archive=" + renderer,
    "--library-archive=" + archive, "--only=" + name, "--bundler=" + bundler,
    "--out=" + folder, "--work=" + resolve(folder, "work")];
  if (process.env.ROKU_STORE) args.push("--store=" + resolve(process.env.ROKU_STORE));
  const run = spawnSync(process.execPath, args, { cwd: root, stdio: "inherit" });
  const { meta, results } = read(resolve(folder, "results.json"));
  assert.equal(meta.bundler, bundler);
  assert.equal(meta.complete, true);
  assert.equal(meta.operations, true);
  assert.equal(meta.pair, null);
  assert.equal(meta.rnr.archiveSha256, rendererHash);
  assert.deepEqual(meta.libraryArchive, { name, version, sha256: sha(archive) });
  assert.equal(results.length, 1);
  const [row] = results;
  assert.equal(row.name, name);
  assert.equal(row.version, version);
  assert.equal(row.bundle?.bundler, bundler);
  assert.equal(row.bundle.implementation, "installed");
  assert.ok(!row.selectedFiles.some(file => file.startsWith("@react-native-roku/adapters/")));
  if (kind === "binding") {
    const { modules, views } = row.bundle.registration;
    assert.deepEqual(modules.sort(), Object.keys(proof.binding.nativeModules ?? {}).sort());
    assert.deepEqual(views.sort(), Object.keys(proof.binding.nativeComponents ?? {}).sort());
    for (const file of Object.keys(proof.lines)) {
      assert.ok(row.selectedFiles.includes(name + "/" + file), "Missing input " + file);
    }
  }
  assert.equal(run.status, kind === "stock" && row.operation.status === "failed" ? 1 : 0);
  return row;
}

const checks = [];
for (const bundler of ["esbuild", "metro"]) {
  const app = scan(bundler, "binding", fork);
  const control = scan(bundler, "stock", stock);
  const issues = issuesFor({ ...app, control }, { pins: { [name]: version }, receipt: { name } });
  assert.deepEqual(issues, []);
  assert.equal(control.operation.status, "failed", "Stock now works. Review removal of this binding.");
  checks.push({ bundler, provider: app.provider, operation: app.operation, stock: control.operation });
}
writeFileSync(resolve(out, "checked.json"), JSON.stringify({ ...proof, rendererHash, checks, deviceQualified: false }, null, 2) + "\n");
console.log("Verified " + name + "@" + version + " in both host bundlers");
