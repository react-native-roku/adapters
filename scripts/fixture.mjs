import { execFileSync } from "node:child_process";
import {
  cpSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { resolve } from "node:path";
import { tmpdir } from "node:os";
import assert from "node:assert/strict";
import { root, plan, libraries, packages, matrix, toolchain, checkLock } from "./catalog.mjs";
import { verify } from "./verify.mjs";
import { expand, checkPilotLock } from "./pilot.mjs";
import { behavior } from "./behavior.mjs";

const [command, arg = "all", host = "all", ...extra] = process.argv.slice(2);
const pilot = command === "pilot";
const profile = pilot ? "baseline" : arg;
assert.ok(
  ["check", "lock", "audit", "pilot"].includes(command) && !extra.length && (!pilot || arg !== "all"),
  "Usage: node scripts/fixture.mjs check|lock|audit [profile] [rn|tv] or pilot <renderer.tgz> [rn|tv]",
);
assert.equal(execFileSync("pnpm", ["--version"], { cwd: tmpdir(), encoding: "utf8" }).trim(), "11.23.0");
const registry = "--registry=https://registry.npmjs.org";
for (const p of profile === "all" ? Object.keys(matrix) : [profile]) {
  for (const h of host === "all" ? Object.keys(toolchain.hosts) : [host]) {
    const spec = plan(p, h);
    const app = realpathSync(mkdtempSync(resolve(tmpdir(), "roku-consumer-")));
    try {
      await run(app, p, h, spec);
    } finally {
      rmSync(app, { recursive: true, force: true });
    }
  }
}

async function run(app, profile, host, { deps, peers, pins, companion }) {
  console.log(command, profile, host);
  const write = (file, data) => writeFileSync(resolve(app, file), JSON.stringify(data, null, 2) + "\n");
  const pnpm = (...args) =>
    execFileSync("pnpm", args, { cwd: app, stdio: "inherit", env: { ...process.env, NODE_PATH: "" } });
  let experiment;
  const dependencies = { "fixture-tsc": "npm:typescript@7.0.2", "@typescript/typescript6": "6.0.2" };
  if (companion) {
    cpSync(resolve(root, "adapters"), resolve(app, "companion"), { recursive: true });
    if (pilot) experiment = expand(app, resolve(arg), { deps, peers, pins });

    write("companion/package.json", {
      name: "roku-companion-fixture",
      version: "0.0.1",
      private: true,
      peerDependencies: peers,
      "react-native-roku": experiment?.fields ?? { libraries },
    });
    dependencies["roku-companion-fixture"] = "file:./companion";
  }
  Object.assign(dependencies, deps);
  write("package.json", { name: "roku-consumer", private: true, dependencies });
  write("pnpm-workspace.yaml", {
    overrides: { ...deps, ...toolchain.overrides },
    nodeLinker: "hoisted",
    autoInstallPeers: false,
  });
  if (host === "tv") copyFileSync(resolve(root, "scripts/tv-hook.cjs"), resolve(app, ".pnpmfile.cjs"));
  const locks = resolve(root, "fixtures", profile, host);
  const file = resolve(locks, "pnpm-lock.yaml");
  const local = resolve(app, "pnpm-lock.yaml");
  const install = ["install", "--strict-peer-dependencies", "--ignore-scripts", "--prefer-offline", registry];

  if (process.env.ROKU_STORE) install.push("--store-dir=" + resolve(process.env.ROKU_STORE));
  if (existsSync(file) && !pilot) copyFileSync(file, local);
  if (pilot) {
    pnpm(...install, "--lockfile-only", "--no-frozen-lockfile");
    checkPilotLock(readFileSync(local, "utf8"), pins, experiment.integrity);
  }
  if (command === "lock") {
    pnpm(...install, "--lockfile-only", "--no-frozen-lockfile");
    checkLock(readFileSync(local, "utf8"), pins);
    mkdirSync(locks, { recursive: true });
    copyFileSync(local, file);
    return;
  }
  if (pilot) pnpm("audit", registry);
  else checkLock(readFileSync(local, "utf8"), pins);
  if (command === "audit") {
    pnpm("audit", registry);
    return;
  }
  pnpm(...install, "--frozen-lockfile");
  pnpm("peers", "check");
  for (const [name, pin] of Object.entries(pins)) {
    const pkg = JSON.parse(readFileSync(resolve(app, "node_modules", name, "package.json")));
    assert.equal(pkg.name, pin.name);
    assert.equal(pkg.version, pin.version, name);
    if (Object.hasOwn(peers, name)) assert.equal(pkg["react-native-roku"], undefined, name);
  }
  if (companion) behavior(app, pilot);
  await verify(app, packages, companion, experiment);
  console.log("PASS", pilot ? "pilot" : profile, host, Object.keys(peers).length, "companion libraries");
}
