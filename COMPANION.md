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

For file-based routing, set `entry` to `expo-router/entry`. The companion
provides the Router plugin. Keep an explicit component entry for custom
mounts. Select the companion once if using both Router and Expo Font.

Expo File System supports shared imports of File and FileMode. Creating a File
throws ERR_UNAVAILABLE, including for missing paths. Guard document access on
Roku. The adapter provides no file reads or writes.

Merge the exact trustedLibraries entry from the generated report into
roku.config.json after review. Select @react-native-roku/adapters in buildPlugins
for Expo Font or file-based routing. A build plugin executes on the build machine. In the
Roku-only TypeScript project extend @react-native-roku/adapters/tsconfig.json.
Keep your standard TypeScript project unchanged. Check both projects and
test the operations your app uses on a device before adoption.

To roll back, restore the app manifest, Roku and TypeScript configs and lockfile
together. The package contains the Roku implementations and their licenses.
It does not include upstream mobile packages or the renderer.

## Preparing the CSS Interop exception

For the 0.88.4-rc.1 renderer review, build the scoped 0.2.7-roku.1
candidate from the **published** 0.2.7 archive. The baseline profile
continues to use its private test copy. Do not publish that copy.

```sh
mkdir -p reports
npm pack --ignore-scripts --pack-destination reports @react-native-roku/react-native-css-interop-roku@0.2.7
python3 -B -m scripts.css_preview \
  reports/react-native-roku-react-native-css-interop-roku-0.2.7.tgz reports/css-preview.tgz
npm pack --dry-run --ignore-scripts --json ./reports/css-preview.tgz
```

The command checks the catalog integrity and source commit, writes a new
file, and prints its SHA-512 integrity. Compare the dry run with that value.
Only README and package metadata change. All code and notices come from
the previous verified release. The renderer peer stays exact and the npm
tag stays on `next`. This command has no staging or publication step.

Review a version change explicitly when the renderer or upstream package
moves. Use the regular source review and build if runtime code changes.
For this candidate, require one shared CSS registry, Metro and esbuild
tests, behavior checks and installed rollback before adoption. The scoped
release alone does not make the private companion publicly installable.
