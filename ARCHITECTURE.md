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

A companion is a **delivery option** for that last row. When the original
library ships its own factory, it can use the same contract and tests. Until
then this repository maintains the optional provider, compatibility checks and
migration instructions. An upstream author can leave their package untouched.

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
   supply the exact native module or view. Prefer a library-owned Roku file or
   declaration when the author accepts it. Otherwise supply the smallest
   companion binding. Keep other peers optional.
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

**Give portable behavior back to Expo Router.** The companion uses the installed
stack, tab and drawer reducers, action creators and internal event bus. It also
uses the installed declarations for `expo-router/react-navigation` and
`expo-router/ui`. The [packed tests](test/pilot/entries/fallbacks.test.mjs)
exercise transitions and Back. The consumer checks compare declared values
with actual exports and trace the event module through both bundlers.
These JS imports depend on Expo's build layout. Recheck them when upgrading.
Roku still drives mounted screens, focus and remote actions. Calling a drawer
reducer does not display a drawer, and the Roku store does not emit Expo events.

**Keep a narrow exception.** In Expo Router 58.0.34 and 58.0.35, the
`resolveHref` helper produces `tag=one%2Ctwo` for both `["one", "two"]` and
`"one,two"`. The Roku stores distinguish `tag=one&tag=two` from that single
value. Parsing the collapsed URL again cannot recover the two values.
The [Router regression](test/pilot/expo-router/router.test.mjs) checks both
stores. Reconsider the helper when it preserves those distinct destinations.
Successful substitution of a simple path parameter alone is insufficient.

### Current exceptions and the next smaller test

Use `pnpm ownership` for the live counts and [weekly review](README.md#how-to-read-upstream-findings)
for changes. This table records the reason to revisit a replacement. It makes
no claim of full library support.

| Replacement | Responsibility retained today | Test before reducing it |
| --- | --- | --- |
| Expo Router | Route discovery, history and TV navigation | Compare one URL operation with the original helper. Preserve parameters, Back, tab state and focus on return. |
| Reanimated | Translate animations to the host motion system | Reuse portable helpers. Check timing, interruption and completion without the mobile runtime. |
| Worklets | Preserve scheduling and error behavior in one JS runtime | Try the upstream scheduler and verify order, failures and disposal without an extra runtime. |
| Gesture Handler | Keep children and remote buttons usable without touch | Verify Select and focus without touch events or fabricated gesture callbacks. |
| Screens | Show the active screen and keep hidden content out of focus | Check stack transitions, retained state and Back with the original view boundary. |
| Video | Add Roku ref methods and source handling around the upstream component | Try view and module bindings alone. Verify source changes, event ordering, ref methods and real playback. |
| SVG | Translate supported shapes and CSS to the drawing host | Test upstream shape preparation with a smaller drawing binding, including clipping and updates. |
| Expo Image | Adapt image sources and fit to the native poster | Test the original component with a native view, load errors and truthful cache results. |
| Expo FileSystem | Reject unavailable document access while preserving supported imports | Verify the shared entry loads and rejects unsupported operations without a fabricated handle. |
| Expo and Expo Modules Core files | Avoid browser reload code and runtime imports of type declarations | Build development and production apps without each override. Check startup and reload. |
| Expo Font files | Avoid the server-rendering path on a device without `window` | Remove one override at a time. Check registration before first draw and failed font loading. |
| Expo Linear Gradient file | Select the native gradient view instead of an empty view | Verify the upstream path requests the registered view and draws a gradient. |
| CSS Interop scoped copy | Patch the styling runtime | Replace the patch with an upstream extension point. Check generated styles and runtime updates on both bundlers. |

## Work queue for one maintainer

Review one report. Resolve regressions and security issues first. Prefer
deleting a workaround to extending it. Keep historical pins for reproduction
and rollback. Maintain only the versions required by existing consumers.

1. **Next reduction.** Keep the query regression above. When a routing change
   is needed, try upstream path substitution separately from query handling.
   Verify groups, escaped catch-all segments, Back and focus before switching.
   Skip the change if it adds a private import without simplifying the code.
2. **Next upstream handoff.** Try the existing AsyncStorage factory and tests
   in a library checkout after storage continuity passes. Keep the module name
   and public import stable. Avoid requiring the renderer in mobile apps.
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
| Development renderer and private companion | 24 upstream packages with optional peers, plus one scoped copy in the full apps | Packed host tests on React Native and React Native TV, Metro and esbuild, and a separate Video-only app |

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
