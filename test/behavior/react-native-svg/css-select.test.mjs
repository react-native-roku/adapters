import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { join } from "node:path";
import test from "node:test";

test("the installed SVG selector and DOM utilities can match nested nodes", () => {
  const app = createRequire(join(process.env.EXPO_NODE_MODULES, "../package.json"));
  const svg = createRequire(app.resolve("react-native-svg/package.json"));
  const select = svg("css-select").default;
  const { Element } = createRequire(svg.resolve("css-select"))("domhandler");
  const path = new Element("path", { class: "focused" });
  const root = new Element("svg", {}, [path]);
  path.parent = root;
  assert.deepEqual(select("svg > path.focused", root), [path]);
  assert.deepEqual(select("path.missing", root), []);
});
