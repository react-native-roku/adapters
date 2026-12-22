# Roku adapter compatibility

This repository checks 25 libraries from nine upstream projects against the modular **react-native-roku 0.88.4-rc.0** preview. It includes a private companion prototype for 13 libraries. Existing applications can keep using the released previews. The stable 0.88.3 renderer uses its bundled adapters and has a separate release process.

## Weekly maintenance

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

## Run locally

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

## Expanded companion pilot

The [pilot](pilot/libraries.json) adds nine libraries to the 13-library prototype. It requires a local renderer with companion entry support. The original renderer preview cannot consume these declarations. Build a development archive from renderer commit `dde0235842e8605ae4f2d9b3b5708432859359c1` with `pnpm pack --out /absolute/path/renderer.tgz`. Use a trusted archive and run the following from this repository.

```sh
pnpm run pilot /absolute/path/renderer.tgz
```

The pilot runs both hosts, or accepts a final `rn` or `tv` argument. It creates disposable locks, verifies upstream pins and the local archive digest, runs strict peers and audits, and checks all public value imports with both bundlers. The replacement entries must appear in the generated dependency graphs. Video and Font add host behavior tests to the baseline suite.

The companion uses unmodified upstream packages for 22 libraries. The remaining scoped copies are Expo Router (routing and plugin contracts), Expo File System (internal FileMode imports and types) and CSS Interop (runtime patch). The project explicitly selects the companion's Font plugin and trusts its exact version. The [type mappings](pilot/paths.json) apply only to the Roku compiler. Video, Reanimated and Worklets access upstream source or declaration subpaths that must be checked when upgrading.

Keep this separate from the weekly released-renderer fixtures until a compatible renderer is released and device behavior is qualified. No published package or application needs to switch to the pilot.

## Inspect a release manually

```sh
pnpm run updates
pnpm run updates expo-router@58.0.35 react-native-css-interop@0.2.6
```

The optional arguments select exact versions. These commands never install candidate code. They write raw `updates.json`, `proposal.json` and an **untested** `candidate.patch` in `reports/`, separate from the weekly output. The scanner compares manifests, declaration files and selected source paths. That heuristic cannot establish runtime behavior. For a deliberate change edit exact pins in the matrix, run `pnpm run lock candidate`, inspect both lockfiles, then run `pnpm test`, `pnpm run audit:fixtures candidate` and `pnpm run check candidate`. Treat related libraries as a group, especially Expo Router with Linking and Reanimated with Worklets.

## Companion layout and attribution

[The registration map](adapters/libraries.json) points to the original Roku sources under `adapters/`. The runner creates a private package with exact peers in a temporary directory. It explicitly trusts this fixture for the duration of the check. The released-renderer profiles use 12 scoped previews alongside the companion. The additional pilot sources are maintained here and do not need nine new upstream builds. For source provenance use the repository and commit recorded for each package in the catalog under the [React Native Roku organization](https://github.com/react-native-roku). The adapter files retain their licenses. The CSS Interop patch includes upstream context covered by [its license](patches/LICENSE).
