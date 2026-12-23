import assert from "node:assert/strict";
import { resolve } from "node:path";
import { readFileSync } from "node:fs";

export const companion = "@react-native-roku/adapters";

// For a full comparison install the packed pair, public renderer, and a pair
// differing only in the router adapter. The stock pair supplies the other arm.
export function routerMode(directory) {
  const file = resolve(directory, "node_modules", companion, "package.json");
  const fields = JSON.parse(readFileSync(file))["react-native-roku"];
  const router = fields.libraries["expo-router"];
  assert.ok(router, "Missing Router binding");
  return router.entry ? "router-roku-entry" : "router-own";
}

export function* modes(directory, selected) {
  if (selected) {
    assert.ok(["pair", "bundled", "router-roku-entry", "router-own"].includes(selected));
    yield selected;
    return;
  }
  yield "pair";
  yield "bundled";
  yield routerMode(resolve(directory, "pair")) === "router-own" ? "router-roku-entry" : "router-own";
}
