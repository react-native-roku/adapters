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
4. Isolate a broken JavaScript import with one file or subpath. Use build
   plugins only for build-time work and select them explicitly.
5. Replace an entry only if the library cannot load after a smaller fix, or
   the original costs **more than 150 ms of cold launch or 3 MiB of memory**
   over the Roku entry in the Stick reference app. Record measurements with
   the exception. Compare identical screens and operations, alternating builds.
   Cold launch includes entering Home and first open. Use settled anonymous
   resident memory.
6. Keep the single scoped CSS Interop copy for the source patch. Verify its
   published integrity and test the original library again when that patch
   becomes unnecessary.

## Rechecking exceptions

The ownership test lists native names, replacement paths, private imports
and permissions. The existing entry exceptions cover Reanimated, Worklets,
SVG, Gesture Handler, Screens, Expo Image and Expo File System.
For each change compare the original and adapted forms on both bundlers.
Check types, behavior and cleanup before removing the corresponding files
and mappings. Repeat affected device operations and retain the prior lockfile
and configuration for rollback.

- Document Picker delegates option handling to Expo. Its native factory
  rejects with `ERR_UNAVAILABLE` until a picker exists.
- Video binds `RCTVideo` and `VideoManager`. Drop the optional wrapper when
  upstream provides the extended ref and loader behavior.
- Expo Router uses the Roku entry, route discovery and navigation facade.
  In six alternating pairs on the Stick 3840R, OS 16.0.4, Home memory
  measured 27.201 MiB (27.082–27.297) for the Roku entry and 38.732 MiB
  (38.625–38.809) for Expo's entry. The median paired cost of 11.506 MiB
  (11.387–11.727) exceeded both 3 MiB and twice the repeat spread (0.430 MiB).
  Cold launch measured 7936.05 ms versus 8492.95 ms. The paired difference
  of 485.05 ms fell within twice the repeat spread (780.4 ms). Memory alone
  determined the choice. Restore Expo's entry when it loads and both costs
  fall within the thresholds.
