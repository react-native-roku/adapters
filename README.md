# Roku adapter compatibility

This repository checks 25 libraries from nine upstream projects against the modular **react-native-roku 0.88.4-rc.0** preview. It includes a private companion prototype for 13 libraries. Existing applications can keep using the released previews. The stable 0.88.3 renderer uses its bundled adapters and has a separate release process.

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

The harness checks library discovery, JavaScript exports against declarations, type isolation between Roku and standard consumers, Expo plugins and template, CSS and font integration, and Metro and esbuild bundles. A passing row establishes build compatibility for that exact combination. It does not establish runtime behavior, all intervening versions or support on physical hardware. Require focused device checks for affected features before expanding published support.

## Review upstream changes

```sh
pnpm run updates
# Or compare exact historical or future releases
pnpm run updates expo-router@58.0.35 react-native-css-interop@0.2.6
```

The default scan compares each baseline with npm's latest version. An explicit scan replaces the report with the selected packages. It verifies registry digests, compares entry points, exports, dependencies, peers and code generation metadata, and hashes declaration files and selected native module source paths in changed archives. It checks the [CSS Interop patch](patches/css-interop.patch) against the npm sources using Git. It reads archives as data and never installs candidates. The native path check is a heuristic. Inspect implementation changes and event payloads separately.

The read-only workflow runs the frozen matrix on main, review branches, pull requests, manual runs and Mondays at 06:23 UTC. Manual and scheduled runs also upload a review artifact. A new release is a review item. Integrity failures, missing inputs, failed builds, audit findings and patch failures fail their respective jobs. No jobs push, create releases, deploy to hardware or publish packages.

Local reports are ignored by Git. Look in `reports/` or download the workflow artifact.

- `updates.json` lists comparison results and changed paths grouped by upstream project.
- `proposal.json` contains exact companion pins for consideration, including major upgrades.
- `candidate.patch` proposes only newer companion patches within the current candidate minor line. It may be empty. Review changes to related packages together, especially Expo Router and Linking, and Reanimated and Worklets.

### Test a reviewed proposal

From a clean review branch, inspect the proposed diff and verify the selected versions and integrity hashes. For a nonempty approved patch run

```sh
git apply --check reports/candidate.patch
git apply reports/candidate.patch
pnpm run lock candidate
git diff -- compatibility/matrix.json fixtures/candidate
pnpm test
pnpm run audit:fixtures candidate
pnpm run check candidate
```

Commit the candidate matrix and both reviewed locks together after validation. Update historical floors deliberately. Preserve older graphs in Git, backport critical fixes to supported lines and avoid claiming ranges from a few sample points. For a non-patch change, edit the selected matrix pins after reviewing the full upstream contract. Never mix a scoped preview with a new upstream implementation by changing just its version. Prepare and verify the new preview first, then update its source revision, npm hashes and exact alias in the catalog. Regenerate affected locks with `pnpm run lock`.

## Companion layout and attribution

[The registration map](adapters/libraries.json) points to the original Roku sources under `adapters/`. The runner creates a private package with exact peers in a temporary directory. It explicitly trusts this fixture for the duration of the check. The twelve libraries requiring separate entry points, subpaths or build plugins still come from scoped previews. For source provenance use the repository and commit recorded for each package in the catalog under the [React Native Roku organization](https://github.com/react-native-roku). The adapter files retain their licenses. The CSS Interop patch includes upstream context covered by [its license](patches/LICENSE).
