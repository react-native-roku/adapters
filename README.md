# React Native library support on Roku

This independent project maintains Roku support for third-party React Native libraries.
It has no affiliation with Roku, Meta, the React Foundation or the upstream projects.

[Search the released API and library matrix](https://react-native-roku.dev/docs/compatibility/) · [Build a Roku app](https://react-native-roku.dev/docs/getting-started/) · [Add Roku to Expo](https://react-native-roku.dev/docs/expo/)

Check which libraries your app uses before changing dependencies. For React Native 0.88,
run `npx --yes react-native-roku@rn-0.88 audit` at the root of your project.
The results describe the bundled adapters. The separate packages below are a preview
with specific renderer and dependency versions.

**Experimental · Roku OS 16 or later · Sideload only**

| Goal | Where to start |
| --- | --- |
| Keep using the bundled adapters | Stay on `react-native-roku@0.88.3` and keep your lockfile. |
| Try the new bindings | [Build the preview pair](#checking-the-companion-source) from this checkout. Both packages are unpublished. |
| Upgrade from the published rc.0 preview | [Replace the old aliases](#moving-from-0884-rc0) and check the [library gaps](https://github.com/react-native-roku/react-native-roku/blob/1d263274574e1c353156865587905dcf1756897d/docs/library-support.md#does-not-load-yet) first. |

## Changes in 0.88.0-rc.1

Use the original video component and ref. The renderer now provides scoped
observations, native license parameters, sidecar subtitles and bandwidth
limits. [Migrate the video callbacks](#migration-details) before upgrading.
Screens, Gesture Handler, Expo Image and Expo File System also use their
original entries. See the [changelog](CHANGELOG.md).

## Moving from 0.88.4-rc.0

Replace scoped aliases and overrides with the original libraries, except for
CSS Interop. Install the renderer and companion as direct production dependencies
alongside the libraries you use. Keep normal imports. Copy `renderer.tgz`
and `adapters.tgz` from the [verified pair](#checking-the-companion-source)
to your test app directory. Run the following command there and keep the
files for repeat installs.

```sh
pnpm add -E ./renderer.tgz ./adapters.tgz
```

Both packages follow the React Native minor. The companion uses its own
patch counter within that line. Version 0.88.0-rc.1 targets the 0.88
renderer from 0.88.4-rc.3 onward, including release candidates. The renderer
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

- **Video** uses the stock `react-native-video` component and `VideoRef`.
  The beta `@react-native-roku/adapters/video` export and its extra props
  have been removed. Remove `rokuHandle` and any alias or override pointing
  to `@react-native-roku/react-native-video-roku`. Install the original
  `react-native-video@6.20.0`. Video alone needs no build plugin. Use a compatible
  renderer and wrap a single video in `SceneVideoObserver` for Roku detail.

  ```tsx
  import Video, { type VideoRef } from "react-native-video";
  import { SceneVideoObserver, type SceneVideoObserverRef } from "react-native-roku/primitives";

  <SceneVideoObserver ref={observer} onObservation={onSample}
    onLoad={({ snapshot, startPosition }) => onStart(snapshot, startPosition)}
    onBufferingProgress={onPercent}>
    <Video ref={video} source={source} onProgress={onProgress} />
  </SceneVideoObserver>;
  ```

  Replace `onRokuVideoObservation`, `onRokuLoad` and `onRokuBufferingProgress`
  with the scope's three callbacks. Replace `onRokuProgress` with ordinary
  `onProgress` and read `observer.current?.getDownloadedTimeRanges()`.
  Move `hasActiveSource()` to the observer ref. Read bounded native codes
  from `snapshot.error` and use `resolveVideoFormat` from the same renderer
  entry for opaque sources. The library's loader gets the declared source.
  For imperative `setSource`, keep its current URI in app state via
  `onLoadStart`. The first presented frame clears the poster or loader.

  Encode spaces in media addresses as `%20` before setting the source.
  A literal space now causes `C30_VIDEO_URI`. For example, use
  `pkg:/My%20Clip.mp4`.

  SRT and TTML files in `source.textTracks` need a nonblank title,
  ISO 639-1 language and an HTTP(S) or `pkg:/` address. An unusable
  entry or WebVTT file is skipped with a warning. Other entries stay
  available. Caption visibility follows the device setting.

  `maxBitRate` rounds down from bits per second to whole kbps. Zero
  removes the cap. Values outside 1 to 2147483647 kbps are ignored
  with a warning. Changing the cap or subtitle list during playback
  restarts playback from `startPosition` or the beginning. Set both
  before playback, or pass the current position in milliseconds.

  For native Widevine, enable `"widevine": true` in `roku.config.json` and
  rebuild. Use `source.drm` with `type: DRMType.WIDEVINE` and an HTTPS
  `licenseServer`. Native PlayReady is deprecated and limited to UK Streaming
  Store apps. See [Roku content protection](https://developer.roku.com/dev/docs/content-protection).
  The platform handles the license exchange. A JavaScript `getLicense`,
  unsupported system, malformed endpoint or custom license headers produce
  `onError` with `error.errorCode === "C30_VIDEO_DRM"` before playback.
  Field mapping alone cannot establish decryption.

- **Expo Router** uses Expo's entry and hooks with the companion's route discovery.
  Apps using the preview's custom `RouterStore` or `RokuRouterProvider` need
  migration. Check repeated query values and use a regular Stack with headers hidden.
- **Reanimated** uses its own native style helper. Install
  `react-native-reanimated@4.7.1` and `react-native-worklets@0.13.0`.
  Neither requires React Native Web on Roku. Use a single-runtime dispatch
  path for synchronous work. Worklets rejects `runOnUISync` on this target.
- **Screens** uses the original navigation code. A native stack view keeps
  covered screens mounted and excludes them from remote focus. It provides
  no native gestures or transition animations.
- **Gesture Handler** 3.1.0 attaches handlers. There is no touch stream or
  separate UI runtime on Roku. Expect the upstream UI-runtime warning.
  Use Pressable and focus for remote interaction. The legacy `/Swipeable`
  import is absent in 3.1.0. The library still ships `/ReanimatedSwipeable`.
- **Expo Image** uses its own JavaScript with a native module and Poster
  view. Import `ImageRef` and `ImageNativeModule` as types. Expo 58 does
  not export those constructors at runtime. Get a reference through
  `Image.loadAsync` and call `release()` when finished. Cache clearing
  returns false and hash generation reports unavailability.
- **Expo File System** uses Expo's path helpers, enums and JavaScript
  classes. Constructing a File or Directory throws `ERR_UNAVAILABLE`.
  Expo maps native picker rejection to cancellation in its object API.
  Guard user file access on Roku.
- **CSS Interop** keeps the published alias
  `react-native-css-interop@npm:@react-native-roku/react-native-css-interop-roku@0.2.7`.
  Use the same override for transitive consumers such as NativeWind. If compiling
  styles with its plugin, add `react-native-css-interop` to `buildPlugins`.
  The rc.0 renderer peer produces a warning. With strict pnpm peer checks,
  scope the exception in `pnpm-workspace.yaml` to that release.

  ```yaml
  peerDependencyRules:
    allowedVersions:
      "@react-native-roku/react-native-css-interop-roku@0.2.7>react-native-roku": "0.88.4-rc.3"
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

A **binding** supplies a native module or view. A **platform file** fills
a choice already made by the library, such as Linear Gradient's native
view. A **replacement** takes over JavaScript shared by other platforms.
We maintain each replacement for the tested minor until the library runs
without it. The inventory counts platform files and replacements
separately, even when one library needs both. A mixed library is marked
as a replacement in the health table. Private paths include type imports
and helpers whose public root would resolve back to a replacement.
The Video manager specification is internal to that library.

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

Use a clean checkout of this branch on macOS or Linux with Node 24.18.1,
pnpm 11.23.0 and Python 3. Run these commands without credentials.
Review changed dependencies and plugins before running package code. Report
security issues privately through the repository's vulnerability reporting
option, with a minimal example and no credentials or device details.

```sh
pnpm install --frozen-lockfile --ignore-scripts
pnpm test
pnpm renderer:prepare
pnpm companion reports/renderer.tgz all baseline
```

`renderer:prepare` downloads the pinned SDK source and builds it locally.
The last command checks the renderer against `compatibility/catalog.json`.
The baseline checks React Native and React Native TV with Metro and esbuild
and writes the verified pair to `reports/companion/0.88.0-rc.1/`.

## Export a binding for a library owner

Read [Add Roku support to your library](https://github.com/react-native-roku/react-native-roku/blob/1d263274574e1c353156865587905dcf1756897d/docs/add-roku-support.md)
for a complete view and a Node test. From the companion checkout run

```sh
pnpm export:binding react-native-screens 4.30.1
cd reports/exports/react-native-screens
git diff --cached
```

The command clones the named tag, removes the remote, makes a local
branch and stages the change. It checks the package name and source tag,
adds the native declaration and optional renderer peer when needed, and
runs the factories from that package on the host. It writes platform
files alongside existing platform variants and checks them with esbuild.
Shared replacements stay here. For example, exporting Expo Font supplies
the loader and leaves the separate FontHooks issue for review.

Use `ROKU_UPSTREAMS` to point to a directory of local repositories.
Alternatively pass a clean checkout at the tag and a consumer's
`node_modules` as the third and fourth arguments. In this mode changes
are left unstaged. For Expo, Gesture Handler and AsyncStorage pass the monorepo root.
Use only trusted source. Review the patch, refresh the upstream lockfile
if it records optional peers, then run the library's own lint and tests.
Check that the package ships the new files before testing on Roku.

## Checking a change before a release

Install with `pnpm install --frozen-lockfile --ignore-scripts`. Run
`pnpm renderer:prepare`, then `pnpm check baseline rn` and
`pnpm check baseline tv`. CI also tests the previous and candidate
profiles. It shares one renderer build across these jobs. The published
profile keeps its released aliases.

When a change needs an unreleased renderer, run
`pnpm renderer:pin /path/to/clean-snapshot.tgz`. Review the name history,
import scanner and source pin in `compatibility/`. The renderer source
branch must be public before a companion review branch can build it.
The pinned commit and a digest of every packaged file, including its mode,
identify the build across hosts with different gzip headers. Require both
public checks before tagging either package.

After the renderer is on npm, run `pnpm renderer:use 0.88.4-rc.3` from
a clean checkout. It checks the published integrity and compares the
released files with the source build, allowing only provenance to change.
It also checks identical packed companion bytes before updating the pin.
Review and commit `compatibility/catalog.json` and run CI again.

The package peer floor comes from the binding level and named imports in
the shipped files. `compatibility/binding-names.json` records the first
release of each export across the renderer tags and the reviewed snapshot,
in release order. Type imports count too. A missing name stops the pack.
