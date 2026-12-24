// Bundled against the clean consumer. Only the recording host reports focus.
import assert from "node:assert/strict";
import process from "node:process";
import { setTimeout as wait } from "node:timers/promises";
import { RecordingSceneGraph } from "react-native-roku/testing";
import { NativeSystemState } from "react-native-roku/system";
import { absentApplicationGlobals, hideApplicationGlobals } from "./node_modules/react-native-roku/build/applicationGlobals.mjs";
import profile from "./node_modules/react-native-roku/build/rokuGlobals.json";
import { webcrypto } from "node:crypto";
import catalog from "./operations.json" with { type: "json" };

const sections = new Map();
function section(name) {
  if (!sections.has(name)) sections.set(name, new Map());
  return sections.get(name);
}
const sync = {
  keys: name => [...section(name).keys()],
  read: (name, key) => section(name).get(key) ?? null,
  async write(name, key, value) {
    if (value === null) section(name).delete(key);
    else section(name).set(key, value);
  },
};
const services = {
  storage: { ...sync, sync },
  randomUUID: () => webcrypto.randomUUID(),
  randomBytes: length => webcrypto.getRandomValues(new Uint8Array(length)),
};
const textRaster = {
  async acquirePixels({ width, height, pixels }) {
    const data = typeof pixels === "function" ? pixels() : pixels;
    assert.ok(data instanceof Uint8Array && data.length >= width * height * 4);
    return { image: { uri: "pkg:/raster.png", width, height, inset: 0 }, release() {} };
  },
  dispose() {},
};

const lines = [];
const log = console.log;
console.log = (...args) => {
  lines.push(args.join(" "));
  log(...args);
};

const scene = new RecordingSceneGraph();
const errors = [];
void globalThis.Request;
hideApplicationGlobals(globalThis, absentApplicationGlobals(profile, "node"));
const { mountApplication } = await import(process.argv[2]);
const app = mountApplication({
  scene, services, textRaster,
  system: new NativeSystemState({ appState: "active" }),
  viewport: { width: 1280, height: 720 },
  text: { prepare() {}, metrics: () => ({ lineHeight: 24, width: value => value.length * 10 }) },
  onError: error => errors.push(error),
  requestExit: () => errors.push(Error("Unexpected exit")),
  webTransport: async () => { throw Error("Recording test is offline"); },
});

async function until(test, label) {
  for (let i = 0; i < 300; i++) {
    if (errors.length) throw errors[0];
    if (test()) return;
    await wait(10);
  }
  assert.fail("Timeout waiting for " + label);
}
const line = prefix => until(() => lines.some(l => l.startsWith(prefix)), prefix);
async function focus(id) {
  await until(() => app.input.isTargetEnabled(id), id);
  app.input.observeFocus(id, true);
  await wait(20);
}
async function video(operation) {
  const current = () => [...scene.nodes.values()].find(n => n.type === "video");
  if (operation === "reopen-three") {
    const ids = new Set();
    for (let i = 1; i <= 3; i++) {
      await focus("clip-open");
      app.select();
      await until(() => current()?.fields.control === "play", "reopen " + i);
      await focus("clip-playing");
      await line("CLIP playing focus " + i);
      const video = current();
      assert.ok(!ids.has(video.id));
      ids.add(video.id);
      const subtree = new Set();
      for (let node = video; node; node = node.parent) subtree.add(node.id);
      const before = scene.operations.length;
      scene.emit(video, "state", "playing");
      for (const time of [0.2, 1.3]) {
        scene.emit(video, "positionInfo", { epoch: 0, video: time });
        scene.emit(video, "position", time);
      }
      await until(() => !current(), "close " + i);
      const changes = scene.operations.slice(before);
      const stop = changes.findIndex(e => e.node === video.id && e.field === "control" && e.value === "stop");
      const remove = changes.findIndex(e => e.operation === "remove" && subtree.has(e.node));
      assert.ok(stop >= 0 && remove > stop, "stop before remove for cycle " + i);
      await focus("clip-open");
      await line("CLIP opener " + i);
    }
    return;
  }
  await until(() => current()?.fields.control === "play", "play");
  const node = current();
  assert.equal(node.fields.content.fields.url, "pkg:/clip.mp4");
  const emit = (field, value) => scene.emit(node, field, value);
  const position = video => { emit("positionInfo", { epoch: 0, video }); emit("position", video); };
  emit("duration", 8);
  emit("state", "playing");
  position(1);
  if (operation === "subtitle-track") {
    const track = { Language:"eng", Description:"English", TrackName:"pkg:/captions.srt" };
    assert.deepEqual(node.fields.content.fields.subtitleTracks, [track]);
    emit("availableSubtitleTracks", [track]);
    await until(() => node.fields.subtitleTrack === track.TrackName && !node.fields.suppressCaptions, "sidecar selection");
    emit("currentSubtitleTrack", track.TrackName);
    await until(() => lines.some(l => l.startsWith("CLIP captions ") && l.includes('"selected":true')), "selected subtitle");
    position(2);
    await line("CLIP subtitle selected 2");
    return;
  }
  if (operation === "overlay-select") {
    await focus("clip-overlay");
    app.select();
    await line("CLIP select 1");
    assert.equal(node.fields.control, "play");
    position(2);
    await line("CLIP advanced 1 2");
    return;
  }
  if (operation === "play-pause-resume") {
    await until(() => node.fields.control === "pause", "pause");
    emit("state", "paused");
    await until(() => ["resume", "play"].includes(node.fields.control), "resume");
    emit("state", "playing");
  } else {
    await until(() => node.fields.seek === 5, "seek");
    position(5);
    position(5.1);
  }
  position(7.9);
  emit("state", "finished");
}

try {
  await app.whenCommitted();
  await focus("home");
  app.select();
  await focus("details");
  assert.equal(app.input.isTargetEnabled("home"), false);
  assert.equal(app.remote({ key: "back", phase: "down" }), true);
  app.remote({ key: "back", phase: "up" });
  await line("LIBREF expo-router push-back pass");
  await focus("home");
  if (process.argv[3] !== "bundled") await runCatalog();
} finally {
  await app.dispose();
}
assert.equal(app.inputSnapshot().targets, 0);
assert.deepEqual(errors, []);
assert.deepEqual(lines.filter(l => l.startsWith("LIBREF ") && l.endsWith(" fail")), []);

// The public baseline is for launch and first open only. Its libraries
// have a different API surface from the companion being qualified.
async function runCatalog() {
  app.select();
  for (const [library, operations] of Object.entries(catalog)) {
    if (library === "expo-router") continue;
    for (const op of operations) {
      await line("LIBREADY " + library + " " + op + " run");
      await focus("run");
      const box = op === "withTiming"
        ? [...scene.nodes.values()].find(n => n.fields.id === "timing-box")
        : null;
      if (op === "withTiming") {
        assert.ok(box, "Missing timing box");
        assert.deepEqual(box.fields.translation, [0, 0]);
        assert.equal(box.fields.opacity ?? 1, 1);
      }
      app.select();
      if (library === "react-native-video") await video(op);
      await line("LIBREF " + library + " " + op + " ");
      if (box) {
        await app.whenCommitted();
        assert.deepEqual(box.fields.translation, [360, 0]);
        assert.equal(box.fields.opacity, 0.5);
      }
    }
    await line("LIBREADY " + library + " next run");
    await focus("run");
    app.select();
  }
}
