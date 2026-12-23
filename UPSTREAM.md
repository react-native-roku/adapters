# Shipping a native binding with a library

**Try the original package first.** If the only gap is a React Native primitive,
fix it in the renderer and retest the original. For a library-specific native
interface, prefer a small optional implementation in the owning package. The
public import, JavaScript, types and release schedule stay with that package.
A Roku maintainer can test the implementation separately. A library maintainer
chooses whether to accept it and who will review changes to that interface.

## What the library author adds

1. Keep the JavaScript that already calls a native module or view. Put the
   factory outside the mobile source tree. Use the renderer's public services.
   Translate names, inputs, results, errors and disposal. Leave platform
   mechanics in the renderer. Reject unavailable operations honestly.
2. Declare only those names in `package.json`. Include the directory in the
   package files. Declare the renderer as an optional peer. Use an exact
   prerelease for local trials. Choose a published, tested peer range before
   distributing the package. Regenerate only required lock metadata.
3. Run the usual mobile checks and inspect the actual npm pack. The Roku
   maintainer tests discovery, operation, failure and cleanup on the packed
   package. No platform-specific application import, config plugin, new
   release job, credentials or device is needed by the library author.

This fragment illustrates the additions for a module. Merge the arrays and
objects into the existing manifest. A view uses `nativeComponents` with the
native view name. The version here is for local development.

```json
{
  "files": ["roku/"],
  "peerDependencies": { "react-native-roku": "0.88.4-rc.1" },
  "peerDependenciesMeta": { "react-native-roku": { "optional": true } },
  "react-native-roku": {
    "nativeModules": { "RNCAsyncStorage": "./roku/RNCAsyncStorage.ts" }
  }
}
```

See the renderer's `docs/porting-a-library.md` for a complete factory and
`check-library` instructions. The optional peer affects package installation.
It does not make an incompatible installed renderer safe to use.

## Temporary fork rules

Use a temporary fork for a needed integration that has a named maintainer,
a stock failure, a narrow native boundary and a realistic exit. Start from the
matching upstream tag or recorded commit. Keep one reviewable change with
the original name and version. Keep distribution, compatibility probes and
device infrastructure outside the upstream diff. Account for every added
file. Avoid counting formatting reductions as maintenance savings.

| Review item | Decision |
| --- | --- |
| No native API change | Run the operation checks. No feature mirroring. |
| New native method, event or changed behavior | Review the affected call, update the focused test and decide whether the operation is supported. |
| Shared gap | Reproduce it without the package. Move reusable mechanics to the renderer. |
| Maintainer accepts | Check the actual published version alone, remove our duplicate provider, aliases and trust, then archive the temporary branch after rollback is proven. |
| Maintainer declines or does not respond | Keep only a required, explicitly owned and pinned exception. Otherwise document the limitation and retire the branch. Never assume a merge. |
| Stock starts working | Remove the binding after checking all required consumers, persistence and rollback. |

Keep one record per active exception with owner, operation, exact base,
branch or PR, evidence, limitations and exit. Review on upstream or renderer
changes. Use the existing maintenance report for version drift, changed
contracts and new upstream declarations. Keep release and submission manual.

## Reproduce a comparison

The following commands run from this repository. Use a trusted local renderer
checkout and its packed archive. Start with a reviewed library checkout and
the unmodified npm tarball matching `compatibility/catalog.json`. Output paths
must be fresh. The renderer scanner installs dependencies and executes the
reviewed application on a recording host. Do not use it on untrusted code.

```sh
node scripts/check-reference.mjs "$RENDERER_DIR" "$RENDERER_TGZ" \
  "$LIBRARY_DIR" "$STOCK_TGZ" reports/reference
```

Use the package directory inside a monorepo. The replay reads committed files
at HEAD and compares the full Git delta against the catalog base. It accepts
only new factory files, their manifest metadata and the reviewed workspace
peer lock change. It checks npm integrity and the entire published `src/` tree,
keeps upstream compiled files and emits a private QA copy. It runs no package
lifecycle scripts. This copy cannot prove the upstream build includes a new
file. Inspect a real pack separately before submission.

For a second run, supply the upstream tarball pinned in the candidate matrix,
use fresh paths and append `--candidate` to the command. Changed source or
existing integration stops replay for human review. A successful replay
does not update pins or prove compatibility with untested versions.

The comparison uses the renderer's existing operation probes. Start with
AsyncStorage or Video. A new library needs an operation probe before this
check can certify it. Inspect `checked.json` and both bundlers' reports.
Require the exact self-provider and no companion. A negative control must
reach the expected failure and clean up. A passing original triggers a
removal review. Test device behavior, upgrade and rollback separately.

## Initial local trials

The Roku maintainer owns both trials. Each review branch is named
`review/platform-integration-contract` in its library repository. The
[base revisions](compatibility/catalog.json) and the generated receipts
identify the exact inputs. Neither trial changes published support.

| Library | Required evidence and remaining boundary |
| --- | --- |
| AsyncStorage 2.2.0, replay on 2.2.1 | Use the original native wrapper and one module. Verify read, write, merge, ordering, errors and prior registry data. Reopen the same data on hardware with both providers before retiring the old one. |
| Video 6.20.0 | Use the original video component, one view and one command module. Check ref commands, events, source changes and unmount. Test actual decoding, seeking and recovery on hardware. Keep consumers of custom extensions on their previous configuration. |

Do not migrate Expo Router replacements or CSS patches wholesale. They affect
module selection and shared behavior. Use the existing [per-operation removal
tests](ARCHITECTURE.md#current-exceptions-and-the-next-smaller-test) to reduce
them before considering a native binding. Keep the previous working versions
available to existing applications.
