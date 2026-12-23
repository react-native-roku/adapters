import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import test from "node:test";

const modules = process.env.EXPO_NODE_MODULES;
const req = createRequire(join(modules, "../package.json"));
const provider = join(modules, process.env.ROKU_COMPANION_NAME);
const plugin = req(join(provider, "project.mjs"));

test("packed Router selects Roku routes and ignores tests, foreign files and API handlers", (t) => {
  const routes = mkdtempSync(join(tmpdir(), "roku-routes-"));
  t.after(() => rmSync(routes, { recursive: true, force: true }));
  for (const file of ["index.tsx", "index.tv.tsx", "index.roku.tsx", "screen.web.tsx", "index.test.tsx", "foo+api.ts"])
    writeFileSync(join(routes, file), "");
  const { source, facade } = plugin.prepareEntry({ routes });
  assert.match(source, /index\.roku\.tsx/);
  assert.doesNotMatch(source, /index\.tv|\.test\.|\.web\.|\+api/);
  assert.match(source, /import { ExpoRoot } from "expo-router"/);
  assert.equal(facade, undefined);
  assert.equal(plugin.resolveLibrary, undefined);
});

test("the installed Router owns the root, subpaths and declarations", () => {
  const binding = req(join(provider, "package.json"))["react-native-roku"].libraries["expo-router"];
  assert.deepEqual(Object.keys(binding), ["files"]);
  const paths = req(join(provider, "tsconfig.json")).compilerOptions.paths;
  assert.ok(!Object.keys(paths).some((key) => key === "expo-router" || key.startsWith("expo-router/")));
});

test("both file overrides are limited to the missing native features", () => {
  const { files } = req(join(provider, "package.json"))["react-native-roku"].libraries["expo-router"];
  const values = Object.values(files);
  assert.equal(values.length, 2);
  const { outputFiles } = req("esbuild").buildSync({
    stdin: { contents: values.map(file => "export * from " + JSON.stringify(file)).join(";"), resolveDir: provider },
    platform: "node", format: "cjs", bundle: true, write: false,
  });
  const file = join(process.cwd(), "router-files.cjs");
  writeFileSync(file, outputFiles[0].contents);
  const { processFonts, ExperimentalStackView } = req(file);
  const families = ["Heading", undefined, "System"];
  assert.equal(processFonts(families), families);
  assert.throws(ExperimentalStackView, /Use Stack on Roku/);
});

test("upstream navigation events return a cleanup function and isolate subscriptions", () => {
  const { internalNavigationEvents: events } = req("expo-router/build/global-state/internalNavigationEvents");
  const received = [];
  const stop = events.addListener("actionDispatched", (event) => received.push(event));
  const action = { actionType: "GO_BACK", state: {} };
  try {
    events.emit("routePreloaded", { routeKey: "home", state: {} });
    events.emit("actionDispatched", action);
  } finally {
    stop();
  }
  events.emit("actionDispatched", action);
  assert.deepEqual(received, [action]);
});
