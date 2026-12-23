import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { join } from "node:path";
import test from "node:test";

test("packed animation uses the installed version, spring presets and easing factory", async () => {
  const modules = process.env.EXPO_NODE_MODULES;
  const req = createRequire(join(modules, "../package.json"));
  const provider = join(modules, process.env.ROKU_COMPANION_NAME);
  const { resolveAdapter } = req("react-native-roku/build");
  const result = req("esbuild").buildSync({
    entryPoints: [join(provider, "react-native-reanimated/roku/index.ts")],
    alias: {
      "react-native": resolveAdapter("react-native"),
      "react-native-worklets": join(provider, "react-native-worklets/roku/index.ts"),
    },
    bundle: true,
    platform: "node",
    format: "esm",
    write: false,
  });
  const animation = await import(
    "data:text/javascript;base64," + Buffer.from(result.outputFiles[0].contents).toString("base64")
  );
  const { Easing, withTiming, withSpring, reanimatedVersion, GentleSpringConfig } = animation;
  for (const preset of [
    GentleSpringConfig,
    animation.Reanimated3DefaultSpringConfig,
    animation.SnappySpringConfig,
    animation.WigglySpringConfig,
  ]) {
    assert.ok(Object.isFrozen(preset));
    for (const key of ["damping", "mass", "stiffness"]) assert.ok(preset[key] > 0);
  }
  const duration = animation.GentleSpringConfigWithDuration;
  assert.ok(duration.duration > 0 && duration.dampingRatio > 0);
  const spring = withSpring(1);
  assert.equal(spring.kind, "spring");
  for (const key of ["damping", "mass", "stiffness"]) assert.equal(spring[key], GentleSpringConfig[key]);
  assert.equal(reanimatedVersion, req("react-native-reanimated/package.json").version);
  const curve = Easing.bezier(0.22, 1, 0.36, 1);
  const sample = curve.factory();
  let calls = 0;
  const easing = {
    factory: () => {
      calls++;
      return sample;
    },
  };
  const timing = withTiming(1, { easing });
  const focus = withTiming(1, { easing: curve });
  for (const progress of [0, 0.25, 0.75, 1]) {
    assert.equal(focus.easing(progress), sample(progress));
    assert.equal(timing.easing(progress), sample(progress));
  }
  assert.equal(calls, 1);
  assert.equal(withTiming(0, { easing: Easing.linear }).easing, Easing.linear);
  assert.equal(withTiming(1).easing(1), 1);
});
