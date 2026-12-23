# Roku library compatibility roadmap

Development plan updated 22 December 2026.
The [README](README.md) owns runnable commands and the [companion notes](COMPANION.md)
describe installation. Release approval and device qualification remain separate.

**Goal.** An app keeps its usual imports, installs only the libraries it uses and
can tell which operations work on its TV. One maintainer reviews one update
report. A new library should usually cost a test or a small adapter.

## Starting point

| Track | What exists | What it proves |
| --- | --- | --- |
| Stable 0.88.3 | Bundled adapters | Existing rollback option for consumers on this release |
| Published 0.88.4-rc.0 | Native module and view companions | The existing fixtures exercise 13 upstream packages alongside 12 scoped copies |
| Development renderer and private companion | 24 upstream packages with optional peers, plus one scoped copy in the full apps | Packed host tests on React Native and React Native TV, Metro and esbuild, and a separate Video-only app |

The development renderer uses 0.88.4-rc.1. The released preview remains
0.88.4-rc.0. Verify the commit and digest for each local run. Do not substitute registry bytes by version alone. Development results
cover the tested combinations. The six renderer qualification lanes, actual
consumer adoption and hardware results are independent gates.

## Where changes belong

| Owner | Responsibility | Boundary |
| --- | --- | --- |
| Renderer | React Native primitives, shared device services, platform resolution, diagnostics and test hosts | Keep third-party behavior out of core. Add a primitive for a demonstrated platform gap. |
| Original library | Shared JavaScript, public API and ideally a small Roku implementation | Keep the normal import and mobile build. Contribute a factory, tests and a package declaration when accepted. |
| This repository | One optional companion, version catalog, exceptions, reusable behavior tests and update reporting | Keep upstream code installed. Isolate the minimum Roku-specific code. |
| App | Dependency pins, explicit trust, product behavior, integration and device acceptance | Keep Roku-only type mappings scoped to the Roku compiler. |

### Limit ongoing work

Start with an operation a real consumer needs. A new upstream export alone
creates no obligation to implement it. Keep a reproducible failing case for
each workaround and use the same case to decide when to remove it. Review
the [ownership report](README.md#track-how-much-code-we-own) before widening
an entry replacement.

- **Router** shares URL and parameter handling between its two stores. Check
  common cases against Expo Router. Keep TV history, focus and Back behavior
  explicit where the platform differs.
- **Reanimated and Gesture Handler** reuse portable JavaScript when it works
  in the host. Compare fallback constants with the installed versions in
  tests. A remote press cannot stand in for touch input.
- **Video** delegates props, events and standard refs to the installed React
  Native entry. Keep the Roku view, device commands and additional ref methods
  here. Exercise the component with the companion disabled as a control.

### Deciding how to support an operation

1. Exercise the unchanged library in a clean consumer without the companion.
   Use a real call, event or button press, including cleanup and a failure case.
   If that passes, keep a regression test. No adapter is needed for that operation.
2. If the failure comes from a missing shared React Native API, fix the renderer
   once. Prove the fix with a reduced case and a downstream consumer.
3. If the library needs a device service, retain its JavaScript and supply the
   native module or view at that boundary. Prefer an upstream declaration.
   Use a companion when the library does not ship one.
4. If import itself fails, isolate the offending entry, subpath or file. Record
   any private import and test it on updates. Add a build hook only for work
   that must happen at build time.
5. Keep a scoped copy only with a failing case and a named condition for removal.
   An unavailable operation must report the documented limitation. Never
   simulate successful persistence, authentication or playback.

This is a decision process for maintainers. Runtime resolution stays deterministic.
Select providers before loading app code. Preserve the existing platform file
order and explicit configuration until a tested change justifies a different
default. A mobile JavaScript file can still require a mobile runtime. Only try
a web implementation through an explicit mapping with tests for its dependencies.
Never retry a failed module by loading another implementation after side effects.

Require exact-version trust for cross-package replacements and explicit selection
of build hooks. Review and lock the bytes. A trust grant is not a sandbox.
A duplicate provider is an error. For an upstream handoff, release a companion
configuration that drops that target, test both the old and new pairs, and
change the consumer pins together.

## Work queue for one maintainer

Finish one row before expanding the next. Each row can ship as small independent
reviews. These milestones describe proposed work unless marked as existing.

| Order | Work and owner | Acceptance criterion |
| --- | --- | --- |
| 1 | **Measure actual use.** Extend the renderer's existing library scan and this repository's fixtures. Start with a pure JS state update, AsyncStorage and Video. | For each case, report exact package versions, selected files and provider, missing native names, bundler, first action, failure path and cleanup. Distinguish an import from working behavior. |
| 2 | **Protect the package boundary.** Renderer and adapter tooling share the resolved provider list. | One unchanged JS app, one native factory and one Video-only app pass on both bundlers. Test no targets, upstream-only, companion-only, duplicate, mismatched version, denied trust and missing plugin. Check unused adapters stay out of the emitted app graph. |
| 3 | **Detect contract changes.** Extend the existing weekly comparison. Start with Video and AsyncStorage. | A fixture adding a method, removing an event or moving an imported file produces a named finding. Block proposals on removed or incompatible required contracts. Flag additions and unresolved dynamic access for review. Prove a mobile-only edit produces no spurious adapter work. |
| 4 | **Qualify a distinct renderer preview and companion pair.** Follow the release sequence below. | A clean consumer installs the reviewed pair without source links. Both hosts and both bundlers pass. Reverting the pair restores the prior working app. |
| 5 | **Use the pair in one real app.** Keep upstream versions fixed first. | Product workflows, performance and device gates pass on the exact artifacts. Restore the previous snapshot if any critical path regresses. |
| 6 | **Transfer one adapter upstream.** Start with AsyncStorage after storage continuity passes. | Move the same factory and tests into a sample upstream checkout. Confirm Android and iOS consumers need no renderer. Keep the companion until a released upstream version passes the same tests. |

### First local checks

The [local operation checks](README.md#check-behavior-with-and-without-the-companion)
cover the three cases below. They record build, first draw, operation and cleanup
separately. The local weekly command can block a candidate on either bundler.
The local fixtures now test provider selection and package isolation in row 2.
Row 3 checks native declarations, event payloads and required paths for
Video and AsyncStorage. Add other contracts when a change warrants it.
The remaining public migration in row 4 depends on a compatible release of
CSS Interop. A private fixture copy tests the new renderer peer. A separate
[scoped candidate](README.md#preparing-the-css-interop-exception) can be prepared
from the published Roku archive for installed trials.

| Probe | Run without a companion | Run with the intended provider |
| --- | --- | --- |
| Zustand | Subscribe, update and unsubscribe. Verify one notification. | No provider should be selected. |
| AsyncStorage | Record the outcome of the first write and any missing native name. | Write, read, remove, read a missing key and reject a failed write. |
| Video | Identify whether loading the component or mounting its view first requires native code. | Exercise the mounted ref, source replacement, events and disposal. Report decoding and audible playback as pending until observed on hardware. |

A probe can record a known limitation and still be useful. Record build,
host behavior, degradation and device evidence separately. Keep failures and
unrun steps visible. Reuse the renderer's `scan:libraries`, `auditCompatibility`
and test host. The checked-in broad scan is historical. Refresh it on the
chosen archive before quoting a compatibility percentage. The baseline health
report predates File System and recognizes 22 targets. Fifteen have a per-library coverage file.
The other seven have no recorded totals. Reading a declaration does not
exercise its operations.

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

## Exceptions and deferred work

| Scoped copy | Condition for retirement |
| --- | --- |
| CSS Interop | Replace the upstream runtime patch with a supported extension point. Check generated styles, runtime updates and both bundlers. |

Time-box each experiment to one focused review. Keep the exception when the
replacement is harder to maintain. Defer a new dev-kit package, scaffolding
CLI, broad web emulation, automatic upstream PRs and a public dashboard until
repeated work demonstrates a need. Keep the library author guide and its
executable examples as the first contribution path.
