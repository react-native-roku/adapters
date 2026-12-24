import assert from "node:assert/strict";
import test from "node:test";
import { support } from "../scripts/support.mjs";

const operations = { example: ["read", "pick"] };
const log = "12:34:56 LIBREF example read pass\nLIBREF example pick unsupported ERR_UNAVAILABLE";
test("host results need named device observations to claim TV support", () => {
  const host = support(operations, log);
  assert.deepEqual(host.example.read, { status: "host" });
  assert.deepEqual(host.example.pick, { status: "unsupported", reason: "ERR_UNAVAILABLE" });
  const devices = [{ model: "4850X", os: "16.0.4" }, { model: "3840R", os: "16.0.4" }];
  const tv = support(operations, log, devices.map((device) => ({ ...device, log: "\x1b[34m[TS]: " + log + "\x1b[0m\r\n" })));
  assert.deepEqual(tv.example.read, { status: "tv", devices });
  assert.deepEqual(tv.example.pick, host.example.pick);
});

test("keep missing, contradictory or failed observations out of the report", () => {
  assert.throws(() => support(operations, log.split("\n")[0]), /Missing result/);
  assert.throws(() => support(operations, log.replace("pass", "fail")), /Failed operation/);
  assert.throws(() => support(operations, log.replace(" ERR_UNAVAILABLE", "")), /Missing documented error/);
  assert.throws(() => support(operations, log, [{ model: "4850X", os: "16.0.4",
    log: log.replace("unsupported ERR_UNAVAILABLE", "pass") }]), /disagree/);
});

test("measured library costs do not change operation outcomes", () => {
  const costs = { example: "Stick +2 MiB" };
  const result = support(operations, log, [], costs);
  assert.deepEqual(result.example.read, { status: "host", cost: costs.example });
  assert.equal(result.example.pick.status, "unsupported");
  assert.equal(result.example.pick.cost, costs.example);
});

test("keep testing upstream operations without publishing them as companion code", async () => {
  const { developmentLibraries, withoutBinding } = await import("../scripts/catalog.mjs");
  const { default: reference } = await import("../examples/library-reference/operations.json", { with: { type: "json" } });
  const { default: published } = await import("../roku-support.json", { with: { type: "json" } });
  assert.deepEqual(Object.keys(published).sort(), Object.keys(developmentLibraries).sort());
  const upstream = Object.keys(reference).filter((name) => withoutBinding.includes(name));
  assert.deepEqual(upstream.sort(), ["react-native-reanimated", "react-native-worklets"]);
  assert.deepEqual(reference["react-native-reanimated"], ["makeMutable", "withTiming"]);
  assert.deepEqual(reference["react-native-worklets"], ["scheduleOnRN"]);
  assert.equal(Object.values(reference).flat().length, 37);
});
