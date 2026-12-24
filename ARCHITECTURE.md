# Choosing a Roku binding

Start with an operation an app needs. The app owns product behavior, focus,
dependency choices and acceptance. The original library owns its API and
JavaScript. The renderer supplies React Native primitives and device services.
A binding translates a library's native contract to those services.

## Decision ladder

1. Run the installed library unchanged. Verify the selected files, first action,
   failure handling and disposal. Keep the regression if no binding is needed.
2. Reproduce a shared React Native gap in isolation and fix it in the renderer.
   If the device lacks a capability, reject through the documented library
   error. Never simulate storage, sign-in, playback or success.
3. Supply the smallest native module or view by name. Prefer a library's
   own declaration. See the renderer's `docs/porting-a-library.md` and the
   AsyncStorage and Video trial patches for examples. Keep existing libraries
   in this companion and add no new packages or forks.
4. Replace a file or subpath only if the library cannot load or run on Roku
   and a smaller fix fails. Replace the entry only if a file or subpath
   cannot resolve the failure. A crash or out-of-memory exit on the Stick
   counts as a failure. Select build plugins explicitly for build-time work.
5. Keep the original code when it runs, even if it is slow, large or uses
   more memory. Measure and publish the cost. Library performance belongs
   to the library. The renderer can still optimize its own implementation.
6. Keep the single scoped CSS Interop copy for the source patch. Verify its
   published integrity and test the original library again when that patch
   becomes unnecessary.

## Rechecking exceptions

The ownership test lists native names, paths, private imports and
permissions. A platform file fills an existing per-platform slot. A
replacement takes over shared code. Verify the distinction against the
upstream sources before changing `compatibility/platform-files.json`.

Screens and Gesture Handler use their own entries. The renderer supports
the private React Native imports those entries need. The companion supplies
`RNSScreenStack` for covered-screen focus and `RNGestureHandlerModule`
for registration on a device with no touch stream. Keep the original
Reanimated and Worklets operations in the reference app as well.

For each change compare the original and adapted forms on both bundlers.
Check types, behavior and cleanup before removing the corresponding files
and mappings. Repeat affected device operations and retain the prior lockfile
and configuration for rollback.

- Document Picker delegates option handling to Expo. Its native factory
  rejects with `ERR_UNAVAILABLE` until a picker exists.
- Video binds `RCTVideo` and `VideoManager`. The stock component owns its ref
  and loader. The renderer observes the underlying node through a scoped ancestor.
- SVG needs a drawing path for the native shape nodes. A group that
  renders only its children leaves the reference image blank.
- Expo Image uses the upstream entry. Verify an actual Poster, loading,
  failure and cleanup. The companion declaration marks two missing class
  values as type-only. Remove it once Expo ships matching declarations.
- Expo File System's original classes extend native FileSystemDirectory
  and FileSystemFile. Supply the base classes and reject user file access
  at the native boundary. Check Expo's own handling of picker failure.
- Expo Modules Core's shared declarations request EventEmitter,
  NativeModule, SharedObject and SharedRef from empty modules.
- FontHooks picks the server path without a browser window. Prove the
  named face registers before removing its replacement.
- Expo Router uses its original entry and types. Its FontProcessor platform
  file preserves font names. Remove it when the native processor can load
  on Roku. ExperimentalStackView still depends on Fabric split views.
- Expo's development socket reads `window.location.protocol`. Roku handles
  reloads through the platform's development server. Linear Gradient's
  default view does not request a native gradient, and Expo Font's default
  loader chooses the server branch. These platform files can move upstream.

## Reference app measurements

Across six alternating pairs per TV, Expo Router's original entry used
11.5 MiB more memory on the Stick and 11.4 MiB more on the Ultra than the
retired Roku entry. The Ultra console beacon measured 1.49 s more launch
time. The original entry ran on both devices, so those costs do not justify
maintaining a second router.

Before removing the animation entries, the reference pair with Expo Router
used 12.78 MiB more on the Stick and 12.71 MiB more on the Ultra than the
same app on 0.88.3.
