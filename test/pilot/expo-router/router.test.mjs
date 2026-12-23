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

test("flat and file routers preserve the same URL bindings and query updates", () => {
  const { outputFiles } = req("esbuild").buildSync({
    stdin: {
      resolveDir: join(provider, "expo-router/roku"),
      contents: 'export {RouterStore} from "./RouterStore"; export {NavigationStore} from "./NavigationStore";',
    },
    platform: "node", format: "cjs", bundle: true, write: false,
  });
  const file = join(process.cwd(), "router-params.cjs");
  writeFileSync(file, outputFiles[0].contents);
  const { RouterStore, NavigationStore } = req(file);
  const href = { pathname: "/titles/[id]/[...rest]", params: { id: 42, rest: ["a/b", "a b"], tag: "first" } };
  const canonical = req("expo-router/build/link/href").resolveHref(href);
  for (const store of [
    new RouterStore(href, () => ({ id: "42", rest: ["a/b", "a b"] })),
    new NavigationStore(["./titles/[id]/[...rest].tsx"], href),
  ]) {
    assert.equal(store.getSnapshot().href, canonical);
    const values = ["one", "two words"];
    store.setParams({ tag: values, id: 42, constructor: "own", ["__proto__"]: "key" });
    values.push("third");
    const current = store.getSnapshot();
    assert.equal(current.href, "/titles/42/a%2Fb/a%20b?__proto__=key&constructor=own&tag=one&tag=two%20words");
    assert.deepEqual(current.queryParams.tag, ["one", "two words"]);
    assert.throws(() => store.setParams({ tag: "changed", id: 43 }), /path parameter/);
    assert.equal(store.getSnapshot(), current);
    store.setParams({ tag: undefined, constructor: undefined, ["__proto__"]: undefined });
    assert.equal(store.getSnapshot().href, "/titles/42/a%2Fb/a%20b");

    // A query array and a single value containing a comma are different destinations.
    const params = { ...href.params, tag: ["one", "two"], sort: "title" };
    store.replace({ ...href, params });
    const repeated = store.getSnapshot();
    assert.equal(repeated.href, "/titles/42/a%2Fb/a%20b?sort=title&tag=one&tag=two");
    store.replace({ ...href, params: { ...params, tag: "one,two" } });
    assert.equal(store.getSnapshot().href, "/titles/42/a%2Fb/a%20b?sort=title&tag=one%2Ctwo");
    store.replace(repeated.href);
    assert.deepEqual(store.getSnapshot().queryParams.tag, ["one", "two"]);
    const stop = store.subscribe(() => assert.fail("disposed store notified"));
    store.dispose();
    stop();
    store.dispose();
    assert.equal(store.listenerCount, 0);
    assert.throws(() => store.subscribe(() => {}), /disposed/);
  }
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
