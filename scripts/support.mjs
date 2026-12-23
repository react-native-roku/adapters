// Turn the reference app's completed runs into the operation inventory read by library:health.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { stripVTControlCharacters } from "node:util";
import { developmentLibraries, withoutBinding, root } from "./catalog.mjs";

function outcomes(log, expected) {
  const results = new Map();
  for (const line of stripVTControlCharacters(log).split(/\r?\n/)) {
    const match = line.match(/\bLIBREF (\S+) (\S+) (pass|unsupported|fail)\b(?:\s+(\S+))?/);
    if (!match) continue;
    const [, library, operation, status, reason] = match;
    const name = library + " " + operation;
    assert.ok(expected.has(name), "Unknown operation: " + name);
    assert.notEqual(status, "fail", "Failed operation: " + name);
    if (status === "unsupported") assert.ok(reason, "Missing documented error: " + name);
    const value = status === "unsupported" ? reason : null;
    if (results.has(name)) assert.equal(value, results.get(name), "Inconsistent results: " + name);
    results.set(name, value);
  }
  for (const name of expected) assert.ok(results.has(name), "Missing result: " + name);
  return results;
}

export function support(operations, hostLog, devices = [], costs = {}) {
  const names = new Set();
  for (const [library, list] of Object.entries(operations)) {
    assert.ok(Array.isArray(list) && list.length, "No operations for " + library);
    for (const operation of list) {
      const name = library + " " + operation;
      assert.ok(!names.has(name), "Duplicate operation: " + name);
      names.add(name);
    }
  }
  const host = outcomes(hostLog, names);
  const runs = devices.map(({ model, os, log }) => {
    assert.ok(model?.trim() && os?.trim(), "Identify each Roku model and OS");
    return { model, os, results: outcomes(log, names) };
  });
  const result = {};
  for (const [library, list] of Object.entries(operations)) {
    result[library] = {};
    for (const operation of list) {
      const name = library + " " + operation;
      const reason = host.get(name);
      for (const run of runs) {
        assert.equal(run.results.get(name), reason, "Host and device disagree: " + name);
      }
      result[library][operation] = reason
        ? { status: "unsupported", reason }
        : runs.length
          ? { status: "tv", devices: runs.map(({ model, os }) => ({ model, os })) }
          : { status: "host" };
      if (Object.hasOwn(costs, library)) result[library][operation].cost = costs[library];
    }
  }
  return result;
}

if (import.meta.main) {
  const [file, ...args] = process.argv.slice(2);
  assert.ok(file && args.length % 3 === 0, "Usage: node scripts/support.mjs HOST.log [MODEL OS DEVICE.log]...");
  const read = (path) => readFileSync(path, "utf8");
  const operations = JSON.parse(read(resolve(root, "examples/library-reference/operations.json")));
  // Keep testing upstream operations after the last binding is removed.
  const active = Object.keys(operations).filter((name) => !withoutBinding.includes(name));
  assert.deepEqual(active.sort(), Object.keys(developmentLibraries).sort());
  const devices = [];
  for (let i = 0; i < args.length; i += 3)
    devices.push({ model: args[i], os: args[i + 1], log: read(args[i + 2]) });
  const costs = JSON.parse(read(resolve(root, "examples/library-reference/costs.json")));
  for (const name of Object.keys(costs)) assert.ok(Object.hasOwn(operations, name), "Unknown measured library " + name);
  const results = support(operations, read(file), devices, costs);
  for (const name of withoutBinding) delete results[name];
  console.log(JSON.stringify(results, null, 2));
}
