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
  webTransport: async () => { throw Error("Recording test is offline"); },
});

async function screen(text, active, hidden) {
  for (let i = 0; i < 150; i++) {
    if (errors.length) throw errors[0];
    if (app.input.isTargetEnabled(active) && (!hidden || !app.input.isTargetEnabled(hidden)) &&
        [...scene.nodes.values()].some(node => node.fields.text === text)) return;
    await wait(20);
  }
  const labels = [...scene.nodes.values()].map(node => node.fields.text).filter(Boolean);
  assert.fail(JSON.stringify({ text, labels, active, enabled: app.input.isTargetEnabled(active), hidden }));
}

async function router() {
  await screen("Home", "home", "details");
  app.input.observeFocus("home", true);
  app.select();
  await screen("Details 42", "details", "home");
  app.input.observeFocus("details", true);
  assert.equal(app.remote({ key: "back", phase: "down" }), true);
  app.remote({ key: "back", phase: "up" });
  await screen("Returned", "home", "details");
}

async function video() {
  await screen("https://fixture.invalid/first.mp4", "replace");
  app.input.observeFocus("replace", true);
  app.select();
  const second = "https://fixture.invalid/second.mpd";
  await screen(second, "replace");
  const videos = [...scene.nodes.values()].filter(node => node.type === "video");
  assert.equal(videos.length, 1);
  const fields = videos[0].fields.content.fields;
  assert.equal(fields.url, second);
  assert.equal(fields.maxBandwidth, 2500);
  assert.deepEqual(fields.drmParams,{keySystem:"widevine",licenseServerURL:"https://fixture.invalid/license"});
  app.select();
  await screen("C30_VIDEO_DRM","replace");
  assert.ok(![...scene.nodes.values()].some(node => node.type === "video"));
}

const checkVideo = process.argv[3] === "video";
try {
  await app.whenCommitted();
  await (checkVideo ? video() : router());
} finally {
  await app.dispose();
}
assert.equal(app.inputSnapshot().targets, 0);
assert.equal(app.inputSnapshot().observers, 0);
assert.deepEqual(errors, []);
console.log(checkVideo ? "Video ref, loader replacement and cleanup passed"
  : "Router Select, dynamic route, covered screen, Back, state and cleanup passed");
