import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import test from "node:test";
import { packFiles } from "../scripts/companion.mjs";

test("the caller's umask cannot change packed modes or archive bytes", (t) => {
  const files = new Map([
    ["package.json", JSON.stringify({ name: "pack-fixture", version: "1.0.0" })],
    ["nested/entry.ts", "export const value = 1;\n"],
  ]);
  function build(mask) {
    const dir = mkdtempSync(resolve(tmpdir(), "pack-mode-"));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    const previous = process.umask(mask);
    try {
      const { files: entries, filename } = packFiles(dir, files);
      assert.deepEqual(entries.map(({ mode }) => mode), [0o644, 0o644]);
      return createHash("sha256").update(readFileSync(resolve(dir, filename))).digest("hex");
    } finally {
      process.umask(previous);
    }
  }
  assert.equal(build(0o022), build(0o077));
});
