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
  const root = process.cwd();
  assert.throws(() => plugin.prepareEntry({ root, routes, entries: new Map() }), /binding/);
  const entries = new Map([["expo-router", "installed"], ["expo-router/react-navigation", "facade"]]);
  const { source, facade } = plugin.prepareEntry({ root, routes, entries });
  assert.match(source, /index\.roku\.tsx/);
  assert.doesNotMatch(source, /index\.tv|\.test\.|\.web\.|\+api/);
  assert.match(facade, /from "facade"/);
  assert.equal(plugin.resolveLibrary({ library: { entries: new Map() } }), undefined);
});

test("packed Router restores the previous location on Back and cleans up subscribers", () => {
  const result = req("esbuild").buildSync({
    entryPoints: [join(provider, "expo-router/roku/RouterStore.ts")],
    platform: "node", format: "cjs", bundle: true, write: false,
  });
  const file = join(process.cwd(), "router-store-probe.cjs");
  writeFileSync(file, result.outputFiles[0].contents);
  const { RouterStore } = req(file);
  const store = new RouterStore("/home");
  const home = store.getSnapshot();
  let changes = 0;
  const unsubscribe = store.subscribe(() => changes++);
  store.push("/details");
  store.replace("/details/2");
  store.back();
  assert.equal(store.getSnapshot(), home);
  assert.equal(store.canGoBack(), false);
  assert.equal(changes, 3);
  assert.throws(() => store.push("relative"), /absolute/);
  unsubscribe();
  store.dispose();
  assert.equal(store.listenerCount, 0);
  assert.throws(() => store.push("/details"), /disposed/);
});
