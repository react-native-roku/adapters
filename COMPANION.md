# Roku adapters for existing libraries

This private development package needs the matching local renderer archive.
The public 0.88.4-rc.0 renderer lacks companion entry and build hook support.
Use a throwaway app with hoisted dependencies, and review both archives first.

Install the two local tarballs and the upstream libraries you use as production
dependencies. The optional peers in package.json give the exact tested versions.
Keep the usual application imports. Remove any scoped aliases for libraries
this companion serves. CSS Interop still needs a compatible release. For a
private test map `react-native-css-interop` to its verified local archive.
Keep that peer-adjusted fixture out of releases.

Expo Status Bar needs no dedicated binding or peer in this development
package. Keep the original import. The Expo runtime still supplies optional
module lookup, and Roku has no physical status bar.

For ordinary Video calls, import from `react-native-video`. A Video-only app
needs no build plugin or additional trust entry. For Roku ref methods, Roku
events or a loader that follows `setSource`, use this import in the Roku file.

```ts
import Video, { type RokuVideoRef } from "@react-native-roku/adapters/video";
```

Keep standard props and types such as `ReactVideoProps` imported from
`react-native-video`. Earlier previews added extras to that package directly.
Update those imports before trying this pair.

Check JavaScript consumers for the legacy Reanimated hook
`useAnimatedGestureHandler` before switching. This private companion targets
Reanimated 4 and no longer exports that undeclared hook. Keep the previous
pair for apps that still call it.

For file-based routing, set `entry` to `expo-router/entry`. The companion
provides route discovery. Select it once if using both Router and Expo Font.
This experiment uses Expo's original API. It does not provide the custom
`RouterStore` or `RokuRouterProvider` exports. Keep the previous pair for
apps using them. Use a regular Stack with headers hidden. ExperimentalStack
and NativeTabs are unavailable. Verify repeated query values before migrating.

Expo File System supports shared imports of File and FileMode. Creating a File
throws ERR_UNAVAILABLE, including for missing paths. Guard document access on
Roku. The adapter provides no file reads or writes.

For the full configuration, review and merge the exact trustedLibraries
entry from the generated report into roku.config.json. Select @react-native-roku/adapters in buildPlugins
for Expo Font or file-based routing. A build plugin executes on the build machine. In the
Roku-only TypeScript project extend @react-native-roku/adapters/tsconfig.json.
Keep your standard TypeScript project unchanged. Check both projects and
test the operations your app uses on a device before adoption.

To roll back, restore the app manifest, Roku and TypeScript configs and lockfile
together. The package contains the Roku implementations and their licenses.
It does not include upstream mobile packages or the renderer.
