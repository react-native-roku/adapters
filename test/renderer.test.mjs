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
