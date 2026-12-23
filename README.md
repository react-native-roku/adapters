# Roku adapters for React Native

This independent project maintains Roku support for third-party React Native libraries.
It has no affiliation with Roku, Meta, the React Foundation or the upstream projects.

| If you need | Use |
| --- | --- |
| A working app that relies on bundled adapters | Keep `react-native-roku@0.88.3` and its existing lockfile. |
| A trial of the published preview | Use `react-native-roku@0.88.4-rc.0` and [exact aliases](#try-the-published-preview) for the libraries you use. |
| To develop a Roku implementation | Read the [strategy and responsibilities](ARCHITECTURE.md) and [build a local companion](#local-companion-workflow). |

**Keep new packages out of this companion.** Try the original import first.
The [ownership policy](ARCHITECTURE.md#freeze-new-library-ownership) explains
when to delete a binding or fix a shared platform gap. Apps and community
maintainers can supply independent bindings without modifying the library.
For an existing override, start with its [removal test](ARCHITECTURE.md#current-exceptions-and-the-next-smaller-test).

## Try the published preview

Work in a separate app or branch. Save the original manifest, lockfile and Roku
configuration together. **Do not install a bare scoped package.** A default install
can return `0.0.0-stage`, a placeholder with no implementation. Use the original
library name as the dependency key so your imports stay the same.

From this checkout, use Node 24.18.1 to list the catalog and print exact
dependencies for the libraries you need. These commands only print text.

```sh
node scripts/aliases.mjs --help
node scripts/aliases.mjs react-native-video @react-native-async-storage/async-storage
```

Merge the selected entries into the test app's dependencies. Review the upstream
libraries' other dependencies and peers, including native build plugins. The
[consumer configuration](fixtures/toolchain.json) shows the exact React Native
and TV versions and overrides we test. A transitive copy can still resolve to
upstream code. Inspect your lockfile for duplicate versions and use the same
aliases in overrides where required. Keep a shared mobile installation separate
until you verify both platforms. [Reproduce the checks](#reproduce-released-preview-checks)
before relying on an operation. A successful bundle cannot establish playback,
storage durability or physical device behavior.

**File-based Router experiment.** This branch uses the original Expo Router.
It removes the custom store and provider exports. Keep apps relying on those
exports on their current pair. See [scope and migration risks](ARCHITECTURE.md#retiring-a-replacement).

The development app installs **24 original libraries**. The private companion
serves 23 of them. Expo Status Bar needs no dedicated binding. CSS Interop
still needs a scoped copy. The published preview
cannot load this expanded companion. A public source checkout does not mean
the companion is available on npm.

## Local companion workflow

Use Node 24.18.1, pnpm 11.23.0, npm, Git, tar and Python 3.9 or newer.
Run `pnpm install --frozen-lockfile --ignore-scripts` in this repository.
Read [the security guidance](SECURITY.md) and review both source trees before running the checks. From the adapter checkout, clone the
[renderer](https://github.com/react-native-roku/react-native-roku) into an
unused sibling directory and select the exact development revision.

```sh
pin=$(node -p 'require("./compatibility/catalog.json").developmentRenderer.commit')
git clone --no-checkout https://github.com/react-native-roku/react-native-roku.git ../react-native-roku
git -C ../react-native-roku checkout --detach "$pin"
mkdir -p reports
archive="$PWD/reports/renderer.tgz"
(cd ../react-native-roku && pnpm setup:repo && pnpm pack --out "$archive")
test -s "$archive"
```

Use an absolute archive path because pnpm resolves relative output paths from the package’s build directory.
The development pin checks the clean commit, version and SHA-512 against
[the catalog](compatibility/catalog.json). The separate `renderer` pin
retains the released preview for the existing eight frozen consumer jobs.
The checks execute the supplied renderer and build plugins.

```sh
pnpm companion
pnpm maintain:companion
```

Starting a full retry of a packed version clears its earlier receipt. A failed retry can leave archives without a receipt.

The first command packs **@react-native-roku/adapters** locally. Each library
is an optional peer pinned to the selected profile. The command checks a
Video-only app with the original entry, then the [optional extended ref](COMPANION.md).
Neither needs extra trust or a build plugin. The check installs the same archive into fresh
React Native and TV apps. It checks local and upstream archive integrity,
strict peers, audits, behavior, types and both bundlers. Only a complete pass
writes the renderer, companion, one private test copy and `verified.json` under
`reports/companion/`. Inspect that report for the exact version to trust.
The input files determine the version. An updated package needs a new review.

The published CSS Interop package requires exactly
0.88.4-rc.0. The [fixture helper](scripts/retarget.py) verifies each published
archive against the pinned digest. It preserves the files and changes only
the manifest's renderer peer, local version and private flag for the test.
The receipt records old and new digests. Keep strict peer checks enabled.
A public migration needs a compatible CSS Interop release.
See the [installation notes](COMPANION.md).

`pnpm maintain:companion` scans 25 libraries and considers mature patch releases for
all 24 original packages, including Expo Status Bar. If there is an eligible change it runs both the
released and local checks in a temporary clone of the clean checkout. Read
`reports/weekly/summary.md`. It offers one patch only after the checks pass.
The eleven additional targets only affect development installs. Neither command
changes a device, pushes Git refs or publishes a package.

### Check behavior with and without the companion

Use the clean renderer checkout at the exact commit in the catalog. The maintenance command verifies the archive digest and scanner checkout even when no update is eligible.
The scanner runs code from that checkout and the supplied archives. Set
`PAIR` to the full directory printed by `pnpm companion`.

```sh
pnpm operations ../react-native-roku "${PAIR:?Set PAIR to the verified pair directory}"
pnpm maintain:companion --scan-root ../react-native-roku
```

The first command checks the exact pair on esbuild and Metro. Each bundler
builds two isolated apps per library with identical library pins. Zustand
vanilla must work in both. The control may lack a Video surface or a browser
global on AsyncStorage's first write. The companion must handle both libraries,
including errors and cleanup. Inspect the printed `reports/operations/run-*/summary.md`
and the linked reports. Raw results include selected files, provider, steps
and failures. These checks use a recording host and simulated events.
The summary lists operations that passed without any library provider in
both apps separately from bindings ready for a removal review. Both bundlers
must agree on versions, steps and cleanup. This measures tested operations
only. A pass does not guarantee the rest of a package works.

Use the second command for ongoing local maintenance. It runs the same
checks only when there is an eligible update, using the freshly verified
candidate in the temporary clone. Failures appear in `reports/weekly/summary.md`
and block the review patch. Details stay under `reports/weekly/operations/`.
The scheduled workflow still uses the released preview.

### Track how much code we own

Run `pnpm ownership` offline after installing the development dependencies.
The report compares the checkout with the first parent of HEAD. On a GitHub
pull request that shows the proposed merge against its base. Weekly maintenance
compares with the most recent first-parent commit at least seven days old.
Without that history it shows current counts only. See
`reports/weekly/ownership.json` for the paths and both snapshots when available.

The table includes both development manifests, even when the released preview
tests fewer libraries. It counts source and declaration lines under each
library's `roku/` folder, including comments and blank lines. Common Expo
helpers count once. Preview-only code stays visible until deleted. Shared build
hooks, tests and licenses are excluded. Deep imports count distinct references
to catalog packages under `src`, `lib`, `build`, `dist` or `internal`,
including type imports. The report also flags private React Native imports.
A deep import can be public. Review changes to its
path and behavior when upgrading. Counts guide review and never approve a
release or block a useful fix.

### How to read upstream findings

The weekly report highlights changes to a verified upstream package's
`react-native-roku` declaration, new `.roku` sources and changes to files the
companion replaces. For the last check it compares plain, Roku, TV and
eligible native JS and TS files for `files` keys in both manifests. A changed
file can stay hidden behind a working override. Try the
[removal test](ARCHITECTURE.md#current-exceptions-and-the-next-smaller-test)
before copying upstream changes into that override.
Check the paths in `upstream.json` and review any startup code before trusting
a provider. A file can belong to an example. Test the original operation,
failure and cleanup on both bundlers without the corresponding local override.
Retire that override only once the upstream release and rollback work for the
consumer. The scan never switches providers.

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

The Actions artifact is named `upstream-review`. Extract it under `reports/weekly/` in a clean review checkout at the tested revision. A local maintenance run puts its findings there directly. Read `summary.md` first. `registry.json` records the published preview tags, default installs and renderer peers. Unexpected tag changes, deprecations and integrity drift stop the proposal. `upstream.json` lists changed paths and metadata. A tested `review.patch` is present only when an eligible change passed.

```sh
git apply --stat reports/weekly/review.patch
git apply --check reports/weekly/review.patch
git apply reports/weekly/review.patch
git diff -- compatibility/matrix.json fixtures/candidate
```

Review the changes together before committing. The candidate patch leaves published and historical profiles untouched. Require device testing before changing advertised support. A green build does not promote an npm release.

## Reproduce released preview checks

Use Node 24.18.1, pnpm 11.23.0, Python 3.9 or later, Git and tar on macOS or Linux. Start from a clean checkout. The contract tests require the pinned TypeScript tools.

```sh
pnpm install --frozen-lockfile --ignore-scripts
pnpm test
pnpm run check:registry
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
the [additional registrations](pilot/libraries.json) supply eleven more.
The development build uses a single package with both sets. The public
preview fixtures retain the original 13 and 12 scoped aliases.

The app uses 24 original packages and 23 companion registrations. CSS Interop still needs a runtime patch. The project explicitly selects the companion's Router and Font plugin and trusts its exact version. The [type mappings](pilot/paths.json) apply only to the Roku compiler. Video, Reanimated and Worklets access upstream source or declaration subpaths that must be checked when upgrading.

Keep this separate from the weekly released-renderer fixtures until a compatible renderer is released and device behavior is qualified. No published package or application needs to switch to the pilot.

### What a successful import means

The [entry tests](test/pilot/entries/fallbacks.test.mjs) exercise the installed
companion on the host. Shared imports do not imply every native feature works.

| Library | Tested boundary |
| --- | --- |
| Expo Document Picker | Expo owns its public API and option normalization. The Roku native module rejects selection with `ERR_UNAVAILABLE`. |
| Expo Image | Loading without a source rejects. Cache clearing returns `false`. |
| React Native Worklets | Scheduled work runs in order in one JavaScript runtime. Asynchronous failures reject the promise. |
| React Native Screens | The screen and freeze settings are independent. The freeze flag does not suspend a screen. |
| React Native Gesture Handler | A touch gesture preserves its children. A TV app still needs remote controls for the same action. |

See [the companion notes](COMPANION.md) for Expo File System limitations and
[operation checks](#check-behavior-with-and-without-the-companion) for Video and storage.

## Inspect a release manually

```sh
pnpm run updates
pnpm run updates expo-router@58.0.35 react-native-css-interop@0.2.6
```

The optional arguments select exact versions. These commands never install candidate code. They write raw `updates.json`, `proposal.json` and an **untested** `candidate.patch` in `reports/`, separate from the weekly output. The scanner compares against the selected candidate for active companion libraries and the pinned baseline for the other packages. It checks manifests, declaration files and selected source paths. That heuristic cannot establish runtime behavior. For a deliberate change edit exact pins in the matrix, run `pnpm run lock candidate`, inspect both lockfiles, then run `pnpm test`, `pnpm run audit:fixtures candidate` and `pnpm run check candidate`. Treat related libraries as a group, especially Expo Router with Linking and Reanimated with Worklets.

## Companion layout and attribution

[The registration map](adapters/libraries.json) points to the original Roku sources under `adapters/`. The [packaging script](scripts/companion.mjs) collects tracked Roku sources and their licenses. For source provenance use the repository and commit recorded for each package in the catalog under the [React Native Roku organization](https://github.com/react-native-roku). The adapter files retain their licenses. The CSS Interop patch includes upstream context covered by [its license](patches/LICENSE).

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
