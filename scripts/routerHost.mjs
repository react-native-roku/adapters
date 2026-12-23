// Bundled against the clean consumer. Only the recording host reports focus.
import assert from "node:assert/strict";
import process from "node:process";
import { setTimeout as wait } from "node:timers/promises";
import { RecordingSceneGraph } from "react-native-roku/testing";
import { NativeSystemState } from "react-native-roku/system";
import { absentApplicationGlobals, hideApplicationGlobals } from "./node_modules/react-native-roku/build/applicationGlobals.mjs";
import profile from "./node_modules/react-native-roku/build/rokuGlobals.json";

const scene = new RecordingSceneGraph();
const errors = [];
void globalThis.Request;
hideApplicationGlobals(globalThis, absentApplicationGlobals(profile, "node"));
const { mountApplication } = await import(process.argv[2]);
const app = mountApplication({
  scene,
  system: new NativeSystemState({ appState: "active" }),
  viewport: { width: 1280, height: 720 },
  text: { prepare() {}, metrics: () => ({ lineHeight: 24, width: value => value.length * 10 }) },
  onError: error => errors.push(error),
  requestExit: () => errors.push(Error("Unexpected exit")),
  webTransport: async () => { throw Error("Router test is offline"); },
});

async function screen(text, active, hidden) {
  for (let i = 0; i < 150; i++) {
    if (errors.length) throw errors[0];
    if (app.input.isTargetEnabled(active) && !app.input.isTargetEnabled(hidden) &&
        [...scene.nodes.values()].some(node => node.fields.text === text)) return;
    await wait(20);
  }
  assert.fail("Expected " + text + " with only " + active + " enabled");
}

try {
  await app.whenCommitted();
  await screen("Home", "home", "details");
  app.input.observeFocus("home", true);
  app.select();
  await screen("Details 42", "details", "home");
  app.input.observeFocus("details", true);
  assert.equal(app.remote({ key: "back", phase: "down" }), true);
  app.remote({ key: "back", phase: "up" });
  await screen("Returned", "home", "details");
} finally {
  await app.dispose();
}
assert.equal(app.inputSnapshot().targets, 0);
assert.equal(app.inputSnapshot().observers, 0);
assert.deepEqual(errors, []);
console.log("Router Select, dynamic route, covered screen, Back, state and cleanup passed");
