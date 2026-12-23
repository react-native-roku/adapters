import test from "node:test";
import assert from "node:assert/strict";
import { compareContracts } from "../scripts/contracts.mjs";
import { videoGraph } from "../scripts/providers.mjs";
const video = "react-native-video";
const props = "src/specs/VideoNativeComponent.ts";
const manager = "src/specs/NativeVideoManager.ts";
const before = {
  [props]:
    "type EventData = { position: number }; interface VideoNativeProps { onVideoEnd?: Handler<EventData>; }",
  [manager]: "interface VideoManagerType {seekCmd: (position: number) => void;}",
  "src/Video.tsx": "",
  "src/index.ts": "",
  "lib/index.d.ts": "",
};
const compare = (changes) => compareContracts(video, before, { ...before, ...changes });
test("report only relevant contract changes and dynamic lookups", () => {
  assert.deepEqual(compare({ "android/A.java": "mobile only" }), { blockers: [], review: [] });
  const result = compare({
    [manager]: before[manager].replace("}", "resume(): void;}"),
    "src/Video.tsx": "VideoManager[command]();",
  });
  assert.deepEqual(result.blockers, []);
  assert.deepEqual(result.review, [
    "Added VideoManagerType.resume",
    "Dynamic access in src/Video.tsx VideoManager",
  ]);
});
test("removed events, incompatible signatures, changed payloads and moved imports block updates", () => {
  assert.ok(
    compare({ [props]: "interface VideoNativeProps {}" }).blockers.includes(
      "Removed VideoNativeProps.onVideoEnd",
    ),
  );
  for (const key of [manager, props])
    assert.match(
      compare({ [key]: before[key].replace("number", "string") }).blockers[0],
      /Changed signature/,
    );
  const after = { ...before, "src/moved.tsx": "" };
  delete after["src/Video.tsx"];
  assert.deepEqual(compareContracts(video, before, after).blockers, ["Missing required file src/Video.tsx"]);
});
test("storage tracks its native methods and ignores comments", () => {
  const file = "src/NativeAsyncStorageModule.ts";
  const a = { [file]: "interface Spec { clear(): void; }", "src/AsyncStorage.native.ts": "" };
  const run = (code) =>
    compareContracts("@react-native-async-storage/async-storage", a, { ...a, [file]: code });
  assert.deepEqual(run("// unrelated\n" + a[file]).blockers, []);
  assert.deepEqual(run("interface Spec {}").blockers, ["Removed Spec.clear"]);
});
test("Video graphs reject other adapters and a missing upstream component", () => {
  const list = ["RCTVideo.tsx", "VideoManager.ts"].map(
    (f) => "support/react-native-video/roku/" + f,
  );
  assert.throws(() => videoGraph(list, "support"), /Missing Video/);
  list.push("react-native-video/src/index.ts");
  assert.throws(() => videoGraph(list, "support"), /Missing Video/);
  list.push("react-native-video/src/Video.tsx");
  videoGraph(list, "support");
  assert.throws(
    () => videoGraph([...list, "support/react-native-video/roku/index.tsx"], "support"),
    /Unexpected Video wrapper/,
  );
  assert.throws(
    () => videoGraph([...list, "support/other/roku/index.ts"], "support"),
    /Unexpected companion/,
  );
});
