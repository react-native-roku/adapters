# Roku adapters for React Native

**Start with one private companion for local development.** It connects 22
unchanged upstream libraries to the development renderer. Apps install the
libraries they need and keep their existing imports. The three remaining
scoped dependencies are Expo Router, Expo File System and CSS Interop.
The public 0.88.4-rc.0 preview cannot load the expanded companion.
The stable 0.88.3 renderer still uses its bundled adapters.

See the [architecture and work queue](ARCHITECTURE.md) for provider selection,
release gates and the criteria for retiring each scoped copy.

## Local companion workflow

Use Node 24.18.1, pnpm 11.23.0, npm, Git, tar and Python 3.9 or newer.
Run `pnpm install --frozen-lockfile --ignore-scripts` in this repository.
Use the 0.88.4-rc.1 development renderer at
`9c8bad8379a51b5c5ad9e7bbd43bf04b86cc0cfd`. From its clean checkout, run
`pnpm pack --out /absolute/path/to/renderer.tgz`. Copy that development
archive to `reports/renderer.tgz` here. Review the source before use.
The development pin checks the clean commit, version and SHA-512 against
[the catalog](compatibility/catalog.json). The separate `renderer` pin
retains the released preview for the existing eight frozen consumer jobs.
The checks execute the supplied renderer and build plugins.

```sh
pnpm companion
pnpm maintain:companion
```

The first command packs **@react-native-roku/adapters** locally. Each library
is an optional peer pinned to the selected profile. The command checks a
Video-only app without a plugin, then installs the same archive into fresh
React Native and TV apps. It checks local and upstream archive integrity,
strict peers, audits, behavior, types and both bundlers. Only a complete pass
writes the renderer, companion, three private test copies and `verified.json` under
`reports/companion/`. Inspect that report for the exact version to trust.
The input files determine the version. An updated package needs a new review.

The published Router, File System and CSS Interop packages require exactly
0.88.4-rc.0. The [fixture helper](scripts/retarget.py) verifies each published
archive against the pinned digest. It preserves the files and changes only
the manifest's renderer peer, local version and private flag for the test.
The receipt records old and new digests. Keep strict peer checks enabled.
A public migration needs actual compatible releases of all three packages.
See the [installation notes](COMPANION.md).

The second command scans 25 libraries and considers mature patch releases for
all 22 companion targets. If there is an eligible change it runs both the
released and local checks in a temporary clone of the clean checkout. Read
`reports/weekly/summary.md`. It offers one patch only after the checks pass.
The nine additional targets only affect development installs. Both commands
leave Player, installed devices, Git remotes and npm releases alone.

### Check behavior with and without the companion

Use a reviewed local renderer checkout that supports `scan:libraries --operations`.
The scanner runs code from that checkout and the supplied archives. Replace
`<version>` with the folder printed by `pnpm companion`.

```sh
pnpm operations ../roku-companion-renderer reports/companion/<version>
pnpm maintain:companion --scan-root ../roku-companion-renderer
```

The first command checks the exact pair on esbuild and Metro. Each bundler
builds two isolated apps per library with identical library pins. Zustand
vanilla must work in both. The control may lack a Video surface or a browser
global on AsyncStorage's first write. The companion must handle both libraries,
including errors and cleanup. Inspect the printed `reports/operations/run-*/summary.md`
and the linked reports. Raw results include selected files, provider, steps
and failures. These checks use a recording host and simulated events.

Use the second command for ongoing local maintenance. It runs the same
checks only when there is an eligible update, using the freshly verified
candidate in the temporary clone. Failures appear in `reports/weekly/summary.md`
and block the review patch. Details stay under `reports/weekly/operations/`.
The scheduled workflow still uses the released preview.

### How to read upstream findings

For Video and AsyncStorage the comparison reads TypeScript from verified
archives without running it. It checks the native interfaces, referenced
payload types and selected source paths. It flags additions and computed
access for review. A removed member, changed declaration or missing required
file blocks an affected patch. A signature change can be harmless. Inspect
it before revising the contract. Unrelated Java and Swift files stay outside
this comparison. It cannot prove type equivalence or detect every dynamic use.

Only eligible changes can block the weekly patch. New major releases can
show incompatible APIs while the current line continues passing.

For a specific archive, an older profile or a quick host check use these commands.

```sh
pnpm companion /absolute/path/to/renderer.tgz all previous
pnpm companion /absolute/path/to/renderer.tgz all candidate
pnpm companion /absolute/path/to/renderer.tgz tv
```

A single host run produces no verified pair. A previous or candidate profile
pins a separate package to that exact set of peers. No version range or
device behavior is inferred. `pnpm pilot` remains an alias.

## Weekly maintenance for the released preview

Start with the **Adapter compatibility** workflow summary. On the default branch the scheduled run is Monday at 06:23 UTC. A manual run uses the same checks. Locally use `pnpm maintain` in a clean checkout. This produces [a short report](#review-an-update) under `reports/weekly/` and leaves tracked files alone.

| Result | Action |
| --- | --- |
| Green, no patch | Continue using the current pins. |
| Green, review.patch | Inspect the single proposed change to the candidate matrix and both locks. |
| Failure | Keep existing pins. Check the failing package, job and host. Address security findings independently of the weekly schedule. |
| New major, minor or scoped version | Informational. Review on demand, especially if an application needs a fix. |

The scanner watches all 25 upstream packages. It looks for the newest non-deprecated stable patch at least seven days old in each supported **companion** minor, even when npm latest is on another major. This age threshold controls routine proposals only. The 12 scoped copies still need deliberate releases. The weekly job compares npm integrity and selected interfaces, checks the CSS patch, resolves eligible changes together in a temporary checkout, audits both graphs and tests both hosts. A failed check discards the proposal. The weekly job never pushes, publishes, tags or touches a device.

Use a public-only environment without secrets. Dependency installation disables lifecycle scripts. Validation runs build tools and loads plugins, so use a disposable runner for candidate builds. For a data-only inspection use `pnpm run updates`.

## Review an update

The Actions artifact is named `upstream-review`. Extract it under `reports/weekly/` in a clean review checkout at the tested revision. A local maintenance run puts its findings there directly. Read `summary.md` first. `upstream.json` lists changed paths and metadata. A tested `review.patch` is present only when an eligible change passed.

```sh
git apply --stat reports/weekly/review.patch
git apply --check reports/weekly/review.patch
git apply reports/weekly/review.patch
git diff -- compatibility/matrix.json fixtures/candidate
```

Review the changes together before committing. The candidate patch leaves published and historical profiles untouched. Require device testing before changing advertised support. A green build does not promote an npm release.

## Reproduce released preview checks

Use Node 24.18.1, pnpm 11.23.0, Python 3.9 or later, Git and tar on macOS or Linux. Start from a clean checkout. The harness uses built-in modules and needs no root install.

```sh
pnpm test
pnpm run check baseline rn
pnpm run check candidate tv
pnpm run audit:fixtures
pnpm run check
```

The last command runs the full matrix. It creates disposable apps, checks fixture integrity, installs frozen dependencies from the public npm registry with lifecycle scripts disabled, checks peers and removes each app afterward. The checks execute the pinned build tools and plugins. Review version and lockfile changes before running them. Use a public-only npm configuration. Set `ROKU_STORE` to an optional local pnpm store to reuse downloads.

| Profile | What it exercises |
| --- | --- |
| published | All 25 exact scoped preview aliases |
| baseline | 13 unmodified upstream packages with the companion, plus 12 scoped aliases |
| previous | Baseline with five older patch releases, retaining Linking 58.0.17 to satisfy Router |
| candidate | Baseline with five forward patch releases for Expo, Expo Modules Core, Secure Store, Status Bar and AsyncStorage |

Each runs on React Native 0.88.1 (`rn`) and React Native TV 0.88.1-0 (`tv`). [The catalog](compatibility/catalog.json) pins the renderer, source revisions and npm SHA-512 digests. [The matrix](compatibility/matrix.json) records exact changes from baseline. The app pins toolchain and transitive overrides in [toolchain.json](fixtures/toolchain.json). The [TV hook](scripts/tv-hook.cjs) permits the matching TV version for that distribution's virtualized lists peer only.

Each companion fixture runs the adapter behavior tests against its installed upstream packages. The harness checks library discovery, JavaScript exports against declarations, type isolation between Roku and standard consumers, Expo plugins and template, CSS and font integration, and Metro and esbuild bundles. A passing row establishes build compatibility for that exact combination. It does not establish runtime behavior, all intervening versions or support on physical hardware. Require focused device checks for affected features before expanding published support.

## How the companion works

The [base registrations](adapters/libraries.json) cover 13 libraries and
the [additional registrations](pilot/libraries.json) supply nine more.
The development build uses a single package with both sets. The public
preview fixtures retain the original 13 and 12 scoped aliases.

The companion uses unmodified upstream packages for 22 libraries. The remaining scoped copies are Expo Router (routing and plugin contracts), Expo File System (internal FileMode imports and types) and CSS Interop (runtime patch). The project explicitly selects the companion's Font plugin and trusts its exact version. The [type mappings](pilot/paths.json) apply only to the Roku compiler. Video, Reanimated and Worklets access upstream source or declaration subpaths that must be checked when upgrading.

Keep this separate from the weekly released-renderer fixtures until a compatible renderer is released and device behavior is qualified. No published package or application needs to switch to the pilot.

## Inspect a release manually

```sh
pnpm run updates
pnpm run updates expo-router@58.0.35 react-native-css-interop@0.2.6
```

The optional arguments select exact versions. These commands never install candidate code. They write raw `updates.json`, `proposal.json` and an **untested** `candidate.patch` in `reports/`, separate from the weekly output. The scanner compares manifests, declaration files and selected source paths. That heuristic cannot establish runtime behavior. For a deliberate change edit exact pins in the matrix, run `pnpm run lock candidate`, inspect both lockfiles, then run `pnpm test`, `pnpm run audit:fixtures candidate` and `pnpm run check candidate`. Treat related libraries as a group, especially Expo Router with Linking and Reanimated with Worklets.

## Companion layout and attribution

[The registration map](adapters/libraries.json) points to the original Roku sources under `adapters/`. The [packaging script](scripts/companion.mjs) collects tracked Roku sources and their licenses. For source provenance use the repository and commit recorded for each package in the catalog under the [React Native Roku organization](https://github.com/react-native-roku). The adapter files retain their licenses. The CSS Interop patch includes upstream context covered by [its license](patches/LICENSE).
