# Roku adapters for existing libraries

This private development package needs the matching local renderer archive.
The public 0.88.4-rc.0 renderer lacks companion entry and build hook support.
Use a throwaway app with hoisted dependencies, and review both archives first.

Install the two local tarballs and the upstream libraries you use as production
dependencies. The optional peers in package.json give the exact tested versions.
Keep the usual application imports. Remove any scoped aliases for libraries
this companion serves. Expo Router and CSS Interop still
need their own compatible versions. The public previews pin the old renderer.
For a local test, use the private copies in the same verified folder. In
`package.json` map each original name to its local archive, for example
`"expo-router": "file:./expo-router.tgz"`. The test copies change only the
renderer peer, private flag and local version. Keep them out of releases.

Expo File System supports shared imports of File and FileMode. Creating a File
throws ERR_UNAVAILABLE, including for missing paths. Guard document access on
Roku. The adapter provides no file reads or writes.

Merge the exact trustedLibraries entry from the generated report into
roku.config.json after review. Select @react-native-roku/adapters in buildPlugins
only for Expo Font. A build plugin executes on the build machine. In the
Roku-only TypeScript project extend @react-native-roku/adapters/tsconfig.json.
Keep your standard TypeScript project unchanged. Check both projects and
test the operations your app uses on a device before adoption.

To roll back, restore the app manifest, Roku and TypeScript configs and lockfile
together. The package contains the Roku implementations and their licenses.
It does not include upstream mobile packages or the renderer.
