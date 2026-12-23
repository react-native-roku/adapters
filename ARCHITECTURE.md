# Roku library strategy and responsibilities

**Support the operation an app needs. Keep the original library in charge of its
JavaScript.** When an operation works unchanged, keep a regression test. For
a native integration, aim for one small factory or view. Replacing a
library entry or maintaining a fork requires a reason we can test again.

Start with the [decision guide](#deciding-how-to-support-an-operation).
For commands and exact versions see the [README](README.md). For a worked
example open `docs/porting-a-library.md` in the [pinned renderer checkout](README.md#local-companion-workflow).

## Where changes belong

| Owner | Owns | Example |
| --- | --- | --- |
| Application | Product decisions, routes, focus order, capability policy, dependency pins, trust and acceptance | Decide what Back does on the details screen and what to show when file selection is unavailable. |
| Original library | Public API, validation, JavaScript algorithms, defaults, types and feature evolution | Expo normalizes picker options. Video converts its public props to native commands. |
| Renderer | React Native primitives, platform resolution, reusable device services, resource lifetime, diagnostics and test hosts | Translate a Roku key to a standard event or expose the device clock to any consumer. |
| Roku implementation | Translate one library's native contract to those services, including errors and cleanup | Bind `RCTVideo`, release the surface on unmount and report native events. |

Prefer the [library-owned binding](UPSTREAM.md) when a package needs native
code and its maintainer opts in. A temporary fork can carry the same narrow
change during review. A companion can deliver an existing binding separately
while users depend on it. Keep new library-specific code out of the central
companion and renderer.

## Freeze new library ownership

Keep new packages out of the central companion. A successful test with the
original package is the preferred result. If there is no owner for a missing
operation, document the limitation. A new version or API does not create a
commitment to implement it.

| Decision | Evidence and action |
| --- | --- |
| Delete | Both bundlers run the same operation and cleanup with the original package. Keep the regression test. |
| Generalize | A React Native example reproduces the failure without the library. Fix the shared capability in the renderer. |
| Minimize | A consumer needs a specific native call. Bind that contract, preserving public imports and types. |
| Transfer | An app, community or upstream maintainer volunteers. Verify their provider alone, then remove ours. |
| Retire | No supported consumer requires the operation. Check indirect imports, document the last working pair and keep rollback available. |

An exception needs a real consumer, a reproducible failure with the stock
package, evidence that a smaller change fails, a willing maintenance owner
and a test for deletion. Record these here before updating the reviewed
identities in the tests. Keep unrelated fixes and new support separate.
The renderer owns shared platform capabilities. The owner of an independent
binding handles its own issue reports, version checks and releases.

## Default to zero upstream maintenance

The Roku team owns testing, release automation, user support and cleanup for
our integrations. A library owner can keep shipping on the same schedule,
with the same required dependencies and CI. Reuse support they already ship. Offer
a handoff only if they want it. Keep the nine historical forks available
for published versions and rollback. Do new work against upstream releases.

Start with the public import and type declarations. If only a few consumers
need extra behavior, let them import it explicitly from the companion. Never
make all consumers adopt an extension for one app.

The [ownership test](test/ownership.test.mjs) compares package names, native
modules, views, declared absences, replacement entries, subpaths, files,
private imports and startup access. Removing one cannot hide adding another.
Delete its review record when the workaround goes away. The test checks the
identities. A maintainer still judges whether the exception is justified.

## Before asking an upstream maintainer for a change

Start with **zero changes to the library**. Keep the proof, device checks and
version matrix here. Reuse existing integrations during migration.

1. Show one failing operation in a clean consumer. Identify the first file
   or API responsible. Fix a shared renderer gap once. For a missing native
   contract, test an isolated factory against the original public API.
2. If a source change is unavoidable, ask whether a small, platform-neutral
   fix would help existing consumers too. Send one failing test and one fix
   following that project's conventions. Explain each touched file and
   verify the original mobile targets. Keep unrelated cleanup separate.
3. Only offer a Roku-specific file when the maintainer wants it. Describe
   who owns breakage and how to remove the file. Aim for no new runtime
   dependency, CI job, device, credential or release step for them. If any
   is necessary, explain why and get agreement before proposing code.

Do not submit our compatibility trees, generated export lists, replacement
navigation logic or preview packaging. If an upstream API grows, test the
operation before adding anything. A missing export alone never justifies
reimplementing the library.

## Deciding how to support an operation

1. **Name the user action.** Record the expected result, failure and cleanup.
   If there is no consumer, compatibility regression or security reason, defer
   the request. A new upstream export creates no automatic commitment.
2. **Try the installed library unchanged.** Use the same versions and a clean
   app with the relevant replacement disabled. Confirm the selected files.
   Exercise the first action and unmount. If it works, preserve the test and stop.
3. **Locate the first failure.** A product decision stays in the app. Reproduce
   a shared React Native gap without the library and fix it once in the renderer.
   If an existing API works but the device lacks a capability, use the documented
   unavailable path. Never invent playback, saved data, authentication or success.
4. **Keep the public entry whenever possible.** For a missing device binding,
   supply the exact native module or view following the [fork and handoff
   rules](UPSTREAM.md#temporary-fork-rules). When the original package ships
   a working implementation, verify it alone and remove ours.
5. **Escalate only as far as the failure requires.** Isolate a bad import with
   one file or subpath. Replace the root only if the shared entry cannot work,
   or a required API has no smaller extension point. Use a build hook only for
   build-time work. A scoped copy is the last resort for a required source patch.
   Record the reason and a test that would let us remove it.

This order guides development. Runtime resolution stays deterministic. Review
the package and its requested access before granting exact-version trust.
Select build hooks explicitly. Never retry a module after it has run side
effects or assume a browser implementation works because it is JavaScript.

For a new exception or a wider replacement, use the
[review prompts](.github/pull_request_template.md) to record the failed
operation, owner, smallest fix, evidence and removal condition. Link the
existing test and report. No separate tracking file is required.

### How to handle the next upstream feature

| Change | Action |
| --- | --- |
| JavaScript feature uses an existing supported contract | Exercise it in the consumer if needed. Keep the binding unchanged when it passes. |
| Optional new method or mobile-only feature | Check its impact on imports and existing calls. Defer implementation until an app needs it. |
| Changed native name, payload, command or internal import | Reproduce the affected operation. Keep the last working pin until the narrow fix passes. |
| Shared React Native behavior is missing | Reduce to a platform test. Keep package names and product behavior out of the renderer fix. |
| Upstream adds Roku support or fixes a file we replace | Run the [retirement check](#retiring-a-replacement) before updating the local implementation. |
| Security advisory | Triage promptly outside the weekly schedule. Identify affected versions and reachable behavior before choosing the fix. |

## Retiring a replacement

For example, Expo Status Bar uses an optional native lookup. The existing
Expo runtime handles the missing module. The development companion omits
the registration, peer and source folder while the test app keeps the
original package. Record this transition in `withoutBinding` in
[pilot/libraries.json](pilot/libraries.json) while older fixtures still
need the declaration. A library can still use other bindings transitively.

For one binding at a time, compare the last working pair with a candidate
that omits the local binding. A declaration or a new source file is a lead.
Inspect the actual graph for both Metro and esbuild. Verify exactly one provider,
the original import, the operation, failure handling and disposal. Check types
and the normal mobile build when moving code upstream. Test persistent state
across upgrade and rollback before changing storage providers.

Keep the other companion registrations. Remove obsolete local code, trust
grants and type mappings only where they are no longer used. Pin the working
library, renderer and companion together. Keep the previous lockfile, config
and artifacts available and rehearse restoring them. Preserve regression tests.
Retire bundled migration fixtures only after a real consumer has migrated and
its rollback is proven.

**Restore the original entry.** Expo Document Picker used to replace the whole package
entry to report a missing system picker. The installed library already normalizes
options and calls `ExpoDocumentPicker`. The [native factory](pilot/expo-document-picker/roku/ExpoDocumentPicker.ts)
now rejects with `ERR_UNAVAILABLE`. The [host test](test/pilot/entries/fallbacks.test.mjs)
checks delegation and refusal. The [consumer checks](scripts/verify.mjs)
verify that both bundlers include the original entry and the factory. The
application decides which alternative to offer.

**Use Expo Router unchanged for file-based routes.** The app imports Expo's
entry, hooks, router and types. The companion has three jobs in this experiment.

| Local code | Failure without it | When to delete it |
| --- | --- | --- |
| [Build plugin](pilot/expo-router/roku/project.mjs) | The frontend needs a route context in place of Metro's `require.context`. | Both frontends discover the same platform-specific routes without the plugin. |
| [FontProcessor](pilot/expo-router/roku/FontProcessor.ts) | Metro encounters the private React Native style table. | The native stack accepts font families without that private import. |
| [ExperimentalStackView](pilot/expo-router/roku/ExperimentalStackView.ts) | Importing Stack also pulls in experimental Fabric split views and RendererProxy. | The unused experimental view is isolated upstream or the host supports it. |

The Screens adapter reuses the installed flags. Its former frozen copy made
Expo initialization throw. The [recording test](scripts/recordingHost.mjs)
checks Select, a dynamic parameter, covered controls, Back, state and disposal.
Remove one overlay at a time and repeat the test on both bundlers. No upstream
file edits are required.

**Keep the compatibility branch available.** This experiment drops the custom
`RouterStore` and `RokuRouterProvider` exports and uses Expo's own URL semantics.
In 58.0.34, an array query and one comma-separated value can produce the same
URL. Apps requiring separate values must verify their links. Native tabs,
experimental stacks, headers, nested navigators and physical focus restoration
are outside this test. Standard declarations describe Expo's API and cannot
guarantee device support. Keep existing consumers pinned until they pass their
own migration and rollback checks.

**Keep Video extensions optional.** In the private companion, the ordinary
`react-native-video` import uses the original JavaScript and types. We supply
`RCTVideo` and `VideoManager`. The only private import is a type for the
manager contract. Remove it if Video exports that contract publicly.

An app that needs active-source checks, downloaded ranges or a loader that
follows `setSource` can import `@react-native-roku/adapters/video`. In v6
the loader otherwise receives the previous declarative source. The
[consumer checks](scripts/verify.mjs) keep the wrapper out of the standard
app and exercise the extended ref and loader separately. Drop each extension
when the standard API provides it and the same check passes.

### Current exceptions and the next smaller test

Use `pnpm ownership` for the live counts and [weekly review](README.md#how-to-read-upstream-findings)
for changes. This table records the reason to revisit a replacement. It makes
no claim of full library support.

| Replacement | Responsibility retained today | Test before reducing it |
| --- | --- | --- |
| Expo Router files | Route discovery and two unsupported native imports | Run the checks above with each exception removed. |
| Reanimated | Translate animations to the host motion system | Reuse portable helpers. Check timing, interruption and completion without the mobile runtime. |
| Worklets | Preserve scheduling and error behavior in one JS runtime | Try the upstream scheduler and verify order, failures and disposal without an extra runtime. |
| Gesture Handler | Keep children and remote buttons usable without touch | Verify Select and focus without touch events or fabricated gesture callbacks. |
| Screens | Show the active screen and keep hidden content out of focus | Check stack transitions, retained state and Back with the original view boundary. |
| SVG | Translate supported shapes and CSS to the drawing host | Test upstream shape preparation with a smaller drawing binding, including clipping and updates. |
| Expo Image | Adapt image sources and fit to the native poster | Test the original component with a native view, load errors and truthful cache results. |
| Expo FileSystem | Reject unavailable document access while preserving supported imports | Verify the shared entry loads and rejects unsupported operations without a fabricated handle. |
| Expo and Expo Modules Core files | Avoid browser reload code and runtime imports of type declarations | Build development and production apps without each override. Check startup and reload. |
| Expo Font files | Avoid the server-rendering path on a device without `window` | Remove one override at a time. Check registration before first draw and failed font loading. |
| Expo Linear Gradient file | Select the native gradient view instead of an empty view | Verify the upstream path requests the registered view and draws a gradient. |
| CSS Interop scoped copy | Patch the styling runtime | Try the public styling API and renderer bindings before requesting an extension point. Check generated styles and runtime updates on both bundlers. |

The remaining bindings keep their libraries' original entries. Each serves
one device contract. Revisit the binding when the named operation works without it.

| Binding | Why it exists | What to verify before removal |
| --- | --- | --- |
| Asset | Resolve packaged and remote assets | Load both, without promising a local file for a remote URL. |
| Splash Screen | Hold and release launch completion | Verify first frame and explicit app holds. |
| Web Browser and Document Picker | Report unavailable device UI | Verify that callers receive cancellation or refusal without a successful selection or sign-in. |
| Constants | Supply the channel manifest and environment | Read app configuration on the device. |
| Crypto | Expose renderer-provided operations | Check supported operations and refusal of unavailable ones. |
| Linking | Supply launch and subsequent URLs | Check initial URL, listener lifetime and cleanup. |
| Secure Store | Preserve existing registry keys and refuse unsupported authentication | Registry storage lacks keychain protection. Verify migration and rollback before switching. |
| Status Bar, released preview only | Preserve the older optional absence declaration | The development Router fixture already mounts the original component and checks its optional edge without this binding. Retire the declaration with the preview. |
| Video | Supply the video view and native commands | Test pause, seek, source changes, event order, unmount and real playback. |
| AsyncStorage | Bridge asynchronous registry reads and writes | Check failed writes, persistence, upgrade and rollback. |
| Safe Area Context | Supply viewport insets and views | Verify layout updates without double padding. |

The Expo build plugin handles route discovery and font checks only. Expo
and Asset select plain files to avoid native-only dependencies. Modules Core
sets up the module registry before the app runs. Constants reads the app
manifest. Recheck these choices when upstream initialization changes. Require
an explicit app decision for startup code and app configuration access.

### Why CSS Interop is still separate

The private pack compares the entire `src/` tree of both integrity-pinned
archives. Only the result of applying [this patch](patches/css-interop.patch)
to the original source is allowed. The tarball integrity pin also covers
compiled files. A source comparison does not prove a reproducible build.

| File in the patch | Operation to test before removal |
| --- | --- |
| api.ts | Resolve registered components, style a focused Pressable and unsubscribe both hooks when the screen unmounts. Isolate React cleanup from platform integration. |
| native-interop.ts | Focusing a TextInput must preserve an explicit press handler without adding one. |
| appearance-observables.ts | Handle a pending motion preference without hiding unexpected failures. Try resolving this in the renderer. |
| platform.ts | Remove this bridge once all three callers can use the original library. Keep our device hooks local. |

## Work queue for one maintainer

Review one report. Resolve regressions and security issues first. Prefer
deleting a workaround to extending it. Keep historical pins for reproduction
and rollback. Maintain only the versions required by existing consumers.

1. **Next reduction.** Check Reanimated timing, interruption and completion
   using its own helpers before changing the motion implementation.
2. **Remaining source patch.** Test CSS Interop without each change. Check
   subscriptions after unmount, press routing, style updates and rejected
   accessibility queries before proposing any isolated fix. Keep storage
   users on the working pair until the replacement passes migration checks.
3. **Next adoption.** Qualify a distinct renderer and companion pair. Keep the
   consumer's upstream versions fixed first. Verify migration and rollback
   before retiring any historical path.

Keep the existing author guide and executable examples as the contribution
path. Defer new tooling packages, broad browser emulation, automatic upstream
PRs and a separate dashboard until repeated work justifies them.

## Release tracks

| Track | What exists | What it proves |
| --- | --- | --- |
| Stable 0.88.3 | Bundled adapters | Existing rollback option for consumers on this release |
| Published 0.88.4-rc.0 | Native module and view companions | The existing fixtures exercise 13 upstream packages alongside 12 scoped copies |
| Development renderer and private companion | 23 optional peers, original Status Bar without a binding and one scoped CSS copy | Packed host tests on React Native and React Native TV, Metro and esbuild, and a separate Video-only app |

The development renderer uses 0.88.4-rc.1. The released preview remains
0.88.4-rc.0. Verify the commit and digest for each local run. Do not substitute
registry bytes by version alone. Development results cover the tested combinations. The six renderer qualification lanes, actual
consumer adoption and hardware results are independent gates.

The [local operation checks](README.md#check-behavior-with-and-without-the-companion)
cover the three cases below. They record build, first draw, operation and cleanup
separately. The local weekly command can block a candidate on either bundler.
The fixtures check provider selection and package isolation. Video and
AsyncStorage also have native contract checks. The public migration depends
on a compatible CSS Interop release. A [scoped candidate](README.md#preparing-the-css-interop-exception)
can be prepared from the published Roku archive for installed trials.

| Probe | Run without a companion | Run with the intended provider |
| --- | --- | --- |
| Zustand | Subscribe, update and unsubscribe. Verify one notification. | No provider should be selected. |
| AsyncStorage | Record the outcome of the first write and any missing native name. | Write, read, remove, read a missing key and reject a failed write. |
| Video | Identify whether loading the component or mounting its view first requires native code. | Exercise the mounted ref, source replacement, events and disposal. Report decoding and audible playback as pending until observed on hardware. |

The operation report and weekly candidate summary flag a binding for review
when the same steps pass with and without it on both bundlers at the same
version, including cleanup. Only an active companion binding can qualify.
Confirm other operations and device requirements before removing anything.

A probe can record a known limitation and still be useful. Record build,
host behavior, degradation and device evidence separately. Keep failures and
unrun steps visible. Reuse the renderer's `scan:libraries`, `auditCompatibility`
and test host. Record the archive digest and source revision with each result. Historical scans describe earlier builds.

## Release and update policy

1. Keep [catalog](compatibility/catalog.json) as the source of upstream identity
   and integrity. Use [matrix](compatibility/matrix.json) for exact previous,
   baseline and candidate combinations. Test one active React Native minor
   first. Add another only for an identified consumer need.
2. Give the compatible renderer a distinct prerelease version. Update the
   renderer pin, integrity and companion peer together. Keep the old preview
   testable. Run renderer `pnpm check:fast` and all six packed lanes via
   `pnpm check`. Preserve one set of archive hashes and qualification receipts.
3. Keep the companion private until its own release checks exist. Require
   a clean source revision, license and file inventory, exact peer compatibility,
   public-install rehearsal, audits, trust instructions and rollback test.
   Test the final packed bytes again after changing version or publication
   metadata. Treat renderer and companion publication as separate approvals.
4. Qualify navigation and clipping on a physical Roku before stable promotion.
   For affected libraries, require evidence for the advertised operations.
   Preserve the prior channel and verify restoration. Keep stable installs
   and existing scoped packages available through migration.
5. Move the scheduled workflow to the 24-target path only after a compatible
   immutable renderer is available to CI. Verify its digest before execution.
   Until then use `pnpm maintain:companion` locally. The released-preview
   workflow uses the 13-target path. A schedule requires deployment on the
   default branch.

### Routine review

- **Weekly.** Read one summary. No change means no action. Review a tested
  patch as a single candidate. Keep the seven-day age filter for routine
  patches. Handle security advisories immediately. Never auto-publish.
- **On failure.** Retain the last working pins. Reproduce the affected operation,
  identify the owner and add a failing test before changing code. Group coupled
  upgrades such as Reanimated and Worklets.
- **When upgrading.** A new minor or major needs a product reason or a fix.
  Validate baseline, candidate and the previous supported combination. An exact
  pass never establishes an entire version range.
- **At release.** Review the counts of unchanged dependencies, private imports,
  file replacements, scoped copies and device-pending operations. Compare startup,
  emitted size and focus performance against the same fixture and hardware.
