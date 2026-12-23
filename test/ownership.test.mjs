import assert from "node:assert/strict";
import test from "node:test";
import { checkRelativeImports } from "../scripts/companion.mjs";
import { deepImports, report } from "../scripts/ownership.mjs";

test("source dependencies include imported types and exclude comments and public subpaths", () => {
  const source = `
    import type { VideoRef } from "@org/video/lib/types";
    export { easing } from "motion/src/easing";
    import "motion/next";
    import "react-native-roku/build";
    // import "motion/src/unused";
  `;
  assert.deepEqual(deepImports(source, ["@org/video", "motion"]), [
    "@org/video/lib/types",
    "motion/src/easing",
  ]);
});

test("ownership compares identities even when counts stay the same", () => {
  const row = { lines: 12, entry: false, files: [], subpaths: [], imports: ["a/src/new"] };
  const current = { rows: { a: row, b: row }, exceptions: ["c"] };
  const previous = { rows: { a: { ...row, lines: 42, entry: true, imports: ["a/src/old"] }, c: row } };
  const result = report({ base: "f".repeat(40), current, previous });
  assert.match(result, /a .* -30 lines, restored entry, imports changed/);
  assert.match(result, /b .* added/);
  assert.match(result, /c .* removed/);
  assert.match(result, /Outside the companion .* c/);
  assert.doesNotMatch(report({ current }), /added|removed/);
});

test("packed source cannot rely on a fork's unpublished type files", () => {
  const files = new Map([
    ["lib/roku/index.ts", 'import type { Spec } from "../src/NativeModule";'],
    ["lib/roku/other.ts", 'export { default } from "./index.js";'],
  ]);
  assert.throws(() => checkRelativeImports(files), /missing companion file .*NativeModule/);
  files.set("lib/src/NativeModule.d.ts", "export interface Spec {}");
  checkRelativeImports(files);
});
