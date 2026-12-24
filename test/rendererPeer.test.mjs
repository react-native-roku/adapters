import test from "node:test";
import assert from "node:assert/strict";
import { rendererImports, rendererPeer } from "../scripts/rendererPeer.mjs";

const path = "binding.ts";
const ledger = {
  "0.86.0": ["react-native-roku/image#Image"],
  "0.88.4-rc.0": ["react-native-roku/image#Source"],
  "0.88.4-rc.1": ["react-native-roku/image#Poster"],
};
const peer = (text) => rendererPeer(new Map([[path, Buffer.from(text)]]), ledger, "0.88.4-rc.1");

test("the last required export determines the peer floor, including erased TypeScript names", () => {
  assert.equal(peer('import { Image as Poster } from "react-native-roku/image";'), ">=0.88.0 <0.89.0-0");
  assert.equal(peer('export type { Source as Poster } from "react-native-roku/image";'), ">=0.88.4-rc.0 <0.89.0-0");
  assert.equal(peer('type P = import("react-native-roku/image").Poster;'), ">=0.88.4-rc.1 <0.89.0-0");
  assert.equal(peer('import * as Image from "react-native-roku/image";'), ">=0.88.4-rc.1 <0.89.0-0");
  assert.throws(() => peer('import { Typo } from "react-native-roku/image";'), /image#Typo/);
});

test("imports are unique, qualified by entry and unaffected by comments or other packages", () => {
  const names = rendererImports(path, `
    // import { Poster } from "react-native-roku/image";
    import { Poster } from "another";
    import { type Image, Source as S } from "react-native-roku/image";
    export { Image } from "react-native-roku/image";
    type T = import("react-native-roku/drawing").Image;
  `);
  assert.deepEqual([...names], ["react-native-roku/image#Image", "react-native-roku/image#Source", "react-native-roku/drawing#Image"]);
});

test("a new field in a helper raises the generated peer without aging the original name", async () => {
  const { nameLedger } = await import("../scripts/bindingReport.mjs");
  const history = nameLedger({
    levels: { 1: "0.88.4-rc.1" },
    entries: {
      "react-native-roku/primitives": {
        View: { since: "0.88.4-rc.0", fields: { mode: "0.88.4-rc.2" } },
      },
    },
  });
  const files = new Map([
    ["view.tsx", 'import { View as Surface } from "react-native-roku/primitives"; import { props } from "./props"; <Surface {...props}/>'],
    ["props.ts", 'export const props = { label: "mode" };'],
  ]);
  const range = () => rendererPeer(files, history, "0.88.4-rc.1", 1);
  assert.equal(range(), ">=0.88.4-rc.1 <0.89.0-0");
  files.set("props.ts", 'export const props = { ["mode"]: "auto" };');
  assert.equal(range(), ">=0.88.4-rc.2 <0.89.0-0");
  files.set("props.ts", 'const key = "mode" as const; const other = key; export const props = { [other]: "auto" };');
  assert.equal(range(), ">=0.88.4-rc.2 <0.89.0-0");
  files.set("view.tsx", 'import * as Views from "react-native-roku/primitives";');
  assert.equal(range(), ">=0.88.4-rc.2 <0.89.0-0");
});
