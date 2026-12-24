# Roku adapters for React Native libraries

For the beta SDK on Roku OS 16 or later. Sideload only.

## Moving from 0.88.4-rc.0

Replace scoped aliases and overrides with the original libraries, except for
CSS Interop. Install the renderer and companion as direct production dependencies
alongside the libraries you use. Keep normal imports. For the prerelease pair use

```sh
pnpm add -E react-native-roku@0.88.4-rc.1 @react-native-roku/adapters@0.88.0-rc.0
```

Both packages follow the React Native minor. The companion uses its own
patch counter within that line. Version 0.88.0-rc.0 targets the 0.88
renderer from 0.88.4-rc.1 onward, including release candidates. The renderer
checks prereleases within the line. npm may require updating the peer floor
for a later patch’s prerelease.

The companion uses binding level 1. Its optional peers list the tested minors.
Review warnings about other versions and check the lockfile for duplicate
installations. Expo Status Bar, Reanimated and Worklets use the original
packages without a binding.

For Expo Font or file-based routing, review the companion's build plugin and
include it once in `roku.config.json`. Plugins execute on the build machine.
A routing example follows.

```json
{
  "entry": "expo-router/entry",
  "buildPlugins": ["@react-native-roku/adapters"]
}
```

Extend `@react-native-roku/adapters/tsconfig.json` in the Roku TypeScript
project only. Keep the other targets' TypeScript configurations unchanged.

## Migration details

- **Video** keeps the original `react-native-video` API. For Roku ref methods,
  events or a loader that follows `setSource`, move the component and extended
  type imports to the companion in the Roku file. Keep standard types such as
  `ReactVideoProps` in the original import. Video alone needs no build plugin.

  ```ts
  import Video, { type RokuVideoRef } from "@react-native-roku/adapters/video";
  ```

- **Expo Router** uses Expo's entry and hooks with the companion's route discovery.
  Apps using the preview's custom `RouterStore` or `RokuRouterProvider` need
  migration. Check repeated query values and use a regular Stack with headers hidden.
- **Reanimated** uses React Native Web style helpers on the JavaScript path.
  Install `react-native-reanimated@4.7.1`, `react-native-worklets@0.13.0`
  and `react-native-web@0.21.4` together. Worklets alone does not require
  React Native Web. Use a single-runtime dispatch path for synchronous work.
  Worklets rejects `runOnUISync` on this target.
- **Expo File System** throws `ERR_UNAVAILABLE` when constructing a File.
  Guard file access on Roku.
- **CSS Interop** keeps the published alias
  `react-native-css-interop@npm:@react-native-roku/react-native-css-interop-roku@0.2.7`.
  Use the same override for transitive consumers such as NativeWind. If compiling
  styles with its plugin, add `react-native-css-interop` to `buildPlugins`.
  The rc.0 renderer peer produces a warning. With strict pnpm peer checks,
  scope the exception in `pnpm-workspace.yaml` to that release.

  ```yaml
  peerDependencyRules:
    allowedVersions:
      "@react-native-roku/react-native-css-interop-roku@0.2.7>react-native-roku": "0.88.4-rc.1"
  ```

## Reference app costs

We keep a library's JavaScript when it runs, even if it costs more time or
memory. Across six pairs per TV, Expo Router's original entry used 11.5 MiB
more on the Stick and 11.4 MiB more on the Ultra than the former Roku entry.
The Ultra console beacon measured 1.49 s more launch time. Compared with
0.88.3, the reference pair with upstream Router used 12.78 MiB more on the
Stick and 12.71 MiB more on the Ultra.

That comparison predates removal of the Reanimated and Worklets entries.
Using Reanimated 4.7.1 and Worklets 0.13.0 directly added 43,101 JavaScript
bytes in the SDK build. One launch per TV measured 40.12 MiB on Stick and
41.07 MiB on Ultra at Home. A single observation cannot establish a memory
or timing difference.

## Check the operations you use

The generated table distinguishes two classes. A **binding** supplies the
native side and leaves the library’s JavaScript untouched. A **replacement**
substitutes an entry, subpath or file. We maintain that code for one tested
minor until the library ships a working platform file. Private paths include
type imports and source helpers whose public root would resolve back to the
replacement. The Video manager specification is internal to that library.

Each row counts the library’s own shipped source and declarations. Shared
helpers and the build plugin are excluded. The tested version is the exact
baseline pin. A peer range expresses the compatible minor.

From the renderer checkout run
`pnpm library:health --packages=/path/to/node_modules/@react-native-roku/adapters`.
The table generated from `roku-support.json` is the support record. Each
operation is `tv` for the listed model and OS, `host` for the recording host
alone, or `unsupported` for a documented rejection. Test your own app on the
target device. To roll back, restore the dependency manifest, lockfile, Roku
configuration and TypeScript settings together.

The reference also checks upstream `makeMutable`, `withTiming` on
`Animated.View` and `scheduleOnRN`. Capture the Reanimated screen before
selecting `withTiming` and again after it finishes. Run
`node examples/library-reference/checkTiming.mjs before.jpg after.jpg`
with libjpeg's `djpeg` on your path. It checks that the square moves
360 design pixels and fades to half opacity.

## Checking the companion source

Use a clean checkout with the pinned Node and pnpm versions and no credentials.
Review changed dependencies and plugins before running package code. Report
security issues privately through the repository's vulnerability reporting
option, with a minimal example and no credentials or device details.

```sh
pnpm install --frozen-lockfile
pnpm test
pnpm companion /path/to/renderer.tgz all baseline
```

The last command checks the renderer commit and integrity in
`compatibility/catalog.json`. To qualify a new clean renderer archive, supply
both `ROKU_RENDERER_COMMIT` and `ROKU_RENDERER_INTEGRITY` (SHA-512 in npm
integrity format). The baseline checks React Native and React Native TV with
Metro and esbuild and writes the verified pair to `reports/companion/0.88.0-rc.0/`.

## Export a binding for a library owner

Use a clean local checkout at the upstream tag and a separate app's
`node_modules` with React, esbuild and the level 1 renderer installed.
For example, from this repository run

```sh
pnpm export:binding react-native-video v6.20.0 /path/to/video /path/to/app/node_modules
```

The command checks the tag, checkout and package name. It writes the
library's native files, declaration and optional renderer peer, then tests
the exported factories from that package on the host. For Expo and
AsyncStorage, pass the monorepo root. Review the changed checkout, including
untracked files. No commit, network request or push is required. Only
`binding` rows are eligible. Keep changes in this repository and regenerate
from a fresh checkout instead of maintaining a separate fork branch.

## Checking a change before a release

Run `pnpm install --frozen-lockfile --ignore-scripts`, then `pnpm check`.
The published profile keeps its released aliases. The other three build a
clean renderer snapshot from the exact Git commit in
`compatibility/catalog.json`, check its integrity, then pack and test the
current adapters. `pnpm renderer:prepare` runs just the fetch and build.
Publish the renderer **source branch** before submitting an adapter change
that depends on it. Neither package needs to be on npm for this check.

The package peer floor comes from the named imports in the shipped files.
`compatibility/binding-names.json` records the first release of each export
across the renderer tags and the reviewed snapshot, in release order.
Type imports count too. A missing name stops the pack.
