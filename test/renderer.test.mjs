import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { prepareRenderer, snapshot } from "../scripts/renderer.mjs";
import { integrity } from "../scripts/companion.mjs";

test("only an exact pinned snapshot can replace or reuse the renderer cache", (t) => {
  const dir = mkdtempSync(resolve(tmpdir(), "renderer-pin-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = resolve(dir, "renderer.tgz");
  writeFileSync(file, "expected");
  const pin = { commit: "a".repeat(40), integrity: integrity(file) };
  assert.equal(prepareRenderer(pin, dir, assert.fail), file);
  writeFileSync(file, "stale");
  const build = (data) => (_, commit, output) => {
    assert.equal(commit, pin.commit);
    writeFileSync(output, data);
  };
  assert.throws(() => prepareRenderer(pin, dir, build("different")), /differs/);
  assert.equal(readFileSync(file, "utf8"), "stale");
  assert.equal(prepareRenderer(pin, dir, build("expected")), file);
  assert.equal(integrity(file), pin.integrity);
  assert.throws(() => snapshot(dir, "main", file), /match/);
});

test("registry promotion requires matching companion bytes and release provenance", async () => {
  const { registryPin, promote } = await import("../scripts/renderer.mjs");
  const version = "0.88.4-rc.2";
  const release = { name: "react-native-roku", version, tag: "v" + version, mode: "release", clean: true, commit: "b".repeat(40) };
  const use = (record, bytes) => registryPin({ version }, record, "sha512-test", Buffer.from("same"), Buffer.from(bytes));
  assert.deepEqual(use(release, "same"), { registry: true, version, commit: release.commit, integrity: "sha512-test" });
  assert.throws(() => use(release, "changed"), /packed companion/);
  assert.throws(() => use({ ...release, mode: "snapshot" }, "same"));
  assert.throws(() => use({ ...release, clean: false }, "same"));
  assert.throws(() => promote("latest", assert.fail), /reviewed/);
});
